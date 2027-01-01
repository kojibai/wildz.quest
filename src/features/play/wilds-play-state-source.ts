import { sameWildzPlayerCoordinate } from "@/lib/receiz/wildz-player-coordinate";
import { activityPrefixKey } from "./wallet/wilds-activity-history";
import type { PlayState } from "./game-state";
import { idleEncounterState } from "./encounter-state";
import { trailCard } from "./trail-card-index";
import { mergeWildsExplorationAtlases } from "./wilds-exploration-atlas";

/** A shell echo acknowledges our own publication; it is not a remote restore.
 * Track exact objects, so independently restored or claimed state is still admitted.
 * Weak references do not retain a history of gameplay snapshots. */
export function createWildsPlayStateSourceAdmission() {
  const localPublications = new WeakSet<PlayState>();
  return {
    published(state: PlayState) { localPublications.add(state); },
    shouldAdopt(state: PlayState) { return !localPublications.has(state); }
  };
}

/** The player ledger orders movement. Same-owner discoveries accumulate across
 * admitted states, including those observed between shell publications. */
export function retainWildsExploration(selected: PlayState, other: PlayState): PlayState {
  // Older records predate private places. An explicitly empty list, on the
  // other hand, means the player removed the last mark.
  const owner = selected.explorerProgress?.ownerReceizId;
  if (!selected.savedPlaces && owner && other.savedPlaces && sameWildzPlayerCoordinate(owner, other.savedPlaces.owner)) {
    selected = {...selected, savedPlaces: other.savedPlaces};
  }
  if (selected.explorationAtlas === other.explorationAtlas) return selected;
  const explorationAtlas = mergeWildsExplorationAtlases(selected.explorationAtlas, other.explorationAtlas);
  return explorationAtlas === selected.explorationAtlas ? selected : { ...selected, explorationAtlas };
}

/** Background collection/profile updates cannot relocate an active player.
 * Explicit restores enter through their own handler or a new campaign identity. */
export function retainWildsLocalPosition(incoming: PlayState, current: PlayState): PlayState {
  const places = current.savedPlaces;
  const owner = incoming.explorerProgress?.ownerReceizId;
  return { ...retainWildsExploration(incoming, current),
    ...(places && owner && sameWildzPlayerCoordinate(owner, places.owner) ? {savedPlaces: places} : {}),
    player: current.player, siteSpace: current.siteSpace, partyTravelRevision: current.partyTravelRevision };
}

const ledgerPulses = new WeakMap<object, number>();
function localPulse(entry:PlayState["actionHistory"][number]) {
  return entry.authority === "local" && Number.isSafeInteger(entry.uPulse) ? entry.uPulse : -1;
}

/** Only player actions advance the player ledger; world observations and export
 * timestamps cannot authorize replacing local gameplay. */
export function wildsPlayerLedgerPulse(state: PlayState): number {
  const history = state.actionHistory;
  // The latest entry may be replaced by a smaller pulse or a world event.
  // Only share the maximum of the immutable completed entries.
  if (!history?.length) return -1;
  const prefix = activityPrefixKey(history);
  let latest = prefix && ledgerPulses.get(prefix);
  if (latest === undefined) {
    latest = -1;
    for (let i=0;i<history.length-1;i++) latest=Math.max(latest,localPulse(history[i]!));
    if (prefix) ledgerPulses.set(prefix,latest);
  }
  return Math.max(latest,localPulse(history[history.length-1]!));
}

export function hasLaterWildsPlayerLedger(incoming: PlayState, local: PlayState): boolean {
  if (incoming.actionHistory === local.actionHistory) return false;
  return wildsPlayerLedgerPulse(incoming) > wildsPlayerLedgerPulse(local);
}

// Dismissal does not advance the travel ledger. A same-pulse movement cache
// or shell refresh can carry a stale reveal even after the card's proof
// has advanced. Preserve the closed presentation without altering either Vault.
export function retainClosedWildsCapture(incoming: PlayState, local: PlayState): PlayState {
  const encounter = incoming.encounter;
  if (local.encounter.phase !== "idle" || (encounter.phase !== "revealed" && encounter.phase !== "sealed")
    || !encounter.assetId || !encounter.hotspotId
    || trailCard(local.inventory, encounter.assetId)?.manifest.encounterId !== encounter.hotspotId
    || hasLaterWildsPlayerLedger(incoming, local)) return incoming;
  return { ...incoming, battle: null, encounter: idleEncounterState };
}

export function admitWildsForwardPosition(incoming: PlayState, local: PlayState): PlayState {
  if (hasLaterWildsPlayerLedger(local, incoming)) return retainWildsExploration(local, incoming);
  return hasLaterWildsPlayerLedger(incoming, local) ? retainWildsExploration(incoming, local)
    : retainWildsLocalPosition(retainClosedWildsCapture(incoming, local), local);
}

// Only the last closed modal. This cannot mark a hotspot captured or alter
// a card. An interrupted capsule must still recover and verify its source.
export function capturePresentationId(owner: string, encounter: PlayState["encounter"]) {
  if (encounter.phase !== "revealed" || !encounter.hotspotId || !encounter.assetId) return null;
  return JSON.stringify([owner, encounter.ownerReceizId, encounter.hotspotId, encounter.searchedAt]);
}

export function createCaptureDismissal(storage: () => Pick<Storage, "getItem" | "setItem">) {
  const key = "wildz:last-closed-capture";
  let closed: string | null = null;
  return {
    remember(id: string) {
      closed = id;
      try { storage().setItem(key, id); } catch { /* The current tab can still dismiss. */ }
    },
    matches(id: string | null) {
      if (!id) return false;
      if (id === closed) return true;
      try { return storage().getItem(key) === id; } catch { return false; }
    }
  };
}

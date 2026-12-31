import { LOGIN_ROWS, readLoginStream } from "../../lib/performance/wildz-login-rows";
import type { ReceizKeyFile } from "@receiz/sdk";
import type { WildzContinuitySnapshot } from "../../lib/receiz/wildz-identity-adapter";
import type { WildzPlayerStateRecord } from "../../lib/receiz/wildz-player-state-sync";
import { sameWildzPlayerCoordinate } from "../../lib/receiz/wildz-player-coordinate";
import { wildzOwnerScope } from "../../lib/receiz/wildz-identity-repository";
import { openBoundPlayer } from "../../lib/receiz/wildz-bound-player";
import type { WildzContinuityDatabase } from "../../lib/storage/wildz-indexed-db";
import { admitWildzUploadClaimCrewCustody, mergeWildzCrewCustody } from "../../lib/receiz/wildz-artifact-codec";
import { retainVerifiedWildzUploadOwnershipClaims, verifiedWildzUploadAdditions } from "../../lib/receiz/wildz-upload-ownership";
import { readTransferReleases } from "./wildz-transfer-memory";
import { removeWildzAssetsFromActiveVault } from "./wildz-ownership-reconciliation";
import { isCurrentWildzGameplaySource } from "./wildz-gameplay-source";
import { hasLaterWildsPlayerLedger, retainWildsLocalPosition } from "../play/wilds-play-state-source";
import { mergeWildsRemotePlayerPlayState } from "../play/wilds-player-vault";
import { projectWildzQuarantinedInventory, advanceHeldWildzCompanions, mergePlayerContinuity, prepareWildzPlayerPlayState, appendUploadReceipts, missingUploadReceipts } from "./wildz-restore";

type LoginSave = Pick<WildzPlayerStateRecord,"playerId"|"player"|"binding"|"boundPlayer">;

// A login lookup is independent of publication acknowledgements. Unbound
// legacy deliveries can never advance the local player, even on a fresh device.
export async function prepareWildzLoginRecovery(source: WildzContinuitySnapshot, record: LoginSave | null,
  readKey: () => Promise<ReceizKeyFile>, database?: WildzContinuityDatabase, current = () => true) {
  const { session, playState: local } = source;
  if (session.localAuthority !== "verified" || !record?.binding || record.binding.keyId !== session.keyId
    || !sameWildzPlayerCoordinate(session.actorId,record.playerId)) return null;
  const {player, assets, quarantinedAssets} = await openBoundPlayer(record.boundPlayer ?? record.player,record.binding,await readKey());
  if (!sameWildzPlayerCoordinate(player.playerId,session.actorId)) return null;
  if (!current()) return null;
  let prepared = prepareWildzPlayerPlayState(player,assets);
  if (quarantinedAssets.length) {
    if (!database) throw Error("wildz_restore_retirement_authority_untrusted");
    // Keep the complete signed delivery. Project eligible cards only on the
    // incoming side, before comparing it with any stronger held history.
    const scope = wildzOwnerScope(session.keyId,session.actorId);
    const key = `wildz:retirement-quarantine:v1:${scope}:${player.payloadDigest}`;
    await database.transaction(["meta"],"readwrite",async tx => {
      if (tx.getAllKeysByPrefix ? (await tx.getAllKeysByPrefix("meta",key,1))[0] === key : await tx.get("meta",key)) return;
      const bytes = new TextEncoder().encode(JSON.stringify({player,binding:record.binding}));
      await tx.put("meta",{ bytes, mimeType:"application/json", name:"player.json" },key);
    });
    if (!current()) return null;
    const ids = new Set(quarantinedAssets.map(card => card.id));
    prepared = projectWildzQuarantinedInventory(prepared,prepared.inventory.filter(card => !ids.has(card.id)),quarantinedAssets);
  }
  const additions = await verifiedWildzUploadAdditions(session,source.playerContinuity?.receipts ?? [],player.receipts);
  if (!current()) return null;
  const claims = additions.map(row => row.ownershipClaim);
  if (database && claims.length) await retainVerifiedWildzUploadOwnershipClaims(database,claims);
  if (!current()) return null;
  const cards = new Map(prepared.inventory.map(card => [card.id,card]));
  for (const card of local?.inventory ?? []) cards.set(card.id,card);
  const released = database ? (await readTransferReleases(database,session.actorId,[...cards.values()])).released : [];
  const restored = released.length ? removeWildzAssetsFromActiveVault(prepared,released) : prepared;
  const uploaded = claims.length ? await admitWildzUploadClaimCrewCustody({session,cards:restored.inventory,claims}) : null;
  const later = local && hasLaterWildsPlayerLedger(restored,local);
  const older = local && hasLaterWildsPlayerLedger(local,restored);

  // Verification may finish mid-step. Apply once to the live session without
  // overwriting local play, or reintroducing a card removed during the read.
  return (active: WildzContinuitySnapshot | null) => {
    if (!current() || !active || active.session.localAuthority !== "verified"
      || !isCurrentWildzGameplaySource(active,source)) return null;
    const live = active.playState;
    // A verified identity can arrive before its first local player exists.
    // Never invent a starter inventory or let a late read replace a player
    // that appeared during verification. Only the bound original gets here.
    if (!local || !live) {
      if (local || live || source.playerContinuity || active.playerContinuity) return null;
      return { ...active, playState: restored, playerContinuity: mergePlayerContinuity(null, player)!,
        character: active.character ?? player.character ?? null,
        crewCustody: mergeWildzCrewCustody(session.actorId,[active.crewCustody,uploaded],restored.inventory) };
    }
    const held = released.length && live.inventory === local.inventory
      ? removeWildzAssetsFromActiveVault(live,released) : live;
    const fresh = active.playerContinuity === source.playerContinuity
      ? additions : missingUploadReceipts(active.playerContinuity,additions);
    // A delayed login may finish during camera or position updates. Carry
    // those through a strictly later verified ledger. Any change to local
    // history, inventory, balances or other gameplay keeps the stricter path.
    const moved = live.player !== local.player || live.siteSpace !== local.siteSpace;
    const advance = later && (live === local ||
      (Object.keys(live).length === Object.keys(local).length &&
        (Object.keys(local) as (keyof typeof local)[]).every(key =>
          Object.hasOwn(live,key) && (Object.is(live[key],local[key]) ||
            (moved && (key === "player" || key === "siteSpace" || key === "explorationAtlas" ||
              key === "partyTravelRevision" || key === "lastEvent"))))));
    const merged = advance ? mergeWildsRemotePlayerPlayState({local:held,restored,actorId:session.actorId})
      : advanceHeldWildzCompanions(held,restored,session.actorId,older ? [] : fresh,uploaded,local);
    const playState = advance && moved ? retainWildsLocalPosition(merged,live) : merged;
    if (playState === live && !fresh.length) return null;
    const playerContinuity = advance ? {...mergePlayerContinuity(active.playerContinuity,player)!,settings:player.settings}
      : appendUploadReceipts(active.playerContinuity,fresh);
    if (!playerContinuity) return null;
    const crewCustody = mergeWildzCrewCustody(session.actorId,[active.crewCustody,uploaded],playState.inventory);
    return {...active,playState,playerContinuity,crewCustody,character:advance ? player.character ?? active.character : active.character};
  };
}

export async function resumeBoundWildzPlayer(source: WildzContinuitySnapshot, record: LoginSave | null,
  readKey: () => Promise<ReceizKeyFile>) {
  const apply = await prepareWildzLoginRecovery(source,record,readKey);
  return apply?.(source) ?? null;
}

export async function readWildzLoginSave(signal: AbortSignal, fetcher = globalThis.fetch, local?: WildzContinuitySnapshot["playState"]): Promise<LoginSave | null> {
  const response = await fetcher("/api/wilds/player-state", { credentials:"same-origin", cache:"no-store", headers:{accept: LOGIN_ROWS,"x-wildz-player-state-response":"resume"}, signal });
  if (!response.ok) throw Error("wildz_player_state_unavailable");
  if (response.body && response.headers.get("content-type")?.split(";")[0] === LOGIN_ROWS) return readLoginStream(response.body,local);
  const data = await response.json();
  return data?.ok === true ? data.record as LoginSave | null : null;
}

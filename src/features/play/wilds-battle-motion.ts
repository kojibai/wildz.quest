import type { BattleElement, BattleFighter, BattleState } from "./battle-engine";

export type WildsBattleSide = "player" | "wild";

export const WILDS_BATTLE_CONTACT_MS = 128;
export const WILDS_BATTLE_STRIKE_MS = 224;
export const WILDS_THROW_RELEASE_MS = 32;

type WildsBattleGestureKind = "lunge" | "sweep" | "slam" | "throw";
type WildsBattleGesture = {
  kind: WildsBattleGestureKind;
  color: string;
  weight: number;
  bank: number;
  arcScale: number;
  spin: number;
  shape: number;
};
const BATTLE_GESTURES: Record<BattleElement, readonly [WildsBattleGestureKind, WildsBattleGestureKind, string]> = {
  Grove: ["sweep", "throw", "#9fd471"],
  Spark: ["throw", "lunge", "#eaf38c"],
  Tide: ["throw", "sweep", "#75e9f8"],
  Ember: ["lunge", "throw", "#ff965d"],
  Prism: ["throw", "slam", "#dbadff"],
  Stone: ["slam", "throw", "#cfaa7d"]
};

/** Project existing fighter traits into body weight and handedness once per accepted strike. */
export function projectWildsBattleGesture(fighter: BattleFighter, slot: 0 | 1, encounterIdentity = ""): WildsBattleGesture {
  const element = BATTLE_GESTURES[fighter.element];
  const identity = fighter.id + encounterIdentity;
  let seed = 0x811c9dc5 ^ slot;
  for (let index = 0; index < identity.length; index++) seed = Math.imul(seed ^ identity.charCodeAt(index), 0x01000193);
  const flank = seed & 1 ? 1 : -1;
  return {
    kind: element[slot],
    color: element[2],
    weight: .85 + Math.min(.35, fighter.guard / Math.max(1, fighter.speed) * .15),
    bank: flank * (.65 + ((seed >>> 8) & 255) / 510),
    arcScale: .82 + ((seed >>> 16) & 255) / 640,
    spin: flank * (4 + ((seed >>> 24) & 255) / 64),
    shape: .7 + ((seed >>> 1) & 127) / 170
  };
}

/** Derive presentation beats from the accepted turn without replaying its rules. */
export function wildsBattleStrikes(before: BattleState | null, after: BattleState | null): WildsBattleSide[] {
  if (!before || !after || before.encounterSeed !== after.encounterSeed
    || after.transcript.length !== before.transcript.length + 1) return [];
  const action = after.transcript.at(-1)?.action;
  const strikes: WildsBattleSide[] = [];
  if (action === "ability" && after.wild.hp < before.wild.hp) strikes.push("player");
  // A switch resets the fighter's health before the wild counter, so its HP
  // cannot be compared with the previous fighter's health.
  if (action === "switch" || (after.player.id === before.player.id && after.player.hp < before.player.hp)) strikes.push("wild");
  return strikes;
}

export function wildsBattleStrikeTravel(elapsedMs: number, kind: WildsBattleGestureKind = "lunge") {
  if (elapsedMs <= WILDS_BATTLE_CONTACT_MS) {
    const approach = Math.max(0, elapsedMs / WILDS_BATTLE_CONTACT_MS);
    if (kind === "slam") return approach * (.45 + .55 * approach);
    if (kind === "sweep") return approach * approach * (3 - 2 * approach);
    return 1 - (1 - approach) ** 2;
  }
  const recovery = Math.min(1, (elapsedMs - WILDS_BATTLE_CONTACT_MS) / (WILDS_BATTLE_STRIKE_MS - WILDS_BATTLE_CONTACT_MS));
  if (kind === "slam") return 1 - recovery ** 2;
  if (kind === "throw") return (1 - recovery) ** 2;
  return 1 - recovery * recovery * (3 - 2 * recovery);
}

type BattleFeedback = {
  battle: BattleState | null;
  strikes: WildsBattleSide[];
  playerSlot: 0 | 1;
  wildSlot: 0 | 1;
  player: BattleFighter | null;
  wild: BattleFighter | null;
  message: string | undefined;
};

const emptyFeedback: BattleFeedback = { battle: null, strikes: [], playerSlot: 0, wildSlot: 0, player: null, wild: null, message: undefined };

export function createWildsBattleFeedback(initial: BattleState | null) {
  const settled = (battle: BattleState | null): BattleFeedback => battle
    ? { battle, strikes: [], playerSlot: 0, wildSlot: 0, player: battle.player, wild: battle.wild, message: battle.transcript.at(-1)?.detail }
    : emptyFeedback;
  let snapshot = settled(initial);
  const subscribers = new Set<() => void>();
  const publish = (next: BattleFeedback) => {
    snapshot = next;
    for (const callback of subscribers) callback();
  };
  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      subscribers.add(listener);
      return () => { subscribers.delete(listener); };
    },
    prepare(battle: BattleState | null, cue?: { before: BattleState; slot: 0 | 1 } | null) {
      if (snapshot.battle === battle) return;
      const before = snapshot.battle;
      const strikes = wildsBattleStrikes(before, battle);
      const playerSlot = cue && cue.before === before && strikes.includes("player") ? cue.slot : 0;
      const wildSlot = before?.intent.kind === "break" ? 1 : 0;
      publish({ ...settled(battle), strikes, playerSlot, wildSlot });
    },
    finish(battle: BattleState | null) {
      if (snapshot.battle === battle && snapshot.strikes.length) publish(settled(battle));
    }
  };
}

export type WildsBattleFeedback = ReturnType<typeof createWildsBattleFeedback>;
export const emptyWildsBattleFeedback = createWildsBattleFeedback(null);

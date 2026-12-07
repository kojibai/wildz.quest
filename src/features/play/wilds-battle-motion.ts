import type { BattleFighter, BattleState } from "./battle-engine";

export type WildsBattleSide = "player" | "wild";

export const WILDS_BATTLE_CONTACT_MS = 128;
export const WILDS_BATTLE_STRIKE_MS = 224;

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

export function wildsBattleStrikeTravel(elapsedMs: number) {
  if (elapsedMs <= WILDS_BATTLE_CONTACT_MS) {
    const approach = Math.max(0, elapsedMs / WILDS_BATTLE_CONTACT_MS);
    return 1 - (1 - approach) ** 2;
  }
  const recovery = Math.min(1, (elapsedMs - WILDS_BATTLE_CONTACT_MS) / (WILDS_BATTLE_STRIKE_MS - WILDS_BATTLE_CONTACT_MS));
  return 1 - recovery * recovery * (3 - 2 * recovery);
}

type BattleFeedback = {
  battle: BattleState | null;
  strikes: WildsBattleSide[];
  player: BattleFighter | null;
  wild: BattleFighter | null;
  message: string | undefined;
};

const emptyFeedback: BattleFeedback = { battle: null, strikes: [], player: null, wild: null, message: undefined };

export function createWildsBattleFeedback(initial: BattleState | null) {
  const settled = (battle: BattleState | null): BattleFeedback => battle
    ? { battle, strikes: [], player: battle.player, wild: battle.wild, message: battle.transcript.at(-1)?.detail }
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
    prepare(battle: BattleState | null, incomingHealth?: number) {
      if (snapshot.battle === battle) return;
      const next = settled(battle);
      const before = snapshot.battle;
      if (before && battle) {
        next.strikes = wildsBattleStrikes(before, battle);
        if (next.strikes.includes("player")) next.wild = before.wild;
        if (next.strikes.includes("wild")) {
          if (before.player.id === battle.player.id) next.player = before.player;
          else if (incomingHealth !== undefined) {
            next.player = { ...battle.player, hp: incomingHealth, hpRatio: incomingHealth / battle.player.maxHp };
          }
        }
        if (next.strikes.length) next.message = snapshot.message;
      }
      publish(next);
    },
    contact(battle: BattleState, side: WildsBattleSide) {
      if (snapshot.battle !== battle || !snapshot.strikes.includes(side)) return;
      if (side === "player") publish({ ...snapshot, wild: battle.wild, message: battle.transcript.at(-1)?.detail });
      else publish({ ...snapshot, player: battle.player, message: battle.transcript.at(-1)?.detail });
    },
    finish(battle: BattleState | null) {
      if (snapshot.battle === battle && snapshot.strikes.length) publish(settled(battle));
    }
  };
}

export type WildsBattleFeedback = ReturnType<typeof createWildsBattleFeedback>;
export const emptyWildsBattleFeedback = createWildsBattleFeedback(null);

import type { BattleState } from "./battle-engine";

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

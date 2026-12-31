import type { PlayState } from "../../features/play/game-state";
import { verifyAndAdmitWildsCard } from "../../features/play/admitted-inventory";

type Card = PlayState["inventory"][number];

export function inventoryChanges(previous: readonly (Card | undefined)[], next: PlayState["inventory"]): InventoryDelta {
  const changes: InventoryDelta["changes"] = [];
  const moves: NonNullable<InventoryDelta["moves"]> = [];
  let positions: Map<Card, number> | undefined;
  for (let index = 0; index < next.length; index++) {
    const card = next[index];
    if (!card) throw Error("wildz_inventory_slot_missing");
    if (card === previous[index]) continue;
    // A removal or insertion can shift every later card. Only the very
    // same immutable object can refer back to a committed worker slot.
    if (!positions && index < previous.length && previous[index]?.id !== card.id) {
      positions = new Map();
      previous.forEach((held, i) => { if (held) positions!.set(held, i); });
    }
    const from = positions?.get(card);
    if (from === undefined) changes.push({ index, card });
    else moves.push({ index, from });
  }
  return { length: next.length, changes, ...(moves.length ? { moves } : {}) };
}

export type InventoryDelta = {
  length: number;
  changes: Array<{ index: number; card: Card }>;
  moves?: Array<{ index: number; from: number }>;
};

// Only verified worker slots may be moved. Return an unbranded list so
// player projection still performs migrations and causal-head merging.
export function applyInventoryDelta(previous: PlayState["inventory"], delta: InventoryDelta, error: string) {
  const { length, changes, moves = [] } = delta;
  if (!Number.isSafeInteger(length) || length < 0 || !Array.isArray(changes) || !Array.isArray(moves)
    || length > previous.length + changes.length) throw Error(error);
  const inventory = previous.slice(0, length);
  const indices = new Set<number>();
  for (const { index, from } of moves) {
    if (!Number.isSafeInteger(index) || index < 0 || index >= length || indices.has(index)
      || !Number.isSafeInteger(from) || from < 0 || from >= previous.length) throw Error(error);
    indices.add(index); inventory[index] = previous[from]!;
  }
  for (const { index, card } of changes) {
    if (!Number.isSafeInteger(index) || index < 0 || index >= length || indices.has(index) || !card || !verifyAndAdmitWildsCard(card)) throw Error(error);
    indices.add(index); inventory[index] = card;
  }
  if (inventory.length !== length) throw Error(error);
  const ids = moves.length ? new Set<string>() : null;
  for (const card of inventory) {
    if (!card || ids?.has(card.id)) throw Error(error);
    ids?.add(card.id);
  }
  return inventory;
}

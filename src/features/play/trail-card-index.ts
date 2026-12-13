import type { PortableCardAsset } from "./portable-card";

// The exact array is the source. This index holds positions only, never
// admission, availability, custody or a copy of a card. Reducers replace arrays.
type Cards = readonly PortableCardAsset[];
const offsets = new WeakMap<Cards, Map<string, number>>();
function positions(cards: Cards) {
  let table = offsets.get(cards);
  if (!table) {
    table = new Map();
    for (let i = 0; i < cards.length; i++) {
      const id = cards[i]!.id;
      if (!table.has(id)) table.set(id, i);
    }
    offsets.set(cards, table);
  }
  return table;
}

export function trailCard(cards: Cards, id: string) {
  if (!id || !cards.length) return undefined;
  if (cards[0]?.id === id) return cards[0];
  if (cards.length < 128) return cards.find(card => card.id === id);
  const index = positions(cards).get(id);
  if (index !== undefined && cards[index]?.id === id) return cards[index];
  if (index !== undefined) offsets.delete(cards);
  return cards.find(card => card.id === id);
}

/** Preserve inventory order, including duplicate rows in a legacy roster. */
export function trailPartyPositions(cards: Cards, ids: readonly string[]) {
  if (!ids.length) return [];
  const wanted = new Set(ids);
  const table = cards.length >= 128 ? positions(cards) : undefined;
  if (table && table.size === cards.length) {
    const result: number[] = [];
    for (const id of wanted) {
      const index = table.get(id);
      if (index !== undefined && cards[index]?.id === id) result.push(index);
    }
    return result.sort((a, b) => a - b);
  }
  const result: number[] = [];
  for (let i = 0; i < cards.length; i++) if (wanted.has(cards[i]!.id)) result.push(i);
  return result;
}

import type { PortableCardAsset } from "./portable-card";

// The exact array is the source. This index holds positions only, never
// admission, availability, custody or a copy of a card. Reducers replace arrays.
type Cards = readonly PortableCardAsset[];
type Offsets = { first: Map<string, number>; repeated?: Map<string, number> };
// Reuse the position table for full 100-creature rosters too.
const indexedRosterSize = 100;
const offsets = new WeakMap<Cards, Offsets>();
function positions(cards: Cards) {
  let table = offsets.get(cards);
  if (!table) {
    table = { first: new Map() };
    for (let i = 0; i < cards.length; i++) {
      const id = cards[i]!.id;
      if (!table.first.has(id)) table.first.set(id, i);
      else (table.repeated ??= new Map()).set(id, i);
    }
    offsets.set(cards, table);
  }
  return table;
}

export function trailCard(cards: Cards, id: string) {
  if (!id || !cards.length) return undefined;
  if (cards[0]?.id === id) return cards[0];
  if (cards.length < indexedRosterSize) return cards.find(card => card.id === id);
  const index = positions(cards).first.get(id);
  if (index === undefined) return undefined;
  if (cards[index]?.id === id) return cards[index];
  offsets.delete(cards);
  return cards.find(card => card.id === id);
}

/** Independent travel previously populated a Map in inventory order, so
 * repeated IDs resolve to the last row. Selection still uses the first. */
export function trailTravelCard(cards: Cards, id: string) {
  if (cards.length >= indexedRosterSize) {
    const table = positions(cards);
    const index = table.repeated?.get(id) ?? table.first.get(id);
    if (index === undefined) return undefined;
    if (cards[index]?.id === id) return cards[index];
    offsets.delete(cards);
  }
  for (let i = cards.length-1; i >= 0; i--) if (cards[i]?.id === id) return cards[i];
}

/** Preserve inventory order, including duplicate rows in a legacy roster. */
export function trailPartyPositions(cards: Cards, ids: readonly string[]) {
  if (!ids.length) return [];
  const wanted = new Set(ids);
  const table = cards.length >= indexedRosterSize ? positions(cards).first : undefined;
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

/** A capture normally appends one card. Skip unchanged slots and consult the
 * existing selection index for insertions, trades, duplicates and reorders. */
export function newestTrailAddition(previous: Cards, cards: Cards) {
  let newest: PortableCardAsset | undefined;
  for (let i = 0; i < cards.length; i++) {
    const card = cards[i]!;
    if (card === previous[i] || positions(previous).first.has(card.id)) continue;
    if (!newest || Date.parse(card.manifest.capturedAt) > Date.parse(newest.manifest.capturedAt)) newest = card;
  }
  return newest;
}

import {companionBond, companionQuery, companionSearch, type HeldConditions} from "./companion-collection";
import {creatureForm} from "./creature-catalog";
import {sortWildzCards} from "./card-sort";
import type {PortableCardAsset} from "./portable-card";
import type {WildsCrewMode} from "./wilds-crew-preferences";

export type WildsCrewFilter = "all" | "with-you" | "roaming";
export type WildsCrewSort = "collection" | "name" | "newest" | "rarity" | "bond";
export const WILDS_CREW_PAGE_SIZE = 12;
const nameOrder = new Intl.Collator("en", {numeric:true,sensitivity:"base"});

/** Presentation-only index. Its exact admitted card references and IDs remain
 * unchanged; this browser never admits a card or issues a crew command. */
export function indexWildsCrewCards(cards:readonly PortableCardAsset[], conditions?: HeldConditions){
  const habitats = new Map<string, number>();
  for (const card of cards) {
    const habitat = creatureForm(card.manifest.formId)?.habitat;
    if (habitat) habitats.set(habitat, (habitats.get(habitat) ?? 0) + 1);
  }
  return {
    cards, habitats,
    // Opening or paging an unfiltered collection never normalizes the roster.
    searchText: companionSearch(cards, conditions)
  };
}

type CrewSelection = Readonly<{
  entries: ReturnType<typeof indexWildsCrewCards>;
  query: string;
  habitat?: string;
  filter: WildsCrewFilter;
  sort: WildsCrewSort;
  modes: Readonly<Record<string, WildsCrewMode>>;
  accompanyingAssetIds: readonly string[];
}>;

export function selectWildsCrewCards({entries, query, habitat, filter, sort, modes, accompanyingAssetIds}: CrewSelection) {
  const tokens = companionQuery(query);
  if (!habitat && !tokens.length && filter === "all" && sort === "collection") return entries.cards;

  const withYou = filter === "with-you" ? new Set(accompanyingAssetIds) : null;
  const cards = entries.cards.filter((card, index) => {
    if (habitat && creatureForm(card.manifest.formId)?.habitat !== habitat) return false;
    if (withYou && !withYou.has(card.id)) return false;
    if (filter === "roaming" && modes[card.id] !== "roam") return false;
    if (!tokens.length) return true;
    const text = entries.searchText(index);
    return tokens.every(token => text.includes(token));
  });
  if (sort === "rarity") return sortWildzCards(cards, sort);
  if (sort === "bond") {
    const bond = new Map(cards.map(card => [card, companionBond(card)]));
    cards.sort((a,b) => bond.get(b)! - bond.get(a)!);
  }
  else if (sort === "name") cards.sort((a,b) => nameOrder.compare(a.manifest.name,b.manifest.name) || a.id.localeCompare(b.id));
  else if (sort === "newest") cards.sort((a,b) => b.manifest.capturedAt.localeCompare(a.manifest.capturedAt) || a.id.localeCompare(b.id));
  return cards;
}

export function pageWildsCrewCards(cards: readonly PortableCardAsset[], requested: number) {
  const pageCount = Math.max(1, Math.ceil(cards.length / WILDS_CREW_PAGE_SIZE));
  const page = Math.max(0, Math.min(Number.isFinite(requested) ? Math.floor(requested) : 0, pageCount - 1));
  const start = page * WILDS_CREW_PAGE_SIZE;
  const end = Math.min(cards.length, start + WILDS_CREW_PAGE_SIZE);
  return {cards: cards.slice(start, end), total: cards.length, page, pageCount, first: cards.length ? start + 1 : 0, last: end};
}

export function browseWildsCrewCards(input: CrewSelection & {page: number}) {
  return pageWildsCrewCards(selectWildsCrewCards(input), input.page);
}

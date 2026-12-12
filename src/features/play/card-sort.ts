import type { CreatureRarity } from "./creature-catalog";

export type WildzCardSort = "rarity" | "newest" | "oldest";

export type WildzCardSortRecord = {
  id: string;
  manifest: {
    name: string;
    rarity: CreatureRarity;
    capturedAt: string;
  };
};

const RARITY_RANK: Record<CreatureRarity, number> = {
  trail: 0,
  uncommon: 1,
  rare: 2,
  mythic: 3,
  eternal: 4
};

function capturedTime(card: WildzCardSortRecord) {
  const value = Date.parse(card.manifest.capturedAt);
  return Number.isFinite(value) ? value : null;
}

function deterministicCardOrder(left: WildzCardSortRecord, right: WildzCardSortRecord) {
  return left.id.localeCompare(right.id);
}

export function sortWildzCards<T extends WildzCardSortRecord>(cards: readonly T[], sort: WildzCardSort): T[] {
  // Parse each instant once, even when thousands of same-rarity cards tie.
  const direction = sort === "oldest" ? 1 : -1;
  return cards.map(card => ({card, time: capturedTime(card)})).sort((a, b) => {
    const left = a.card, right = b.card;
    if (sort === "rarity") {
      const rarityDifference = RARITY_RANK[right.manifest.rarity] - RARITY_RANK[left.manifest.rarity];
      if (rarityDifference) return rarityDifference;
    }
    if (a.time === null && b.time !== null) return 1;
    if (a.time !== null && b.time === null) return -1;
    return ((a.time ?? 0) - (b.time ?? 0)) * direction || deterministicCardOrder(left, right);
  }).map(entry => entry.card);
}

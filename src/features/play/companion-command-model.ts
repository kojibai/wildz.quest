export type CompanionCarouselCard = {
  id: string;
  eligible?: boolean;
};

export type CompanionCarouselProjection = {
  activeId: string | null;
  previousId: string | null;
  nextId: string | null;
  position: number;
  total: number;
};

export function indexCompanionCarousel<T extends CompanionCarouselCard>(
  cards: readonly T[], selectable?: (card: T) => boolean
) {
  const positions = new Map<string, number>();
  const ids: string[] = [];
  for (const card of cards) {
    if (!card.id || card.eligible === false || positions.has(card.id) || (selectable && !selectable(card))) continue;
    positions.set(card.id, ids.length);
    ids.push(card.id);
  }
  return (activeId: string | null) => projectCarousel(ids, positions.get(activeId ?? "") ?? 0);
}

export function companionCarousel(
  cards: readonly CompanionCarouselCard[],
  activeId: string | null
): CompanionCarouselProjection {
  return indexCompanionCarousel(cards)(activeId);
}

function projectCarousel(ids: readonly string[], activeIndex: number): CompanionCarouselProjection {
  if (ids.length === 0) {
    return { activeId: null, previousId: null, nextId: null, position: 0, total: 0 };
  }
  return {
    activeId: ids[activeIndex]!,
    previousId: ids.length === 1 ? null : ids[(activeIndex - 1 + ids.length) % ids.length]!,
    nextId: ids.length === 1 ? null : ids[(activeIndex + 1) % ids.length]!,
    position: activeIndex + 1,
    total: ids.length
  };
}

export function cycleCompanion(
  cards: readonly CompanionCarouselCard[],
  activeId: string | null,
  direction: -1 | 1
): string | null {
  const carousel = companionCarousel(cards, activeId);
  return (direction === 1 ? carousel.nextId : carousel.previousId) ?? carousel.activeId;
}

export function cycleVaultCompanion(
  rosterIds: readonly string[],
  activeId: string | null,
  direction: -1 | 1
): string | null {
  return cycleCompanion(rosterIds.map((id) => ({ id })), activeId, direction);
}

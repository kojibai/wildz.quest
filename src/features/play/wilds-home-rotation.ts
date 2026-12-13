/** One lazy ordering per playable snapshot, shared by the porch and mission.
 * Keep the last instance of a repeated ID, just like the original projection. */
export function createWildsHomeRotation<T extends { id: string }>(cards: readonly T[]) {
  let ordered: T[] | undefined;
  const positions = new Map<string, number>();

  function guests(day: number, excludedIds: readonly string[], count: 1 | 2 = 2): readonly T[] {
    if (!ordered) {
      const distinct = new Map<string, T>();
      for (const card of cards) distinct.set(card.id, card);
      ordered = Array.from(distinct.values()).sort((a, b) => a.id.localeCompare(b.id));
      ordered.forEach((card, index) => positions.set(card.id, index));
    }
    // Rotation is modulo the eligible population. Translate each eligible
    // rank back into the full ordering by stepping over only the absent crew.
    const skipped: number[] = [];
    for (const id of new Set(excludedIds)) {
      const index = positions.get(id);
      if (index !== undefined) skipped.push(index);
    }
    skipped.sort((a, b) => a - b);
    const eligible = ordered.length - skipped.length;
    if (!eligible) return [];
    const start = Number.isFinite(day) ? Math.max(0, Math.trunc(day)) % eligible : 0;
    const result: T[] = [];
    for (let i = 0; i < Math.min(count, eligible); i++) {
      let index = (start + i) % eligible;
      for (const skip of skipped) {
        if (skip > index) break;
        index++;
      }
      result.push(ordered[index]!);
    }
    return result;
  }

  function companion(day: number, activeId?: string) {
    // A lone active companion can rest with the player but cannot be invited.
    return guests(day, activeId === undefined ? [] : [activeId], 1)[0] ?? ordered?.[0];
  }

  return { guests, companion };
}

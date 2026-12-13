import { indexWildsPoints } from "./wilds-ordered-spatial-index";

type Point = Readonly<{ x: number; z: number }>;
type Resident = Readonly<{ animalId: string; spaceId: string; position: Point }>;

export function createWildsResidentSelector<T extends Resident>(animals: readonly T[]) {
  const nearby = animals.length > 64 ? indexWildsPoints(animals, animal => animal.position) : null;
  // Only 3–6 residents are drawn. Keep a small ordered working set without
  // allocating a row for every animal or mutating a previously returned list.
  const best: T[] = [], distances: number[] = [];
  let previous: T[] = [];
  let x = NaN, z = NaN, lastSpace = "", lastLimit = -1;
  return (point: Point, space: string, limit: number) => {
    if (point.x === x && point.z === z && space === lastSpace && limit === lastLimit) return previous;
    x = point.x; z = point.z; lastSpace = space; lastLimit = limit;
    best.length = distances.length = 0;
    if (limit > 0) for (const animal of nearby?.(point, 72) ?? animals) {
      if (animal.spaceId !== space) continue;
      const distance = Math.hypot(animal.position.x - x, animal.position.z - z);
      if (!(distance <= 72) || (best.length === limit && distance > distances[limit - 1]!)) continue;
      let at = best.length;
      while (at > 0) {
        const delta = distance - distances[at - 1]!;
        if (delta > 0 || (delta === 0 && animal.animalId.localeCompare(best[at - 1]!.animalId) >= 0)) break;
        if (at < limit) {
          best[at] = best[at - 1]!;
          distances[at] = distances[at - 1]!;
        }
        at--;
      }
      if (at < limit) {
        best[at] = animal;
        distances[at] = distance;
      }
    }
    if (previous.length !== best.length || best.some((animal, i) => animal !== previous[i])) previous = best.slice();
    return previous;
  };
}

import { indexWildsPoints } from "./wilds-ordered-spatial-index";

type Point = Readonly<{ x: number; z: number }>;
type Resident = Readonly<{ animalId: string; spaceId: string; position: Point }>;

export function createWildsResidentSelector<T extends Resident>(animals: readonly T[]) {
  const nearby = animals.length > 64 ? indexWildsPoints(animals, animal => animal.position) : null;
  let previous: T[] = [];
  return (point: Point, space: string, limit: number) => {
    const rows: { animal: T; distance: number }[] = [];
    for (const animal of nearby?.(point, 72) ?? animals) {
      if (animal.spaceId !== space) continue;
      const distance = Math.hypot(animal.position.x - point.x, animal.position.z - point.z);
      if (distance <= 72) rows.push({ animal, distance });
    }
    rows.sort((a, b) => a.distance - b.distance || a.animal.animalId.localeCompare(b.animal.animalId));
    const count = Math.min(rows.length, limit);
    if (previous.length === count && previous.every((animal, index) => animal === rows[index].animal)) return previous;
    previous = rows.slice(0, count).map(row => row.animal);
    return previous;
  };
}

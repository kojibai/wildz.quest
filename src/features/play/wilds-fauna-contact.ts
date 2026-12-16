import type { WildsAnimalSpecies } from "./wilds-animal-ecology";
import type { WildsTerrainObstacle } from "./wilds-terrain-obstacles";

export const WILDS_FAUNA_BODY = {
  "meadow-goat": { radius: .29, height: 1.14, halfLength: .28, reach: .84 },
  "ground-bird": { radius: .19, height: .56, halfLength: .11, reach: .39 },
  hare: { radius: .18, height: .43, halfLength: .12, reach: .35 }
} satisfies Record<WildsAnimalSpecies, { radius: number; height: number; halfLength: number; reach: number }>;

/** A pair of overlapping cylinders follows the visible chest and hindquarters. */
export function appendWildsFaunaBody(
  bodies: WildsTerrainObstacle[],
  animal: { animalId: string; species: WildsAnimalSpecies },
  point: { x: number; y: number; z: number },
  sin: number,
  cos: number,
  size: number
) {
  const body = WILDS_FAUNA_BODY[animal.species];
  const radius = body.radius * size;
  const height = body.height * size;
  const halfLength = body.halfLength * size;
  for (const end of [-1, 1]) {
    bodies.push({
      id: `${animal.animalId}:body:${end}`,
      kind: "structure",
      material: "solid",
      position: { x: point.x + end * halfLength * sin, y: point.y, z: point.z + end * halfLength * cos },
      radius,
      shape: { kind: "cylinder", radius, height },
      visualScale: size
    });
  }
}

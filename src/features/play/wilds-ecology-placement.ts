import { wildsTerrainRelativeElevation } from "./wilds-terrain-rendering";

type WorldPoint = Readonly<{ x: number; z: number }>;

// The lower bed of a stone reaches about .91 of its vertical scale.
// Carry depleted rocks down to the soil as their silhouette recedes.
export function wildsStonePose(item: { scale: number; resourceBody?: { rock: { scale: number } } }) {
  const size = item.scale * (item.resourceBody?.rock.scale ?? 1);
  const scale: [number, number, number] = [.32 * size, .21 * size, .38 * size];
  return { y: Math.min(.13, .65 * scale[1]), scale };
}

export function projectWildsEcologyInstance(
  item: WorldPoint,
  player: WorldPoint,
  y: number,
  shape: readonly [number, number, number],
  arrivalClearRadius = 0,
  anchorElevation?: number,
  actorElevation?: number
) {
  const insideArrivalClearing = Math.hypot(item.x, item.z) < arrivalClearRadius;
  return {
    position: [item.x - player.x, y + wildsTerrainRelativeElevation(item.x, item.z, player, { anchorElevation, actorElevation }), item.z - player.z] as [number, number, number],
    scale: insideArrivalClearing
      ? [0, 0, 0] as [number, number, number]
      : [...shape] as [number, number, number]
  };
}

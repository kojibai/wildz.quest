import { projectWildsBiome, type WildsBiomeTile } from "./wilds-biome";
import { GOLDEN_ANGLE, INV_PHI } from "./wilds-natural-form";
import { WILDS_SCENERY_RADIUS as radius } from "./wilds-terrain-stream";
import { WILDS_TERRAIN_TILE_SIZE as WILDS_TILE_SIZE } from "./wilds-terrain-authority";

type Tile = WildsBiomeTile & { key: string; tileX: number; tileZ: number };
export type SceneryTile = Tile & {
  bushes: ReturnType<typeof placements>;
  flowers: ReturnType<typeof placements>;
};

export function seededUnit(seed: number, salt: number) {
  const value = Math.sin(seed * 0.0000137 + salt * 91.733) * 43758.5453123;
  return value - Math.floor(value);
}

function placements(tile: Tile, kind: "bushCount" | "flowerCount", salt: number, density: number) {
  const count = Math.max(1, Math.round(tile.ecology[kind] * density));
  const phase = seededUnit(tile.seed, salt) * Math.PI * 2;
  return Array.from({ length: count }, (_, slot) => {
    const angle = phase + slot * GOLDEN_ANGLE;
    // The first plants keep their location across quality tiers. Let
    // neighboring clusters reach through each other's tile boundaries.
    const radius = WILDS_TILE_SIZE * INV_PHI * Math.sqrt(seededUnit(tile.seed, salt + 1 + slot * 3));
    return {
      x: tile.tileX * WILDS_TILE_SIZE + WILDS_TILE_SIZE / 2 + Math.cos(angle) * radius,
      z: tile.tileZ * WILDS_TILE_SIZE + WILDS_TILE_SIZE / 2 + Math.sin(angle) * radius,
      scale: 0.72 + seededUnit(tile.seed, salt + slot * 3 + 2) * 0.62,
      variant: Math.floor(seededUnit(tile.seed, salt + slot * 5 + 4) * 3)
    };
  });
}

// Keep only the previous window. These are unfiltered local coordinates.
// The live world still supplies clearance, origin, grading and harvest state.
export function createWildsSceneryTiles(progress: number, mastery: number, density: number, project = projectWildsBiome) {
  const width = radius * 2 + 1;
  let previous: SceneryTile[] = [];
  return (x: number, z: number) => {
    const next: SceneryTile[] = [];
    const start = previous[0];
    for (let tileZ = z - radius; tileZ <= z + radius; tileZ++) {
      for (let tileX = x - radius; tileX <= x + radius; tileX++) {
        const candidate = start && previous[(tileZ - start.tileZ) * width + tileX - start.tileX];
        if (candidate && candidate.tileX === tileX && candidate.tileZ === tileZ) {
          next.push(candidate);
          continue;
        }
        const tile = { key: `${tileX}:${tileZ}`, tileX, tileZ, ...project(tileX, tileZ, progress, mastery) };
        next.push({ ...tile, bushes: placements(tile, "bushCount", 211, density), flowers: placements(tile, "flowerCount", 401, density) });
      }
    }
    previous = next;
    return next;
  };
}

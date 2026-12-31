import type { WildsNourishmentPlant, projectWildsNourishmentPlants } from './wilds-nourishment';
import { projectWildsTreePart } from './wilds-tree-structure';
import type { projectWildsObstaclePlacement } from './wilds-terrain-obstacles';
import type { WildsResourceBodyProjection } from './wilds-work-presentation';
import { wildsBuildSceneryClearedAt, wildsObstacleCleared, type WildsBuildSceneryFootprint } from './wilds-build-scenery';
import { wildsTerrainObstaclesForTile } from './wilds-terrain-obstacles';
import { WILDS_SCENERY_RADIUS, type WildsSceneryCenter } from "./wilds-terrain-stream";
import { WILDS_TERRAIN_TILE_SIZE } from './wilds-terrain-authority';
import { createWildsResourcePlacementReader } from './wilds-resource-placements';
import { wildsSiteRuntimeGroundY, type WildsSiteRuntimeProjection } from './wilds-site-runtime';
import type { WildsWorldProjection } from './wilds-world-state';
import { WILDS_PLAYER_BODY_RADIUS } from './wilds-player-body';

type TreePlacement = ReturnType<typeof projectWildsObstaclePlacement> & { resourceBody?: WildsResourceBodyProjection };
export type WildsNourishmentPlantRenderRow = Readonly<{
  plant: ReturnType<typeof projectWildsNourishmentPlants>[number];
  groundY: number;
  tree?: TreePlacement;
}>;

type ParentTree = ReturnType<typeof wildsTerrainObstaclesForTile>[number];
const parents = new WeakMap<WildsNourishmentPlant["position"], ParentTree>();
function fruitTree(plant: WildsNourishmentPlant) {
  const p = plant.position;
  if (!plant.terrainTreeId || Math.hypot(p.x,p.z) < 13.6) return;
  const prior = parents.get(p);
  if (prior?.id === plant.terrainTreeId) return prior;
  const tree = wildsTerrainObstaclesForTile(Math.floor(p.x/WILDS_TERRAIN_TILE_SIZE), Math.floor(p.z/WILDS_TERRAIN_TILE_SIZE),p.origin)
    .find(item => item.kind === 'tree' && item.id === plant.terrainTreeId && item.position.x === p.x && item.position.z === p.z);
  if (tree && Object.isFrozen(p)) parents.set(p,tree);
  return tree;
}

export function wildsPlantCleared(plant: WildsNourishmentPlant, footprints?: readonly WildsBuildSceneryFootprint[]) {
  if (plant.kind !== 'fruit-tree') return !!footprints?.length && wildsBuildSceneryClearedAt(footprints,plant.position.x,plant.position.z,.7);
  const tree = fruitTree(plant);
  return !tree || (!!footprints && wildsObstacleCleared(tree,footprints));
}

export function createWildsNourishmentPlantPlacement() {
  const project = createWildsResourcePlacementReader();
  type Location = {
    kind: WildsNourishmentPlant['kind']; treeId: WildsNourishmentPlant['terrainTreeId'];
    groundY: number; obstacle: ReturnType<typeof wildsTerrainObstaclesForTile>[number] | undefined;
  };
  let runtime: WildsSiteRuntimeProjection | undefined;
  let locations = new WeakMap<WildsNourishmentPlant['position'], Location>();
  return (plant: WildsNourishmentPlantRenderRow['plant'], kai: number, harvested: WildsWorldProjection['harvestedSources'] | undefined, site?: WildsSiteRuntimeProjection, center?: WildsSceneryCenter) => {
    const p = plant.position;
    // The generated position survives movement while distance, reach and crop
    // heads change. Only reuse geometry within the same physical projection.
    if (runtime !== site) {
      runtime = site;
      locations = new WeakMap();
    }
    let location = locations.get(p);
    if (!location || location.kind !== plant.kind || location.treeId !== plant.terrainTreeId) {
      const groundY = site ? wildsSiteRuntimeGroundY(site, 'wildz.space.outer.v1', p.x, p.z, p.y) : p.y;
      const obstacle = plant.kind === 'fruit-tree' ? fruitTree(plant) : undefined;
      location = {kind: plant.kind, treeId: plant.terrainTreeId, groundY, obstacle};
      if (Object.isFrozen(p)) locations.set(p, location);
    }
    const {groundY, obstacle} = location;
    const inView = !center || (Math.abs(Math.floor(p.x/WILDS_TERRAIN_TILE_SIZE)-center.x) <= WILDS_SCENERY_RADIUS
      && Math.abs(Math.floor(p.z/WILDS_TERRAIN_TILE_SIZE)-center.z) <= WILDS_SCENERY_RADIUS);
    const tree = obstacle && inView && !wildsPlantCleared(plant,site?.physical.sceneryClearance)
      ? project(obstacle, harvested, kai, null) : undefined;
    return { plant, groundY, tree, trunkRadius: obstacle?.radius ?? 0 };
  };
}

const berryHeight = .37, berryRise = .018, berryRadius = .25;

// Work in metres around the existing gather anchor. Bake the offsets once
// for all bushes. Each leaf's local base (0,-1,0) sits on the stem, and
// the central berry meets its tip even after the other fruit is picked.
export const WILDS_BERRY_BRANCHES = Array.from({ length: 5 }, (_, i) => {
  const angle = i * 2.399, yaw = Math.PI * .5 - angle;
  const x = Math.cos(angle) * berryRadius, z = Math.sin(angle) * berryRadius;
  const y = berryHeight + berryRise, curl = Math.sin(3 * angle + .8);
  function leaf(at: number, heading: number, tilt: number, half: number, width: number, tone: string) {
    const reach = half * Math.sin(tilt);
    return {
      x: x*at + reach*Math.sin(heading), y: y*at + half*Math.cos(tilt), z: z*at + reach*Math.cos(heading),
      heading, tilt, half, width, tone
    };
  }
  return {
    x, y, z, yaw, length: Math.hypot(berryRadius,y), tilt: Math.atan2(berryRadius,y),
    leaves: [
      leaf(.56, yaw - .35, 2.15 + .12*curl, .162, .236, '#50833b'),
      leaf(.71, yaw + .80, 1.82 + .25*curl, .159, .234, '#6e9e40'),
      leaf(.86, yaw + Math.PI + .50*curl, .98 + .19*curl, .156, .24, '#86ae4d')
    ]
  };
});

export function wildsBerryPosition(plant: WildsNourishmentPlant, groundY: number, item: number, berry: number) {
  const angle = item * 2.399;
  return { x: plant.position.x + Math.cos(angle) * berryRadius + (berry - 1) * .024,
    y: groundY + berryHeight + berry * berryRise, z: plant.position.z + Math.sin(angle) * berryRadius };
}

export function projectWildsNourishmentPick(row: WildsNourishmentPlantRenderRow & { trunkRadius: number }, player: { x: number; z: number }) {
  const { plant, groundY, tree, trunkRadius } = row;
  if (plant.remaining < 1) return null;
  const index = plant.remaining - 1;
  const fruit = tree && projectWildsFruitAttachments(plant, tree, plant.remaining)[index];
  if (plant.kind === 'fruit-tree' && !fruit) return null;
  const base = plant.position;
  const point = fruit ? { ...fruit.position, y: fruit.position.y + groundY - base.y } : plant.kind === 'berry-bush'
    ? wildsBerryPosition(plant, groundY, index, 1) : { x: base.x + (index - .5) * .24, y: groundY + .035, z: base.z };
  const radial = Math.hypot(point.x - base.x, point.z - base.z);
  const angle = fruit && radial > .001 ? Math.atan2(point.z - base.z, point.x - base.x) : Math.atan2(player.z - point.z, player.x - point.x);
  const clearance = trunkRadius ? trunkRadius + WILDS_PLAYER_BODY_RADIUS + .08 : 0;
  const reach = Math.max(.43, clearance - radial);
  return {
    point, stand: { x: point.x + Math.cos(angle) * reach, z: point.z + Math.sin(angle) * reach },
    clearance, pickup: { size: fruit?.radius ?? (plant.kind === 'berry-bush' ? .038 : .057),
      tone: fruit ? index % 2 ? '#bbd05c' : '#cf4a32' : plant.kind === 'berry-bush' ? '#b94457' : '#c4a675' }
  };
}

/** When fruit hangs on the far side, walk around the real trunk using the same
 * collision-checked movement steps the joystick uses. */
export function wildsNourishmentApproach(player: { x: number; z: number }, tree: { x: number; z: number }, stand: { x: number; z: number }, clearance: number) {
  if (!clearance) return stand;
  const a = Math.atan2(player.z - tree.z, player.x - tree.x), b = Math.atan2(stand.z - tree.z, stand.x - tree.x);
  const diff = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  if (Math.abs(diff) < .38) return stand;
  const angle = a + Math.sign(diff) * .38;
  const radius = Math.max(clearance + .19, Math.min(1.55, Math.hypot(player.x - tree.x, player.z - tree.z)));
  return { x: tree.x + Math.cos(angle) * radius, z: tree.z + Math.sin(angle) * radius };
}

/** Reach, crop heads and player-relative distances belong to picking, not GPU buffers. */
export function createWildsNourishmentPlantRenderCache() {
  let retained: readonly WildsNourishmentPlantRenderRow[] = [];
  // Movement can reorder the same visible set by distance. Keep the
  // current GPU slots and touch radii together. The component refreshes
  // each source's pick object even when the render rows are retained.
  const bySource = new Map<string, WildsNourishmentPlantRenderRow>();
  const seen = new Set<string>();
  return (rows: readonly WildsNourishmentPlantRenderRow[], unchanged?: Set<string>): readonly WildsNourishmentPlantRenderRow[] => {
    seen.clear();
    unchanged?.clear();
    let matches = 0;
    for (const row of rows) {
      const a = row.plant;
      const prior = bySource.get(a.sourceId);
      seen.add(a.sourceId);
      if (!prior) continue;
      const b = prior.plant;
      if (row.groundY === prior.groundY && row.tree === prior.tree
        && a.kind === b.kind && a.remaining === b.remaining
        && a.capacity === b.capacity && a.terrainTreeId === b.terrainTreeId
        && a.position.x === b.position.x && a.position.y === b.position.y && a.position.z === b.position.z) {
        unchanged?.add(a.sourceId);
        matches++;
      }
    }
    // Ambiguous IDs cannot own reusable slots in either direction.
    const unique = seen.size === rows.length && bySource.size === retained.length;
    if (!unique) unchanged?.clear();
    else if (matches === rows.length && matches === retained.length) return retained;
    bySource.clear();
    for (const row of rows) bySource.set(row.plant.sourceId, row);
    retained = rows;
    return retained;
  };
}

type PlantBatch = {
  mesh: import("three").InstancedMesh | null;
  count: number;
  picks: { kind: string; plant?: { sourceId: string } }[];
  tones: string[];
  colorsChanged: boolean;
};

// WebGL merges adjacent ranges when it draws. Coalesce while writing too,
// so a hidden mesh or multiple commits before a draw cannot grow a queue.
export function markWildsPlantRange(attribute: import("three").InstancedBufferAttribute, start: number, count: number) {
  const ranges = attribute.updateRanges;
  const last = ranges[ranges.length - 1];
  if (last && start >= last.start && start <= last.start + last.count) {
    last.count = Math.max(last.count, start + count - last.start);
  } else if (ranges.length >= 8) {
    let end = start + count;
    for (const range of ranges) {
      start = Math.min(start, range.start);
      end = Math.max(end, range.start + range.count);
    }
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(start, end - start);
  } else attribute.addUpdateRange(start, count);
}

/** Keep each surviving instance in its GPU slot when possible. Fill holes
 * from the end, moving the hit target, tint and touch padding together.
 * Track only the destination ranges. Three merges adjacent ranges at upload. */
export function compactWildsPlantBatch(batch: PlantBatch, unchanged: ReadonlySet<string>, radii?: number[]) {
  const { mesh, picks, tones } = batch;
  batch.colorsChanged = false;
  let end = mesh && unchanged.size ? batch.count : 0;
  const keep = (i: number) => {
    const pick = picks[i];
    return pick?.kind === "plant" && !!pick.plant && unchanged.has(pick.plant.sourceId);
  };
  let moved = false;
  if (mesh) {
    for (let i = 0; i < end; i++) {
      if (keep(i)) continue;
      do { end--; } while (end > i && !keep(end));
      if (end <= i) break;
      picks[i] = picks[end]!;
      if (radii) radii[i] = radii[end]!;
      const m = mesh.instanceMatrix;
      m.array.copyWithin(i*16, end*16, end*16+16);
      markWildsPlantRange(m, i*16, 16);
      moved = true;
      if (tones[i] !== tones[end] && mesh.instanceColor) {
        tones[i] = tones[end]!;
        mesh.instanceColor.array.copyWithin(i*3, end*3, end*3+3);
        markWildsPlantRange(mesh.instanceColor, i*3, 3);
        batch.colorsChanged = true;
      }
    }
    if (moved) mesh.instanceMatrix.needsUpdate = true;
  }
  if (radii) radii.length = end;
  batch.count = end;
  return end;
}

/** Fruit shares the tree's rendered, harvested canopy. Cleared trees never leave floating fruit. */
export function projectWildsFruitAttachments(plant: WildsNourishmentPlant, tree: TreePlacement, remaining: number) {
  if (Math.hypot(tree.x, tree.z) < 13.6) return [];
  const seed = Math.sin((tree.x * 73 + tree.z * 137) * .0000137 + (tree.variant + 17) * 91.733) * 43758.5453123;
  const heading = (seed - Math.floor(seed)) * Math.PI * 2;
  const fallen = Boolean(tree.resourceBody?.tree.stumpVisible);
  return Array.from({ length: Math.max(0, Math.min(plant.capacity, Math.floor(remaining))) }, (_, index) => {
    const angle = index * 2.399963 + tree.variant * .8;
    const canopyPart = index % 3 === 2 ? 'upper' as const : 'lower' as const;
    const canopy = projectWildsTreePart(tree, canopyPart);
    const localX = Math.cos(angle) * (fallen ? .34 : canopy.scale[0] * .43);
    const localZ = Math.sin(angle) * (fallen ? .34 : canopy.scale[2] * .43);
    const radius = .065 + (index % 2) * .008;
    // Keep forgiving touch padding local to the fruit, outside the trunk corridor.
    const clearance = Math.hypot(localX, localZ) - tree.scale * .21;
    const touchRadius = Math.min(.32, Math.max(radius, clearance));
    return { canopyPart, localX, localZ, fallen, radius, touchRadius, position: {
      x: plant.position.x + localX * Math.cos(heading) + localZ * Math.sin(heading),
      y: plant.position.y + (fallen ? radius : canopy.y - canopy.scale[1] * (canopyPart === 'upper' ? .18 : .40 + (index % 2) * .1)),
      z: plant.position.z + localZ * Math.cos(heading) - localX * Math.sin(heading)
    } };
  });
}

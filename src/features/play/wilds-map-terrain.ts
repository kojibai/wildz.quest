import { frameHeight, frameShape } from "./wilds-addressed-terrain";
import {
  WILDS_DISCOVERY_SITE_REGION_SIZE as SIZE, wildsMountainFieldsInRegion,
  wildsMountainFieldValue, type WildsMountainField
} from "./wilds-discovery-sites";
import { sampleWildsTerrainAtGroundElevation, terrainShapeAt, wildsTerrainWaterSurface } from "./wilds-terrain-authority";
import { gridCacheKey, sameOrigin, type WorldPoint } from "./wilds-world-frame";

type Origin = WorldPoint["origin"];
export type MapMountainCell = { x: number; z: number; fields: readonly WildsMountainField[] };
// Three scanlines of the largest detail window. The open atlas owns its
// visible cells independently. An old journey must never pin every ridge.
const cells = new Map<string, MapMountainCell>();
const MAX_RECENT_CELLS = 32;
let last: MapMountainCell | undefined;
let lastOrigin: Origin;

// Scanlines and minimap strips usually stay inside the same discovery cell.
export function mapMountainCell(x: number, z: number, origin?: Origin) {
  const rx = Math.floor(x / SIZE), rz = Math.floor(z / SIZE);
  if (last && rx === last.x && rz === last.z && sameOrigin(lastOrigin, origin)) return last;
  const key = gridCacheKey(rx, rz, origin);
  let cell = cells.get(key);
  if (!cell) {
    cell = { x: rx, z: rz, fields: wildsMountainFieldsInRegion(rx, rz, origin) };
    cells.set(key, cell);
    if (cells.size > MAX_RECENT_CELLS) cells.delete(cells.keys().next().value!);
  }
  lastOrigin = origin;
  return last = cell;
}

export function mapFloor(cell: MapMountainCell, x: number, z: number, base: number) {
  let surface = base;
  for (const field of cell.fields) {
    const y = wildsMountainFieldValue(field, x, z, "topY");
    if (y > surface) surface = y;
  }
  return surface;
}

export function mapHeight(x: number, z: number, origin?: Origin) {
  return mapFloor(mapMountainCell(x, z, origin), x, z, frameHeight(x, z, origin));
}

export function sampleWildsTerrainForMap(x: number, z: number, origin?: Origin) {
  const base = frameShape(x, z, origin);
  const floor = mapFloor(mapMountainCell(x, z, origin), x, z, base.elevation);
  const ground = sampleWildsTerrainAtGroundElevation(x, z, floor, base);
  if (floor > base.elevation) {
    const slope = terrainShapeAt(x,z,floor,(wx,wz)=>mapHeight(wx,wz,origin));
    ground.normal = slope.normal;
    ground.slope = slope.slope;
  }
  return ground;
}

// Avoid four normal samples for dry pixels. Submerged raised slopes use the
// same depth bands as wading, even where the buried ground was steep rock.
export function mapWater(x: number, z: number, base: number, floor: number, origin?: Origin) {
  const water = wildsTerrainWaterSurface(floor);
  if (!water || floor > base) return water;
  return frameShape(x, z, origin).surface === "rock" ? null : water;
}

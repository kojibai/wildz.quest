import { GROUND_CLEARANCE } from "./wilds-natural-form";
import type { WildsWorldAddress } from "./wilds-world-address";
import { originKey, sameOrigin } from "./wilds-world-frame";
import { wildsConstructionGradingPads, wildsConstructionTerrainPadsInBounds, type WildsConstructionTerrainPad } from "./wilds-construction-terrain";
import { wildsTerrainSurfaceTint } from "./wilds-place-presentation";
import { WILDS_TERRAIN_TILE_SIZE as SIZE } from "./wilds-terrain-authority";
import { cachedTerrainTile, terrainTileIndices, gradeWildsTerrainVertex } from "./wilds-terrain-rendering";

export const WILDS_SCENERY_RADIUS = 2;
export type WildsSceneryCenter = { x: number; z: number; origin?: WildsWorldAddress };
/** The smallest visible patch extends two tiles in every direction. Only an
 * adjacent crossing can reuse it during an urgent draw, leaving one full
 * tile of coverage. Teleports and frame changes always use the new center. */
export function visibleTerrainCenter(current: WildsSceneryCenter, rendered: WildsSceneryCenter) {
  return sameOrigin(current.origin, rendered.origin)
    && Math.abs(current.x - rendered.x) <= 1 && Math.abs(current.z - rendered.z) <= 1
    ? rendered : current;
}

type Pads = readonly WildsConstructionTerrainPad[];

// Grading and normal samples use the complete, ordered local pad set. Keep
// world coordinates in double precision until subtracting the new patch origin.
function prepareTile(x: number, z: number, segments: number, pads: Pads, origin?: WildsWorldAddress) {
  const affected = pads.length && wildsConstructionTerrainPadsInBounds(pads, x * SIZE, z * SIZE, (x + 1) * SIZE, (z + 1) * SIZE).length;
  // Write straight into the tile buffers, even when a foundation is nearby.
  const resolution = affected ? Math.max(32, segments) : segments;
  const { vertices } = cachedTerrainTile(x, z, resolution, origin);
  const count = vertices.length;
  const positions = new Float64Array(count * 3);
  const normals = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const vertex = vertices[i];
    const grade = pads.length ? gradeWildsTerrainVertex(pads, vertex.x, vertex.z, vertex.elevation, vertex.surface) : undefined;
    const normal = grade?.normal ?? vertex.normal;
    positions[i * 3] = vertex.x;
    positions[i * 3 + 1] = grade?.y ?? vertex.elevation;
    positions[i * 3 + 2] = vertex.z;
    normals[i * 3] = normal.x;
    normals[i * 3 + 1] = normal.y;
    normals[i * 3 + 2] = normal.z;
    uvs[i * 2] = vertex.x / 3;
    uvs[i * 2 + 1] = vertex.z / 3;
    colors.set(wildsTerrainSurfaceTint(grade?.surface ?? vertex.surface), i * 3);
  }
  return { count, positions, uvs, colors, normals, indices: terrainTileIndices(resolution) };
}

// One mounted field retains at most its current patch. Replacing geometry
// never mutates a buffer owned by Three or a previous/concurrent render.
export function createWildsTerrainPatchStream() {
  let previous = new Map<string, ReturnType<typeof prepareTile>>();
  let lastGrade = "";
  // Topology depends on the ordered grid dimensions, including each
  // foundation tile. Cache one immutable layout, never the mutable heights.
  let topology: { counts: Uint32Array; indices: Uint16Array | Uint32Array } | undefined;
  return function buildWildsTerrainPatchProjection(centerX: number, centerZ: number, radius: number, segments: number, terrainPads: Pads, origin?: WildsWorldAddress) {
    if (!Number.isInteger(radius) || radius < 0 || radius > 4) throw Error("wilds_terrain_patch_radius_invalid");
    const pads = wildsConstructionGradingPads(terrainPads);
    const grade = (origin ? originKey(origin) : "") + JSON.stringify(pads.map(({ center, halfExtents, yaw }) =>
      [center.x, center.y, center.z, halfExtents.x, halfExtents.z, yaw]));
    const tiles = new Map<string, ReturnType<typeof prepareTile>>();
    let count = 0, indexCount = 0, reused = 0;
    for (let z = centerZ - radius; z <= centerZ + radius; z++) {
      for (let x = centerX - radius; x <= centerX + radius; x++) {
        const key = `${x}:${z}:${segments}`;
        const cached = grade === lastGrade ? previous.get(key) : undefined;
        const tile = cached ?? prepareTile(x, z, segments, pads, origin);
        if (cached) reused++;
        tiles.set(key, tile);
        count += tile.count;
        indexCount += tile.indices.length;
      }
    }
    const ox = (centerX - radius) * SIZE, oz = (centerZ - radius) * SIZE;
    const positions = new Float32Array(count * 3), normals = new Float32Array(count * 3);
    const uvs = new Float32Array(count * 2), colors = new Float32Array(count * 3);
    let sameLayout = topology?.counts.length === tiles.size;
    let cell = 0;
    if (sameLayout) for (const tile of tiles.values()) {
      if (topology!.counts[cell++] !== tile.count) { sameLayout = false; break; }
    }
    if (!sameLayout) {
      const counts = new Uint32Array(tiles.size);
      const indices = count > 65535 ? new Uint32Array(indexCount) : new Uint16Array(indexCount);
      let offset = 0, cursor = 0, index = 0;
      for (const tile of tiles.values()) {
        counts[index++] = tile.count;
        for (const vertex of tile.indices) indices[cursor++] = offset + vertex;
        offset += tile.count;
      }
      topology = { counts, indices };
    }
    const indices = topology!.indices;
    const width = radius * 2 + 1;
    const starts = new Uint32Array(tiles.size + 1);
    let base = 0, slot = 0;
    for (const tile of tiles.values()) {
      const src = tile.positions;
      for (let i = 0, j = base * 3; i < src.length; i += 3, j += 3) {
        positions[j] = src[i] - ox;
        positions[j + 1] = src[i + 1];
        positions[j + 2] = src[i + 2] - oz;
      }
      normals.set(tile.normals, base * 3);
      colors.set(tile.colors, base * 3);
      uvs.set(tile.uvs, base * 2);
      base += tile.count;
      starts[++slot] = base;
    }
    previous = tiles;
    lastGrade = grade;
    // Render-only contact sampler. Index the actual displayed triangle,
    // including finer foundation grids, without raycasting or resampling
    // terrain. Supports and traversal continue to own physical elevation.
    function visibleLoam(x: number, z: number) {
      const tx = (x - ox) / SIZE, tz = (z - oz) / SIZE;
      if (!(tx >= 0 && tz >= 0 && tx < width && tz < width)) return NaN;
      const ix = Math.floor(tx), iz = Math.floor(tz), tile = iz * width + ix;
      const stride = Math.sqrt(starts[tile+1] - starts[tile]);
      const u = (tx-ix)*(stride-1), v = (tz-iz)*(stride-1);
      const col = Math.floor(u), row = Math.floor(v);
      const a = (starts[tile] + row*stride + col)*3 + 1;
      const du = u-col, dv = v-row;
      const sw = positions[a+3*stride], ne = positions[a+3];
      return (du+dv <= 1
        ? positions[a]*(1-du-dv) + sw*dv + ne*du
        : positions[a+3*stride+3]*(du+dv-1) + sw*(1-du) + ne*(1-dv)) - GROUND_CLEARANCE;
    }
    return { positions, normals, colors, uvs, indices, reused, visibleLoam };
  };
}

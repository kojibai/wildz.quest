import type { WildsWorldAddress } from "./wilds-world-address";
import { originKey, sameOrigin } from "./wilds-world-frame";
import { wildsConstructionGradingPads, wildsConstructionTerrainPadsInBounds, type WildsConstructionTerrainPad } from "./wilds-construction-terrain";
import { wildsTerrainSurfaceTint } from "./wilds-place-presentation";
import { WILDS_TERRAIN_TILE_SIZE as SIZE } from "./wilds-terrain-authority";
import { cachedTerrainTile, terrainTileIndices, gradeWildsTerrainVertex } from "./wilds-terrain-rendering";

type Center = { x: number; z: number; origin?: WildsWorldAddress };
/** The smallest visible patch extends two tiles in every direction. Only an
 * adjacent crossing can reuse it during an urgent draw, leaving one full
 * tile of coverage. Teleports and frame changes always use the new center. */
export function visibleTerrainCenter(current: Center, rendered: Center) {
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
    const indices = count > 65535 ? new Uint32Array(indexCount) : new Uint16Array(indexCount);
    let base = 0, cursor = 0;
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
      for (let i = 0; i < tile.indices.length; i++) indices[cursor++] = base + tile.indices[i];
      base += tile.count;
    }
    previous = tiles;
    lastGrade = grade;
    return { positions, normals, colors, uvs, indices, reused };
  };
}

import { GROUND_CLEARANCE } from "./wilds-natural-form";
import type { WildsWorldAddress } from "./wilds-world-address";
import { originKey } from "./wilds-world-frame";
import { frameShape } from "./wilds-addressed-terrain";
import { WILDS_TERRAIN_TILE_SIZE, WILDS_TERRAIN_VERSION, WILDS_TERRAIN_WATER_SURFACE_ELEVATION, isWildsShallowTerrain, wildsTerrainElevation, type WildsTerrainSurface } from "./wilds-terrain-authority";
import { buildWildsTerrainTile, wildsTerrainTileKey, type WildsTerrainTileData } from "./wilds-terrain-tiles";
import {wildsConstructionGradingPads,wildsConstructionTerrainPadsInBounds,type WildsConstructionTerrainPad} from './wilds-construction-terrain';
import {sampleWildsBuildGrading, WILDS_BUILD_FLAT_APRON, WILDS_BUILD_EDGE_BLEND} from './wilds-build-ground';

type WorldPoint = Readonly<{ x: number; z: number }>;

export const WILDS_WATERLINE_ELEVATION = WILDS_TERRAIN_WATER_SURFACE_ELEVATION;

export type WildsTerrainMeshVertex = {
  grid: { x: number; z: number };
  world: { x: number; z: number };
  position: { x: number; y: number; z: number };
  normal: { x: number; y: number; z: number };
  surface: WildsTerrainSurface;
};

export type WildsTerrainWaterLayer = {
  /** Optional render-only (signed depth, swell amplitude) pairs. */
  shore?: readonly number[];
  positions: readonly number[];
  normals: readonly number[];
  indices: readonly number[];
};

export type WildsTerrainWaterProjection = {
  origin: { x: number; z: number };
  waterline: number;
  shallow: WildsTerrainWaterLayer;
  deep: WildsTerrainWaterLayer;
};

export type WildsTerrainMeshProjection = {
  origin: { x: number; z: number };
  segments: number;
  positions: readonly number[];
  normals: readonly number[];
  uvs: readonly number[];
  indices: readonly number[];
  vertices: readonly WildsTerrainMeshVertex[];
};

export type WildsTerrainRibbonProjection = {
  positions: readonly number[];
  uvs: readonly number[];
  indices: readonly number[];
  vertices: readonly Pick<WildsTerrainMeshVertex, "world" | "position">[];
};

// Both the reference mesh and streamed buffers must use the same height,
// normal stencil and soil boundary, including pads just outside this tile.
export function gradeWildsTerrainVertex(pads: readonly WildsConstructionTerrainPad[], x: number, z: number,
  elevation: number, surface: WildsTerrainSurface) {
  const y = sampleWildsBuildGrading(pads, x, z, elevation);
  if (y === elevation) return;
  const step = .25;
  const height = (px: number, pz: number) => sampleWildsBuildGrading(pads, px, pz, wildsTerrainElevation(px, pz));
  const nx = (height(x - step, z) - height(x + step, z)) / (step * 2);
  const nz = (height(x, z - step) - height(x, z + step)) / (step * 2);
  const length = Math.hypot(nx, 1, nz);
  return { y, normal: { x: nx / length, y: 1 / length, z: nz / length },
    surface: y > WILDS_WATERLINE_ELEVATION ? 'soil' as const : surface };
}

/** Grade cached mesh projections without altering their reusable source tiles. */
export function gradeWildsTerrainMeshProjection(mesh: WildsTerrainMeshProjection, pads: readonly WildsConstructionTerrainPad[]): WildsTerrainMeshProjection {
  pads = wildsConstructionGradingPads(pads);
  if (!pads.length) return mesh;
  let changed = false;
  const vertices = mesh.vertices.map(vertex => {
    const grade = gradeWildsTerrainVertex(pads, vertex.world.x, vertex.world.z, vertex.position.y, vertex.surface);
    if (!grade) return vertex;
    changed = true;
    return { ...vertex, position: { ...vertex.position, y: grade.y }, normal: grade.normal, surface: grade.surface };
  });
  return changed ? {...mesh,vertices,positions:vertices.flatMap(vertex=>[vertex.position.x,vertex.position.y,vertex.position.z]),normals:vertices.flatMap(vertex=>[vertex.normal.x,vertex.normal.y,vertex.normal.z])} : mesh;
}

/** Filled dry earth hides its lake surface, including footprints spanning the
 * old shoreline. Preserve water away from the construction-derived grading. */
export function gradeWildsTerrainWaterProjection(water: WildsTerrainWaterProjection, pads: readonly WildsConstructionTerrainPad[]): WildsTerrainWaterProjection {
  pads = wildsConstructionGradingPads(pads);
  if (!pads.length) return water;
  // Grading operates on a rotated rectangle expanded in both local axes.
  // Outside its envelope the already quantized raw height cannot change.
  const reach = WILDS_BUILD_FLAT_APRON + WILDS_BUILD_EDGE_BLEND;
  const bounds = pads.map(pad => {
    const c = Math.abs(Math.cos(pad.yaw)), s = Math.abs(Math.sin(pad.yaw));
    const w = pad.halfExtents.x + reach, d = pad.halfExtents.z + reach;
    return { x: pad.center.x, z: pad.center.z, dx: c*w + s*d, dz: s*w + c*d };
  });
  const grade = (layer: WildsTerrainWaterLayer): WildsTerrainWaterLayer => {
    const { positions, indices } = layer;
    let kept: number[] | undefined;
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i]*3, b = indices[i+1]*3, c = indices[i+2]*3;
      const x = (positions[a]+positions[b]+positions[c])/3 + water.origin.x;
      const z = (positions[a+2]+positions[b+2]+positions[c+2])/3 + water.origin.z;
      let nearby = false;
      for (const area of bounds) {
        if (Math.abs(area.x-x) <= area.dx && Math.abs(area.z-z) <= area.dz) { nearby = true; break; }
      }
      if (nearby) {
        const raw = wildsTerrainElevation(x,z), graded = sampleWildsBuildGrading(pads,x,z,raw);
        if (graded !== raw && graded > water.waterline) {
          kept ??= indices.slice(0,i);
          continue;
        }
      }
      kept?.push(indices[i],indices[i+1],indices[i+2]);
    }
    return kept ? {...layer, indices: kept} : layer;
  };
  const shallow=grade(water.shallow),deep=grade(water.deep);
  return shallow===water.shallow&&deep===water.deep?water:{...water,shallow,deep};
}

let actorTerrainSamples = 0;
let anchorTerrainSamples = 0;

// A moving patch revisits nearly all of its tiles at each tile transition.
// Bound both caches by entry count and estimated storage so high segment counts
// cannot retain an unbounded set of sampled terrain objects.
function createTerrainRenderCache<T>(maxEntries: number, maxBytes: number) {
  const entries = new Map<string, { value: T; bytes: number }>();
  let bytes = 0;
  let hits = 0;
  let misses = 0;
  return {
    get(key: string): T | undefined {
      const entry = entries.get(key);
      if (!entry) {
        misses += 1;
        return undefined;
      }
      hits += 1;
      entries.delete(key);
      entries.set(key, entry);
      return entry.value;
    },
    set(key: string, value: T, entryBytes: number) {
      if (entryBytes > maxBytes) return;
      const previous = entries.get(key);
      if (previous) {
        bytes -= previous.bytes;
        entries.delete(key);
      }
      entries.set(key, { value, bytes: entryBytes });
      bytes += entryBytes;
      while (entries.size > maxEntries || bytes > maxBytes) {
        const oldestKey = entries.keys().next().value;
        if (oldestKey === undefined) break;
        bytes -= entries.get(oldestKey)!.bytes;
        entries.delete(oldestKey);
      }
    },
    clear() {
      entries.clear();
      bytes = 0;
      hits = 0;
      misses = 0;
    },
    diagnostics() {
      return { entries: entries.size, bytes, hits, misses, maxEntries, maxBytes };
    }
  };
}

const meshTileCache = createTerrainRenderCache<WildsTerrainTileData>(384, 12 * 1024 * 1024);
const waterTileCache = createTerrainRenderCache<Uint8Array>(512, 1024 * 1024);

export function wildsTerrainRenderCacheDiagnostics() {
  return Object.freeze({ mesh: meshTileCache.diagnostics(), water: waterTileCache.diagnostics() });
}

export function clearWildsTerrainRenderCaches() {
  meshTileCache.clear();
  waterTileCache.clear();
}

export function cachedTerrainTile(tileX: number, tileZ: number, segments: number, origin?: WildsWorldAddress): WildsTerrainTileData {
  if (!Number.isInteger(segments) || segments < 1 || segments > 64) throw new Error("wilds_terrain_tile_segments_invalid");
  const key = (origin ? originKey(origin)+":" : "") + `${wildsTerrainTileKey(tileX, tileZ)}:${segments}`;
  const cached = meshTileCache.get(key);
  if (cached) return cached;
  const tile = buildWildsTerrainTile(tileX, tileZ, segments, origin);
  // Account conservatively for the tile vertex and its nested normal object.
  meshTileCache.set(key, tile, tile.vertices.length * 256 + key.length * 2 + 64);
  return tile;
}

function cachedWaterSurfaces(tileX: number, tileZ: number, segments: number, cellSize: number, origin?: WildsWorldAddress): Uint8Array {
  // Water sampling uses the incoming coordinates without terrain-tile truncation.
  const key = (origin ? originKey(origin)+":" : "") + `${WILDS_TERRAIN_VERSION}:${tileX}:${tileZ}:${segments}`;
  const cached = waterTileCache.get(key);
  if (cached) return cached;
  const surfaces = new Uint8Array(segments * segments);
  for (let gridZ = 0; gridZ < segments; gridZ += 1) {
    for (let gridX = 0; gridX < segments; gridX += 1) {
      const worldX = tileX * WILDS_TERRAIN_TILE_SIZE + gridX * cellSize;
      const worldZ = tileZ * WILDS_TERRAIN_TILE_SIZE + gridZ * cellSize;
      surfaces[gridZ * segments + gridX] = (origin ? frameShape(worldX+cellSize/2,worldZ+cellSize/2,origin).surface === "shallow-water" : isWildsShallowTerrain(worldX + cellSize / 2, worldZ + cellSize / 2)) ? 1 : 0;
    }
  }
  waterTileCache.set(key, surfaces, surfaces.byteLength + key.length * 2 + 64);
  return surfaces;
}

export type WildsTerrainActorProjectionInput = Readonly<{
  actorElevation?: number;
  anchorElevation?: number;
}>;

export function wildsTerrainRelativeElevation(x: number, z: number, anchor: WorldPoint, projection: WildsTerrainActorProjectionInput = {}) {
  let actorElevation = projection.actorElevation;
  if (actorElevation === undefined) {
    actorTerrainSamples += 1;
    actorElevation = wildsTerrainElevation(x, z);
  }
  let anchorElevation = projection.anchorElevation;
  if (anchorElevation === undefined) {
    anchorTerrainSamples += 1;
    anchorElevation = wildsTerrainElevation(anchor.x, anchor.z);
  }
  return actorElevation - anchorElevation;
}

export function projectWildsTerrainActorPosition(
  actor: WorldPoint,
  anchor: WorldPoint,
  baseY = 0,
  projection: WildsTerrainActorProjectionInput = {}
): [number, number, number] {
  return [
    actor.x - anchor.x,
    baseY + wildsTerrainRelativeElevation(actor.x, actor.z, anchor, projection),
    actor.z - anchor.z
  ];
}

export function writeWildsTerrainActorPosition<T extends { set: (x: number, y: number, z: number) => unknown }>(
  target: T,
  actorX: number,
  actorZ: number,
  anchorX: number,
  anchorZ: number,
  baseY = 0,
  admittedActorElevation?: number,
  admittedAnchorElevation?: number
): T {
  let actorElevation = admittedActorElevation;
  if (actorElevation === undefined) {
    actorTerrainSamples += 1;
    actorElevation = wildsTerrainElevation(actorX, actorZ);
  }
  let anchorElevation = admittedAnchorElevation;
  if (anchorElevation === undefined) {
    anchorTerrainSamples += 1;
    anchorElevation = wildsTerrainElevation(anchorX, anchorZ);
  }
  target.set(actorX - anchorX, baseY + actorElevation - anchorElevation, actorZ - anchorZ);
  return target;
}

export function wildsTerrainProjectionDiagnostics() {
  return Object.freeze({ actorTerrainSamples, anchorTerrainSamples });
}

// Every tile of the same resolution has the same topology. The patch
// copies the indices with a vertex offset and never exposes this buffer.
const topology = new Map<number, readonly number[]>();
export function terrainTileIndices(segments: number) {
  if (!Number.isInteger(segments) || segments < 1 || segments > 64) throw new Error("wilds_terrain_tile_segments_invalid");
  const cached = topology.get(segments);
  if (cached) return cached;
  const indices: number[] = [];
  for (let z = 0; z < segments; z++) {
    for (let x = 0; x < segments; x++) {
      const nw = z * (segments + 1) + x, sw = nw + segments + 1;
      indices.push(nw, sw, nw + 1, nw + 1, sw, sw + 1);
    }
  }
  topology.set(segments, Object.freeze(indices));
  return indices;
}

export function buildWildsTerrainMeshProjection(tileX: number, tileZ: number, segments: number, frame?: WildsWorldAddress): WildsTerrainMeshProjection {
  const tile = cachedTerrainTile(tileX, tileZ, segments, frame);
  const origin = {
    x: tile.tileX * WILDS_TERRAIN_TILE_SIZE,
    z: tile.tileZ * WILDS_TERRAIN_TILE_SIZE
  };
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const vertices = tile.vertices.map((vertex): WildsTerrainMeshVertex => {
    const projected = {
      grid: { x: vertex.gridX, z: vertex.gridZ },
      world: { x: vertex.x, z: vertex.z },
      position: {
        x: vertex.x - origin.x,
        y: vertex.elevation,
        z: vertex.z - origin.z
      },
      normal: { ...vertex.normal },
      surface: vertex.surface
    };
    positions.push(projected.position.x, projected.position.y, projected.position.z);
    normals.push(projected.normal.x, projected.normal.y, projected.normal.z);
    uvs.push(vertex.gridX / segments, vertex.gridZ / segments);
    return projected;
  });

  for (const index of terrainTileIndices(segments)) indices.push(index);

  return { origin, segments, positions, normals, uvs, indices, vertices };
}

export function buildWildsTerrainWaterProjection(
  centerTileX: number,
  centerTileZ: number,
  radius: number,
  segments: number,
  terrainPads: readonly WildsConstructionTerrainPad[] = [],
  layout: "cells" | "indexed" = "cells", frame?: WildsWorldAddress,
  groundPositions?: Float32Array, coverage: "continuous" | "visible" = "continuous"
): WildsTerrainWaterProjection {
  terrainPads = wildsConstructionGradingPads(terrainPads);
  if (!Number.isInteger(radius) || radius < 0 || radius > 4) throw new Error("wilds_terrain_water_radius_invalid");
  if (!Number.isInteger(segments) || segments < 1 || segments > 64) throw new Error("wilds_terrain_water_segments_invalid");
  const origin = {
    x: (centerTileX - radius) * WILDS_TERRAIN_TILE_SIZE,
    z: (centerTileZ - radius) * WILDS_TERRAIN_TILE_SIZE
  };
  const waterline = WILDS_WATERLINE_ELEVATION;
  const layerBuffers = () => ({
    positions: [] as number[], normals: [] as number[], indices: [] as number[],
    ...(groundPositions ? { shore: [] as number[] } : {})
  });
  const shallow = layerBuffers(), deep = layerBuffers();
  // Both projections visit tiles and corners in row-major order, including
  // the fine graded grid. Read the displayed bed without sampling it again.
  let base = 0;
  const size = WILDS_TERRAIN_TILE_SIZE;
  const bed = coverage === "visible" ? groundPositions : undefined;
  const dry = waterline + GROUND_CLEARANCE;
  // Pin only the perimeter of graded tiles. Adjacent coarse tiles must
  // agree even at a four-way corner, independently of streaming order.
  const fine = new Set<number>();
  const span = 2 * radius + 1;
  if (terrainPads.length && segments < 32) {
    for (let row = 0; row < span; row++) for (let col = 0; col < span; col++) {
      const x = origin.x + col * size, z = origin.z + row * size;
      if (wildsConstructionTerrainPadsInBounds(terrainPads, x, z, x + size, z + size).length) fine.add(row * span + col);
    }
  }
  function pinnedAt(x: number, z: number) {
    if (!fine.size || (x % size && z % size)) return false;
    const col = Math.floor(x / size), row = Math.floor(z / size);
    for (let j = row - (z % size ? 0 : 1); j <= row; j++) {
      for (let i = col - (x % size ? 0 : 1); i <= col; i++) {
        if (i >= 0 && i < span && fine.has(j * span + i)) return true;
      }
    }
    return false;
  }

  // Share adjacent corners within each tile and water layer. Store index + 1
  // so the same two scratch tables can be cleared and reused for every tile.
  const capacity = layout === "indexed" ? (Math.max(32, segments) + 1) ** 2 : 0;
  const near = new Uint32Array(capacity), far = new Uint32Array(capacity);
  function corner(layer: typeof shallow, table: Uint32Array, key: number, x: number, z: number) {
    if (table[key]) return table[key] - 1;
    if (groundPositions && layer.shore) {
      const bed = groundPositions[(base + key) * 3 + 1]! - GROUND_CLEARANCE;
      // With grading a fine tile can meet a coarse one. Pin their common
      // edge only when a second resolution is present.
      layer.shore.push(waterline - bed, pinnedAt(x, z) ? 0 : 1);
    }
    layer.normals.push(0,1,0);
    const next = layer.positions.push(x, waterline, z) / 3;
    if (capacity) table[key] = next;
    return next - 1;
  }

  for (let tileZ = centerTileZ - radius; tileZ <= centerTileZ + radius; tileZ += 1) {
    for (let tileX = centerTileX - radius; tileX <= centerTileX + radius; tileX += 1) {
      const affected = fine.has((tileZ - centerTileZ + radius) * span + tileX - centerTileX + radius);
      const tileSegments = affected ? 32 : segments, cellSize = WILDS_TERRAIN_TILE_SIZE / tileSegments;
      // Do not populate a water classification tile until it has a wet cell.
      let surfaces: ReturnType<typeof cachedWaterSurfaces> | undefined;
      const stride = tileSegments + 1;
      near.fill(0,0,stride*stride);
      far.fill(0,0,stride*stride);
      for (let gridZ = 0; gridZ < tileSegments; gridZ += 1) {
        for (let gridX = 0; gridX < tileSegments; gridX += 1) {
          const key = gridZ * stride + gridX;
          // Negative depth at all four corners means zero alpha everywhere
          // on both triangles, including the underside. Swell is also pinned
          // to zero there. Never infer coverage from the cell centre.
          if (bed) {
            const i = (base + key) * 3 + 1, j = i + stride * 3;
            if (bed[i] > dry && bed[i + 3] > dry && bed[j] > dry && bed[j + 3] > dry) continue;
          }
          surfaces ??= cachedWaterSurfaces(tileX, tileZ, tileSegments, cellSize, frame);
          const worldX = tileX * WILDS_TERRAIN_TILE_SIZE + gridX * cellSize;
          const worldZ = tileZ * WILDS_TERRAIN_TILE_SIZE + gridZ * cellSize;
          // Keep a continuous water body below the terrain. Opaque terrain hides this
          // plane on land, while submerged route shoulders can no longer punch square
          // holes through the ocean merely because their cell center is a trail.
          const layer = surfaces[gridZ * tileSegments + gridX] === 1 ? shallow : deep;
          const table = layer === shallow ? near : far;
          const x = worldX - origin.x, z = worldZ - origin.z;
          const a = corner(layer,table,key,x,z), b = corner(layer,table,key+stride,x,z+cellSize);
          const c = corner(layer,table,key+1,x+cellSize,z), d = corner(layer,table,key+stride+1,x+cellSize,z+cellSize);
          layer.indices.push(a,b,c,c,b,d);
        }
      }
      base += stride * stride;
    }
  }
  if (groundPositions && base * 3 !== groundPositions.length) throw Error("wilds_water_ground_grid_mismatch");
  return { origin, waterline, shallow, deep };
}

export function buildWildsTerrainPatchProjection(centerTileX: number, centerTileZ: number, radius: number, segments: number,
  terrainPads: readonly WildsConstructionTerrainPad[] = []): WildsTerrainMeshProjection {
  terrainPads = wildsConstructionGradingPads(terrainPads);
  if (!Number.isInteger(radius) || radius < 0 || radius > 4) throw new Error("wilds_terrain_patch_radius_invalid");
  const origin = {
    x: (centerTileX - radius) * WILDS_TERRAIN_TILE_SIZE,
    z: (centerTileZ - radius) * WILDS_TERRAIN_TILE_SIZE
  };
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const vertices: WildsTerrainMeshVertex[] = [];
  const patchExtent = (radius * 2 + 1) * WILDS_TERRAIN_TILE_SIZE;

  for (let offsetZ = -radius; offsetZ <= radius; offsetZ += 1) {
    for (let offsetX = -radius; offsetX <= radius; offsetX += 1) {
      const tileX = centerTileX + offsetX, tileZ = centerTileZ + offsetZ;
      const affected = wildsConstructionTerrainPadsInBounds(terrainPads, tileX * WILDS_TERRAIN_TILE_SIZE, tileZ * WILDS_TERRAIN_TILE_SIZE,
        (tileX + 1) * WILDS_TERRAIN_TILE_SIZE, (tileZ + 1) * WILDS_TERRAIN_TILE_SIZE).length > 0;
      // A 37.5cm grid only in affected tiles keeps mountain cuts below even a
      // small floor's edges. Other streamed tiles retain their quality budget.
      const tile = buildWildsTerrainMeshProjection(tileX, tileZ, affected ? Math.max(32, segments) : segments);
      const vertexOffset = vertices.length;
      for (const vertex of tile.vertices) {
        const projected: WildsTerrainMeshVertex = {
          ...vertex,
          position: {
            x: vertex.world.x - origin.x,
            y: vertex.position.y,
            z: vertex.world.z - origin.z
          }
        };
        vertices.push(projected);
        positions.push(projected.position.x, projected.position.y, projected.position.z);
        normals.push(projected.normal.x, projected.normal.y, projected.normal.z);
        uvs.push(projected.position.x / patchExtent, projected.position.z / patchExtent);
      }
      for (const index of tile.indices) indices.push(index + vertexOffset);
    }
  }

  return { origin, segments, positions, normals, uvs, indices, vertices };
}

export function buildWildsTerrainRibbonProjection(
  points: readonly WorldPoint[],
  halfWidth: number,
  verticalOffset = 0.03,
  maxSegmentLength = 2
): WildsTerrainRibbonProjection {
  if (points.length < 2 || !Number.isFinite(halfWidth) || halfWidth <= 0 || !Number.isFinite(maxSegmentLength) || maxSegmentLength <= 0) {
    throw new Error("wilds_terrain_ribbon_invalid");
  }
  const centers: WorldPoint[] = [{ ...points[0]! }];
  for (let pointIndex = 1; pointIndex < points.length; pointIndex += 1) {
    const start = points[pointIndex - 1]!;
    const end = points[pointIndex]!;
    const steps = Math.max(1, Math.ceil(Math.hypot(end.x - start.x, end.z - start.z) / maxSegmentLength));
    for (let step = 1; step <= steps; step += 1) {
      const amount = step / steps;
      centers.push({
        x: start.x + (end.x - start.x) * amount,
        z: start.z + (end.z - start.z) * amount
      });
    }
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const vertices: Pick<WildsTerrainMeshVertex, "world" | "position">[] = [];
  centers.forEach((center, index) => {
    const previous = centers[Math.max(0, index - 1)]!;
    const next = centers[Math.min(centers.length - 1, index + 1)]!;
    const tangentX = next.x - previous.x;
    const tangentZ = next.z - previous.z;
    const tangentLength = Math.hypot(tangentX, tangentZ) || 1;
    const normalX = -tangentZ / tangentLength;
    const normalZ = tangentX / tangentLength;
    [-1, 1].forEach((side, sideIndex) => {
      const world = {
        x: center.x + normalX * halfWidth * side,
        z: center.z + normalZ * halfWidth * side
      };
      const position = { x: world.x, y: wildsTerrainElevation(world.x, world.z) + verticalOffset, z: world.z };
      vertices.push({ world, position });
      positions.push(position.x, position.y, position.z);
      uvs.push(sideIndex, index / Math.max(1, centers.length - 1));
    });
    if (index < centers.length - 1) {
      const start = index * 2;
      indices.push(start, start + 2, start + 1, start + 1, start + 2, start + 3);
    }
  });

  return { positions, uvs, indices, vertices };
}

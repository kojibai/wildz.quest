import { sha256PortableBasis } from "./portable-card";
import { sampleWildsTerrain, combineWildsRelief, hashGrid, reliefBands, sampleWildsTerrainShape, smoothstep, terrainShapeAt, wildsTerrainElevation } from "./wilds-terrain-authority";
import { NUMERIC_SPAN, shiftWorldAddress, WORLD_CELL, worldAddress, worldOffset, type WildsWorldAddress } from "./wilds-world-address";

const radius = 2048;
const cell = BigInt(WORLD_CELL * 1_000_000);

function lattice(region: string, local: number, scale: number) {
  const position = BigInt(region) * cell + BigInt(local);
  const stride = BigInt(scale * 1_000_000);
  const residue = (position % stride + stride) % stride;
  return { base: (position - residue) / stride, offset: Number(residue) / 1_000_000 };
}

// Each band keeps only the lattice points touched by this window. Nearby
// vertices reuse them, including all four probes used for slope and normals.
function noiseBand(at: WildsWorldAddress, scale: number, salt: number) {
  const east = lattice(at.regionX, at.localX, scale);
  const south = lattice(at.regionZ, at.localZ, scale);
  const legacy = BigInt(Math.ceil(NUMERIC_SPAN / scale) + 1);
  const corners = new Map<number, number>();
  const stride = 2 * Math.ceil((radius + 1) / scale) + 5;
  function corner(i: number, j: number) {
    const key = j * stride + i;
    const known = corners.get(key);
    if (known !== undefined) return known;
    const x = east.base + BigInt(i), z = south.base + BigInt(j);
    // Preserve every legacy corner, including the halo shared across the seam.
    const unit = x >= -legacy && x <= legacy && z >= -legacy && z <= legacy
      ? hashGrid(Number(x), Number(z), salt)
      : parseInt(sha256PortableBasis(`wildz.terrain.v11:${scale}:${salt}:${x}:${z}`).slice(7, 20), 16) / 2 ** 52;
    const value = unit * 2 - 1;
    corners.set(key, value);
    return value;
  }
  return (dx: number, dz: number) => {
    const x = (east.offset + dx) / scale, z = (south.offset + dz) / scale;
    const i = Math.floor(x), j = Math.floor(z);
    const u = smoothstep(x - i), v = smoothstep(z - j);
    const a = corner(i, j), c = corner(i, j + 1);
    const top = a + (corner(i + 1, j) - a) * u;
    const bottom = c + (corner(i + 1, j + 1) - c) * u;
    return top + (bottom - top) * v;
  };
}

/** Rebase once per mesh, never convert a distant origin to a float. */
export function addressedTerrainWindow(at: WildsWorldAddress) {
  const near = worldOffset(at, worldAddress(0, 0), NUMERIC_SPAN - radius - 1);
  function check(x: number, z: number) {
    if (!(Math.abs(x) <= radius && Math.abs(z) <= radius)) throw RangeError("wilds_rebase_terrain_window");
  }
  if (near) return {
    shape(x: number, z: number) { check(x,z); return sampleWildsTerrainShape(near.x+x, near.z+z); },
    height(x: number, z: number) { check(x,z); return wildsTerrainElevation(near.x+x, near.z+z); }
  };
  const [continental, regional, ridge, local] = reliefBands.map(([scale, salt]) => noiseBand(at, scale, salt));
  function elevation(x: number, z: number) {
    const h = combineWildsRelief(continental(x,z), regional(x,z), ridge(x,z), local(x,z));
    return Math.round(h * 1_000_000) / 1_000_000;
  }
  return {
    shape(x: number, z: number) { check(x,z); return terrainShapeAt(x, z, elevation(x, z), elevation); },
    height(x: number, z: number) { check(x,z); return elevation(x,z); }
  };
}

// One bounded sampling window per live chart. It can be shared by collision
// and terrain streaming without changing any other player's coordinate system.
type Window = { x: number; z: number; sample: ReturnType<typeof addressedTerrainWindow> };
const windows = new WeakMap<WildsWorldAddress, Window>();
function localWindow(origin: WildsWorldAddress, x: number, z: number) {
  let w = windows.get(origin);
  if (!w || Math.abs(x-w.x)>384 || Math.abs(z-w.z)>384) {
    const left = Math.floor(x/192)*192, top = Math.floor(z/192)*192;
    const at = shiftWorldAddress(origin, BigInt(left)*1000000n, BigInt(top)*1000000n);
    w = {x:left,z:top,sample:addressedTerrainWindow(at)};
    windows.set(origin,w);
  }
  return w;
}
export function frameHeight(x: number, z: number, origin?: WildsWorldAddress) {
  if (!origin) return wildsTerrainElevation(x,z);
  const w = localWindow(origin,x,z);
  return w.sample.height(x-w.x,z-w.z);
}
export function frameShape(x: number, z: number, origin?: WildsWorldAddress) {
  if (!origin) return sampleWildsTerrainShape(x,z);
  const w = localWindow(origin,x,z);
  return w.sample.shape(x-w.x,z-w.z);
}

export function frameTerrain(x:number,z:number,origin?:WildsWorldAddress) {
  return sampleWildsTerrain(x,z,origin ? frameShape(x,z,origin) : undefined);
}

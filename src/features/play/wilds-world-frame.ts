import { readWorldAddress, shiftWorldAddress, worldAddress, worldOffset, WORLD_CELL, NUMERIC_SPAN, numericAxis, type WildsWorldAddress } from "./wilds-world-address";

/** A point's origin is the exact address of its local (0,0). Omission means
 * the original world chart, including every historical sealed location. */
export type WorldPoint = { x: number; z: number; origin?: WildsWorldAddress };
const zero = worldAddress(0,0);
const unit = 1_000_000;
const stride = 48 * 1024;
const cells = BigInt(stride / WORLD_CELL);
export const FRAME_EDGE = stride * 16_384;
const edge = BigInt(FRAME_EDGE / WORLD_CELL);
const micro = (value: number) => BigInt(Math.round(value * unit));

export function pointAddress(point: WorldPoint) {
  if (!numericAxis(point.x) || !numericAxis(point.z)) throw RangeError("wilds_numeric_coordinate_invalid");
  return shiftWorldAddress(point.origin ?? zero, micro(point.x), micro(point.z));
}

function chart(region: string) {
  const n = BigInt(region);
  if (n >= edge) return (n / cells - 1n) * cells;
  if (n < -edge) return ((n + 1n) / cells + 1n) * cells;
  return 0n;
}

export function pointAtAddress(address: WildsWorldAddress): WorldPoint {
  const x = chart(address.regionX), z = chart(address.regionZ);
  const origin = {...zero, regionX:String(x), regionZ:String(z)};
  const local = worldOffset(address, origin, FRAME_EDGE)!;
  return x || z ? {...local,origin} : local;
}

export function sameOrigin(a?: WildsWorldAddress, b?: WildsWorldAddress) {
  return a === b || (a?.regionX === b?.regionX && a?.regionZ === b?.regionZ);
}

/** A shift only occurs after collision resolution. No BigInt work, string
 * construction, mutable global origin or neighborhood rebuild per step. */
export function carryWorldPoint(before: WorldPoint, after: WorldPoint): WorldPoint {
  const origin = before.origin;
  if (!origin && after.x >= -FRAME_EDGE && after.x < FRAME_EDGE && after.z >= -FRAME_EDGE && after.z < FRAME_EDGE) return after;
  if (origin && inside(origin.regionX,after.x) && inside(origin.regionZ,after.z)) {
    return {...after,origin};
  }
  return pointAtAddress(pointAddress({...after,origin}));
}

export function withinWorldFrame(x:number, z:number, origin?: WildsWorldAddress, margin=0) {
  return inside(origin?.regionX ?? "0", x, margin) && inside(origin?.regionZ ?? "0", z, margin);
}

function inside(region: string, value: number, margin=0) {
  if (region === "0") return value >= -FRAME_EDGE-margin && value < FRAME_EDGE+margin;
  return region.startsWith("-") ? value >= -2*stride-margin && value < -stride+margin : value >= stride-margin && value < 2*stride+margin;
}

export function validOrigin(raw: unknown): raw is WildsWorldAddress {
  const a = readWorldAddress(raw);
  if (!a || Object.keys(raw as object).length !== 5 || a.localX || a.localZ || (a.regionX === "0" && a.regionZ === "0")) return false;
  return [a.regionX,a.regionZ].every(r => {
    const n = BigInt(r);
    return n === 0n || (n % cells === 0n && (n >= edge-cells || n <= cells-edge));
  });
}

export function readWorldPoint(point: {x:number;z:number;origin?:unknown}): WorldPoint | null {
  if (!point || !numericAxis(point.x) || !numericAxis(point.z)) return null;
  if (point.origin === undefined) return {x:point.x,z:point.z};
  const origin = point.origin;
  if (!validOrigin(origin) || !inside(origin.regionX,point.x) || !inside(origin.regionZ,point.z)) return null;
  return {x:point.x,z:point.z,origin:readWorldAddress(origin)!};
}

/** Convert only differences known to fit in the projection. Faraway
 * addresses have no renderable location in the observer's chart. */
export function projectWorldPoint<T extends WorldPoint>(point: T, origin?: WildsWorldAddress): T | null {
  if (sameOrigin(point.origin,origin)) return point;
  const local = worldOffset(pointAddress(point),origin ?? zero,2*FRAME_EDGE+stride*2);
  if (!local) return null;
  const result = {...point,...local};
  if (origin) result.origin = origin;
  else delete result.origin;
  return result;
}

export function worldDistance(a: WorldPoint, b: WorldPoint) {
  if (sameOrigin(a.origin,b.origin)) return Math.hypot(a.x-b.x,a.z-b.z);
  if ((a.origin && !validOrigin(a.origin)) || (b.origin && !validOrigin(b.origin))) return Infinity;
  const offset = worldOffset(pointAddress(b),pointAddress(a),NUMERIC_SPAN-1);
  return offset ? Math.hypot(offset.x,offset.z) : Infinity;
}

export function originKey(origin?: WildsWorldAddress) {
  return origin ? origin.regionX+":"+origin.regionZ : "0:0";
}

/** Public coordinates are signed decimal metres, independent of render origin. */
export function worldCoordinate(point: WorldPoint, axis: "x"|"z", precise = false) {
  const local = point[axis];
  const region = axis === "x" ? point.origin?.regionX : point.origin?.regionZ;
  if (!precise) return !region || region === "0" ? String(Math.round(local))
    : String(BigInt(region)*BigInt(WORLD_CELL)+BigInt(Math.round(local)));
  const value = BigInt(region ?? 0)*BigInt(WORLD_CELL*unit)+micro(local);
  const absolute = value < 0n ? -value : value;
  const fraction = String(absolute % 1000000n).padStart(6,"0").replace(/0+$/,"");
  return (value < 0n ? "-" : "") + String(absolute/1000000n) + (fraction ? "."+fraction : "");
}

export function readWorldCoordinates(x: string|null, z: string|null): WorldPoint | null {
  if (!x || !z || x.length+z.length>8192) return null;
  function axis(raw: string) {
    if (!/^-?(0|[1-9]\d*)(\.\d{1,6})?$/.test(raw)) return null;
    const [whole, tail = ""] = raw.replace(/^-/,"").split(".");
    return BigInt(whole + tail.padEnd(6,"0")) * (raw.startsWith("-") ? -1n : 1n);
  }
  const dx = axis(x), dz = axis(z);
  return dx === null || dz === null ? null : pointAtAddress(shiftWorldAddress(zero,dx,dz));
}

/** Atlas pages are aligned to 48 m rooms. The central chart spans the
 * legacy world, so its immediate neighbors are not one stride from zero. */
export function neighboringFrames(origin?:WildsWorldAddress) {
  const first = edge - cells;
  function neighbors(n: bigint) {
    if (!n) return [-first,0n,first];
    return [n===first ? 0n : n-cells,n,n===-first ? 0n : n+cells];
  }
  const x = BigInt(origin?.regionX ?? 0), z = BigInt(origin?.regionZ ?? 0);
  const pages = [];
  for (const a of neighbors(x)) for (const b of neighbors(z)) {
    if (a===x && b===z) continue;
    pages.push({key:a+":"+b,dx:Number((a-x)/2n),dz:Number((b-z)/2n)});
  }
  return pages;
}

/** Grids divide the frame stride evenly. Identity is global, while buffers
 * holding positions must also distinguish their observer's frame. */
export function worldGridKey(x: number, z: number, size: number, origin?: WildsWorldAddress) {
  if (!origin) return x + ":" + z;
  const divisor = BigInt(size);
  return (BigInt(origin.regionX)*BigInt(WORLD_CELL)/divisor+BigInt(x)) + ":" +
    (BigInt(origin.regionZ)*BigInt(WORLD_CELL)/divisor+BigInt(z));
}

export function gridCacheKey(x: number,z: number,origin?: WildsWorldAddress) {
  return origin ? originKey(origin)+":"+x+":"+z : x+":"+z;
}

/** Decode only canonical, bounded decimal strings. Never cast a global
 * tile index to a double. Negative cells belong to their lower edge. */
export function gridPoint(x: string,z: string,size: number) {
  if (x.length+z.length > 8192 || !/^(0|-?[1-9]\d*)$/.test(x) || !/^(0|-?[1-9]\d*)$/.test(z)) return null;
  // Short indices in the original frame are already exactly representable.
  if (x.length <= 10 && z.length <= 10) {
    const a = Number(x), b = Number(z), limit = FRAME_EDGE / size;
    if (a >= -limit && a < limit && b >= -limit && b < limit) return { x: a, z: b, origin: undefined };
  }
  const step=BigInt(size)*1000000n;
  const p=pointAtAddress(shiftWorldAddress(zero,BigInt(x)*step,BigInt(z)*step));
  return {...p,x:p.x/size,z:p.z/size};
}

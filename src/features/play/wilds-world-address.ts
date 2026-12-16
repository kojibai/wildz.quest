// The existing encounter cell spans two terrain tiles. Only local offsets
// are converted to floating point. Do not use a hash as a location key.
export const WORLD_CELL = 24;
const MICRO = 1_000_000;
const span = BigInt(WORLD_CELL * MICRO);
// Last complete power-of-two interval whose doubles are closer than one
// micro-unit. This guards legacy numeric projections, never region addresses.
export const NUMERIC_SPAN = 2 ** Math.floor(Math.log2(Number.MAX_SAFE_INTEGER / MICRO));
export function numericAxis(n: unknown): n is number {
  return typeof n === "number" && n >= -NUMERIC_SPAN && n < NUMERIC_SPAN;
}

export type WildsWorldAddress = Readonly<{
  worldVersion: 11;
  regionX: string;
  regionZ: string;
  localX: number;
  localZ: number;
}>;

function canonicalAxis(value: unknown): value is string {
  return typeof value === "string" && /^(?:0|-?[1-9][0-9]*)$/.test(value);
}
function offset(n: unknown): n is number {
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && n < WORLD_CELL * MICRO && !Object.is(n, -0);
}

export function readWorldAddress(raw: unknown): WildsWorldAddress | null {
  if (!raw || typeof raw !== "object") return null;
  const { worldVersion, regionX, regionZ, localX, localZ } = raw as Partial<WildsWorldAddress>;
  // Guard untrusted payload cost before parsing any digits as BigInt.
  if (worldVersion !== 11 || typeof regionX !== "string" || typeof regionZ !== "string"
    || regionX.length + regionZ.length > 8192 || !canonicalAxis(regionX) || !canonicalAxis(regionZ)
    || !offset(localX) || !offset(localZ)) return null;
  return { worldVersion, regionX, regionZ, localX, localZ };
}

function split(n: bigint) {
  const remainder = (n % span + span) % span;
  return [(n - remainder) / span, Number(remainder)] as const;
}

export function shiftWorldAddress(at: WildsWorldAddress, dxMicro: bigint, dzMicro: bigint): WildsWorldAddress {
  const [x, localX] = split(BigInt(at.localX) + dxMicro);
  const [z, localZ] = split(BigInt(at.localZ) + dzMicro);
  return { worldVersion: 11, regionX: (BigInt(at.regionX) + x).toString(),
    regionZ: (BigInt(at.regionZ) + z).toString(), localX, localZ };
}

function micro(n: number) {
  if (!numericAxis(n)) throw new RangeError("wilds_numeric_coordinate_invalid");
  if (Number.isInteger(n)) return BigInt(n) * BigInt(MICRO);
  // Only accept lossless decimal imports. Never silently change a legacy
  // location that has finer resolution than the v11 micro-unit grid.
  const [whole, fraction] = Math.abs(n).toString().split(".");
  if (!fraction || fraction.length > 6 || fraction.includes("e") || whole.includes("e"))
    throw new RangeError("wilds_coordinate_precision");
  const value = BigInt(whole) * BigInt(MICRO) + BigInt(fraction.padEnd(6, "0"));
  return n < 0 ? -value : value;
}
const origin: WildsWorldAddress = {worldVersion:11, regionX:"0", regionZ:"0", localX:0, localZ:0};

export function worldAddress(x: number, z: number) {
  return shiftWorldAddress(origin, micro(x), micro(z));
}

function difference(a: string, b: string, local: number) {
  return (BigInt(a) - BigInt(b)) * span + BigInt(local);
}
export function squaredAddressDistance(a: WildsWorldAddress, b: WildsWorldAddress) {
  const x = difference(a.regionX,b.regionX,a.localX-b.localX);
  const z = difference(a.regionZ,b.regionZ,a.localZ-b.localZ);
  return x*x + z*z;
}

export function compareWorldAddresses(a: WildsWorldAddress, b: WildsWorldAddress) {
  const diff = difference(a.regionX,b.regionX,a.localX-b.localX)
    || difference(a.regionZ,b.regionZ,a.localZ-b.localZ);
  return diff < 0n ? -1 : diff > 0n ? 1 : 0;
}

export function worldOffset(at: WildsWorldAddress, from: WildsWorldAddress, radius: number) {
  if (!numericAxis(radius) || radius < 0) return null;
  const limit = micro(radius);
  const x = difference(at.regionX,from.regionX,at.localX-from.localX);
  const z = difference(at.regionZ,from.regionZ,at.localZ-from.localZ);
  if (x < -limit || x > limit || z < -limit || z > limit) return null;
  return { x: Number(x) / MICRO, z: Number(z) / MICRO };
}

// One 48-unit atlas room contains two encounter cells per axis. BigInt
// arithmetic right shift is floor division even west/south of the origin.
export function worldRoom(at: WildsWorldAddress) {
  return { x: BigInt(at.regionX) >> 1n, z: BigInt(at.regionZ) >> 1n };
}

/** Distances follow the SDK's sparse checkpoint sequence. Spatial spans can
 * exceed safe operation counts, so keep both recurrence terms exact. */
export function* worldDistanceBands(length: bigint) {
  let start = 0n, end = 1n, next = 2n;
  while (start < length) {
    yield { start, end: end < length ? end : length };
    start = end;
    [end, next] = [next, end + next];
  }
}

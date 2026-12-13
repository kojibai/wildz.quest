type Bounds = { minX: number; maxX: number; minZ: number; maxZ: number };
const CELL = 32;

function validCell(value: number) {
  return Number.isSafeInteger(Math.floor(value / CELL));
}

function indexable(b: Bounds) {
  return b.minX <= b.maxX && b.minZ <= b.maxZ &&
    b.maxX - b.minX <= CELL * 16 && b.maxZ - b.minZ <= CELL * 16 &&
    validCell(b.minX) && validCell(b.maxX) && validCell(b.minZ) && validCell(b.maxZ);
}

/** Broad phase only: preserves source order and duplicates for exact narrow-phase checks. */
export function createWildsOrderedSpatialIndex<T>(values: readonly T[], bounds: (value: T) => Bounds) {
  const cells = new Map<string, number[]>();
  const fallback: number[] = [];
  values.forEach((value, index) => {
    const b = bounds(value);
    if (!indexable(b)) {
      fallback.push(index);
      return;
    }
    for (let x = Math.floor(b.minX / CELL); x <= Math.floor(b.maxX / CELL); x++) {
      for (let z = Math.floor(b.minZ / CELL); z <= Math.floor(b.maxZ / CELL); z++) {
        const key = `${x}:${z}`;
        const bucket = cells.get(key);
        if (bucket) bucket.push(index); else cells.set(key, [index]);
      }
    }
  });
  // Alternate between player, companion and camera cells without rebuilding
  // candidate sets. Only this immutable snapshot owns the four recent windows.
  // All precise collision checks still run at the current world position.
  const recent: (Bounds & { values: readonly T[] })[] = [];
  let slot = 0;
  return (b: Bounds): readonly T[] => {
    if (!indexable(b)) return values;
    const minX = Math.floor(b.minX / CELL), maxX = Math.floor(b.maxX / CELL);
    const minZ = Math.floor(b.minZ / CELL), maxZ = Math.floor(b.maxZ / CELL);
    for (let i = 0; i < recent.length; i++) {
      const entry = recent[i]!;
      if (entry.minX === minX && entry.maxX === maxX &&
          entry.minZ === minZ && entry.maxZ === maxZ) return entry.values;
    }
    const indices = new Set(fallback);
    for (let x = minX; x <= maxX; x++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (const index of cells.get(`${x}:${z}`) ?? []) indices.add(index);
      }
    }
    const nearby = [...indices].sort((a, b) => a - b).map(index => values[index]!);
    recent[slot] = { minX, maxX, minZ, maxZ, values: nearby };
    slot = (slot + 1) % 4;
    return nearby;
  };
}

type Point = Readonly<{ x: number; z: number }>;

/** Snapshot-local point queries retain the original order for first-match interactions. */
export function indexWildsPoints<T>(values: readonly T[], position: (value: T) => Point) {
  const query = createWildsOrderedSpatialIndex(values, value => {
    const { x, z } = position(value);
    return { minX: x, maxX: x, minZ: z, maxZ: z };
  });
  return (point: Point, radius: number) => query({
    minX: point.x - radius, maxX: point.x + radius,
    minZ: point.z - radius, maxZ: point.z + radius
  });
}

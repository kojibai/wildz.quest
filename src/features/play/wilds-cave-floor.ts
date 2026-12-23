import type { WildsDiscoveryPhysicalNeighborhood, WildsSiteSurface } from "./wilds-discovery-sites";

// Only the generated chamber network shares one grade. Digs, construction
// supports and the layered waterfall crossing have their own elevations.
export function isCaveGround(surface: WildsSiteSurface) {
  return surface.kind === "interior-floor" && surface.id.startsWith("surface:") && (surface.id.includes(":interior-floor:")
    || surface.id.includes(":interior-corridor:") || surface.id.includes(":gallery:"));
}

function cuts(floors: WildsSiteSurface[], axis: "x" | "z") {
  const edges = new Set<number>();
  for (const floor of floors) {
    const center = floor.center[axis], radius = floor.halfExtents[axis];
    edges.add(center - radius);
    edges.add(center + radius);
  }
  return [...edges].sort((a,b) => a-b);
}

function interval(edges: number[], coordinate: number) {
  let lo = 0, hi = edges.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >>> 1;
    if (coordinate < edges[mid]!) hi = mid;
    else lo = mid;
  }
  return lo;
}

function join(floors: WildsSiteSurface[]) {
  if (!floors.length) return null;
  const xs = cuts(floors, "x"), zs = cuts(floors, "z");
  const stride = xs.length;
  const heights = new Float64Array(stride * zs.length);
  const triangles: number[] = [];
  for (let j = 0; j < zs.length; j++) {
    for (let i = 0; i < stride; i++) {
      const index = j * stride + i;
      const x = xs[i]!, z = zs[j]!;
      let weight = 0, sum = 0, covered = false;
      // Every grid cell is either entirely inside the union or outside it.
      // Feather the shared corners over the last two metres of each room.
      for (const {center, halfExtents} of floors) {
        const dx = halfExtents.x - Math.abs(x - center.x);
        const dz = halfExtents.z - Math.abs(z - center.z);
        const w = Math.max(0, Math.min(1, (Math.min(dx,dz) + 2) / 4));
        sum += w * center.y;
        weight += w;
        if (i && j && Math.abs((x + xs[i-1]!) / 2 - center.x) <= halfExtents.x
          && Math.abs((z + zs[j-1]!) / 2 - center.z) <= halfExtents.z) covered = true;
      }
      heights[index] = weight ? sum / weight : floors[0]!.center.y;
      if (covered) {
        const a = index - stride - 1;
        triangles.push(a, index-1, a+1, a+1, index-1, index);
      }
    }
  }
  // Barycentric height on the same diagonal as the indexed mesh. Only
  // sample after a physical footprint has admitted the point.
  function height(x: number, z: number) {
    const i = interval(xs, x), j = interval(zs, z);
    const u = (x-xs[i]!) / (xs[i+1]!-xs[i]!);
    const v = (z-zs[j]!) / (zs[j+1]!-zs[j]!);
    const a = j * stride + i;
    const b = heights[a+1]!, c = heights[a+stride]!;
    const grade = u+v <= 1 ? heights[a]! * (1-u-v) + b*u + c*v
      : heights[a+stride+1]! * (u+v-1) + b*(1-v) + c*(1-u);
    // Match the persistent space position and the terrain height grid.
    return Math.round(grade * 1_000_000) / 1_000_000;
  }
  return { xs, zs, heights, triangles, height, origin: floors[0]!.center };
}

export type CaveFloor = NonNullable<ReturnType<typeof join>>;
const cache = new WeakMap<WildsDiscoveryPhysicalNeighborhood, Map<string, CaveFloor | null>>();

export function caveFloor(physical: WildsDiscoveryPhysicalNeighborhood, spaceId: string) {
  let spaces = cache.get(physical);
  if (!spaces) cache.set(physical, spaces = new Map());
  let floor = spaces.get(spaceId);
  if (floor === undefined) {
    floor = join(physical.surfaces.filter(s => s.spaceId === spaceId && isCaveGround(s)));
    spaces.set(spaceId, floor);
  }
  return floor;
}

export function surfaceHeight(physical: WildsDiscoveryPhysicalNeighborhood, surface: WildsSiteSurface, x: number, z: number) {
  return isCaveGround(surface) ? caveFloor(physical, surface.spaceId)!.height(x,z) : surface.center.y;
}

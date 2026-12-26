import type { WildsDiscoveryPhysicalNeighborhood, WildsDiscoverySiteProjection, WildsMountainField } from "./wilds-discovery-sites";

type SiteWater = WildsDiscoveryPhysicalNeighborhood["waterVolumes"][number];

export type WildsDiscoveryMountainSurface = Readonly<{
  id: string;
  shape: "terrain-ridge";
  rockTone: string;
  columns: number;
  rows: number;
  positions: readonly number[];
  indices: readonly number[];
  relief: readonly number[];
}>;

export type WildsDiscoveryWaterSurface = Readonly<{
  id: string;
  x: number;
  y: number;
  z: number;
  width: number;
  depth: number;
  thickness: 0.04;
}>;

const q = (value: number) => Math.round(value * 1_000_000) / 1_000_000;

export function wildsRidgeCellVisible(field: WildsMountainField, northwest: number) {
  const southwest = northwest + field.columns;
  const nodes = field.nodes;
  return nodes[northwest]!.baseY !== nodes[northwest]!.topY
    || nodes[northwest+1]!.baseY !== nodes[northwest+1]!.topY
    || nodes[southwest]!.baseY !== nodes[southwest]!.topY
    || nodes[southwest+1]!.baseY !== nodes[southwest+1]!.topY;
}

function mountainSurface(field: WildsMountainField): WildsDiscoveryMountainSurface {
  const seed = Number.parseInt(field.siteKey.slice(-6), 16) >>> 0;
  const hue = 28 + Math.round(seed / 0xffffff * 190);
  const saturation = 14 + (seed >>> 7) % 12;
  const lightness = 30 + (seed >>> 13) % 8;
  const positions: number[] = [];
  const indices: number[] = [];
  for (const node of field.nodes) positions.push(node.x, node.topY, node.z);
  for (let row = 0; row < field.rows - 1; row += 1) {
    for (let column = 0; column < field.columns - 1; column += 1) {
      const northwest = row * field.columns + column;
      const northeast = northwest + 1;
      const southwest = northwest + field.columns;
      const southeast = southwest + 1;
      // A rolling meadow can have four different heights and no added
      // relief. Its own ground mesh already covers the entire cell.
      if (!wildsRidgeCellVisible(field, northwest)) continue;
      indices.push(northwest, southwest, northeast, northeast, southwest, southeast);
    }
  }
  return Object.freeze({
    id: field.id,
    shape: "terrain-ridge" as const,
    rockTone: `hsl(${hue}, ${saturation}%, ${lightness}%)`,
    columns: field.columns,
    rows: field.rows,
    positions: Object.freeze(positions),
    relief: Object.freeze(field.nodes.map(node => node.topY - node.baseY)),
    indices: Object.freeze(indices)
  });
}

export function projectWildsDiscoverySiteVisuals(
  site: WildsDiscoverySiteProjection,
  mountainFields: readonly WildsMountainField[],
  waters: readonly SiteWater[],
  surfaceFor = mountainSurface
) {
  const mountainSurfaces = site.mountain ? mountainFields.map(surfaceFor) : [];
  const waterSurfaces = waters
    .filter((water) => water.kind !== "waterfall")
    .map((water) => Object.freeze({
      id: water.id,
      x: water.center.x,
      y: q(water.center.y + water.halfExtents.y),
      z: water.center.z,
      width: q(water.halfExtents.x * 2),
      depth: q(water.halfExtents.z * 2),
      thickness: 0.04 as const
    }));
  return Object.freeze({ mountainSurfaces: Object.freeze(mountainSurfaces), waterSurfaces: Object.freeze(waterSurfaces) });
}

// A building changes the neighborhood, but most ridges remain identical.
// Retain only the last mounted neighborhood. Never reuse a mutable cut/fill
// field or key a surface by site ID, which survives grading and rebasing.
export function createWildsSiteVisualReader() {
  let previous = new Map<WildsMountainField, WildsDiscoveryMountainSurface>();
  return (physical: WildsDiscoveryPhysicalNeighborhood) => {
    const current = new Map<WildsMountainField, WildsDiscoveryMountainSurface>();
    const surfaceFor = (field: WildsMountainField) => {
      const cached = previous.get(field);
      const surface = cached ?? mountainSurface(field);
      if (cached || (Object.isFrozen(field) && Object.isFrozen(field.nodes) && field.nodes.every(Object.isFrozen))) {
        current.set(field, surface);
      }
      return surface;
    };
    const visuals = new Map(physical.sites.map(site => [site.key, projectWildsDiscoverySiteVisuals(
      site,
      physical.mountainFields.filter(field => field.siteKey === site.key),
      physical.waterVolumes.filter(water => water.siteKey === site.key && water.spaceId === "wildz.space.outer.v1"),
      surfaceFor
    )]));
    previous = current;
    return visuals;
  };
}

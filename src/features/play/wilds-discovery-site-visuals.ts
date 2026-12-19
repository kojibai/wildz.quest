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

function mountainSurface(field: WildsMountainField): WildsDiscoveryMountainSurface {
  const seed = Number.parseInt(field.siteKey.slice(-6), 16) >>> 0;
  const hue = 28 + Math.round(seed / 0xffffff * 190);
  const saturation = 14 + (seed >>> 7) % 12;
  const lightness = 30 + (seed >>> 13) % 8;
  const positions: number[] = [];
  const indices: number[] = [];
  for (const node of field.nodes) positions.push(node.x, node.topY, node.z);
  function flat(index: number) {
    const node = field.nodes[index]!;
    return node.baseY === node.topY;
  }
  for (let row = 0; row < field.rows - 1; row += 1) {
    for (let column = 0; column < field.columns - 1; column += 1) {
      const northwest = row * field.columns + column;
      const northeast = northwest + 1;
      const southwest = northwest + field.columns;
      const southeast = southwest + 1;
      // A rolling meadow can have four different heights and no added
      // relief. Its own ground mesh already covers the entire cell.
      if (flat(northwest) && flat(northeast) && flat(southwest) && flat(southeast)) continue;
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
  waters: readonly SiteWater[]
) {
  const mountainSurfaces = site.mountain ? mountainFields.map(mountainSurface) : [];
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

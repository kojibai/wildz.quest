import type { WildsDiscoveryPhysicalNeighborhood, WildsDiscoverySiteProjection, WildsSiteSurface } from './wilds-discovery-sites';
import type { WildsClimbLedge } from './wilds-ledge-traversal';
import { wildsTerrainElevation } from './wilds-terrain-authority';

const OUTER = 'wildz.space.outer.v1' as const;
const round = (value: number) => Math.round(value * 1_000_000) / 1_000_000;
type Point = Readonly<{ x: number; y: number; z: number }>;

export const WILDS_WATERFALL_CROSSING_NAME = 'Fernveil Falls';

export function isWildsWaterfallCrossing(site: Pick<WildsDiscoverySiteProjection, 'regionX' | 'regionZ' | 'slot'>) {
  return site.regionX === 0 && site.regionZ === 0 && site.slot === 0;
}

/** The site keeps its existing canonical key and entrance. All three crossings
 * read these world-space footholds and cave endpoints. */
export function projectWildsWaterfallCrossing(site: Pick<WildsDiscoverySiteProjection, 'key' | 'entrance'>, springPath = true) {
  const at = (x: number, y: number, z: number): Point => Object.freeze({
    x: round(site.entrance.x + x), y: round(site.entrance.y + y), z: round(site.entrance.z + z)
  });
  const size = (x: number, y: number, z: number): Point => Object.freeze({ x: round(x), y: round(y), z: round(z) });
  const siteKey = site.key, spaceId = `wildz.space.v1:${siteKey}:interior`;
  const exterior: WildsSiteSurface[] = [];
  const solids: WildsDiscoveryPhysicalNeighborhood['solids'][number][] = [];
  const ledges: WildsClimbLedge[] = [];
  const shelf = (name: string, west: number, east: number, north: number, south: number, top: number, thickness: number) => {
    const id = `surface:${siteKey}:crossing:${name}`;
    const center = at((east + west) / 2, top, (north + south) / 2);
    const halfExtents = size((east - west) / 2, .12, (south - north) / 2);
    exterior.push(Object.freeze({ id, siteKey, spaceId: OUTER, kind: 'crossing-floor', center, halfExtents, flooded: false }));
    solids.push(Object.freeze({ id: `solid:${siteKey}:crossing:${name}`, siteKey, spaceId: OUTER,
      center: at((east + west) / 2, top - thickness / 2, (north + south) / 2), halfExtents: size(halfExtents.x, thickness / 2, halfExtents.z) }));
    return id;
  };

  // Low approach stones rise out of the existing hillside. The three steep
  // lips face east. Each terrace leaves enough room for another standing jump.
  shelf('apron-east', 11.4, 12.2, -5.5, -2.35, -2.65, .70);
  shelf('apron-middle', 10.53, 11.4, -5.5, -2.35, -2.25, 1.0);
  shelf('apron-west', 9.4, 10.53, -5.5, -2.35, -1.78, 1.25);
  shelf('foot', 7.4, 9.4, -5.5, -1.3, -1.30, 1.45);
  const tiers = [[4.83, 7.4, .43], [2.30, 4.83, 2.18], [-.9, 2.30, 3.93]] as const;
  tiers.forEach(([west, east, top], index) => {
    shelf(`ledge-${index + 1}`, west, east, -5.5, -1.2, top, 2.7 + index * 1.1);
    ledges.push(Object.freeze({ id: `${siteKey}:fernveil-lip:${index + 1}`, spaceId: OUTER,
      ...at(east, top, -3.35), heading: Math.PI / 2, halfWidth: 2.15 }));
  });
  const lookoutSurfaceId = shelf('lookout', -4.5, -.90, -7.0, -2.05, 3.93, 3.45);

  // The short north-side rock treads share boundaries. Each rises 36 cm
  // above its neighbor and gives a dry, ungated path to the lookout.
  for (let i = 0; i < 19; i++) {
    const east = 12.18 - i * .88;
    shelf(`switchback-${i}`, east - .88, east, -9.15, -5.5, -2.72 + i * .36, 1.0 + i * .12);
  }
  // A low rock shoulder at the fork gives the first vault a forgiving run-up.
  shelf('vault', 9.23, 10.46, -5.48, -4.14, -1.20, .93);
  ledges.push(Object.freeze({ id: `${siteKey}:fernveil-vault`, spaceId: OUTER,
    ...at(10.46, -1.20, -4.81), heading: Math.PI / 2, halfWidth: .67, vault: true }));
  const halfwaySurfaceId = shelf('cave-shelf', -1.35, 2.29, -1.2, 1.10, 2.18, 2.7);
  shelf('cave-join', 2.30, 4.83, -1.20, -.18, 2.18, 2.7);
  // Continue the dry lookout path around the back of the cave. The last
  // turn joins the headwall flush, leaving both cave openings unobstructed.
  for (let step = 1; springPath && step <= 6; step++) {
    const north = -2.05 + (step - 1) * .72;
    shelf(`spring-${step}`, -4.48 + step * .15, step === 6 ? -1.2 : -1.35,
      north, north + .72, 3.93 + step * .365, 4.2 + step * .365);
  }
  shelf('wet-headwall', -1.20, 1.87, 1.17, 4.45, 6.12, 5.65);
  shelf('wet-shoulder', 1.87, 3.32, 1.10, 4.37, 5.67, 4.7);
  shelf('wet-middle', 3.32, 5.03, .77, 4.17, 4.15, 3.4);
  shelf('wet-toe', 5.03, 7.75, .64, 4.93, 2.40, 2.75);

  const poolTop = at(0, -.32, 0).y;
  const poolCenter = at(11.20, -1.64, 2.12);
  const poolHalfExtents = size(3, 1.32, 2.85);
  const lowerPortal = at(11.83, -1.80, 1.64);
  const caveFloors: WildsSiteSurface[] = [];
  const cave = (name: string, w: number, e: number, y: number, flooded: boolean) => {
    const id = `surface:${siteKey}:interior-crossing:${name}`;
    caveFloors.push(Object.freeze({ id, siteKey, spaceId, kind: 'interior-floor', center: at((w + e) / 2, y, 1.64),
      halfExtents: size((e - w) / 2, .12, name === 'pool' ? 3.1 : 2.45), flooded }));
  };
  cave('pool', 8.25, 13.65, -2.83, true);
  cave('slope-water', 7.15, 8.25, -2.43, true);
  cave('slope-surface', 6.05, 7.15, -1.98, true);
  for (let i = 0; i < 8; i++) {
    const east = 6.05 - i * .64;
    cave(`ramp-${i}`, east - .64, east, -1.57 + i * .43, false);
  }
  cave('upper-tread', .62, .93, 1.85, false);
  cave('upper', -.4, .62, 2.18, false);
  const caveExit = at(.35, 2.18, 1.64);
  const halfShelf = at(.65, 2.18, .35);
  const emergencyEdge = at(14.72, 0, 1.70);
  const emergencyLanding = Object.freeze({ ...emergencyEdge, y: round(wildsTerrainElevation(emergencyEdge.x, emergencyEdge.z)) });
  const source = at(-.78, 6.25, 2.84);
  const lip = at(2.15, 6.21, 2.62);
  const falling = at(3.54, 5.79, 2.41);
  const middle = at(5.14, 4.29, 2.72);
  const toe = at(7.84, 2.55, 2.55);
  const pool = at(10.33, -1.32, 2.12);
  const waterfall = Object.freeze({ source, lip, flowPath: Object.freeze([source, lip, falling, middle, toe, pool]), pool, mistRadius: 3.9,
    current: .58, hiddenEntrance: lowerPortal });
  const caveCeilings = caveFloors.map((floor, index) => Object.freeze({ id: `ceiling:${siteKey}:crossing:${index}`, siteKey, spaceId,
    center: Object.freeze({ ...floor.center, y: round(floor.center.y + (floor.flooded ? 4.65 : 3.95)) }), halfExtents: size(floor.halfExtents.x, .24, floor.halfExtents.z) }));
  return Object.freeze({ exterior: Object.freeze(exterior), solids: Object.freeze(solids), ledges: Object.freeze(ledges),
    caveFloors: Object.freeze(caveFloors), caveCeilings: Object.freeze(caveCeilings), waterfall, poolTop, poolCenter, poolHalfExtents,
    lowerPortal, caveExit, halfShelf, emergencyLanding, halfwaySurfaceId, lookoutSurfaceId,
    approach: at(10.8, -2.54, -7.45), lookout: at(-4.04, 3.93, -6.1), spring: at(-.46, 6.12, 2),
    scenery: Object.freeze({ center: at(4.4, 0, -2.2), halfExtents: Object.freeze({ x: 9.85, z: 6.8 }), yaw: 0 }) });
}

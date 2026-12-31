import type { WildsDiscoveryPhysicalNeighborhood, WildsSiteSurface } from './wilds-discovery-sites';
import type { WildsClimbLedge } from './wilds-ledge-traversal';

// Local offsets are shared by the rendered rigs and the physical stations.
// Leave room for the back wall and for hands reaching over the counter.
export const DEALER_OFFSET = .64;
export const OUTFITTER_OFFSET = .66;
const OUTER = 'wildz.space.outer.v1';
type Point = Readonly<{ x: number; y: number; z: number }>;
type Solid = WildsDiscoveryPhysicalNeighborhood['solids'][number];
type Color = 'foundation' | 'wall' | 'trim' | 'roof' | 'window' | 'floor' | 'lamp';
export type WildsBuildingShowcasePart = Readonly<{
  position: Point; size: Point; color: Color; gable?: true;
}>;
export type WildsBuildingShowcase = Readonly<{
  id: string;
  name: string;
  description: string;
  buildPrompt: string;
  origin: Point;
  entrance: Point;
  parts: readonly WildsBuildingShowcasePart[];
  surfaces: readonly WildsSiteSurface[];
  solids: readonly Solid[];
  ledges: readonly WildsClimbLedge[];
  clearance: NonNullable<WildsDiscoveryPhysicalNeighborhood['sceneryClearance']>[number];
  plans?: Point;
  palette: Readonly<Record<Color, string>>;
}>;

const pt = (x: number, y: number, z: number): Point => Object.freeze({ x, y, z });
const q = (n: number) => Math.round(n * 1_000_000) / 1_000_000;

function buildShowcase(config: {
  id: string; name: string; description: string; buildPrompt: string; x: number; z: number; floor: number; width: number; depth: number; wall: number;
  roof: number; palette: WildsBuildingShowcase['palette']; manor?: boolean; plans?: boolean;
}): WildsBuildingShowcase {
  const { id, name, description, buildPrompt, x, z, floor, width, depth, wall, roof, palette, manor, plans } = config;
  const origin = pt(x, floor, z), hx = width / 2, hz = depth / 2;
  const parts: WildsBuildingShowcasePart[] = [], surfaces: WildsSiteSurface[] = [], solids: Solid[] = [];
  const ledges: WildsClimbLedge[] = [];
  const world = (px: number, py: number, pz: number) => pt(q(px + x), q(py + floor), q(pz + z));
  const box = (label: string, px: number, py: number, pz: number, sx: number, sy: number, sz: number, color: Color, solid: boolean | 'fixture' = false, gable = false) => {
    parts.push(Object.freeze({ position: pt(px, py, pz), size: pt(sx, sy, sz), color, ...(gable ? { gable: true as const } : {}) }));
    if (solid) solids.push(Object.freeze({ id: `${id}:crossing:${label}`, siteKey: id, spaceId: OUTER, center: world(px, py, pz), halfExtents: pt(sx / 2, sy / 2, sz / 2),
      ...(solid === 'fixture' ? { kind: 'fixture' as const } : {}) }));
  };
  const slab = (label: string, px: number, py: number, pz: number, sx: number, sz: number, thickness: number, color: Color = 'foundation') => {
    box(label, px, py - thickness / 2, pz, sx, thickness, sz, color, true);
    surfaces.push(Object.freeze({ id: `surface:${id}:crossing:${label}`, siteKey: id, spaceId: OUTER, kind: 'crossing-floor',
      center: world(px, py, pz), halfExtents: pt(sx / 2, .12, sz / 2), flooded: false }));
  };

  // The floor, entry and climbing terrace use the same planes as their rendered boards.
  slab('hall-floor', 0, 0, 0, width, depth, 2.4, 'floor');
  slab('porch', 0, 0, hz + .44, manor ? 5.6 : width - .6, .88, 1.25, 'floor');
  slab('step-one', 0, -.22, hz + 1.34, 3.0, .92, .74);
  slab('step-two', 0, -.44, hz + 2.26, 3.0, .92, .55);
  const door = manor ? 2.5 : 1.86;
  const bay = (width - door) / 2;
  const makeWalls = (height: number) => {
    for (const side of [-1, 1]) {
      box(`wall-front-${side}`, side * (door + bay) / 2, height / 2, hz - .12, bay, height, .24, 'wall', true);
      box(`wall-side-${side}`, side * (hx - .12), height / 2, 0, .24, height, depth - .48, 'wall', true);
    }
    box('wall-back', 0, height / 2, -hz + .12, width, height, .24, 'wall', true);
    box('door-head', 0, (height + 2.44) / 2, hz - .12, door, height - 2.44, .24, 'trim', true);
  };
  makeWalls(wall);
  box('ceiling', 0, wall + .08, 0, width + .44, .16, depth + .44, 'trim', true);
  box('gable', 0, wall + .16 + roof / 2, 0, width + .8, roof, depth + .8, 'roof', false, true);
  if (manor) {
    for (const side of [-1, 1]) {
      box(`tower-${side}`, side * (hx - 1.38), wall + .72, -hz + 1.56, 2.65, 1.45, 2.9, 'wall', 'fixture');
      box('tower-roof', side * (hx - 1.38), wall + 2.13, -hz + 1.56, 3.02, 1.42, 3.25, 'roof', false, true);
      box('tower-window', side * (hx - 1.38), wall + .80, -hz + 3.03, .76, .82, .055, 'window');
    }
  }
  for (const side of [-1, 1]) {
    for (const column of [door / 2 + .09, hx - .23]) {
      box(`post-${side}-${column}`, side * column, wall / 2, hz + .14, .20, wall + .15, .27, 'trim', 'fixture');
    }
    for (const distance of manor ? [.34, .72] : [.52]) {
      const wx = side * (door / 2 + bay * distance);
      box('window-surround', wx, 1.68, hz + .024, .92, 1.35, .055, 'trim');
      box('window', wx, 1.68, hz + .056, .75, 1.17, .035, 'window');
      box('mullion', wx, 1.68, hz + .08, .043, 1.16, .043, 'trim');
      box('sill', wx, 1.06, hz + .085, 1.07, .11, .16, 'foundation');
    }
    box('lantern', side * (door / 2 + .37), 2.2, hz + .24, .16, .25, .16, 'lamp');
  }
  box('rear-counter', -hx * .41, .40, -hz + 1.36, Math.min(3.1, width * .4), .8, .70, 'trim', 'fixture');
  box('far-counter', hx * .53, .36, -hz + 1.58, Math.min(2.6, width * .31), .72, .69, 'trim', 'fixture');
  // Staff are already drawn by WildsFieldGameProps. Index their standing
  // volume without adding a second mesh or another frame subscription.
  const resident = (role: string, px: number, pz: number) => {
    solids.push(Object.freeze({ id: `${id}:crossing:${role}`, siteKey: id, spaceId: OUTER, kind: 'fixture',
      center: world(px, .775, pz), halfExtents: pt(.29, .775, .27) }));
  };
  resident('dealer', -hx * .41, -hz + 1.36 - DEALER_OFFSET);
  resident('outfitter', hx * .53, -hz + 1.58 - OUTFITTER_OFFSET);
  const terraceX = hx + 1.2;
  slab('side-terrace', terraceX, 1.52, -.3, 2.4, 3.65, 2.7);
  slab('terrace-foot', terraceX, 0, 2.1825, 2.4, 1.315, 1.68);
  ledges.push(Object.freeze({ id: `${id}:terrace-lip`, spaceId: OUTER, ...world(terraceX, 1.52, 1.525), heading: 0, halfWidth: 1.2 }));
  for (const along of [-1.47, -.62, .24, 1.1]) box(`terrace-spindle-${along}`, terraceX + 1.06, 1.92, along, .13, .8, .13, 'trim', 'fixture');
  box('terrace-rail', terraceX + 1.06, 2.29, -.19, .18, .13, 3.3, 'trim', 'fixture');
  // A close sign identifies the architecture and leaves the front walkway clear.
  box('blade-sign', -door / 2 - .66, 2.49, hz + .36, .52, .34, .082, 'trim');
  return Object.freeze({ id, name, description, buildPrompt, origin, entrance: world(0, 0, hz + .58), palette: Object.freeze(palette),
    parts: Object.freeze(parts), surfaces: Object.freeze(surfaces), solids: Object.freeze(solids), ledges: Object.freeze(ledges),
    clearance: Object.freeze({ center: pt(x + 1.05, floor, z + .55), halfExtents: pt(hx + 3.55, 0, hz + 3.15), yaw: 0 }),
    ...(plans ? { plans: world(hx * .53, .72, -hz + 1.58) } : {}) });
}

export const WILDS_BUILDING_SHOWCASES: readonly WildsBuildingShowcase[] = Object.freeze([
  buildShowcase({ id: 'wildz.showcase:alderspan-manor', name: 'Alderspan Manor',
    description: 'A stone manor with an open great hall and a climbable side terrace. Its wings, columns, and roof show how smaller building pieces fit together.',
    buildPrompt: 'Build a two-story mansion with six rooms and interior stairs.',
    x: 22, z: -2, floor: 8.08, width: 11.6, depth: 8.4, wall: 4.15, roof: 1.90, manor: true,
    palette: { foundation: '#515b55', wall: '#c5b7a0', trim: '#51392d', roof: '#173d39', window: '#92cedb', floor: '#85623e', lamp: '#ffd592' } }),
  buildShowcase({ id: 'wildz.showcase:reedglass-cottage', name: 'Reedglass Cottage',
    description: 'A small coastal cottage with a veranda and a timber house plan laid out on the workbench.',
    buildPrompt: 'Build a timber home with a usable bed and a storage chest.',
    x: -71, z: 120, floor: 1.98, width: 6.4, depth: 5.5, wall: 2.80, roof: 1.52, plans: true,
    palette: { foundation: '#65756c', wall: '#b8b8a0', trim: '#584732', roof: '#416954', window: '#a1e1c6', floor: '#927451', lamp: '#ffc582' } }),
  buildShowcase({ id: 'wildz.showcase:cinderwatch-lodge', name: 'Cinderwatch Lodge',
    description: 'A highland trail lodge with a red roof, a sheltered hall, and a ledge onto its watch terrace.',
    buildPrompt: 'Build a timber trail shelter with a bed and a workbench.',
    x: 40, z: -39, floor: 3.16, width: 6.8, depth: 6.3, wall: 3.16, roof: 2.04,
    palette: { foundation: '#65605e', wall: '#a87b5f', trim: '#3d302c', roof: '#79362b', window: '#d8ab75', floor: '#725035', lamp: '#ffdc93' } })
]);

export function wildsShowcaseBuildingsForNeighborhood(regionX: number, regionZ: number, regionSize: number) {
  return WILDS_BUILDING_SHOWCASES.filter(({ origin }) => Math.abs(Math.floor(origin.x / regionSize) - regionX) <= 1
    && Math.abs(Math.floor(origin.z / regionSize) - regionZ) <= 1);
}

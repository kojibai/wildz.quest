import type { WildsMountainField, WildsSiteSurface } from './wilds-discovery-sites';

// Mix the complete location and feature ID. Sampling by lane keeps existing
// faces stable when a neighbouring rock is removed or visited in another order.
export function rockSeed(id: string) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h;
}

export function rockSample(seed: number, lane: number) {
  let h = seed + Math.imul(lane, 0x9e3779b9);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const q = (n: number) => Math.round(n * 1e6) / 1e6;
const point = (x: number, y: number, z: number) => Object.freeze({x:q(x), y:q(y), z:q(z)});

/** The climb and the walk down used to be two separate rows of pillars.
 * Keep the exposed drop open and build the summit and buttresses behind
 * the original climb. Never raise a triangle through a landing or a grip. */
export function climbingRidge(id: string, x: number, z: number, dir: number, run: number,
  summit: number, foundation: number, shelves: readonly WildsSiteSurface[], skirt: number): WildsMountainField {
  const seed = rockSeed(id);
  const sample = (lane: number) => rockSample(seed, lane);
  const columns = skirt ? 21 : 26, rows = skirt >= 12 ? 17 : 13;
  // Whole micrometre grid spacing makes every rendered vertex an exact
  // sample of the shared surface, including when facing negative X.
  const length = run + skirt, depth = skirt === 16 ? 25.6 : skirt ? 12 * (.69 + skirt * .10) : 6.9;
  const offset = skirt === 16 ? 10.5 : 1.25 + skirt * .58;
  const dx = length / (columns - 1), dz = depth / (rows - 1);
  const centerX = x + dir * length / 2, centerZ = z + dir * (depth / 2 - offset);
  const minX = centerX - length / 2, minZ = centerZ - depth / 2;
  // Bound the vertices of every cell touching a slab, including the cell
  // crossing the edge. Work is paid once per region, never on movement.
  const ceilings = new Float64Array(columns * rows).fill(Infinity);
  for (const {center:c, halfExtents:h} of shelves) {
    const left = Math.max(0, Math.floor((c.x - h.x - minX) / dx));
    const right = Math.min(columns - 1, Math.ceil((c.x + h.x - minX) / dx));
    const near = Math.max(0, Math.floor((c.z - h.z - minZ) / dz));
    const far = Math.min(rows - 1, Math.ceil((c.z + h.z - minZ) / dz));
    for (let j = near; j <= far; j++) for (let i = left; i <= right; i++) {
      const k = j * columns + i;
      ceilings[k] = Math.min(ceilings[k]!, c.y - .07);
    }
  }

  const preferred = skirt ? (run + skirt * (.29 + .20 * sample(1))) / length : .84;
  const line = skirt ? (offset + 1 + sample(2) * Math.min(4.8, skirt * .48)) / depth : .54;
  // Anchor the summit outside the capped cells, even for a cramped formation.
  let peak = preferred, crest = line, nearest = Infinity;
  for (let k = 0; k < ceilings.length; k++) {
    if (ceilings[k] !== Infinity) continue;
    const a = k % columns, b = Math.floor(k / columns);
    if (!a || !b || a === columns - 1 || b === rows - 1) continue;
    const u = dir > 0 ? a / (columns - 1) : 1 - a / (columns - 1);
    const v = dir > 0 ? b / (rows - 1) : 1 - b / (rows - 1);
    // Leave a full cell on the approach for a natural standing area.
    if (skirt && (u * length < run + 2 * dx || u * length > length - dx)) continue;
    const d = (u - preferred) ** 2 + (v - line) ** 2;
    if (d < nearest) { nearest = d; peak = u; crest = v; }
  }
  const phase = 6.28 * sample(3), slope = .55 + sample(4) * .47;
  // High massifs need room for their feet. Sites bounded by a village
  // or trail get a shorter summit instead of a narrow, vertical needle.
  const height = summit - foundation + 3 + skirt * (.94 + .87 * sample(5));
  const spur = .27 + sample(6) * .23, shoulder = .59 + .13 * sample(7);
  const spurHeight = .42 + .38 * sample(8);
  const saddle = .64 + .34 * sample(10), sidePeak = .57 + .24 * sample(11);
  const twin = crest > .48 ? .18 + .07 * sample(15) : .73 + .09 * sample(15);
  const spurWidth = 1.75 + sample(16) * 1.72, cant = sample(17) - .5;
  const strike = 3 + sample(12) * 4, flute = 10 + sample(13) * 9;
  const fracture = .065 + .09 * sample(14);
  const roundness = .8 + sample(9) * 1.55;
  const nodes: WildsMountainField['nodes'][number][] = [];
  let maxY = summit;
  for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
    const u = dir > 0 ? i / (columns - 1) : 1 - i / (columns - 1);
    const v = dir > 0 ? j / (rows - 1) : 1 - j / (rows - 1);
    const k = j * columns + i;
    // A meandering divide, a saddle and offset spurs put breaks in the
    // silhouette. The same warped coordinates carve channels down the flanks.
    const ridge = crest + .115 * Math.sin(9 * (u - peak)) * Math.cos(strike * u + phase);
    const side = (v - ridge) / (v < ridge ? ridge : 1 - ridge);
    const rise = (u - peak) / (u < peak ? peak : 1 - peak);
    const distance = Math.hypot(rise, side * slope);
    const ravine = Math.abs(Math.sin(flute * u + 3 * Math.sin(5*v + phase) + phase));
    const main = 1 - distance ** roundness - Math.min(1, distance * 3) * fracture * ravine;
    const farSpur = saddle - Math.hypot((u - sidePeak + cant * (v - twin)) * spurWidth, (v - twin) * 2.15);
    const secondary = spurHeight - Math.hypot((u - spur) * 1.64, (v - shoulder) * 2.1);
    // The exposed corner of the upper climb is an intentional open drop.
    const edge = v * depth - offset;
    const drop = edge < -1.75 && u * length > run - 2.5 && u * length < run + dx;
    // Ease into the outer edge of the walking trail, leaving the full width
    // of its treads visible. Keep the exposed flank open for jumps.
    const toe = Math.max(0, Math.min(1, (u * length - run) / Math.max(1,skirt*.27)));
    const approach = summit - foundation + (height - summit + foundation) * toe;
    const shoulderCap = skirt ? approach + Math.max(0,edge - 5.65, -edge - 2.5) * 2.9 : height;
    const scree = 1.05 * (sample(40 + k) - .5) + .36 * Math.sin(22*u + 8*v + phase);
    const taper = Math.min(1, 6*u, 6*(1-u), 5*v, 5*(1-v));
    const flank = .66 - Math.hypot((u - .34) * 1.45, (v - .23) * 2.45);
    const relief = drop ? 0 : Math.max(0, height * Math.max(main,secondary,flank,farSpur) + scree) * taper;
    // The highest point stays on the climb side of the saddle. A distant
    // secondary peak must never draw the player across the open drop.
    const crown = u === peak && v === crest;
    const join = edge >= -1.75 && edge <= 6 && u * length >= run - Math.max(2.6, 2 * dx)
      ? Math.min(1, (1 - u) * (columns - 1)) * (summit - foundation - .07) : 0;
    // A slightly pitched cap gives both feet support even when the
    // joystick stops a few centimetres short of the highest vertex.
    const cap = skirt && u <= peak && v <= crest && (peak - u) * length <= dx + 1e-6
      && (crest - v) * depth <= dz + 1e-6;
    const riseY = crown ? height : cap ? height - .08 - .08 * sample(600 + k)
      : Math.min(Math.max(relief, join), shoulderCap, height - .18);
    const topY = q(Math.max(foundation, Math.min(ceilings[k]!, foundation + riseY)));
    maxY = Math.max(maxY, topY);
    nodes.push(Object.freeze({x:q(minX + i * dx), z:q(minZ + j * dz), baseY:q(foundation), topY}));
  }
  return Object.freeze({id:id + ':spine', siteKey:id, spaceId:'wildz.space.outer.v1',
    center:point(centerX, (foundation + maxY) / 2, centerZ), halfExtents:point(length / 2, (maxY - foundation) / 2, depth / 2),
    columns, rows, nodes:Object.freeze(nodes)});
}

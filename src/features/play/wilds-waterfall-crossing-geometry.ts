import * as THREE from 'three';
import { visitWildsRidgeEdges, WILDS_ROCK_FOOT_Y } from './wilds-mountain-geometry';
import { rockSeed, rockSample } from './wilds-climbing-ridge';
import type { WildsMountainField, WildsDiscoveryPhysicalNeighborhood } from './wilds-discovery-sites';
import type { WildsClimbLedge } from './wilds-ledge-traversal';
import type { WildsClimbingLandmarkKind } from './wilds-climbing-landmarks';
import { applyWildsRockUV } from './wilds-rock-material';

type Point = Readonly<{ x: number; y: number; z: number }>;
type Rock = WildsDiscoveryPhysicalNeighborhood['solids'][number];
const outline = [[-1,-1],[.1,-1],[1,-1],[1,.14],[1,1],[-.1,1],[-1,1],[-1,-.16]] as const;
const layers = [0,.27,.63,.90,1] as const;
const PALETTES = {
  waterfall: ['#869192', '#4b5456', '#839658', '#e0ca9c'],
  ridge: ['#8f8ca4', '#414352', '#79905d', '#d4d3df'],
  ruin: ['#b2a17f', '#5e5040', '#77734f', '#e2c581'],
  coastal: ['#879e9b', '#384e52', '#6d8f76', '#d5d5b7']
} as const;

/** Vertex-colored limestone follows the exact top planes and lips. The seams
 * and moss ride in the same batch as the rock, with no asset load or frame work. */
export function createWildsWaterfallCrossingGeometry(rocks: readonly Rock[], ledges: readonly WildsClimbLedge[], origin: Point, style: WildsClimbingLandmarkKind | 'waterfall' = 'waterfall', ridge?: WildsMountainField) {
  const vertices: number[] = [], colors: number[] = [];
  const [stoneColor, darkColor, mossColor, chalkColor] = PALETTES[style];
  const limestone = new THREE.Color(stoneColor), dark = new THREE.Color(darkColor);
  const moss = new THREE.Color(mossColor), chalk = new THREE.Color(chalkColor);
  const vertex = (point: Point, color: THREE.Color) => {
    vertices.push(point.x - origin.x, point.y - origin.y, point.z - origin.z);
    colors.push(color.r, color.g, color.b);
  };
  const face = (a: Point, b: Point, c: Point, color: THREE.Color) => { vertex(a,color); vertex(b,color); vertex(c,color); };

  const site = rockSeed(rocks[0]?.siteKey ?? style);
  const tint = new THREE.Color().setHSL(.055 + rockSample(site,1) * .095, .09 + rockSample(site,2) * .19, .34);
  limestone.lerp(tint, .12 + .46 * rockSample(site,3));
  const exposure = .86 + .36 * rockSample(site,4);
  limestone.multiplyScalar(exposure);
  const growth = .12 + .46 * rockSample(site,5);
  const scratch = new THREE.Color();

  if (ridge) {
    // Identical diagonal to wildsMountainFieldValue. No independent render noise.
    const {nodes, columns, rows} = ridge;
    const skin = nodes.map(n => ({x:n.x, y:n.topY, z:n.z}));
    const stratum = .8 + rockSample(site,6) * 1.1;
    const shade = skin.map((p,i) => {
      const h = p.y - origin.y;
      const layer = Math.sin(stratum*h + .7*(p.x-origin.x) + .39*(p.z-origin.z));
      const grain = rockSample(site,i+17);
      const left = skin[i%columns ? i-1 : i]!, right = skin[i%columns === columns-1 ? i : i+1]!;
      const near = skin[i<columns ? i : i-columns]!, far = skin[i+columns<skin.length ? i+columns : i]!;
      const slope = Math.hypot((right.y-left.y)/(right.x-left.x), (far.y-near.y)/(far.z-near.z));
      const rock = dark.clone().lerp(limestone,.52 + .19 * layer + .27 * grain);
      const mossCover = Math.max(0,1-slope) * Math.max(0,1-Math.abs(h-3)/7);
      const frost = THREE.MathUtils.smoothstep(h+layer+grain*2, 15, 27) / (1+slope*.37);
      return rock.lerp(moss, mossCover * (.35 + growth)).lerp(chalk, frost);
    });
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < columns - 1; i++) {
      const a = j * columns + i, b = a + columns;
      for (const k of [a,b,a+1,a+1,b,b+1]) vertex(skin[k]!,shade[k]!);
    }
    // The summit join can reach the outer row, and ground behind the
    // climb may be lower than its approach. Close every edge in this batch.
    visitWildsRidgeEdges(columns, rows, (i, j) => {
      const a = skin[i]!, b = skin[j]!;
      const footA = { ...a, y: Math.min(WILDS_ROCK_FOOT_Y, a.y - .25) };
      const footB = { ...b, y: Math.min(WILDS_ROCK_FOOT_Y, b.y - .25) };
      vertex(a, shade[i]!); vertex(footA, dark); vertex(b, shade[j]!);
      vertex(b, shade[j]!); vertex(footA, dark); vertex(footB, dark);
    });
  }

  let lastStep: Rock | undefined;
  if (ridge) for (let i=rocks.length-1; i>=0; i--) {
    if (/:return-\d+$/.test(rocks[i]!.id)) { lastStep = rocks[i]; break; }
  }
  for (const rock of rocks) {
    const seed = rockSeed(rock.id);
    const { center, halfExtents: half } = rock;
    const wet = rock.id.includes(':wet-');
    const path = !!ridge && /:return-\d+$/.test(rock.id);
    const topY = center.y + half.y;
    const footY = Math.min(center.y - half.y, WILDS_ROCK_FOOT_Y);
    const cap = limestone.clone().lerp(moss, wet ? .15 : growth * (.6 + .4 * rockSample(seed,0)));
    if (path) {
      // Continuous rock on the outer flank. Omit the old stack of hidden
      // pillar faces. The inner flank is backed by the adjoining ridge.
      const sign = Math.sign(center.z - origin.z);
      const left = center.x - sign*half.x, right = center.x + sign*half.x;
      const outer = center.z + sign*half.z, inner = center.z - sign*half.z;
      const a = {x:left,y:topY,z:outer}, b = {x:right,y:topY,z:outer};
      const c = {...a,z:inner}, d = {...b,z:inner};
      face(a,b,c,cap); face(b,d,c,cap);
      const lip = topY - Math.min(.46,2*half.y);
      face(c,{...c,y:lip},a,limestone); face(a,{...c,y:lip},{...a,y:lip},limestone);
      // Key the fracture to the shared edge so adjacent ledges join.
      const edge = (p:Point) => {
        const lane = Math.round((p.x - origin.x)*1000);
        return {x:p.x, y:center.y - half.y + (p.y - center.y + half.y) * (.32 + .3 * rockSample(site,lane)),
          z:p.z - sign * rockSample(site,lane+1)*.16};
      };
      const e = edge(a), f = edge(b);
      face(a,e,b,limestone); face(b,e,f,scratch.copy(limestone).multiplyScalar(.86));
      const g = {...a,y:footY}, h = {...b,y:g.y};
      face(e,g,f,scratch.copy(dark).lerp(limestone,.42)); face(f,g,h,scratch.multiplyScalar(.87));
      face(c,d,{...c,y:g.y},dark); face(d,{...d,y:g.y},{...c,y:g.y},dark);
      if (rock === lastStep) {
        face(b,h,d,limestone); face(d,h,{...d,y:g.y},dark);
      }
      continue;
    }
    const rings = layers.map((layer, level) => outline.map(([x, z], point) => {
      const lane = level*32 + point*3;
      const erosion = (style === 'ruin' ? .11 : ridge ? .31 : .14) * rockSample(seed,lane);
      const chip = layer === 1 ? 0 : erosion;
      const band = level === 0 || layer === 1 ? 0 : (rockSample(seed,lane+1)-.5)*Math.min(.48,half.y*.14);
      return { x:center.x+x*(half.x-chip*Math.min(1,half.x)), y:level === 0 ? footY : center.y+half.y*(2*layer-1)+band,
        z:center.z+z*(half.z-chip*Math.min(1,half.z)) };
    }));
    for (let row = 1; row < rings.length; row++) for (let side = 0; side < outline.length; side++) {
      const next = (side + 1) % outline.length;
      const a = rings[row - 1]![side]!, b = rings[row - 1]![next]!, c = rings[row]![side]!, d = rings[row]![next]!;
      const plate = .14 + row*.14 + rockSample(seed,170+row*8+side)*.25;
      const color = scratch.copy(dark).lerp(limestone,plate).multiplyScalar(wet ? .77 : 1);
      face(a,c,b,color); face(b,c,d,color.multiplyScalar(1.06));
    }
    const crown = { x: center.x, y: topY, z: center.z };
    const top = rings.at(-1)!;
    for (let side = 0; side < outline.length; side++) {
      vertex(top[(side + 1) % top.length]!,limestone);
      vertex(top[side]!,limestone);
      vertex(crown,cap);
    }
  }

  // Small chalky faces identify the exact grippable edge at a glance. They sit
  // close to the existing rock cap and never become an independent collider.
  for (const ledge of ledges) {
    const normalX = Math.sin(ledge.heading), normalZ = Math.cos(ledge.heading);
    const tangentX = Math.cos(ledge.heading), tangentZ = -Math.sin(ledge.heading);
    const seed = rockSeed(ledge.id);
    const count = ledge.vault ? 3 : 7;
    for (let i = 0; i < count; i++) {
      const center = ((i + .42 * (rockSample(seed,i)-.5)) / (count - 1) * 2 - 1) * ledge.halfWidth * .79;
      const width = .09 + .08 * rockSample(seed,i+10);
      const at = (along: number, y: number) => ({ x: ledge.x + tangentX * along + normalX * .009,
        y: ledge.y + y, z: ledge.z + tangentZ * along + normalZ * .009 });
      face(at(center - width,-.02),at(center + width,-.026),at(center + width * .58,-.093),chalk);
      face(at(center - width,-.02),at(center + width * .58,-.093),at(center - width * .74,-.062),chalk);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return applyWildsRockUV(geometry);
}

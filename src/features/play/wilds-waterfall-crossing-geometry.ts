import * as THREE from 'three';
import type { WildsDiscoveryPhysicalNeighborhood } from './wilds-discovery-sites';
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
export function createWildsWaterfallCrossingGeometry(rocks: readonly Rock[], ledges: readonly WildsClimbLedge[], origin: Point, style: WildsClimbingLandmarkKind | 'waterfall' = 'waterfall') {
  const vertices: number[] = [], colors: number[] = [];
  const [stoneColor, darkColor, mossColor, chalkColor] = PALETTES[style];
  const limestone = new THREE.Color(stoneColor), dark = new THREE.Color(darkColor);
  const moss = new THREE.Color(mossColor), chalk = new THREE.Color(chalkColor);
  const vertex = (point: Point, color: THREE.Color) => {
    vertices.push(point.x - origin.x, point.y - origin.y, point.z - origin.z);
    colors.push(color.r, color.g, color.b);
  };
  const face = (a: Point, b: Point, c: Point, color: THREE.Color) => { vertex(a,color); vertex(b,color); vertex(c,color); };

  for (const [seed, rock] of rocks.entries()) {
    const { center, halfExtents: half } = rock;
    const wet = rock.id.includes(':wet-');
    const rings = layers.map((layer, level) => outline.map(([x, z], point) => {
      const split = level === layers.length - 1 ? 1 : style === 'ruin'
        ? .965 + Math.sin(seed * 2.17 + point * .92 + level * 2) * .025
        : .9 + Math.sin(seed * 2.17 + point * .92 + level * 2) * .09;
      const band = level === 0 || layer === 1 ? 0 : Math.sin(seed + point * 1.2) * .04;
      return { x: center.x + x * half.x * split, y: center.y + half.y * (2 * layer - 1) + band, z: center.z + z * half.z * split };
    }));
    for (let row = 1; row < rings.length; row++) for (let side = 0; side < outline.length; side++) {
      const next = (side + 1) % outline.length;
      const a = rings[row - 1]![side]!, b = rings[row - 1]![next]!, c = rings[row]![side]!, d = rings[row]![next]!;
      const plate = .19 + row * .13 + Math.sin(seed * 3 + row * 4 + side * 1.4) * .105;
      const color = dark.clone().lerp(limestone, plate).multiplyScalar(wet ? .77 : 1);
      face(a,c,b,color); face(b,c,d,color.clone().multiplyScalar(1.06));
    }
    const crown = { x: center.x, y: center.y + half.y, z: center.z };
    const top = rings.at(-1)!;
    for (let side = 0; side < outline.length; side++) {
      const f = .19 + .24 * (.5 + .5 * Math.sin(seed * 1.7 + side * 2.1));
      const color = limestone.clone().lerp(moss, wet ? .15 : f);
      face(top[(side + 1) % top.length]!, top[side]!, crown, color);
    }
  }

  // Small chalky faces identify the exact grippable edge at a glance. They sit
  // close to the existing rock cap and never become an independent collider.
  for (const ledge of ledges) {
    const normalX = Math.sin(ledge.heading), normalZ = Math.cos(ledge.heading);
    const tangentX = Math.cos(ledge.heading), tangentZ = -Math.sin(ledge.heading);
    const count = ledge.vault ? 3 : 7;
    for (let i = 0; i < count; i++) {
      const center = (i / (count - 1) * 2 - 1) * ledge.halfWidth * .79;
      const width = .09 + .08 * Math.pow(Math.sin(i * 8.9), 2);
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

import type { KaiDayPhase } from "./kai-moment-expression";
import type { WildsQualityTier } from "./wilds-quality-profile";
import { figureStars, northernStars, southernStars } from "./wilds-star-catalog";

const STAR_COUNTS: Readonly<Record<WildsQualityTier, number>> = { low: 96, medium: 160, high: 240 };
const STAR_RADIUS = 46;

export type WildsStarField = Readonly<{
  count: number;
  positions: Float32Array;
  brightness: Float32Array;
}>;

export function wildsStarCountForTier(tier: WildsQualityTier) {
  return STAR_COUNTS[tier];
}

// The pole is +Y in the catalog frame. Rotate the whole sphere in the
// scene, never each star on a clock tick. +Z is west in Wildz.
function projectCatalog(catalog: Float32Array, count: number, positions: Float32Array, offset: number, brightness?: Float32Array) {
  for (let i = 0; i < count; i++) {
    const ra = catalog[i*3]! * (Math.PI / 12);
    const dec = catalog[i*3+1]! * (Math.PI / 180);
    const r = STAR_RADIUS * Math.cos(dec);
    const j = (offset+i)*3;
    positions[j] = r * Math.cos(ra);
    positions[j+1] = STAR_RADIUS * Math.sin(dec);
    positions[j+2] = -r * Math.sin(ra);
    if (brightness) brightness[offset+i] = Math.min(1, .17 + .66 * Math.pow(10, -.23 * catalog[i*3+2]!));
  }
}

// Two complementary hemispheres keep the visible density as the sky turns.
export function projectWildsStarField(tier: WildsQualityTier, sphere = false): WildsStarField {
  const perSide = wildsStarCountForTier(tier);
  const count = sphere ? perSide * 2 : perSide;
  const positions = new Float32Array(count * 3);
  const brightness = new Float32Array(count);
  projectCatalog(northernStars, perSide, positions, 0, brightness);
  if (sphere) projectCatalog(southernStars, perSide, positions, perSide, brightness);
  return { count, positions, brightness };
}

// The six established phase selectors address Cassiopeia, Cygnus, Leo,
// Scorpius, the Big Dipper and Orion. The live sky keeps all six together.
const figures: Record<KaiDayPhase, number> = { sunrise:0, morning:1, midday:2, afternoon:3, twilight:4, night:5 };
const paths = [
  [0,1,2,3,4], [0,1,2,1,3,1,4], [0,1,2,3,4,5,6,7,2],
  [0,1,2,3,4,5,6,7,8,9,10,11,12], [0,1,2,3,4,5,6,3], [7,0,4,3,2,1,7,1,2,5,6,4]
];

export type WildsConstellation = Readonly<{ segmentCount: number; positions: Float32Array }>;
export function projectWildsConstellation(phase: KaiDayPhase): WildsConstellation {
  const points = projectWildsConstellationStars(phase);
  const path = paths[figures[phase]]!;
  const positions = new Float32Array((path.length-1)*6);
  for (let i=0;i<path.length-1;i++) {
    for (let j=0;j<2;j++) {
      const k = path[i+j]!*3;
      positions.set(points.subarray(k,k+3), i*6+j*3);
    }
  }
  return {segmentCount:path.length-1,positions};
}

export function projectWildsConstellationStars(phase?: KaiDayPhase): Float32Array {
  const groups = phase ? [figureStars[figures[phase]]!] : figureStars;
  const positions = new Float32Array(groups.reduce((n,group)=>n+group.length,0));
  let offset = 0;
  for (const group of groups) {
    projectCatalog(group,group.length/3,positions,offset);
    offset += group.length/3;
  }
  return positions;
}

import type { WildsWaterfallChute } from "./wilds-discovery-monuments";
type Point = WildsWaterfallChute["pool"];

// Both banks and water use the same sampled cross-sections, including the
// bow between anchors. The admitted pool height terminates the free fall.
export function spillwayProfile(chute: WildsWaterfallChute, poolY: number) {
  const {seed, source, flowPath} = chute;
  const unit = (shift: number) => ((seed >>> shift) & 255) / 255;
  // Clip the fall where it actually intersects the surface. The final
  // underwater anchor can be over a metre away from that point.
  const angle = Math.atan2(chute.pool.z-source.z, chute.pool.x-source.x);
  const crossX = -Math.sin(angle), crossZ = Math.cos(angle);
  function curtain(p: Point, side: number, spread: number) {
    const offset = side * chute.width * spread * .5;
    return {x:p.x + offset*crossX, y:p.y, z:p.z + offset*crossZ};
  }
  let impact = source, spread = .68 + .23 * unit(18);
  let travel = unit(3) * 12;
  const rate = 1.28 - (chute.current ?? .5) * .6;
  function section(center:Point, width:number, v:number) {
    return { center, left:curtain(center,-1,width), right:curtain(center,1,width), v };
  }
  const sections = [section(source, spread, travel)];
  for (let i = 1; i < flowPath.length; i++) {
    const a = flowPath[i-1]!, b = flowPath[i]!;
    const t = b.y > poolY ? 1 : (a.y-poolY)/(a.y-b.y);
    impact = {x:a.x + (b.x-a.x)*t, y:Math.max(poolY,b.y), z:a.z + (b.z-a.z)*t};
    const next = b.y <= poolY ? 1.24 + .32 * unit(5) : .78 + .58 * unit((11 * i) % 24);
    const distance = Math.hypot(a.x-impact.x, a.y-impact.y, a.z-impact.z);
    const nextTravel = travel + rate * distance / Math.sqrt(1 + .4 * (source.y - a.y));
    // Let gravity turn the lip into a falling arc. The parabola stays
    // above the tested straight section and shares its bank endpoints.
    const samples = !chute.current ? 1 : chute.crossing ? 3 : i <= 3 ? 2 : 1;

    for(let j=1;j<=samples;j++) {
      const r = j/samples;
      const bow = Math.sin(Math.PI*r);
      const wobble = bow * (unit((i*9)%24)-.5) * .22;
      // Keep the longer hillside runs close to the rock. A steeper
      // lip can have a fuller arc before the water comes back down.
      const lift = Math.min((a.y-impact.y)*.52, chute.crossing ? 2 : .38);
      const point = j === samples ? impact : {
        x:a.x+(impact.x-a.x)*r+crossX*wobble,
        y:a.y+(impact.y-a.y)*r+lift*r*(1-r),
        z:a.z+(impact.z-a.z)*r+crossZ*wobble
      };
      const w = spread+(next-spread)*r + .06*bow;
      const along = travel+(nextTravel-travel)*r;
      sections.push(section(point,w,along));
    }
    travel = nextTravel;
    if (b.y <= poolY) break;
    spread = next;
  }
  return sections;
}

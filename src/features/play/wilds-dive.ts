import type { WildsSiteRuntimeProjection } from "./wilds-site-runtime";
import type { WildsVerticalTraversalState } from "./wilds-vertical-traversal";

// One mutable presentation sample for the bubbles and the active companion.
// Traversal owns depth and bounds. This never applies a force to the player.
export function createDiveSample() {
  return { depth: 0, clearance: 0, dx: 0, dz: 0, bubbles: false };
}
export type DiveSample = ReturnType<typeof createDiveSample>;

export function localWaterFlow(volumes: WildsSiteRuntimeProjection["physical"]["waterVolumes"],
  spaceId: string, x: number, z: number) {
  for (const v of volumes) {
    if (spaceId !== v.spaceId || Math.abs(x - v.center.x) > v.halfExtents.x ||
      Math.abs(z - v.center.z) > v.halfExtents.z) continue;
    const dx = v.pool.x - v.lip.x, dz = v.pool.z - v.lip.z;
    const length = Math.hypot(dx, dz);
    if (length > .001) return { x: v.current * dx / length, z: v.current * dz / length };
  }
}

export function writeDiveSample(out: DiveSample, vertical: WildsVerticalTraversalState, surfaceY: number,
  flow: ReturnType<typeof localWaterFlow>, weather: { windX: number; windZ: number } | undefined, bubbles: boolean) {
  out.depth = Math.max(0, surfaceY - vertical.worldY);
  out.clearance = Math.max(0, vertical.offset - vertical.safeMin);
  // Exposed water carries a lighter surface drift, attenuating with depth.
  const drift = .09 / (1 + out.depth * .4);
  out.dx = flow?.x ?? (weather?.windX ?? 0) * drift;
  out.dz = flow?.z ?? (weather?.windZ ?? 0) * drift;
  out.bubbles = bubbles;
}

// Each bubble is released into world space. It stays behind when the swimmer
// turns, drifts with the water and disappears on reaching the surface.
export function createSwimWake() {
  return {
    x:0,y:0,z:0, space:"", distance:0, sequence:0,
    bubbles:Array.from({length:10},()=>({x:0,y:0,z:0,age:Infinity,phase:0}))
  };
}

export function writeSwimWake(wake:ReturnType<typeof createSwimWake>,
  pose: {x:number;y:number;z:number;spaceId:string}|undefined,
  water: DiveSample, surface:number, dt:number,
  player:{x:number;z:number}, floor:number, positions:Float32Array) {
  if (!pose || !water.bubbles || pose.y >= surface || dt > .25) {
    wake.space="";
    return 0;
  }
  const dx=pose.x-wake.x, dz=pose.z-wake.z, dy=pose.y-wake.y;
  const travel=Math.hypot(dx,dz,dy);
  if (pose.spaceId!==wake.space || travel>2) {
    for (const b of wake.bubbles) b.age=Infinity;
    wake.distance=0;
    wake.space=pose.spaceId;
  } else if (travel>.0001) {
    // A gentle idle bob is not a stroke. Emit by distance, independent of FPS.
    const advance=Math.hypot(dx,dz,Math.max(0,Math.abs(dy)-.28*dt));
    wake.distance+=advance;
    if (wake.distance>=.19) {
      const n=wake.sequence++, b=wake.bubbles[n%wake.bubbles.length];
      b.phase=n*2.399963;
      const side=Math.sin(b.phase)*.23;
      b.x=pose.x-(dx*.18+dz*side)/travel;
      b.z=pose.z-(dz*.18-dx*side)/travel;
      b.y=pose.y+.12+.09*Math.cos(b.phase);
      b.age=0;
      wake.distance%=.19;
    }
  }
  wake.x=pose.x; wake.z=pose.z; wake.y=pose.y;
  let at=0;
  for (const b of wake.bubbles) {
    if (b.age>=1.05 || b.y>=surface) continue;
    b.age+=dt;
    b.y+=dt*(.31+.32*b.age+.09*Math.sin(b.phase));
    b.x+=dt*(water.dx+.072*Math.cos(b.phase+5*b.age));
    b.z+=dt*(water.dz+.072*Math.sin(b.phase+4*b.age));
    if (b.y>=surface) continue;
    positions[at++]=b.x-player.x;
    positions[at++]=b.y-floor;
    positions[at++]=b.z-player.z;
  }
  return at/3;
}

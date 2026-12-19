import { INV_PHI, wildsSurfaceGLSL } from "./wilds-natural-form";
import { spillwayProfile } from "./wilds-spillway-profile";
import { applyWildsRockUV } from "./wilds-rock-material";
import { frameHeight } from "./wilds-addressed-terrain";
import { WILDS_TERRAIN_WATER_SURFACE_ELEVATION as sea } from "./wilds-terrain-authority";
import type { WildsDiscoveryWaterSurface } from "./wilds-discovery-site-visuals";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { WildsMonumentDescriptor, WildsMonumentPart, WildsWaterfallChute } from "./wilds-discovery-monuments";
import type { WildsQualityTier } from "./wilds-quality-profile";

export type WildsMonumentLightState = Readonly<{ id: string; lights: readonly number[]; aligned: boolean; activationAtMs?: number }>;
export type WildsDiscoveryBatch = Readonly<{ material: "stone" | "bronze" | "light" | "water"; geometry: THREE.BufferGeometry }>;
const LIGHT_COLORS = ["#edbc62", "#77d9dd", "#b4a0ef"] as const;

function tintGeometry(geometry: THREE.BufferGeometry, tint: string, stone = false) {
  const position = geometry.getAttribute("position"), color = new THREE.Color(tint);
  const colors = new Float32Array(position.count * 3);
  for (let index = 0; index < position.count; index++) {
    const shade = stone ? .8 + Math.sin(position.getY(index) * 8.7 + position.getX(index) * .57) * .06 : 1;
    colors[index * 3] = color.r * shade;
    colors[index * 3 + 1] = color.g * shade;
    colors[index * 3 + 2] = color.b * shade;
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
}

function partGeometry(part: WildsMonumentPart, tier: WildsQualityTier, tint: string) {
  const segments = tier === "low" ? 12 : tier === "medium" ? 20 : 24;
  // A pair of weathered spurs cradles the spring. The offset crown
  // and flared buried base fit the original twelve-triangle budget.
  if (part.solidId?.startsWith("waterfall-chute:")) {
    const {x,y,z} = part.size;
    const points:number[] = [];
    const seed = part.position.x * 5 + part.position.z * 13;
    const radius = (i:number) => .43 + .06*Math.sin(seed + i * 37);
    const ring = Array.from({length:4},(_,i) => {
      const angle = i * Math.PI * .5 + seed;
      return [x*radius(i)*Math.cos(angle), y*(.31+.055*Math.cos(angle*3)),z*radius(i)*Math.sin(angle)];
    });
    const peak = [x*.21*Math.sin(seed), y*.5, z*.16*Math.cos(seed)];
    for (let j=0;j<4;j++) {
      const a = ring[j]!, b = ring[(j+1)%4]!;
      const foot = (v:number[]) => [v[0]!*1.85,-y*.5,v[2]!*1.85];
      points.push(...a,...peak,...b,...a,...b,...foot(a),...foot(a),...b,...foot(b));
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute("position",new THREE.Float32BufferAttribute(points,3));
    out.translate(part.position.x,part.position.y,part.position.z);
    out.computeVertexNormals();
    tintGeometry(out,tint,true);
    return applyWildsRockUV(out);
  }
  const indexed = part.shape === "ring" ? new THREE.TorusGeometry(.5, .024, 3, segments)
    : part.shape === "prism" ? new THREE.OctahedronGeometry(.5, 0)
      : part.shape === "inlay" ? new THREE.RingGeometry(.36, .5, segments, 1)
        : new THREE.BoxGeometry(1, 1, 1);
  const geometry = indexed.index ? indexed.toNonIndexed() : indexed.clone();
  indexed.dispose();
  if (part.shape === "inlay") {
    geometry.rotateX(-Math.PI / 2);
    geometry.scale(part.size.x, 1, part.size.z);
  } else geometry.scale(part.size.x, part.size.y, part.size.z);
  geometry.rotateX(part.rotation.x); geometry.rotateY(part.rotation.y); geometry.rotateZ(part.rotation.z);
  geometry.translate(part.position.x, part.position.y, part.position.z);
  tintGeometry(geometry, tint, part.material === "stone");
  return geometry;
}

function mergeRole(material: WildsDiscoveryBatch["material"], pieces: THREE.BufferGeometry[]): WildsDiscoveryBatch {
  const geometry = mergeGeometries(pieces, false)!;
  for (const piece of pieces) piece.dispose();
  geometry.computeBoundingSphere();
  return Object.freeze({ material, geometry });
}

/** Static parts merge by material role. Light state changes rebuild only this small local kit. */
export function createWildsMonumentBatches(monument: WildsMonumentDescriptor, tier: WildsQualityTier, lightState?: WildsMonumentLightState | null): readonly WildsDiscoveryBatch[] {
  const roles = new Map<WildsMonumentPart["material"], THREE.BufferGeometry[]>();
  let prism = 0;
  for (const part of monument.parts) {
    const lightIndex = part.shape === "prism" && monument.type === "prism" ? prism++ : -1;
    const tint = lightIndex >= 0 ? LIGHT_COLORS[(lightState?.id === monument.id ? lightState.lights[lightIndex] ?? 0 : 0) % 3]! : part.tint;
    const pieces = roles.get(part.material) ?? [];
    pieces.push(partGeometry(part, tier, tint)); roles.set(part.material, pieces);
  }
  return Object.freeze([...roles].map(([role, pieces]) => mergeRole(role, pieces)));
}

type Point = WildsWaterfallChute["pool"];

// Built only for visible falls. Keep the pool at the admitted swim height.
// One curtain per span, then spend the saved columns on banks and a stream.
function waterGeometry(chute: WildsWaterfallChute, origin: Point, pool: WildsDiscoveryWaterSurface) {
  const positions: number[] = [], uv: number[] = [], kind: number[] = [], colors: number[] = [];
  const { seed } = chute;
  const ground = (x: number, z: number) => frameHeight(x, z, chute.origin);
  const reachSteps = chute.current ? chute.crossing ? 12 : 9 : 3;
  const unit = (shift: number) => ((seed >>> shift) & 255) / 255;
  const tint = new THREE.Color("#86bbb6").lerp(new THREE.Color("#a4cdda"), unit(15));
  function vertex(p: Point, u: number, v: number, mode: number) {
    positions.push(p.x - origin.x, p.y - origin.y, p.z - origin.z);
    uv.push(u, v); kind.push(mode); colors.push(tint.r, tint.g, tint.b);
  }
  function strip(a: Point, b: Point, c: Point, d: Point, start: number, end: number, mode: number) {
    vertex(a, 0, start, mode); vertex(c, 0, end, mode); vertex(b, 1, start, mode);
    vertex(b, 1, start, mode); vertex(c, 0, end, mode); vertex(d, 1, end, mode);
  }

  // Compare fixed-distance runs, starting in a seeded direction for flat ground.
  // Fernveil has a real limestone spillway opening to the east.
  let dx = 1, dz = 0, low = Infinity;
  const reach = chute.current ? 24 + 9 * unit(8) : 7.8 + 2.4 * unit(8);
  for (let i = 0; i < (chute.crossing ? 1 : 4); i++) {
    const dir = chute.crossing ? 0 : (seed + i) & 3;
    const x = [1, 0, -1, 0][dir]!, z = [0, 1, 0, -1][dir]!;
    // Prefer an open downhill course along the pass. Sample the intervening
    // ground too, so an unseen lake behind a ridge cannot pull water uphill.
    const downstream = (r: number) => ground(pool.x + x * (pool.width / 2 + r), pool.z + z * (pool.depth / 2 + r));
    const drop = downstream(reach) * .24 + downstream(4) * .52 + downstream(reach / 2) * .24
      + (chute.current && x && !chute.crossing ? 4 : 0);
    if (drop < low) { low = drop; dx = x; dz = z; }
  }
  const radius = (dx ? pool.width : pool.depth) / 2;
  const half = (dx ? pool.depth : pool.width) / 2;
  const at = (run: number, side: number) => ({ x: pool.x + dx * run - dz * side, y: pool.y, z: pool.z + dz * run + dx * side });
  const rim = (run: number, side: number) => at(run * radius, side * half);
  const throat = .21 + unit(0) * .13;
  const edge = [rim(1,-throat), rim(1,throat), rim(.64 + .19*unit(7),1), rim(-.67 - .2*unit(17),.95),
    rim(-1,.28*unit(23)-.14), rim(-.69 - .23*unit(12),-1), rim(.55 + .26*unit(3),-.94)];
  const stone: number[] = [];
  function bankFace(a:Point,b:Point,c:Point) {
    for (const p of [a,b,c]) stone.push(p.x-origin.x,p.y-origin.y,p.z-origin.z);
  }
  const profile = spillwayProfile(chute,pool.y);
  // Reuse the two admitted shoulder rocks as banks. Each tapers into
  // the hillside at the bend where the channel turns to free fall.
  if (chute.current && !chute.crossing && profile.length>=5) {
    for (const shoulder of chute.parts) {
      const right = shoulder.position.z * (chute.pool.x-chute.source.x) > 0;
      const sideFace = (a:Point,b:Point,c:Point) => right ? bankFace(a,b,c) : bankFace(a,c,b);
      const rows = [0,2,3,4].map((index,i) => {
        const {center:p,left,right:far} = profile[index]!;
        const rim = right ? far : left;
        const grain = unit((i*7+(right ? 3 : 9))%24);
        const reach = i===0 ? 1.7 : .92+grain*.64;
        const top = i===0 ? origin.y+shoulder.position.y+shoulder.size.y/2 : p.y+.08+grain*.38;
        const out = (n:number,y:number) => ({x:p.x+(rim.x-p.x)*n, y, z:p.z+(rim.z-p.z)*n});
        const foot = out(reach+2.6+grain*2,Math.min(p.y-1.7,pool.y-.28));
        // Fan the toe back into the mountain. Avoid a planar cut at
        // either end of the channel when seen sideways from the valley.
        foot.x += Math.sign(chute.pool.x-chute.source.x) * (i===0 ? -2.4 : i===3 ? 1.1 : grain-.5);
        return [out(0,p.y-.17),out(reach,top),foot] as const;
      });
      for(let i=1;i<rows.length;i++){
        const [a,b,c]=rows[i-1]!, [d,e,f]=rows[i]!;
        sideFace(a,b,d); sideFace(d,b,e);
        sideFace(b,c,e); sideFace(e,c,f);
      }
      const [a,b,c]=rows[0]!, [d,e,f]=rows.at(-1)!;
      sideFace(a,c,b); sideFace(d,e,f);
    }
  }
  const bed = edge.map((p,i) => {
    // Fan out below a high bank. Keep the lip continuous, but let the
    // toe follow the hillside and meet the first stream section.
    const drop = Math.max(0,p.y-ground(p.x,p.z));
    const flare = .32 + unit(i*4)*.32 + Math.min(1.3,drop*.48);
    const x = p.x + (p.x-pool.x)*flare, z = p.z + (p.z-pool.z)*flare;
    return {x, y: Math.min(p.y, ground(x,z)) - .32, z};
  });
  const surface = (p: Point) => vertex(p, p.x-pool.x, p.z-pool.z, 2);
  for (let i = 1; i < edge.length-1; i++) {
    surface(edge[0]!); surface(edge[i+1]!); surface(edge[i]!);
  }
  // Leave a single opening for the outlet. Its first cross section is the
  // exact same pair of vertices as the pool, including on sloping ground.
  for (let i = 1; i < edge.length; i++) {
    const j = (i+1) % edge.length;
    bankFace(edge[i]!,edge[j]!,bed[i]!);
    bankFace(edge[j]!,bed[j]!,bed[i]!);
  }
  let left = edge[0]!, right = edge[1]!;
  // Follow the lower bank section by section. Stop below the waterline
  // when this catchment drains into open water, or taper into a closed sink.
  let lateral = 0, section = 0;
  const step = reach / (reachSteps + 1);
  for (let i = 1; i <= reachSteps; i++) {
    const run = radius + step * i;
    const drift = (unit((i * 7) % 24) - .5) * .95;
    let best = Infinity, center = lateral;
    for (const turn of [-1, 0, 1]) {
      const candidate = lateral + turn * step * .46 + drift;
      const p = at(run, candidate);
      const score = ground(p.x,p.z) + Math.abs(turn) * .07;
      if (score < best) { best = score; center = candidate; }
    }
    lateral = center;
    const width = half * throat * (.72 + .34 * unit((i * 5) % 24));
    const bank = (offset: number, prev: Point) => {
      const p = at(run, center + offset);
      p.y = Math.min(prev.y - .003, ground(p.x,p.z) + .038);
      return p;
    };
    const a = bank(-width, left), b = bank(width, right);
    if (i === 1) {
      bankFace(left,a,bed[0]!);
      bankFace(right,bed[1]!,b);
    }
    strip(left,right,a,b,i-1,i,3);
    left = a; right = b; section = i;
    if (Math.max(a.y, b.y) < sea) break;
  }
  const end = at(radius + step * (section + 1), lateral);
  end.y = Math.min(left.y,right.y,ground(end.x,end.z)) - .12;
  vertex(left,0,section,3); vertex(end,.5,section+1,3); vertex(right,1,section,3);

  for (let i=1; i<profile.length; i++) {
    const a=profile[i-1]!, b=profile[i]!;
    strip(a.left,a.right,b.left,b.right,a.v,b.v,0);
  }
  const impact = profile.at(-1)!.center;
  const foamRadius = Math.min(chute.width * 1.06, pool.width/2-Math.abs(impact.x-pool.x), pool.depth/2-Math.abs(impact.z-pool.z));
  for (const [x,z] of [[-1,-1],[-1,1],[1,-1],[1,-1],[-1,1],[1,1]] as const) {
    vertex({x:impact.x + x*foamRadius, y:pool.y+.018, z:impact.z + z*foamRadius},x,z,1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  // A single fan spans the basin. Distances to each of its six solid
  // banks interpolate exactly across the fan, including at the corners.
  // The seventh side is the open outlet shared with the stream.
  const near = new Float32Array(positions.length), far = new Float32Array(positions.length);
  for (let j = 1; j < edge.length; j++) {
    const a = edge[j]!, b = edge[(j + 1) % edge.length]!;
    const x = b.x - a.x, z = b.z - a.z;
    const length = Math.hypot(x, z);
    for (let i = 0; i < kind.length; i++) {
      if (kind[i] !== 2) continue;
      const u = uv[2 * i] + pool.x - a.x, v = uv[2 * i + 1] + pool.z - a.z;
      (j < 4 ? near : far)[3 * i + (j - 1) % 3] = (v * x - u * z) / length;
    }
  }
  geometry.setAttribute("bankA", new THREE.BufferAttribute(near, 3));
  geometry.setAttribute("bankB", new THREE.BufferAttribute(far, 3));
  geometry.setAttribute("flowKind", new THREE.Float32BufferAttribute(kind, 1));
  geometry.computeVertexNormals(); geometry.computeBoundingSphere();
  const banks = new THREE.BufferGeometry();
  banks.setAttribute("position", new THREE.Float32BufferAttribute(stone,3));
  banks.computeVertexNormals();
  applyWildsRockUV(banks);
  tintGeometry(banks, "#c2caba", true);
  return {water:geometry, banks};
}

export function createWildsWaterfallBatches(chute: WildsWaterfallChute, origin: Point, tier: WildsQualityTier, pool: WildsDiscoveryWaterSurface): readonly WildsDiscoveryBatch[] {
  const rocks = chute.current ? [] : chute.parts.map(part => partGeometry(part, tier, part.tint));
  const {water,banks} = waterGeometry(chute,origin,pool);
  rocks.push(banks);
  return Object.freeze([mergeRole("stone", rocks), Object.freeze({ material: "water" as const, geometry: water })]);
}

export function createWildsFlowMaterial(time: { value: number }) {
  const material = new THREE.MeshStandardMaterial({ color: "#ffffff", vertexColors: true, transparent: true, opacity: .9, roughness: .34, metalness: .04, side: THREE.DoubleSide, depthWrite: false });
  material.onBeforeCompile = shader => {
    shader.uniforms.uWildsFlowTime = time;
    const banks = "varying vec3 vBankA, vBankB;\n";
    shader.vertexShader = banks + "attribute vec3 bankA, bankB;\n" + shader.vertexShader.replace("#include <common>", "#include <common>\nattribute float flowKind;\nvarying vec2 vWildsFlowUv;\nvarying float vWildsFlowKind;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvBankA = bankA; vBankB = bankB; vWildsFlowUv = uv;\nvWildsFlowKind = flowKind;");
    shader.fragmentShader = banks + wildsSurfaceGLSL + shader.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uWildsFlowTime;\nvarying vec2 vWildsFlowUv;\nvarying float vWildsFlowKind;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        if (vWildsFlowKind < .5) {
          float along = vWildsFlowUv.y;
          float t = uWildsFlowTime;
          float flow = along * 3.6 - t * 5.8;
          float x = vWildsFlowUv.x + .026 * sin(flow + sin(1.8 * along)) + .014 * sin(flow * 2.4);
          float turbulence = sin(15.*x + flow) * sin(27.*x - flow*.65) + .45*sin(flow*2.2 + x*39.);
          x += turbulence*.024;
          float ribs = sin(32. * x + sin(1.3 * along - t)) * .55 + sin(73. * x + flow * .32) * .32;
          float spray = smoothstep(.48,.94, ribs + .24 * sin(flow * 2.1 + x * 27.));
          float eddy = sin(5.1*along + sin(16.*x + flow)) * sin(flow*2.7 - x*31.);
          float veil = smoothstep(.0,.16,min(x,1.-x) + .065 * ribs);
          float silk = smoothstep(.28,1.,turbulence*.6+.41);
          spray = max(spray * (.38 + .62 * silk),smoothstep(.46,.94,eddy + .18*turbulence));
          float glint = .5 + .5 * sin(137. * x + flow * .51 + ribs);
          diffuseColor.rgb = mix(vec3(.025,.32,.37),vec3(.92,1.,.98),.13 + .46 * spray + .105 * glint + .36 * silk);
          totalEmissiveRadiance += diffuseColor.rgb * (.18 + .16 * spray);
          diffuseColor.a *= veil * (.70 + .24 * spray + .1 * ribs);
        } else if (vWildsFlowKind < 1.5) {
          float radius = length(vWildsFlowUv) + .046 * sin(vWildsFlowUv.x * 16. + uWildsFlowTime * 3.) * sin(vWildsFlowUv.y * 13.);
          float ripple = smoothstep(.78, .98, sin(radius * 27.0 - uWildsFlowTime * 3.0));
          float foam = (1.0 - smoothstep(.16, .73, radius)) * .94;
          diffuseColor.rgb = vec3(.86, .95, .9);
          diffuseColor.a *= (ripple * .42 + foam) * (1.0 - smoothstep(.68, 1.0, radius));
        } else {
          float current = sin(vWildsFlowUv.y * 13. - uWildsFlowTime * 3. + sin(vWildsFlowUv.x * 17.));
          diffuseColor.rgb *= vec3(.18,.63,.72) + .09 * current;
          if (vWildsFlowKind > 2.5) {
            float edge = abs(vWildsFlowUv.x * 2. - 1.);
            diffuseColor.rgb += smoothstep(.62,1.,edge) * (.25 + .2 * current);
            diffuseColor.a *= 1. - smoothstep(.72 + .09 * current, 1., edge);
          } else {
            vec3 distances = min(vBankA, vBankB);
            float bank = min(distances.x, min(distances.y, distances.z));
            float textureAtBank = wildsVariation(vWildsFlowUv * .12);
            float margin = ${INV_PHI} * (.81 + .48 * textureAtBank + .08 * current);
            float wet = smoothstep(.0, margin, bank);
            vec3 silt = vec3(.104, .112, .076) * (.87 + .28 * textureAtBank);
            diffuseColor.rgb = mix(silt, diffuseColor.rgb, wet);
            diffuseColor.a *= mix(.54, 1., wet);
          }
        }
      `);
  };
  material.forceSinglePass = true;
  material.customProgramCacheKey = () => "wilds-sheet-flow-v6";
  return material;
}

/** Sediment bands are shaded on existing faces, adding no geometry or scene lights. */
export function createWildsMonumentStoneMaterial(texture: THREE.Texture | null) {
  const material = new THREE.MeshStandardMaterial({ map: texture, color: "#ffffff", vertexColors: true, roughness: .98 });
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWildsRockPosition;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWildsRockPosition = position;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWildsRockPosition;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        float strata = sin(vWildsRockPosition.y * 10.0 + sin(vWildsRockPosition.x * .7) * .9);
        float seam = smoothstep(.88, 1.0, strata);
        diffuseColor.rgb *= 1.0 - seam * .16;
      `);
  };
  material.customProgramCacheKey = () => "wilds-sediment-v1";
  return material;
}

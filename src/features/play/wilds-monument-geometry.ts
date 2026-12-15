import { applyWildsRockUV } from "./wilds-rock-material";
import { wildsTerrainElevation } from "./wilds-terrain-authority";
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
  const { seed, flowPath, source } = chute;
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
  const reach = 7.8 + 2.4 * unit(8);
  for (let i = 0; i < (chute.crossing ? 1 : 4); i++) {
    const dir = chute.crossing ? 0 : (seed + i) & 3;
    const x = [1, 0, -1, 0][dir]!, z = [0, 1, 0, -1][dir]!;
    const drop = wildsTerrainElevation(pool.x + x * (pool.width / 2 + reach), pool.z + z * (pool.depth / 2 + reach));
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
  const bed = edge.map((p,i) => {
    // Fan out below a high bank. Keep the lip continuous, but let the
    // toe follow the hillside and meet the first stream section.
    const drop = Math.max(0,p.y-wildsTerrainElevation(p.x,p.z));
    const flare = .18 + unit(i*4)*.19 + Math.min(.57,drop*.23);
    const x = p.x + (p.x-pool.x)*flare, z = p.z + (p.z-pool.z)*flare;
    return {x, y: Math.min(p.y, wildsTerrainElevation(x,z)) - .32, z};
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
  const bend = (unit(22)-.5)*1.48;
  for (let i = 1; i <= 3; i++) {
    const center = i === 2 ? bend : i === 3 ? -.45*bend : 0;
    const width = half * throat * (i === 1 ? .9 : i === 2 ? .62 + .3*unit(10) : .48);
    const bank = (offset: number, prev: Point) => {
      const p = at(radius + reach * i / 4, center + offset);
      p.y = Math.min(prev.y - .012, wildsTerrainElevation(p.x,p.z) + .036);
      return p;
    };
    const a = bank(-width, left), b = bank(width, right);
    if (i === 1) {
      bankFace(left,a,bed[0]!);
      bankFace(right,bed[1]!,b);
    }
    strip(left,right,a,b,i-1,i,3);
    left = a; right = b;
  }
  const end = at(radius + reach,-bend);
  end.y = Math.min(left.y,right.y,wildsTerrainElevation(end.x,end.z)) - .12;
  vertex(left,0,3,3); vertex(end,.5,4,3); vertex(right,1,3,3);

  // Clip the fall where it actually intersects the surface. The final
  // underwater anchor can be over a metre away from that point.
  const angle = Math.atan2(chute.pool.z-source.z, chute.pool.x-source.x);
  const crossX = -Math.sin(angle), crossZ = Math.cos(angle);
  function curtain(p: Point, side: number, spread: number) {
    const offset = side * chute.width * spread * .5;
    return {x:p.x + offset*crossX, y:p.y, z:p.z + offset*crossZ};
  }
  let impact = source, spread = .68 + .23 * unit(18);
  for (let i = 1; i < flowPath.length; i++) {
    const a = flowPath[i-1]!, b = flowPath[i]!;
    const t = b.y > pool.y ? 1 : (a.y-pool.y)/(a.y-b.y);
    impact = {x:a.x + (b.x-a.x)*t, y:Math.max(pool.y,b.y), z:a.z + (b.z-a.z)*t};
    const next = b.y <= pool.y ? 1.08 + .23 * unit(5) : .88 + .22 * unit(11);
    strip(curtain(a,-1,spread),curtain(a,1,spread),curtain(impact,-1,next),curtain(impact,1,next),
      source.y-a.y,source.y-impact.y,0);
    if (b.y <= pool.y) break;
    spread = next;
  }
  const foamRadius = Math.min(chute.width * 1.06, pool.width/2-Math.abs(impact.x-pool.x), pool.depth/2-Math.abs(impact.z-pool.z));
  for (const [x,z] of [[-1,-1],[-1,1],[1,-1],[1,-1],[-1,1],[1,1]] as const) {
    vertex({x:impact.x + x*foamRadius, y:pool.y+.018, z:impact.z + z*foamRadius},x,z,1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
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
  const rocks = chute.parts.map(part => partGeometry(part, tier, part.tint));
  const {water,banks} = waterGeometry(chute,origin,pool);
  rocks.push(banks);
  return Object.freeze([mergeRole("stone", rocks), Object.freeze({ material: "water" as const, geometry: water })]);
}

export function createWildsFlowMaterial(time: { value: number }) {
  const material = new THREE.MeshStandardMaterial({ color: "#ffffff", vertexColors: true, transparent: true, opacity: .74, roughness: .3, metalness: .04, side: THREE.DoubleSide, depthWrite: false });
  material.onBeforeCompile = shader => {
    shader.uniforms.uWildsFlowTime = time;
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nattribute float flowKind;\nvarying vec2 vWildsFlowUv;\nvarying float vWildsFlowKind;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWildsFlowUv = uv;\nvWildsFlowKind = flowKind;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uWildsFlowTime;\nvarying vec2 vWildsFlowUv;\nvarying float vWildsFlowKind;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        if (vWildsFlowKind < .5) {
          float strands = sin(vWildsFlowUv.x * 83.0 + sin(vWildsFlowUv.y * 2.0) * 1.2);
          float froth = smoothstep(.5, .96, sin(vWildsFlowUv.y * 12.0 - uWildsFlowTime * 6.0 + sin(vWildsFlowUv.x * 32.0)));
          float edge = smoothstep(0.0, .065, vWildsFlowUv.x) * smoothstep(0.0, .065, 1.0 - vWildsFlowUv.x);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.9, .96, .91), froth * .55 + strands * .08);
          diffuseColor.a *= edge * (.64 + froth * .3 + strands * .08);
        } else if (vWildsFlowKind < 1.5) {
          float radius = length(vWildsFlowUv);
          float ripple = smoothstep(.78, .98, sin(radius * 27.0 - uWildsFlowTime * 3.0));
          float foam = (1.0 - smoothstep(.12, .52, radius)) * .6;
          diffuseColor.rgb = vec3(.86, .95, .9);
          diffuseColor.a *= (ripple * .42 + foam) * (1.0 - smoothstep(.68, 1.0, radius));
        } else {
          float current = sin(vWildsFlowUv.y * 13. - uWildsFlowTime * 3. + sin(vWildsFlowUv.x * 17.));
          diffuseColor.rgb *= vec3(.18,.63,.72) + .09 * current;
          if (vWildsFlowKind > 2.5) {
            float edge = abs(vWildsFlowUv.x * 2. - 1.);
            diffuseColor.rgb += smoothstep(.62,1.,edge) * (.25 + .2 * current);
            diffuseColor.a *= 1. - smoothstep(.9,1.,edge);
          }
        }
      `);
  };
  material.forceSinglePass = true;
  material.customProgramCacheKey = () => "wilds-sheet-flow-v2";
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

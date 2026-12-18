import * as THREE from "three";
import type { CreatureCoat, CreatureVisualIdentity } from "./creature-visual-identity";
import { wildsFaceUnit } from "./wilds-face-motion";

type Mark = Pick<CreatureCoat, "pattern" | "topology" | "asymmetry" | "density">;

// Sample on the mesh once. The two sides share a motif, with the displacement
// and coverage supplied by the carried markings. No frame or location input.
export function coatPattern(mark: Mark) {
  const offset = wildsFaceUnit(mark.pattern, 137) * Math.PI * 2;
  const scale = 1.5 + mark.density * 1.8;
  return (x: number, y: number) => {
    const u = (Math.abs(x) + x * mark.asymmetry) * scale, v = y * scale;
    let field: number;
    switch (mark.topology) {
      case "bloom": field = Math.cos(3 * Math.hypot(u, v) + .7 * Math.cos(5 * Math.atan2(v, u)) + offset); break;
      case "mask": field = Math.cos(v * 2 - Math.sin(u + offset)); break;
      case "comet": field = Math.cos(u * 2 + v + .5 * v * v + offset); break;
      case "crown": field = Math.cos(2 * v + Math.abs(Math.sin(u * 2)) * 2 + offset); break;
      case "tide": field = Math.sin(2 * v + Math.sin(u * 2 + offset)); break;
      case "constellation": field = Math.cos(3 * u + offset) * Math.sin(v * 3 - u); break;
      case "ribbon": field = Math.cos(3 * u - 1.2 * Math.sin(v + offset)); break;
      case "ember": field = Math.sin(3 * u + Math.sin(v + offset)) * Math.cos(v - u); break;
      default: return 0;
    }
    return THREE.MathUtils.smoothstep(field, .36 - mark.density, 1.17 - mark.density * .55);
  };
}

/** Discovery pigment follows the named sites. Compute the field only when
 * building a mesh, independently of the inherited coat and world clock. */
export function discoveryPigment(coat?: Pick<CreatureCoat, "discovery" | "asymmetry">) {
  const ink = coat?.discovery;
  if (!ink || !coat) return;
  const field = coatPattern({pattern: ink.motif, density: ink.density, asymmetry: coat.asymmetry,
    topology: ink.topology as CreatureCoat["topology"]});
  return (x: number, y: number) => (.35 + .58 * field(x, y)) * ink.density;
}

type Torso = Mark & Pick<CreatureCoat, "discovery" | "build" | "shoulder" | "hip" | "chest" | "tail">;
export function createWildsCreatureBody(body: CreatureVisualIdentity["anatomy"]["body"], coat: Torso | undefined,
  primary: string, secondary: string, accent: string, surface?: string, standing = false) {
  const geometry = body === "armored" ? new THREE.DodecahedronGeometry(.4, 1)
    : body === "serpentine" ? new THREE.CapsuleGeometry(.25, .62, 7, 12)
    : new THREE.SphereGeometry(.4, 32, 22);
  const p = geometry.getAttribute("position");
  const down = new THREE.Color("#ffe4bd").lerp(new THREE.Color(secondary), .12);
  if (standing) down.set("#ffefbf").multiplyScalar(1.48);
  const soft = surface === "fur" || surface === "feather";
  const colors = new Float32Array(p.count * 3);
  const base = new THREE.Color(primary), belly = new THREE.Color(secondary), pigment = new THREE.Color(accent);
  const color = new THREE.Color();
  const motif = coat && coatPattern(coat);
  const ink = discoveryPigment(coat);
  const sites = coat?.discovery?.placement;
  const shoulder = sites?.includes("shoulder");
  const dorsal = sites?.includes("spine"), flank = sites?.includes("flank"), bib = sites?.includes("chest");
  const depth = body === "serpentine" ? .25 : .4;
  const breadth = coat?.build === "guardian" || coat?.build === "athletic" ? .07 : coat?.build === "plush" ? -.04 : 0;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / depth, y = p.getY(i) / (body === "serpentine" ? .56 : .4), z = p.getZ(i) / depth;
    // Ease the chest into the shoulder and haunch without moving the leg pivots.
    const chest = THREE.MathUtils.smoothstep(z, -.36, .72);
    const underside = THREE.MathUtils.smoothstep(-y + z * .32, .13, .92);
    color.copy(base).lerp(belly, .36 * underside);
    // Carry the portrait's light bib into the existing vertex colors. Keep
    // the inherited markings above the down and the leg anchors unchanged.
    if (soft || standing) {
      const bibWidth = 1 - THREE.MathUtils.smoothstep(Math.abs(x) + .28 * Math.abs(y + .15), .32, .67);
      color.lerp(down, (standing ? .99 : .87) * bibWidth * THREE.MathUtils.smoothstep(z, .36, .83));
      // A scalloped collar follows the curvature of the shoulders.
      const ruff = y - .18 - .32*x*x + .105*Math.cos(19*x);
      const tip = THREE.MathUtils.smoothstep(z, .12, .68) * THREE.MathUtils.smoothstep(ruff,-.13,.01)
        * (1 - THREE.MathUtils.smoothstep(ruff,.10,.32));
      p.setZ(i,p.getZ(i) + tip*.047);
      color.lerp(down,tip).multiplyScalar(1 - .34 * Math.exp(-(((ruff+.105)/.11)**2))*chest);
    }
    if (coat && motif) {
      const width = THREE.MathUtils.lerp((coat.hip - 1) * .32, (coat.shoulder - 1) * .36 + breadth, chest);
      p.setX(i, p.getX(i) * (1 + width - .045 * (1 - z * z) * (1 - y)));
      const mask = (coat.chest ? chest : 0) + (coat.tail ? THREE.MathUtils.smoothstep(-z, .3, .94) : 0);
      color.lerp(pigment, mask * motif(x, y + z * .28) * (.32 + .38 * coat.density));
    }
    if (ink && (dorsal || flank || bib || shoulder)) {
      const site = dorsal ? Math.max(0, y, -z) * (1 - Math.abs(x)) :
        flank ? Math.abs(x) : Math.max(0, z) * (1 - Math.abs(x));
      const mantle = shoulder ? Math.max(0, y) * Math.abs(x) * 1.8 : 0;
      color.lerp(pigment, Math.max(shoulder && !flank && !bib && !dorsal ? 0 : site, mantle) * ink(x, y + .5 * z));
    }
    color.multiplyScalar(.99 + .08 * y - .12 * chest * Math.max(y, 0)).toArray(colors, i * 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  if (coat) geometry.computeVertexNormals();
  return geometry;
}

// The two forepaws share one mesh. Pigment and cuff rings are baked into the
// vertices so stepping, breathing and turning need no extra material passes.
export function createPortraitArm(primary: string, secondary: string, stripe?: string) {
  const geometry = new THREE.SphereGeometry(1, 12, 16);
  const p = geometry.getAttribute("position"), colors = new Float32Array(p.count * 3);
  const base = new THREE.Color(primary), cuff = new THREE.Color(secondary);
  const band = stripe && new THREE.Color(stripe);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const wrist = 1 - .16 * Math.exp(-((y + .39) ** 2) / .04);
    p.setXYZ(i, .106 * x * wrist, y * .2 - .104, .105 * z * wrist + .065 * (1 - y));
    const ink = band && Math.abs(y) < .05 ? band : y < -.68 ? base : y < -.25 ? cuff : base;
    const toes = Math.max(0, -y-.5) * Math.cos(10*x);
    p.setZ(i, p.getZ(i) + Math.max(0,z)*toes*.047);
    ink.clone().multiplyScalar(.96 + .33*toes).toArray(colors, i * 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

export function createPortraitTail(secondary: string, accent: string, stripe?: string) {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0,0,0), new THREE.Vector3(.18,.06,-.18),
    new THREE.Vector3(.44,.09,-.25), new THREE.Vector3(.54,-.035,-.24),
    new THREE.Vector3(.42,-.18,-.19)
  ]);
  const geometry = new THREE.TubeGeometry(curve, 20, .095, 9, false);
  const p = geometry.getAttribute("position"), colors = new Float32Array(p.count * 3);
  const base = new THREE.Color(secondary), edge = new THREE.Color(accent);
  const band = stripe && new THREE.Color(stripe), center = new THREE.Vector3();
  for (let ring = 0; ring <= 20; ring++) {
    const t = ring / 20;
    curve.getPointAt(t, center);
    const radius = (.8 + .72 * Math.sin(t * Math.PI)) * Math.sqrt(1 - THREE.MathUtils.smoothstep(t, .86, 1));
    const ink = band && (ring === 8 || ring === 11) ? band : base.clone().lerp(edge, t ** 4);
    for (let i = ring * 10; i < (ring + 1) * 10; i++) {
      p.setXYZ(i, center.x + radius * (p.getX(i) - center.x), center.y + radius * (p.getY(i) - center.y),
        center.z + radius * (p.getZ(i) - center.z));
      ink.toArray(colors, i * 3);
    }
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

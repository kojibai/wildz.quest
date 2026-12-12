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
    }
    return THREE.MathUtils.smoothstep(field, .36 - mark.density, 1.17 - mark.density * .55);
  };
}

type Torso = Mark & Pick<CreatureCoat, "build" | "shoulder" | "hip" | "chest" | "tail">;
export function createWildsCreatureBody(body: CreatureVisualIdentity["anatomy"]["body"], coat: Torso | undefined,
  primary: string, secondary: string, accent: string) {
  const geometry = body === "armored" ? new THREE.DodecahedronGeometry(.4, 1)
    : body === "serpentine" ? new THREE.CapsuleGeometry(.25, .62, 7, 12)
    : new THREE.SphereGeometry(.4, 22, 16);
  const p = geometry.getAttribute("position");
  const colors = new Float32Array(p.count * 3);
  const base = new THREE.Color(primary), belly = new THREE.Color(secondary), pigment = new THREE.Color(accent);
  const color = new THREE.Color();
  const motif = coat && coatPattern(coat);
  const depth = body === "serpentine" ? .25 : .4;
  const breadth = coat?.build === "guardian" || coat?.build === "athletic" ? .07 : coat?.build === "plush" ? -.04 : 0;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / depth, y = p.getY(i) / (body === "serpentine" ? .56 : .4), z = p.getZ(i) / depth;
    // Ease the chest into the shoulder and haunch without moving the leg pivots.
    const chest = THREE.MathUtils.smoothstep(z, -.36, .72);
    const underside = THREE.MathUtils.smoothstep(-y + z * .32, .13, .92);
    color.copy(base).lerp(belly, .36 * underside);
    if (coat && motif) {
      const width = THREE.MathUtils.lerp((coat.hip - 1) * .32, (coat.shoulder - 1) * .36 + breadth, chest);
      p.setX(i, p.getX(i) * (1 + width - .045 * (1 - z * z) * (1 - y)));
      const mask = (coat.chest ? chest : 0) + (coat.tail ? THREE.MathUtils.smoothstep(-z, .3, .94) : 0);
      color.lerp(pigment, mask * motif(x, y + z * .28) * (.32 + .38 * coat.density));
    }
    color.multiplyScalar(.82 + .18 * y - .12 * chest * Math.max(y, 0)).toArray(colors, i * 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  if (coat) geometry.computeVertexNormals();
  return geometry;
}

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { WildsExplorerAnatomy } from "./wilds-explorer-anatomy";
import { wildsExplorerSkullWidth } from "./wilds-explorer-face";
import { wildsFaceUnit } from "./wilds-face-motion";

const cuts = {
  "canopy-crop": { lift: .008, wave: .004, sweep: .003, nape: .12 },
  "river-braid": { lift: .026, wave: .005, sweep: .009, nape: .16 },
  "moss-wave": { lift: .042, wave: .022, sweep: .024, nape: .15 },
  "ember-coil": { lift: .074, wave: .033, sweep: .008, nape: .14 },
  "cloud-sweep": { lift: .055, wave: .009, sweep: .057, nape: .12 },
  "fern-locks": { lift: .039, wave: .015, sweep: .015, nape: .19 }
};

const profiles = Object.keys(cuts);

/** The admitted genesis digest already binds identity and creation Kai pulse.
 * Presence-only actors have no creation data, so keep a stable local fallback. */
export function projectWildsExplorerHair(fingerprint: string, base: string, profile: string, digest?: string) {
  const seed = digest ?? fingerprint;
  const unit = (offset: number) => Number.parseInt(seed.slice(offset, offset + 4), 16) / 65535;
  const style = digest ? profile : profiles[Number.parseInt(seed.slice(8, 12), 16) % profiles.length]!;
  const pigment = new THREE.Color(base);
  // Blend reflected pigment in linear light, from dark roots through copper to honey.
  const warmth = unit(12);
  const highlight = new THREE.Color("#8b3923").lerp(new THREE.Color("#f4d28b"), warmth);
  const light = unit(16);
  pigment.multiplyScalar(.58 + unit(20) * .72).lerp(highlight, .46 * light ** 3);
  pigment.b *= .8 + unit(24) * .42;
  return { seed, profile: style, color: "#" + pigment.getHexString() };
}

/** One fitted scalp from hairline to nape. All variation is evaluated once
 * from the canonical explorer and the existing hair trait. */
export function createWildsExplorerHair(anatomy: WildsExplorerAnatomy, profile: string, identity = anatomy.fingerprint) {
  const cut = Object.hasOwn(cuts, profile) ? cuts[profile as keyof typeof cuts] : cuts["canopy-crop"];
  const seed = (salt: number) => wildsFaceUnit(identity, salt);
  const part = (seed(31) - .5) * 1.18;
  const direction = part < 0 ? 1 : -1;
  const sweep = direction * cut.sweep * (.86 + seed(37) * .53);
  const height = cut.lift * (.83 + .52 * seed(41));
  const fringe = .103 + .035 * seed(43);
  const phase = seed(47) * Math.PI * 2;
  const coils = profile === "ember-coil";
  const locks = coils ? 8 : 4 + Math.floor(seed(53) * 4);
  const glint = .14 + seed(59) * .38;
  const length = .245 + seed(61) * .102;
  const sides = 32, rows = 12;
  const cap = new THREE.SphereGeometry(1, sides, rows, 0, Math.PI * 2, 0, 2.5);
  const p = cap.getAttribute("position"), uv = cap.getAttribute("uv");
  const colors = new Float32Array(p.count*3);
  for (let i=0; i<p.count; i++) {
    const u = (i % (sides+1)) / sides, v = Math.floor(i / (sides+1)) / rows;
    const angle = u * Math.PI * 2, x = -Math.cos(angle), z = Math.sin(angle);
    const front = THREE.MathUtils.smoothstep(-z, .14, .87);
    const back = THREE.MathUtils.smoothstep(z, -.12, .78);
    const lock = coils
      ? Math.sin(angle*locks + phase + v*14) * .53 + Math.sin(angle*6 - v*12) * .47
      : Math.sin(angle*locks + phase + v*4) * .68 + Math.cos(angle*11 - v*7) * .32;
    const groove = Math.exp(-(((x - part - sweep*4*(1-v))/.15)**2)) * front;
    const edge = .015 + (fringe + x*sweep*1.45 + .027*groove)*front - cut.nape*back + lock*cut.wave;
    const t = Math.min(1, v * rows / (rows-1));
    const theta = t * Math.acos(THREE.MathUtils.clamp(edge/.225,-.96,.9));
    const radial = Math.sin(theta), up = Math.cos(theta);
    // Use the skull's actual temple and jaw. Add volume outward on the
    // swept side instead of displacing the whole cap through the far temple.
    const skullY = .225 * up;
    const width = wildsExplorerSkullWidth(anatomy, skullY);
    // A broad, horizontal crown tangent for every cut. Keep parting and
    // lock relief off the pole where differing slopes would pinch the mesh.
    const contour = THREE.MathUtils.smoothstep(radial, .24, .81);
    const wave = (1 + lock * contour) * cut.wave * (1 - groove*.78*contour);
    const body = (.024 + height*.52) * Math.max(0,up);
    const volume = v === 1 ? -.023 : .014 + wave + body + Math.max(0,x*sweep)*(1-t*t);
    const lift = (height*.78 + (lock*cut.wave - groove*.018)*contour) * Math.max(0,up) * (1-t*t);
    p.setXYZ(i, x*radial*(.225*width + volume) + sweep*.52*Math.max(0,up)**3,
      skullY*anatomy.faceHeight + lift, z*radial*(.225*anatomy.detail.depth + volume));
    uv.setXY(i,u*4 + lock*.029,1-t);
    const shade = 1.12 + (lock*glint*1.55 - groove*.46)*radial - .19*t*t;
    colors.fill(shade,i*3,i*3+3);
  }
  cap.setAttribute("color", new THREE.BufferAttribute(colors,3));
  cap.computeVertexNormals();
  const normals = cap.getAttribute("normal");
  for (let i = 0; i <= sides; i++) normals.setXYZ(i,0,1,0);
  // Adjacent UV islands share a surface normal at the side part.
  const normal = new THREE.Vector3(), other = new THREE.Vector3();
  for (let i = sides+1; i < p.count; i += sides+1) {
    normal.fromBufferAttribute(normals,i).add(other.fromBufferAttribute(normals,i+sides)).normalize();
    normals.setXYZ(i,normal.x,normal.y,normal.z);
    normals.setXYZ(i+sides,normal.x,normal.y,normal.z);
  }
  const parts: THREE.BufferGeometry[] = [cap];
  const braid = profile === "river-braid";
  if (braid || profile === "fern-locks") {
    for (const side of [-1,1]) {
      const path = new THREE.CatmullRomCurve3(Array.from({length:13},(_,j) => {
        const t = j/12, angle = t*Math.PI*5 + phase;
        const curl = Math.cos(angle);
        const fall = THREE.MathUtils.smoothstep(t, 0, .87);
        const offset = .205 + .04*Math.sin(t*Math.PI) - .03*fall;
        return new THREE.Vector3(
          braid ? direction*offset + side*.026*curl : side*(offset + .015*curl),
          .075 - (length + .13)*t,
          .015 - .18*fall + side*.023*Math.sin(angle));
      }));
      const strand = new THREE.TubeGeometry(path, 12, braid ? .038 : .055, 5);
      const points = strand.getAttribute("position");
      const tint = new Float32Array(points.count*3);
      const center = new THREE.Vector3();
      for (let i=0; i<points.count; i++) {
        const t = Math.floor(i/6)/12;
        if (i%6 === 0) path.getPointAt(t, center);
        const scale = 1 - THREE.MathUtils.smoothstep(t,.62,1);
        points.setXYZ(i,center.x+(points.getX(i)-center.x)*scale,center.y+(points.getY(i)-center.y)*scale,center.z+(points.getZ(i)-center.z)*scale);
        tint.fill(1.02 + side*.12 + .14*Math.sin(t*14),i*3,i*3+3);
      }
      strand.setAttribute("color", new THREE.BufferAttribute(tint,3));
      parts.push(strand);
    }
  }
  if (parts.length === 1) return cap;
  const hair = mergeGeometries(parts, false)!;
  for (const part of parts) part.dispose();
  return hair;
}

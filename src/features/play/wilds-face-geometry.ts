import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { HeartboundHighlightShape, HeartboundPupilShape } from "./living-card-types";

type Point = readonly [number, number, number];
type ColorAt = (x: number, y: number, z: number, vertex: number) => THREE.Color;
type CloseAt = (x: number, y: number, z: number) => Point;

/** Skin, ocular surfaces and eyelids merge into one draw. Closed poses stay on the GPU. */
export class WildsFaceGeometryBuilder {
  private parts: THREE.BufferGeometry[] = [];

  add(geometry: THREE.BufferGeometry, color: string | ColorAt, position: Point = [0, 0, 0], scale: Point = [1, 1, 1], close?: CloseAt, ocular = false, untextured = ocular, speech?: (x:number,y:number) => number) {
    geometry.scale(...scale);
    geometry.translate(...position);
    const positions = geometry.getAttribute("position");
    if (!geometry.index) geometry.setIndex(Array.from({ length: positions.count }, (_, index) => index));
    const colors = new Float32Array(positions.count * 3);
    const mouth = new Float32Array(positions.count);
    const closed = new Float32Array(positions.count * 3);
    const tint = typeof color === "string" ? new THREE.Color(color) : null;
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
      const c = tint ?? (color as ColorAt)(x, y, z, i);
      c.toArray(colors, i * 3);
      if (speech) mouth[i] = speech(x,y);
      if (close) closed.set(close(x, y, z), i * 3);
      else { closed[i*3] = x; closed[i*3+1] = y; closed[i*3+2] = z; }
    }
    geometry.setAttribute("faceMouth", new THREE.BufferAttribute(mouth, 1));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute("faceClosed", new THREE.BufferAttribute(closed, 3));
    geometry.setAttribute("faceOcular", new THREE.BufferAttribute(new Float32Array(positions.count).fill(ocular ? 1 : 0), 1));
    geometry.setAttribute("faceUntextured", new THREE.BufferAttribute(new Float32Array(positions.count).fill(untextured ? 1 : 0), 1));
    this.parts.push(geometry);
  }

  finish() {
    const geometry = mergeGeometries(this.parts, false);
    this.parts.forEach(part => part.dispose());
    this.parts = [];
    if (!geometry) throw new Error("wildz_face_geometry_merge_failed");
    geometry.computeVertexNormals();
    // Normals only need the index and the closed positions. Share both
    // instead of cloning the whole merged actor and its material masks.
    const closed = new THREE.BufferGeometry();
    closed.setIndex(geometry.index);
    closed.setAttribute("position", geometry.getAttribute("faceClosed"));
    closed.computeVertexNormals();
    geometry.setAttribute("faceClosedNormal", closed.getAttribute("normal"));
    closed.dispose();
    geometry.computeBoundingSphere();
    return geometry;
  }
}

export function radialPatch(radii: readonly number[], segments: number, point: (r: number, angle: number) => Point, front = 1) {
  const positions: number[] = [], indices: number[] = [];
  for (const r of radii) for (let i = 0; i <= segments; i++) positions.push(...point(r, i / segments * Math.PI * 2));
  for (let ring = 0; ring < radii.length - 1; ring++) for (let i = 0; i < segments; i++) {
    const a = ring * (segments + 1) + i, b = a + segments + 1;
    indices.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  if (front < 0) for (let i = 0; i < indices.length; i += 3) {
    const index = geometry.index!;
    const a = index.getX(i);
    index.setX(i, index.getX(i + 1));
    index.setX(i + 1, a);
  }
  // All face parts carry the same attributes so they can be merged.
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(positions.length / 3 * 2), 2));
  geometry.computeVertexNormals();
  return geometry;
}

export function addWildsFaceEye(builder: WildsFaceGeometryBuilder, options: {
  center: Point; width: number; height: number; depth: number; tilt: number;
  skin: string; iris: string; upperIris?: string; seed: number; segments: number;
  irisScale?: number; catchlights?: number; pupil?: HeartboundPupilShape; highlight?: HeartboundHighlightShape; lidFold?: number;
  /** Depth of the authored face at this point, in either face direction. */
  surface?: (x: number, y: number) => number;
  coatAt?: (x:number, y:number, z:number) => THREE.Color;
}) {
  const { center: [cx, cy, cz], width: w, height: h, depth, tilt, skin, iris, seed, segments } = options;
  const surface = options.surface;
  const forward = Math.sign(depth);
  const toWorld = (x: number, y: number, z: number): Point => [cx + x, cy + y + x * tilt, (surface ? surface(cx+x, cy+y+x*tilt) : cz) + z];
  const seam = (x: number) => cy - h * .12 * (1 - Math.min(1, ((x - cx) / w) ** 2)) + (x - cx) * tilt;
  const close: CloseAt = (x) => [x, seam(x), surface ? surface(x,seam(x)) + forward * .003 : cz + depth * .08];
  const skinTint = new THREE.Color(skin), rimTint = skinTint.clone().multiplyScalar(.66);
  const eye = radialPatch([0, .58, 1], segments, (r, angle) => {
    const x = Math.cos(angle) * w * r, y = Math.sin(angle) * h * r;
    return toWorld(x, y, (surface ? forward * .003 : 0) + depth * (1 - r * r));
  }, depth);
  const sclera = new THREE.Color("#eee9dd"), corner = new THREE.Color("#b98079");
  builder.add(eye, (x, y) => sclera.clone().lerp(corner, Math.max(0, Math.abs((x - cx) / w) - .64) * .48)
    .multiplyScalar(1 - .32 * THREE.MathUtils.smoothstep((y - cy - (x-cx)*tilt) / h, .28, 1)), undefined, undefined, close, true);

  // Match the authored iris to the aperture, including almond-shaped eyes.
  // Human faces retain their round iris and original radius.
  const scale = options.irisScale;
  const irisRadius = scale ? w * scale : Math.min(w * .48, h * .92);
  const irisHeight = scale ? h * scale : irisRadius;
  const irisTint = new THREE.Color(iris);
  const top = options.upperIris ? new THREE.Color(options.upperIris) : undefined;
  // Keep a narrow dark rim and a bright lower arc even on small creatures.
  // Leave the explorer eye layout unchanged.
  const rings = scale ? [0, .57, .64, .79, .91, 1] : [0, .38, .45, .7, .9, 1];
  const irisGeometry = radialPatch(rings, segments, (r, angle) => {
    const pupilShape = options.pupil;
    const shaped = pupilShape === "star" ? 1 + Math.cos(angle * 5) * .2 : pupilShape === "crescent" ? 1 + Math.cos(angle) * .28 : 1;
    const shape = r <= rings[2]! ? shaped : 1;
    const sx = pupilShape === "slit" && r <= rings[2]! ? .3 : pupilShape === "oval" && r <= rings[2]! ? .7 : 1;
    const x = Math.cos(angle) * irisRadius * r * shape * sx, y = Math.sin(angle) * irisHeight * r * shape;
    return toWorld(x, y, surface ? forward * .0045 + depth * (1 - (x/w)**2 - (y/h)**2) : depth + depth * .05 * (1 - r * r));
  }, depth);
  const pupil = new THREE.Color("#111716"), amber = new THREE.Color("#c9a45d");
  builder.add(irisGeometry, (x, y, _z, vertex) => {
    // The pupil boundary follows the shaped ring even at a star's tips.
    const radius = scale ? rings[Math.floor(vertex / (segments + 1))]!
      : Math.hypot(x - cx, y - cy - (x - cx) * tilt) / irisRadius;
    if (scale) {
      if (radius < .6 || radius > .94) return pupil;
      const elevation = (y - cy - (x - cx) * tilt) / irisHeight;
      const upper = THREE.MathUtils.smoothstep(elevation, -.48, .62);
      const tone = irisTint.clone();
      if (top) tone.lerp(top, .42 * upper);
      const angle = Math.atan2(y - cy, x - cx);
      const fiber = 1 + .105 * Math.cos(13 * angle + seed * 7) + .08 * Math.sin(6 * angle);
      return tone.lerp(pupil, .85 * upper).multiplyScalar((1.63 - .52 * upper) * fiber);
    }
    if (radius < .42) return pupil;
    if (radius > .94) return irisTint.clone().multiplyScalar(.38);
    const angle = Math.atan2(y - cy, x - cx);
    const fibers = .78 + Math.sin(angle * 19 + seed * 9) * .12 + Math.cos(angle * 31 + seed * 5) * .08;
    return irisTint.clone().multiplyScalar(fibers).lerp(amber, Math.max(0, .65 - radius) * .4);
  }, undefined, undefined, close, true);

  // A fixed outer socket and moving inner lid cover the globe as the aperture closes.
  const lid = radialPatch([1, 1.17, 1.32], segments, (r, angle) => {
    const x = Math.cos(angle) * w * r, y = Math.sin(angle) * h * r;
    const relief = options.coatAt && r < 1.2 ? .003 : .003 - .008 * (r-1)/.32;
    return toWorld(x, y, surface ? forward * relief : -Math.abs(depth) * .06 * (r - 1));
  }, depth);
  builder.add(lid, (x, y, z) => {
    const r = Math.hypot((x - cx) / w, (y - cy - (x - cx) * tilt) / h);
    if (scale && r < 1.1) return pupil;
    // Continue the same markings and warm highlights onto the moving lids.
    if (options.coatAt) return options.coatAt(x,y,z);
    return skinTint.clone().lerp(rimTint, Math.max(0, 1 - (r - 1) / .17) * .45);
  }, undefined, undefined, (x, y, z) => {
    const r = Math.hypot((x - cx) / w, (y - cy - (x - cx) * tilt) / h);
    const weight = Math.max(0, 1 - (r - 1) / .32);
    const closedY = y + (seam(x) - y) * weight;
    return [x, closedY, surface ? surface(x,closedY) + forward * (.006*weight - .005*(1-weight)) : z + depth * .16 * weight];
  });
  if (options.lidFold) {
    const fold = new THREE.CatmullRomCurve3(Array.from({ length: 7 }, (_, i) => {
      const a = i / 6 * Math.PI;
      return new THREE.Vector3(...toWorld(Math.cos(a) * w * 1.15, Math.sin(a) * h * 1.22 + options.lidFold!, -Math.abs(depth) * .08));
    }));
    builder.add(new THREE.TubeGeometry(fold, 6, options.lidFold * .2, 3, false), rimTint.getStyle());
  }
  const highlightDepth = (x: number, y: number) => surface ? forward * .0055 + depth*(1-(x/w)**2-(y/h)**2) : depth*1.07;
  if (scale) {
    // Conform the glints to the curved cornea. A flat sphere can float
    // above a tapered skull, especially at the outside edge of a blink.
    const glint = (cx: number, cy: number, radius: number, facets: number, stretch = 1) => {
      const patch = radialPatch([0, 1], facets, (r, a) => {
        const x = irisRadius * (cx + Math.cos(a) * radius * stretch * r);
        const y = irisHeight * (cy + Math.sin(a) * radius * r / stretch);
        return toWorld(x, y, highlightDepth(x, y) + forward * .0015);
      }, depth);
      builder.add(patch, () => new THREE.Color(2, 2, 2), undefined, undefined, close, true);
    };
    glint(.33, .42, .255, options.highlight === "diamond" ? 4 : 10, options.highlight === "comet" ? 1.42 : 1);
    if (options.catchlights || options.highlight === "double") glint(-.47, -.43, .102, 5);
    if (options.catchlights === 3) glint(.22, -.56, .071, 4);
    return;
  }
  const hx = -irisRadius * .29, hy = irisHeight * .33;
  const highlight = toWorld(hx, hy, highlightDepth(hx, hy));
  builder.add(options.highlight === "diamond" ? new THREE.OctahedronGeometry(irisRadius * .14) : new THREE.SphereGeometry(irisRadius * .12, 5, 3),
    "#ffffff", highlight, options.highlight === "comet" ? [1.65, .7, .3] : [1, 1, .3], close, true);
  if (options.highlight === "double") {
    const x = irisRadius * .2, y = -irisHeight * .16;
    builder.add(new THREE.SphereGeometry(irisRadius * .07, 4, 3), "#ffffff",
      toWorld(x, y, highlightDepth(x, y)), [1, 1, .3], close, true);
  }
}

/** Same program for every face; each actor updates only its blink uniform. */
export function createWildsFaceMaterial(map: THREE.Texture, roughness = .68, surfaceRelief = 0, portrait = false, creature = false) {
  const blink = { value: 0 };
  const speech = { value: 0 };
  const expression = portrait ? {value:new THREE.Vector2()} : undefined;
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, map, roughness,
    bumpMap: surfaceRelief ? map : null, bumpScale: surfaceRelief });
  material.onBeforeCompile = shader => {
    shader.uniforms.wildsFaceBlink = blink;
    shader.uniforms.wildsSpeech = speech;
    if (expression) shader.uniforms.wildsExpression = expression;
    shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>
      ${portrait ? "uniform vec2 wildsExpression;" : ""}
      attribute float faceMouth;
      uniform float wildsSpeech;
      attribute vec3 faceClosed;
      attribute vec3 faceClosedNormal;
      attribute float faceOcular;
      attribute float faceUntextured;
      uniform float wildsFaceBlink;
      varying float vFaceOcular;
      varying float vFaceUntextured;`)
      .replace("#include <beginnormal_vertex>", `#include <beginnormal_vertex>
        // Portraits share one pose attribute. -1 selects lips, +1 brows,
        // and zero leaves the original blink weights on eyes and lids.
        float poseWeight = ${portrait ? `faceMouth < -.5 ? wildsSpeech :
          faceMouth > .5 ? wildsExpression.y * (position.x > 0. ? .82 : 1.) : wildsFaceBlink` : "wildsFaceBlink"};
        objectNormal = normalize(mix(objectNormal, faceClosedNormal, poseWeight));`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        transformed = mix(transformed, faceClosed, poseWeight);
        ${portrait ? `if (faceMouth < -.5) {
          float dx = transformed.x * .19 * wildsExpression.x;
          transformed.z -= dx * transformed.x * 3.;
          transformed.x += dx;
        }` : `transformed.y += faceMouth * wildsSpeech;
        transformed.z += abs(faceMouth) * wildsSpeech * .24;`}
        vFaceOcular = faceOcular;
        vFaceUntextured = faceUntextured;`);
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vFaceOcular;\nvarying float vFaceUntextured;")
      .replace("#include <map_fragment>", `#ifdef USE_MAP
        vec4 sampledDiffuseColor = texture2D(map, vMapUv);
        ${creature ? "sampledDiffuseColor.rgb = .76 + .68 * sampledDiffuseColor.rgb;" : ""}
        diffuseColor *= mix(sampledDiffuseColor, vec4(1.0), vFaceUntextured);
        #endif`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.23, vFaceOcular);");
    shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_maps>", `
      #ifdef USE_BUMPMAP
        vec3 skinNormal = normal;
      #endif
      #include <normal_fragment_maps>
      #ifdef USE_BUMPMAP
        normal = normalize(mix(normal, skinNormal, vFaceUntextured));
      #endif`);
    shader.fragmentShader = shader.fragmentShader.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 1.0 - vFaceUntextured;")
      .replace("#include <opaque_fragment>", `
        // Soft skylight on the cornea, independent of the skin bump texture.
        vec3 viewRay = normalize(vViewPosition);
        vec3 reflection = reflect(-viewRay, normal);
        float upper = smoothstep(.08, .72, dot(reflection, viewMatrix[1].xyz));
        float edge = 1. - clamp(dot(viewRay, normal), 0., 1.);
        outgoingLight += vFaceOcular * vec3(.68, .82, 1.) * upper * (.034 + .16 * edge * edge);
        ${creature ? `outgoingLight += diffuseColor.rgb * mix(.13 + edge*edge*.35, .23, vFaceOcular);` : ""}
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => `${creature ? "coat" : "skin"}.${portrait ? "wildz.call-face.v1" : "wildz.face-lids.v4"}`;
  return { material, blink, speech, expression };
}

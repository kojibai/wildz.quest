"use client";

import { useEffect } from "react";
import * as THREE from "three";
import { wildsReliefGLSL } from "./wilds-natural-form";

// One mipmapped asset for the entire world. Loading never suspends gameplay.
let rockTexture: THREE.Texture | null = null;
let loading: Promise<void> | null = null;

function getRockTexture() {
  if (rockTexture) return rockTexture;
  const canvas = typeof document === "undefined" ? null : document.createElement("canvas");
  if (canvas) {
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d");
    if (context) {
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, 1, 1);
    }
  }
  const texture = new THREE.Texture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 2;
  if (canvas) texture.needsUpdate = true;
  rockTexture = texture;
  return texture;
}

async function loadRockTexture(target: THREE.Texture) {
  let loaded: THREE.Texture | undefined;
  try {
    loaded = await new THREE.TextureLoader().loadAsync("/textures/wilds-limestone.webp");
    target.dispose();
    target.image = loaded.image;
    target.needsUpdate = true;
  } catch { /* The neutral mapped fallback remains usable offline. */ }
  finally { loaded?.dispose(); }
}

export function useWildsRockTexture() {
  const texture = getRockTexture();
  useEffect(() => {
    loading ??= loadRockTexture(texture);
  }, [texture]);
  return texture;
}

/** Metre-scaled face projection avoids stretching rock grain on steep surfaces. */
export function applyWildsRockUV(geometry: THREE.BufferGeometry) {
  const p = geometry.getAttribute("position"), n = geometry.getAttribute("normal");
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = Math.abs(n.getX(i)), y = Math.abs(n.getY(i)), z = Math.abs(n.getZ(i));
    uv[i * 2] = (x > y && x > z ? p.getZ(i) : p.getX(i)) / 2;
    uv[i * 2 + 1] = (y >= x && y >= z ? p.getZ(i) : p.getY(i)) / 2;
  }
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return geometry;
}

// The same mineral structure crosses foothills, climbable ridges and falls.
// Height is local to the formation, so camera and tile shifts cannot slide it.
export const weatherWildsStone: THREE.Material["onBeforeCompile"] = shader => {
  shader.vertexShader = "varying vec3 vStone;\n" + shader.vertexShader.replace(
    "#include <begin_vertex>", "#include <begin_vertex>\n vStone = position;");
  shader.fragmentShader = "varying vec3 vStone;\n" + wildsReliefGLSL + shader.fragmentShader
    .replace("#include <color_fragment>", `
      #include <color_fragment>
      float mineral = .5;
      #ifdef USE_MAP
        mineral = dot(sampledDiffuseColor.rgb, vec3(.28,.56,.16));
      #endif
      float shelf = vStone.y * 7. + dot(vStone.xz,vec2(.72,-.49))
        + sin(vStone.x * .65 + vStone.z * .28) + 2.3 * mineral;
      float fissure = smoothstep(.58,.98,sin(shelf)) * (1. - smoothstep(.65,2.8,fwidth(shelf)));
      float up = max(0., dot(normalize(vNormal), viewMatrix[1].xyz));
      float lichen = smoothstep(.46,.91,up) * smoothstep(.22,.67,mineral + .14 * sin(shelf * .34))
        * (1. - smoothstep(.42,.73,vColor.b));
      diffuseColor.rgb *= (1.14 - fissure * .29) * mix(vec3(1.),vec3(.74,1.17,.59),lichen);
    `)
    .replace("#include <normal_fragment_maps>", `
      #include <normal_fragment_maps>
      normal = wildsRelief(normal,-vViewPosition, .048 * mineral - .019 * fissure);
    `);
};

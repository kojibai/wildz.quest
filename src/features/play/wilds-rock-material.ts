"use client";

import { receiveCloudLight } from "./wilds-cloud-light";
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
    void (loaded.image as HTMLImageElement).decode?.().catch(() => undefined);
    target.needsUpdate = true;
  } catch { /* The neutral mapped fallback remains usable offline. */ }
  finally { loaded?.dispose(); }
}

export function prepareWildsRockMap() {
  const texture = getRockTexture();
  loading ??= loadRockTexture(texture);
  return loading.then(() => texture);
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
export const weatherWildsStone: THREE.Material["onBeforeCompile"] = (shader, renderer) => {
  receiveCloudLight(shader, renderer);
  shader.vertexShader = "varying vec3 vStone;\n" + shader.vertexShader.replace(
    "#include <begin_vertex>", `#include <begin_vertex>
    vStone = position;
    #ifdef USE_INSTANCING
      // The planted yaw is stable through a stream rebase. Shift bedding
      // and the texture together without adding another texture sample.
      vec2 variation = instanceMatrix[0].xz;
      vStone.xz += 7.*variation;
      vMapUv += variation;
    #endif`);
  shader.fragmentShader = "varying vec3 vStone;\n" + wildsReliefGLSL + shader.fragmentShader
    .replace("#include <color_fragment>", `
      #include <color_fragment>
      float mineral = .5;
      float oxide = 0.;
      #ifdef USE_MAP
        mineral = dot(sampledDiffuseColor.rgb, vec3(.28,.56,.16));
        // The same albedo sample marks rust deposits in porous stone.
        oxide = smoothstep(.09,.32, sampledDiffuseColor.r - sampledDiffuseColor.b);
      #endif
      float shelf = vStone.y * 7. + dot(vStone.xz,vec2(.72,-.49))
        + sin(vStone.x * .65 + vStone.z * .28) + 2.3 * mineral;
      float span = fwidth(shelf);
      float fissure = smoothstep(.58,.98,sin(shelf)) * (1. - smoothstep(.65,2.8,span));
      float up = max(0., dot(normalize(vNormal), viewMatrix[1].xyz));
      float lichen = smoothstep(.46,.91,up) * smoothstep(.22,.67,mineral + .14 * sin(shelf * .34))
        * (1. - smoothstep(.42,.73,vColor.b));
      #ifdef USE_INSTANCING
        lichen = smoothstep(.24,.88,up) * smoothstep(.29,.64,mineral+.17*sin(shelf*.49));
      #endif
      // Pale quartz seams and shadow in the fracture below them share
      // the same height field and fade out at subpixel scale.
      float vein = smoothstep(.92,.995,cos(shelf-1.04)) * (1. - smoothstep(.27,1.65,span));
      diffuseColor.rgb *= (1.16 - fissure*.44 + vein*.69) * mix(vec3(1.),vec3(.61,1.29,.47),lichen);
      // Rust collects on porous vertical faces. A darker, smoother
      // streak follows the sheltered side of a fracture into the rock.
      float seep = (1.-up) * fissure * (1.-lichen) * smoothstep(.09,.68,.7-mineral+.26*oxide);
      diffuseColor.rgb *= 1. - vec3(.41,.33,.24)*seep;
      // Broken light on the lip of each weathered ledge. Dark mineral
      // pits remain behind it while the exposed edge takes the light.
      float lip = vein * smoothstep(.21,.65,mineral) * (1.-lichen);
      diffuseColor.rgb += vec3(.15,.13,.097) * lip;
      // Flaked edges beneath ledges and pale, exposed crystal faces.
      float flake = fissure * (1. - smoothstep(.11,.38,mineral)) * (1.-lichen);
      diffuseColor.rgb *= 1. - .24*flake;
      diffuseColor.rgb += vec3(.14,.17,.19)*lip*smoothstep(.34,.73,mineral);
      // Dark occluded pockets beneath the weathering rind and a pale
      // sun-bleached crust on exposed upward ledges.
      float pocket = (1. - smoothstep(.09,.42,mineral)) * (1.-up) * (1.-lichen);
      float crust = up * smoothstep(.24,.64,mineral) * (1. - lichen) * (1. - fissure);
      diffuseColor.rgb *= 1. - .31*pocket;
      diffuseColor.rgb += vec3(.126,.109,.085) * crust;
      // Crystals break through exposed bedding. Mask out the filtered
      // edge of the vein so the highlights do not sparkle in the distance.
      // Small chips interrupt the exposed bands of the stratum. The
      // mineral map and existing derivative fade keep it locked to stone.
      float chipped = (1.-lichen) * vein * (1.-smoothstep(.14,.43,mineral));
      diffuseColor.rgb *= 1. - vec3(.31,.27,.21)*chipped;
      float quartz = smoothstep(.21,.83,lip) * (1. - oxide) * (1. - seep);
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.61,.59,.52),.43*quartz);
      float lichenRim = 4. * lichen * (1. - lichen);
      // Moss gathers along the shaded side of the mineral ledge.
      // Its soft margin breaks up the bright quartz without new samples.
      float cushion = lichenRim * (1.-quartz) * fissure;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.052,.116,.023)*(.78+mineral),.57*cushion);
      // Oxide stains collect just below the exposed lip of each stratum.
      float stain = oxide * (1. - lichen) * (1. - up) * (fissure + .45*lip);
      // Iron-rich grains leave a recessed ochre band beside exposed
      // quartz. The filtered bedding mask limits distant sparkle.
      float rind = stain * (1. - quartz) * (1. - seep);
      diffuseColor.rgb += vec3(.119,.044,.011)*rind;
      diffuseColor.rgb *= 1. - vec3(.08,.32,.48)*stain;
      diffuseColor.rgb += vec3(.048,.089,.016)*lichen + vec3(.074,.071,.029)*lichenRim;
      // Recessed moss retains moisture alongside seep lines while the
      // quartz face stays exposed. Reuse the filtered mineral masks.
      float dampMoss = cushion * (1. - mineral) * (1. - up);
      diffuseColor.rgb *= 1. - .38*lichen*fissure - vec3(.35,.13,.08)*dampMoss;
      diffuseColor.rgb *= mix(vec3(1.),vec3(1.13,.84,.65),oxide*(1.-lichen)*(.32+.68*fissure));
    `).replace("#include <roughnessmap_fragment>", `
      #include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor,.46,vein*(1.-lichen)) - .12*lip;
      roughnessFactor = mix(roughnessFactor,.27,quartz);
      roughnessFactor = mix(roughnessFactor,.39,seep);
      roughnessFactor = mix(roughnessFactor,.94,crust);
      roughnessFactor = mix(roughnessFactor,.87+.09*cushion,lichenRim);
      roughnessFactor = mix(roughnessFactor,.42,dampMoss);
    `)
    .replace("#include <normal_fragment_maps>", `
      #include <normal_fragment_maps>
      normal = wildsRelief(normal,-vViewPosition, .056 * mineral - .024 * fissure + .008 * vein + .009 * lichen + .012 * lip + .006 * quartz - .009 * flake - .008 * chipped - .006 * rind);
    `);
};

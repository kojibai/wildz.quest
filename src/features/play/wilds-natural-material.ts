"use client";
import { receiveCloudLight } from "./wilds-cloud-light";
import { hydrateWildsGroundTexture } from "./wilds-ground-texture";
import type { GroundPixels } from "./wilds-ground-pixels";
import { useMemo } from "react";
import * as THREE from "three";
import { wildsReliefGLSL } from "./wilds-natural-form";
import { createWildsNaturalTextureData, type Role } from "./wilds-plant-pixels";
export { createWildsNaturalTextureData };
const textures=new Map<Role,THREE.DataTexture>();

function textureFor(role: Role, pixels?: Uint8Array) {
  const cached = textures.get(role);
  if (cached) return cached;
  const texture = new THREE.DataTexture(pixels ?? createWildsNaturalTextureData(role), 128, 128, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  const cutout = role === "canopy" || role === "grass" || role === "petal";
  texture.wrapS = texture.wrapT = cutout ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  if (!cutout && role !== "trunk") texture.repeat.set(role === "bark" ? 3 : 2, role === "bark" ? 1 : 2);
  texture.needsUpdate = true;
  textures.set(role, texture);
  return texture;
}

// The worker has no inputs from the world or inventory. Keep the exact
// generator on the synchronous path if the first material arrives earlier.
let started = false;
export function prepareWildsPlantTextures() {
  if (started || typeof Worker === "undefined" || typeof window === "undefined") return;
  started = true;
  try {
    const worker = new Worker(new URL("./wilds-plant-pixels.worker.ts", import.meta.url), {type:"module"});
    // Fetch alongside the plant work. The worker posts its maps before
    // servicing any messages, so a slow ground fetch cannot delay foliage.
    let plantsReady = false, groundReady = false, stopped = false;
    let respond: ((pixels?: GroundPixels) => void) | undefined;
    const stop = () => {
      if (stopped) return;
      stopped = true;
      worker.terminate();
      respond?.();
    };
    const decode = (blob: Blob) => new Promise<GroundPixels | undefined>(resolve => {
      if (stopped || typeof OffscreenCanvas === "undefined") return resolve(undefined);
      respond = resolve;
      try { worker.postMessage(blob); } catch { resolve(undefined); }
    });
    worker.onmessageerror = stop;
    worker.onerror = event => { event.preventDefault(); stop(); };
    worker.onmessage = ({data}) => {
      if (plantsReady) {
        respond?.(data);
        return;
      }
      plantsReady = true;
      if (groundReady) stop();
      for (const role of ["grass","trunk","canopy","petal"] as const) {
        const pixels = data?.[role];
        if (pixels instanceof Uint8Array && pixels.length === 128*128*4) textureFor(role,pixels);
      }
    };
    void hydrateWildsGroundTexture(decode).finally(() => {
      groundReady = true;
      if (plantsReady) stop();
    });
  } catch { /* Offline or blocked worker. The material owns its fallback. */ }
}

/** All users share one texture per role, including on a late worker reply. */
export function useWildsNaturalTexture(role:Role) {
  return useMemo(() => textureFor(role), [role]);
}

// The red channel follows the deep splits between the plates of bark.
// Tilt the lighting normal using the existing sample, keeping the silhouette
// and the tree's physical radius independent of the grain.
export const wildsBarkRelief: THREE.Material["onBeforeCompile"] = (shader, renderer) => {
  receiveCloudLight(shader, renderer);
  shader.fragmentShader = wildsReliefGLSL + shader.fragmentShader.replace("#include <normal_fragment_maps>", `
    #include <normal_fragment_maps>
    #ifdef USE_MAP
      float bark = sampledDiffuseColor.r;
      float groove = 1. - smoothstep(.037,.29,bark);
      diffuseColor.rgb *= 1. - .21*groove;
      roughnessFactor = mix(roughnessFactor,.67,groove);
      // The green excess in the bark atlas is moss at the root collar.
      // Give its raised cushions a softer, diffuse response than bare bark.
      float cushion = smoothstep(.08,.46,sampledDiffuseColor.g-bark);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.061,.125,.021)*(.56 + bark), .71*cushion);
      roughnessFactor = mix(roughnessFactor,.96,cushion);
      float height = .022 * bark - .004 * groove + .008*cushion;
      // The second tile is the planar cut face. Distort the rings with
      // the same grain, fading the fine bands below pixel resolution.
      vec2 cut = vMapUv - vec2(1.47,.52);
      float footprint = max(fwidth(cut.x),fwidth(cut.y));
      if (vMapUv.x > 1.02) {
        float radius = length(cut) + .012 * bark;
        float band = sin(radius * 116.) * (1. - smoothstep(.012,.045,footprint));
        float sapwood = smoothstep(.22,.37,radius);
        float rim = smoothstep(.36,.43,radius);
        float grain = .77 + .14*bark + .14*sapwood + .11*band - .44*rim;
        diffuseColor.rgb = diffuse * vec3(1.32,1.17,.89) * grain;
        height = .003 * (bark + band) - .009 * rim;
        roughnessFactor = .84;
      }
      normal = wildsRelief(normal, -vViewPosition, height);
    #endif`);
};

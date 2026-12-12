import * as THREE from "three";
import type { WildsTerrainWaterProjection } from "./wilds-terrain-rendering";
import { WILDS_TERRAIN_TILE_SIZE } from "./wilds-terrain-authority";

const shallows = new THREE.Color("#479a96");
const depths = new THREE.Color("#205569");

/** No new terrain samples. Touching cells share a tint at the shoreline,
 * then interpolate toward the deep material across the next triangle. */
export function wildsDeepWaterColors(water: WildsTerrainWaterProjection) {
  const { shallow, deep } = water;
  const colors = new Float32Array(deep.positions.length);
  // All shipped grids (4, 6, 8, 32) divide 96. Patches span at most 9 tiles.
  const units = 96 / WILDS_TERRAIN_TILE_SIZE;
  const key = (p: readonly number[], i: number) => Math.round(p[i] * units) + Math.round(p[i + 2] * units) * 1024;
  const shore = new Set<number>();
  for (const index of shallow.indices) shore.add(key(shallow.positions, index * 3));
  for (let i = 0; i < colors.length; i += 3) {
    const tint = shore.size && shore.has(key(deep.positions, i)) ? shallows : depths;
    tint.toArray(colors, i);
  }
  return colors;
}

// One period spans sixteen tiles. Integer wave numbers keep both the surface
// and underside continuous when rebasing the patch, even far from spawn.
export function createWildsWaterSurface(river = false) {
  const origin = { value: new THREE.Vector2() };
  const time = { value: 0 };
  const sky = { value: new THREE.Color("#80c7df") };
  const mist = { value: new THREE.Color("#b9e5ea") };
  const wind = { value: new THREE.Vector2() };
  const swell = { value: river ? .006 : .032 };
  const compile: THREE.Material["onBeforeCompile"] = shader => {
    Object.assign(shader.uniforms, { wildsOrigin: origin, wildsWaveTime: time, wildsSky: sky, wildsMist: mist, wildsBreeze: wind, wildsSwell: swell });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
        varying vec2 vWildsWater;
        uniform vec2 wildsOrigin;
        uniform float wildsWaveTime, wildsSwell;`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vec2 waterXZ = position.xz + wildsOrigin;
        vWildsWater = waterXZ * (6.28318530718 / 192.0);
        vec2 edge = abs(mod(waterXZ, 12.0) - 6.0);
        // Pin shared boundaries where a fine construction grid meets coarse water.
        float span = 1.0 - smoothstep(4.25, 6.0, max(edge.x, edge.y));
        transformed.y += wildsSwell * span * (
          sin(dot(vWildsWater, vec2(14., 7.)) - 1.23 * wildsWaveTime) +
          .52 * sin(dot(vWildsWater, vec2(-8., 21.)) - 1.57 * wildsWaveTime));`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec2 vWildsWater;
        uniform float wildsWaveTime;
        uniform vec3 wildsSky, wildsMist;
        uniform vec2 wildsBreeze;`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        if (gl_FrontFacing) {
          float t = wildsWaveTime;
          vec2 p = vWildsWater;
          float detail = 1.0 - smoothstep(6.0, 32.0, length(vViewPosition));
          float crest = cos(dot(p, vec2(14., 7.)) - 1.23 * t);
          float crossWave = cos(dot(p, vec2(-8., 21.)) - 1.57 * t);
          float chop = sin(dot(p, vec2(43., 95.)) - 2.17 * t + crest * 1.8);
          float ripple = cos(dot(p, vec2(116., -203.)) + 2.81 * t + 1.6 * chop);
          float fleck = sin(dot(p, vec2(286., 413.)) - 3.61 * t + 2.2 * ripple);
          vec2 slope = vec2(.037, .0185) * crest + vec2(-.012, .032) * crossWave
            + detail * (vec2(.017, .046) * chop + vec2(.021, -.036) * ripple + vec2(.016, .023) * fleck + wildsBreeze * (chop + ripple));
          normal = normalize(normal - mat3(viewMatrix) * vec3(slope.x, 0., slope.y));
          nonPerturbedNormal = normal;
        }`)
      .replace("#include <opaque_fragment>", `
        if (gl_FrontFacing) {
          vec3 eye = normalize(vViewPosition);
          vec3 reflected = reflect(-eye, normal);
          float elevation = clamp(dot(reflected, viewMatrix[1].xyz), 0., 1.);
          vec3 skyLight = mix(wildsMist, wildsSky, smoothstep(0., .68, elevation));
          float grazing = 1.0 - clamp(dot(eye, normal), 0., 1.);
          float fresnel = .055 + .79 * grazing * grazing * grazing;
          outgoingLight = mix(outgoingLight, skyLight, fresnel);
          #if NUM_DIR_LIGHTS > 0
            float glint = max(0., dot(reflected, directionalLights[0].direction));
            outgoingLight += directionalLights[0].color * (.065 * pow(glint, 40.) + .38 * pow(glint, 320.));
          #endif
        } else {
          vec2 p = vWildsWater;
          float ripple = sin(p.x * 88. + sin(p.y * 44. + wildsWaveTime * .54))
            * sin(p.y * 105. + sin(p.x * 29. - wildsWaveTime * .63));
          float attenuation = 1.0 - smoothstep(4.0, 22.0, length(vViewPosition));
          float light = smoothstep(.56, .98, ripple) * attenuation;
          outgoingLight = mix(vec3(.011, .082, .105), outgoingLight, .25)
            + vec3(.015, .13, .16) * light;
        }
        #include <opaque_fragment>`);
  };
  return {
    compile,
    update(x: number, z: number, seconds: number, scene: THREE.Scene, breeze?: THREE.Vector2) {
      origin.value.set(x % 192, z % 192);
      time.value = seconds % (200 * Math.PI);
      if (scene.background instanceof THREE.Color) sky.value.copy(scene.background);
      mist.value.copy(scene.fog?.color ?? sky.value);
      if (breeze) wind.value.copy(breeze); else wind.value.set(0, 0);
    }
  };
}

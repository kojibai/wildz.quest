import type * as THREE from "three";
import { kaiAirTemperature, kaiTemperatureColumn, kaiPrecipitation } from "./wilds-kai-wind";
import { WILDS_TERRAIN_WATER_SURFACE_ELEVATION } from "./wilds-terrain-authority";

// Integrate the same travelling front as the falling snow. Age weighting
// makes old snowfall leave the window smoothly. No clock, save or tile log.
const interval = 8, samples = 48;
function accumulate(depth: number, heat: number, water: number, age: number) {
  const falling = heat < .3 && water > .1;
  const thaw = Math.min(1, Math.max(0, (heat - .26) * 6));
  const melt = thaw * (.035 + (falling ? 0 : water * .16));
  const deposit = falling ? water * Math.min(1, (.3 - heat) * 22) * (1 - age / samples) * .135 : 0;
  return Math.min(1, Math.max(0, depth * .975 + deposit - melt));
}

export function groundSnowAt(pulse: number, place: number, altitude: number) {
  let depth = 0;
  for (let i = samples - 1; i >= 0; --i) {
    const past = pulse - (i + .5) * interval;
    if (past < 0) continue;
    const heat = kaiAirTemperature(past * 1_000_000, altitude);
    const water = kaiPrecipitation(past, place, 0);
    depth = accumulate(depth, heat, water, i);
  }
  return depth;
}

// A 9 x 4 strip covers even the widest streamed patch (108 m * .008).
// Samples snap to the weather field, never to the camera. Both axes
// interpolate in the existing terrain vertex pass, including patch seams.
export function createGroundWeather() {
  const damp = { value: new Float32Array(9 * 4) };
  const snow = { value: new Float32Array(9 * 4) };
  // Preserve groundSnowAt's double precision until the final shader upload.
  const depths = new Float64Array(snow.value.length);
  const temperatures = new Float64Array(4);
  const offset = { value: 0 }, heat = { value: .5 };
  let lastPulse = -1, lastBase = NaN;
  function update(uPulse: number, x: number, z: number) {
    const pulse = Math.floor(uPulse / 1_000_000);
    const start = (x * .003 + z * .005) * 8;
    const base = Math.floor(start);
    offset.value = start - base;
    // The strip moves by whole stations. At a fixed Kai pulse every
    // overlapping station has identical history, even on a reverse step.
    const shift = base-lastBase;
    let first=0, until=9;
    if (lastPulse===pulse && Math.abs(shift)<9) {
      if (!shift) return;
      if (shift>0) {
        damp.value.copyWithin(0,shift*4);
        snow.value.copyWithin(0,shift*4);
        first=9-shift;
      } else {
        damp.value.copyWithin(-shift*4,0);
        snow.value.copyWithin(-shift*4,0);
        until=-shift;
      }
    } else {
      heat.value = kaiAirTemperature(pulse * 1_000_000, 0);
    }
    lastPulse = pulse;
    lastBase = base;
    // A sample's heat varies by altitude only, its rain by station only.
    damp.value.fill(0, first * 4, until * 4);
    depths.fill(0, first * 4, until * 4);
    for (let age = samples - 1; age >= 0; --age) {
      const past = pulse - (age + .5) * interval;
      if (past < 0) continue;
      kaiTemperatureColumn(past * 1_000_000, temperatures);
      for (let station = first; station < until; ++station) {
        const water = kaiPrecipitation(past, (base + station) / 8, 0);
        for (let band = 0; band < 4; ++band) {
          const index = station * 4 + band;
          // The same front leaves a short-lived sheen. Older showers
          // fade out of the window and warmer ground dries faster.
          if (age < 8 && temperatures[band]! >= .3) {
            const dry = .96 - temperatures[band]! * .15;
            damp.value[index] = Math.min(1, damp.value[index]! * dry + water * (8-age) * .045);
          }
          depths[index] = accumulate(depths[index]!, temperatures[band]!, water, age);
        }
      }
    }
    for (let i = first * 4; i < until * 4; ++i) snow.value[i] = depths[i]!;
  }
  function compile(shader: Parameters<THREE.MeshStandardMaterial["onBeforeCompile"]>[0]) {
    Object.assign(shader.uniforms, { groundDamp: damp, groundSnow: snow, snowOffset: offset, seaHeat: heat });
    shader.vertexShader = `
      uniform vec4 groundDamp[9];
      uniform vec4 groundSnow[9];
      uniform float snowOffset, seaHeat;
      varying vec3 groundClimate;
      varying float soilDamp;
    ` + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      float place = clamp(snowOffset + dot(position.xz, vec2(.024, .040)), 0., 7.999);
      int station = int(place);
      vec4 column = mix(groundSnow[station], groundSnow[station+1], fract(place));
      float heightBand = clamp(position.y / 16., 0., 2.999);
      int shelf = int(heightBand);
      float powder = mix(column[shelf], column[shelf+1], fract(heightBand));
      float exposed = smoothstep(${WILDS_TERRAIN_WATER_SURFACE_ELEVATION}, -.72, position.y);
      float hold = smoothstep(.36, .94, normal.y) * exposed;
      vec4 wet = mix(groundDamp[station], groundDamp[station+1], fract(place));
      soilDamp = mix(wet[shelf], wet[shelf+1], fract(heightBand)) * hold * (1. - powder);
      float temp = seaHeat - .14 * heightBand;
      groundClimate = vec3(powder * hold, (1. - smoothstep(.13,.31,temp)) * hold, smoothstep(.71,.94,temp) * exposed);
    `);
    shader.fragmentShader = "varying vec3 groundClimate;\nvarying float soilDamp;\n" + shader.fragmentShader.replace("#include <color_fragment>", `
      #include <color_fragment>
      // Retain the existing loam's world-anchored grain under frost and powder.
      float grain = clamp(dot(diffuseColor.rgb, vec3(.52,1.15,.33)),0.,1.);
      float cover = smoothstep(.025, .49, groundClimate.x * (.74 + .8 * grain));
      vec3 ice = vec3(.65,.81,.97) * (.84 + .29 * grain);
      diffuseColor.rgb *= 1. - .15 * soilDamp;
      diffuseColor.rgb *= mix(vec3(1.),vec3(1.19,.99,.79),groundClimate.z);
      diffuseColor.rgb = mix(diffuseColor.rgb,ice,groundClimate.y * (.06 + .14 * grain));
      diffuseColor.rgb = mix(diffuseColor.rgb,ice,.94 * cover);
    `).replace("#include <roughnessmap_fragment>", `
      #include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, .52, soilDamp);
      // Thin frost catches the sky. Powder softens the same highlight.
      roughnessFactor = mix(roughnessFactor, .57 + .14 * grain, groundClimate.y);
      roughnessFactor = mix(roughnessFactor, .91, cover);
    `);
  }
  return { update, compile };
}

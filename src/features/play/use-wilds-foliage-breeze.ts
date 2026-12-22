"use client";

import { useLayoutEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { KAI_PULSE_DURATION_MS } from "./kai-klok-moment";
import { createWildsEnvironmentResponse, settleWildsPassages, type WildsEnvironmentResponse } from "./wilds-environment-response";
import { wildsPhiContour } from "./wilds-natural-form";
import { writeWildsKaiWeather } from "./wilds-kai-wind";

// One sample per scene supplies plants, clothing, drifting pollen and water.
const winds = new WeakMap<THREE.Scene, { wind: { value: THREE.Vector2 }; field: WildsEnvironmentResponse }>();
export function foliageWindForScene(scene: THREE.Scene) { return winds.get(scene)?.wind.value; }
export function wildsFieldForScene(scene: THREE.Scene) { return winds.get(scene)?.field; }

/** Presentation only. Kai selects the field; elapsed time only bridges snapshots.
 * Stop extrapolating after one display pulse. No new clock or fetch. */
export function createWildsFoliageBreeze() {
  const wind = { value: new THREE.Vector2() };
  const field = createWildsEnvironmentResponse();
  const vector = field.weather;
  const anchor = { pulse: 0, elapsed: 0 };
  const phase = { value: 0 };
  const traces = { value: field.passages.map(() => new THREE.Vector4(0,0,0,0)) };
  const material = (blade: boolean, meadow=false): THREE.MeshStandardMaterial["onBeforeCompile"] => shader => {
    if (meadow) shader.uniforms.uWildsTracks = traces;
    shader.uniforms.uWildsWind = wind;
    shader.uniforms.uWildsPhase = phase;
    shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>
      ${meadow ? "uniform vec4 uWildsTracks[3];" : ""}
      uniform vec2 uWildsWind;
      uniform float uWildsPhase;`)
      .replace("#include <project_vertex>", THREE.ShaderChunk.project_vertex.replace("mvPosition = modelViewMatrix * mvPosition;", `
        #ifdef USE_INSTANCING
          // Offset in world axes after instance rotation. Different crowns
          // meet the same traveling gust at their own world coordinates.
          float flex = ${blade ? "clamp(position.y, 0., 1.)" : "smoothstep(-.55, .58, position.y)"};
          float gust = sin(uWildsPhase + dot(instanceMatrix[3].xz, vec2(.71, .34)) + position.y * .75);
          vec2 bend = uWildsWind * flex * (1.75 + .82 * gust);
          ${meadow ? `
          for (int i=0; i<3; i++) {
            vec4 track = uWildsTracks[i];
            vec3 offset = instanceMatrix[3].xyz - track.xyz;
            float influence = max(0., 1. - dot(offset.xz,offset.xz)*.58 - offset.y*offset.y*2.);
            bend += offset.xz * (.52 * track.w * flex * influence * influence);
          }` : ""}
          mvPosition.xz += bend;
        #endif
        mvPosition = modelViewMatrix * mvPosition;`));
  };
  return { wind, field, vector, anchor, phase, traces, canopy: material(false), flower: material(false,true), grass: material(true,true), scene: null as THREE.Scene | null };
}

export function useWildsFoliageBreeze(player: { x: number; z: number }, reducedMotion: boolean, kaiUPulse: number, anchorX: number, anchorZ: number, outer = true, elevation = 0) {
  const breeze = useMemo(createWildsFoliageBreeze, []);
  useLayoutEffect(() => {
    breeze.anchor.pulse = kaiUPulse;
    breeze.anchor.elapsed = performance.now();
  }, [breeze, kaiUPulse]);
  useLayoutEffect(() => () => {
    if (breeze.scene && winds.get(breeze.scene) === breeze) winds.delete(breeze.scene);
    breeze.scene = null;
  }, [breeze,outer]);
  useFrame(({ scene, clock }) => {
    if (!outer) return;
    if (scene !== breeze.scene) {
      breeze.scene = scene;
      winds.set(scene, breeze);
    }
    // Explorer publishes after this callback. A missing explorer must not
    // leave a wake or startle response suspended at the previous position.
    breeze.field.disturbance = breeze.field.wake = 0;
    breeze.field.nowMs = 0;
    const now = performance.now();
    settleWildsPassages(breeze.field, now, outer && !reducedMotion);
    for (let i=0; i<breeze.field.passages.length; i++) {
      const p=breeze.field.passages[i]!;
      breeze.traces.value[i]!.set(p.x-anchorX,p.y+.13,p.z-anchorZ,p.power);
    }
    const elapsed = Math.min(KAI_PULSE_DURATION_MS, Math.max(0, now - breeze.anchor.elapsed));
    const visualPulse = breeze.anchor.pulse + Math.floor(elapsed / KAI_PULSE_DURATION_MS * 1_000_000);
    breeze.field.visualPulse = visualPulse;
    breeze.field.visualSeconds = visualPulse * (KAI_PULSE_DURATION_MS / 1e9);
    writeWildsKaiWeather(breeze.vector, visualPulse, player.x, player.z, elevation);
    // Keep the world facts available for captions even when visual motion is disabled.
    if (reducedMotion) { breeze.field.gust = breeze.field.rain = 0; breeze.wind.value.set(0, 0); return; }
    breeze.field.rain = breeze.vector.precipitation * THREE.MathUtils.smoothstep(breeze.vector.temperature, .30, .34);
    // One bounded modulation for the entire scene. The wind direction,
    // flight load, weather and all physical surfaces remain authoritative.
    const gust = wildsPhiContour(breeze.field.visualSeconds * .19, breeze.vector.windSpeed * .12) * .44;
    breeze.field.gust = gust;
    breeze.phase.value = (anchorX * .71 + anchorZ * .34 - clock.elapsedTime * 2.05 + gust * .3) % (Math.PI * 2);
    const strength = .003 * (1 + gust * .13);
    breeze.wind.value.set(breeze.vector.windX * strength, breeze.vector.windZ * strength);
  }, -.45);
  return breeze;
}

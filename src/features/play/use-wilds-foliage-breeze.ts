"use client";

import { useLayoutEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { KAI_PULSE_DURATION_MS } from "./kai-klok-moment";
import { createWildsEnvironmentResponse, type WildsEnvironmentResponse } from "./wilds-environment-response";
import { writeWildsKaiWeather } from "./wilds-kai-wind";

// One sample per scene supplies plants, clothing, drifting pollen and water.
const winds = new WeakMap<THREE.Scene, { wind: { value: THREE.Vector2 }; field: WildsEnvironmentResponse }>();
export function foliageWindForScene(scene: THREE.Scene) { return winds.get(scene)?.wind.value; }
export function wildsFieldForScene(scene: THREE.Scene) { return winds.get(scene)?.field; }

/** Presentation only. Kai selects the field; elapsed time only bridges snapshots.
 * A stale Kai source stops extrapolating after one second. No new clock or fetch. */
export function useWildsFoliageBreeze(player: { x: number; z: number }, reducedMotion: boolean, kaiUPulse: number, anchorX: number, anchorZ: number) {
  const breeze = useMemo(() => {
    const wind = { value: new THREE.Vector2() };
    const field = createWildsEnvironmentResponse();
    const vector = field.weather;
    const anchor = { pulse: 0, elapsed: 0 };
    const phase = { value: 0 };
    const material = (blade: boolean): THREE.MeshStandardMaterial["onBeforeCompile"] => shader => {
      shader.uniforms.uWildsWind = wind;
      shader.uniforms.uWildsPhase = phase;
      shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>
        uniform vec2 uWildsWind;
        uniform float uWildsPhase;`)
        .replace("#include <project_vertex>", THREE.ShaderChunk.project_vertex.replace("mvPosition = modelViewMatrix * mvPosition;", `
          #ifdef USE_INSTANCING
            // Offset in world axes after instance rotation. Different crowns
            // meet the same traveling gust at their own world coordinates.
            float flex = ${blade ? "clamp(position.y, 0., 1.)" : "smoothstep(-.55, .58, position.y)"};
            float gust = sin(uWildsPhase + dot(instanceMatrix[3].xz, vec2(.71, .34)) + position.y * .75);
            vec2 bend = uWildsWind * flex * (1.75 + .82 * gust);
            mvPosition.xz += bend;
          #endif
          mvPosition = modelViewMatrix * mvPosition;`));
    };
    return { wind, field, vector, anchor, phase, canopy: material(false), grass: material(true), scene: null as THREE.Scene | null };
  }, []);
  useLayoutEffect(() => {
    breeze.anchor.pulse = kaiUPulse;
    breeze.anchor.elapsed = performance.now();
  }, [breeze, kaiUPulse]);
  useLayoutEffect(() => () => {
    if (breeze.scene && winds.get(breeze.scene) === breeze) winds.delete(breeze.scene);
    breeze.scene = null;
  }, [breeze]);
  useFrame(({ scene, clock }) => {
    if (scene !== breeze.scene) {
      breeze.scene = scene;
      winds.set(scene, breeze);
    }
    // Explorer publishes after this callback. A missing explorer must not
    // leave a wake or startle response suspended at the previous position.
    breeze.field.disturbance = breeze.field.wake = 0;
    breeze.field.nowMs = 0;
    const elapsed = Math.min(1_000, Math.max(0, performance.now() - breeze.anchor.elapsed));
    const visualPulse = breeze.anchor.pulse + Math.floor(elapsed / KAI_PULSE_DURATION_MS * 1_000_000);
    writeWildsKaiWeather(breeze.vector, visualPulse, player.x, player.z);
    // Keep the world facts available for captions even when visual motion is disabled.
    if (reducedMotion) { breeze.field.rain = 0; breeze.wind.value.set(0, 0); return; }
    breeze.field.rain = breeze.vector.precipitation * THREE.MathUtils.smoothstep(breeze.vector.temperature, .30, .34);
    breeze.phase.value = (anchorX * .71 + anchorZ * .34 - clock.elapsedTime * 2.05) % (Math.PI * 2);
    breeze.wind.value.set(breeze.vector.windX * .003, breeze.vector.windZ * .003);
  }, -.45);
  return breeze;
}

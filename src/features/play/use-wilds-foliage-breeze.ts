"use client";

import { receiveCloudLight } from "./wilds-cloud-light";
import { useLayoutEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { KAI_PULSE_DURATION_MS } from "./kai-klok-moment";
import { createWildsEnvironmentResponse, settleWildsPassages, type WildsEnvironmentResponse } from "./wilds-environment-response";
import { MEADOW_EDGE_DISTANCE, MEADOW_FULL_DISTANCE } from "./wilds-meadow-cover";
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
  const material = (blade: boolean, meadow=false, cover=false): THREE.MeshStandardMaterial["onBeforeCompile"] => (shader, renderer) => {
    if (meadow) shader.uniforms.uWildsTracks = traces;
    // Only the distant meadow fringe thins. Roots and tips keep the same
    // height at every distance. Both grass batches share this program.
    if (blade) {
      shader.uniforms.uMeadowFringe = {value: cover ? 1 : 0};
      if (shader.fragmentShader) shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying float vMeadowFringe;")
        .replace("#include <alphatest_fragment>", "diffuseColor.a -= vMeadowFringe;\n#include <alphatest_fragment>");
    }
    shader.uniforms.uWildsWind = wind;
    shader.uniforms.uWildsPhase = phase;
    // Thin-sheet scattering for backlit petals, leaves and grass. A leaf
    // core is opaque. The veins and midrib transmit less than the margins.
    if (shader.fragmentShader) shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
      #if NUM_DIR_LIGHTS > 0
        vec3 sun = directionalLights[0].direction;
        float back = max(0., -dot(normal, sun));
        vec3 leafEye = normalize(vViewPosition);
        float through = max(0., -dot(leafEye, sun));
        float thin = ${meadow ? "smoothstep(.36,1.2,vColor.g)" : "smoothstep(.021,.22,abs(vMapUv.x-.5))"};
        vec3 transmitted = diffuseColor.rgb * vec3(1.12,1.,.67);
        // Pale rims come from the same cutout sample as the leaf or blade.
        #ifdef USE_MAP
          float edge = 1. - smoothstep(.43,.93,sampledDiffuseColor.a);
          // Let the pale cuticle reflect the sky as the blade turns.
          // Dark ribs and stems stay matte. Use the filtered atlas so the
          // highlight broadens along with the needles at a distance.
          float wax = thin * smoothstep(.16,.76,sampledDiffuseColor.g);
          float grazingLeaf = 1. - min(1.,abs(dot(leafEye, normal)));
          // A thin blade also transmits diffuse skylight from its upper
          // face. Keep the root and dense woody parts of the atlas dark.
          #if NUM_HEMI_LIGHTS > 0
            float underside = max(0., -dot(normal,viewMatrix[1].xyz));
            outgoingLight += hemisphereLights[0].skyColor * diffuseColor.rgb
              * (RECIPROCAL_PI * underside * (.21*thin + .26*wax));
          #endif
          // The brighter side of a folded blade catches a narrow rim.
          // Preserve soft skylight on the shadow side of the leaf.
          float faceLight = max(0.,dot(normal,sun));
          float sheen = grazingLeaf * grazingLeaf * wax * faceLight;
          float scatter = edge * thin * (1.-faceLight) * grazingLeaf;
          outgoingLight += reflectedLight.indirectDiffuse * vec3(.36,.51,.29) * scatter;
          outgoingLight += directionalLights[0].color * vWildsSun * vec3(.047,.062,.046) * sheen;
          transmitted *= 1. + .67 * edge + .31 * wax;
          outgoingLight += transmitted * thin * edge * .11;
        #endif
        outgoingLight += transmitted * directionalLights[0].color * vWildsSun * thin * back * (.14 + .32 * through * through);
      #endif
      #include <opaque_fragment>`);
    shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>
      ${meadow ? "uniform vec4 uWildsTracks[3];" : ""}
      ${blade ? "uniform float uMeadowFringe; varying float vMeadowFringe;" : ""}
      uniform vec2 uWildsWind;
      uniform float uWildsPhase;`)
      .replace("#include <project_vertex>", THREE.ShaderChunk.project_vertex.replace("mvPosition = modelViewMatrix * mvPosition;", `
        #ifdef USE_INSTANCING
          // Use the planted yaw for stable variation through tile rebases.
          // Never use the array index, which changes as neighbours stream.
          #if defined(USE_COLOR)
            float tint = clamp(instanceMatrix[0].x, -1., 1.);
            vColor.rgb *= vec3(.94 + .22*tint, .96 + .1*tint, .94 - .14*tint);
          #endif
          // Offset in world axes after instance rotation. Different crowns
          // meet the same traveling gust at their own world coordinates.
          float flex = ${blade ? "clamp(position.y, 0., 1.)" : "smoothstep(-.55, .58, position.y)"};
          float gust = sin(uWildsPhase + dot(instanceMatrix[3].xz, vec2(.71, .34)) + position.y * .75);
          vec2 bend = uWildsWind * flex * (1.75 + .82 * gust);
          // A blade flexes at the tip. The two edges twist in opposite
          // directions under gusts while the roots stay planted.
          ${blade ? `
          #ifdef USE_MAP
            if (instanceMatrix[0].z < 0.) vMapUv.x = 1. - vMapUv.x;
          #endif
          float twist = (uv.x - .5) * gust * flex * flex;
          bend += vec2(uWildsWind.y,-uWildsWind.x) * twist * .74;` : ""}
          ${!meadow ? `
          // Add lift at the margins of the sprays, away from the midrib.
          float tip = smoothstep(.30,.98,uv.y) * smoothstep(.024,.19,abs(uv.x-.5));
          mvPosition.y += dot(uWildsWind,position.xz) * tip * .36 * gust;` : ""}
          ${meadow ? `
          for (int i=0; i<3; i++) {
            vec4 track = uWildsTracks[i];
            vec3 offset = instanceMatrix[3].xyz - track.xyz;
            float influence = max(0., 1. - dot(offset.xz,offset.xz)*.58 - offset.y*offset.y*2.);
            bend += offset.xz * (.52 * track.w * flex * influence * influence);
          }` : ""}
          // Neighbouring stems turn different faces to the light as
          // they bend. The shadow at the root stays fixed.
          #ifdef USE_COLOR
            float crown = flex * (.94 + .06*gust);
            vColor.rgb *= mix(vec3(.83,.87,.91),vec3(1.15,1.09,.94),crown);
          #endif
          // Rotate the lighting normal with the stem. The same bend
          // includes wake displacement, so grass rolls back into the light
          // after a foot passes. At rest the original normal is unchanged.
          #ifndef FLAT_SHADED
            vec3 stemUp = viewMatrix[1].xyz;
            vec3 stemBend = viewMatrix[0].xyz * bend.x + viewMatrix[2].xyz * bend.y;
            vNormal += (stemBend * dot(stemUp,vNormal) - stemUp * dot(stemBend,vNormal))
              * ${blade ? "1.32" : ".72"};
          #endif
          mvPosition.xz += bend;
          ${blade ? `
          // Taper alpha only beyond 18 m, ahead of the tile boundary.
          vec2 root = (modelMatrix * instanceMatrix[3]).xz;
          vMeadowFringe = uMeadowFringe * smoothstep(${(MEADOW_FULL_DISTANCE ** 2).toFixed(2)}, ${(MEADOW_EDGE_DISTANCE ** 2).toFixed(2)}, dot(root,root));` : ""}

        #endif
        mvPosition = modelViewMatrix * mvPosition;`));
    receiveCloudLight(shader, renderer);
  };
  const grass = material(true,true);
  return { wind, field, vector, anchor, phase, traces, canopy: material(false), cover: material(true,true,true), flower: grass, grass, scene: null as THREE.Scene | null };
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
    breeze.field.leftBoot = breeze.field.rightBoot = breeze.field.companionBase = undefined;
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

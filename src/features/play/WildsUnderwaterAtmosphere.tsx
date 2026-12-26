"use client";

import { useContext, useEffect, useMemo, useRef, type MutableRefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { stormStrength } from "./wilds-snow";
import { FieldContext } from "./WildsFieldCompanion";
import { wildsFieldForScene } from "./use-wilds-foliage-breeze";
import { createSwimWake, writeSwimWake, createDiveSample, writeDiveSample, type localWaterFlow } from "./wilds-dive";
import type { WildsVerticalTraversalState } from "./wilds-vertical-traversal";
import type { WildsQualityProfile } from "./wilds-quality-profile";

const UNDERWATER_FOG_NEAR = 1.8;
const UNDERWATER_FOG_FAR = 18;

// A soft rim and an off-centre glint in the existing single points draw.
function bubbleMap() {
  const rgba = new Uint8Array(32 * 32 * 4);
  for (let i = 0; i < 1024; i++) {
    const x = (i % 32 - 15.5) / 16, y = ((i >> 5) - 15.5) / 16;
    const r = Math.hypot(x, y);
    const rim = Math.max(0, 1 - Math.abs(r - .77) * 5);
    const glint = Math.max(0, 1 - Math.hypot(x + .34, y - .46) * 3.2);
    rgba[i*4] = rgba[i*4+1] = rgba[i*4+2] = 255;
    rgba[i*4+3] = Math.min(255, (r < .8 ? 21 : 0) + 132 * rim + 255 * glint);
  }
  const map = new THREE.DataTexture(rgba,32,32);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

export function WildsUnderwaterAtmosphere({
  vertical, surfaceY, flow, player, floor, companion, opensInWater = false,
  cameraSubmergedRef,
  qualityProfile,
  surfaceFog,
  surfaceFogFar,
  surfaceFogNear,
  surfaceSky
}: {
  player: {x:number;z:number};
  floor: number;
  companion?: import("./wilds-presence-motion").WildsPresenceMotion["companion"];
  opensInWater?: boolean;
  vertical: MutableRefObject<WildsVerticalTraversalState>;
  surfaceY: number;
  flow: ReturnType<typeof localWaterFlow>;
  cameraSubmergedRef: MutableRefObject<boolean>;
  qualityProfile: WildsQualityProfile;
  surfaceFog: string;
  surfaceFogFar: number;
  surfaceFogNear: number;
  surfaceSky: string;
}) {
  const { gl, scene } = useThree();
  const local = useMemo(createDiveSample, []);
  const dive = useContext(FieldContext)?.dive ?? local;
  const map = useMemo(bubbleMap, []);
  useEffect(() => () => map.dispose(), [map]);
  const dry = useRef(false);
  const particles = useRef<THREE.Points>(null);
  const particleMaterial = useRef<THREE.PointsMaterial>(null);
  const fill = useRef<THREE.AmbientLight>(null);
  const mix = useRef(0);
  const surfaceFogColor = useMemo(() => new THREE.Color(surfaceFog), [surfaceFog]);
  const surfaceSkyColor = useMemo(() => new THREE.Color(surfaceSky), [surfaceSky]);
  const shallows = useMemo(() => new THREE.Color("#116673"), []);
  const depths = useMemo(() => new THREE.Color("#102947"), []);
  const underwaterFogColor = useMemo(() => new THREE.Color(), []);
  // Match the fog at the far limit so the streamed seabed has no visible rim.
  const underwaterLightColor = useMemo(() => new THREE.Color("#72d8ce"), []);
  const blendedFog = useMemo(() => new THREE.Color(), []);
  const blendedSky = useMemo(() => new THREE.Color(), []);
  const particleCount = qualityProfile.tier === "low" ? 18 : qualityProfile.tier === "medium" ? 28 : 40;
  const wake = useMemo(createSwimWake, []);
  const positions = useMemo(() => new Float32Array(particleCount * 3), [particleCount]);

  useEffect(() => () => {
    if (scene.background instanceof THREE.Color) scene.background.copy(surfaceSkyColor);
    if (scene.fog instanceof THREE.Fog) {
      scene.fog.color.copy(surfaceFogColor);
      scene.fog.near = surfaceFogNear;
      scene.fog.far = surfaceFogFar;
    }
    gl.toneMappingExposure = 1.08;
  }, [gl, scene, surfaceFogColor, surfaceFogFar, surfaceFogNear, surfaceSkyColor]);

  useEffect(() => { dry.current = false; }, [surfaceSky, surfaceFog, surfaceFogNear, surfaceFogFar]);
  useFrame(({ clock, camera }, delta) => {
    const target = cameraSubmergedRef.current ? 1 : 0;
    const swimmer = vertical.current;
    const weather = wildsFieldForScene(scene)?.weather;
    const storm = surfaceFogNear > 2 ? stormStrength(weather) : 0;
    // Match the same altitude band and rain-dependent base as the cloud
    // shader. Mist softens the slope in front of the denser cloud volume.
    const eyeY = floor + camera.position.y;
    const cloud = surfaceFogNear > 2
      ? THREE.MathUtils.smoothstep(eyeY, 10 - 3 * (weather?.precipitation ?? 0), 15)
        * (1 - THREE.MathUtils.smoothstep(eyeY, 19, 26)) : 0;
    if (!target && dry.current && swimmer.layer !== "water" && !storm && !cloud) return;
    mix.current = THREE.MathUtils.damp(mix.current, target, 32, delta);
    if (Math.abs(mix.current - target) < .001) mix.current = target;
    dry.current = mix.current === 0 && !storm && !cloud;
    if (swimmer.layer === "water") {
      writeDiveSample(dive, swimmer, surfaceY, flow, weather,
        !!target && !qualityProfile.reducedMotion);
    } else {
      dive.bubbles = false;
      dive.depth = dive.clearance = dive.dx = dive.dz = 0;
    }
    const amount = mix.current;
    const depth = THREE.MathUtils.smoothstep(surfaceY - floor - camera.position.y, .75, 7);
    underwaterFogColor.copy(shallows).lerp(depths, depth).multiplyScalar(1 - .27 * storm);
    // Keep the local sky luminance through night storms and let mist
    // recede with the wind. Reuse the scene fog, including on resurfacing.
    blendedFog.copy(surfaceFogColor).multiplyScalar(1 + (weather?.snow ? .18 : -.34) * storm);
    blendedSky.copy(surfaceSkyColor).lerp(blendedFog, .78 * storm).lerp(underwaterFogColor, amount);
    blendedFog.lerp(underwaterFogColor, amount);
    if (scene.background instanceof THREE.Color) scene.background.copy(blendedSky);
    if (scene.fog instanceof THREE.Fog) {
      scene.fog.color.copy(blendedFog);
      scene.fog.near = THREE.MathUtils.lerp(surfaceFogNear * (1 - .65 * Math.max(storm, cloud)), UNDERWATER_FOG_NEAR, amount);
      scene.fog.far = THREE.MathUtils.lerp(surfaceFogFar * (1 - .42 * Math.max(storm, cloud)), UNDERWATER_FOG_FAR - 4 * depth, amount);
    }
    gl.toneMappingExposure = THREE.MathUtils.lerp(1.08, 0.76, amount);
    if (fill.current) {
      fill.current.color.copy(underwaterLightColor);
      fill.current.intensity = amount * (.46 - .21 * depth);
    }
    if (!dive.bubbles || !companion) wake.space="";
    if (particles.current) {
      particles.current.visible = amount > 0.01;
      if (amount > .01) {
        const time = qualityProfile.reducedMotion ? 0 : clock.elapsedTime;
        const height = Math.max(.2, dive.depth || 3);
        const base = swimmer.layer === "water" ? swimmer.offset : 0;
        const fresh = companion && performance.now()-companion.atMs<160 ? companion : undefined;
        const count = writeSwimWake(wake,fresh,dive,surfaceY,delta,player,floor,positions);
        for (let i = count; i < particleCount; i++) {
          const age = (i * .618034 + time * (.28 + i % 5 * .035)) % 1;
          const phase = i * 2.399963 + age * .62;
          const radius = .68 + (i % 7) * .48 + age * .15;
          positions[i*3] = Math.cos(phase) * radius + dive.dx * age * 2;
          positions[i*3+1] = base + age * Math.min(height, 4);
          positions[i*3+2] = Math.sin(phase) * radius + dive.dz * age * 2;
        }
        particles.current.geometry.attributes.position!.needsUpdate = true;
      }
    }
    if (particleMaterial.current) particleMaterial.current.opacity = amount * 0.85;
  });

  return <group name="wilds-underwater-atmosphere">
    <ambientLight color="#72d8ce" intensity={0} ref={fill} />
    <points frustumCulled={false} ref={particles} visible={opensInWater}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial color="#b8fff3" depthWrite={false} opacity={0} ref={particleMaterial} map={map} size={0.095} transparent />
    </points>
  </group>;
}

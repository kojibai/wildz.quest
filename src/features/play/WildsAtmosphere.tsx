"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { foliageWindForScene, wildsFieldForScene } from './use-wilds-foliage-breeze';
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { PlayState } from "@/features/play/game-state";
import { projectWildsBiome } from "@/features/play/wilds-biome";
import type { WildsQualityProfile } from "@/features/play/wilds-quality-profile";
import { WILDS_TILE_SIZE } from "@/features/play/WildsEnvironment";
import type { KaiWorldExpression } from "@/features/play/kai-moment-expression";
import type { WildsNightRig } from "@/features/play/wilds-night-visibility";
import { WildsLantern } from "@/features/play/WildsLantern";
import { useWildsReadability } from "@/features/play/WildsReadabilityContext";

export function useWildsCelestialKey(expression: KaiWorldExpression) {
  return useMemo(() => {
    const sun = new THREE.Vector3(
      Math.cos(expression.sun.azimuth) * 8,
      expression.sun.elevation * 9,
      Math.sin(expression.sun.azimuth) * 8
    ).normalize();
    const moon = new THREE.Vector3(
      Math.cos(expression.celestial.moon.azimuth) * 8,
      expression.celestial.moon.elevation * 9,
      Math.sin(expression.celestial.moon.azimuth) * 8
    ).normalize();
    const position = sun.lerp(moon, expression.night.amount).normalize();
    const color = new THREE.Color(expression.sun.color)
      .lerp(new THREE.Color(expression.celestial.moon.color), expression.night.amount);
    return {
      color: color.getStyle(),
      glow: color.multiplyScalar(1 - expression.night.amount * .86),
      direction: position,
      intensity: THREE.MathUtils.lerp(expression.sun.intensity, expression.celestial.moon.intensity, expression.night.amount),
      position: position.clone().multiplyScalar(9).toArray() as [number, number, number]
    };
  }, [
    expression.celestial.moon.azimuth,
    expression.celestial.moon.color,
    expression.celestial.moon.elevation,
    expression.celestial.moon.intensity,
    expression.night.amount,
    expression.sun.azimuth,
    expression.sun.color,
    expression.sun.elevation,
    expression.sun.intensity
  ]);
}

export function WildsAtmosphere({
  celestialKey,
  encounter,
  missionProgress,
  player,
  qualityProfile,
  expression,
  nightRig,
  interior = false
}: {
  celestialKey: ReturnType<typeof useWildsCelestialKey>;
  encounter: PlayState["encounter"];
  missionProgress: number;
  player: PlayState["player"];
  qualityProfile: WildsQualityProfile;
  expression: KaiWorldExpression;
  nightRig: WildsNightRig;
  interior?: boolean;
}) {
  const readability = useWildsReadability();
  const tileX = Math.floor(player.x / WILDS_TILE_SIZE);
  const tileZ = Math.floor(player.z / WILDS_TILE_SIZE);
  const biome = useMemo(() => projectWildsBiome(tileX, tileZ, missionProgress), [missionProgress, tileX, tileZ]);
  const hot = encounter.phase === "hint" && encounter.proximity === "hot";
  // A neutral skylight preserves material colors; the existing celestial key supplies warmth.
  const skyLight = useMemo(() => new THREE.Color("#d8e8e5")
    .lerp(new THREE.Color(expression.sky.tint), .28 + expression.night.amount * .51)
    .getStyle(), [expression.sky.tint, expression.night.amount]);
  const groundLight = useMemo(() => new THREE.Color("#6c7956")
    .lerp(new THREE.Color("#344956"), expression.night.amount)
    .getStyle(), [expression.night.amount]);
  // Keep a soft front fill and let it favor the shadow side as the sun travels. Ease through dusk
  // instead of switching the entire scene to blue at a single threshold.
  const fillColor = useMemo(() => new THREE.Color("#e0edff")
    .lerp(new THREE.Color("#9fb8ff"), THREE.MathUtils.smoothstep(expression.night.amount, 0, .65)),
  [expression.night.amount]);
  if (interior) return <group name="cave-local-lighting">
    <ambientLight intensity={.012} color="#5b6770" />
    <WildsLantern intensity={nightRig.lanternIntensity} qualityTier={qualityProfile.tier} visible={nightRig.lanternVisible} />
  </group>;
  return (
    <group name={`verdant-atmosphere-${biome.weather}`}>
      <hemisphereLight color={skyLight} groundColor={groundLight} intensity={(expression.lighting.hemisphere + .5 - .24 * expression.night.amount) * biome.luminosity * (1 - readability.darkness * 0.42)} />
      <directionalLight
        castShadow
        color={celestialKey.color}
        intensity={celestialKey.intensity * biome.luminosity * (1 - readability.darkness * 0.32)}
        position={celestialKey.position}
        shadow-intensity={expression.lighting.shadow}
        shadow-normalBias={.015}
        shadow-radius={1.4}
        shadow-camera-bottom={-8}
        shadow-camera-left={-8}
        shadow-camera-right={8}
        shadow-camera-top={8}
        shadow-mapSize-height={qualityProfile.shadowMapSize}
        shadow-mapSize-width={qualityProfile.shadowMapSize}
      />
      <directionalLight color={fillColor} intensity={nightRig.characterFill * 0.6 + nightRig.rim + .54 * (1 - expression.night.amount)}
        position={[3 - celestialKey.position[0] * .38, 4, 6 - celestialKey.position[2] * .38]} />
      <WildsLantern intensity={nightRig.lanternIntensity} qualityTier={qualityProfile.tier} visible={nightRig.lanternVisible} />
      <SunShafts color={expression.sun.color} strength={(biome.weather === "sun-shower" ? 1 : 0.68) * expression.sun.intensity * (1 - readability.darkness)} />
      <CanopyShadows />
      <PollenDrift count={Math.max(10, Math.round(34 * qualityProfile.particles))} speed={expression.particles.speed} tint={expression.accent} weather={biome.weather} />
      {hot ? <FoliageSurge /> : null}
    </group>
  );
}

function SunShafts({ strength, color }: { strength: number; color: string }) {
  const shaftsMaterial = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ scene }) => {
    if (shaftsMaterial.current) shaftsMaterial.current.opacity = strength * (1 - .72 * (wildsFieldForScene(scene)?.rain ?? 0));
  });
  const geometry = useMemo(() => {
    const positions: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    const columns = [-1, -.4, .4, 1];
    const rows = [-1, -.5, .45, 1];
    [-1.8, -.5, .9].forEach((x, index) => {
      const start = positions.length / 3;
      const skew = index * .12;
      for (let row = 0; row < rows.length; row++) {
        for (let column = 0; column < columns.length; column++) {
          const u = columns[column]!, v = rows[row]!;
          const width = u * (.34 + index * .08) * (1 - v * .25);
          positions.push(x + width * Math.cos(skew), v * 3.75, -index * .7 - width * Math.sin(skew));
          colors.push(1, 1, 1, (1 - Math.abs(u)) * (1 - Math.abs(v)) * (.07 + index * .02));
          if (!row || !column) continue;
          const vertex = start + row * columns.length + column;
          const above = vertex - columns.length;
          indices.push(above - 1, vertex - 1, above, above, vertex - 1, vertex);
        }
      }
    });
    const shafts = new THREE.BufferGeometry();
    shafts.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    shafts.setAttribute("color", new THREE.Float32BufferAttribute(colors, 4));
    shafts.setIndex(indices);
    return shafts;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh name="sun-shafts" geometry={geometry} position={[0, 2.8, -1.2]} rotation={[0, 0, -.22]}>
      <meshBasicMaterial ref={shaftsMaterial} blending={THREE.AdditiveBlending} color={color} depthWrite={false}
        opacity={strength} side={THREE.DoubleSide} forceSinglePass transparent vertexColors />
    </mesh>
  );
}

function CanopyShadows() {
  const mesh = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const matrix = new THREE.Matrix4();
    const rotation = new THREE.Quaternion();
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const euler = new THREE.Euler();
    ([[-3.1, -1.8, 1.5], [2.4, -2.7, 1.15], [3.4, 2.2, 1.75], [-2.2, 3.1, 1.22]] as const)
      .forEach(([x, z, radius], index) => {
        rotation.setFromEuler(euler.set(-Math.PI / 2, 0, index * .6));
        matrix.compose(position.set(x, .006, z), rotation, scale.set(radius, radius * .62, 1));
        mesh.current?.setMatrixAt(index, matrix);
      });
    if (mesh.current) mesh.current.instanceMatrix.needsUpdate = true;
  }, []);
  return <instancedMesh args={[undefined, undefined, 4]} name="canopy-shadows" ref={mesh}>
    <circleGeometry args={[1, 10]} />
    <meshBasicMaterial color="#174a32" depthWrite={false} opacity={.09} transparent />
  </instancedMesh>;
}

function PollenDrift({ count, weather, speed, tint }: { count: number; weather: string; speed: number; tint: string }) {
  const readability = useWildsReadability();
  const drift = useMemo(() => {
    const air = { value: new THREE.Vector3() };
    const compile: THREE.Material["onBeforeCompile"] = shader => {
      shader.uniforms.uPollenAir = air;
      shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>
        uniform vec3 uPollenAir;`).replace("#include <project_vertex>", THREE.ShaderChunk.project_vertex.replace(
        "mvPosition = modelViewMatrix * mvPosition;", `
        #ifdef USE_INSTANCING
          float seed = instanceMatrix[3].z + instanceMatrix[3].y * 3.5;
          float wave = sin(seed + uPollenAir.z * (.7 + .03 * seed));
          mvPosition.xz += uPollenAir.xy * (1.0 + .46 * wave);
          mvPosition.y += .15 * (wave - sin(seed));
        #endif
        mvPosition = modelViewMatrix * mvPosition;`));
    };
    return { air, compile };
  }, []);
  const mesh = useRef<THREE.InstancedMesh>(null);
  const motes = useMemo(() => Array.from({ length: count }, (_, index) => ({
    x: Math.sin(index * 91.7) * 5.6,
    y: 0.45 + ((index * 37) % 100) / 100 * 3.4,
    z: Math.cos(index * 47.3) * 5.6,
    scale: 0.018 + (index % 5) * 0.006
  })), [count]);
  useLayoutEffect(() => {
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    motes.forEach((mote, index) => {
      scale.setScalar(mote.scale);
      quaternion.setFromEuler(new THREE.Euler(index * 0.17, index * 0.31, index * 0.11));
      matrix.compose(new THREE.Vector3(mote.x, mote.y, mote.z), quaternion, scale);
      mesh.current?.setMatrixAt(index, matrix);
    });
    if (mesh.current) mesh.current.instanceMatrix.needsUpdate = true;
  }, [motes]);
  useFrame(({ scene }, delta) => {
    const air = drift.air.value;
    if (!readability.motionScale) {
      air.set(0, 0, 0);
      if (mesh.current && !Array.isArray(mesh.current.material)) mesh.current.material.opacity = .72;
      return;
    }
    const wind = foliageWindForScene(scene);
    const field = wildsFieldForScene(scene);
    if (mesh.current && !Array.isArray(mesh.current.material)) {
      mesh.current.material.opacity = .72 * (1 - .83 * (field?.rain ?? 0));
    }
    air.z += Math.min(.05, delta) * (weather === "pollen-drift" ? 3.5 : 2.4) * speed;
    const lift = 30 + 26 * Math.sin(air.z * .55);
    air.x = (wind?.x ?? 0) * lift;
    air.y = (wind?.y ?? 0) * lift;
  });
  return (
    <group name="pollen-drift">
      <instancedMesh args={[undefined, undefined, motes.length]} frustumCulled={false} ref={mesh}>
        <octahedronGeometry args={[1, 0]} />
        <meshBasicMaterial onBeforeCompile={drift.compile} color={weather === "sun-shower" ? "#d8fbff" : tint} depthWrite={false} transparent opacity={0.72} />
      </instancedMesh>
    </group>
  );
}

function FoliageSurge() {
  const readability = useWildsReadability();
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    if (!ref.current) return;
    const elapsed = performance.now() / 1_000;
    ref.current.rotation.y = elapsed * 1.4 * readability.motionScale;
    ref.current.scale.setScalar(0.9 + Math.sin(elapsed * 7) * 0.12 * readability.motionScale);
  });
  return (
    <group name="foliage-surge" position={[0, 0.26, -1.8]} ref={ref}>
      {Array.from({ length: 9 }, (_, index) => {
        const angle = (index / 9) * Math.PI * 2;
        return (
          <mesh key={index} position={[Math.cos(angle) * 0.74, 0.08 + (index % 3) * 0.12, Math.sin(angle) * 0.74]} rotation={[angle * 0.3, angle, angle * 0.5]} scale={[0.08, 0.18, 0.035]}>
            <sphereGeometry args={[1, 7, 5]} />
            <meshStandardMaterial color={index % 2 ? "#74c55c" : "#3f9551"} emissive="#8eea6a" emissiveIntensity={0.08} roughness={0.78} />
          </mesh>
        );
      })}
    </group>
  );
}

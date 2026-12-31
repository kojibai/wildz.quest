"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { foliageWindForScene, wildsFieldForScene } from './use-wilds-foliage-breeze';
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { canopySeason, kaiCanopyDay, seasonalPollination } from "./wilds-kai-season";
import { GOLDEN_ANGLE } from "./wilds-natural-form";
import { writeGroundBounce } from "./wilds-cloud-light";
import { radioPulse } from "./wildz-radio-signal";
import { seedLight, createSparkleUniforms, placePollen, pollenOrigin, twilightLights, stormStrength, showAmbientMotes, createDriftUniforms, driftFragment, driftVertex } from "./wilds-snow";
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
    // The sky disc follows a body, never the interpolated light between them.
    const daylight = sun.y >= 0;
    const body = daylight ? sun : moon;
    const phase = new THREE.Vector2(daylight ? 1 : 2 * expression.celestial.moon.light - 1,
      daylight ? 0 : -Math.sin(expression.celestial.moon.fraction * Math.PI * 2));
    const disc = new THREE.Vector4(body.x, body.y, body.z, daylight ? 1 : moon.y > 0 ? expression.night.amount : 0);
    // Twilight glow comes from the horizon, never through the ground.
    if (!daylight) {
      // Keep diffuse twilight above ground. A moon below the horizon casts no light.
      if (moon.y < 0) moon.setY(0).normalize();
      sun.setY(0).normalize().lerp(moon, expression.night.amount).normalize();
    }
    const position = sun;
    const color = new THREE.Color(expression.sun.color)
      .lerp(new THREE.Color(expression.celestial.moon.color), expression.night.amount);
    return {
      color: color.getStyle(),
      glow: color.multiplyScalar(1 - expression.night.amount * (1 - .14 * expression.celestial.moon.light * disc.w)),
      phase,
      direction: position,
      disc,
      intensity: THREE.MathUtils.lerp(expression.sun.intensity, expression.celestial.moon.intensity, expression.night.amount),
      position: position.clone().multiplyScalar(9).toArray() as [number, number, number]
    };
  }, [
    expression.celestial.moon.azimuth,
    expression.celestial.moon.color,
    expression.celestial.moon.elevation,
    expression.celestial.moon.intensity,
    expression.celestial.moon.fraction,
    expression.celestial.moon.light,
    expression.night.amount,
    expression.sun.azimuth,
    expression.sun.color,
    expression.sun.elevation,
    expression.sun.intensity
  ]);
}

// A cold restore underground has no outdoor pass to allocate the depth
// texture. Initialize it once before the cave samples the shadow uniform.
// Three clears needsUpdate after rendering, so the frozen map stays idle.
function initializeSunShadow(light: THREE.DirectionalLight | null) {
  if (light && !light.shadow.map) light.shadow.needsUpdate = true;
}

export function WildsAtmosphere({
  dust, floorY = 0, waterSurfaceY,
  retainSky,
  room,
  celestialKey,
  encounter,
  missionProgress,
  player,
  qualityProfile,
  expression,
  nightRig,
  submerged,
  caveLight = false,
  crossing = false,
  interior = false
}: {
  dust?: React.RefObject<THREE.ShaderMaterial | null>;
  floorY?: number;
  waterSurfaceY: number;
  retainSky?: boolean;
  room?: React.RefObject<number>;
  celestialKey: ReturnType<typeof useWildsCelestialKey>;
  encounter: PlayState["encounter"];
  missionProgress: number;
  player: PlayState["player"];
  qualityProfile: WildsQualityProfile;
  expression: KaiWorldExpression;
  nightRig: WildsNightRig;
  submerged?: React.RefObject<boolean>;
  caveLight?: boolean;
  crossing?: boolean;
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
  const hemisphere = useRef<THREE.HemisphereLight>(null);
  const groundLight = useMemo(() => new THREE.Color("#988667"), []);
  const bounce = useMemo(() => new THREE.Color(), []);
  // Keep a soft front fill and let it favor the shadow side as the sun travels. Ease through dusk
  // instead of switching the entire scene to blue at a single threshold.
  const fillColor = useMemo(() => new THREE.Color("#eef4ff")
    .lerp(new THREE.Color("#9fb8ff"), THREE.MathUtils.smoothstep(expression.night.amount, 0, .65)),
  [expression.night.amount]);
  const fill = useRef<THREE.DirectionalLight>(null);
  const daylight = useMemo(() => new THREE.Color(fillColor), [fillColor]);
  const lamplight = useMemo(() => new THREE.Color("#ffd29c"), []);
  const baseFill = nightRig.characterFill * .6 + nightRig.rim + .73 * (1 - expression.night.amount);
  const previous = useRef(-1);
  // Let the eye adjust to the sky after crossing the threshold. Reuse the
  // existing fill, scaled by actual daylight. Never obscure the first step.
  const below = useRef(interior);
  const emerging = useRef(0);
  useLayoutEffect(()=>{
    if(interior) emerging.current=0;
    else if(below.current && !qualityProfile.reducedMotion) emerging.current=.48;
    below.current=interior;
  },[interior,qualityProfile.reducedMotion]);
  useLayoutEffect(() => { previous.current = -1; }, [daylight, baseFill, interior, expression.night.amount]);
  useFrame(({scene},delta) => {
    if (!interior && hemisphere.current) {
      const weather = wildsFieldForScene(scene)?.weather;
      writeGroundBounce(bounce, floorY - waterSurfaceY, weather?.precipitation ?? 0, !!weather?.snow, expression.night.amount);
      hemisphere.current.groundColor.lerp(bounce, 1 - Math.exp(-6 * delta));
    }
    if(interior && readability.motionScale)radioPulse(delta,false);
    const mix = room?.current ?? 0;
    if (interior || !fill.current || (!emerging.current && mix === previous.current)) return;
    emerging.current = submerged?.current || qualityProfile.reducedMotion ? 0 : Math.max(0,emerging.current-delta);
    const light = (emerging.current/.48)**2 * (1-expression.night.amount) * (1-mix);
    previous.current = mix;
    fill.current.color.copy(daylight).lerp(lamplight, .68 * mix);
    fill.current.intensity = baseFill + .65*light + mix * (.17 + .68 * expression.night.amount);
  });
  // Stable light counts let actors keep their compiled shaders on both
  // sides of a doorway. Block sunlight and stop shadow-map work below ground.
  return (
    <group name={interior ? "cave-local-lighting" : `verdant-atmosphere-${biome.weather}`}>
      <hemisphereLight ref={hemisphere} color={interior ? crossing ? "#a5ded2" : "#fae5c8" : skyLight} groundColor={interior ? crossing ? "#6c6655" : "#a78979" : groundLight} intensity={interior ? (caveLight ? .85 : crossing ? .68 : .012) : (expression.lighting.hemisphere + .5 - .24 * expression.night.amount) * biome.luminosity * (1 - readability.darkness * 0.42)} />
      <directionalLight
        castShadow
        ref={initializeSunShadow}
        color={celestialKey.color}
        shadow-autoUpdate={!interior}
        intensity={interior ? 0 : celestialKey.intensity * biome.luminosity * (1 - readability.darkness * 0.32)}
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
      <directionalLight ref={fill} color={fillColor} intensity={interior ? 0 : baseFill}
        position={[3 - celestialKey.position[0] * .38, 4, 6 - celestialKey.position[2] * .38]} />
      {/* The outdoor landmark pair leaves with the landscape. Reuse those
          two light slots for local bounce so skinned actors keep the same
          shader variant, even when entering with an unlit companion. */}
      {interior && <>
        <pointLight color="#ffdfb6" position={[0,3.1,0]} distance={10} intensity={caveLight ? 6 : 0} />
        <pointLight color="#9edfd4" position={[0,.28,0]} distance={5} intensity={caveLight ? .48 : 0} />
      </>}
      <WildsLantern intensity={nightRig.lanternIntensity} qualityTier={qualityProfile.tier} visible={nightRig.lanternVisible} />
      {!interior && expression.sun.elevation > 0 && <SunShafts direction={celestialKey.direction} room={room} color={expression.sun.color} strength={(biome.weather === "sun-shower" ? 1 : 0.68) * expression.sun.intensity * (1 - readability.darkness)} />}
      {(!interior || retainSky) && <PollenDrift dust={dust} floorY={floorY} player={player} interior={interior} room={room} submerged={submerged}
        sun={celestialKey.direction} daylight={1 - expression.night.amount}
        count={Math.max(10, Math.round(34 * qualityProfile.particles))} speed={expression.particles.speed} tint={expression.accent} weather={biome.weather} />}
      {!interior && hot ? <FoliageSurge /> : null}
    </group>
  );
}

function SunShafts({ direction, room, strength, color }: { direction: THREE.Vector3; room?: React.RefObject<number>; strength: number; color: string }) {
  const rotation = useMemo(() => new THREE.Quaternion().setFromUnitVectors(THREE.Object3D.DEFAULT_UP, direction), [direction]);
  const shaftsMaterial = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ scene }) => {
    if (shaftsMaterial.current) shaftsMaterial.current.opacity = strength * (1 - (room?.current ?? 0)) * (1 - .72 * (wildsFieldForScene(scene)?.rain ?? 0));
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
    <mesh name="sun-shafts" geometry={geometry} position={[0, 2.8, -1.2]} quaternion={rotation}>
      <meshBasicMaterial ref={shaftsMaterial} blending={THREE.AdditiveBlending} color={color} depthWrite={false}
        opacity={strength} side={THREE.DoubleSide} forceSinglePass transparent vertexColors />
    </mesh>
  );
}

function PollenDrift({ dust, floorY = 0, count, weather, speed, tint, submerged, room, player, interior, sun, daylight }: {
  sun: THREE.Vector3; daylight: number;
  dust?: React.RefObject<THREE.ShaderMaterial | null>; floorY?: number;
  player: PlayState["player"]; interior:boolean; room?:React.RefObject<number>; submerged?: React.RefObject<boolean>; count: number; weather: string; speed: number; tint: string }) {
  const readability = useWildsReadability();
  const uniforms = useMemo(() => createDriftUniforms("#ffffff"), []);
  const material = useRef<THREE.ShaderMaterial>(null);
  const regionX=player.origin?.regionX,regionZ=player.origin?.regionZ;
  const originX=useMemo(()=>pollenOrigin(regionX),[regionX]);
  const originZ=useMemo(()=>pollenOrigin(regionZ),[regionZ]);
  const pollen = useRef({day:-1, intensity:1, travelX:0, travelZ:0});
  useLayoutEffect(() => {
    seedLight(uniforms.tint.value, weather === "sun-shower" ? "#d8fbff" : tint);
  }, [uniforms,tint,weather]);
  const mesh = useRef<THREE.InstancedMesh>(null);
  const motes = useMemo(() => Array.from({ length: count * 3 }, (_, index) => {
    const radius = (index < count ? 5.6 : 7) * Math.sqrt(((index % count) + .5) / count);
    const angle = index * GOLDEN_ANGLE;
    return {
      x: Math.sin(angle) * radius, z: Math.cos(angle) * radius,
      y: .45 + ((index * 37) % 100) / 100 * 3.4,
      scale: .018 + (index % 5) * .006
    };
  }), [count]);
  useLayoutEffect(() => {
    const matrix = new THREE.Matrix4();
    motes.forEach(({x,y,z,scale}, index) => {
      mesh.current?.setMatrixAt(index, matrix.makeScale(scale,scale,scale).setPosition(x,y,z));
    });
    if (mesh.current) mesh.current.instanceMatrix.needsUpdate = true;
  }, [motes]);
  useFrame(({ scene, viewport }, delta) => {
    if (interior) return;
    const field = wildsFieldForScene(scene);
    const visible = !submerged?.current && !!field && (field.weather.snow ||
      field.weather.precipitation >= .22 || showAmbientMotes(field.weather));
    if (mesh.current) mesh.current.visible = visible;
    const driftWithRadio=visible && weather==="pollen-drift" && !field.weather.snow && field.weather.precipitation<.22;
    const pulse=readability.motionScale ? radioPulse(delta,driftWithRadio || field?.flying===true) : 0;
    if(field)field.radioEnergy=pulse;
    if (!visible || !material.current) return;
    // R3F copies each uniform wrapper when mounting a ShaderMaterial.
    // Always write animated scalars to the actual material.
    const drift = material.current.uniforms as ReturnType<typeof createDriftUniforms>;
    const air = drift.air.value;
    const snow = field.weather.snow ? field.weather.precipitation : 0;
    const day = kaiCanopyDay(field?.visualPulse ?? 0);
    if (day !== pollen.current.day) {
      pollen.current.day = day;
      pollen.current.intensity = seasonalPollination[canopySeason(day).season];
    }
    const rain = !snow && field && field.weather.precipitation >= .22 ? field.weather.precipitation : 0;
    const intensity = snow || rain;
    const squall = stormStrength(field.weather);
    if (mesh.current) mesh.current.count = Math.min(mesh.current.instanceMatrix.count,
      Math.round(count * (1 + intensity * intensity + squall)));
    drift.squall.value = readability.motionScale ? squall : 0;
    drift.twilight.value = !intensity && readability.motionScale && !interior && weather === "pollen-drift"
      ? twilightLights(field.visualPulse, field.weather, pollen.current.intensity) : 0;
    drift.snowfall.value = snow;
    drift.rainfall.value = rain;
    const open = 1 - (room?.current ?? 0);
    const ambient = 1 - .78 * (readability.darkness ?? 0);
    const altitude = 1 - .86 * THREE.MathUtils.smoothstep(floorY, 9, 25);
    const seeds = altitude * Math.max(ambient, drift.twilight.value);
    drift.opacity.value = open * (snow ? .66 + .32 * snow : rain ? .36 + .45 * rain : .68 * pollen.current.intensity * seeds);
    const dt = readability.motionScale ? Math.min(.05, delta) : 0;
    if (!readability.motionScale) air.set(0, 0, 0);
    else if (dt > 0) {
      const wind = foliageWindForScene(scene);
      if (driftWithRadio) drift.opacity.value *= 1 + .13 * pulse;
      drift.seconds.value += dt * (driftWithRadio ? 1 + .09 * pulse : 1);
      air.z += dt * (weather === "pollen-drift" ? 3.5 : 2.4) * speed;
      const lift = 30 + 26 * field.gust;
      air.x = (wind?.x ?? 0) * lift;
      air.y = (wind?.y ?? 0) * lift;
    }
    if (!intensity) {
      // Advect both layers in world space. No particle loop, position upload
      // or large jump when the tab returns from the background.
      const column = pollen.current;
      column.travelX += dt * .19 * field.weather.windX;
      column.travelZ += dt * .19 * field.weather.windZ;
      drift.seedSun.value.set(sun.x, sun.y, sun.z, daylight * ambient);
      placePollen(drift.trailOffset.value, drift.meadowPhase.value, player, originX, originZ, column.travelX, column.travelZ);
      if (dust?.current) {
        const fine = dust.current.uniforms as ReturnType<typeof createSparkleUniforms>;
        fine.trailOffset.value.copy(drift.trailOffset.value);
        fine.meadowPhase.value.copy(drift.meadowPhase.value);
        fine.air.value.copy(air);
        fine.seedSun.value.copy(drift.seedSun.value);
        fine.visibility.value = open * ambient * altitude;
        fine.pixelRatio.value = viewport.dpr;
      }
    }
  });
  return (
    <group name="pollen-drift" visible={!interior}>
      <instancedMesh args={[undefined, undefined, motes.length]} frustumCulled={false} ref={mesh}>
        <planeGeometry args={[2, 2]} />
        <shaderMaterial ref={material} vertexShader={driftVertex} fragmentShader={driftFragment} uniforms={uniforms}
          depthWrite={false} transparent />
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

"use client";

import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { useWildsCelestialKey } from "./WildsAtmosphere";
import { CLOUD_FRAGMENT, CLOUD_VERTEX, createWildsCloudNoise, DISTANT_CLOUDS } from "./wilds-cloud-bank";
import { clearCloudLight, cloudLightFor, writeCloudLight } from "./wilds-cloud-light";
import { foliageWindForScene, wildsFieldForScene } from "./use-wilds-foliage-breeze";
import type { KaiWorldExpression } from "./kai-moment-expression";
import { projectWildsConstellationStars, projectWildsStarField } from "./wilds-celestial-model";
import type { WildsQualityProfile } from "./wilds-quality-profile";

const SKY_VERTEX_SHADER = `
varying vec3 vSkyDirection;
void main() {
  vSkyDirection = normalize(position);
  vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position = clip.xyww;
}
`;

const SKY_FRAGMENT_SHADER = `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uMist;
uniform vec3 uLight;
uniform vec4 uDisc;
uniform vec2 uPhase;
uniform vec3 uGlow;
uniform vec2 uDrift;
uniform float uNight;
${DISTANT_CLOUDS}
float cloudHash(vec2 p) {
  vec3 h = fract(p.xyx * vec3(.1031, .1030, .0973));
  h += dot(h, h.yzx + 33.33);
  return fract((h.x + h.y) * h.z);
}
float cloudLayer(vec2 point) {
  vec2 p = floor(point), f = fract(point);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(cloudHash(p), cloudHash(p + vec2(1.,0.)), f.x),
             mix(cloudHash(p + vec2(0.,1.)), cloudHash(p + 1.), f.x), f.y);
}
varying vec3 vSkyDirection;
void main() {
  vec3 ray = normalize(vSkyDirection);
  vec3 sky = mix(uHorizon, uZenith, smoothstep(.015, .72, ray.y));
  float visibility = smoothstep(-.025, .115, ray.y);
  if (ray.y > 0.) {
    float alignLight = max(0., dot(ray, uLight));
    float halo = pow(alignLight, 13.);
    float disc = uDisc.w * smoothstep(.99942, .99976, dot(ray, uDisc.xyz));
    if (disc > 0. && uPhase.x < 1.) {
      // Shade the projected lunar sphere only inside the apparent disc.
      vec3 right = normalize(vec3(-uDisc.z, 0., uDisc.x));
      vec3 offset = (ray - uDisc.xyz) / .0286;
      float normalZ = sqrt(max(0., 1. - dot(offset, offset)));
      float facing = dot(vec2(normalZ, dot(offset, right)), uPhase);
      disc *= smoothstep(-.04, .04, facing);
    }
    sky += uGlow * (.27 * halo + .48 * pow(alignLight, 155.) + 2.4 * disc);
    visibility = max(visibility, disc);
    vec2 p = ray.xz * (2.4 / (ray.y + .18)) - uDrift;
    float density = cloudLayer(p) * .6 + cloudLayer(p * 2.37 + 8.4) * .28 + cloudLayer(p * 5.1) * .12;
    float cover = smoothstep(.46, .74, density) * smoothstep(.005, .11, ray.y);
    vec3 vapor = mix(uHorizon, uZenith, .48) * .69 + uGlow * (.37 + halo * .52);
    sky = mix(sky, vapor, cover * (.6 - .36 * uNight));
    // High clouds scatter the solar halo along their thin fringes.
    // Cool the dense cores using the same three density samples.
    float fringe = 4. * cover * (1. - cover);
    sky += uGlow * fringe * (.075 + .74*halo) * (1.-uNight);
    sky *= 1. - vec3(.13,.094,.046) * cover * cover * (1.-.68*halo);
  } else if (ray.y < -.025) {
    vec4 deck = distantClouds(ray);
    sky = deck.rgb;
    visibility = deck.a;
  }
  gl_FragColor = vec4(sky, 1.);
  #include <tonemapping_fragment>
  gl_FragColor.rgb = mix(uMist, gl_FragColor.rgb, visibility);
  #include <colorspace_fragment>
}
`;

function geometryFor(positions: Float32Array) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  return geometry;
}

function softenStars(shader: Parameters<THREE.Material["onBeforeCompile"]>[0]) {
  // Cull the lower hemisphere in the point vertex pass. The sky group
  // follows the camera, so only its rotation affects the local horizon.
  shader.vertexShader = shader.vertexShader.replace("#include <project_vertex>", `
    #include <project_vertex>
    if ((mat3(modelMatrix) * position).y <= 0.) gl_Position = vec4(2.,2.,2.,1.);`);
  shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
    vec2 point = gl_PointCoord * 2. - 1.;
    diffuseColor.a *= 1. - smoothstep(.15, 1., dot(point, point));
    #include <opaque_fragment>`);
}

function starGeometryFor(positions: Float32Array, brightness: Float32Array) {
  const geometry = geometryFor(positions);
  const colors = new Float32Array(brightness.length * 3);
  const base = new THREE.Color("#dce8ff");
  brightness.forEach((value, index) => {
    colors[index * 3] = base.r * value;
    colors[index * 3 + 1] = base.g * value;
    colors[index * 3 + 2] = base.b * value;
  });
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geometry;
}

export function WildsCelestialSky({
  expression,
  celestialKey,
  qualityProfile,
  player, floorY, submerged, combat, paused
}: {
  expression: KaiWorldExpression;
  celestialKey: ReturnType<typeof useWildsCelestialKey>;
  qualityProfile: WildsQualityProfile;
  player: { x: number; z: number };
  floorY: number;
  combat?: boolean;
  paused?: boolean;
  submerged?: RefObject<boolean>;
}) {
  const sky = useRef<THREE.Group>(null);
  const drift = useMemo(() => new THREE.Vector2(), []);
  const noise = useMemo(createWildsCloudNoise, []);
  const light = useThree(state => cloudLightFor(state.gl));
  useEffect(() => () => {
    clearCloudLight(light, noise);
    noise.dispose();
  }, [light, noise]);
  const cloudWind = useMemo(() => new THREE.Vector2(), []);
  const origin = useMemo(() => new THREE.Vector3(), []);
  const dome = useRef<THREE.ShaderMaterial>(null);
  const clouds = useRef<THREE.ShaderMaterial>(null);
  const steps = useMemo(() => ({ CLOUD_STEPS: qualityProfile.tier === "low" ? 7 : qualityProfile.tier === "medium" ? 11 : 16 }), [qualityProfile.tier]);
  const mist = useMemo(() => new THREE.Color(), []);
  useFrame(({ scene, camera }, delta) => {
    if (!sky.current) return;
    sky.current.visible = !paused && !submerged?.current;
    if (!sky.current.visible) {
      clearCloudLight(light, noise);
      return;
    }
    sky.current.position.copy(camera.position);
    if (scene.fog) mist.copy(scene.fog.color); else mist.set(expression.sky.horizon);
    origin.set(player.x, floorY, player.z);
    const weather = wildsFieldForScene(scene)?.weather;
    const rain = weather?.precipitation ?? 0;
    // Fiber copies scalar uniforms into each material. The sky and bank
    // share their vectors, but both need the current rain level.
    if (dome.current) dome.current.uniforms.uRain!.value = rain;
    if (clouds.current) {
      clouds.current.uniforms.uRain!.value = rain;
      // At summit height the camera can sit inside a cloud. Leave the
      // character and nearby vegetation in clear air as the camera orbits.
      clouds.current.uniforms.uClearance!.value = combat ? camera.position.length() + 2.2 : THREE.MathUtils.clamp(camera.position.length() + 1.5, 2, 9);
    }
    if (weather && !qualityProfile.reducedMotion) {
      const dt = Math.min(delta, .05) * .21;
      cloudWind.x += weather.windX * dt;
      cloudWind.y += weather.windZ * dt;
    }
    writeCloudLight(light, noise, origin, cloudWind, celestialKey.direction, expression.night.amount, rain);
    const breeze = foliageWindForScene(scene);
    if (breeze && !qualityProfile.reducedMotion) drift.addScaledVector(breeze, Math.min(.05, delta) * 2.5);
  });
  const field = useMemo(() => projectWildsStarField(qualityProfile.tier, true), [qualityProfile.tier]);
  const starGeometry = useMemo(() => starGeometryFor(field.positions, field.brightness), [field.brightness, field.positions]);
  const constellationGeometry = useMemo(() => geometryFor(projectWildsConstellationStars()), []);
  const skyUniforms = useMemo(() => ({
    uZenith: { value: new THREE.Color(expression.sky.zenith) },
    uHorizon: { value: new THREE.Color(expression.sky.horizon) },
    uMist: { value: mist },
    uDrift: { value: drift },
    uNight: { value: expression.night.amount },
    uLight: { value: celestialKey.direction },
    uDisc: { value: celestialKey.disc },
    uPhase: { value: celestialKey.phase },
    uGlow: { value: celestialKey.glow }
  }), [celestialKey, drift, mist, expression]);
  const cloudUniforms = useMemo(() => ({
    ...skyUniforms, uClearance:{value:2}, uNoise: { value: noise }, uWind: { value: cloudWind }, uOrigin: { value: origin }, uRain: {value:0}
  }), [skyUniforms, noise, cloudWind, origin]);
  useEffect(() => () => starGeometry.dispose(), [starGeometry]);
  useEffect(() => () => constellationGeometry.dispose(), [constellationGeometry]);

  // One extra sidereal turn per Kai year. The fixed pole corresponds to
  // the world's equinox noon height atan(.92 * 9 / 8), with north at -X.
  const celestialRotation = expression.dayProgress * Math.PI * 2
    + (expression.celestial?.yearProgress ?? 0) * Math.PI * 2 - 2 * Math.PI / 3;
  const starRotation = new THREE.Euler(0, -celestialRotation, Math.atan(.92 * 9 / 8), "ZYX");
  return (
    <group ref={sky} name="wilds-celestial-sky">
      {/* Far depth after opaque geometry avoids shading sky behind the landscape. */}
      <mesh frustumCulled={false} renderOrder={1_000}>
        <sphereGeometry args={[58, 24, 12]} />
        <shaderMaterial
          ref={dome}
          depthWrite={false}
          fragmentShader={SKY_FRAGMENT_SHADER}
          side={THREE.BackSide}
          uniforms={cloudUniforms}
          vertexShader={SKY_VERTEX_SHADER}
        />
      </mesh>
      {/* The foothill blend writes depth at -2. Composite mist over the
          ridge and its trees together, before the water and other effects. */}
      <mesh name="mountain-cloud-banks" renderOrder={-1} frustumCulled={false} raycast={() => null}>
        <sphereGeometry args={[1, 16, 8]} />
        <shaderMaterial ref={clouds} transparent depthWrite={false} side={THREE.BackSide}
          defines={steps} uniforms={cloudUniforms} vertexShader={CLOUD_VERTEX} fragmentShader={CLOUD_FRAGMENT} />
      </mesh>
      <points geometry={starGeometry} renderOrder={-900} rotation={starRotation} visible={expression.night.starOpacity > 0}>
        <pointsMaterial
          onBeforeCompile={softenStars}
          depthWrite={false}
          fog={false}
          opacity={expression.night.starOpacity}
          size={qualityProfile.tier === "low" ? 0.13 : 0.16}
          sizeAttenuation
          transparent
          vertexColors
        />
      </points>
      <points geometry={constellationGeometry} renderOrder={-899} rotation={starRotation} visible={expression.night.starOpacity > 0}>
        <pointsMaterial
          onBeforeCompile={softenStars}
          size={.23}
          sizeAttenuation
          color="#fff5e0"
          depthWrite={false}
          fog={false}
          opacity={expression.night.constellationOpacity}
          transparent
        />
      </points>
    </group>
  );
}

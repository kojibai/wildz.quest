import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { createWildsCloudNoise } from "../src/features/play/wilds-cloud-bank";
import { clearCloudLight, cloudLightFor, cloudLitGround, receiveCloudLight, writeGroundBounce, wildsSkyMist, writeCloudLight } from "../src/features/play/wilds-cloud-light";
import { deriveKaiKlokMoment } from "../src/features/play/kai-klok-moment";
import { projectKaiWorldExpression } from "../src/features/play/kai-moment-expression";
import { createGroundWeather } from "../src/features/play/wilds-ground-weather";
import { weatherWildsStone } from "../src/features/play/wilds-rock-material";
import { wildsBarkRelief } from "../src/features/play/wilds-natural-material";
import { createWildsFoliageBreeze } from "../src/features/play/use-wilds-foliage-breeze";
import { createWildsWaterSurface } from "../src/features/play/wilds-water-surface";

test("daylight haze approaches the horizon while retaining the chapter, moment, darkness and true night", () => {
  const moment = deriveKaiKlokMoment({ occurredAt: "2026-12-27T00:59:21.000Z", authority: "local" });
  const expression = projectKaiWorldExpression(moment);
  const chapter = "#83efa2";
  const horizon = new THREE.Color(expression.sky.horizon);
  const distance = (c: THREE.Color) => Math.hypot(c.r - horizon.r, c.g - horizon.g, c.b - horizon.b);
  const prior = (night: number) => new THREE.Color(chapter)
    .lerp(horizon, .24 + .7 * night)
    .lerp(new THREE.Color(expression.accent), expression.atmosphericInfluence);
  const day = { ...expression, night:{...expression.night, amount:0} };
  const night = { ...expression, night:{...expression.night, amount:1} };
  const style = wildsSkyMist(chapter, day, 0);
  assert.ok(distance(new THREE.Color(style)) < .4 * distance(prior(0)));
  assert.notEqual(style, horizon.getStyle());
  assert.notEqual(style, wildsSkyMist("#c9ddcc", day, 0));
  assert.notEqual(style, wildsSkyMist(chapter, { ...day, accent:"#45befc" }, 0));
  assert.ok(new THREE.Color(wildsSkyMist(chapter, day, .75)).g < new THREE.Color(style).g);
  for (const darkness of [0, .48, 1]) {
    assert.equal(wildsSkyMist(chapter, night, darkness), prior(1).multiplyScalar(.52 * (1 - darkness * .38)).getStyle());
  }
});

test("sun receivers use the sky's shared field and keep the renderer's other lighting and shadow passes", () => {
  const renderer = {} as THREE.WebGLRenderer;
  const light = cloudLightFor(renderer);
  const foliage = createWildsFoliageBreeze();
  for (const receive of [cloudLitGround(createGroundWeather().compile), weatherWildsStone, wildsBarkRelief,
    foliage.grass, foliage.cover, foliage.canopy, foliage.flower,
    createWildsWaterSurface().compile, createWildsWaterSurface(true).compile]) {
    const shader = { ...THREE.ShaderLib.standard, uniforms: {} } as Parameters<typeof receive>[0];
    receive(shader, renderer);
    for (const [name, uniform] of Object.entries(light)) assert.equal(shader.uniforms[name], uniform, name);
    assert.match(shader.vertexShader, /vec4 worldPosition = modelMatrix \* mvPosition;/);
    assert.match(shader.vertexShader, /vWildsSun = wildsSunlight\(worldPosition.xyz\)/);
    assert.doesNotMatch(shader.vertexShader, /#include <(worldpos|project)_vertex>/);
    if (receive === foliage.grass) assert.match(shader.vertexShader, /mvPosition.xz \+= bend;[\s\S]+vec4 worldPosition/);
    assert.match(shader.fragmentShader, /#if UNROLLED_LOOP_INDEX == 0\s+directLight.color \*= vWildsSun;/);
    assert.match(shader.fragmentShader, /getShadow\(/);
    assert.match(shader.fragmentShader, /getPointLightInfo\(/);
    assert.doesNotMatch(shader.fragmentShader, /texture2D\(wildsCloudNoise/);
  }
  const depth = { ...THREE.ShaderLib.depth, uniforms: {} } as Parameters<typeof receiveCloudLight>[0];
  receiveCloudLight(depth, renderer);
  assert.equal(depth.vertexShader, THREE.ShaderLib.depth.vertexShader);
  assert.deepEqual(depth.uniforms, {});
});

test("the cloud bank follows world position across terrain rebases and both texture repeat periods", () => {
  const light = cloudLightFor({} as THREE.WebGLRenderer);
  const noise = createWildsCloudNoise();
  const wind = new THREE.Vector2(-1.7, 6.1);
  const sun = new THREE.Vector3(.7, .6, -.3).normalize();
  const rain = .42;
  const point = new THREE.Vector3(-6952.35, 3.1, -46124.5);
  for (const anchor of [point, new THREE.Vector3(6952, 82, -46124), new THREE.Vector3(-128/.066 + wind.x, -5, 128/.066 + wind.y)]) {
    for (const dx of [-.1,0,.1,128]) {
      const origin = anchor.clone().addScalar(dx);
      writeCloudLight(light, noise, origin, wind, sun, 0, rain);
      const offset = light.wildsCloudOffset.value, ray = light.wildsCloudRay.value;
      const localY = 4 - origin.y, height = 11 - rain * 3 + 14 * .41 - 4;
      for (const [ground, originAxis, drift, slope, direction, a, b] of [
        [anchor.x + 5, origin.x, wind.x, ray.x, sun.x, offset.x, offset.z],
        [anchor.z - 2, origin.z, wind.y, ray.y, sun.z, offset.y, offset.w]
      ] as const) {
        const q = (ground - drift + height * direction / sun.y) * .066;
        const p = (ground - originAxis + (ray.z - localY) * slope) * .066;
        const repeats = (difference: number) => Math.abs(difference - 128 * Math.round(difference / 128)) < 1e-9;
        assert.ok(repeats(p + a - q));
        assert.ok(repeats(p * 2.19 + b - (q * 2.19 + (direction === sun.x ? 9 : 4))));
      }
    }
  }
  noise.dispose();
});

test("night and horizon fade out direct sun, and an old sky cannot clear another sky's light", () => {
  const renderer = {} as THREE.WebGLRenderer;
  const light = cloudLightFor(renderer), other = cloudLightFor({} as THREE.WebGLRenderer);
  const noise = createWildsCloudNoise(), restored = createWildsCloudNoise();
  const origin = new THREE.Vector3(), wind = new THREE.Vector2(), sun = new THREE.Vector3(0,1,0);
  writeCloudLight(light, noise, origin, wind, sun, 0, 0);
  const cutoff = light.wildsCloudCutoff.value, height = light.wildsCloudRay.value.z;
  assert.ok(light.wildsCloudRay.value.w > 0 && light.wildsCloudRay.value.w < 1);
  assert.equal(other.wildsCloudNoise.value, null);
  writeCloudLight(light, restored, origin, wind, sun, 1, 1);
  assert.equal(light.wildsCloudRay.value.w, 0);
  assert.equal(light.wildsCloudRay.value.z, height - 3);
  assert.ok(light.wildsCloudCutoff.value < cutoff);
  writeCloudLight(light, restored, origin, wind, sun.set(1,0,0), 0, 0);
  assert.equal(light.wildsCloudRay.value.w, 0);
  assert.ok(light.wildsCloudRay.value.toArray().every(Number.isFinite));
  writeCloudLight(light, restored, origin, wind, sun.set(0,1,0), 0, 0);
  clearCloudLight(light, noise);
  assert.equal(cloudLightFor(renderer).wildsCloudNoise.value, restored);
  clearCloudLight(light, restored);
  assert.equal(light.wildsCloudNoise.value, null);
  assert.equal(light.wildsCloudRay.value.w, 0);
  noise.dispose();
  restored.dispose();
});

test("distant clouds, nearby banks and sun receivers agree through rain, movement, immersion and remounts", async () => {
  const { mountFrameComponent } = await import("./support/frame-component-harness");
  const { CLOUD_FRAGMENT, CLOUD_VERTEX, DISTANT_CLOUDS } = await import("../src/features/play/wilds-cloud-bank");
  const { projectWildsConstellationStars, projectWildsStarField } = await import("../src/features/play/wilds-celestial-model");
  const gl = {} as THREE.WebGLRenderer;
  const light = cloudLightFor(gl);
  const weather = { windX: .34, windZ: -.02, precipitation: .7 };
  const sky = mountFrameComponent("src/features/play/WildsCelestialSky.tsx", ["WildsCelestialSky"], {
    useThree: (select: (state: { gl: THREE.WebGLRenderer }) => unknown) => select({gl}),
    CLOUD_FRAGMENT, CLOUD_VERTEX, DISTANT_CLOUDS, cloudLightFor, writeCloudLight, clearCloudLight, createWildsCloudNoise,
    projectWildsConstellationStars, projectWildsStarField,
    geometryFor: () => new THREE.BufferGeometry(), starGeometryFor: () => new THREE.BufferGeometry(), softenStars: () => {},
    wildsFieldForScene: () => ({ weather }), foliageWindForScene: () => null
  }, ["SKY_VERTEX_SHADER", "SKY_FRAGMENT_SHADER"]);
  const submerged = { current: false };
  const player = { x: 5830, z: -34212 };
  const node = sky.render({
    expression: { sky: { zenith: "#abcdef", horizon: "#99aaff" }, night: { amount: 0 }, dayProgress: .5, dayPhase: "midday" },
    qualityProfile: { tier: "high", reducedMotion: false }, player, floorY: 38.88, submerged,
    celestialKey: { direction: new THREE.Vector3(0,1,0), glow: new THREE.Color() }
  });
  const group = node.props.ref.current = new THREE.Group();
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(4.2, 3.7, 6.6);
  function bind(index: number) {
    const props = node.props.children[index].props.children[1].props;
    // Fiber retains separate uniform wrappers while sharing vector and texture values.
    const uniforms = Object.fromEntries(Object.entries(props.uniforms as Record<string, THREE.IUniform>)
      .map(([key, uniform]) => [key, { ...uniform }]));
    props.ref.current = { uniforms };
    return { code: props.fragmentShader as string, uniforms };
  }
  const dome = bind(0), bank = bind(1);
  const noise = bank.uniforms.uNoise!.value as THREE.DataTexture;
  let disposed = 0;
  noise.addEventListener("dispose", () => { ++disposed; });
  sky.flushEffects();
  const frame = () => sky.frame({ camera, scene: {} });
  try {
    assert.ok(dome.code.includes(DISTANT_CLOUDS));
    assert.ok(bank.code.includes(CLOUD_FRAGMENT));
    assert.equal(dome.uniforms.uNoise!.value, noise);
    assert.equal(dome.uniforms.uWind!.value, bank.uniforms.uWind!.value);
    assert.equal(dome.uniforms.uOrigin!.value, bank.uniforms.uOrigin!.value);
    for (const rain of [1, .3, 0]) {
      weather.precipitation = rain;
      player.x += .5;
      frame();
      assert.equal(dome.uniforms.uRain!.value, rain);
      assert.equal(bank.uniforms.uRain!.value, rain);
      assert.equal(light.wildsCloudNoise.value, noise);
      assert.equal(light.wildsCloudRay.value.z, 11 - rain * 3 + 14 * .41 - 38.88);
      assert.equal(bank.uniforms.uOrigin!.value.x, player.x);
      assert.ok(group.position.equals(camera.position));
    }
    assert.ok(dome.uniforms.uWind!.value.x > 0);
    submerged.current = true;
    frame();
    assert.equal(group.visible, false);
    assert.equal(light.wildsCloudNoise.value, null);
    assert.equal(disposed, 0);
    submerged.current = false;
    frame();
    assert.equal(group.visible, true);
    assert.equal(light.wildsCloudNoise.value, noise);
  } finally { sky.unmount(); }
  assert.equal(disposed, 1);
  assert.equal(light.wildsCloudNoise.value, null);
});

test("ground return crosses the shore continuously and respects precipitation and night", () => {
  const sample = (y: number, wet=0, snow=false, night=0) => writeGroundBounce(new THREE.Color(), y, wet, snow, night);
  assert.ok(sample(-1).b > sample(-1).r);
  assert.ok(sample(3,1).g < sample(3).g);
  assert.ok(sample(18,1,true).b > sample(18).b);
  assert.deepEqual(sample(18,1,true,1).getHex(),sample(-1,0,false,1).getHex());
  for(let y=-1; y<22; y+=.01) {
    const delta = sample(y).sub(sample(y-.01)).toArray();
    assert.ok(delta.every(v=>Math.abs(v)<.005));
  }
});

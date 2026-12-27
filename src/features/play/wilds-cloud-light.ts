import * as THREE from "three";
import type { KaiWorldExpression } from "./kai-moment-expression";

// Approximate diffuse ground return in linear light using the existing
// hemisphere. Elevation is relative to the local waterline, not world zero.
const shallows = new THREE.Color("#71989a");
const sand = new THREE.Color("#b19a77");
const meadow = new THREE.Color("#8d8c67");
const granite = new THREE.Color("#86878b");
const snowLight = new THREE.Color("#c1d2db");
const nightGround = new THREE.Color("#344956");

export function writeGroundBounce(out: THREE.Color, elevation: number, precipitation: number, snow: boolean, night: number) {
  const wet = THREE.MathUtils.clamp(precipitation, 0, 1);
  const land = THREE.MathUtils.smoothstep(elevation, -.25, .65);
  out.copy(shallows).lerp(sand, land)
    .lerp(meadow, THREE.MathUtils.smoothstep(elevation, .55, 2.15))
    .lerp(granite, THREE.MathUtils.smoothstep(elevation, 7, 20));
  if (snow) out.lerp(snowLight, .64 * wet * land);
  else out.multiplyScalar(1 - .21 * wet * land);
  return out.lerp(nightGround, night);
}

// At full extinction the terrain, water and sky should meet in the same
// air. Scatter more of the daylight horizon into the chapter's local tint.
export function wildsSkyMist(chapter: string, expression: KaiWorldExpression, darkness: number) {
  const night = expression.night.amount;
  const horizon = new THREE.Color(expression.sky.horizon);
  return new THREE.Color(chapter)
    .lerp(horizon, .24 + night * .7)
    .lerp(new THREE.Color(expression.accent), expression.atmosphericInfluence)
    .lerp(horizon, .68 * (1 - night))
    .multiplyScalar((1 - night * .48) * (1 - darkness * .38))
    .getStyle();
}

// Each WebGL world owns its uniforms. The sky remains the sole owner of
// the noise texture, including disposal and re-upload on context restore.
function createLight() {
  return {
    wildsCloudNoise: { value: null as THREE.DataTexture | null },
    wildsCloudOffset: { value: new THREE.Vector4() },
    wildsCloudRay: { value: new THREE.Vector4() },
    wildsCloudCutoff: { value: 0 }
  };
}
const lights = new WeakMap<THREE.WebGLRenderer, ReturnType<typeof createLight>>();

export function cloudLightFor(renderer: THREE.WebGLRenderer) {
  let light = lights.get(renderer);
  if (!light) lights.set(renderer, light = createLight());
  return light;
}

export function clearCloudLight(light: ReturnType<typeof createLight>, noise: THREE.DataTexture) {
  if (light.wildsCloudNoise.value !== noise) return;
  light.wildsCloudRay.value.w = 0;
  light.wildsCloudNoise.value = null;
}

export function writeCloudLight(light: ReturnType<typeof createLight>, noise: THREE.DataTexture,
  origin: THREE.Vector3, wind: THREE.Vector2, sun: THREE.Vector3, night: number, rain: number) {
  // Project to h=.41 in the same two low frequency layers as cloud().
  // Reduce each phase separately in double precision before the GPU adds
  // local positions. Reducing the first layer before scaling would cause a
  // jump in the second at every repeat of the 128-cell noise texture.
  const x = (origin.x - wind.x) * .066, z = (origin.z - wind.y) * .066;
  light.wildsCloudNoise.value = noise;
  light.wildsCloudOffset.value.set(x % 128, z % 128, (x * 2.19 + 9) % 128, (z * 2.19 + 4) % 128);
  const slope = 1 / Math.max(.18, sun.y);
  const strength = .64 * (1 - night) * THREE.MathUtils.smoothstep(sun.y, .08, .36);
  light.wildsCloudRay.value.set(sun.x * slope, sun.z * slope, 11 - 3 * rain + 14 * .41 - origin.y, strength);
  // The two omitted high-frequency weights total .20 with mean .5.
  light.wildsCloudCutoff.value = .46 - .095 * rain - .10;
}

// The bank's noise pairs adjacent vertical slices in RG. Sample only the
// broad lobes at vertices. Interpolation gives a soft penumbra even on the
// smaller instanced leaves and costs no per-pixel texture lookup.
const sample = `
  varying float vWildsSun;
  uniform sampler2D wildsCloudNoise;
  uniform vec4 wildsCloudOffset, wildsCloudRay;
  uniform float wildsCloudCutoff;
  float wildsCloudLayer(vec2 p, float h) {
    vec3 f = fract(vec3(p,h));
    f = f*f*(3. - 2.*f);
    vec2 uv = floor(p) + floor(h)*vec2(37.,17.) + f.xy;
    vec2 pair = texture2D(wildsCloudNoise,(uv+.5)/128.).rg;
    return mix(pair.r,pair.g,f.z);
  }
  float wildsSunlight(vec3 point) {
    float height = wildsCloudRay.z - point.y;
    if (height <= -5. || wildsCloudRay.w <= 0.) return 1.;
    vec2 p = (point.xz + max(height,0.) * wildsCloudRay.xy) * .066;
    float mass = .54 * wildsCloudLayer(p + wildsCloudOffset.xy, .41 * 1.65)
      + .26 * wildsCloudLayer(p * 2.19 + wildsCloudOffset.zw, .41 * 1.65 * 2.19 + 1.);
    float cover = smoothstep(-.04,.17,mass - wildsCloudCutoff);
    return 1. - wildsCloudRay.w * cover * smoothstep(-5.,4.,height);
  }
`;

// Three places the shadow-casting sun first. Leave the sky, fill, lamps
// and emissive surfaces alone. Keep Three's own PCF shadow term intact.
const direct = THREE.ShaderChunk.lights_fragment_begin.replace(
  'getDirectionalLightInfo( directionalLight, directLight );',
  `getDirectionalLightInfo( directionalLight, directLight );
   #if UNROLLED_LOOP_INDEX == 0
     directLight.color *= vWildsSun;
   #endif`);

export function receiveCloudLight(shader: Parameters<THREE.Material["onBeforeCompile"]>[0], renderer: THREE.WebGLRenderer) {
  if (!shader.fragmentShader?.includes("#include <lights_fragment_begin>")) return;
  Object.assign(shader.uniforms, cloudLightFor(renderer));
  // Project the final, camera-relative point once. Three's separate shadow
  // chunk would repeat the instance transform and miss the bend added by
  // the foliage program. Keep its actual project chunk for batching and skin.
  shader.vertexShader = sample + shader.vertexShader
    .replace("#include <project_vertex>", THREE.ShaderChunk.project_vertex)
    .replace("mvPosition = modelViewMatrix * mvPosition;", `
      vec4 worldPosition = modelMatrix * mvPosition;
      mvPosition = viewMatrix * worldPosition;
    `)
    .replace("#include <worldpos_vertex>", "vWildsSun = wildsSunlight(worldPosition.xyz);");
  shader.fragmentShader = "varying float vWildsSun;\n" + shader.fragmentShader.replace("#include <lights_fragment_begin>", direct);
}

export function cloudLitGround(compile: THREE.Material["onBeforeCompile"]): THREE.Material["onBeforeCompile"] {
  return (shader, renderer) => {
    compile(shader, renderer);
    receiveCloudLight(shader, renderer);
  };
}

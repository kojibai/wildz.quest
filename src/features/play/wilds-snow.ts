import * as THREE from "three";
import type { WildsKaiWeatherSample } from "./wilds-kai-wind";

// The sky accents and the weather share one air column. In freezing air
// keep the accent sprites out even between individual snow showers.
export function showAmbientMotes(weather?:WildsKaiWeatherSample) {
  return !!weather && !weather.snow && weather.temperature>=.3 && weather.precipitation<.22;
}

export function stormStrength(weather?: WildsKaiWeatherSample) {
  return weather?.storm ? THREE.MathUtils.smoothstep(weather.precipitation, .55, 1)
    * THREE.MathUtils.smoothstep(weather.windSpeed, 2.5, 5) : 0;
}

// A single camera-facing batch for drifting motes and falling ice. Fold the
// crystal into one 60° sector. Subpixel branches fade to a soft point.
export const driftVertex = /* glsl */ `
uniform vec3 air;
uniform float snowfall;
uniform float rainfall;
uniform float seconds;
uniform float squall;
varying vec2 local;
varying float variant;
varying float fade;
void main() {
  vec3 p = instanceMatrix[3].xyz;
  float radius = instanceMatrix[0].x;
  float seed = p.z + p.y * 3.5;
  variant = fract(seed * 17.13);
  float wave = sin(seed + air.z * (.7 + .03 * seed));
  p.xz += air.xy * (1.0 + .46 * wave);
  p.y += .15 * (wave - sin(seed));
  float angle = 0.;
  fade = 1.;
  if (snowfall > 0.) {
    float phase = fract(p.y * .245 - seconds * (.085 + .087 * variant));
    p.y = phase * 5.6 - .65;
    fade = smoothstep(0., .14, phase) * (1. - smoothstep(.86, 1., phase));
    p.xz += vec2(sin(seed + seconds * .83), cos(seed * 2. + seconds * .61)) * .32;
    p.xz += air.xy * (1. - phase * 2.) * (1.2 + 3. * squall);
    angle = seed + seconds * (variant - .5) * 1.7;
    radius *= 1.48;
  } else if (rainfall > 0.) {
    float phase = fract(p.y * .245 - seconds * (1.1 + .46 * variant));
    p.y = phase * 5.6 - .65;
    fade = smoothstep(0., .12, phase) * (1. - smoothstep(.88, 1., phase));
    // Project the wind into the camera plane to slant the drops.
    angle = dot(vec3(air.x,0.,air.y),vec3(viewMatrix[0].x,viewMatrix[1].x,viewMatrix[2].x)) * (.55 + .45 * squall);
    p.xz += air.xy * (1. - phase * 2.) * squall;
  }
  vec4 view = modelViewMatrix * vec4(p, 1.);
  fade *= smoothstep(.38, 1.1, -view.z);
  vec2 offset = position.xy;
  if (snowfall > 0.) offset.y *= .78 + .22 * sin(seed + seconds * 1.6);
  if (rainfall > 0.) offset *= vec2(.22, 2.5 + variant);
  view.xy += mat2(cos(angle), sin(angle), -sin(angle), cos(angle)) * offset * radius;
  gl_Position = projectionMatrix * view;
  local = position.xy;
}
`;

export const driftFragment = /* glsl */ `
uniform vec3 tint;
uniform float opacity;
uniform float snowfall;
uniform float rainfall;
varying vec2 local;
varying float variant;
varying float fade;
void main() {
  float r = length(local);
  float alpha = 1. - smoothstep(.18, .98, r);
  vec3 color = tint;
  if (snowfall > 0.) {
    float pixel = max(fwidth(local.x), fwidth(local.y));
    vec2 p = abs(local);
    if (p.y > p.x * .57735027) p = abs(vec2(.5*p.x+.8660254*p.y, .8660254*p.x-.5*p.y));
    float branch = .36 + .13 * variant;
    float stem = max(p.y - .047, p.x - .93);
    float inner = max(abs(p.x - p.y * .83 - branch) * .77 - .034, p.y - .22);
    float outer = max(abs(p.x - p.y - .67) * .707 - .035, p.y - .13);
    float d = min(min(stem,inner), min(outer, abs(p.x - .21) - .029));
    float ice = 1. - smoothstep(-.52*pixel,.52*pixel,d);
    alpha = mix(ice,alpha,smoothstep(.12,.43,pixel));
    color = mix(vec3(.67,.87,1.),vec3(1.),.54+.46*variant);
  }
  if (rainfall > 0.) color = vec3(.55,.78,.96);
  // Never expose the corners of the billboard, even on subpixel ice.
  alpha *= 1. - smoothstep(.92, 1., r);
  gl_FragColor = vec4(color, alpha * opacity * fade);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createDriftUniforms(tint: string) {
  return { air: {value:new THREE.Vector3()}, tint:{value:new THREE.Color(tint)},
    rainfall:{value:0}, snowfall:{value:0}, squall:{value:0}, opacity:{value:.72}, seconds:{value:0} };
}

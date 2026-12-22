import { KAI_N_DAY_MICRO } from "./kai-klok-moment";
import * as THREE from "three";
import type { WildsKaiWeatherSample } from "./wilds-kai-wind";
import { GOLDEN_ANGLE } from "./wilds-natural-form";
import { WORLD_CELL } from "./wilds-world-address";
import type { WorldPoint } from "./wilds-world-frame";

// Fixed-point turns keep the field aligned across chart shifts, even for
// addresses beyond Number precision. Only the origin changes need BigInt.
const turns=2**32;
const stride=Math.round(turns*GOLDEN_ANGLE/(2*Math.PI))|1;
export function pollenOrigin(region="0"){
  return Number(BigInt.asUintN(32,BigInt(region)*BigInt(WORLD_CELL/12)*BigInt(stride)));
}
export function placePollen(offset:THREE.Vector2,phase:THREE.Vector2,player:WorldPoint,x0:number,z0:number){
  const x=Math.floor(player.x/12),z=Math.floor(player.z/12);
  offset.set(player.x-12*x,player.z-12*z);
  phase.set(((x0+Math.imul(x,stride))>>>0)/turns,((z0+Math.imul(z,stride))>>>0)/turns);
}

// The sky accents and the weather share one air column. In freezing air
// keep the accent sprites out even between individual snow showers.
export function showAmbientMotes(weather?:WildsKaiWeatherSample) {
  return !!weather && !weather.snow && weather.temperature>=.3 && weather.precipitation<.22;
}

const dayLength = Number(KAI_N_DAY_MICRO);

// A warm, still dusk briefly turns some pollen into low lights. This uses
// the same Kai air sample and existing particle budget as the rest of the sky.
export function twilightLights(pulse: number, weather: WildsKaiWeatherSample, pollination: number) {
  if (pollination < 1 || !showAmbientMotes(weather) || weather.storm) return 0;
  const day = ((pulse % dayLength) + dayLength) % dayLength / dayLength;
  const smooth = THREE.MathUtils.smoothstep;
  return smooth(day,.73,.81) * (1-smooth(day,.88,.96)) *
    smooth(weather.temperature,.42,.58) * (1-smooth(weather.windSpeed,1,3)) *
    (1-smooth(weather.precipitation,.04,.21));
}

export function stormStrength(weather?: WildsKaiWeatherSample) {
  return weather?.storm ? THREE.MathUtils.smoothstep(weather.precipitation, .55, 1)
    * THREE.MathUtils.smoothstep(weather.windSpeed, 2.5, 5) : 0;
}

// A single camera-facing batch for drifting motes and falling ice. Fold the
// crystal into one 60° sector. Subpixel branches fade to a soft point.
export const driftVertex = /* glsl */ `
uniform vec3 air;
uniform vec2 trailOffset;
uniform vec2 meadowPhase;
uniform float twilight;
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
  } else {
    // Anchor pollen and twilight lights to the same patch. The local
    // cell shift cancels the player's at a boundary. Only recycle a
    // particle after it has faded beyond the visible radius.
    vec2 relative = instanceMatrix[3].xz - trailOffset;
    vec2 shift = floor((relative+6.)/12.);
    vec2 patchPoint = relative - 12.*shift;
    vec2 turn = 6.2831853 * fract(meadowPhase - shift * .381966);
    float bend = sin(turn.x+seed);
    vec2 curl = vec2(bend,cos(turn.y+seed+bend));
    p.xz += patchPoint - instanceMatrix[3].xz + curl*.82;
    p.y += .26 * curl.y;
    fade *= 1.-smoothstep(4.3,5.95,length(patchPoint));
  }
  if (twilight > 0. && variant < .48) {
    // Fade the drifting mote out before switching to an anchored light.
    if (twilight < .15) {
      fade *= 1. - smoothstep(0.,.15,twilight);
    } else {
      vec2 flutter = vec2(sin(seed + seconds*.71),cos(seed*2. + seconds*.47))*.33;
      float light = smoothstep(.22,.92,sin(seed*7. + seconds*(1.1+variant)));
      p.xz += flutter;
      p.y = .48 + variant*2. + .19*sin(seconds*.82 + seed);
      fade *= smoothstep(.15,.92,twilight) * (.18 + .82*light);
      radius *= 1.6 + light;
    }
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
uniform float twilight;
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
  if (twilight >= .15 && variant < .48) {
    float core = 1.-smoothstep(.05,.33,r);
    alpha = core + .28*alpha*(1.-core);
    color = mix(vec3(.62,.94,.17),vec3(1.,1.,.64),core);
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
  return { trailOffset: {value:new THREE.Vector2()}, meadowPhase:{value:new THREE.Vector2()}, twilight:{value:0}, air: {value:new THREE.Vector3()}, tint:{value:new THREE.Color(tint)},
    rainfall:{value:0}, snowfall:{value:0}, squall:{value:0}, opacity:{value:.72}, seconds:{value:0} };
}

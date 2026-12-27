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
export function placePollen(offset:THREE.Vector2,phase:THREE.Vector2,player:WorldPoint,x0:number,z0:number,travelX=0,travelZ=0){
  const px=player.x-travelX,pz=player.z-travelZ;
  const x=Math.floor(px/12),z=Math.floor(pz/12);
  offset.set(px-12*x,pz-12*z);
  phase.set(((x0+Math.imul(x,stride))>>>0)/turns,((z0+Math.imul(z,stride))>>>0)/turns);
}

// The clock can warm or cool airborne material slightly. Even at a scarlet
// moment it still reflects daylight through a pale, translucent fibre.
const straw = new THREE.Color("#fff1cc");
export function seedLight(target: THREE.Color, accent: string) {
  return target.set(accent).lerp(straw, .94);
}

// Both systems wrap *before* gusts, outside their visible radius. Sharing
// the same chart phase keeps them in the landscape as the camera moves.
const driftPatch = /* glsl */ `
uniform vec2 trailOffset, meadowPhase;
uniform vec4 seedSun;
// The sky behind the seed shines through the fibres. Evaluate once per
// vertex so the same light reaches a seed and its finer suspended dust.
float throughLight(vec3 eyePoint) {
  vec3 toSun = mat3(viewMatrix) * seedSun.xyz;
  float alignment = dot(eyePoint,toSun) * inversesqrt(max(.001,dot(eyePoint,eyePoint)));
  return seedSun.w * smoothstep(-.25,.97,alignment);
}
vec2 airPatch(vec2 centre, float seed, out vec2 curl) {
  vec2 relative = centre - trailOffset;
  vec2 shift = floor((relative+6.)/12.);
  vec2 turn = 6.2831853 * fract(meadowPhase - shift * .381966);
  float bend = sin(turn.x+seed);
  curl = vec2(bend,cos(turn.y+seed+bend));
  return relative - 12.*shift;
}
`;

export function createSparkleUniforms(mode: "dust" | "clue" = "dust") {
  return { trailOffset: { value: new THREE.Vector2() }, meadowPhase: { value: new THREE.Vector2() },
    air: { value: new THREE.Vector3() }, seedSun: { value: new THREE.Vector4(0,0,0,0) },
    clue: { value: mode === "clue" }, signalTime: { value: 0 },
    visibility: { value: 0 }, pixelRatio: { value: 1 } };
}

// Small particles diffract into a soft streak in the sun. Keep their
// screen footprint bounded even if one passes directly beside the lens.
export const sparkleVertex = /* glsl */ `
${driftPatch}
uniform vec3 air;
uniform bool clue;
uniform float visibility, pixelRatio, signalTime;
attribute float size, speed, opacity;
attribute vec3 color, noise;
varying vec4 glint;
varying vec2 axis;
void main() {
  // Keep Drei's luminous signal and motion in the same program as the dust.
  // Walking into the first clue can then reuse the opening program.
  if (clue) {
    vec4 signal = modelMatrix * vec4(position,1.);
    vec3 angle = signalTime*speed + signal.x*noise.zxy*100.;
    signal.xyz += .2 * vec3(cos(angle.x),sin(angle.y),cos(angle.z));
    vec4 eye = viewMatrix * signal;
    gl_Position = projectionMatrix * eye;
    gl_PointSize = size*25.*pixelRatio / -eye.z;
    glint = vec4(color,opacity);
    axis = vec2(0.);
    return;
  }
  float seed = dot(position, vec3(3.7,9.3,1.6));
  vec2 curl;
  vec2 patchPoint = airPatch(position.xz,seed,curl);
  float phase = seed + air.z * (.56 + .14*curl.y);
  float sway = sin(phase);
  vec2 centre = patchPoint + curl*.48 + air.xy*(.8+.36*sway);
  float h = position.y+1.72+.18*sway+.14*curl.y;
  vec4 view = modelViewMatrix*vec4(centre.x,h,centre.y,1.);
  float depth = max(.01,-view.z);
  float fade = smoothstep(.74,1.85,depth) * (1.-smoothstep(3.7,5.9,length(patchPoint)));
  float light = throughLight(view.xyz);
  float gleam = .39+.44*abs(cos(phase+curl.x))+.27*light;
  glint = vec4(mix(color,vec3(1.),.56*light),visibility*opacity*fade*gleam);
  float tilt = seed + sway * speed;
  axis = vec2(cos(tilt),sin(tilt));
  gl_Position = projectionMatrix*view;
  // A subpixel core can fall entirely between samples on phone screens.
  // Keep its soft skirt in view, still fading before it reaches the camera.
  gl_PointSize = clamp(size*14.5*pixelRatio/depth,1.7,5.5*pixelRatio);
}
`;

export const sparkleFragment = /* glsl */ `
uniform bool clue;
varying vec4 glint;
varying vec2 axis;
void main() {
  vec2 p = gl_PointCoord*2.-1.;
  float along = dot(p,axis);
  float glow = max(0.,1.-dot(p,p)-.92*along*along);
  float strength = clue ? max(0.,.1/max(length(p),.001)-.1) : glow*(.45+.55*glow);
  gl_FragColor = vec4(glint.rgb, glint.a*strength);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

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
${driftPatch}
uniform vec3 air;
uniform float twilight;
uniform float snowfall;
uniform float rainfall;
uniform float seconds;
uniform float squall;
varying vec2 local;
varying float variant;
varying float fade, sail;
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
  sail = 0.;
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
    vec2 curl;
    vec2 patchPoint = airPatch(instanceMatrix[3].xz,seed,curl);
    p.xz += patchPoint - instanceMatrix[3].xz + curl*.82;
    p.y += .26 * curl.y;
    fade *= 1.-smoothstep(4.3,5.95,length(patchPoint));
    // A seed slowly settles while its down catches small rotating eddies.
    float life = fract(seed + seconds * (.047 + .038 * variant));
    p.y += .9*(.5-life);
    sail = .65*wave+.35*curl.y;
    angle = .64*curl.x + .45*wave + .37*sin(seconds*1.3 + seed);
    if (twilight < .15 || variant >= .48) {
      fade *= smoothstep(0.,.12,life) * (1.-smoothstep(.82,1.,life));
      radius *= 1.01 + .25*variant;
    }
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
  if (snowfall + rainfall == 0.) {
    fade *= smoothstep(.85,2.,-view.z);
    if (twilight < .15 || variant >= .48) fade *= 1. + .58*throughLight(view.xyz);
  }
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
varying float fade, sail;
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
  else if (rainfall > 0.) color = vec3(.55,.78,.96);
  else if (twilight >= .15 && variant < .48) {
    float core = 1.-smoothstep(.05,.33,r);
    alpha = core + .28*alpha*(1.-core);
    color = mix(vec3(.62,.94,.17),vec3(1.,1.,.64),core);
  } else {
    // The tuft opens into a curved crown. Radial spacing resolves into
    // separate fine fibres close by and a soft veil further from the lens.
    float pixel = max(.001, max(fwidth(local.x),fwidth(local.y)));
    vec2 p = local;
    float curl = variant-.5;
    p.x -= .28*curl*p.y*p.y;
    float root = p.y+.07;
    float grainY = (p.y+.53)*4.65;
    float seed = length(vec2(p.x*(10.5+2.7*grainY),grainY));
    float grain = 1.-smoothstep(.5,1.+pixel,seed);
    float stem = (1.-smoothstep(.008,.026+.53*pixel,abs(p.x))) *
      smoothstep(-.5,-.36,p.y)*(1.-smoothstep(-.08,.02,p.y));
    // The silk folds and bends in the same eddy. Leave the seed and
    // its stalk rigid, with the strongest deflection at the strand tips.
    p.x -= .17*sail*max(0.,root)*root;
    float width = .77+.14*variant+.099*sail;
    vec2 fan = vec2(p.x*width,root+.14*p.x*p.x);
    float span = length(fan);
    float silk = 0.;
    if (root > -.04 && span < .79 && pixel < .58) {
      float a = atan(fan.x,max(fan.y,.001));
      float spread = 1.29+.08*curl;
      float turn = a*(8.2+curl) + .45*sin(10.*a+variant*7.+span*4.+sail*.8) + .17*sin(23.*a+variant*4.);
      float distanceToHair = abs(fract(turn+.5)-.5) * span * .12;
      float tip = .6+.065*sin(a*19.+variant*8.)+.054*sin(a*29.+variant);
      float strand = 1.-smoothstep(.002,.009+.61*pixel,distanceToHair);
      float crown = smoothstep(-.04,.015,root)*(1.-smoothstep(spread-.22,spread+.07,abs(a)));
      float haze = .30 * (1.-smoothstep(.36,.76,span));
      silk = crown * (haze+.88*strand*(1.-smoothstep(tip-.17,tip+.05,span)));
    }
    float fleck = 1.-smoothstep(.03,.79,length(p*vec2(1.59,1.)));
    alpha = mix(max(grain,max(.81*stem,silk)),.86*fleck,smoothstep(.15,.58,pixel));
    color = mix(tint,vec3(.22,.105,.02),grain*.93);
  }
  // Never expose the corners of the billboard, even on subpixel ice.
  alpha *= 1. - smoothstep(.92, 1., r);
  gl_FragColor = vec4(color, min(1.,alpha * opacity * fade));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createDriftUniforms(tint: string) {
  return { trailOffset: {value:new THREE.Vector2()}, meadowPhase:{value:new THREE.Vector2()}, seedSun:{value:new THREE.Vector4(0,0,0,0)},
    twilight:{value:0}, air: {value:new THREE.Vector3()}, tint:{value:new THREE.Color(tint)},
    rainfall:{value:0}, snowfall:{value:0}, squall:{value:0}, opacity:{value:.72}, seconds:{value:0} };
}

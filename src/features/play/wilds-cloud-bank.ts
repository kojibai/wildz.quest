import * as THREE from "three";

// Adjacent slices share a shifted copy of the same lattice. One bilinear
// fetch plus a blend gives a continuous 3D field, including across tile edges.
export function createWildsCloudNoise() {
  const size = 128;
  const data = new Uint8Array(size * size * 2);
  let seed = 0x638ce57d;
  for (let i = 0; i < data.length; i += 2) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    data[i] = seed >>> 24;
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    data[(x + y * size) * 2 + 1] = data[((x + 37) % size + (y + 17) % size * size) * 2]!;
  }
  const noise = new THREE.DataTexture(data, size, size, THREE.RGFormat);
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
  noise.minFilter = noise.magFilter = THREE.LinearFilter;
  noise.needsUpdate = true;
  return noise;
}

export const CLOUD_VERTEX = `
varying vec3 vRay;
void main() {
  vRay = position;
  vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
  gl_Position = clip.xyww;
}`;

// Keep the distant deck, the local volume and the sun probe in the same
// world-space field. The RG texture contains adjacent altitude slices.
const CLOUD_FIELD = `
uniform sampler2D uNoise;
uniform vec3 uOrigin;
uniform float uRain;
uniform vec2 uWind;

float field(vec3 p) {
  vec3 cell = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  vec2 uv = cell.xz + cell.y * vec2(37., 17.) + f.xz;
  vec2 pair = texture2D(uNoise, (uv + .5) / 128.).rg;
  return mix(pair.x, pair.y, f.y);
}
// Broad humid regions set the footprint. Smaller rising lobes shear in
// the wind. Cool wet air lowers the bases and thickens the shaded core.
float cloud(vec3 p) {
  float h = (p.y - 11. + 3. * uRain) / 14.;
  float altitude = (h - .41) * 2.;
  float cutoff = .46 - uRain * .095 + .43 * altitude * altitude;
  // The four normalized noise weights sum to one. Neither the upper
  // clear air nor a light probe below the cloud base needs a texture read.
  if (h <= 0. || cutoff >= 1.) return 0.;
  vec3 q = vec3(p.x * .066, h * 1.65, p.z * .066);
  q.xz -= uWind * .066;
  float mass = field(q) * .54 + field(q * 2.19 + vec3(9., 1., 4.)) * .26;
  // Fine noise contributes at most .20. Skip both taps in clear air.
  if (mass + .20 <= cutoff) return 0.;
  q.xz -= uWind * .009;
  mass += field(q * 4.8) * .13 + field(q * 10.1) * .07;
  // Fade at the rain-dependent base instead of slicing the bank flat.
  return max(0., mass - cutoff) * smoothstep(0., .10, h);
}`;

// Above the peaks, a downward ray can reach the bank beyond the last
// march step. Only fill that gap in the sky, behind the actual landscape.
// Three heights along the ray retain parallax between the base and crown.
// A sun probe at the middle layer lights the crest without a second pass.
export const DISTANT_CLOUDS = `
${CLOUD_FIELD}
vec4 distantClouds(vec3 ray) {
  vec3 eye = uOrigin + cameraPosition;
  float height = 11. - 3.*uRain + 14.*.41;
  float above = smoothstep(height+1.,height+12.,eye.y);
  if (above <= 0. || ray.y >= -.025) return vec4(0.);
  float t = (eye.y-height)/-ray.y;
  float fade = smoothstep(34.,51.,t)*(1.-smoothstep(81.,192.,t));
  if (fade <= 0.) return vec4(0.);
  vec3 base = eye + t*ray;
  vec3 rise = ray / ray.y;
  vec3 d = vec3(cloud(base-2.05*rise),cloud(base+.45*rise),cloud(base+2.95*rise));
  float clarity = above*smoothstep(.025,.18,-ray.y)*fade;
  vec3 haze = mix(uMist,uZenith,.67) * (.64 - .17*uRain);
  float mass = dot(d,vec3(.66,1.,.94));
  if (mass <= .001) return vec4(haze,.19*clarity);
  float shade = cloud(base + .45*rise + uLight*2.2);
  float rim = smoothstep(-.11,.29,d.y - shade + .57*d.z - .22*d.x);
  float plume = smoothstep(.02,.27,d.z);
  vec3 lit = mix(uMist,vec3(1.),.74*(1.-uNight)) + .72*uGlow;
  vec3 dark = mix(uZenith,uMist,.54) * vec3(.32,.38,.58)*(1.-.31*uRain);
  vec3 cumulus = mix(dark,lit,rim) + uGlow * (.3*plume);
  float veil = 1.-exp(-8.4*mass);
  return vec4(mix(haze,cumulus,veil),clarity*(.19+.80*veil));
}`;

export const CLOUD_FRAGMENT = `
varying vec3 vRay;
uniform mat4 projectionMatrix;
uniform vec3 uLight, uGlow, uMist, uZenith;
uniform float uNight, uClearance;
${CLOUD_FIELD}
void main() {
  vec3 ray = normalize(vRay);
  vec3 eye = uOrigin + cameraPosition;
  float slope = ray.y < 0. ? min(ray.y, -.0001) : max(ray.y, .0001);
  vec2 limits = (vec2(11. - 3. * uRain, 26.) - eye.y) / slope;
  float start = max(uClearance, min(limits.x, limits.y));
  float end = min(51., max(limits.x, limits.y));
  if (end <= start) discard;
  float stepSize = (end - start) / float(CLOUD_STEPS);
  float towardSun = pow(max(0., dot(ray, uLight)), 6.);
  vec3 shade = mix(uZenith, uMist, .52) * (.67 - .24 * uRain);
  vec3 lit = mix(uMist, vec3(1.), .5 * (1. - uNight)) + uGlow * (.64 + towardSun * .68);
  // Diffuse skylight lifts the shaded core in fair weather. Heavy
  // banks retain a cooler base. Calculate once per ray.
  vec3 skylight = uZenith * (.13 * (1. - uRain) * (1. - uNight));
  // A warm, narrow forward lobe sits inside the broad silver lining.
  // The diffuse underside remains cool away from the sun.
  float aureole = towardSun*towardSun;
  vec3 fringe = uGlow * (1. + .74*aureole*aureole);
  vec3 sunlitTip = fringe * (.12 + .34*aureole) * (1. - uRain);
  // The same sky lights the underside of the bank indirectly. A wet
  // overcast absorbs more of the ground bounce than a fair-weather cloud.
  vec3 bounce = uMist * vec3(.073,.068,.054) * (1.-uNight) * (1.-uRain);
  vec4 sum = vec4(0.);
  float depthMoment = 0.;
  for (int i=0; i<CLOUD_STEPS; ++i) {
    float t = start + (float(i) + .5) * stepSize;
    vec3 p = eye + t * ray;
    float density = cloud(p);
    if (density <= .0) continue;
    float extinction = density * smoothstep(uClearance, uClearance + 7., t) * (1. - smoothstep(34., 51., t));
    float a = (1. - exp(-extinction * stepSize * 1.34)) * (1. - sum.a);
    depthMoment += t * a;
    if (a <= .0) continue;
    float rim = clamp(.46 + 2.7 * (density - cloud(p + uLight * 2.3)) + (p.y - 17.) * .046, 0., 1.);
    // Dense cores cool in self-shadow. On the sun-facing edge a thin
    // illuminated layer scatters through the bank. Reuse the same ray taps.
    float wisp = 1. - smoothstep(.0,.12,density);
    vec3 interior = (shade + skylight * (1.-wisp)) * mix(vec3(.79,.86,.98),vec3(1.),rim);
    float silver = towardSun * wisp * (.46 + rim * .42);
    float base = (1. - rim) * (1. - wisp);
    vec3 color = mix(interior, lit, rim) + fringe * silver;
    // Sunlight follows the thin tops of the same illuminated lobes.
    // A rain-heavy bank scatters less warm light into the shaded side.
    color += sunlitTip * (rim*wisp) + bounce * base;
    color *= 1. - vec3(.14,.095,.035)*base;
    sum += vec4(mix(color, uMist, smoothstep(20., 55., t) * .63), 1.) * a;
    if (sum.a > .975) break;
  }
  if (sum.a < .004) discard;
  // Place the blended bank at its opacity-weighted depth. A single
  // wisp in front of a tree must not paint the entire bank over it.
  // When surrounded by cloud, the distance fog covers the near part.
  // Put the opaque core behind the misted ridgeline to avoid a hard cut.
  float immersed = smoothstep(10. - 3. * uRain, 15., eye.y) * (1. - smoothstep(19., 26., eye.y));
  float bankDepth = mix(depthMoment / sum.a, end, immersed * smoothstep(.20, .92, sum.a));
  vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * (ray * bankDepth), 1.);
  gl_FragDepth = .5 * clip.z / clip.w + .5;
  // Diffuse sky fill through the thinner sides of a bank. Keep
  // storm cores dense and the warm solar rim independent of sky fill.
  float veil = 4. * sum.a * (1. - sum.a) * (1. - towardSun);
  vec3 bankLight = sum.rgb / sum.a + skylight * veil * vec3(.47,.68,.94);
  // Sunset light skims the far side of thin wisps while storm
  // clouds and the dense centre keep the colour of the sky.
  float lowSun = 1. - smoothstep(.04,.48,abs(uLight.y));
  bankLight += uGlow * (lowSun * veil * (.21+.36*aureole) * (1.-uRain));
  gl_FragColor = vec4(bankLight, sum.a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

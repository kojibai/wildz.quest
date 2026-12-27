import { receiveCloudLight } from "./wilds-cloud-light";
import { primeWildsMesh } from "./wilds-prime-mesh";
import * as THREE from "three";
import { createLakeMirror } from "./wilds-lake-mirror";
import { INV_PHI, PHI, wildsSurfaceGLSL } from "./wilds-natural-form";
import type { WildsEnvironmentResponse } from "./wilds-environment-response";
import type { WildsTerrainWaterProjection } from "./wilds-terrain-rendering";
import { WILDS_TERRAIN_TILE_SIZE } from "./wilds-terrain-authority";

const shallows = new THREE.Color("#479a96");
const depths = new THREE.Color("#205569");

// compile() links the shader, but Metal can wait for the first indexed
// submission to build its pipeline. Include one wet layer in the opening
// world draw even when it is behind the camera. The GPU clips it normally.
// Both layers use the same vertex layout, material and blending state.
export function primeLakeSurface(shallow: THREE.Mesh, deep: THREE.Mesh, done: () => void) {
  const count = (mesh: THREE.Mesh) => mesh.visible ? mesh.geometry.index?.count ?? 0 : 0;
  const a = count(shallow), b = count(deep);
  if (!a && !b) return;
  const mesh = a && (!b || a <= b) ? shallow : deep;
  return primeWildsMesh(mesh, done);
}

/** No new terrain samples. Touching cells share a tint at the shoreline,
 * then interpolate toward the deep material across the next triangle. */
export function wildsDeepWaterColors(water: WildsTerrainWaterProjection) {
  const { shallow, deep } = water;
  const colors = new Float32Array(deep.positions.length);
  // All shipped grids (4, 6, 8, 32) divide 96. Patches span at most 9 tiles.
  const units = 96 / WILDS_TERRAIN_TILE_SIZE;
  const key = (p: readonly number[], i: number) => Math.round(p[i] * units) + Math.round(p[i + 2] * units) * 1024;
  const shore = new Set<number>();
  for (const index of shallow.indices) shore.add(key(shallow.positions, index * 3));
  for (let i = 0; i < colors.length; i += 3) {
    const tint = shore.size && shore.has(key(deep.positions, i)) ? shallows : depths;
    tint.toArray(colors, i);
  }
  return colors;
}

// One period spans sixteen tiles. Integer wave numbers keep both the surface
// and underside continuous when rebasing the patch, even far from spawn.
export function createWildsWaterSurface(river = false) {
  const mirror = createLakeMirror();
  const origin = { value: new THREE.Vector2() };
  const time = { value: 0 };
  const sky = { value: new THREE.Color("#80c7df") };
  const mist = { value: new THREE.Color("#b9e5ea") };
  const wind = { value: new THREE.Vector2() };
  const swimmer = { value: new THREE.Vector4() };
  const activity = { value: new THREE.Vector2() };
  const recent = { value: new THREE.Vector4(0,0,0,0) };
  const previous = { value: new THREE.Vector4(0,0,0,0) };
  const placeRing = (out: THREE.Vector4, ring: WildsEnvironmentResponse["newestRing"], now: number, x: number, z: number) => {
    const age = (now - ring.atMs) / 1050;
    if (!now || !ring.impulse || age < 0 || age >= 1) { out.w = 0; return; }
    out.set(ring.x - x + origin.value.x, ring.z - z + origin.value.y, age, ring.impulse);
  };
  const swell = { value: river ? .006 : .032 };
  const compile: THREE.Material["onBeforeCompile"] = (shader, renderer) => {
    receiveCloudLight(shader, renderer);
    Object.assign(shader.uniforms, mirror.uniforms, { wildsRiver: { value: river }, wildsShallows: { value: shallows }, wildsDepths: { value: depths }, wildsOrigin: origin, wildsWaveTime: time, wildsSky: sky, wildsMist: mist, wildsBreeze: wind, wildsSwell: swell, wildsSwimmer: swimmer, wildsActivity: activity, wildsRecent: recent, wildsPrevious: previous });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
        varying vec2 vWildsWater;
        varying vec3 vWildsBank;
        uniform bool wildsRiver;
        varying vec3 lakeClip;
        uniform mat4 lakeProjector;
        uniform vec2 wildsOrigin;
        uniform float wildsWaveTime, wildsSwell;`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vec4 projectedLake = lakeProjector * vec4(position,1.);
        lakeClip = projectedLake.xyw;
        vec2 waterXZ = position.xz + wildsOrigin;
        vWildsWater = waterXZ * (6.28318530718 / 192.0);
        float span = wildsRiver ? 1. : uv.y * smoothstep(0., .38, uv.x);
        float surge = (
          sin(dot(vWildsWater, vec2(14., 7.)) - 1.23 * wildsWaveTime) +
          .52 * sin(dot(vWildsWater, vec2(-8., 21.)) - 1.57 * wildsWaveTime));
        transformed.y += wildsSwell * span * surge;
        vWildsBank = vec3(uv, surge);`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec2 vWildsWater;
        varying vec3 vWildsBank;
        uniform bool wildsRiver;
        varying vec3 lakeClip;
        uniform sampler2D lakeMirror;
        uniform float lakeStrength;
        uniform float wildsWaveTime;
        uniform vec3 wildsSky, wildsMist;
        uniform vec2 wildsBreeze, wildsActivity;
        uniform vec4 wildsSwimmer, wildsRecent, wildsPrevious;
        uniform vec3 wildsShallows, wildsDepths;
        ${wildsSurfaceGLSL}
        float wildsFoam = 0.0;
        float wildsFacet = 0.;
        vec2 wildsContactRing(vec2 local, vec4 eventWave) {
          vec2 offset = local - eventWave.xy;
          float r2 = dot(offset, offset);
          if (r2 > 4.0) return vec2(0.);
          float r = sqrt(r2 + .0001);
          float age = eventWave.z;
          float wave = r - (.12 + age * (1.68 - age * .25));
          float strength = eventWave.w * (1. - age) * (1. - age);
          float ridge = 1. - smoothstep(.0, .14 + age * .08, abs(wave));
          float trough = 1. - smoothstep(.0, .17, abs(wave + .21));
          wildsFoam += strength * (.32 * ridge + .09 * trough);
          return strength * (.24 * ridge - .15 * trough) * offset / r;
        }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        // Both layers use the same material, bed and waterline. The cell
        // classification never switches opacity, tint or specular response.
        if (wildsRiver) {
          float bank = 2. * abs(vWildsBank.x - .5);
          float margin = .79 + .17 * wildsVariation(vWildsWater);
          float endFade = smoothstep(0., .015, min(vWildsBank.y, 1. - vWildsBank.y));
          diffuseColor.a *= endFade * (1. - smoothstep(margin * ${INV_PHI}, margin, bank));
        } else {
          float waterDepth = max(0., vWildsBank.x);
          float tide = waterDepth < 2.7 ? .18 * wildsVariation(vWildsWater) : 0.;
          float depthTint = smoothstep(.16, ${PHI * PHI} + tide, waterDepth);
          diffuseColor.rgb *= mix(wildsShallows, wildsDepths, depthTint);
          diffuseColor.a *= smoothstep(0., .24 + tide * .6, waterDepth)
            * mix(.72, 1., smoothstep(.1, 1.35, waterDepth));
        }
      `)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        if (gl_FrontFacing) {
          float t = wildsWaveTime;
          vec2 p = vWildsWater;
          float detail = 1.0 - smoothstep(6.0, 32.0, length(vViewPosition));
          // The wake is local to the swimmer. Only that circle needs
          // capillary detail beyond the normal optical fade.
          vec2 localWater = p * (192.0 / 6.28318530718);
          vec2 wakeOffset = localWater - wildsSwimmer.xy;
          float wakeRadius2 = dot(wakeOffset, wakeOffset);
          bool insideWake = wildsActivity.x > .001 && wakeRadius2 < 16.;
          float crest = cos(dot(p, vec2(14., 7.)) - 1.23 * t);
          float crossWave = cos(dot(p, vec2(-8., 21.)) - 1.57 * t);
          vec2 slope = vec2(.054, .027) * crest + vec2(-.019, .05) * crossWave;
          float chop = 0., ripple = 0., fleck = 0., capillary = 0.;
          // Outside the full optical fade these four terms contribute
          // exactly zero. Keep the long swells and reflections everywhere.
          if (detail > 0. || insideWake) {
            chop = sin(dot(p, vec2(43., 95.)) - 2.17 * t + crest * 2.7 + 3.4*crossWave);
            ripple = cos(dot(p, vec2(116., -203.)) + 2.81 * t + 1.6 * chop + 2.7 * crossWave);
            fleck = sin(dot(p, vec2(341., 201.)) - 3.61 * t + 1.6 * chop + .71 * ripple + 2.4 * crossWave);
            slope += detail * (vec2(.016, .029) * chop + vec2(.014,-.024) * ripple + vec2(.024, .014) * fleck + wildsBreeze * (chop + ripple));
            // Break the long parallel wavelets into capillary ripples. Phase
            // and time both close on the existing patch and clock periods.
            capillary = sin(dot(p,vec2(-357.,577.)) - 4.43*t + 1.4*fleck + 1.36*ripple + .87*crest);
            slope += vec2(-.012,.017) * capillary * detail;
          }
          float facets = detail * (.55*fleck - .28*ripple + .31*capillary);
          wildsFacet = facets;
          if (!wildsRiver) {
            // Optical path through the water column. Warm wavelengths
            // attenuate first. Leave the bed visible in the shallows.
            float depth = max(0., vWildsBank.x);
            float path = depth / max(.31, dot(normal,normalize(vViewPosition)));
            vec3 through = exp2(-vec3(1.95,.59,.38)*path);
            diffuseColor.rgb *= mix(vec3(.23,.64,.86),vec3(1.12,1.19,1.13),through);
            diffuseColor.a *= 1. - .29*through.g;
            // Light escapes through the sunlit face of a crest. Reuse the
            // optical depth and wave slopes, including the twilight tint.
            float backwash = smoothstep(.12,.86,facets-.37*crossWave);
            float turquoise = (through.b-through.r) * backwash;
            diffuseColor.rgb += turquoise * vec3(.018,.19,.138);
            // Focus light in narrow moving ribbons in clear shallows.
            // Use the crossing ripple slopes and the same optical path.
            float focus = 1. - smoothstep(.025,.25,abs(ripple + .54*chop + .29*fleck));
            float shallows = through.r * (1. - through.r) * detail;
            // Crossing crests gather light along one edge of a ribbon
            // and leave a faint trough beside it. No additional noise taps.
            float fold = smoothstep(.28,.91,capillary*.46 + fleck*.54 + .42*ripple);
            diffuseColor.rgb *= 1. - .46*shallows*(1.-focus);
            diffuseColor.rgb += vec3(.19,.41,.32) * focus * shallows * (1. + 2.6*fold);
            diffuseColor.rgb += vec3(.014,.085,.087) * turquoise * fold;
            if (depth < .48) {
              // A receding wash leaves a ragged second line over shallow sand.
              // A rising wave drives the lip into shallower water. The
              // trailing bubbles lag it along the slope of the same swell.
              float wash = depth - .12 + .041*vWildsBank.z - .021*crest - .035*chop - .023*facets;
              float bubbles = smoothstep(.18,.92,.54*capillary + .46*ripple + .32*fleck);
              float fringe = (1. - smoothstep(.008,.086,abs(wash+.064))) * bubbles;
              float lace = (1. - smoothstep(.006,.055,abs(wash))) * smoothstep(-.39,.57,facets+.21*chop);
              // Small isolated bubbles trail the crest on the receding side.
              float beads = smoothstep(.56, .93, bubbles + .23*facets)
                * (1. - smoothstep(.02,.105,abs(wash-.078)));
              // A thin sheet spreads between bubbles on the retreating
              // edge. Scatter more light at the lip than in its trough.
              float sheet = (1.-smoothstep(.0,.082,abs(wash-.032))) * (1.-bubbles);
              float foam = (.88*lace+.66*fringe+.44*beads+.27*sheet) * smoothstep(.0,.055,depth) * detail;
              diffuseColor.rgb *= 1. - .26*sheet*detail;
              slope += (.36 * foam) * vec2(fleck*.14, capillary*.11);
              diffuseColor.a = max(diffuseColor.a,foam*.84);
              wildsFoam += .83*foam;
            }
          }
          // Break up reflected highlights using the same local wave normals.
          // Converging waves carry a smoother band of reflected light
          // on one face, with a rougher broken reflection on the other.
          float compression = crest * crossWave;
          roughnessFactor = clamp(.113 + .047*facets + .044*wildsActivity.y
            - .031*compression*(.48+.52*detail),.064,.24);
          slope *= 1. + .19*compression;
          // Local phase lives in the same rebased coordinates as the swell.
          // The response only perturbs lighting. Never move the swim plane.
          if (insideWake) {
            vec2 local = wakeOffset;
            float r2 = wakeRadius2;
            vec2 forward = wildsSwimmer.zw;
            vec2 across = vec2(-forward.y, forward.x);
            float behind = -dot(local, forward);
            float side = dot(local, across);
            float radius = sqrt(r2 + .0001);
            float weight = wildsActivity.x * (1.0 - smoothstep(.35, 3.85, radius));
            float bow = cos(radius * 14.0 - 6.4 * t) * (1.0 - smoothstep(.25, 1.45, radius));
            float reach = abs(side) - .28 - max(0.0, behind) * .41;
            float track = smoothstep(-.32, .15, behind) * (1.0 - smoothstep(.0, .54, abs(reach)));
            float crestV = cos(reach * 12.0 - t * 3.4 + behind * 3.0);
            slope += weight * (.085 * bow * local / radius + .16 * track * crestV * (across * sign(side) + forward * .41));
            // Broken foam along the existing wake, using the wave detail already sampled.
            float spray = smoothstep(.0, .9, fleck * .5 + ripple * .5 + .35);
            wildsFoam += weight * (.31 * track * max(0., crestV) + .15 * max(0., bow)) * (.65 + spray);
          }
          if (wildsRecent.w + wildsPrevious.w > .0 && detail > .0) {
            vec2 local = localWater;
            if (wildsRecent.w > .0) slope += wildsContactRing(local, wildsRecent) * detail;
            if (wildsPrevious.w > .0) slope += wildsContactRing(local, wildsPrevious) * detail;
          }
          // A seeded drop expands and fades before its cell resets.
          if (wildsActivity.y > .03 && detail > .0) {
            vec2 grid = p * (288.0 / 6.28318530718);
            vec2 cell = mod(floor(grid), 288.0);
            float seed = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 4375.85453);
            vec2 drop = fract(grid) - .5 + .21 * (fract(vec2(13.0, 17.0) * seed) - .5);
            float age = fract(t * .88 + seed);
            float radius = length(drop);
            // Paired crest and trough of a droplet, with no extra wave sample.
            float deltaRing = radius - age * .33;
            float ring = (1.0 - smoothstep(.0, .059, abs(deltaRing))) * (1.0 - age)
              * clamp(deltaRing * 72., -1., 1.);
            slope += drop * ring * wildsActivity.y * detail * 1.45;
          }
          roughnessFactor = mix(roughnessFactor, .65, min(1., wildsFoam));
          normal = normalize(normal - mat3(viewMatrix) * vec3(slope.x, 0., slope.y));
          nonPerturbedNormal = normal;
        }`)
      .replace("#include <opaque_fragment>", `
        if (gl_FrontFacing) {
          vec3 eye = normalize(vViewPosition);
          vec3 reflected = reflect(-eye, normal);
          float elevation = clamp(dot(reflected, viewMatrix[1].xyz), 0., 1.);
          vec3 skyLight = mix(wildsMist, wildsSky*vec3(.62,.88,1.12), smoothstep(0., .58, elevation));
          if (lakeStrength > .001 && lakeClip.z > .01) {
            vec2 uvLake = .5 + .5 * lakeClip.xy / lakeClip.z
              + (normal.xy - viewMatrix[1].xy) * vec2(.16,.24);
            vec2 edge = min(uvLake,1.-uvLake);
            float mask = lakeStrength * smoothstep(0.,.055,min(edge.x,edge.y));
            vec4 bank = texture2D(lakeMirror,uvLake);
            skyLight = skyLight * (1. - mask * bank.a) + mask * bank.rgb * (.3 + wildsMist);
          }
          float grazing = 1.0 - clamp(dot(eye, normal), 0., 1.);
          // Facets reflect the sky more strongly on their leeward faces.
          // Schlick reflectance for air to water. Keep the bed clear
          // looking down and preserve the mirror at grazing angles.
          float g2 = grazing * grazing;
          float fresnel = .0204 + .9796 * g2 * g2 * grazing;
          // Keep the distant reflected bank intact. Surface foam scatters
          // the reflected image and broadens its specular response.
          fresnel *= 1. - .52 * min(1.,wildsFoam);
          // Small facets catch the bright sky between the larger reflected
          // waves. Use their existing normals, without a second mirror pass.
          float glancing = smoothstep(.51,.91,grazing);
          skyLight *= vec3(.81,.94,1.04) + .20 * glancing;
          // Bright water at a shallow viewing angle picks up the mist
          // colour. Break up the grazing highlight along the existing chop.
          float windSheen = glancing * glancing * (.5 + .5*wildsFacet) * (1. - min(1.,wildsFoam));
          skyLight += windSheen * wildsMist * vec3(.052,.089,.103);
          outgoingLight *= vec3(.51,.84,.98) + vec3(.12,.2,.16)*elevation;
          // A small amount of diffuse sky reaches the underside of the
          // steepest capillary crests. The bank image stays in the reflection.
          float crestLight = smoothstep(.36,.94,wildsFacet) * (1. - grazing);
          outgoingLight += wildsMist * vec3(.011,.073,.062) * crestLight;
          outgoingLight = mix(outgoingLight, skyLight, fresnel);
          // Foam scatters skylight even in the shadow of the reflected bank.
          // Foam crests are bright and aerated, with a cool translucent
          // skirt. Let the same ripples break up the wash and swim wake.
          float froth = smoothstep(.06,.54,wildsFoam + .18*wildsFacet);
          vec3 foamLight = mix(skyLight, wildsMist, .42);
          outgoingLight += wildsFoam * foamLight * mix(vec3(.62,.88,.94),vec3(1.26,1.24,1.16),froth);
          #if NUM_DIR_LIGHTS > 0
            float glint = max(0., dot(reflected, directionalLights[0].direction));
            // The narrow sun image and its halo share a lobe. Repeated
            // squaring gives the same exponent of 320 with one power call.
            float halo = pow(glint,40.);
            float spark = halo*halo;
            spark *= spark;
            spark *= spark;
            float matte = 1. - .67*min(1.,wildsFoam);
            // Subpixel facets broaden the glint instead of blinking
            // between white and dark edges as the camera orbits.
            float spread = smoothstep(.004,.055,fwidth(glint));
            outgoingLight += directionalLights[0].color * vWildsSun *
              ((.076 + .084*spread)*halo + .56*mix(spark,halo*halo,.32*spread)*matte);
            // Analytic optical depth through a low exponential mist layer.
            // Integrate along the view ray from water to eye, with extra
            // forward scattering when the sun is low over the lake.
            if (!wildsRiver) {
              float distanceToEye = length(vViewPosition);
              float column = max(.001, dot(vViewPosition,viewMatrix[1].xyz) * .64);
              float pathLength = distanceToEye * (1. - exp(-column)) / column;
              vec3 sun = directionalLights[0].direction;
              float dusk = 1. - smoothstep(.04,.52,abs(dot(sun,viewMatrix[1].xyz)));
              float veil = 1. - exp(-max(0.,pathLength-3.) * (.011 + .035*dusk + .024*wildsActivity.y));
              float forward = max(0.,dot(-eye,sun));
              // Let crossing crests break up the near edge of the mist.
              // The same solar lobe supplies a warm core and a cooler skirt.
              float lobe = forward*forward;
              lobe *= lobe;
              float rim = lobe * (1.-lobe);
              vec3 scatter = wildsMist + directionalLights[0].color * dusk *
                (.17*lobe*lobe + vec3(.071,.098,.115)*rim);
              veil *= 1. - .14*wildsFacet*(1.-veil);
              outgoingLight = mix(outgoingLight,scatter,veil);
            }
          #endif
        } else {
          vec2 p = vWildsWater;
          float swell = sin(dot(p,vec2(14.,7.))-1.23*wildsWaveTime);
          float bend = sin(dot(p,vec2(43.,95.))-1.17*wildsWaveTime + 1.6*swell);
          float ripple = sin(dot(p,vec2(116.,-203.))+1.81*wildsWaveTime+2.2*bend);
          float fine = sin(dot(p,vec2(286.,413.))-2.61*wildsWaveTime+2.8*ripple);
          float attenuation = 1. - smoothstep(2.,14.,length(vViewPosition));
          float facets = .44*bend + .36*ripple + .20*fine;
          // A diver sees sky through a window overhead. Outside the
          // critical angle the surface reflects the water below.
          float up = dot(normalize(vViewPosition), -viewMatrix[1].xyz);
          float windowLight = smoothstep(.62,.71,up + .16*facets);
          float glints = smoothstep(.56,.91,facets);
          outgoingLight = mix(vec3(.011,.082,.105),outgoingLight,.19)
            + attenuation * (vec3(.013,.064,.085)*(facets+.46 + glints)
            + windowLight * (wildsSky*.64 + vec3(.034,.15,.175)) * (1.+.37*facets));
        }
        #include <opaque_fragment>`);
  };
  return {
    compile, mirror,
    update(x: number, z: number, seconds: number, scene: THREE.Scene, breeze?: THREE.Vector2,
      field?: WildsEnvironmentResponse, player?: { x: number; z: number }) {
      origin.value.set(x % 192, z % 192);
      const wake = !river && player && field ? field.wake : 0;
      activity.value.set(wake, field?.rain ?? 0);
      if (!river && field && player && field.nowMs) {
        placeRing(recent.value, field.newestRing, field.nowMs, x, z);
        placeRing(previous.value, field.olderRing, field.nowMs, x, z);
      } else recent.value.w = previous.value.w = 0;
      if (wake && player && field) swimmer.value.set(player.x - x + origin.value.x, player.z - z + origin.value.y,
        field.directionX, field.directionZ);
      time.value = seconds % (200 * Math.PI);
      if (scene.background instanceof THREE.Color) sky.value.copy(scene.background);
      mist.value.copy(scene.fog?.color ?? sky.value);
      if (breeze) wind.value.copy(breeze); else wind.value.set(0, 0);
    }
  };
}

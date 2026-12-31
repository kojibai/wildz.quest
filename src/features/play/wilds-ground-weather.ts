import { WILDS_EXPLORER_BOOT_SOLE } from "./wilds-explorer-footing";
import type { WildsEnvironmentResponse } from "./wilds-environment-response";
import type * as THREE from "three";
import { GROUND_CLEARANCE, INV_PHI, wildsReliefGLSL, wildsSurfaceGLSL } from "./wilds-natural-form";
import { kaiAirTemperature, kaiTemperatureColumn, kaiPrecipitation } from "./wilds-kai-wind";
import { WILDS_TERRAIN_WATER_SURFACE_ELEVATION } from "./wilds-terrain-authority";

// Integrate the same travelling front as the falling snow. Age weighting
// makes old snowfall leave the window smoothly. No clock, save or tile log.
const interval = 8, samples = 48;
function accumulate(depth: number, heat: number, water: number, age: number) {
  const falling = heat < .3 && water > .1;
  const thaw = Math.min(1, Math.max(0, (heat - .26) * 6));
  const melt = thaw * (.035 + (falling ? 0 : water * .16));
  const deposit = falling ? water * Math.min(1, (.3 - heat) * 22) * (1 - age / samples) * .135 : 0;
  return Math.min(1, Math.max(0, depth * .975 + deposit - melt));
}

export function groundSnowAt(pulse: number, place: number, altitude: number) {
  let depth = 0;
  for (let i = samples - 1; i >= 0; --i) {
    const past = pulse - (i + .5) * interval;
    if (past < 0) continue;
    const heat = kaiAirTemperature(past * 1_000_000, altitude);
    const water = kaiPrecipitation(past, place, 0);
    depth = accumulate(depth, heat, water, i);
  }
  return depth;
}

type Route = { points: readonly { x: number; z: number }[] };

// A 9 x 4 strip covers even the widest streamed patch (108 m * .008).
// Samples snap to the weather field, never to the camera. Both axes
// interpolate in the existing terrain vertex pass, including patch seams.
export function createGroundWeather(routes: readonly Route[] = [], shade?: { map: THREE.DataTexture; transform: THREE.Vector2 },
  field?: WildsEnvironmentResponse) {
  // Match the displayed boot centre, not the collision point. All inputs
  // remain relative to the explorer, even on a distant terrain rebase.
  const feet = {value:new Float32Array(12)};
  const axes = {value:new Float32Array(6)};
  function boot(m: ArrayLike<number> | undefined, i: number) {
    const a = feet.value;
    if (!m) { a[i+3] = 0; return; }
    // Transform the actual sole centre and its heel-to-ball half axis
    // through the same yaw, bank, pitch and scale as the displayed boot.
    const axis = i === 0 ? 0 : 3;
    for (let j = 0; j < 3; j++) {
      a[i+j] = m[12+j] - .055*m[8+j] - WILDS_EXPLORER_BOOT_SOLE*m[4+j];
      axes.value[axis+j] = .103*m[8+j];
    }
    a[i+3] = 1;
  }
  function contact() {
    boot(field?.leftBoot,0);
    boot(field?.rightBoot,4);
    const companion = field?.companionBase;
    if (companion) {
      feet.value[8] = companion.x;
      feet.value[9] = companion.y;
      feet.value[10] = companion.z;
    }
    feet.value[11] = companion ? 1 : 0;
  }
  // Project the atlas routes into the existing ground pass. Upload just
  // segments touching this patch so distant meadows skip the loop.
  const paths = routes.flatMap(({ points }) => points.slice(1).map((b, i) => ({ a: points[i]!, b })));
  const spans = { value: new Float32Array(Math.max(1, paths.length) * 4) };
  const pathCount = { value: 0 }, pathLight = { value: 0 }, tide = { value: 0 };
  const anchor = { value: new Float32Array(2) };
  let anchorX = NaN, anchorZ = NaN;
  const damp = { value: new Float32Array(9 * 4) };
  const snow = { value: new Float32Array(9 * 4) };
  // Preserve groundSnowAt's double precision until the final shader upload.
  const depths = new Float64Array(snow.value.length);
  const temperatures = new Float64Array(4);
  const offset = { value: 0 }, heat = { value: .5 };
  let lastPulse = -1, lastBase = NaN;
  function update(uPulse: number, x: number, z: number) {
    if (anchorX !== x || anchorZ !== z) {
      anchorX = x;
      anchorZ = z;
      anchor.value[0] = x % 192;
      anchor.value[1] = z % 192;
      pathCount.value = 0;
      for (const { a, b } of paths) {
        if (Math.max(a.x,b.x) < x-1 || Math.min(a.x,b.x) > x+109 ||
            Math.max(a.z,b.z) < z-1 || Math.min(a.z,b.z) > z+109) continue;
        spans.value.set([a.x-x, a.z-z, b.x-a.x, b.z-a.z], pathCount.value++ * 4);
      }
    }
    const pulse = Math.floor(uPulse / 1_000_000);
    const start = (x * .003 + z * .005) * 8;
    const base = Math.floor(start);
    offset.value = start - base;
    // The strip moves by whole stations. At a fixed Kai pulse every
    // overlapping station has identical history, even on a reverse step.
    const shift = base-lastBase;
    let first=0, until=9;
    if (lastPulse===pulse && Math.abs(shift)<9) {
      if (!shift) return;
      if (shift>0) {
        damp.value.copyWithin(0,shift*4);
        snow.value.copyWithin(0,shift*4);
        first=9-shift;
      } else {
        damp.value.copyWithin(-shift*4,0);
        snow.value.copyWithin(-shift*4,0);
        until=-shift;
      }
    } else {
      heat.value = kaiAirTemperature(pulse * 1_000_000, 0);
    }
    lastPulse = pulse;
    lastBase = base;
    // A sample's heat varies by altitude only, its rain by station only.
    damp.value.fill(0, first * 4, until * 4);
    depths.fill(0, first * 4, until * 4);
    for (let age = samples - 1; age >= 0; --age) {
      const past = pulse - (age + .5) * interval;
      if (past < 0) continue;
      kaiTemperatureColumn(past * 1_000_000, temperatures);
      for (let station = first; station < until; ++station) {
        const water = kaiPrecipitation(past, (base + station) / 8, 0);
        for (let band = 0; band < 4; ++band) {
          const index = station * 4 + band;
          // The same front leaves a short-lived sheen. Older showers
          // fade out of the window and warmer ground dries faster.
          if (age < 8 && temperatures[band]! >= .3) {
            const dry = .96 - temperatures[band]! * .15;
            damp.value[index] = Math.min(1, damp.value[index]! * dry + water * (8-age) * .045);
          }
          depths[index] = accumulate(depths[index]!, temperatures[band]!, water, age);
        }
      }
    }
    for (let i = first * 4; i < until * 4; ++i) snow.value[i] = depths[i]!;
  }
  function compile(shader: Parameters<THREE.MeshStandardMaterial["onBeforeCompile"]>[0]) {
    Object.assign(shader.uniforms, {
      groundContacts: feet, soleAxes: axes, rootShade: { value: shade?.map ?? null }, shadeTransform: { value: shade?.transform ?? null },
      seabedTime: tide, wildsPatch: anchor, wildsPaths: spans, wildsPathCount: pathCount, wildsPathLight: pathLight,
      groundDamp: damp, groundSnow: snow, snowOffset: offset, seaHeat: heat });
    shader.vertexShader = `
      uniform vec4 groundDamp[9];
      uniform vec4 groundSnow[9];
      uniform float snowOffset, seaHeat;
      varying vec3 groundClimate;
      uniform vec2 wildsPatch;
      varying vec3 vSoil, vActorGround;
      varying float soilDamp;
    ` + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      vActorGround = position + modelMatrix[3].xyz;
      vSoil = vec3(position.xz, position.y - ${GROUND_CLEARANCE} - (${WILDS_TERRAIN_WATER_SURFACE_ELEVATION}));
      #ifdef USE_MAP
        vMapUv = (position.xz + wildsPatch) / 3.;
      #endif
      float place = clamp(snowOffset + dot(position.xz, vec2(.024, .040)), 0., 7.999);
      int station = int(place);
      vec4 column = mix(groundSnow[station], groundSnow[station+1], fract(place));
      float heightBand = clamp(position.y / 16., 0., 2.999);
      int shelf = int(heightBand);
      float powder = mix(column[shelf], column[shelf+1], fract(heightBand));
      float exposed = smoothstep(${WILDS_TERRAIN_WATER_SURFACE_ELEVATION}, -.72, position.y);
      float hold = smoothstep(.36, .94, normal.y) * exposed;
      vec4 wet = mix(groundDamp[station], groundDamp[station+1], fract(place));
      soilDamp = mix(wet[shelf], wet[shelf+1], fract(heightBand)) * hold * (1. - powder);
      float temp = seaHeat - .14 * heightBand;
      groundClimate = vec3(powder * hold, (1. - smoothstep(.13,.31,temp)) * hold, smoothstep(.71,.94,temp) * exposed);
    `);
    shader.fragmentShader = `varying vec3 groundClimate;
      varying float soilDamp;
      varying vec3 vSoil, vActorGround;
      uniform vec4 groundContacts[3];
      uniform vec3 soleAxes[2];
      float treadShade(vec4 base, vec3 axis) {
        vec3 delta = vActorGround - base.xyz;
        float t = clamp(dot(delta,axis) / max(.00001,dot(axis,axis)), -1., 1.);
        vec3 gap = (delta - t*axis) * vec3(8.,13.,8.);
        float edge = max(0.,1. - dot(gap,gap));
        return base.w * edge * edge;
      }
      float contactShade(vec4 base, vec3 inverseRadius) {
        vec3 gap = (vActorGround - base.xyz) * inverseRadius;
        float falloff = max(0., 1. - dot(gap,gap));
        return base.w * falloff * falloff;
      }
      uniform vec2 wildsPatch;
      uniform sampler2D rootShade;
      uniform vec2 shadeTransform;
      uniform vec4 wildsPaths[${Math.max(1, paths.length)}];
      uniform int wildsPathCount;
      uniform float wildsPathLight, seabedTime;
      ${wildsSurfaceGLSL}
      ${wildsReliefGLSL}
    ` + shader.fragmentShader.replace("#include <color_fragment>", `
      #include <color_fragment>
      // Retain the existing loam's world-anchored grain under frost and powder.
      // Rotate a second, coarser octave by a 3:4:5 lattice. Both
      // coordinates advance by whole repeats at every 192 m rebase.
      #ifdef USE_MAP
        vec2 macroUv = mat2(3.,4.,-4.,3.) * vMapUv * .0625;
        vec3 humus = texture2D(map, macroUv).rgb;
        float moss = smoothstep(.024, .136, humus.g);
        diffuseColor.rgb *= .85 + .46 * moss;
      #endif
      float grain = clamp(dot(diffuseColor.rgb, vec3(.52,1.15,.33)),0.,1.);
      float patchiness = wildsVariation((vSoil.xy + wildsPatch) * (6.28318530718 / 192.));
      // Recover the loam grain in shadow. The red/green difference in the
      // shared terrain tint distinguishes meadow, exposed soil and rock.
      float meadow = smoothstep(.0,.13,vColor.g-vColor.r) * smoothstep(0.,.44,vSoil.z);
      vec3 blades = mix(vec3(.21,.39,.125),vec3(.57,.66,.22),.5+.5*patchiness);
      diffuseColor.rgb = mix(diffuseColor.rgb,blades*(.12+grain*1.36),meadow*.62);
      diffuseColor.rgb *= 1.08 + .22 * patchiness;
      // Keep detail even on deep brown soil under the canopy.
      diffuseColor.rgb += vec3(.074,.053,.022) * (.44 + grain) * (1. - meadow);
      #ifdef USE_MAP
        diffuseColor.rgb += vec3(.065,.155,.029) * meadow * moss * (.46 + grain);
        // Warm exposed grass and cool pockets of moss share the two
        // world-locked loam octaves. Let the underlying soil show through.
        float turf = smoothstep(.12,.86,moss + .57*patchiness);
        diffuseColor.rgb *= mix(vec3(1.),mix(vec3(1.36,1.03,.71),vec3(.77,1.28,1.19),turf),meadow);
        // Raised green cushions and exposed straw read from the same
        // world-locked pigment grain at the edge of each meadow patch.
        float cushion = smoothstep(.14,.38, grain + .13*turf) * meadow;
        diffuseColor.rgb += cushion * mix(vec3(.127,.076,.021),vec3(.027,.093,.035),turf);
      #endif
      // Grazed patches of straw graduate into cooler soil in damp
      // hollows. Use the existing pigment and the local moisture field.
      float litter = smoothstep(.055,.32,grain) * (1. - meadow) * (1. - soilDamp);
      diffuseColor.rgb += vec3(.082,.055,.025) * litter;
      diffuseColor.rgb *= 1. + vec3(.05,.16,.095) * meadow * (1. - grain);
      float waterMargin = ${INV_PHI} * (1. + .36 * patchiness);
      float strand = 1. - smoothstep(.0, waterMargin, abs(vSoil.z));
      vec3 sand = vec3(.21, .154, .081) * (.41 + 2.4 * grain);
      diffuseColor.rgb = mix(diffuseColor.rgb, sand, .82 * strand);
      // A narrow, uneven strip of wet sediment remains above the wash.
      float waterline = vSoil.z + .035*patchiness;
      // The wet edge creeps up the bank with the lake's two swells.
      // Break the contact line around coarse grains. Keep the dry beach
      // and the fully submerged bed out of the wave calculation.
      if (waterline > -.06 && waterline < .27) {
        vec2 coast = (vSoil.xy + wildsPatch) * (6.28318530718 / 192.);
        float runup = sin(dot(coast,vec2(14.,7.))-1.23*seabedTime)
          + .52*sin(dot(coast,vec2(-8.,21.))-1.57*seabedTime);
        waterline += .036*(grain-.35) - .041*runup;
      }
      float wetSand = strand * (1. - smoothstep(.03,.18,waterline));
      diffuseColor.rgb *= 1. - .39*wetSand;
      if (vSoil.z < 0.) {
        // The same 192 m period as the water. Ripples stay in the sand
        // as the refracted light travels across them.
        vec2 p = (vSoil.xy + wildsPatch) * (6.28318530718 / 192.);
        float ripple = sin(dot(p,vec2(233.,377.)) + patchiness * 4.);
        float bend = sin(dot(p,vec2(55.,-34.)) + seabedTime * .43);
        float a = sin(dot(p,vec2(89.,144.)) + bend + seabedTime * .31);
        float b = sin(dot(p,vec2(-144.,55.)) + a - seabedTime * .53);
        float focus = abs(a + b + .36*bend);
        float caustic = (1. - smoothstep(.0,.17,focus)) * (1. - smoothstep(.22,.9,fwidth(focus)));
        vec3 bed = mix(vec3(.34,.38,.26),vec3(.043,.127,.15),smoothstep(.06,.72,patchiness));
        float crossing = 1. - smoothstep(.02,.19,abs(a-b));
        bed *= .65 + grain + .08*ripple + caustic * (.68 + .47*crossing) * (1.-smoothstep(1.,8.,-vSoil.z));
        diffuseColor.rgb = mix(diffuseColor.rgb,bed,smoothstep(.0,.62,-vSoil.z));
      }
      float distanceSq = 1.;
      for (int i = 0; i < wildsPathCount; ++i) {
        vec4 span = wildsPaths[i];
        vec2 q = vSoil.xy - span.xy;
        q -= span.zw * clamp(dot(q, span.zw) / dot(span.zw, span.zw), 0., 1.);
        distanceSq = min(distanceSq, dot(q,q));
      }
      float width = .76 + .16 * patchiness;
      float path = (1. - smoothstep(.05, width * width, distanceSq)) * smoothstep(.0, .18, vSoil.z);
      // Windblown grit breaks up the trail edge and the damp central rut.
      float grit = smoothstep(.15, .68, grain + .18 * patchiness);
      float rut = (1. - smoothstep(.01,.19,distanceSq)) * path;
      diffuseColor.rgb = mix(diffuseColor.rgb, sand * (1.25 + .32 * grit), path);
      diffuseColor.rgb *= 1. - rut * (.09 + .25 * soilDamp);
      // Fine gravel collects where the packed trail meets grass.
      float shoulder = 4.*path*(1.-path) * smoothstep(.08,.34,grain);
      diffuseColor.rgb += shoulder * vec3(.089,.068,.044);
      // Pale aggregate protrudes from darker earth at eroded trail
      // edges and exposed banks. Reuse the loam grain for the relief.
      float gravel = smoothstep(.16,.73,grit) * max(shoulder, strand*(1.-wetSand));
      diffuseColor.rgb += gravel * vec3(.116,.104,.081);
      float cover = smoothstep(.025, .49, groundClimate.x * (.74 + .8 * grain));
      vec3 ice = vec3(.65,.81,.97) * (.84 + .29 * grain);
      // Granular snow at the thaw line. Raised grains stay cool while
      // thawed earth darkens in the cracks between them.
      float thaw = 4. * cover * (1. - cover);
      diffuseColor.rgb *= 1. - thaw * (.32 - .22*grit);
      ice += vec3(.14,.12,.08) * thaw * grit;
      // Damp hollows gather a shallow film while the high grains stay
      // rough. Shelter the lower edge of the bank from direct skylight.
      float hollow = 1. - smoothstep(.055,.24,grain+.035*patchiness);
      float film = hollow * max(soilDamp, wetSand) * (1. - cover);
      // Moss holds more water in sheltered hollows than dry straw does.
      diffuseColor.rgb *= 1. - film * meadow * vec3(.21,.065,.035);
      diffuseColor.rgb *= 1. - .15 * soilDamp - .18*film;
      // A broken tide line of fine, pale deposits sits above the wash.
      float salt = strand * smoothstep(.14,.36,grain) * 4. * wetSand * (1. - wetSand);
      diffuseColor.rgb += vec3(.113,.089,.056)*salt;
      diffuseColor.rgb *= mix(vec3(1.),vec3(1.19,.99,.79),groundClimate.z);
      diffuseColor.rgb = mix(diffuseColor.rgb,ice,groundClimate.y * (.06 + .14 * grain));
      diffuseColor.rgb = mix(diffuseColor.rgb,ice,.94 * cover);
      // Broad sky occlusion and tight contact at the foot of a plant or stone.
      // The directional shadow and illuminated trail stay independent.
      float shelter = texture2D(rootShade, vSoil.xy * shadeTransform.x + shadeTransform.y).r;
      diffuseColor.rgb *= 1. - vec3(1., .92, .81) * shelter * (1. - .38 * cover);
      // Cool, damp root zones retain more green. The drier outside
      // edge of the canopy collects pale needles and leaf fragments.
      float undergrowth = meadow * (1. - path) * (1. - cover) * (1. - strand);
      // Short dry stems break through the loam, while rain gathers
      // between them. Retain a diffuse raised surface under each tree.
      // The sheltered surface holds a cool, damp edge around grass
      // clumps. Bare trails and exposed sand keep their own finish.
      float shelteredLoam = shelter * undergrowth * (1. - grit);
      diffuseColor.rgb *= 1. - vec3(.29,.085,.04)*shelteredLoam;
      float thatch = undergrowth * grit * (1.-film) * (.5-.5*patchiness);
      diffuseColor.rgb += vec3(.078,.057,.016) * thatch * (1.-.74*soilDamp);
      float dripLine = 4. * shelter * (1. - shelter) * undergrowth;
      diffuseColor.rgb += dripLine * mix(vec3(.104,.058,.014)*grit,
        vec3(.017,.068,.025)*(1.-grit), soilDamp);
      // A tight contact under each boot, with a broader ambient shadow
      // under the body. Lifting the foot releases its contact naturally.
      float occlusion = .47 * contactShade(groundContacts[2],vec3(1.39,2.55,1.39));
      if (dot(vActorGround.xz,vActorGround.xz) < 1.44) {
        vec4 centre = .5 * (groundContacts[0]+groundContacts[1]);
        float body = .31 * contactShade(centre,vec3(1.26,1.74,1.26));
        float sole = max(treadShade(groundContacts[0],soleAxes[0]),
                         treadShade(groundContacts[1],soleAxes[1]));
        occlusion = max(occlusion,body + .62*sole);
      }
      diffuseColor.rgb *= 1. - vec3(1.,.95,.83)*occlusion;
    `).replace("#include <normal_fragment_maps>", `
      #include <normal_fragment_maps>
      normal = wildsRelief(normal, -vViewPosition, ((grain * .016 + .004 * grit * path + .009*shoulder + .008*gravel - .013 * rut)
        * (1. - .76 * cover) - .004*hollow + .007*salt + .006*thatch) * (1. - .56*film));
    `).replace("#include <emissivemap_fragment>", `
      #include <emissivemap_fragment>
      totalEmissiveRadiance += vec3(.60, .48, .19) * wildsPathLight * path * (1. - cover);
      totalEmissiveRadiance *= 1. - occlusion;
    `).replace("#include <roughnessmap_fragment>", `
      #include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, .52, max(soilDamp, strand));
      roughnessFactor = mix(roughnessFactor, .28, max(wetSand, rut * soilDamp));
      // Thin frost catches the sky. Powder softens the same highlight.
      roughnessFactor = mix(roughnessFactor, .19, film);
      roughnessFactor = mix(roughnessFactor, .38, shelteredLoam * soilDamp);
      roughnessFactor = mix(roughnessFactor, .57 + .14 * grain, groundClimate.y);
      roughnessFactor = mix(roughnessFactor, .91, cover);
    `);
  }
  return { update, compile, pathLight, tide, contact };
}

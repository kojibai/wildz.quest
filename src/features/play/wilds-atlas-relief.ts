import type { MeshBasicMaterial } from "three";

// Tile-local coordinates keep the grain stable through floating-origin changes.
// Elevation and exposed rock come directly from the same samples as the mesh.
export const shadeAtlasRelief: MeshBasicMaterial["onBeforeCompile"] = shader => {
  shader.vertexShader = "attribute float atlasEdge; varying float edgeWeight; attribute vec4 atlasSample; varying vec4 relief;\n" +
    shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nedgeWeight = atlasEdge; relief = atlasSample;");
  shader.fragmentShader = `
    varying float edgeWeight;
    varying vec4 relief;
    float grainHash(vec2 p) {
      vec3 a = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
      a += dot(a, a.yzx + 33.33);
      return fract((a.x + a.y) * a.z);
    }
    float reliefGrain(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3. - 2. * f);
      return mix(mix(grainHash(i), grainHash(i + vec2(1,0)), f.x),
                 mix(grainHash(i + vec2(0,1)), grainHash(i + vec2(1,1)), f.x), f.y) - .5;
    }
  ` + shader.fragmentShader.replace("#include <color_fragment>", `
    #include <color_fragment>
    float h = relief.z;
    float footprint = max(.001, fwidth(h));
    float coast = h + 1.1;
    float aa = clamp(footprint, .035, .5);
    vec2 p = relief.xy;
    float pixel = max(fwidth(p.x), fwidth(p.y));
    float grain = reliefGrain(p * .45) * (1. - smoothstep(.7, 3., pixel))
                + reliefGrain(p * 2.2) * .55 * (1. - smoothstep(.15, .6, pixel));
    vec3 land = diffuseColor.rgb * (1. + grain * .34);
    float line = abs(fract(h * .5 + .5) - .5) * 2.;
    float contour = (1. - smoothstep(0., footprint * .86, line)) * (1. - smoothstep(.3, .95, footprint));
    land *= 1. - .15 * contour;
    vec3 water = mix(vec3(.004,.040,.066), vec3(.014,.20,.22), smoothstep(-8., -.65, coast));
    water = mix(water, vec3(.13,.45,.40), smoothstep(-1., 0., coast));
    water *= 1. + .10 * grain;
    float exposed = smoothstep(.25,.7,relief.w);
    float shore = 1. - smoothstep(aa, aa * 2. + .06, abs(coast));
    land = mix(land, vec3(.58,.49,.27), (1. - exposed) * (1. - smoothstep(0.,.52,coast)) * .82);
    diffuseColor.rgb = mix(water, land, max(exposed, smoothstep(-aa, aa, coast)));
    diffuseColor.rgb += vec3(.24,.26,.20) * shore * (1. - exposed);
    // Feather into uncharted space only where a real neighboring cell is absent.
    float mist = 1.;
    if (edgeWeight < 1.) {
      float drift = reliefGrain(p * .046) * .68 + reliefGrain(p * .12) * .26;
      mist = smoothstep(.04, .96, edgeWeight + drift * (1. - abs(2. * edgeWeight - 1.)));
    }
    diffuseColor.rgb = mix(vec3(.00182,.00913,.01444),diffuseColor.rgb,mist);
  `);
};

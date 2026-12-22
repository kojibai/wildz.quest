import type { MeshBasicMaterial } from "three";
import { atlasMountainGLSL, type RidgeUniforms } from "./wilds-atlas-mountains";
import { atlasCoastGLSL } from "./wilds-atlas-coast";
import { WILDS_SHORE } from "./wilds-terrain-authority";
type Anchor = [number,number] | null;
type ReliefShader = Pick<Parameters<MeshBasicMaterial["onBeforeCompile"]>[0], "uniforms" | "vertexShader" | "fragmentShader">;

// A new surface changes the uniforms, not the program. Read the live pair
// because the distant mountain pass can replace both after the first draw.
export function createAtlasReliefBinding(source: Omit<RidgeUniforms, "ridgeAnchor">) {
  const anchor: [number, number] = [0, 0];
  const grid: [number, number] = [2, 1];
  const uniforms: RidgeUniforms = {
    ridgeAnchor: { value: anchor },
    ridgeGrid: { get value() { return source.ridgeGrid.value; } },
    ridgeMask: { get value() { return source.ridgeMask.value; } }
  };
  return {
    numeric: shadeAtlasRelief(anchor, uniforms),
    addressed: shadeAtlasRelief(null, uniforms),
    overviewNumeric: shadeAtlasOverview(grid, anchor, uniforms),
    overviewAddressed: shadeAtlasOverview(grid, null, uniforms),
    update(next: typeof source, x: number, z: number, growth = 2, regionUnit = 1) {
      source = next;
      anchor[0] = x;
      anchor[1] = z;
      grid[0] = growth;
      grid[1] = regionUnit;
    }
  };
}

// Tile-local coordinates keep the grain stable through floating-origin changes.
// Elevation and exposed rock come directly from the same samples as the mesh.
export const shadeAtlasRelief = (anchor:Anchor, ridges:RidgeUniforms) => (shader: ReliefShader) => {
  shader.vertexShader = "attribute float atlasEdge; varying float edgeWeight; attribute vec4 atlasSample; varying vec4 relief;\n" +
    shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nedgeWeight = atlasEdge; relief = atlasSample;");
  applyRelief(shader,anchor,ridges);
};

function applyRelief(shader: ReliefShader, anchor:Anchor, ridges:RidgeUniforms, sample = "#include <color_fragment>\n float h = relief.z;") {
  Object.assign(shader.uniforms,ridges);
  if(anchor) shader.uniforms.atlasAnchor={value:anchor};
  shader.fragmentShader = `
    ${anchor ? atlasCoastGLSL : ""}
    ${atlasMountainGLSL}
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
    ${sample}
    ${anchor ? `
      vec2 pos=relief.xy+atlasAnchor;
      float route;
      h=atlasLand(pos,route);
    ` : ""}
    ${anchor && sample==="float h=0.;" ? "diffuseColor.rgb=mix(vec3(.064,.19,.088),vec3(.35,.41,.14),smoothstep(1.,11.,h));" : ""}
    float baseHeight = h;
    h = ridgeHeight(relief.xy,h);
    float footprint = max(.001, fwidth(h));
    float coast = h - (${WILDS_SHORE});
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
    float exposed = step(.5,relief.w);
    ${anchor ? `
      // Derivatives give slope in world units without four more noise passes.
      vec2 dx=dFdx(p), dz=dFdy(p), grad=vec2(dFdx(h),dFdy(h));
      float det=dx.x*dz.y-dx.y*dz.x;
      float slope=length(vec2(grad.x*dz.y-grad.y*dx.y,grad.y*dx.x-grad.x*dz.x))/max(.00000001,abs(det));
      exposed=route>.55 && pixel<1.5 ? step(.62,slope) : 0.;
    ` : ""}
    if (h>baseHeight) {
      // Submerged mountains grade from deep water to shallows before dry
      // rock. The slope of the buried seabed cannot turn this into land.
      exposed = 0.;
      land = mix(land,vec3(.40,.39,.29),.45*smoothstep(.4,6.,h-baseHeight));
    }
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
}

// Each strip is a coverage mask. The fragment's position in the shared
// elevation grid determines its color, independent of how the route was split.
function shadeAtlasOverview(grid: [number, number], anchor:Anchor, ridges:RidgeUniforms) {
  return (shader: ReliefShader) => {
    shader.uniforms.atlasGrid = {value:grid};
    shader.vertexShader = "uniform vec2 atlasGrid; varying float edgeWeight; varying vec4 relief;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", `
        #include <begin_vertex>
        edgeWeight = 1.;
        vec2 region = (instanceMatrix * vec4(position,1.)).xz / atlasGrid.y;
        relief = vec4(region * 48., 0., 0.);
      `);
    shader.fragmentShader = "uniform vec2 atlasGrid;\n" + shader.fragmentShader.replace("#include <map_fragment>", "");
    applyRelief(shader,anchor,ridges,anchor ? "float h=0.;" : `
        vec2 region = relief.xy / 48.;
        vec2 size = vec2(textureSize(map,0));
        float last = size.y / size.x - 1.;
        float radius = max(abs(region.x),abs(region.y));
        float level = clamp(floor(log(max(1.,radius/15.5))/log(atlasGrid.x))+1.,1.,last);
        float scale = pow(atlasGrid.x,level-1.);
        vec2 center = vec2(.5,level-.5)*size.x;
        vec2 offset = region * (2./scale);
        float fine = texture2D(map,(center+clamp(offset,-32.,32.))/size).r;
        float coarse = texture2D(map,(center+vec2(0.,size.x)+clamp(offset/atlasGrid.x,-32.,32.))/size).r;
        float h = mix(fine,coarse,smoothstep(12.5,15.5,radius/scale))*36.-8.;
        diffuseColor.rgb = mix(vec3(.064,.19,.088), vec3(.35,.41,.14), smoothstep(1.,11.,h));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.46,.42,.30), smoothstep(10.,17.,h));
      `);
  };
}

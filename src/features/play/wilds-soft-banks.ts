import type { Material } from "three";
import { INV_PHI, wildsSurfaceGLSL } from "./wilds-natural-form";

// Blend inside the admitted bounds. Local metres stay fixed while the
// camera travels, and normalized UVs retain the footprint of each site.
function feather(shape: string): Material["onBeforeCompile"] {
  return shader => {
    shader.vertexShader = "varying vec4 vMargin;\n" + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      #ifdef USE_MAP
        vMapUv = position.xy / 2.;
      #endif
      vMargin = vec4(uv * 2. - 1., position.xy * (6.28318530718 / 192.));
    `);
    shader.fragmentShader = `varying vec4 vMargin;
      ${wildsSurfaceGLSL}
    ` + shader.fragmentShader.replace("#include <alphatest_fragment>", `
      vec2 extent = abs(vMargin.xy);
      float contour = ${shape};
      float edge = .92 + .076 * wildsVariation(vMargin.zw);
      diffuseColor.a *= 1. - smoothstep(edge * ${INV_PHI + .16}, edge, contour);
      #include <alphatest_fragment>
    `);
  };
}

// A rounded basin keeps more of the walkable fringe than a circle.
export const blendWildsPool = feather("sqrt(length(extent * extent))");
export const blendWildsPath = feather("length(vec2(extent.x, max(0., extent.y - .76) * 4.))");

// Interior pools end at stone, including along the narrow waterfall steps.
// A rounded outdoor alpha mask cuts invisible holes along those walls.
// Carry one continuous ripple field across adjoining water volumes.
export function cavePoolSurface(time: {value:number}, anchor: {value:{x:number;y:number}}): Material["onBeforeCompile"] {
  return shader => {
    shader.uniforms.uCaveTime = time;
    shader.uniforms.uCaveAnchor = anchor;
    shader.vertexShader = "varying vec2 vCavePoint; uniform vec2 uCaveAnchor;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", `#include <begin_vertex>
      vCavePoint = (modelMatrix * vec4(position, 1.)).xz + uCaveAnchor;`);
    shader.fragmentShader = "varying vec2 vCavePoint; uniform float uCaveTime;\n" + shader.fragmentShader.replace(
      "#include <emissivemap_fragment>", `#include <emissivemap_fragment>
      float swell = sin(dot(vCavePoint, vec2(1.47, .89)) + uCaveTime * .52);
      float ripple = sin(dot(vCavePoint, vec2(-2.38, 3.85)) + swell - uCaveTime * .81);
      float glint = smoothstep(.79, 1., .5 * (swell + ripple));
      float rim = 1. - abs(dot(normal, normalize(vViewPosition)));
      normal = normalize(normal + vec3(.046 * ripple, .022 * swell, .035 * ripple));
      totalEmissiveRadiance += vec3(.052, .24, .28) * (rim * rim * .31 + glint * .24);
      diffuseColor.a = min(.92, diffuseColor.a + .19 * rim + .04 * ripple);`);
  };
}

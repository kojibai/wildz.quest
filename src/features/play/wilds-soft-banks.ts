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

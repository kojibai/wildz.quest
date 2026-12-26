import * as THREE from "three";

// One shared shader for both pairs of windows. The dark timber surround,
// recessed panes and light spill are UV-local, so they follow each house.
export function createHollowGlass() {
  const glass = new THREE.MeshStandardMaterial({
    color: "#a1c5d1", emissive: "#ffb458", emissiveIntensity: .42, roughness: .24
  });
  glass.onBeforeCompile = shader => {
    shader.vertexShader = "varying vec3 pane;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\n pane = vec3(uv,normal.z);");
    shader.fragmentShader = "varying vec3 pane;\n" + shader.fragmentShader.replace("#include <emissivemap_fragment>", `
      #include <emissivemap_fragment>
      vec2 edge = abs(pane.xy - .5);
      vec2 w = min(.035 * vec2(1.), fwidth(pane.xy));
      vec2 bars = smoothstep(.022 - w, .028 + w, edge)
        * (1. - smoothstep(.413 - w, .43 + w, edge));
      float glazing = bars.x * bars.y * step(.5,pane.z);
      float inset = smoothstep(.32,.426,max(edge.x,edge.y));
      float brass = smoothstep(.42,.45,max(edge.x,edge.y)) * (1. - smoothstep(.45,.47,max(edge.x,edge.y)));
      vec3 frame = vec3(.083,.038,.016) + brass * vec3(.31,.18,.045);
      vec3 ray = reflect(-normalize(vViewPosition), normal);
      float sky = smoothstep(-.46,.36,dot(ray,viewMatrix[1].xyz));
      diffuseColor.rgb = mix(frame,diffuseColor.rgb * (.09 + .44 * sky),glazing);
      totalEmissiveRadiance *= glazing * (1. - .61 * inset) * (1.29 - .82 * pane.y);
      roughnessFactor = mix(.77,.17,glazing);
    `);
  };
  return glass;
}

// A single set of depth-tested quads carries the broad lobe of the bloom.
// No bright-pass framebuffer or scene-wide blur, including on phones.
export function createHollowBloom() {
  const intensity = { value: .08 };
  const material = new THREE.ShaderMaterial({
    depthWrite: false, transparent: true, blending: THREE.AdditiveBlending,
    uniforms: { intensity },
    vertexShader: `
      varying vec2 delta;
      void main() {
        delta = uv * 2. - 1.;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 delta;
      uniform float intensity;
      void main() {
        float falloff = max(0.,1. - dot(delta,delta));
        gl_FragColor = vec4(1.,.62,.24,intensity * falloff * falloff * falloff);
      }`
  });
  return { material, intensity };
}

export const slateRoof: THREE.Material["onBeforeCompile"] = shader => {
  shader.vertexShader = "varying vec3 slate;\n" + shader.vertexShader.replace(
    "#include <begin_vertex>", "#include <begin_vertex>\n slate = position;");
  shader.fragmentShader = "varying vec3 slate;\n" + shader.fragmentShader.replace("#include <color_fragment>", `
    #include <color_fragment>
    float row = slate.y * 12.;
    float u = (abs(slate.x) - abs(slate.z)) * 7. + floor(row) * .5;
    vec2 tile = fract(vec2(u,row));
    float edge = smoothstep(.0,.095,tile.y) * smoothstep(.0,.055,tile.x);
    float variation = fract(dot(floor(vec2(u,row)),vec2(.618,.382)));
    float detail = 1. - smoothstep(.22,.7,fwidth(row));
    diffuseColor.rgb *= mix(1.,.48 + edge * (.32 + variation * .51 + .42 * tile.y),detail);
  `);
};

import * as THREE from "three";
import { motifs } from "./wilds-portrait-motifs";

const names = Object.keys(motifs);
let atlas: THREE.CanvasTexture | undefined;

// Eight card contours share one small, local mask. No new draw, fetch or
// texture per owner. The ordinary vertex pigment remains available offscreen.
function portraitAtlas() {
  if (atlas) return atlas;
  if (typeof document === "undefined" || typeof Path2D === "undefined") return;
  const canvas = document.createElement("canvas");
  canvas.width = 384;
  canvas.height = 192;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  names.forEach((name, i) => {
    ctx.setTransform(1.32, 0, 0, 1.32, 48 + 96 * (i % 4), 64 + 96 * Math.floor(i / 4));
    const path = new Path2D(motifs[name]);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 3.4;
    ctx.lineJoin = "round";
    ctx.stroke(path);
    ctx.fillStyle = "#000000";
    ctx.fill(path);
  });
  atlas = new THREE.CanvasTexture(canvas);
  return atlas;
}

export function projectPortraitMark(material: THREE.MeshStandardMaterial, topology: string, glow: string,
  site: "chest" | "forehead", density = .5) {
  const map = portraitAtlas();
  if (!map) return;
  const id = names.indexOf(Object.hasOwn(motifs, topology) ? topology : "constellation");
  const face = site === "forehead";
  const size = (face ? .15 : .25) * (.86 + density*.33);
  const prior = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + ".mark." + site;
  material.onBeforeCompile = (shader, renderer) => {
    prior.call(material, shader, renderer);
    shader.uniforms.wildsAtlas = {value:map};
    shader.uniforms.wildsMark = {value:new THREE.Vector4(id % 4, 1 - Math.floor(id/4), 1/size, face ? .16 : -.098)};
    shader.uniforms.wildsInk = {value:new THREE.Color(glow)};
    shader.vertexShader = "varying vec3 vCoatPosition;\n" + shader.vertexShader.replace("#include <begin_vertex>",
      `#include <begin_vertex>
       vCoatPosition = position;`);
    shader.fragmentShader = `varying vec3 vCoatPosition;
      uniform sampler2D wildsAtlas;
      uniform vec4 wildsMark;
      uniform vec3 wildsInk;
    ` + shader.fragmentShader.replace("#include <opaque_fragment>", `
      vec2 patchUV = (vCoatPosition.xy - vec2(0., wildsMark.w)) * wildsMark.z + .5;
      vec4 ink = texture2D(wildsAtlas, (wildsMark.xy + clamp(patchUV, .02, .98)) * vec2(.25, .5));
      float inside = step(max(abs(patchUV.x-.5),abs(patchUV.y-.5)),.48) * step(.055, vCoatPosition.z);
      outgoingLight = mix(outgoingLight, mix(wildsInk * .86, vec3(1.,.94,.68), ink.r),
        inside * ink.a ${face ? "* (1. - vFaceUntextured)" : ""});
      #include <opaque_fragment>`);
  };
}

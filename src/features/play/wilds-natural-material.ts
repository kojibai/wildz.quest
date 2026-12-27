"use client";
import { receiveCloudLight } from "./wilds-cloud-light";
import { useMemo } from "react";
import * as THREE from "three";
import { wildsReliefGLSL } from "./wilds-natural-form";
import { branchAtlas, grassAtlas, petalAtlas } from "./wilds-plant-atlas";
type Role="bark"|"leaf"|"skin"|"canopy"|"grass"|"petal"|"trunk";
const textures=new Map<Role,THREE.DataTexture>();
export function createWildsNaturalTextureData(role: Role) {
  if (role==="grass") return grassAtlas();
  if (role==="petal") return petalAtlas();
  if (role==="canopy") return branchAtlas();
  const size=128,data=new Uint8Array(size*size*4);
  const columnNoise=Int32Array.from({length:size},(_,x)=>Math.imul(x+19,374761393));
  for(let y=0;y<size;y++) {
    const rowNoise=Math.imul(y+7,668265263);
    const barkBend=role==="bark"?Math.sin(y*.049)*2.2:0;
    const drift = role==="trunk" ? Math.sin(y*.063)*1.3 + Math.sin(y*.173)*.57 : 0;
    for(let x=0;x<size;x++) {
      const noise=((columnNoise[x]^rowNoise)>>>0)%256/255;
      let shade: number;
      if (role==="trunk") {
        // Grain parts around a knot. The integer counts wrap around the UV
        // seam and the lower ring carries a cool band of shaded root moss.
        const dx = x-47, dy = (y-73)*1.42;
        const knot = Math.max(0,1-(dx*dx+dy*dy)/245);
        const phase = (x+drift+dx*knot)*Math.PI/64;
        const fold = Math.sin(phase*11 + Math.sin(phase*4) + .36*noise);
        const split = Math.max(0,fold);
        const scales = Math.sin(phase*23 + Math.sin(y*.26+fold) + .47*noise);
        // Fine radial grain around the knot interrupts the long plates.
        const rings = knot * Math.sin(24*knot + .8*fold + .58*noise);
        // Fine cracks follow the growth rings but break across the scales.
        const gap = Math.max(0, scales * .78 + fold*.22 - .68);
        const edge = Math.max(0, .19 - Math.abs(scales - .48));
        const grain = .71 - .69*gap + .56*edge + .13*rings + .17*noise + .082*Math.sin(phase*37) + .075*scales
          - .38*split*split*split*split - .22*knot;
        const moss = Math.max(0,.98 - y*.027 + .28*fold + .33*scales);
        // Pale torn edges catch light alongside dark crevices. Lichen
        // breaks into little islands on damp plates near the roots.
        const torn = edge * Math.max(0, 2*noise-1) * (1-split);
        const lichen = Math.max(0, Math.min(1, 4*(moss+.28*noise-.64))) * (1-split);
        // Split growth plates into irregular scales along the grain.
        const seam = Math.max(0, Math.abs(Math.sin(y*.31 + 2*fold + scales))-.88);
        // A raised edge progressively peels back from the furrow.
        // Keep its shadow and exposed inner wood in the existing relief map.
        const curl = Math.max(0, 1 - Math.abs(scales-.72)*9) * (1-moss*.6);
        const plate = grain + torn - .29*gap - 1.6*seam*(1-split) + curl*(.19-.28*split);
        const i = (y*size+x)*4;
        data[i] = Math.min(1,Math.max(0,plate-.29*moss+.085*lichen))*255;
        data[i+1] = Math.min(1,Math.max(0,plate+.12*moss+.14*lichen))*255;
        data[i+2] = Math.min(255,Math.max(0,plate*242-.048*255*lichen));
        data[i+3] = 255;
        continue;
      }
      if(role==="bark") {
        const grain=Math.sin(x*.65+barkBend);
        const positive=Math.max(0,grain), squared=positive*positive, fourth=squared*squared;
        const fissure=fourth*fourth*fourth;
        shade=.79+.1*grain+.07*noise-.24*fissure;
      } else if(role==="leaf") {
        const fleck=Math.sin(x*.19+y*.11)*Math.cos(y*.23-x*.07);
        const vein=Math.abs(Math.sin((x+y*.4)*Math.PI/16));
        shade=.85+.045*vein+.055*noise+.05*fleck;
      } else {
        shade=.94+.06*noise;
      }
      const offset=(y*size+x)*4;
      data[offset]=data[offset+1]=data[offset+2]=Math.round(Math.max(.25,shade)*255);
      data[offset+3]=255;
    }
  }
  return data;
}
/** Small, shared, static maps that need neither animation nor runtime requests. */
export function useWildsNaturalTexture(role:Role) {
  return useMemo(()=>{
    const cached=textures.get(role);if(cached)return cached;
    const texture=new THREE.DataTexture(createWildsNaturalTextureData(role),128,128,THREE.RGBAFormat);
    texture.colorSpace=THREE.SRGBColorSpace;
    const cutout = role==="canopy" || role==="grass" || role==="petal";
    texture.wrapS=texture.wrapT=cutout?THREE.ClampToEdgeWrapping:THREE.RepeatWrapping;
    texture.generateMipmaps=true;texture.minFilter=THREE.LinearMipmapLinearFilter;texture.magFilter=THREE.LinearFilter;
    if(!cutout && role!=="trunk") texture.repeat.set(role==="bark"?3:2,role==="bark"?1:2);
    texture.needsUpdate=true;
    textures.set(role,texture);return texture;
  },[role]);
}

// The red channel follows the deep splits between the plates of bark.
// Tilt the lighting normal using the existing sample, keeping the silhouette
// and the tree's physical radius independent of the grain.
export const wildsBarkRelief: THREE.Material["onBeforeCompile"] = (shader, renderer) => {
  receiveCloudLight(shader, renderer);
  shader.fragmentShader = wildsReliefGLSL + shader.fragmentShader.replace("#include <normal_fragment_maps>", `
    #include <normal_fragment_maps>
    #ifdef USE_MAP
      float bark = sampledDiffuseColor.r;
      float groove = 1. - smoothstep(.037,.29,bark);
      diffuseColor.rgb *= 1. - .21*groove;
      roughnessFactor = mix(roughnessFactor,.67,groove);
      // The green excess in the bark atlas is moss at the root collar.
      // Give its raised cushions a softer, diffuse response than bare bark.
      float cushion = smoothstep(.08,.46,sampledDiffuseColor.g-bark);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.061,.125,.021)*(.56 + bark), .71*cushion);
      roughnessFactor = mix(roughnessFactor,.96,cushion);
      float height = .022 * bark - .004 * groove + .008*cushion;
      // The second tile is the planar cut face. Distort the rings with
      // the same grain, fading the fine bands below pixel resolution.
      vec2 cut = vMapUv - vec2(1.47,.52);
      float footprint = max(fwidth(cut.x),fwidth(cut.y));
      if (vMapUv.x > 1.02) {
        float radius = length(cut) + .012 * bark;
        float band = sin(radius * 116.) * (1. - smoothstep(.012,.045,footprint));
        float sapwood = smoothstep(.22,.37,radius);
        float rim = smoothstep(.36,.43,radius);
        float grain = .77 + .14*bark + .14*sapwood + .11*band - .44*rim;
        diffuseColor.rgb = diffuse * vec3(1.32,1.17,.89) * grain;
        height = .003 * (bark + band) - .009 * rim;
        roughnessFactor = .84;
      }
      normal = wildsRelief(normal, -vViewPosition, height);
    #endif`);
};

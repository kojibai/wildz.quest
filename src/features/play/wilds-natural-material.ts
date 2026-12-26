"use client";
import { useMemo } from "react";
import * as THREE from "three";
type Role="bark"|"leaf"|"skin"|"canopy";
const textures=new Map<Role,THREE.DataTexture>();
export function createWildsNaturalTextureData(role: Role) {
  const size=128,data=new Uint8Array(size*size*4);
  const columnNoise=Int32Array.from({length:size},(_,x)=>Math.imul(x+19,374761393));
  for(let y=0;y<size;y++) {
    const rowNoise=Math.imul(y+7,668265263);
    const barkBend=role==="bark"?Math.sin(y*.049)*2.2:0;
    const v = y / (size - 1);
    const leafMargin = role === "canopy" ? .435 * Math.sin(v * Math.PI) ** .86 : 0;
    for(let x=0;x<size;x++) {
      const noise=((columnNoise[x]^rowNoise)>>>0)%256/255;
      let shade: number;
      if(role==="bark") {
        const grain=Math.sin(x*.65+barkBend);
        const positive=Math.max(0,grain), squared=positive*positive, fourth=squared*squared;
        const fissure=fourth*fourth*fourth;
        shade=.79+.1*grain+.07*noise-.24*fissure;
      } else if(role==="leaf"||role==="canopy") {
        const fleck=Math.sin(x*.19+y*.11)*Math.cos(y*.23-x*.07);
        const vein=Math.abs(Math.sin((x+y*.4)*Math.PI/16));
        shade=.85+.045*vein+.055*noise+.05*fleck;
      } else {
        shade=.94+.06*noise;
      }
      if (role==="canopy") {
        const axis = Math.abs(x - 63.5);
        const veins = Math.abs((y - .84 * axis + 66) % 12 - 6);
        shade = Math.min(1, shade * (.72 + .22*v + .09*noise + (veins<1.1 || axis<1.5 ? .14 : 0)));
      }
      const offset=(y*size+x)*4;
      data[offset]=data[offset+1]=data[offset+2]=Math.round(Math.max(.25,shade)*255);
      const u = Math.abs(x / (size - 1) - .5);
      // Fine angled cuts make the outer leaf silhouette read as a spray.
      // Leave the central atlas strip opaque for the inner crown.
      let alpha = 255;
      if (role==="canopy" && u>.045) {
        const cut = Math.abs((y - .84 * Math.abs(x - 63.5) + 64) % 12 - 6);
        const margin = leafMargin * (.17 + .83 * THREE.MathUtils.smoothstep(cut, .8, 3.4));
        alpha = Math.round(255 * THREE.MathUtils.smoothstep(margin-u, -.019, .019));
      }
      data[offset+3]=alpha;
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
    texture.wrapS=texture.wrapT=role==="canopy"?THREE.ClampToEdgeWrapping:THREE.RepeatWrapping;
    texture.generateMipmaps=true;texture.minFilter=THREE.LinearMipmapLinearFilter;texture.magFilter=THREE.LinearFilter;
    texture.repeat.set(role==="canopy"?1:role==="bark"?3:2,role==="canopy"||role==="bark"?1:2);texture.needsUpdate=true;
    textures.set(role,texture);return texture;
  },[role]);
}

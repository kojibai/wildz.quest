import * as THREE from 'three';

/** Small authored surfaces are generated once locally, with no asset request or dependency. */
export function createWildsNourishmentTexture(kind: 'coat' | 'fruit' | 'leaf') {
  const size = 64, pixels = new Uint8Array(size * size * 4);
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const i=(y*size+x)*4, noise=((Math.imul(x+17,y+31)*2654435761)>>>0)%101/100;
    const rib = Math.abs(x-31.5);
    const veins = Math.abs((y-rib*.56+64)%13 - 6) < .8;
    const grain = kind==='coat' ? .78+noise*.18+Math.sin(x*1.9+y*.27)*.035
      : kind==='fruit' ? .85+noise*.12+Math.sin(x*.2+y*.11)*.025
      : .58+noise*.12+y*.0032+(rib<1.5 ? .2 : veins ? .09 : 0)+(x<32 ? .05 : 0);
    pixels[i]=Math.round(255*grain); pixels[i+1]=Math.round(255*grain); pixels[i+2]=Math.round(255*grain); pixels[i+3]=255;
  }
  const texture = new THREE.DataTexture(pixels,size,size,THREE.RGBAFormat);
  texture.colorSpace=THREE.SRGBColorSpace; texture.generateMipmaps=true;
  texture.minFilter=THREE.LinearMipmapLinearFilter; texture.magFilter=THREE.LinearFilter; texture.needsUpdate=true;
  return texture;
}
export function createWildsAppleGeometry() {
  const geometry = new THREE.SphereGeometry(1,12,8), positions = geometry.getAttribute('position');
  for(let i=0;i<positions.count;i++) {
    const x=positions.getX(i),y=positions.getY(i),z=positions.getZ(i),angle=Math.atan2(z,x);
    const shoulder=1+Math.sin(angle*5)*.035*(.3+Math.abs(y)*.7);
    const dimple=Math.max(0,(Math.abs(y)-.75)/.25)*.16;
    positions.setXYZ(i,x*shoulder,y*.94-Math.sign(y)*dimple,z*shoulder);
  }
  geometry.computeVertexNormals(); geometry.computeBoundingSphere(); return geometry;
}
export function createWildsFoodLeafGeometry() {
  // Four folded panels share a raised midrib. Keep the same eight
  // triangles and span the full texture on both sides of the vein.
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute([
    0,-1,0, -.53,-.32,.06, 0,-.32,.29, .53,-.32,.06,
    -.43,.42,.02, 0,.42,.21, .43,.42,.02, 0,1,-.24
  ],3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute([
    .5,0, 0,.34, .5,.34, 1,.34, .09,.71, .5,.71, .91,.71, .5,1
  ],2));
  geometry.setIndex([0,2,1, 0,3,2, 1,2,4, 4,2,5, 2,3,5, 5,3,6, 4,5,7, 5,6,7]);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

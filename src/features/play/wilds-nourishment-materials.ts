import * as THREE from 'three';

/** Small authored surfaces are generated once locally, with no asset request or dependency. */
export function createWildsNourishmentTexture(kind: 'coat' | 'fruit' | 'leaf') {
  const size = 64, pixels = new Uint8Array(size * size * 4);
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const i=(y*size+x)*4, noise=((Math.imul(x+17,y+31)*2654435761)>>>0)%101/100;
    const rib = Math.abs(x-31.5);
    const veins = Math.abs((y-rib*.56+64)%13 - 6) < .8;
    let grain: number, warmth = 0;
    if (kind === 'coat') {
      // Comb fine guard hairs across a softer, wavy undercoat.
      const comb = x * Math.PI / 32 + .15*Math.sin(.13*y) + .04*Math.sin(.37*y+.29*x);
      const tuft = Math.sin(9*comb+.17*y);
      const hair = Math.sin(27*comb+.09*y+tuft);
      // Pale tips stand out where locks part, over a darker undercoat.
      const parting = Math.max(0,-tuft-.38);
      const tips = Math.max(0,hair-.5)*noise;
      grain = .85+.14*(noise-.5)+.07*hair+.048*tuft-.13*parting+.18*tips;
      warmth = .032*tuft;
    } else if (kind === 'fruit') {
      const freckle = noise > .965 ? .095 : 0;
      const angle = (x+.5)*Math.PI/32;
      const blush = Math.sin(2*angle+.33*Math.sin(y*.14));
      // Fine longitudinal streaks fade into russet skin at the stem.
      const streak = Math.sin(17*angle+1.6*blush+.06*y);
      const stem = Math.max(0,(y-50)/13) ** 2;
      grain = .78+.11*noise+.115*y/63+.045*blush+freckle+.049*streak-.23*stem;
      warmth = .065*blush+.09*freckle+.086*stem;
    } else {
      const curl = Math.sin(rib*.33-y*.21);
      const fold = Math.max(0,1-Math.abs(rib-2.5)*.6);
      const branches = Math.max(0,Math.sin(rib*.91+y*.68+curl)-.58);
      grain = .57+noise*.115+y*.0034+(rib<1.5 ? .23 : veins ? .095 : 0)+(x<32 ? .06 : 0)+.035*curl
        -.127*fold+.16*branches;
      warmth = .09*y/63;
    }
    pixels[i]=Math.min(255,Math.round(255*(grain+warmth)));
    pixels[i+1]=Math.min(255,Math.round(255*grain));
    pixels[i+2]=Math.min(255,Math.round(255*(grain-warmth*.72)));
    pixels[i+3]=255;
  }
  const texture = new THREE.DataTexture(pixels,size,size,THREE.RGBAFormat);
  if (kind !== 'leaf') texture.wrapS = THREE.RepeatWrapping;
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
  geometry.computeVertexNormals();
  // SphereGeometry splits the longitude for UVs and duplicates each pole.
  // Rejoin only the shading normals so the wax highlight crosses the seam.
  const normals = geometry.getAttribute('normal');
  const {widthSegments, heightSegments} = geometry.parameters;
  const stride = widthSegments+1;
  const n = new THREE.Vector3(), other = new THREE.Vector3();
  for (let row=1; row<heightSegments; row++) {
    const left = row*stride, right = left+widthSegments;
    n.fromBufferAttribute(normals,left).add(other.fromBufferAttribute(normals,right)).normalize();
    normals.setXYZ(left,n.x,n.y,n.z);
    normals.setXYZ(right,n.x,n.y,n.z);
  }
  for (let x=0; x<stride; x++) {
    normals.setXYZ(x,0,1,0);
    normals.setXYZ(heightSegments*stride+x,0,-1,0);
  }
  geometry.computeBoundingSphere();
  return geometry;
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

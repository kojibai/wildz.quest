import * as THREE from "three";

// Bake the little procession into a single reusable, vertex-tinted mesh.
// Local forward is +Z and the body scales around its soles.
export function migrationGeometry() {
  const positions:number[] = [], colors:number[] = [];
  const round = new THREE.IcosahedronGeometry(1,1);
  const small = new THREE.IcosahedronGeometry(1,0);
  const color = new THREE.Color();
  function part(tint:string, x:number,y:number,z:number, rx:number,ry:number,rz:number, tilt=0, detail=false) {
    const vertices = (detail ? round : small).getAttribute("position");
    const c=Math.cos(tilt), s=Math.sin(tilt);
    color.set(tint);
    for(let i=0;i<vertices.count;i++) {
      const u=rx*vertices.getX(i), v=ry*vertices.getY(i);
      positions.push(x+c*u-s*v,y+s*u+c*v,z+rz*vertices.getZ(i));
      colors.push(color.r,color.g,color.b);
    }
  }
  part("#47bba3",0,-.125,0,.205,.175,.26,0,true);
  part("#ffedb9",0,-.15,.12,.17,.125,.19);
  part("#8aebc1",0,.017,.16,.205,.19,.183,0,true);
  part("#ffe6af",0,-.04,.306,.105,.067,.062);
  part("#243947",0,-.017,.362,.036,.024,.021);
  part("#fff1bc",0,-.055,-.25,.088,.094,.11);
  for (const side of [-1,1]) {
    part("#299584",side*.125,.202,.14,.065,.145,.06,-.37*side);
    part("#ffe0a0",side*.14,.23,.171,.034,.088,.034,-.37*side);
    part("#11303d",side*.10,.026,.311,.034,.045,.029);
    part("#efffff",side*.10-.009,.043,.335,.011,.012,.009);
    for (const z of [-.135,.13]) part("#235968",side*.113,-.273,z,.074,.078,.086);
  }
  round.dispose();
  small.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  geometry.translate(0,.34,0);
  geometry.computeVertexNormals();
  return geometry;
}

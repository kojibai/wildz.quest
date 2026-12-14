import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// One small colored mesh. Neither camera pixels nor another render pass are
// needed on the prop. Local +Z is the glass, local origin the base of the grip.
function handsetGeometry() {
  const pieces:THREE.BufferGeometry[]=[];
  function layer(w:number,h:number,d:number,r:number,x:number,y:number,z:number,color:string) {
    const shape=new RoundedBoxGeometry(w,h,d,2,r);
    shape.translate(x,y,z);
    const tint=new THREE.Color(color);
    const rgb=new Float32Array(shape.attributes.position.count*3);
    for (let i=0;i<rgb.length;i+=3) tint.toArray(rgb,i);
    shape.setAttribute("color",new THREE.BufferAttribute(rgb,3));
    pieces.push(shape);
  }
  layer(.096,.184,.016,.008,0,.057,0,"#18363a");
  layer(.087,.172,.005,.002,0,.057,.008,"#79ead1");
  layer(.031,.006,.002,.001,0,.134,.011,"#061a1b");
  layer(.032,.032,.006,.003,.024,.122,-.009,"#96bfaf");
  layer(.021,.021,.005,.002,.024,.122,-.013,"#071620");
  layer(.013,.013,.003,.001,0,.054,-.008,"#b1f9d7");
  const geometry=mergeGeometries(pieces);
  for (const part of pieces) part.dispose();
  return geometry;
}

export function CallHandset(){
  const geometry=useMemo(handsetGeometry,[]);
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  return <mesh name="trail-call-phone" geometry={geometry}>
    <meshStandardMaterial vertexColors roughness={.29} metalness={.18}/>
  </mesh>;
}

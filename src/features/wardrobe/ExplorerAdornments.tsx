import { memo, useEffect, useMemo } from "react";
import { DoubleSide, type BufferGeometry, type Mesh } from "three";
import type { WildsExplorerAnatomy } from "../play/wilds-explorer-anatomy";
import { bodyGeometry, flightWingGeometry, headGeometry } from "./adornments";
import type { Look, Piece } from "./styles";

function Ornament({geometry}:{geometry:BufferGeometry}) {
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  return <mesh name="studio-inlay" geometry={geometry}>
    <meshStandardMaterial vertexColors side={DoubleSide} roughness={.39} metalness={.24}/>
  </mesh>;
}
export const Headwear=memo(function Headwear({anatomy,head,frames,ears}:Pick<Look,"head"|"frames"|"ears">&{anatomy:WildsExplorerAnatomy}){
  const geometry=useMemo(()=>headGeometry(anatomy,head,frames,ears),[anatomy,head,frames,ears]);
  return <Ornament geometry={geometry}/>;
});
export const Regalia=memo(function Regalia({slim,wings,neck,belt,trim,outfit}:Pick<Look,"wings"|"neck"|"belt"|"trim"|"outfit">&{slim:boolean}){
  const geometry=useMemo(()=>bodyGeometry(slim,wings,neck,belt,trim,outfit),[slim,wings,neck,belt,trim,outfit]);
  return <Ornament geometry={geometry}/>;
});

export const FlightWings=memo(function FlightWings({piece,left,right}:{
  piece:Piece;left:React.RefObject<Mesh|null>;right:React.RefObject<Mesh|null>;
}){
  const geometry=useMemo(()=>flightWingGeometry(piece),[piece]);
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  return <>{[-1,1].map(side=>
    <mesh key={side} name="studio-flight-wing" ref={side<0?left:right} position={[side*.115,.24,.24]}
      scale={[side,1,1]} geometry={geometry} castShadow>
      <meshStandardMaterial vertexColors side={DoubleSide} roughness={.39} metalness={.24}/>
    </mesh>)}</>;
});

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type { Mesh } from "three";
import { writeTrailPace, type TrailRace, type FieldGameScene, type FieldPoint } from "./wilds-field-games";

function PaceLight({race, color}: {race: TrailRace; color:string}) {
  const light = useRef<Mesh>(null);
  useFrame(() => {
    if (light.current) writeTrailPace(race,performance.now(),light.current.position);
  });
  return <mesh ref={light}><icosahedronGeometry args={[.2,1]}/><meshBasicMaterial color={color}/></mesh>;
}

function TrailArch({point, color, ahead}: {point: FieldPoint; color:string; ahead?:boolean}) {
  return <group position={[point.x,point.y,point.z]}>
    <mesh rotation={[-Math.PI/2,0,0]} position={[0,.055,0]}>
      <ringGeometry args={[1.83,2,32]}/>
      <meshBasicMaterial color={color} transparent opacity={ahead ? .32 : .82} depthWrite={false}/>
    </mesh>
    {[-1,1].map(side => <group position={[side*1.86,0,0]} key={side}>
      <mesh position={[0,.84,0]}><cylinderGeometry args={[.038,.064,2.85,6]}/><meshStandardMaterial color="#835336"/></mesh>
      <mesh position={[side*.24,2.04,0]} rotation={[0,0,-side*Math.PI/2]}>
        <coneGeometry args={[.22,.6,4]}/><meshStandardMaterial color={color} emissive={color} emissiveIntensity={ahead ? .15 : .65}/>
      </mesh>
    </group>)}
    {!ahead && <mesh position={[0,2.65,0]}><octahedronGeometry args={[.26]}/><meshBasicMaterial color={color}/></mesh>}
  </group>;
}

export function WildsFieldGameProps({game}: {game: FieldGameScene}) {
  const {gate, next, table, hand, color, finish, lit} = game;
  return <>
    {game.pace && <PaceLight race={game.pace} color={color}/>}
    {gate && <TrailArch point={gate} color={finish ? "#ffdc73" : "#7dffcd"}/>}
    {next && <TrailArch point={next} color={color} ahead/>}
    {table && <group position={[table.x,table.y+.018,table.z]}>
      <mesh rotation={[-Math.PI/2,0,0]}><planeGeometry args={[1.12,game.guestCards && hand ? .9 : .6]}/><meshStandardMaterial color="#134338"/></mesh>
      <mesh position={[-.45,.14,0]}><cylinderGeometry args={[.075,.10,.26,6]}/>
        <meshStandardMaterial color={lit ? "#ffe793" : "#a48248"} emissive={lit ? "#ffac36" : "#351b0d"} emissiveIntensity={lit ? 1.1 : .3}/>
      </mesh>
      <mesh position={[-.45,.305,0]}><coneGeometry args={[.125,.09,6]}/><meshStandardMaterial color={color}/></mesh>
      <mesh position={[.43,.049,0]}><boxGeometry args={[.13,.09,.19]}/><meshStandardMaterial color="#e7c98d"/></mesh>
      {hand && [hand.player,hand.dealer].map((row,r) => row.map((id,i) =>
        <mesh key={id} position={[(i-(row.length-1)/2)*Math.min(.14,.57/row.length),.008+i*.002,r ? -.14 : .14]} rotation={[-Math.PI/2,0,(i-1)*.055]}>
          <planeGeometry args={[.13,.19]}/><meshStandardMaterial color={r && i===1 && !hand.result ? color : "#fff8df"}/>
        </mesh>))}
      {game.guestCards?.map((id,i,row) =>
        <mesh key={"guest"+id} position={[(i-(row.length-1)/2)*Math.min(.13,.54/row.length),.018+i*.002,hand ? .34 : .14]} rotation={[-Math.PI/2,0,(i-1)*.06]}>
          <planeGeometry args={[.118,.17]}/><meshStandardMaterial color="#ffe1a6"/>
        </mesh>)}
    </group>}
  </>;
}

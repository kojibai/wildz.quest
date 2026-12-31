import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { BufferGeometry, Float32BufferAttribute, SRGBColorSpace, Texture } from "three";
import { loadWildsSurfaceImage } from "./wilds-surface-image";
import { lanternTableLayout } from "./lantern-deck";
import type { Mesh } from "three";
import { writeTrailPace, type TrailRace, type FieldGameScene, type FieldPoint } from "./wilds-field-games";

// The table, face-up hands and stock share one print sheet. Decode only
// on visiting a table. The surface loader retains its image for GL restore.
let print: Texture | undefined;
function lanternTexture() {
  if (print) return print;
  const paper = document.createElement("canvas");
  paper.width = paper.height = 1;
  const ctx = paper.getContext("2d");
  if (ctx) { ctx.fillStyle = "#fff8df"; ctx.fillRect(0,0,1,1); }
  print = new Texture(paper);
  print.colorSpace = SRGBColorSpace;
  print.needsUpdate = true;
  void loadWildsSurfaceImage("lantern", print);
  return print;
}

function TableCards({hand, guestCards}: Pick<FieldGameScene,"hand" | "guestCards">) {
  const geometry = useMemo(() => {
    const {positions, uvs, indices} = lanternTableLayout(hand, guestCards);
    const cards = new BufferGeometry();
    cards.setAttribute("position", new Float32BufferAttribute(positions,3));
    cards.setAttribute("uv", new Float32BufferAttribute(uvs,2));
    cards.setIndex(indices);
    cards.computeVertexNormals();
    return cards;
  }, [hand,guestCards]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh geometry={geometry}>
    <meshStandardMaterial map={lanternTexture()} roughness={.84} />
  </mesh>;
}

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
      <TableCards hand={hand} guestCards={game.guestCards}/>
    </group>}
  </>;
}

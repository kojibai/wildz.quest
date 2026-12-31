import { DEALER_OFFSET, OUTFITTER_OFFSET } from "./wilds-building-showcases";
import { useFrame } from "@react-three/fiber";
import { WildsExplorer } from "./WildsExplorer";
import { guideWildsHand, type WildsHandActionState } from "./wilds-player-actions";
import { memo, useEffect, useLayoutEffect, useMemo, useRef } from "react";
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

const CounterResident = memo(function CounterResident({name,x,y,z,hand,dealing,greet}: {
  name:string; x:number; y:number; z:number; hand?:FieldGameScene["hand"]; dealing?:boolean; greet?:boolean
}) {
  const hands = useRef<WildsHandActionState>({left:null,right:null});
  useEffect(() => {
    if (greet && !hand && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const started=performance.now();
      guideWildsHand(hands.current,"right",{side:1,x:32,y:-38,started,released:started+480});
    }
    if (!hand || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const started = performance.now();
    guideWildsHand(hands.current,"left",{side:-1,x:-42,y:46,started,released:started+190});
    guideWildsHand(hands.current,"right",{side:1,x:46,y:54,started:started+95,released:started+340});
  },[hand,greet]);
  return <group name={(dealing ? "dealer-" : "outfitter-")+name} position={[x,y,z]} rotation={[0,Math.PI,0]}>
    <WildsExplorer identityKey={"resident:"+name} handActionsRef={hands} remote atCounter
      style={dealing ? "female" : "male"} worldPosition={{x,z}} />
  </group>;
});

// Only slide newly dealt cards. The game and controls accept the next
// action immediately, including while the previous card is still moving.
function DealSlide({hand, geometry}: {hand:NonNullable<FieldGameScene["hand"]>; geometry:BufferGeometry}) {
  const previous = useRef<typeof hand | undefined>(undefined);
  const motion = useRef<{start:number; from:Float32Array; slots:number[]; sources:number[]} | null>(null);
  useLayoutEffect(() => {
    const prior = previous.current;
    previous.current = hand;
    motion.current = null;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const slots:number[] = [], sources:number[]=[];
    if ("river" in hand && prior?.deck===hand.deck && "river" in prior) {
      // Exchanged cards travel from the actual prior hand or the river.
      // Only a fresh draw comes from the deck.
      const before=[...prior.player,...prior.dealer,prior.river];
      [...hand.player,...hand.dealer,hand.river].forEach((card,i)=>{
        if(card===before[i])return;
        slots.push(1+i);
        sources.push(1+before.indexOf(card));
      });
    } else if (prior?.deck === hand.deck) {
      for(let i=prior.player.length;i<hand.player.length;i++) slots.push(1+i);
      for(let i=prior.dealer.length;i<hand.dealer.length;i++) slots.push(1+hand.player.length+i);
    } else {
      for(let i=0;i<Math.max(hand.player.length,hand.dealer.length);i++){
        if(i<hand.player.length) slots.push(1+i);
        if(i<hand.dealer.length) slots.push(1+hand.player.length+i);
      }
    }
    if ("river" in hand && prior?.deck!==hand.deck) slots.push(1+hand.player.length+hand.dealer.length);
    if (!slots.length) return;
    const from = new Float32Array(geometry.getAttribute("position").array);
    motion.current = {start:performance.now(),from,slots,sources};
  },[geometry, hand]);
  useFrame(() => {
    const move = motion.current;
    if (!move) return;
    const time = performance.now()-move.start;
    const attr=geometry.getAttribute("position"), v=attr.array;
    const {from,slots,sources}=move;
    for(let i=0;i<slots.length;i++){
      const t=Math.min(1,Math.max(0,(time-60-i*92)/205));
      const blend=t*t*(3-2*t);
      const start=slots[i]!*24;
      // Translate the whole print, including dealer-facing cards. Opposite
      // corners give its center without interpolating through a flat fold.
      const source=(sources[i]??0)*24;
      const dx=(from[source]!+from[source+12]!-from[start]!-from[start+12]!)*.5*(1-blend);
      const dz=(from[source+2]!+from[source+14]!-from[start+2]!-from[start+14]!)*.5*(1-blend);
      for(let j=0;j<24;j+=3){
        const k=start+j;
        v[k]=from[k]!+dx;
        v[k+1]=(from[source+1]!+.003+i*.001)*(1-blend)+from[k+1]!*blend+.04*4*t*(1-t);
        v[k+2]=from[k+2]!+dz;
      }
    }
    attr.needsUpdate=true;
    if (time>=265+(slots.length-1)*92) motion.current=null;
  });
  return null;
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
    {hand && <DealSlide hand={hand} geometry={geometry}/>}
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
  const {gate, next, table, hand, color, finish, lit, staff} = game;
  return <>
    {game.pace && <PaceLight race={game.pace} color={color}/>}
    {gate && <TrailArch point={gate} color={finish ? "#ffdc73" : "#7dffcd"}/>}
    {next && <TrailArch point={next} color={color} ahead/>}
    {table && staff && <>
      <CounterResident name={staff.dealer} x={table.x} y={staff.floor} z={table.z-DEALER_OFFSET} dealing greet={game.greeting==="dealer"} hand={hand}/>
      <CounterResident name={staff.shop.name} x={staff.shop.x} y={staff.floor} z={staff.shop.z-OUTFITTER_OFFSET} greet={game.greeting==="shop"}/>
    </>}
    {table && <group position={[table.x,table.y+.018,table.z]}>
      <mesh position={[0,-.008,0]}><boxGeometry args={[1.15,.014,game.guestCards && hand ? .93 : .63]}/><meshStandardMaterial color="#b4874b" roughness={.48}/></mesh>
      <mesh rotation={[-Math.PI/2,0,0]}><planeGeometry args={[1.12,game.guestCards && hand ? .9 : .6]}/><meshStandardMaterial color="#134338"/></mesh>
      <mesh position={[-.48,.14,-.205]}><cylinderGeometry args={[.075,.10,.26,6]}/>
        <meshStandardMaterial color={lit ? "#ffe793" : "#a48248"} emissive={lit ? "#ffac36" : "#351b0d"} emissiveIntensity={lit ? 1.1 : .3}/>
      </mesh>
      <mesh position={[-.48,.305,-.205]}><coneGeometry args={[.125,.09,6]}/><meshStandardMaterial color={color}/></mesh>
      <mesh position={[.43,.049,0]}><boxGeometry args={[.13,.09,.19]}/><meshStandardMaterial color="#e7c98d"/></mesh>
      <TableCards hand={hand} guestCards={game.guestCards}/>
    </group>}
  </>;
}

"use client";
import { useEffect, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { projectCardKaiAppearance } from "@/features/play/card-kai-appearance";
import { sealCollectedCard } from "@/features/play/portable-card";
import { WildsMultiplayer } from "@/features/play/WildsMultiplayer";
import { useWildsMultiplayer } from "@/features/play/use-wilds-multiplayer";
import { createBuildSignals, type BuildSignals } from "@/features/play/wilds-building-notices";
import { useWildsWorld } from "@/features/play/use-wilds-world";
import { WildsWalkingCrowd } from "@/features/play/WildsWalkingCrowd";
import { RemoteExplorerAvatar } from "@/features/play/WildsWorldCanvas";
import { WildsFieldDuel } from "@/features/play/WildsFieldDuel";

export function FieldDuelFixture() {
  const [seat,setSeat] = useState("");
  useEffect(() => setSeat(location.search.includes("seat=2") ? "2" : "1"), []);
  return seat ? <Player seat={seat}/> : null;
}

function VillageProbe({signals}:{signals: BuildSignals}) {
  const world=useWildsWorld({enabled:true,networkEnabled:true,actorId:"observer.receiz.id",guestId:"test",
    activeCard:null,cardAdmission:null,kaiUPulse:10,buildSignals:signals});
  return <output hidden data-projects={Object.keys(world.snapshot?.constructionProjects??{}).length} />;
}

function CrowdProbe() {
  useFrame(({gl,scene}) => {
    const canvas=gl.domElement;
    if (!location.search.includes("party=1") && gl.info.render.frame % 10) return;
    const count=(name:string) => (scene.getObjectByName(name) as {count?:number}|undefined)?.count ?? 0;
    if (location.search.includes("party=1")) {
      const mates: {id:string; slot:number; fingerprint:string}[] = [];
      scene.traverseVisible(object => {
        if (object.name.startsWith("walking-mate:") && object.children.length) {
          mates.push({id:object.name.slice(13),slot:object.userData.slot,fingerprint:object.userData.fingerprint});
        }
      });
      canvas.dataset.mates=JSON.stringify(mates.sort((a,b)=>a.slot-b.slot));
    }
    canvas.dataset.cast=JSON.stringify({middle:count("walking-crowd"),far:count("walking-far"),
      calls:gl.info.render.calls,triangles:gl.info.render.triangles,...gl.info.memory});
  });
  return null;
}

function Player({seat}: {seat:string}) {
  const [first] = useState(() => sealCollectedCard({ formId:seat === "2" ? "voltray-1" : "mintcub-1",
    ownerReceizId:"explorer"+seat, encounterId:"duel-fixture-"+seat,capturedAt:"2026-09-13T12:00:00.000Z" }));
  const [others] = useState(() => location.search.includes("party=1") ?
    ["ledgerfox-1","mintcub-1","voltray-1"].map((formId,i)=>sealCollectedCard({formId,
      ownerReceizId:"explorer"+seat,encounterId:"party-"+seat+"-"+i,capturedAt:"2026-09-13T12:00:00.000Z"})) : []);
  const [switched, switchLead] = useState(false);
  const card = switched ? others[2]! : first;
  const supportCards = others.slice(0,2);
  const expected = others.length ? [card,...supportCards].map((asset,slot)=>({
    id:asset.id,slot,fingerprint:projectCardKaiAppearance(asset).fingerprint
  })) : undefined;
  const [open,setOpen] = useState(false);
  const meeting=location.search.includes("meet=1");
  const [position, setPosition] = useState({x:(location.search.includes("seam=1") ? 43 : 12) + Number(seat),
    z:meeting && seat==="2" ? -23 : 8});
  useEffect(() => {
    function step(event: KeyboardEvent) {
      if (event.key === "s" && location.search.includes("party=1")) switchLead(value => !value);
      if (event.key === "ArrowUp") setPosition(prior => ({...prior,z:prior.z-.25}));
      if (event.key === "ArrowDown") setPosition(prior => ({...prior,z:prior.z+.25}));
      if (event.key === "ArrowRight") setPosition(prior => ({...prior, x:prior.x + .12}));
    }
    window.addEventListener("keydown", step);
    return () => window.removeEventListener("keydown", step);
  }, []);
  const [buildSignals] = useState(()=>location.search.includes("build=1") ? createBuildSignals("observer") : undefined);
  const multiplayer = useWildsMultiplayer({buildSignals,enabled:true,style:"female",position,surfaceOpen:open,activeCard:card,supportCards,cardAdmission:null});
  const battle = multiplayer.activeBattle;
  return <div className="wilds-stage" style={{height:"100dvh",width:"100vw"}}>
    <output hidden data-party={JSON.stringify(expected)} data-peer={multiplayer.fieldPlayers[0]?.x} data-count={multiplayer.fieldPlayers.length} data-local={position.x} />
    {buildSignals && <VillageProbe signals={buildSignals}/> }
    <Canvas onCreated={({camera})=>{ if (others.length) camera.lookAt(seat==="1" ? 1 : -1,.6,0); }}
      camera={{position:others.length ? [seat==="1" ? 1 : -1,3,8] : [0,2,4],fov:49}}>
      <CrowdProbe/>
      <color attach="background" args={["#b9dce2"]}/>
      <hemisphereLight intensity={2.1}/>
      <directionalLight intensity={1.9} position={[3,6,4]}/>
      <mesh rotation={[-Math.PI/2,0,0]}><planeGeometry args={[45,45]}/><meshStandardMaterial color="#618463"/></mesh>
      {!battle && !!multiplayer.atlasPresence?.crowd?.length && <WildsWalkingCrowd rows={multiplayer.atlasPresence.crowd}
        detailed={multiplayer.fieldPlayers} anchor={position} terrainY={0} />}
      {!battle && multiplayer.fieldPlayers.map(player => <RemoteExplorerAvatar key={player.playerId}
        player={player} localPlayer={position} terrainElevation={0} onSelect={() => multiplayer.selectPlayer(player)}
        actorPosition={[player.x-position.x,0,player.z-position.z]} />)}
      {battle && <WildsFieldDuel key={battle.id} place={() => ({yaw:Math.PI/4,leftY:0,rightY:0})} reducedMotion={false} suspended={false}
        duel={{battle,selfId:multiplayer.selfId,challenge:multiplayer.snapshot?.challenges.find(c=>c.id===battle.challengeId)}}/>}
    </Canvas>
    <WildsMultiplayer multiplayer={multiplayer} interactionEnabled={!battle} battleModalOwned={!!battle}
      dismissSignal={0} modalOwned={!!multiplayer.incomingChallenge} position={position} onRosterOpenChange={setOpen}/>
  </div>;
}

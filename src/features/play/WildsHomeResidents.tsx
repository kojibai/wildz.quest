"use client";
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import type { Group } from "three";
import type { PortableCardAsset } from "./portable-card";
import type { PlayState } from "./game-state";
import { projectCardKaiAppearance } from "./card-kai-appearance";
import { WildsCreatureActor, type WildsCreaturePose } from "./WildsCreatureActor";
import { useWildsEmbodiedSource } from "./WildsEmbodiedAudioContext";
import { createWildsCrewPhysicalSampler, canWildsCrewTravel } from "./wilds-crew-physical-navigation";
import { wildsSiteRuntimeGroundY, type WildsSiteRuntimeProjection } from "./wilds-site-runtime";
import { wildsTerrainElevation } from "./wilds-terrain-authority";
import type { WildsTerrainObstacle } from "./wilds-terrain-obstacles";
import { readWildsCrewCondition } from "./wilds-crew-policy";
import { companionTemperament } from "./companion-collection";
import { wildsFieldForScene } from "./use-wilds-foliage-breeze";
import { homeResidentLane, advanceHomeRoutine, createHomeRoutine } from "./wilds-home-residents";

type Site = { shelterPosition: {x:number;z:number}; cards: readonly PortableCardAsset[]; conditions:PlayState["adventureConditions"] };
export type WildsHomeResidentsInput = Readonly<Site & {day:number; inventory:PlayState["inventory"]}>;
type Scene = {player:{x:number;z:number}; terrainElevation:number; reducedMotion:boolean; suspended:boolean};
const spaceId = "wildz.space.outer.v1";

export function WildsHomeResidents({cards,shelterPosition,conditions,runtime,obstacles,...scene}: Site & Scene & {
  runtime:WildsSiteRuntimeProjection; obstacles:readonly WildsTerrainObstacle[]
}) {
  const {x,z} = shelterPosition;
  const lanes = useMemo(() => {
    if (!cards.length) return [];
    const sample = createWildsCrewPhysicalSampler({runtime,spaceId,obstacles,originX:x,originZ:z});
    const floor = (ax:number,az:number) => wildsSiteRuntimeGroundY(runtime,spaceId,ax,az,wildsTerrainElevation(ax,az));
    return [0,1].map(slot=>homeResidentLane({x,z},slot,sample,floor));
  }, [cards.length,x,z,runtime,obstacles]);
  return <group name="shelter-owned-companions">{cards.map((card,index) => {
    const lane = lanes[index];
    return lane && <Resident key={card.id} card={card} index={index} lane={lane}
      paired={cards.length===2 && !!lanes[1-index]} conditions={conditions} {...scene}/>;
  })}</group>;
}

function Resident({card,index,lane,conditions,player,terrainElevation,reducedMotion,suspended,paired}:Scene & {
  card:PortableCardAsset; index:number; lane: NonNullable<ReturnType<typeof homeResidentLane>>; paired:boolean;
  conditions:PlayState["adventureConditions"]
}) {
  const appearance = useMemo(() => projectCardKaiAppearance(card),[card]);
  const quiet = useMemo(()=>/quiet|patient|gentle|shy|tender/i.test(companionTemperament(card) ?? ""),[card]);
  const condition = useMemo(()=>readWildsCrewCondition(card,conditions),[card,conditions]);
  const recovering = useMemo(()=>!condition || !canWildsCrewTravel(condition) || condition.injuries.length>0 || condition.fatigue>=60,[condition]);
  const root = useRef<Group>(null);
  const routine = useRef(createHomeRoutine());
  const pose = useRef<WildsCreaturePose>("idle");
  const {start,end} = lane;
  useWildsEmbodiedSource(`resident:${card.id}`,()=>({
    id:`resident:${card.id}`,kind:'creature',spaceId,active:!suspended,locomotion:'ground',
    position:{x:start.x+(end.x-start.x)*routine.current.phase,y:start.y+(end.y-start.y)*routine.current.phase,
      z:start.z+(end.z-start.z)*routine.current.phase}
  }));
  useFrame(({clock,scene},dt)=>{
    if (!root.current || suspended || !condition) return;
    const r = routine.current;
    const wet = (wildsFieldForScene(scene)?.weather.precipitation ?? 0) > .22;
    advanceHomeRoutine(r,lane,player,index,clock.elapsedTime,dt,quiet,recovering,wet,reducedMotion,paired);
    root.current.position.set(start.x+(end.x-start.x)*r.phase-player.x,
      start.y+(end.y-start.y)*r.phase-terrainElevation,start.z+(end.z-start.z)*r.phase-player.z);
    root.current.rotation.y = r.yaw;
    pose.current = r.looking ? "curious" : r.resting ? "coil" : "idle";
  },-.4);
  if (!condition) return null;
  return <group ref={root} name={`home-resident-${index+1}`} scale={index===0 ? .62 : .68}>
    <WildsCreatureActor grounded gait={routine} poseRef={pose} injuryCount={condition.injuries.length}
      accent={appearance.palette.accent} anatomy={appearance.anatomy} cadenceMs={appearance.cadenceMs}
      face={appearance.face} familyId={card.manifest.familyId} formId={card.manifest.formId}
      glow={appearance.palette.glow} identityToken={appearance.fingerprint} morphology={appearance.morphology}
      pose="idle" primary={appearance.palette.primary} secondary={appearance.palette.secondary}/>
  </group>;
}

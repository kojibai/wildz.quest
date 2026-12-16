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
import { frameHeight } from "./wilds-addressed-terrain";
import type { WorldPoint } from "./wilds-world-frame";
import type { WildsObstacleIndex, WildsTerrainObstacle } from "./wilds-terrain-obstacles";
import { readWildsCrewCondition } from "./wilds-crew-policy";
import { companionTemperament } from "./companion-collection";
import { wildsFieldForScene } from "./use-wilds-foliage-breeze";
import type { createWildsHomeRotation } from "./wilds-home-rotation";
import { homeQuietHours, homeResidentLane, advanceHomeRoutine, createHomeRoutine, lookAtHomeCompany, type HomeVisit } from "./wilds-home-residents";

type Site = { shelterPosition: WorldPoint; rested?: ReadonlySet<string>; cards: readonly PortableCardAsset[]; conditions:PlayState["adventureConditions"] };
export type WildsHomeResidentsInput = Readonly<Omit<Site, "cards"> & {
  day:number; inventory:PlayState["inventory"]; rotation:ReturnType<typeof createWildsHomeRotation<PortableCardAsset>>;
}>;
type Scene = {visit:HomeVisit; cover?:WildsObstacleIndex; player:{x:number;z:number}; terrainElevation:number; reducedMotion:boolean; suspended:boolean};
const spaceId = "wildz.space.outer.v1";

export function WildsHomeResidents({cards,rested,shelterPosition,conditions,runtime,obstacles,...scene}: Site & Scene & {
  runtime:WildsSiteRuntimeProjection; obstacles:readonly WildsTerrainObstacle[]
}) {
  const {x,z,origin} = shelterPosition;
  const lanes = useMemo(() => {
    if (!cards.length) return [];
    const sample = createWildsCrewPhysicalSampler({runtime,spaceId,obstacles,originX:x,originZ:z});
    const floor = (ax:number,az:number) => wildsSiteRuntimeGroundY(runtime,spaceId,ax,az,frameHeight(ax,az,origin));
    return Array.from({length:cards.length},(_,slot)=>homeResidentLane({x,z},slot,sample,floor));
  }, [cards.length,x,z,origin,runtime,obstacles]);
  return <group name="shelter-owned-companions">{cards.map((card,index) => {
    const lane = lanes[index];
    return lane && <Resident key={`${x}:${z}:${index}:${card.id}`} card={card} index={index} lane={lane}
      familiar={rested?.has(card.id)} paired={cards.length===2 && !!lanes[1-index]} conditions={conditions} {...scene}/>;
  })}</group>;
}

function Resident({visit,cover,card,index,lane,conditions,player,terrainElevation,reducedMotion,suspended,paired,familiar}:Scene & {
  card:PortableCardAsset; index:number; lane: NonNullable<ReturnType<typeof homeResidentLane>>; paired:boolean; familiar?:boolean;
  conditions:PlayState["adventureConditions"]
}) {
  const appearance = useMemo(() => projectCardKaiAppearance(card),[card]);
  const quiet = useMemo(()=>/quiet|patient|gentle|shy|tender/i.test(companionTemperament(card) ?? ""),[card]);
  // A familiar companion settles along its already checked two-way path.
  const favorite = familiar ? (quiet ? .12 : .38) + (appearance.fingerprint.charCodeAt(appearance.fingerprint.length-1) % 23) / 100 : 0;
  const condition = useMemo(()=>readWildsCrewCondition(card,conditions),[card,conditions]);
  const recovering = useMemo(()=>!condition || !canWildsCrewTravel(condition) || condition.injuries.length>0 || condition.fatigue>=60,[condition]);
  const root = useRef<Group>(null);
  const routine = useMemo(() => ({current:createHomeRoutine()}), []);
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
    const field=wildsFieldForScene(scene);
    const wet=(field?.weather.precipitation ?? 0)>.22;
    const night=homeQuietHours(field?.visualPulse ?? 0,index,quiet);
    advanceHomeRoutine(r,lane,player,index,field?.visualSeconds ?? clock.elapsedTime,dt,quiet,recovering,wet,reducedMotion,paired,night,favorite);
    lookAtHomeCompany(visit,index,lane,r,performance.now(),dt,quiet || recovering,reducedMotion,cover);
    const here = visit.residents[index]!;
    root.current.position.set(here.x-player.x, here.y-terrainElevation, here.z-player.z);
    root.current.rotation.y = r.yaw;
    pose.current = r.looking ? "curious" : r.resting ? "coil" : "idle";
  },-.4);
  if (!condition) return null;
  return <group ref={root} name={`home-resident-${index+1}`} scale={index===0 ? .62 : .68}>
    <WildsCreatureActor grounded gait={routine} attentionYaw={routine.current.head} poseRef={pose} injuryCount={condition.injuries.length}
      accent={appearance.palette.accent} anatomy={appearance.anatomy} cadenceMs={appearance.cadenceMs}
      face={appearance.face} familyId={card.manifest.familyId} formId={card.manifest.formId}
      glow={appearance.palette.glow} identityToken={appearance.fingerprint} morphology={appearance.morphology}
      pose="idle" primary={appearance.palette.primary} secondary={appearance.palette.secondary}/>
  </group>;
}

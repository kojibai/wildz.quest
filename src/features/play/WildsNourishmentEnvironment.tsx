'use client';

import { useContext, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { createWildsResidentSelector } from './wilds-resident-livestock';
import { WildsEmbodiedAudioContext } from './WildsEmbodiedAudioContext';
import { readFaunaPosition, type WildsEmbodiedSource } from './wilds-embodied-audio';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { createWildsKaiRuntimeClock } from './wilds-kai-runtime';
import { projectWildsWildAnimalPosition, type WildsWildAnimal } from './wilds-animal-ecology';
import { WildsAnimalHuntEffect } from './WildsAnimalHuntEffect';
import { createWildsHuntAnimationFrame, writeWildsHuntAnimationFrame, type WildsAnimalHuntPresentation, type WildsHuntAnimationFrame } from './wilds-animal-interaction';
import { projectWildsFaunaMotion, type WildsFaunaLifePose } from './wilds-fauna-motion';
import { createFaunaJoints, drawWildsFauna, writeWildsPartMatrix, type WildsFaunaPart } from './wilds-fauna-model';
import { compactWildsPlantBatch, markWildsPlantRange, createWildsNourishmentPlantPlacement, createWildsNourishmentPlantRenderCache, projectWildsFruitAttachments, wildsBerryPosition, WILDS_BERRY_BRANCHES, type WildsNourishmentPlantRenderRow } from './wilds-nourishment-visuals';
import { BERRY_CORE, createWildsFruitTouchRaycast, createWildsPlantBodyRaycast } from './wilds-nourishment-picking';
import { createWildsAppleGeometry, createWildsFoodLeafGeometry, createWildsNourishmentTexture } from './wilds-nourishment-materials';
import type { WildsObstacleIndex, WildsTerrainObstacle } from './wilds-terrain-obstacles';
import { wildsSiteRuntimeGroundY, type WildsSiteRuntimeProjection } from './wilds-site-runtime';
import type { WildsQualityTier } from './wilds-quality-profile';
import type { WildsWorldProjection } from './wilds-world-state';
import type { WildsNourishmentPlantProjection, WildsWildAnimalProjection, WildsOwnedLivestockProjection } from './WildsNourishmentPanel';
import { writeWildsResidentGreeting, type WildsResidentVisit, noticeWildsAnimal, wildsFaunaHearsContact, wildsFaunaSeesActor, wildsFaunaSeesExplorer, writeWildsFaunaAttention, type WildsFaunaAttentionPose, type WildsPresenceMotion } from './wilds-presence-motion';
import { createFaunaExposure, weatherAffectsFauna, writeFaunaWeather } from './wilds-fauna-weather';
import { wildsFieldForScene } from './use-wilds-foliage-breeze';
import { recordWildsPassage, type WildsEnvironmentResponse } from './wilds-environment-response';
import { createFaunaCompany, beginFaunaCompany, noteFaunaMember, finishFaunaCompany, faunaCompanyPose } from './wilds-fauna-company';
import type { CreatureTraffic } from './wilds-creature-traffic';
import { appendWildsFaunaBody } from './wilds-fauna-contact';

export type WildsNourishmentEnvironmentProps = Readonly<{
  interactive?: boolean;
  sceneryCenter?: import("./wilds-terrain-stream").WildsSceneryCenter;
  plants?: readonly WildsNourishmentPlantProjection[];
  animals?: readonly WildsWildAnimalProjection[];
  livestock?: readonly WildsOwnedLivestockProjection[];
  origin: Readonly<{ x: number; y: number; z: number }>;
  kaiUPulse: number;
  spaceId?: string;
  qualityTier?: WildsQualityTier;
  harvestedSources?: WildsWorldProjection['harvestedSources'];
  siteRuntime?: WildsSiteRuntimeProjection;
  compactScenery?: boolean;
  selectedAnimalId?: string | null;
  hunt?: WildsAnimalHuntPresentation | null;
  reducedMotion?: boolean;
  suspended?: boolean;
  presenceMotion?: WildsPresenceMotion;
  crouched?: boolean;
  cover?: WildsObstacleIndex;
  traffic?: CreatureTraffic;
  sleepingBody?: Readonly<{x:number;y:number;z:number}>;
  onGather?: (plant: WildsNourishmentPlantProjection) => void;
  onInspect?: (source: WildsNourishmentPlantProjection | WildsWildAnimalProjection | WildsOwnedLivestockProjection) => void;
  onHunt?: (animal: WildsWildAnimalProjection) => void;
  onCapture?: (animal: WildsWildAnimalProjection) => void;
  onProduce?: (animal: WildsOwnedLivestockProjection) => void;
}>;
const CAPACITY=1536;
const DETAIL={low:{plants:24,animals:6,livestock:3,segments:8,rings:6},medium:{plants:32,animals:10,livestock:4,segments:10,rings:6},high:{plants:48,animals:12,livestock:6,segments:12,rings:8}};
type Shape = WildsFaunaPart | 'apple' | 'berry' | 'leaf';
type Pick = { kind:'plant'; plant:WildsNourishmentPlantProjection } | { kind:'animal'; animal:WildsWildAnimalProjection | WildsOwnedLivestockProjection } | { kind:'hunt' };
type Batch = { mesh:THREE.InstancedMesh | null; count:number; picks:Pick[]; tones:string[]; colorsChanged:boolean; centres?:THREE.Box3; reach?:number };
const SHAPES: Shape[]=['body','limb','berry','apple','leaf'];
const ANIMAL_SHAPES: WildsFaunaPart[]=['body','limb','tip'];
const EMPTY_FAUNA_BODIES: readonly WildsTerrainObstacle[] = [];
function batches(): Record<Shape, Batch> {
  const batch = (): Batch => ({ mesh: null, count: 0, picks: [], tones: [], colorsChanged: false });
  return { body: batch(), limb: batch(), tip: batch(), berry: batch(), apple: batch(), leaf: batch() };
}

/** Static crops and moving fauna use bounded, shared meshes. No state publication per frame. */
export function WildsNourishmentEnvironment(props: WildsNourishmentEnvironmentProps) {
  const quality=props.qualityTier??'medium';
  const audioRegistry=useContext(WildsEmbodiedAudioContext);
  const audioPositions=useRef(new Map<string,WildsEmbodiedSource>());
  const latest=useRef(props);
  const plants=useMemo(batches,[]);
  const animals=useMemo(batches,[]);
  const sceneOrigin=useRef({ ...props.origin });
  const sceneGroup=useRef<THREE.Group>(null);
  const selectionRing=useRef<THREE.Mesh>(null);
  const renderedSelection=useRef(props.selectedAnimalId);
  const renderedHunt=useRef<WildsAnimalHuntPresentation|null|undefined>(undefined);
  const huntFrame=useMemo(createWildsHuntAnimationFrame,[]);
  const huntPick=useMemo<Pick>(()=>({kind:'hunt'}),[]);
  const plantPicks=useRef(new Map<string, Extract<Pick,{kind:'plant'}>>());
  const animalPicks=useRef(new Map<string, Extract<Pick,{kind:'animal'}>>());
  const retainPlantRows=useMemo(createWildsNourishmentPlantRenderCache,[]);
  const retainedSources = useMemo(() => new Set<string>(), []);
  const retainedSlots = useMemo(() => new Map<Shape, number>(), []);
  const renderedPlants=useRef<readonly WildsNourishmentPlantRenderRow[]|null>(null);
  const renderedAnimals=useRef<readonly (WildsWildAnimalProjection|WildsOwnedLivestockProjection)[]>([]);
  const wildResidents = useRef<readonly WildsWildAnimalProjection[]>([]);
  const listening = useRef(new Map<string, {
    x: number; y: number; z: number; atMs: number; startedAt: number; quietSince: number; sampledAt: number; bodyYaw: number; lookYaw: number;
  }>());
  const observedContact = useRef(-Infinity);
  const exposureById = useRef(new Map<string, ReturnType<typeof createFaunaExposure>>());
  const weatherPose = useRef<WildsFaunaAttentionPose | null>(null);
  const company = useMemo(createFaunaCompany, []);
  const witness = useRef({id:"", atMs:-Infinity, x:0, y:0, z:0});
  const visits = useRef(new Map<string, WildsResidentVisit>());
  const nextVisit = useRef({ atMs: 0, index: 0 });
  const nextSight = useRef({ atMs: 0, index: 0 });
  const detourPose = useRef<WildsFaunaLifePose | null>(null);
  const reactionPose = useRef<WildsFaunaAttentionPose | null>(null);
  const sceneData = useMemo(() => ({ presence: props.presenceMotion }), [props.presenceMotion]);
  useEffect(() => () => {
    if (props.presenceMotion) props.presenceMotion.faunaBodies = EMPTY_FAUNA_BODIES;
  }, [props.presenceMotion]);
  const fruitTouchRadii=useRef<number[]>([]);
  const fruitRaycast=useMemo(()=>createWildsFruitTouchRaycast(fruitTouchRadii.current),[]);
  const time=useRef<{observedKai:number;clock:ReturnType<typeof createWildsKaiRuntimeClock>|null;lastDraw:number}>({observedKai:props.kaiUPulse,clock:null,lastDraw:0});
  const color=useMemo(()=>new THREE.Color(),[]);
  const faunaView = useMemo(() => ({
    joints: createFaunaJoints(),
    camera: undefined as THREE.Camera | undefined,
    frustum: new THREE.Frustum(),
    projection: new THREE.Matrix4(),
    bounds: new THREE.Sphere()
  }), []);
  const plantPlacement=useMemo(createWildsNourishmentPlantPlacement,[]);
  const placedPlants = useMemo(() => {
    if (props.spaceId && props.spaceId !== "wildz.space.outer.v1") return [];
    return (props.plants ?? []).slice(0, DETAIL[quality].plants).map(plant =>
      plantPlacement(plant, props.kaiUPulse, props.harvestedSources, props.siteRuntime, props.sceneryCenter));
  }, [props.spaceId, props.sceneryCenter, props.plants, quality, plantPlacement, props.kaiUPulse, props.harvestedSources, props.siteRuntime]);
  const lastPlacement = useRef<typeof placedPlants | null>(null);
  const selectResidents = useMemo(() => createWildsResidentSelector(props.livestock ?? []), [props.livestock]);
  const residentLivestock = selectResidents(props.origin, props.spaceId ?? 'wildz.space.outer.v1', DETAIL[quality].livestock);
  const visibleWild = useMemo(() => !props.spaceId || props.spaceId === 'wildz.space.outer.v1'
    ? (props.animals ?? []).filter(a => a.status === 'wild').slice(0, DETAIL[quality].animals) : [],
    [props.animals, props.spaceId, quality]);
  const visibleAnimals = useMemo(() => [...visibleWild, ...residentLivestock], [visibleWild, residentLivestock]);
  const audioReaders = useMemo(() => new Map<string, () => WildsEmbodiedSource | null>(), []);
  useEffect(() => {
    if (!audioRegistry) return;
    const positions = audioPositions.current;
    for (const [id, read] of audioReaders) {
      if (visibleAnimals.some(animal => animal.animalId === id)) continue;
      if (audioRegistry.get(`fauna:${id}`) === read) audioRegistry.delete(`fauna:${id}`);
      audioReaders.delete(id);
      positions.delete(id);
    }
    for (const { animalId: id } of visibleAnimals) {
      if (audioReaders.has(id)) continue;
      const read = readFaunaPosition.bind(null, positions, id);
      audioReaders.set(id, read);
      audioRegistry.set(`fauna:${id}`, read);
    }
  }, [audioRegistry, audioReaders, visibleAnimals]);
  useEffect(() => () => {
    for (const [id, read] of audioReaders) {
      if (audioRegistry?.get(`fauna:${id}`) === read) audioRegistry.delete(`fauna:${id}`);
    }
    audioReaders.clear();
  }, [audioRegistry, audioReaders]);
  // Only the body tessellation depends on the quality tier. Keep the other
  // buffers, generated textures and linked materials through a tier change.
  const shared=useMemo(()=>{
    const coat=createWildsNourishmentTexture('coat'), fruit=createWildsNourishmentTexture('fruit'), leaf=createWildsNourishmentTexture('leaf');
    // Instance colors do not require a vertex-color attribute. Enabling vertexColors on
    // these uncolored geometries would multiply every instance by a zero attribute.
    return {
      // Keep animal and bush silhouettes. The 27 mm berry skins can use
      // the spare plant batch at 64 triangles apiece, with the fruit finish.
      geometries:{berry:new THREE.SphereGeometry(1,8,5),limb:new THREE.CylinderGeometry(.8,1,1,8),tip:new THREE.ConeGeometry(1,1,8),apple:createWildsAppleGeometry(),leaf:createWildsFoodLeafGeometry()},
      // Both ends terminate inside a leaf, fruit or root. Spend those
      // hidden cap triangles on the two outer whorls of berry foliage.
      stem:new THREE.CylinderGeometry(.8,1,1,8,1,true),
      animalMaterial:new THREE.MeshStandardMaterial({color:'#ffffff',map:coat,roughness:.94}),
      plantMaterial:new THREE.MeshStandardMaterial({color:'#ffffff',map:leaf,roughness:.88,side:THREE.DoubleSide}),
      fruitMaterial:new THREE.MeshStandardMaterial({color:'#ffffff',map:fruit,roughness:.48}), textures:[coat,fruit,leaf]
    };
  },[]);
  const body = useMemo(() => new THREE.SphereGeometry(1, DETAIL[quality].segments, DETAIL[quality].rings), [quality]);
  useEffect(() => () => body.dispose(), [body]);
  const resources = useMemo(() => ({...shared, geometries: {...shared.geometries, body}}), [shared, body]);
  const compactPlantBody = useMemo(() => props.compactScenery ? new THREE.SphereGeometry(1, 7, 4) : null, [props.compactScenery]);
  const renderedPlantBody = useRef(compactPlantBody);
  useEffect(() => () => compactPlantBody?.dispose(), [compactPlantBody]);
  const renderedResources=useRef(resources);
  useEffect(() => () => {
    Object.values(shared.geometries).forEach(g => g.dispose());
    shared.stem.dispose();
    shared.animalMaterial.dispose();
    shared.plantMaterial.dispose();
    shared.fruitMaterial.dispose();
    shared.textures.forEach(t => t.dispose());
  }, [shared]);
  const slope=useMemo(()=>({
    up:new THREE.Vector3(0,1,0), normal:new THREE.Vector3(), rotation:new THREE.Quaternion(),
    transform:new THREE.Matrix4(), part:new THREE.Matrix4(), pivot:new THREE.Vector3(),
  }),[]);
  const write=(collection:Record<Shape,Batch>, shape:Shape, x:number, y:number, z:number, sx:number, sy:number, sz:number, tone:string, pick:Pick, tilt:number, roll:number, sinYaw:number, cosYaw:number, incline?:THREE.Matrix4)=>{
    const batch=collection[shape], mesh=batch.mesh;
    if(!mesh||batch.count>=CAPACITY) return;
    const origin=sceneOrigin.current;
    writeWildsPartMatrix(mesh.instanceMatrix.array as Float32Array,batch.count,x-origin.x,y-origin.y,z-origin.z,
      sx,sy,sz,tilt,roll,sinYaw,cosYaw);
    if(incline){
      const buffer=mesh.instanceMatrix.array as Float32Array, offset=batch.count*16;
      slope.part.fromArray(buffer,offset).premultiply(incline).toArray(buffer,offset);
    }
    if (collection === animals) {
      // Read the final centre after any slope rotation. All three joint
      // primitives fit a sphere of radius sqrt(1.25) before scaling.
      // Keep a small margin for the float32 transform.
      const centres = batch.centres ??= new THREE.Box3();
      if (!batch.count) { centres.makeEmpty(); batch.reach = 0; }
      centres.expandByPoint(slope.pivot.fromArray(mesh.instanceMatrix.array, batch.count*16+12));
      batch.reach = Math.max(batch.reach!, Math.abs(sx), Math.abs(sy), Math.abs(sz));
    }
    if(batch.tones[batch.count]!==tone){mesh.setColorAt(batch.count,color.set(tone));batch.tones[batch.count]=tone;batch.colorsChanged=true;}
    batch.picks[batch.count++]=pick;
  };
  const reset=(collection:Record<Shape,Batch>,shapes:readonly Shape[])=>shapes.forEach(shape=>{collection[shape].count=0;collection[shape].colorsChanged=false;});
  const finish=(collection:Record<Shape,Batch>,shapes:readonly Shape[])=>shapes.forEach(shape=>{
    const batch=collection[shape];batch.picks.length=batch.count;
    if(batch.mesh){
      batch.mesh.count=batch.count;
      // Three treats a dirty attribute with no ranges as a full-buffer
      // upload. Empty herds must clear picking and drawing, but retain the
      // last buffers until the first nonempty prefix is written again.
      if (!batch.count) return;
      batch.mesh.instanceMatrix.clearUpdateRanges();
      batch.mesh.instanceMatrix.addUpdateRange(0,batch.count*16);
      batch.mesh.instanceMatrix.needsUpdate=true;
      // Even with CPU frustum culling disabled Three sorts by sphere
      // centre. A null sphere makes it unpack every joint a second time.
      const sphere = batch.mesh.boundingSphere ??= new THREE.Sphere();
      batch.centres!.getBoundingSphere(sphere);
      sphere.radius += 1.12 * batch.reach!;
      if(batch.colorsChanged&&batch.mesh.instanceColor){
        batch.mesh.instanceColor.clearUpdateRanges();
        batch.mesh.instanceColor.addUpdateRange(0,batch.count*3);
        batch.mesh.instanceColor.needsUpdate=true;
      }
    }
  });
  const drawPlants=(rows:readonly WildsNourishmentPlantRenderRow[])=>{
    // A full batch may have truncated a source. Re-evaluate its complete
    // selection in order when slots become available again.
    if (SHAPES.some(shape => plants[shape].count >= CAPACITY)) retainedSources.clear();
    for (const shape of SHAPES) {
      const count = compactWildsPlantBatch(plants[shape], retainedSources,
        shape === "apple" ? fruitTouchRadii.current : undefined);
      retainedSlots.set(shape, count);
    }
    for(const {plant,groundY:ground,tree:placement} of rows) {
      if (retainedSources.has(plant.sourceId)) continue;
      const pick=plantPicks.current.get(plant.sourceId)!, p=plant.position;
      const add=(shape:Shape,x:number,y:number,z:number,sx:number,sy:number,sz:number,tone:string,tilt=0,heading=0,roll=0)=>write(plants,shape,x,y,z,sx,sy,sz,tone,pick,tilt,roll,Math.sin(heading),Math.cos(heading));
      if(plant.kind==='fruit-tree') {
        if(!placement)continue;
        for(const [index,fruit] of projectWildsFruitAttachments(plant,placement,plant.remaining).entries()) {
          const fp={...fruit.position,y:fruit.position.y+ground-p.y},r=fruit.radius;
          fruitTouchRadii.current[plants.apple.count]=fruit.touchRadius;
          add('apple',fp.x,fp.y,fp.z,r,r,r,index%2?'#bbd05c':'#cf4a32',fruit.fallen?.8:0,index*.8);
          add('limb',fp.x,fp.y+r*.9,fp.z,.009,.045,.009,'#715132',.18);
          add('leaf',fp.x+.025,fp.y+r*1.08,fp.z,.021,.037,.018,'#4e7433',-.6,.6,.8);
        }
      } else if(plant.kind==='berry-bush') {
        add('body',p.x,ground+BERRY_CORE.height,p.z,BERRY_CORE.radius,BERRY_CORE.halfHeight,BERRY_CORE.radius,plant.remaining?'#33582e':'#48583c');
        for (const branch of WILDS_BERRY_BRANCHES) {
          add('limb',p.x+branch.x*.5,ground+branch.y*.5,p.z+branch.z*.5,
            .012,branch.length,.012,'#756244',branch.tilt,branch.yaw);
          for (const leaf of branch.leaves)
            add('leaf',p.x+leaf.x,ground+leaf.y,p.z+leaf.z,leaf.width,leaf.half,.07,leaf.tone,leaf.tilt,leaf.heading);
        }
        for(let item=0;item<plant.remaining;item++) for(let berry=0;berry<3;berry++) {
          const fp=wildsBerryPosition(plant,ground,item,berry);add('berry',fp.x,fp.y,fp.z,.027,.029,.027,'#b94457');
        }
      } else for(let item=0;item<plant.remaining;item++) {
        const x=p.x+(item-.5)*.24;
        add('body',x,ground+.035,p.z,.057,.065,.057,'#c4a675');
        for(let leaf=0;leaf<5;leaf++)add('leaf',x,ground+.14,p.z,.043,.12,.04,leaf%2?'#508e40':'#73a550',.8,leaf*2.399,.2);
      }
    }
    for (const shape of SHAPES) {
      const batch = plants[shape], mesh = batch.mesh;
      batch.picks.length = batch.count;
      if (!mesh) continue;
      const start = retainedSlots.get(shape)!;
      const added = batch.count - start;
      // Preserve ranges from compaction or a previous commit that has not
      // drawn yet. A pure count change needs no GPU write.
      if (added || mesh.count !== batch.count) mesh.boundingSphere = mesh.boundingBox = null;
      mesh.count = batch.count;
      if (added) {
        markWildsPlantRange(mesh.instanceMatrix, start * 16, added * 16);
        mesh.instanceMatrix.needsUpdate = true;
      }
      if (batch.colorsChanged && mesh.instanceColor) {
        if (added) markWildsPlantRange(mesh.instanceColor, start * 3, added * 3);
        mesh.instanceColor.needsUpdate = true;
      }
    }
  };
  const drawAnimals=(kai:number, camera?: THREE.Camera, field?: WildsEnvironmentResponse)=>{
    const weather=field?.weather;
    const current=latest.current,outer=!current.spaceId||current.spaceId==='wildz.space.outer.v1';reset(animals,ANIMAL_SHAPES);
    if (camera) {
      faunaView.camera = camera;
      camera.updateMatrixWorld();
      faunaView.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      faunaView.frustum.setFromProjectionMatrix(faunaView.projection, camera.coordinateSystem);
    }
    const presence = current.suspended ? null : current.presenceMotion;
    const contact = presence?.contact;
    const spaceId = current.spaceId ?? 'wildz.space.outer.v1';
    let bodies: WildsTerrainObstacle[] | undefined;
    const now = time.current.lastDraw;
    const responsive = outer && !current.suspended && !current.reducedMotion;
    const exposed = responsive && weather && weatherAffectsFauna(weather);
    beginFaunaCompany(company,now,responsive);
    const heardNewContact = contact && contact.atMs > observedContact.current;
    if (heardNewContact) observedContact.current = contact.atMs;
    if(selectionRing.current)selectionRing.current.visible=false;
    // The sensed, audible and rendered animal share the same local footing.
    // Never rewrite the admitted anchor or the motion returned by the projector.
    const grounded = (p: {x:number;y:number;z:number}) => {
      if (!current.siteRuntime) return p;
      const y = wildsSiteRuntimeGroundY(current.siteRuntime,spaceId,p.x,p.z,p.y);
      return y === p.y ? p : {x:p.x,y,z:p.z};
    };
    type AnimalPoint = {x:number;y:number;z:number;slopeX?:number;slopeZ?:number;detour?:{heading:number;distance:number;moving:boolean}};
    const drawAnimal=(animal:WildsWildAnimal,p:AnimalPoint,heading:number,gait:number,moving:boolean,grazing:boolean,pose:WildsFaunaLifePose,effect?:WildsHuntAnimationFrame,overridePick?:Pick)=>{
      const pick=overridePick??animalPicks.current.get(animal.animalId),cos=Math.cos(heading),sin=Math.sin(heading);
      if(!pick)return;
      const groundY=p.y;
      if (p.detour) {
        moving=p.detour.moving;
        gait=p.detour.distance/pose.stride*Math.PI*2;
        const visual=detourPose.current ??= {...pose};
        Object.assign(visual,pose,{locomotion:moving ? 1 : 0,footActivity:moving ? 1 : 0});
        pose=visual;
      }
      if (responsive && !effect) {
        const id=animal.animalId;
        const busy=listening.current.has(id) || now-(visits.current.get(id)?.seenAt ?? -Infinity)<1000;
        noteFaunaMember(company,id,animal.species,p,heading,pose.variant,busy);
        if (field && moving) recordWildsPassage(field,id,p,current.origin,pose.locomotion*(animal.species==='meadow-goat'?1:.68));
      }
      if (presence && !effect && (p.x - current.origin.x) ** 2 + (p.z - current.origin.z) ** 2 <= 25) {
        appendWildsFaunaBody(bodies ??= [], animal, p, sin, cos, pose.size);
      }
      if(audioRegistry&&!effect){
        let audio=audioPositions.current.get(animal.animalId);
        if(!audio){audio={id:`fauna:${animal.animalId}`,kind:animal.species==='ground-bird'?'bird':'animal',position:{...p},spaceId:current.spaceId??'wildz.space.outer.v1',active:true,locomotion:'ground'};audioPositions.current.set(animal.animalId,audio);}
        Object.assign(audio.position,p);audio.position.y=groundY;audio.spaceId=current.spaceId??'wildz.space.outer.v1';audio.updatedAt=time.current.lastDraw;
      }
      if (camera && !effect) {
        // Keep head turns, ears, horns and the selection ring inside the bound.
        // Contact, awareness and audio have already been sampled at this pose.
        faunaView.bounds.center.set(p.x - current.origin.x, groundY + .65 * pose.size - current.origin.y, p.z - current.origin.z);
        faunaView.bounds.radius = (animal.species === "meadow-goat" ? 1.15 : .7) * pose.size;
        if (!faunaView.frustum.intersectsSphere(faunaView.bounds)) return;
      }
      if (responsive && !effect) pose=faunaCompanyPose(company,animal.animalId,pose,now);
      if (weather && responsive && !effect) {
        let exposure = exposureById.current.get(animal.animalId);
        if (exposure || exposed) {
          if (!exposure) {
            exposure = createFaunaExposure();
            exposureById.current.set(animal.animalId,exposure);
          }
          const visual = weatherPose.current ??= {...pose};
          Object.assign(visual,pose);
          writeFaunaWeather(exposure, visual, animal.species, heading, p, groundY, weather, current.cover,
            now, listening.current.has(animal.animalId));
          pose = visual;
          if (exposure.load < .001 && now - exposure.shedAt > 675 && !exposed)
            exposureById.current.delete(animal.animalId);
        }
      }
      const size=effect?.scale??1,lean=effect?.lean??0,cosLean=Math.cos(lean),sinLean=Math.sin(lean);
      // Rotate the articulated animal around its feet, in scene-local space.
      // Flat ground retains the direct instance write.
      let incline:THREE.Matrix4|undefined;
      if(p.slopeX || p.slopeZ){
        const origin=sceneOrigin.current;
        const pivot=slope.pivot.set(p.x-origin.x,groundY-origin.y,p.z-origin.z);
        slope.rotation.setFromUnitVectors(slope.up,slope.normal.set(-(p.slopeX??0),1,-(p.slopeZ??0)).normalize());
        incline=slope.transform.makeRotationFromQuaternion(slope.rotation);
        incline.setPosition(slope.normal.copy(pivot).applyQuaternion(slope.rotation).negate().add(pivot));
      }
      const ring=selectionRing.current;
      if(ring&&current.selectedAnimalId===animal.animalId&&!effect){
        ring.visible=true;
        ring.position.set(p.x-sceneOrigin.current.x,groundY-sceneOrigin.current.y+.025,p.z-sceneOrigin.current.z);
        ring.rotation.set(-Math.PI/2,0,0);
        if(incline)ring.quaternion.premultiply(slope.rotation);
        ring.scale.setScalar(animal.species==='meadow-goat'?.55:.32);
      }
      // The muzzle, eyes, horns and ears turn together. Reuse the
      // exact same heading for adjacent parts of the articulated head.
      let partYaw = 0, partSin = sin, partCos = cos;
      drawWildsFauna(animal.species,gait,moving,grazing,(shape,x,y,z,sx,sy,sz,tone,tilt=0,roll=0,yaw=0)=>{
        const localY=(y*cosLean-z*sinLean)*size,localZ=(y*sinLean+z*cosLean)*size,localX=x*size;
        if (yaw !== partYaw) {
          partYaw = yaw;
          partSin = yaw ? Math.sin(heading+yaw) : sin;
          partCos = yaw ? Math.cos(heading+yaw) : cos;
        }
        write(animals,shape,p.x+localX*cos+localZ*sin,groundY+localY+(effect?.lift??0),p.z+localZ*cos-localX*sin,sx*size,sy*size,sz*size,tone,pick,tilt+lean,roll,
          partSin, partCos, incline);
      },pose,faunaView.joints);
    };
    const sightCheck = nextSight.current;
    const sightAnimal = presence && now >= sightCheck.atMs && wildResidents.current.length
      ? wildResidents.current[sightCheck.index % wildResidents.current.length]
      : null;
    if (sightAnimal) { sightCheck.atMs = now + 80; sightCheck.index++; }
    if(outer) for(const animal of wildResidents.current) {
      const motion = projectWildsWildAnimalPosition(animal, kai);
      const goal = grounded(motion.position);
      const point: AnimalPoint | null = current.traffic && current.siteRuntime
        ? current.traffic.animal(animal,goal,motion.pose.size,now,current.siteRuntime,spaceId,current.cover,current.sleepingBody,motion) : goal;
      if (!point) continue;
      let heading = point.detour?.heading ?? motion.heading;
      const heard = heardNewContact && wildsFaunaHearsContact(contact, point, animal.species, spaceId, now);
      const saw = animal === sightAnimal && wildsFaunaSeesExplorer(point, heading, current.origin, Boolean(current.crouched), current.cover);
      const companion = presence?.companion;
      const sawCompanion = !heard && !saw && animal === sightAnimal && companion?.spaceId === spaceId && now - companion.atMs < 250
        && wildsFaunaSeesActor(point, heading, companion, .48, 4.4, current.cover);
      const source = heard ? contact : saw ? current.origin : sawCompanion ? companion : null;
      // A second animal may notice its neighbour raise its head. Use the
      // current rotating sight sample and never relay a reaction twice.
      const neighbour = witness.current;
      const social = !source && animal === sightAnimal && animal.animalId !== neighbour.id
        && now - neighbour.atMs > 150 && now - neighbour.atMs < 1350
        && wildsFaunaSeesActor(point, heading, neighbour, .44, 4.2, current.cover);
      const cue = source ?? (social ? neighbour : null);
      if (presence && cue) {
        const prior = listening.current.get(animal.animalId);
        if (prior) {
          prior.x = cue.x; prior.y = cue.y; prior.z = cue.z; prior.atMs = now;
        } else listening.current.set(animal.animalId, {
          x: cue.x, y: cue.y, z: cue.z, atMs: now, startedAt: now, quietSince: now, sampledAt: now, bodyYaw: 0, lookYaw: 0
        });
      }
      if (presence && source) {
        if (now - neighbour.atMs > 1350) {
          neighbour.id = animal.animalId;
          neighbour.x = point.x; neighbour.y = point.y; neighbour.z = point.z;
          neighbour.atMs = now;
        }
        noticeWildsAnimal(presence.attention, animal.animalId, animal.species, point, current.origin, spaceId, now);
      } else if (presence && presence.attention.animalId === animal.animalId && now - presence.attention.atMs < 1450) {
        // Track the same moving resident without claiming a fresh encounter.
        const focus = presence.attention;
        focus.x = point.x; focus.y = point.y; focus.z = point.z;
      }
      let pose = motion.pose;
      let gait = motion.gait;
      const reaction = listening.current.get(animal.animalId);
      if (reaction && presence) {
        const age = now - reaction.atMs;
        if (age >= 1_450) listening.current.delete(animal.animalId);
        else {
          const attentionPose = reactionPose.current ??= { ...motion.pose };
          Object.assign(attentionPose, motion.pose);
          if (!current.crouched || heard) reaction.quietSince = now;
          const turnTarget = writeWildsFaunaAttention(attentionPose, reaction, point, heading, now - reaction.startedAt, 1_450 - age, Boolean(current.reducedMotion), now - reaction.quietSince);
          const lookTarget = attentionPose.headYaw - motion.pose.headYaw + turnTarget;
          const elapsed = Math.min(50, now - reaction.sampledAt);
          const turnStep = THREE.MathUtils.clamp(turnTarget - reaction.bodyYaw, -.0038 * elapsed, .0038 * elapsed);
          const pivot = Math.min(.45, Math.abs(turnStep) * 8);
          if (pivot > (attentionPose.footActivity ?? 0)) {
            attentionPose.footActivity = pivot;
            gait = (now - reaction.startedAt) * .018;
          }
          reaction.sampledAt = now;
          reaction.bodyYaw += turnStep;
          reaction.lookYaw += THREE.MathUtils.clamp(lookTarget - reaction.lookYaw, -.008 * elapsed, .008 * elapsed);
          attentionPose.headYaw = motion.pose.headYaw + reaction.lookYaw - reaction.bodyYaw;
          heading += reaction.bodyYaw;
          pose = attentionPose;
        }
      }
      drawAnimal(animal,point,heading,gait,motion.moving,motion.grazing,pose);
    }
    // Stagger sight tests across the visible farm. A resident that has
    // already greeted the explorer rests until they leave the immediate area.
    const check = nextVisit.current;
    const visitor = presence && !current.reducedMotion && residentLivestock.length && now >= check.atMs
      ? residentLivestock[check.index % residentLivestock.length] : null;
    if (visitor) { check.atMs = now + 100; check.index++; }
    for(const animal of residentLivestock) {
      const motion = projectWildsFaunaMotion(animal.animalId,animal.species,kai,.35);
      const goal = grounded({x:animal.position.x+motion.offset.x,y:animal.position.y,z:animal.position.z+motion.offset.z});
      const point: AnimalPoint | null = current.traffic && current.siteRuntime
        ? current.traffic.animal(animal,goal,motion.pose.size,now,current.siteRuntime,spaceId,current.cover,current.sleepingBody,motion) : goal;
      if (!point) continue;
      const heading = point.detour?.heading ?? motion.heading;
      let pose = motion.pose;
      if (presence && !current.reducedMotion) {
        let visit = visits.current.get(animal.animalId);
        const dx = point.x - current.origin.x, dz = point.z - current.origin.z;
        if (dx*dx + dz*dz > 36 || Math.abs(point.y - current.origin.y) > 3) {
          // A return is only recognized within this resident's current
          // visible session. Leaving the farm drops the record below.
          if (visit && !visit.away && now-visit.seenAt>3000) visit.away=true;
        } else if (!visit || visit.away || now - visit.startedAt < 2150) {
          if (visitor === animal && wildsFaunaSeesExplorer(point,heading,current.origin,Boolean(current.crouched),current.cover)) {
            if (!visit || visit.away) {
              visit = {startedAt:now,seenAt:now,x:current.origin.x,z:current.origin.z, familiar:!!visit};
              visits.current.set(animal.animalId,visit);
            } else {
              visit.seenAt = now; visit.x = current.origin.x; visit.z = current.origin.z;
            }
          }
          if (visit && now - visit.seenAt < 1000) {
            const visual = reactionPose.current ??= {...pose};
            Object.assign(visual,pose);
            writeWildsResidentGreeting(visual,visit,point,heading,animal.species,now,Boolean(current.crouched));
            pose = visual;
          }
        }
      }
      drawAnimal(animal,point,heading,motion.gait,motion.moving,motion.grazing,pose);
    }
    if (responsive) finishFaunaCompany(company,now,current.cover);
    if(current.hunt&&current.hunt.spaceId===(current.spaceId??'wildz.space.outer.v1')){
      writeWildsHuntAnimationFrame(huntFrame,performance.now()-current.hunt.startedAtMs,current.reducedMotion);
      if(huntFrame.active)drawAnimal(current.hunt.animal,grounded(current.hunt.position),current.hunt.heading,current.hunt.gait,false,false,current.hunt.pose,huntFrame,huntPick);
    }
    if (current.presenceMotion) current.presenceMotion.faunaBodies = bodies ?? EMPTY_FAUNA_BODIES;
    finish(animals,ANIMAL_SHAPES);
  };
  useLayoutEffect(()=>{
    if (props.presenceMotion && (props.suspended || props.spaceId !== latest.current.spaceId)) {
      props.presenceMotion.faunaBodies = EMPTY_FAUNA_BODIES;
    }
    latest.current=props;
    const resourcesChanged=renderedResources.current!==resources;
    if (renderedPlantBody.current !== compactPlantBody) {
      renderedPlantBody.current = compactPlantBody;
      renderedPlants.current = null;
      plants.body.tones = [];
      plants.berry.tones = [];
    }
    const originChanged=Math.abs(sceneOrigin.current.x-props.origin.x)>128
      ||Math.abs(sceneOrigin.current.y-props.origin.y)>128||Math.abs(sceneOrigin.current.z-props.origin.z)>128;
    if(originChanged){sceneOrigin.current={...props.origin};sceneGroup.current?.position.set(0,0,0);renderedPlants.current=null;}
    if(resourcesChanged){
      renderedResources.current=resources;renderedPlants.current=null;
      for (const shape of SHAPES) plants[shape].tones=[];
      for (const shape of ANIMAL_SHAPES) animals[shape].tones=[];
    }
    const now=performance.now();
    let clock=time.current.clock;
    const clockChanged=!clock||time.current.observedKai!==props.kaiUPulse;
    if(clockChanged) {
      const floor=clock?.read(now)??props.kaiUPulse;
      clock=createWildsKaiRuntimeClock({baselineUPulse:props.kaiUPulse,baselineElapsedMs:now,floorUPulse:floor});
      time.current={observedKai:props.kaiUPulse,clock,lastDraw:now};
    }
    const outer=!props.spaceId||props.spaceId==='wildz.space.outer.v1';
    if (lastPlacement.current !== placedPlants || !renderedPlants.current) {
      const picks = new Map<string, Extract<Pick,{kind:'plant'}>>();
      for (const {plant} of placedPlants) {
        const pick = plantPicks.current.get(plant.sourceId) ?? {kind:'plant' as const, plant};
        pick.plant = plant;
        picks.set(plant.sourceId, pick);
      }
      plantPicks.current = picks;
      lastPlacement.current = placedPlants;
      const rows = retainPlantRows(placedPlants, retainedSources);
      if (!renderedPlants.current) retainedSources.clear();
      if (renderedPlants.current !== rows) { renderedPlants.current = rows; drawPlants(rows); }
    }
    wildResidents.current = visibleWild;
    // Distance sorting can change every step. A permutation leaves all
    // hit targets valid and must not reset the herd or redraw every joint.
    const animalChanged = visibleAnimals.length !== renderedAnimals.current.length
      || visibleAnimals.some(animal => animalPicks.current.get(animal.animalId)?.animal.species !== animal.species);
    if (animalChanged) {
      beginFaunaCompany(company,now,false);
      const nextAnimalPicks=new Map<string, Extract<Pick,{kind:'animal'}>>();
      for(const animal of visibleAnimals) nextAnimalPicks.set(animal.animalId, animalPicks.current.get(animal.animalId) ?? {kind:'animal', animal});
      animalPicks.current=nextAnimalPicks;
    }
    for (const animal of visibleAnimals) animalPicks.current.get(animal.animalId)!.animal=animal;
    if (!outer || props.suspended || props.reducedMotion) beginFaunaCompany(company,now,false);
    for (const id of visits.current.keys()) {
      if (props.suspended || props.reducedMotion || !residentLivestock.some(animal => animal.animalId === id)) visits.current.delete(id);
    }
    for (const id of listening.current.keys()) if (!outer || props.suspended || !animalPicks.current.has(id)) listening.current.delete(id);
    for (const id of exposureById.current.keys()) if (!outer || props.suspended || !animalPicks.current.has(id)) exposureById.current.delete(id);
    if (!outer || props.suspended || !animalPicks.current.has(witness.current.id)) witness.current.atMs = -Infinity;
    const focus = props.presenceMotion?.attention;
    if (focus && (!outer || props.suspended || !animalPicks.current.has(focus.animalId))) {
      focus.atMs = focus.startedAt = -Infinity;
      focus.animalId = "";
    }
    renderedAnimals.current=visibleAnimals;
    const presentationChanged=renderedHunt.current!==props.hunt||renderedSelection.current!==props.selectedAnimalId;
    renderedHunt.current=props.hunt;renderedSelection.current=props.selectedAnimalId;
    // The next frame draws continuous motion at the latest coordinates. Draw
    // immediately when picking, visibility, or the actual mounted batch changes.
    if (animalChanged || resourcesChanged || originChanged || presentationChanged) {
      time.current.lastDraw = now;
      // Match the active frame's frustum during immediate placement.
      // Otherwise an uncropped commit dirties colors for offscreen animals
      // just before the next frame compacts those same slots again.
      drawAnimals(clock!.read(now), faunaView.camera);
    }
  });
  useFrame(({ camera, scene })=>{
    const now=performance.now();
    if(!time.current.clock||(!renderedAnimals.current.length&&!latest.current.hunt))return;
    time.current.lastDraw=now;
    drawAnimals(time.current.clock.read(now), camera, scene ? wildsFieldForScene(scene) : undefined);
  });
  // A step changes the batch transforms and pick records, not the meshes.
  // Keep Fiber's refs and event registrations attached until the actual
  // resources or interaction mode change. Read the current slot at click time.
  const interactive = props.interactive !== false;
  const bindings = useMemo(() => {
    const bodyRaycast = createWildsPlantBodyRaycast(slot => {
      const pick = plants.body.picks[slot];
      return pick?.kind === 'plant' && pick.plant.kind === 'berry-bush';
    });
    function activate(event: ThreeEvent<MouseEvent>, batch: Batch, shape: Shape) {
      if (event.instanceId === undefined || latest.current.interactive === false) return;
      const pick = batch.picks[event.instanceId];
      if (!pick) return;
      event.stopPropagation();
      if (pick.kind === 'hunt') return;
      const { onInspect, onGather } = latest.current;
      if (pick.kind === 'animal') {
        onInspect?.(pick.animal);
        return;
      }
      const { plant } = pick;
      if (onGather && (shape === 'apple' || plant.kind === 'berry-bush') && plant.remaining && plant.distance <= 8) onGather(plant);
      else if (onInspect) onInspect(plant);
      else if (plant.canGather) onGather?.(plant);
    }

    const plantMeshes = SHAPES.map(shape => {
      const batch = plants[shape];
      const geometry = (shape === 'body' || shape === 'berry') && compactPlantBody ? compactPlantBody
        : shape === 'limb' ? resources.stem : resources.geometries[shape];
      const material = shape === 'apple' || shape === 'berry' ? resources.fruitMaterial : resources.plantMaterial;
      return <instancedMesh key={`plant-${shape}`} name={`nourishment-plants-${shape}`}
        ref={mesh => { batch.mesh = mesh; }} args={[geometry, material, CAPACITY]}
        raycast={shape === 'apple' ? fruitRaycast : shape === 'body' ? bodyRaycast : undefined} frustumCulled={false}
        userData={{nourishment:true}} castShadow receiveShadow
        onClick={interactive ? event => activate(event, batch, shape) : undefined} />;
    });
    const animalMeshes = ANIMAL_SHAPES.map(shape => {
      const batch = animals[shape];
      return <instancedMesh key={`animal-${shape}`} name={`landscape-fauna-${shape}`}
        ref={mesh => { batch.mesh = mesh; mesh?.instanceMatrix.setUsage(THREE.DynamicDrawUsage); }}
        args={[resources.geometries[shape], resources.animalMaterial, CAPACITY]} frustumCulled={false}
        userData={{nourishment:true}} castShadow receiveShadow
        onClick={interactive ? event => activate(event, batch, shape) : undefined} />;
    });
    const ring = <mesh ref={selectionRing} name="selected-landscape-animal" visible={false} rotation={[-Math.PI/2,0,0]} raycast={()=>{}}>
      <torusGeometry args={[1,.027,6,28]} /><meshBasicMaterial color="#dfebae" transparent opacity={.72} depthWrite={false} />
    </mesh>;
    return { plantMeshes, animalMeshes, ring };
  }, [animals, compactPlantBody, fruitRaycast, interactive, plants, resources]);
  return <group ref={sceneGroup} name="wilds-nourishment-landscape"
    userData={sceneData}
    position={[sceneOrigin.current.x-props.origin.x,sceneOrigin.current.y-props.origin.y,sceneOrigin.current.z-props.origin.z]}>
    {bindings.plantMeshes}
    {bindings.animalMeshes}
    {bindings.ring}
    {props.hunt?<WildsAnimalHuntEffect hunt={props.hunt} origin={sceneOrigin} reducedMotion={props.reducedMotion??false} siteRuntime={props.siteRuntime}/>:null}
  </group>;
}

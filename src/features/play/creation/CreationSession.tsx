'use client';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject, type MutableRefObject } from 'react';
import { createPortal } from 'react-dom';
import { createFarmLayoutDefinition, type FarmLayoutOptions } from './farm-layout';
import { isFloorPlanPrompt } from './floor-plan';
import { creationShelterStarterPrompt } from './starter-prompt';
import { CreationPlacementControls } from './CreationPlacementControls';
import type { PortableCardAsset } from '../portable-card';
import type { WildsInput, PlayState } from '../game-state';
import type { WildsMaterialLotV1 } from '../wilds-steward-construction';
import { creationCrew } from './capabilities';
import { useCreationConversation } from './use-creation-conversation';
import type { CreationPose } from './types';
import type { CreationCommitResult, CreationDefinition, CreationInstanceRef } from './types';
import type { CreationCompileContext, CreationPlan } from './compiler';
import type { CreationPlannerPort } from './planner';
import type { CreationProposalSource } from './proposal-work';
import { createCreationProposalClient } from './proposal-worker-client';
import { createCreationPreview, type CreationPreview } from './preview';
import { WildsCreationPanel,type CreationPanelObject } from './WildsCreationPanel';
import {createGearDefinition,type CreationGearPreset} from './equipment-presets';
import styles from './creation.module.css';
import type {CreationObjectLibraryInput} from './library-session';
import type { CreationDraftObject } from './draft';
export type CreationSessionProps={onBuildStart?:()=>void;starterPrompt?:string;onGatherHay?:()=>void;validatePlacement?:(plan:CreationPlan,definition?:CreationDefinition)=>string|null;newPlacementPose?:()=>CreationPose;onSaveObject?:(instanceId:string)=>Promise<void>;displayName?:string;objectLibrary?:CreationObjectLibraryInput;classes?:Record<string,string>;objects?:readonly CreationPanelObject[];ownerId:string;spaceId:string;cards:readonly PortableCardAsset[];conditions:PlayState['adventureConditions'];lots:readonly WildsMaterialLotV1[];context:CreationCompileContext;cardAdmissions:CreationProposalSource["cardAdmissions"];onPreview:(preview:CreationPreview|null)=>void;onClose:()=>void;onManualBuild:()=>void;planner?:CreationPlannerPort;recover?:(operationId:string,plan:CreationPlan)=>Promise<CreationCommitResult>;commit?:(definition:CreationDefinition,plan:CreationPlan,workerIds:readonly string[],selected?:CreationInstanceRef|null,context?:CreationCompileContext)=>Promise<CreationCommitResult>;placementRef?:MutableRefObject<((position:CreationPose['position'])=>void)|null>;headingRef?:RefObject<number>;onPlacementModeChange?:(active:boolean)=>void;onMovementInput?:(input:WildsInput,immediate?:boolean)=>void};
type CreationWorldDraftReader = (ref: CreationInstanceRef) => Promise<CreationDraftObject | null>;
const subscribeToClient=()=>()=>{};
const clientSnapshot=()=>true;
const serverSnapshot=()=>false;
function CreationSession(input:CreationSessionProps & { readWorldDraft?: CreationWorldDraftReader }){
 const mounted=useSyncExternalStore(subscribeToClient,clientSnapshot,serverSnapshot);
 const defaultHeading=useRef(0);
 const [gathering,setGathering]=useState(false);
 const crew=useMemo(()=>creationCrew(input.cards,input.conditions),[input.cards,input.conditions]);
 const proposalClient=useRef<ReturnType<typeof createCreationProposalClient>|null>(null);
 const planner=useMemo<CreationPlannerPort>(()=>({propose(request,signal,onDraft){
  if(input.planner && !isFloorPlanPrompt(request.message))return input.planner.propose(request,signal);
  const client=proposalClient.current||(proposalClient.current=createCreationProposalClient());return client.propose(request,{cards:input.cards,cardAdmissions:input.cardAdmissions,lots:input.lots,allowLocalOnUnavailable:true},signal,onDraft);}}),[input.planner,input.cards,input.cardAdmissions,input.lots]);
 useEffect(()=>()=>{proposalClient.current?.close();proposalClient.current=null;},[]);
 const library=input.objectLibrary;
 const readWorldDraft = input.readWorldDraft;
 const restoreObject = useCallback(async (ref: CreationInstanceRef) => {
  const worldObject = await readWorldDraft?.(ref);
  if (worldObject) return worldObject;
  if (!library || library.scope.actorId !== input.ownerId) return null;
  const entry = await library.port.read(library.scope, ref.instanceId);
  if (entry?.status !== 'owned' || !entry.artifact) return null;
  const { instances: [instance], definitions } = entry.artifact.payload.checkpoint;
  const definition = definitions.find(candidate => candidate.digest === instance.definitionDigest);
  return definition ? { definition, instance, custodyOwnerId: library.scope.actorId } : null;
 }, [library, input.ownerId, readWorldDraft]);
 const starterPrompt=useMemo(()=>input.starterPrompt??creationShelterStarterPrompt({displayName:input.displayName,pose:input.context.pose}),[input.starterPrompt,input.displayName,input.context.pose]);
 const conversation=useCreationConversation({validatePlacement:input.validatePlacement,starterPrompt,ownerId:input.ownerId,spaceId:input.spaceId,crew,context:input.context,planner,restoreObject,recover:input.recover,commit:input.commit?async (plan,definition,workerIds,selected,context)=>input.commit!(definition,plan,workerIds,selected,context):undefined});
 const place=conversation.change;
 const yaw=conversation.state.placement.yaw;
 const saving=conversation.state.status==='committing'||conversation.state.status==='recovering';
 const placed=conversation.state.status==='idle'&&Boolean(conversation.state.instance);
 const placementActive=conversation.state.minimized&&!placed&&!gathering&&Boolean(conversation.state.definition);
 useLayoutEffect(()=>{
  const ref=input.placementRef;
  if(!ref||!placementActive||saving)return;
  ref.current=position=>place({type:'placement',pose:{position,yaw}});
  return ()=>{ref.current=null;};
 },[input.placementRef,place,yaw,placementActive,saving]);
 const counts=useMemo(()=>input.lots.reduce<Record<string,number>>((counts,lot)=>{counts[lot.kind]=(counts[lot.kind]||0)+lot.quantity;return counts;},{hay:0,timber:0,stone:0}),[input.lots]);
 const prepareFarm=(options:FarmLayoutOptions)=>{
  try {
   const definition=createFarmLayoutDefinition({creatorId:input.ownerId,seed:`farm:${crypto.randomUUID()}`,options});
   const selected=crew.pick(conversation.state.workerIds).filter(w=>w.ready).map(w=>w.assetId);
   conversation.change({type:'selection',definition,pose:input.newPlacementPose?.()??input.context.pose,workerIds:selected.length?selected:crew.ready(1).map(worker=>worker.assetId),budget:counts});
  }catch(error){conversation.change({type:'blocked',reason:error instanceof Error?error.message:'This farm layout could not be prepared.'});}
 };
 const prepareGear=(kind:CreationGearPreset)=>{
  const definition=createGearDefinition({creatorId:input.ownerId,seed:`gear:${crypto.randomUUID()}`,kind});
  const selected=crew.pick(conversation.state.workerIds).filter(w=>w.ready).map(w=>w.assetId);
  conversation.change({type:'selection',definition,pose:input.newPlacementPose?.()??input.context.pose,workerIds:selected.length?selected:crew.ready(1).map(worker=>worker.assetId),budget:counts});
 };
 const change=conversation.change,onPreview=input.onPreview,opened=useRef(false);
 useEffect(()=>{if(!opened.current){opened.current=true;change({type:'open'});}},[change]);
 useLayoutEffect(()=>{onPreview(conversation.state.plan?createCreationPreview(conversation.state.plan,conversation.state.placement,conversation.state.definition??undefined,saving):conversation.pendingPreview);},[conversation.pendingPreview,conversation.state.plan,conversation.state.placement,conversation.state.definition,saving,onPreview]);
 useEffect(()=>()=>onPreview(null),[onPreview]);
 const placementStatus=saving?'saving'
   :conversation.state.status==='planning'?'checking':'ready';
 const onPlacementModeChange=input.onPlacementModeChange;
 useEffect(()=>{onPlacementModeChange?.(placementActive);return ()=>onPlacementModeChange?.(false);},[placementActive,onPlacementModeChange]);
 const buildNow = () => {
  if (!conversation.canBuild) return;
  input.onBuildStart?.();
  void conversation.build();
 };
 return mounted?createPortal(<><WildsCreationPanel gathering={gathering} onCreateGear={prepareGear} onGatherHay={input.onGatherHay?()=>{setGathering(true);input.onGatherHay?.();}:undefined} onCreateFarm={prepareFarm} onSaveObject={input.onSaveObject} objectLibrary={input.objectLibrary} objects={input.objects} state={conversation.state} crew={crew} cards={input.cards} materialCounts={counts} onChange={event=>{
   if(event.type==='draft' && event.text.trim() && !input.planner)(proposalClient.current??=createCreationProposalClient()).warm();
   if(event.type==='minimize')setGathering(false);change(event);}} onAsk={message=>void conversation.ask(message)} onBuild={buildNow} onClose={()=>{change({type:'close'});input.onClose();}} onManualBuild={input.onManualBuild} canBuild={conversation.canBuild} classes={input.classes||styles}/>{placementActive?<CreationPlacementControls pose={conversation.state.placement} headingRef={input.headingRef||defaultHeading} onMovementInput={input.onMovementInput} onPlace={buildNow} onMove={(pose,continuous)=>change({type:'placement',pose,continuous})} canBuild={conversation.canBuild} status={placementStatus} reason={conversation.state.reason}/>:null}</>,document.body):null;
}

export default memo(CreationSession);

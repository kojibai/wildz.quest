'use client';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { initialCreationConversation, reduceCreationConversation,type CreationConversationState } from './conversation';
import { planCreation, type CreationPlannerPort } from './planner';
import {compileCreationPreview,creationQuote} from './preview-budget';
import {groundCreationCompileContext} from './ground-placement';
import { createCreationPreview, type CreationPreview } from './preview';
import { parseCreationDefinition } from './definition';
import { applyCreationPatch } from './patch';
import { createCreationWorkerClient } from './worker-client';
import {creationCompileContextForConversation,restoreCreationDraft,type CreationDraftObject} from './draft';
import {creationCompileEnvironmentHead} from './compile-environment';
import {constructionProofDigest} from '../wilds-construction-project';
import {creationGoalKey,encodeCreationGoal,reopenCreationGoal} from './saved-goal';
import { fitCreationCrew, creationSkillHint } from './crew-fit';
import { combineCreationTechniques, type CreationCrew, type CreationWorker } from './capabilities';
import { yieldWildzForeground } from '../../../lib/performance/wildz-foreground-yield';
import type { CreationCompileContext, CreationDraftGeometry, CreationPlan } from './compiler';
import type { CreationCommitResult, CreationDefinition, CreationInstanceRef } from './types';
function rememberAdmittedGoal(state:CreationConversationState,instance:CreationInstanceRef){
 if(!state.targetDefinition||state.targetDefinition.digest===state.definition?.digest)return;
 try{const scope={ownerId:state.ownerId,spaceId:state.spaceId},ref={kind:'instance' as const,id:instance.instanceId};localStorage.setItem(creationGoalKey(scope,ref),encodeCreationGoal(scope,ref,state.targetDefinition));}catch{/* The phase-definition goal was saved before admission and remains a fallback. */}
}
export function useCreationConversation(input:{validatePlacement?:(plan:CreationPlan,definition?:CreationDefinition)=>string|null;starterPrompt?:string;draftChannel?:'atlas';ownerId:string;spaceId:string;workers?:readonly CreationWorker[];crew?:CreationCrew;context:CreationCompileContext;planner:CreationPlannerPort;restoreObject?:(ref:CreationInstanceRef)=>Promise<CreationDraftObject|null>;recover?:(operationId:string,plan:CreationPlan)=>Promise<CreationCommitResult>;commit?:(plan:CreationPlan,definition:CreationDefinition,workerIds:readonly string[],selected?:CreationInstanceRef|null,context?:CreationCompileContext)=>Promise<CreationCommitResult>}) {
 const [state,dispatch]=useReducer(reduceCreationConversation,undefined,()=>initialCreationConversation(input.ownerId,input.spaceId,input.context.pose));
 const [pendingDraft,setPendingDraft]=useState<{id:string;head:string;budget:string;preview:CreationPreview}|null>(null);
 const workerRef=useRef<ReturnType<typeof createCreationWorkerClient>|null>(null);
 const getClient=useCallback(()=>workerRef.current||(workerRef.current=createCreationWorkerClient()),[]);
 const crew=useMemo(()=>input.crew ?? {
   specialist:(skill:string)=>(input.workers??[]).find(worker=>worker.ready&&worker.techniques.includes(skill)),
   pick:(ids:readonly string[])=>(input.workers??[]).filter(w=>ids.includes(w.assetId)),
   ready:(limit:number)=>(input.workers??[]).filter(w=>w.ready).slice(0,limit)
 },[input.crew,input.workers]);
 const readHead=useMemo(()=>{
   let head:string|undefined;
   return ()=>head??=creationCompileEnvironmentHead(input.context);
 },[input.context]);
 const environmentHead=state.definition || state.requestId ? readHead() : null;
 const compiledEnvironmentRef=useRef<string|null>(null),compiledMaterialRef=useRef<string|null>(null);
 const materialFence=JSON.stringify(input.context.budget);
 const environment={ownerId:input.ownerId,spaceId:input.spaceId,get head(){return readHead();},budget:materialFence};
 const environmentRef=useRef(environment);environmentRef.current=environment;
 const active=useRef<{id:string;abort:AbortController}|null>(null),stateRef=useRef(state);stateRef.current=state;
 const commitInFlight=useRef(false);
 const recoveryRef=useRef(input.recover);recoveryRef.current=input.recover;
 useEffect(()=>{
  if(state.status!=='recovering'||!state.operationId||!state.plan||!input.recover)return;
  const operationId=state.operationId,plan=state.plan,ownerId=state.ownerId,spaceId=state.spaceId;
  let cancelled=false,timer:ReturnType<typeof setTimeout>|undefined;
  const check=async()=>{
   try{
    const result=await recoveryRef.current?.(operationId,plan);
    if(cancelled||environmentRef.current.ownerId!==ownerId||environmentRef.current.spaceId!==spaceId)return;
    if(result?.status==='admitted'){rememberAdmittedGoal(stateRef.current,result.instance);dispatch({type:'admitted',instance:result.instance});return;}
    if(result?.status==='rejected'){dispatch({type:'blocked',reason:result.reason});return;}
   }catch{/* Keep the same admitted operation reserved while its read-only lookup recovers. */}
   if(!cancelled)timer=setTimeout(()=>void check(),2000);
  };
  void check();return()=>{cancelled=true;if(timer)clearTimeout(timer);};
 },[state.status,state.operationId,state.plan,state.ownerId,state.spaceId,input.recover]);
 const validatePlacement=input.validatePlacement;
 const placementReason=useMemo(()=>state.status==='preview'&&state.plan?validatePlacement?.(state.plan,state.definition??undefined)||null:null,[state.status,state.plan,state.definition,validatePlacement]);
 useEffect(()=>{if(placementReason)dispatch({type:'blocked',requestId:state.requestId||undefined,reason:placementReason});},[placementReason,state.requestId]);
 const cancel=useCallback(()=>{const r=active.current;if(r){r.abort.abort();workerRef.current?.cancel(r.id);workerRef.current?.cancel(r.id+':draft');setPendingDraft(null);active.current=null;}},[]);
 const fence=useMemo(()=>crew.pick(state.workerIds).map(w=>[w.assetId,w.head,w.ready,w.techniques]),[crew,state.workerIds]);
 const workerFence=JSON.stringify(fence);
 // The reducer already invalidates explicit changes of selection. Only
 // cancel a request on an external change to the same selected workers,
 // scope, budget or an environment that was actually in use.
 const prior=useRef({ids:state.workerIds,workerFence,environmentHead,materialFence,owner:input.ownerId,space:input.spaceId});
 useEffect(()=>{
   const prev=prior.current;
   prior.current={ids:state.workerIds,workerFence,environmentHead,materialFence,owner:input.ownerId,space:input.spaceId};
   if (prev.owner===input.ownerId && prev.space===input.spaceId && prev.materialFence===materialFence &&
       (prev.ids!==state.workerIds || prev.workerFence===workerFence) &&
       (prev.environmentHead===null || environmentHead===null || prev.environmentHead===environmentHead)) return;
   cancel();compiledEnvironmentRef.current=null;
   dispatch({type:'environment',ownerId:input.ownerId,spaceId:input.spaceId});dispatch({type:'invalidate'});
 },[input.ownerId,input.spaceId,state.workerIds,workerFence,materialFence,environmentHead,cancel]);
 useEffect(()=>()=>{cancel();workerRef.current?.close();workerRef.current=null;},[cancel]);
 const [loadedKey,setLoadedKey]=useState<string|null>(null);
 const [draftGeometry,setDraftGeometry]=useState<{definitionDigest:string;geometry:CreationDraftGeometry}|null>(null);
 const atlasDraft=input.draftChannel==='atlas';
 const storageKey=`wildz:creation-draft:v1:${input.ownerId}:${input.spaceId}${atlasDraft?':atlas':''}`;
 const restoreObject=input.restoreObject;
 const restoreSetupRef=useRef({crew,budget:input.context.budget});restoreSetupRef.current={crew,budget:input.context.budget};
 const starterPromptRef=useRef(input.starterPrompt);starterPromptRef.current=input.starterPrompt;
 useEffect(()=>{let cancelled=false;setLoadedKey(null);void (async()=>{let raw:string|null=null;try{raw=localStorage.getItem(storageKey);if(raw===null){
    if(!cancelled){
     if(starterPromptRef.current){
      dispatch({type:'starter',text:starterPromptRef.current});
      const ready=restoreSetupRef.current.crew.specialist("assembly");
      if(ready)dispatch({type:'workers',ids:[ready.assetId]});
     }
     setLoadedKey(storageKey);
    }
    return;
   }const restored=await restoreCreationDraft(raw,{ownerId:input.ownerId,spaceId:input.spaceId},restoreObject);if(cancelled)return;dispatch({type:'draft',text:restored.draft});if(restored.status==='ready'){const setup=restoreSetupRef.current;dispatch({type:'workers',ids:setup.crew.pick(restored.workerIds).filter(w=>w.ready).map(w=>w.assetId)});dispatch({type:'budget',mode:restored.budgetMode,budget:Object.fromEntries(Object.entries(restored.budget).map(([kind,amount])=>[kind,Math.min(amount,setup.budget[kind]||0)]))});if(restored.placement&&!atlasDraft)dispatch({type:'placement',pose:restored.placement});if(restored.selected){const object=restored.selected;dispatch({type:'selection',definition:object.definition,pose:object.instance.pose,instance:{instanceId:object.instance.instanceId,head:object.instance.head,definitionDigest:object.definition.digest}});}if(restored.definition){dispatch({type:'request',requestId:'restore'});dispatch({type:'proposal',requestId:'restore',definition:restored.definition,reply:'Saved creation draft restored.'});dispatch({type:'invalidate'});}if(restored.targetDefinition)dispatch({type:'target',definition:restored.targetDefinition});setLoadedKey(storageKey);}else{try{localStorage.setItem(storageKey+':recovery:'+constructionProofDigest(raw).slice(7),raw);setLoadedKey(storageKey);}catch{/* Preserve the original if recovery storage is unavailable. */}dispatch({type:'blocked',reason:restored.reason});}}catch{if(!cancelled)dispatch({type:'blocked',reason:'Saved draft could not be reopened. Its original is retained.'});}})();return()=>{cancelled=true;};},[storageKey,input.ownerId,input.spaceId,restoreObject,atlasDraft]);
 useEffect(()=>{if(loadedKey!==storageKey||state.ownerId!==input.ownerId||state.spaceId!==input.spaceId)return;try{localStorage.setItem(storageKey,JSON.stringify({ownerId:state.ownerId,spaceId:state.spaceId,draft:state.draft,definition:atlasDraft&&state.instance?null:state.definition,targetDefinition:state.targetDefinition,instance:atlasDraft?null:state.instance,workerIds:state.workerIds,budget:state.budget,budgetMode:state.budgetMode,placement:state.placement}));}catch{}},[state.ownerId,state.spaceId,state.draft,state.definition,state.targetDefinition,state.instance,state.workerIds,state.budget,state.budgetMode,state.placement,storageKey,input.ownerId,input.spaceId,loadedKey,atlasDraft]);
 const change=useCallback((event:Parameters<typeof dispatch>[0])=>{
  if(event.type==='draft' && event.text.trim())getClient().warm();
  if(['workers','budget','placement','selection','phase','full-design','close'].includes(event.type))cancel();
  const before=stateRef.current;let current=reduceCreationConversation(before,event);dispatch(event);
  if(event.type==='selection'&&event.instance&&event.definition&&current!==before){
   try{const scope={ownerId:input.ownerId,spaceId:input.spaceId},refs=[{kind:'instance' as const,id:event.instance.instanceId},{kind:'definition' as const,id:event.definition.digest}];
    const goal=refs.map(ref=>reopenCreationGoal(localStorage.getItem(creationGoalKey(scope,ref)),scope,ref,event.definition!)).find(Boolean);
    if(goal&&goal.digest!==current.definition?.digest){const target={type:'target' as const,definition:goal};current=reduceCreationConversation(current,target);dispatch(target);const full={type:'full-design' as const};current=reduceCreationConversation(current,full);dispatch(full);}
   }catch{/* The proof-backed section still opens if local design hints are unavailable. */}
  }
  if(current===before||!current.definition||!['workers','budget','placement','selection','phase','full-design'].includes(event.type)||['committing','recovering'].includes(current.status))return;
  compiledEnvironmentRef.current=null;
  const ids=current.workerIds;
  const workers=event.type==='placement'||event.type==='budget' ? crew.pick(ids)
    : fitCreationCrew(crew,ids,current.definition,current.selectedDefinition??undefined);
  if(workers.length!==ids.length||workers.some(worker=>!ids.includes(worker.assetId)))
    dispatch({type:'workers',ids:workers.map(worker=>worker.assetId)});
  const pose=event.type==='placement'?event.pose:current.placement,budget=event.type==='budget'?event.budget:current.budget;
  if(!workers.length||workers.some(worker=>!worker.ready)){
    dispatch({type:'blocked',reason:crew.pick(ids).find(w=>!w.ready)?.reasons[0]||creationSkillHint('assembly')});return;
  }
  const head=readHead(),id=crypto.randomUUID(),abort=new AbortController();active.current={id,abort};dispatch({type:'compile-request',requestId:id});
  const compileContext={...creationCompileContextForConversation(current,input.context),pose,budget,techniques:combineCreationTechniques(workers)};
  const currentRequest=()=>active.current?.id===id&&!abort.signal.aborted&&environmentRef.current.head===head&&environmentRef.current.budget===JSON.stringify(input.context.budget);
  const run=()=>{
   if(event.type==='phase'||current.targetDefinition&&current.targetDefinition.digest!==current.definition!.digest){
    const budget=current.budgetMode==='automatic'?input.context.budget:Object.fromEntries(Object.entries(current.budget).map(([kind,amount])=>[kind,Math.min(amount,input.context.budget[kind]||0)]));
    void getClient().phase(id,current.targetDefinition||current.definition!,{...compileContext,budget},current.budgetMode).then(phase=>{if(!currentRequest())return;if(phase.status==='ready'){compiledEnvironmentRef.current=head;compiledMaterialRef.current=JSON.stringify(input.context.budget);dispatch({type:'phase-ready',requestId:id,phase});}else dispatch({type:'blocked',requestId:id,reason:phase.blockers.map(b=>b.message).join(' ')});}).catch(error=>{if(currentRequest())dispatch({type:'blocked',requestId:id,reason:error instanceof Error?error.message:'This section could not be prepared. The full design stays saved.'});});return;
   }
   void compileCreationPreview({definition:current.definition!,context:compileContext,owned:input.context.budget,mode:current.budgetMode,current:currentRequest,bindAutomaticBudget:getClient().bindsAutomaticBudget,compile:(definition,context,options)=>getClient().compile(id,definition,context,atlasDraft,options.bindAutomaticBudget)}).then(preview=>{if(!preview)return;const {result,budget}=preview,quote=creationQuote(result);if(quote)dispatch({type:'quote',requestId:id,quote,budget});if(result.status==='ready'){compiledEnvironmentRef.current=head;compiledMaterialRef.current=JSON.stringify(input.context.budget);dispatch({type:'compiled',requestId:id,plan:result.plan});}else {if(atlasDraft)setDraftGeometry(result.draftGeometry?{definitionDigest:current.definition!.digest,geometry:result.draftGeometry}:null);dispatch({type:'blocked',requestId:id,reason:result.blockers.map(b=>b.message).join(' ')});}}).catch(error=>{if(active.current?.id===id&&!abort.signal.aborted)dispatch({type:'blocked',requestId:id,reason:error instanceof Error?error.message:'This placement could not be prepared. Try moving it.'});});
  };
  if(event.type==='placement'&&event.continuous){const timer=setTimeout(()=>{if(!abort.signal.aborted)run();},48);abort.signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});}else run();
 },[cancel,getClient,input.ownerId,input.spaceId,input.context,crew,readHead,atlasDraft]);
 const automaticCompileKey=useRef<string|null>(null);
 useEffect(()=>{
  if(loadedKey!==storageKey||state.status!=='idle'||!state.definition
    ||state.instance&&state.selectedDefinition?.digest===state.definition.digest)return;
  const key=constructionProofDigest({definition:state.definition.digest,placement:state.placement,budget:state.budget,workers:state.workerIds,instance:state.instance,environmentHead,fence,materialFence});
  if(automaticCompileKey.current===key)return;
  automaticCompileKey.current=key;
  change(state.targetDefinition&&state.targetDefinition.digest!==state.definition.digest?{type:'phase'}:{type:'workers',ids:state.workerIds});
 },[loadedKey,storageKey,state.status,state.definition,state.targetDefinition,state.workerIds,state.budget,state.budgetMode,state.placement,state.instance,state.selectedDefinition,environmentHead,fence,materialFence,change]);
 const ask=useCallback(async(planPrompt?:string)=>{
  const saved=stateRef.current;
  if(planPrompt && saved.instance)return;
  const current=planPrompt?{...saved,draft:planPrompt,definition:null,targetDefinition:null}:saved;if(current.ownerId!==input.ownerId||current.spaceId!==input.spaceId||!current.draft.trim()||['planning','committing','recovering'].includes(current.status))return;
  if(planPrompt)dispatch({type:"draft",text:planPrompt});
  cancel();const head=readHead(),id=crypto.randomUUID(),abort=new AbortController();active.current={id,abort};dispatch({type:'request',requestId:id});
  const workers=fitCreationCrew(crew,current.workerIds);
  if(!workers.length){dispatch({type:'blocked',requestId:id,reason:creationSkillHint('assembly')});return;}
  const context={...creationCompileContextForConversation(current,input.context),pose:current.placement,budget:current.budgetMode==='automatic'?input.context.budget:current.budget,techniques:combineCreationTechniques(workers)};
  // Starter and restored prompts can be submitted without a draft change.
  // Start the compiler alongside the planner, without issuing a compile job.
  getClient().warm();
  const selected=current.targetDefinition||current.definition;
  const valid=()=>active.current?.id===id&&!abort.signal.aborted&&environmentRef.current.head===head&&environmentRef.current.budget===materialFence;
  const compile=(definition:CreationDefinition,techniques:readonly string[],job:string)=>compileCreationPreview({
   definition,context:{...context,techniques},owned:input.context.budget,mode:current.budgetMode,current:valid,
   bindAutomaticBudget:getClient().bindsAutomaticBudget,
   compile:(value,site,options)=>getClient().compile(job,value,site,atlasDraft,options.bindAutomaticBudget)
  });
  const fit=(definition:CreationDefinition)=>fitCreationCrew(crew,workers.map(worker=>worker.assetId),definition,current.selectedDefinition??undefined);
  let early:{digest:string;techniques:string;work:ReturnType<typeof compile>}|undefined,waiting=true;
  // Never put a speculative plan into the conversation, storage or controls.
  // Only the authenticated result can advance the normal proposal state.
  const onDraft=(draft:CreationDefinition)=>{
   if(!waiting||early||!valid())return;
   try{
    const definition=parseCreationDefinition(draft);
    if(definition.creatorId!==input.ownerId)return;
    const techniques=combineCreationTechniques(fit(definition));
    const work=compile(definition,techniques,id+':draft').catch(()=>null);
    early={digest:definition.digest,techniques:JSON.stringify(techniques),work};
    void work.then(value=>{
     if(waiting&&valid()&&value?.result.status==='ready'){
      setPendingDraft({id,head,budget:materialFence,preview:createCreationPreview(value.result.plan,current.placement,definition)});
     }
    });
   }catch{ /* The final result follows the ordinary validation path. */ }
  };
  const result=await planCreation({requestId:id,actorId:input.ownerId,message:current.draft,selected,workers,context},input.planner,abort.signal,selected||atlasDraft?undefined:onDraft);
  waiting=false;
  if(active.current?.id!==id||abort.signal.aborted||environmentRef.current.head!==head)return;
  if(result.status!=='proposed'){if(early)getClient().cancel(id+':draft');setPendingDraft(null);dispatch({type:'blocked',requestId:id,reason:result.reason});return;}
  try {const definition='definition' in result.proposal?result.proposal.definition:(current.targetDefinition||current.definition)?applyCreationPatch((current.targetDefinition||current.definition)!,result.proposal.patch):null;if(!definition)throw Error('Select a creation before editing it.');const builders=fit(definition);
   const techniques=combineCreationTechniques(builders);
   const matched=early && early.digest===definition.digest && early.techniques===JSON.stringify(techniques);
   if(early&&!matched){setPendingDraft(null);getClient().cancel(id+':draft');}
   dispatch({type:'proposal',requestId:id,definition,workerIds:builders.map(worker=>worker.assetId),reply:result.proposal.reply});
   const prepared=matched?await early!.work:null;
   if(!valid())return;
   const preview=prepared??await compile(definition,techniques,id);
   if(!preview||!valid())return;
   setPendingDraft(null);
   const compiled=preview.result,quote=creationQuote(compiled);if(quote)dispatch({type:'quote',requestId:id,quote,budget:preview.budget});
   if(compiled.status==='ready'){compiledEnvironmentRef.current=head;compiledMaterialRef.current=JSON.stringify(input.context.budget);dispatch({type:'compiled',requestId:id,plan:compiled.plan});}else {if(atlasDraft)setDraftGeometry(compiled.draftGeometry?{definitionDigest:definition.digest,geometry:compiled.draftGeometry}:null);dispatch({type:'blocked',requestId:id,reason:compiled.blockers.map(b=>b.message).join(' ')});}
  }catch(error){dispatch({type:'blocked',requestId:id,reason:error instanceof Error?error.message:'Could not preview this draft.'});}
 },[cancel,input,getClient,crew,readHead,atlasDraft,materialFence]);
 const build=useCallback(async()=>{
  const current=stateRef.current, environment=environmentRef.current;
  if(commitInFlight.current||current.status!=='preview'||!current.plan||!current.definition
    ||current.ownerId!==environment.ownerId||current.spaceId!==environment.spaceId
    ||compiledMaterialRef.current!==environment.budget||compiledEnvironmentRef.current!==environment.head)return;
  if(!input.commit){dispatch({type:'blocked',reason:'Live construction is awaiting authenticated world admission. Your preview is saved.'});return;}
  // Retain the plan for visible preview and recovery, while fencing duplicate confirmation.
  compiledEnvironmentRef.current=null;
  commitInFlight.current=true;
  dispatch({type:'commit',minimize:atlasDraft?undefined:true});
  const sameScope=()=>environmentRef.current.ownerId===current.ownerId&&environmentRef.current.spaceId===current.spaceId;
  try{
   // Let the pending placement reach the screen before compiling or touching custody.
   await yieldWildzForeground();
   if(!sameScope())return;
   if(environmentRef.current.budget!==environment.budget||environmentRef.current.head!==environment.head){
    dispatch({type:'blocked',reason:'The site or materials changed. Check this placement and try again.'});return;
   }
   const placementFailure=input.validatePlacement?.(current.plan,current.definition);
   if(placementFailure){dispatch({type:'blocked',reason:placementFailure});return;}
   if(current.targetDefinition&&current.targetDefinition.digest!==current.definition.digest){
    try{
     const scope={ownerId:current.ownerId,spaceId:current.spaceId};
     const refs=[{kind:'definition' as const,id:current.definition.digest},...(current.instance?[{kind:'instance' as const,id:current.instance.instanceId}]:[])];
     for(const ref of refs)localStorage.setItem(creationGoalKey(scope,ref),encodeCreationGoal(scope,ref,current.targetDefinition));
    }catch{
     dispatch({type:'blocked',reason:'The full design could not be saved locally. Free some browser storage before building a section; no materials have been spent.'});
     return;
    }
   }
   const workers=crew.pick(current.workerIds);
   const context=groundCreationCompileContext(current.definition,{
    ...creationCompileContextForConversation(current,input.context),pose:current.placement,budget:current.budget,techniques:combineCreationTechniques(workers)
   });
   const result=await input.commit(current.plan,current.definition,current.workerIds,current.instance,context);
   if(!sameScope())return;
   if(result.status==='admitted'){
    rememberAdmittedGoal(current,result.instance);
    dispatch({type:'admitted',instance:result.instance});
   }else if(result.status==='unknown')dispatch({type:'unknown',operationId:result.operationId});
   else dispatch({type:'blocked',reason:result.reason});
  }catch{
   if(sameScope())dispatch({type:'unknown',operationId:current.plan.digest});
  }finally{commitInFlight.current=false;}
 },[input,crew,atlasDraft]);
 const pendingPreview=state.status==='planning'&&pendingDraft&&pendingDraft.id===state.requestId&&pendingDraft.head===environmentHead&&pendingDraft.budget===materialFence
  ?pendingDraft.preview:null;
 return {state,change,ask,build,pendingPreview,canBuild:Boolean(input.commit)&&!placementReason&&state.status==='preview'&&environmentHead!==null&&compiledEnvironmentRef.current===environmentHead&&compiledMaterialRef.current===materialFence,cancel,
  draftReady:loadedKey===storageKey, draftGeometry:draftGeometry?.definitionDigest===state.definition?.digest?draftGeometry?.geometry:undefined};
}

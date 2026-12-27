import { compactCreationPlannerRequest, CreationPlannerBlockedError, type CreationPlannerRequest, type CreationPlannerResult } from './planner';
import { selectCreationProposalEvidence, type CreationProposalSource } from './proposal-work';
export type CreationProposalWorkerPort={onmessage:((event:{data:{requestId:string;interim?:boolean;result:CreationPlannerResult}})=>void)|null;onerror:((event:{preventDefault?():void})=>void)|null;postMessage(message:unknown):void;terminate():void};
const cancelled=()=>Object.assign(Error('Creation proposal cancelled. Your draft is saved.'),{name:'AbortError'});

/** One idle worker per open editor. Typing warms the module without sending a
 * draft or evidence. In-flight jobs remain individually cancellable. */
export function createCreationProposalClient(factory?:()=>CreationProposalWorkerPort){
 let closed=false;
 let idle:CreationProposalWorkerPort|null=null;
 const spawn=()=>factory?factory():new Worker(new URL('./proposal-worker.ts',import.meta.url),{type:'module'}) as unknown as CreationProposalWorkerPort;
 const pending=new Map<string,{worker:CreationProposalWorkerPort;reject(error:Error):void;cleanup(reuse?:boolean):void}>();
 return {
  warm(){
   if(closed||idle||pending.size)return;
   try{idle=spawn();}catch{return;} // Submit retries and reports any failure.
   const warming=idle;
   warming.onerror=event=>{
    event.preventDefault?.();
    if(idle===warming){idle=null;warming.terminate();}
   };
  },
  propose(request:CreationPlannerRequest,evidence:CreationProposalSource,signal:AbortSignal,onDraft?:(draft:import('./types').CreationDefinition)=>void):Promise<unknown>{
   if(closed||signal.aborted)return Promise.reject(cancelled());
   if(pending.has(request.requestId))return Promise.reject(Error('Duplicate creation proposal request.'));
   const compact=compactCreationPlannerRequest(request),selected=selectCreationProposalEvidence(compact,evidence);
   return new Promise((resolve,reject)=>{
    let worker:CreationProposalWorkerPort;
    try{worker=idle??spawn();idle=null;}
    catch{reject(Error('Creation worker unavailable. Your draft is saved.'));return;}
    const finish=(error?:Error,result?:unknown)=>{
     if(pending.get(request.requestId)?.worker!==worker)return;
     pending.get(request.requestId)!.cleanup(!error);
     if(error)reject(error);else resolve(result);
    };
    const abort=()=>finish(cancelled());
    const timer=setTimeout(()=>finish(Error('Creation proposal took too long. Your draft is saved.')),20000);
    const cleanup=(reuse=false)=>{pending.delete(request.requestId);clearTimeout(timer);signal.removeEventListener('abort',abort);worker.onmessage=null;worker.onerror=null;
     if(reuse&&!closed&&!idle)idle=worker;else worker.terminate();};
    pending.set(request.requestId,{worker,reject,cleanup});
    worker.onmessage=({data})=>{
     if(!data||data.requestId!==request.requestId)return;
     if(signal.aborted){finish(cancelled());return;}
     const result=data.result;
     if(data.interim){
       if(pending.get(request.requestId)?.worker===worker && !compact.selected && result?.status==='proposed'
         && result.proposal.requestId===compact.requestId && 'definition' in result.proposal
         && result.proposal.definition.creatorId===compact.actorId)onDraft?.(result.proposal.definition);
       return;
     }
     if(result?.status==='proposed')finish(undefined,result.proposal);
     else finish(result?.status==='blocked'?new CreationPlannerBlockedError(result.reason):Error(result?.reason||'Creation proposal unavailable.'));
    };
    worker.onerror=event=>{event.preventDefault?.();finish(Error('Creation worker failed. Your draft is saved.'));};
    signal.addEventListener('abort',abort,{once:true});
    if(signal.aborted){abort();return;}
    try{worker.postMessage({requestId:compact.requestId,request:compact,evidence:selected,...(onDraft?{previewWhilePending:true}:{})});}catch{finish(Error('Creation worker could not accept this draft.'));}
   });
  },
  close(){closed=true;idle?.terminate();idle=null;for(const task of [...pending.values()]){task.cleanup();task.reject(cancelled());}}
 };
}

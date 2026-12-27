import {projectCreationPhysical} from './projection';
import type {CreationInstance} from './instance';
import type {CreationDefinition} from './types';
import {verifyCreationPlan,type CreationPlan} from './compiler';

type Request = {kind:'preview-bytes';plan:CreationPlan}
  | {kind?:undefined;requestId:string;instance:CreationInstance;definition:CreationDefinition;plan:CreationPlan};
const scope=self as unknown as {onmessage:((event:MessageEvent<Request>)=>void)|null;postMessage(message:unknown,transfer:Transferable[]):void};
scope.onmessage=({data})=>{
  if(data.kind==='preview-bytes'){
    // Populates only the compiler's private byte comparison cache. Rejects,
    // stale drafts and canceled placements publish nothing. No instance here.
    verifyCreationPlan(data.plan);
    return;
  }
  try {
    const projection=projectCreationPhysical(data.instance,data.definition,data.plan);
    scope.postMessage({requestId:data.requestId,projection},projection.chunks.flatMap(c=>[c.positions.buffer,c.normals.buffer]) as ArrayBuffer[]);
  } catch(error) {
    scope.postMessage({requestId:data.requestId,error:error instanceof Error?error.message:'creation_projection_failed'},[]);
  }
};

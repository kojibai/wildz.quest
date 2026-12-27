import {validOrigin} from "../wilds-world-frame";
import {canonicalPortableCardJson, sha256PortableBasis} from '../portable-card';
import { creationSkillHint } from './crew-fit';
import {mergeCreationMaterialBuffers} from './material-buffers';
import { creationRegionIds } from './index';
import { constructionProofDigest } from '../wilds-construction-project';
import { assertCreationData, parseCreationDefinition } from './definition';
import { CREATION_BEHAVIORS, CREATION_MATERIALS, CREATION_PAGE_SIZE } from './registry';
import { deriveCreationGeometry, overlapsCreationSolids, type CreationSolid, type CreationSurface, type CreationConnection, type CreationBounds } from './geometry';
import type { CreationDefinition, CreationPose, CreationResourceBudget, CreationPoint, CreationInstanceRef } from './types';
export type CreationPhysicalChunk = Readonly<{ chunkId:string; head:string; instanceId?:string; terrain:readonly CreationPoint[]; solids:readonly CreationSolid[]; walkable:readonly CreationSurface[]; portals:readonly CreationConnection[] }>;
export type CreationEvolutionBasis = CreationInstanceRef & Readonly<{definition:CreationDefinition}>;
export type CreationCompileContext = Readonly<{ evolution?:Omit<CreationEvolutionBasis,'definitionDigest'>; worldId:string; spaceId:string; pose:CreationPose; sourceHead:string; budget:CreationResourceBudget; techniques:readonly string[]; physical:readonly CreationPhysicalChunk[]; quality:'low'|'medium'|'high' }>;
export type CreationChunk = Readonly<{ id:string; region:{x:number;z:number}; bounds:CreationBounds; nodeIds:readonly string[]; solids:readonly CreationSolid[]; walkable:readonly CreationSurface[]; interiors:readonly CreationBounds[]; connections:readonly CreationConnection[]; positions:Float32Array; normals:Float32Array; materials:readonly {start:number;count:number;material:string}[] }>;
export type CreationPlan = Readonly<{ evolution?:CreationInstanceRef; schema:'wildz.creation-plan.v1'; definitionDigest:string; contextDigest:string; sourceHead:string; worldId:string; spaceId:string; pose:CreationPose; requiredResources:CreationResourceBudget; requiredWork:number; nodeWork:readonly Readonly<{nodeId:string;techniques:readonly string[];work:number}>[]; requiredTechniques:readonly string[]; stages:readonly (readonly string[])[]; chunks:readonly CreationChunk[]; digest:string }>;
export type CreationBlocker = Readonly<{code:string;nodeId:string|null;message:string}>;
export type CreationResourceQuote=Readonly<{definitionDigest:string;requiredResources:CreationResourceBudget;requiredWork:number}>;
export type CreationDraftGeometry = Readonly<Pick<CreationPlan, 'pose' | 'chunks'>>;
export type CreationCompileResult = {status:'ready';plan:CreationPlan}|{status:'blocked';blockers:readonly CreationBlocker[];quote?:CreationResourceQuote;draftGeometry?:CreationDraftGeometry};
// Repeated verification after the worker must still read every coordinate.
// Retain one small private copy. Compare the complete canonical metadata and
// numeric buffers before reusing a digest. Never key this by a claimed head.
type MeshCopy = {positions: Float32Array; normals: Float32Array};
let lastMesh: { metadata: string; buffers: MeshCopy[]; digest: string } | undefined;

function sameNumbers(source: Float32Array, copy: Float32Array) {
 if (source.length !== copy.length) return false;
 for (let i=0;i<source.length;i++) if (source[i] !== copy[i]) return false;
 return true;
}
function meshNumbers(source: Float32Array) {
 const values = new Array<number>(source.length);
 for(let i=0;i<source.length;i++) {
   if(!Number.isFinite(source[i]))throw Error('creation_nonfinite_vertex');
   values[i]=source[i];
 }
 return values;
}
function creationPlanDigest(basis: Omit<CreationPlan,'digest'|'chunks'>, chunks: CreationPlan['chunks']) {
 const fields=chunks.map(c=>({id:c.id,bounds:c.bounds,nodeIds:c.nodeIds,solids:c.solids,walkable:c.walkable,
   interiors:c.interiors,connections:c.connections,materials:c.materials,region:c.region}));
 const bytes=chunks.reduce((sum,c)=>sum+c.positions.byteLength+c.normals.byteLength,0);
 const metadata=typeof self!=='undefined' && bytes<=196608 && chunks.length<=16
   ? canonicalPortableCardJson({...basis,chunks:fields}) : undefined;
 const prior=lastMesh;
 if(prior && metadata===prior.metadata && chunks.length===prior.buffers.length &&
    chunks.every((c,i)=>sameNumbers(c.positions,prior.buffers[i].positions)&&sameNumbers(c.normals,prior.buffers[i].normals))) {
   return prior.digest;
 }
 const full=fields.map((field,i)=>({...field,positions:meshNumbers(chunks[i].positions),normals:meshNumbers(chunks[i].normals)}));
 const digest=sha256PortableBasis(canonicalPortableCardJson({...basis,chunks:full}));
 if(metadata && metadata.length<=65536){
   // Copy the exact numbers just hashed, even for caller-owned or shared views.
   lastMesh={metadata,digest,buffers:full.map(c=>({positions:new Float32Array(c.positions),normals:new Float32Array(c.normals)}))};
 }
 return digest;
}

export function compileCreation(input:CreationDefinition, context:CreationCompileContext, options?:{includeDraftGeometry?:boolean;bindAutomaticBudget?:boolean}):CreationCompileResult {
 const blockers:CreationBlocker[]=[];
 const block=(code:string,message:string,nodeId:string|null=null)=>blockers.push({code,message,nodeId});
 try {
  const definition=parseCreationDefinition(input); assertCreationData(context);
  if (!context.worldId||!context.spaceId||!/^sha256:[a-f0-9]{64}$/.test(context.sourceHead)||!context.pose||(context.pose.position.origin !== undefined && !validOrigin(context.pose.position.origin))||![context.pose.position.x,context.pose.position.y,context.pose.position.z,context.pose.yaw].every(Number.isFinite)||!Array.isArray(context.techniques)||!Array.isArray(context.physical)||context.physical.some(c=>!/^sha256:[a-f0-9]{64}$/.test(c.head))||Object.values(context.budget).some(n=>!Number.isSafeInteger(n)||n<0)) throw new Error('creation_context_invalid');
  const previous=context.evolution?parseCreationDefinition(context.evolution.definition):null;
  if(previous&&(!context.evolution?.instanceId||!/^sha256:[a-f0-9]{64}$/.test(context.evolution.head)||previous.creatorId!==definition.creatorId||previous.seed!==definition.seed||constructionProofDigest(previous.assets)!==constructionProofDigest(definition.assets)||previous.nodes.some(n=>!definition.nodes.some(next=>next.id===n.id))))throw Error('creation_evolution_basis_or_removal_unavailable');
  const previousNodes=new Map(previous?.nodes.map(n=>[n.id,n])||[]),changed=new Set(definition.nodes.filter(n=>!previousNodes.has(n.id)||constructionProofDigest(previousNodes.get(n.id))!==constructionProofDigest(n)).map(n=>n.id));
  if(previous&&!changed.size)throw Error('creation_evolution_unchanged');
  const costs:Record<string,number>={},techniques=new Set<string>(),chunks:CreationChunk[]=[],groups=new Map<string,typeof definition.nodes[number][]>(); let work=0;const rawWork=new Map<string,number>();
  const poses=new Map<string,CreationPose>(),byId=new Map(definition.nodes.map(n=>[n.id,n]));
  const poseFor=(id:string):CreationPose=>{const old=poses.get(id);if(old)return old;const n=byId.get(id)!;const p=n.parentId?poseFor(n.parentId):context.pose,c=Math.cos(p.yaw),s=Math.sin(p.yaw),v=n.pose.position;const result={position:{x:p.position.x+v.x*c+v.z*s,y:p.position.y+v.y,z:p.position.z-v.x*s+v.z*c},yaw:p.yaw+n.pose.yaw};poses.set(id,result);return result;};
  for (const n of definition.nodes) {
   const material=CREATION_MATERIALS[n.material];if(!material){block('material',`Material ${n.material} is not registered.`,n.id);continue;}if(changed.has(n.id))techniques.add(material.technique);
   for (const b of n.behaviors) {const law=CREATION_BEHAVIORS[b.id];if(!law||law.version!==b.version)block('behavior',`The ${b.id} behavior has no qualified law.`,n.id);else if(changed.has(n.id))techniques.add(law.technique);}
   const p=poseFor(n.id),key=`${Math.floor(p.position.x/32)}:${Math.floor(p.position.z/32)}`,group=groups.get(key)||[];group.push(n);groups.set(key,group);
  }
  const maximumPageVertices=2730;
  for(const [regionKey,nodes] of groups){
   let page=0,pageNodes:string[]=[],solids:CreationSolid[]=[],walkable:CreationSurface[]=[],interiors:CreationBounds[]=[],connections:CreationConnection[]=[],positions:number[]=[],normals:number[]=[],materials:{start:number;count:number;material:string}[]=[];
   const flush=()=>{if(!pageNodes.length)return;const [x,z]=regionKey.split(':').map(Number),bounds={min:{x:Infinity,y:Infinity,z:Infinity},max:{x:-Infinity,y:-Infinity,z:-Infinity}};
    for(let i=0;i<positions.length;i+=3){
     const x=positions[i],y=positions[i+1],z=positions[i+2];
     bounds.min.x=Math.min(bounds.min.x,x);bounds.max.x=Math.max(bounds.max.x,x);
     bounds.min.y=Math.min(bounds.min.y,y);bounds.max.y=Math.max(bounds.max.y,y);
     bounds.min.z=Math.min(bounds.min.z,z);bounds.max.z=Math.max(bounds.max.z,z);
    }
    try {
     // A render page must also fit the physical discovery index before it can be quoted as ready.
     creationRegionIds(bounds);
     chunks.push({id:`${definition.digest}:${regionKey}:${page++}`,region:{x,z},bounds,nodeIds:pageNodes,solids,walkable,interiors,connections,...mergeCreationMaterialBuffers(positions,normals,materials)});
    } catch(error) { block('region',error instanceof Error?error.message:'Invalid chunk region coverage'); }
    pageNodes=[];solids=[];walkable=[];interiors=[];connections=[];positions=[];normals=[];materials=[];
   };
   for(const n of nodes){
    try{const g=deriveCreationGeometry(n,poseFor(n.id)),mat=CREATION_MATERIALS[n.material],amount=g.volume*mat.density;
     if(!g.positions.length)throw Error('creation_geometry_empty');
     if(g.positions.length/3>maximumPageVertices){block('page','This individual shape exceeds a page upload budget; divide its path into connected parts.',n.id);continue;}
     if(pageNodes.length>=CREATION_PAGE_SIZE||positions.length/3+g.positions.length/3>maximumPageVertices)flush();
     if(changed.has(n.id)){costs[n.material]=(costs[n.material]||0)+amount;work+=amount*mat.work;}rawWork.set(n.id,changed.has(n.id)?amount*mat.work:0);
     for(const solid of g.solids)if(context.physical.some(c=>(!context.evolution||c.instanceId!==context.evolution.instanceId)&&c.solids.some((other:CreationSolid)=>overlapsCreationSolids(solid,other))))block('overlap','This placement intersects an existing physical object.',n.id);
     pageNodes.push(n.id);solids.push(...g.solids);walkable.push(...g.walkable);interiors.push(...g.interiors);connections.push(...g.connections);materials.push({start:positions.length/3,count:g.positions.length/3,material:n.material});positions.push(...g.positions);normals.push(...g.normals);
    }catch(error){block('geometry',error instanceof Error?error.message:'Unsupported geometry',n.id);}
   }
   flush();
  }
  for(const key of Object.keys(costs)){costs[key]=Math.ceil(costs[key]);if(costs[key]>(context.budget[key]||0))block('resources',`Needs ${costs[key]} ${key}; budget is ${context.budget[key]||0}.`);}
  for(const technique of techniques)if(!context.techniques.includes(technique))block('technique',creationSkillHint(technique));
  if(blockers.some(blocker=>blocker.code!=='resources'&&(!options?.includeDraftGeometry||!['technique','overlap'].includes(blocker.code))))return {status:'blocked',blockers};
  const done=new Set<string>(),stages:string[][]=[];while(done.size<definition.nodes.length){const stage=definition.nodes.filter(n=>!done.has(n.id)&&[...(n.parentId?[n.parentId]:[]),...n.supports,...n.attachments].every(ref=>done.has(ref))).map(n=>n.id);if(!stage.length)throw new Error('creation_support_cycle');stages.push(stage);stage.forEach(id=>done.add(id));}
  const requiredWork=Math.ceil(work);
  if(!Number.isSafeInteger(requiredWork))throw Error('creation_work_invalid');
  const nodeWork=definition.nodes.map(n=>({nodeId:n.id,techniques:[...new Set([CREATION_MATERIALS[n.material].technique,...n.behaviors.map(b=>CREATION_BEHAVIORS[b.id].technique)])].sort(),work:Math.floor(rawWork.get(n.id)!),fraction:rawWork.get(n.id)!%1})).sort((a,b)=>b.fraction-a.fraction||a.nodeId.localeCompare(b.nodeId));
  const remainder=requiredWork-nodeWork.reduce((total,n)=>total+n.work,0);
  if(remainder<0||remainder>nodeWork.length)throw Error('creation_work_rounding_invalid');
  for(let i=0;i<remainder;i++)nodeWork[i].work++;
  const workByNode=nodeWork.sort((a,b)=>a.nodeId.localeCompare(b.nodeId)).map(({nodeId,techniques,work})=>({nodeId,techniques,work}));
  if(blockers.length)return {status:'blocked',blockers,quote:{definitionDigest:definition.digest,requiredResources:costs,requiredWork},
   ...(options?.includeDraftGeometry?{draftGeometry:{pose:context.pose,chunks}}:{})};
  // The ceiling, placement, all dependencies and resource constraints passed.
  // Only the budget in the final context changes. Bind it before hashing once.
  const exactContext=options?.bindAutomaticBudget?{...context,budget:costs}:context;
  const basis={...(context.evolution?{evolution:{instanceId:context.evolution.instanceId,head:context.evolution.head,definitionDigest:previous!.digest}}:{}),schema:'wildz.creation-plan.v1'  as const,definitionDigest:definition.digest,contextDigest:constructionProofDigest(exactContext),sourceHead:context.sourceHead,worldId:context.worldId,spaceId:context.spaceId,pose:context.pose,requiredResources:costs,requiredWork,nodeWork:workByNode,requiredTechniques:[...techniques].sort(),stages};
  return {status:'ready',plan:{...basis,chunks,digest:creationPlanDigest(basis,chunks)}};
 }catch(error){return {status:'blocked',blockers:[{code:'invalid',nodeId:null,message:error instanceof Error?error.message:'Invalid creation'}]};}
}

/** Worker/server check of exact serialized plan bytes; never call during input/render. */
export function verifyCreationPlan(plan:CreationPlan):boolean {
 try {
   const {digest,chunks,...basis}=plan;
   if(!Array.isArray(chunks)||chunks.length>16384)return false;
   for(const c of chunks){
     if(!(c.positions instanceof Float32Array)||!(c.normals instanceof Float32Array)||
        c.positions.length!==c.normals.length||c.positions.length%9!==0||c.positions.length>3_000_000)return false;
   }
   return digest===creationPlanDigest(basis,chunks);
 } catch { return false; }
}

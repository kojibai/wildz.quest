import {canonicalizeReceizV122,ReceizHttpError,signReceizIdentityLoginProof,type ReceizAuthoritySessionV124,type ReceizClient} from '@receiz/sdk';
import type {PortableCardAsset} from '../../features/play/portable-card';
import {isWildsWalletResourceSourcePageUrlV128,isWildsWalletSourceSdkPathV128,WILDS_WALLET_RESOURCE_SOURCE_URL_V128} from '../../features/play/wallet/wilds-wallet-source-sdk-v128';
import {isWildsResourceSourceOwnerUrlV128,WILDS_RESOURCE_SOURCE_PUBLISHER_NAMESPACE_V128,WILDS_RESOURCE_SOURCE_PUBLISHER_PATH_V128,wildzSourceOwnerUrlsV128} from './wildz-owned-source-locator-v128';
import type {WildsResourceSourceAuthorV128} from './wilds-resource-source-v128';
import type {createWildsResourcePackageExchangeV128} from './wilds-resource-exchange-v128';
import {createWildsClearanceActionWorkerClient} from './wilds-clearance-action-worker-client';
import {captureWildsClearanceAdmissionV128} from './wilds-clearance-admission-v128';
// Only this fixed-URL production runtime can issue receiving qualification.
// Public callers can query it, never register a world, flag or receipt.
const workerCustody=new WeakMap<object,{memberId:string;head:string}>();
export function isQualifiedWildsWorkerCustodyV128(value:object,memberId:string,head:string){
 const held=workerCustody.get(value);return held?.memberId===memberId&&held.head===head;
}
export type WildsClearanceActionWorkerInitial=Readonly<{
 configuration:{applicationId:string;baseUrl:string};author:WildsResourceSourceAuthorV128;
 session:ReceizAuthoritySessionV124;gameplayOwnerId:string;
}>;
export type WildsWorkerSourcePublicationReply=
 | Readonly<{ok:true;publication:Awaited<ReturnType<ReceizClient['sources']['publishSealedSourceV124']>>}>
 | Readonly<{ok:false}>;
/** Closed public author projection. No encrypted/private key, passphrase, grant
 * token or identity artifact is copied into the admission worker. Its existing
 * short-lived session handle is required by exact SDK request/receipt binding. */
export function wildsClearanceWorkerAuthor(author:WildsResourceSourceAuthorV128):WildsResourceSourceAuthorV128{
 const key=author.keyFile;
 return {ownerReceizId:author.ownerReceizId,actorSubjectId:author.actorSubjectId,actorSubjectHead:author.actorSubjectHead,
  grant:{...author.grant,accessToken:''},keyFile:{schema:key.schema,name:key.name,version:key.version,issuedAt:key.issuedAt,keyId:key.keyId,alg:key.alg,
   owner:{uid:key.owner.uid,username:key.owner.username,email:null,displayName:null},attestation:null,portableState:null,
   crypto:{publicKeyRawB64u:key.crypto.publicKeyRawB64u,privateKeyPkcs8CiphertextB64u:'',kdf:{name:'PBKDF2-SHA256',iterations:0,saltB64u:''},cipher:{name:'AES-GCM-256',ivB64u:'',aad:''}}}};
}
type Exchange=import('../../features/play/wilds-building-clearance-interaction').WildsClearanceInteractionExchange & Pick<ReturnType<typeof createWildsResourcePackageExchangeV128>,'admitMaterialCommand'|'reserveCardOrigin'> & {previewGameplay:()=>Promise<{replay:{world:Awaited<ReturnType<ReturnType<typeof createWildsResourcePackageExchangeV128>['previewGameplay']>>['replay']['world']}}>};
export function createWildsClearanceActionWorkerRuntime(input:WildsClearanceActionWorkerInitial&{
 sdk:ReceizClient;assertCurrent:()=>void;
 resolveOriginal?:NonNullable<Parameters<typeof createWildsResourcePackageExchangeV128>[0]['resolveOriginal']>;
 fetcher?:typeof fetch;
 assertMarketCurrent?:()=>Promise<void>;
 marketReplayIdentity?:()=>Promise<Parameters<typeof import("./local-seal/market-replay").openWildzMarketReplaySealer>[0]["identity"]>;
}){
 const assertCurrent=()=>{input.assertCurrent();};
 const client=createWildsClearanceActionWorkerClient({
  worker:()=>new Worker(new URL('./wilds-clearance-action.worker.ts',import.meta.url),{type:'module'}),
  initialize:()=>{assertCurrent();return {configuration:input.configuration,author:wildsClearanceWorkerAuthor(input.author),session:input.session,gameplayOwnerId:input.gameplayOwnerId} satisfies WildsClearanceActionWorkerInitial;},
  async callback(method,args,signal){
   assertCurrent();
   if(method==='marketReplayIdentity'){
    if(!input.marketReplayIdentity)throw Error('wildz_market_replay_identity_required');
    return input.marketReplayIdentity();
   }
   if(method==='resolveOriginal'){const card=args[0] as PortableCardAsset;return input.resolveOriginal?input.resolveOriginal(card):null;}
   if(method==='signChallenge'){
    const text=args[0];if(typeof text!=='string'||text.length>16_384)throw Error('wilds_clearance_signing_request_invalid');
    const challenge=JSON.parse(text);
    if(challenge.audience!==input.configuration.applicationId||challenge.artifactDigest!==input.author.grant.artifactDigest
     ||canonicalizeReceizV122(challenge.scopes)!==canonicalizeReceizV122(input.author.grant.grantedScopes))throw Error('wilds_clearance_signing_request_invalid');
    return signReceizIdentityLoginProof({keyFile:input.author.keyFile,challengeText:text,...(input.author.passphrase===undefined?{}:{passphrase:input.author.passphrase})});
   }
   if(method==='signPublish'){
    const value=args[0] as Parameters<typeof input.sdk.publicStore.signPublish>[0];
    const sourceUrl=value.sourceUrl??'';
    const ownerUrls=wildzSourceOwnerUrlsV128('resource',input.author.ownerReceizId,'0'.repeat(64));
    const ownsOriginal=isWildsResourceSourceOwnerUrlV128(sourceUrl)&&sourceUrl.startsWith(ownerUrls.original.slice(0,-64));
    const resourceSource=value.namespace==='wildz.resources.v128'&&(sourceUrl===WILDS_WALLET_RESOURCE_SOURCE_URL_V128||isWildsWalletResourceSourcePageUrlV128(sourceUrl)||ownsOriginal);
    const publisher=value.namespace===WILDS_RESOURCE_SOURCE_PUBLISHER_NAMESPACE_V128&&sourceUrl===ownerUrls.publisher;
    if(value.tenantHost!=='wildz.quest'||value.merchantReceizId!==input.author.ownerReceizId||!resourceSource&&!publisher)throw Error('wilds_clearance_signing_request_invalid');
    return input.sdk.publicStore.signPublish({...value,keyFile:input.author.keyFile,...(input.author.passphrase===undefined?{}:{passphrase:input.author.passphrase})});
   }
   if(method==='publishSealedSource'){
    const value=args[0] as Parameters<typeof input.sdk.sources.publishSealedSourceV124>[0]|undefined;
    if(args.length!==1||value?.applicationId!==input.configuration.applicationId
     ||value.authoritySessionHandle!==input.session.authoritySessionHandle
     ||value.sourceArtifact?.schema!=='receiz.sealed-artifact-bytes.v124'
     ||typeof value.sourceArtifact.exactBytesB64u!=='string'||value.sourceArtifact.exactBytesB64u.length>2_000_000)
     throw Error('wilds_clearance_source_publication_invalid');
    try{
     return {ok:true,publication:await input.sdk.sources.publishSealedSourceV124(value)} satisfies WildsWorkerSourcePublicationReply;
    }catch(cause){
     if(cause instanceof ReceizHttpError&&cause.status===503&&cause.message==='SERVICE_CAPACITY_UNAVAILABLE')
      return {ok:false} satisfies WildsWorkerSourcePublicationReply;
     throw cause;
    }
   }
   if(method!=='fetch')throw Error('wilds_clearance_callback_invalid');
   const wire=args[1] as {headers:[string,string][];text?:string|null;form?:[string,string|File][]};
   const headers=new Headers(wire.headers);if(headers.has('authorization'))throw Error('wilds_clearance_worker_credentials_forbidden');
   // Native replay and custody issuance both require SDK verification of the
   // returned exact file. Relay only that file to the public verifier.
   if(args[0]==='/api/document-verify'){
    const file=wire.form?.[0];
    if(wire.form?.length!==1||file?.[0]!=='file'||!(file[1] instanceof File))throw Error('wilds_clearance_transport_invalid');
    const form=new FormData();form.set('file',file[1]);
    const response=await (input.fetcher??fetch)('/api/document-verify',{method:'POST',body:form,credentials:'same-origin',cache:'no-store',redirect:'error',signal});
    return {status:response.status,headers:[...response.headers],bytes:await response.arrayBuffer()};
   }
   if(args[0]!=='/api/wilds/wallet/source-sdk')throw Error('wilds_clearance_callback_invalid');
   let body:BodyInit,path:string,nativeMethod:string,query:string;
   if(wire.form){const form=new FormData();for(const [name,value] of wire.form)form.append(name,value);path=String(form.get('wildzSdkPath'));nativeMethod=String(form.get('wildzSdkMethod'));query=String(form.get('wildzSdkQuery'));body=form;}
   else{if(typeof wire.text!=='string'||wire.text.length>2_000_000)throw Error('wilds_clearance_transport_invalid');const value=JSON.parse(wire.text);({path,method:nativeMethod,query}=value);body=wire.text;}
   if(!isWildsWalletSourceSdkPathV128(path,nativeMethod,query)||![WILDS_RESOURCE_SOURCE_PUBLISHER_PATH_V128,'/api/public-proof/by-url','/api/public-proof/registry/feed','/api/sdk/v1/domains/verified-replay','/api/sdk/v1/assets/seal'].includes(path))throw Error('wilds_clearance_transport_invalid');
   if(path==='/api/public-proof/by-url'){const url=new URLSearchParams(query).get('url')??'';if(url!==WILDS_WALLET_RESOURCE_SOURCE_URL_V128&&!isWildsWalletResourceSourcePageUrlV128(url)&&!isWildsResourceSourceOwnerUrlV128(url))throw Error('wilds_clearance_transport_invalid');}
   headers.set('authorization',`Bearer ${input.author.grant.accessToken}`);
   const response=await (input.fetcher??fetch)('/api/wilds/wallet/source-sdk',{method:'POST',headers,body,credentials:'same-origin',cache:'no-store',redirect:'error',signal});
   return {status:response.status,headers:[...response.headers],bytes:await response.arrayBuffer()};
  }
 });
 const run:typeof client.run=async(method,args,beforeCommit,beforeReject)=>{
  assertCurrent();const result=await client.run(method,args,beforeCommit,beforeReject);assertCurrent();
  if(!result||typeof result!=='object')return result;
  const response=result as {replay?:{world?:import('../../features/play/wilds-world-state').WildsWorldProjection};projection?:import('../../features/play/wilds-world-state').WildsWorldProjection;status?:string;kind?:string};
  const world=method==='previewGameplay'?response.replay?.world:
   method==='admitMaterialCommand'&&response.kind==='ordinary'||['deriveClearance','admitClearancePickup','recoverClearance'].includes(method)&&response.status==='admitted'?response.projection:undefined;
  if(world)for(const [id,raw] of Object.entries(world.applicationSourceCustody??{})){
   const lot=world.materialLots[id]??world.resourceLots[id];
   if(!lot||raw.scheme!=='wildz.resource-source.v128'||raw.ownerReceizId!==input.gameplayOwnerId)throw Error('wilds_resource_worker_custody_scope_invalid');
   const custody=Object.freeze({...raw});workerCustody.set(custody,{memberId:id,head:lot.head});world.applicationSourceCustody![id]=custody;
  }
  return result;
 };
 const exchange:Exchange={
  reserveCardOrigin:async request=>await run('reserveCardOrigin',[request],input.assertMarketCurrent,input.assertMarketCurrent) as Awaited<ReturnType<Exchange['reserveCardOrigin']>>,
  previewGameplay:async()=>{assertCurrent();const result=await run('previewGameplay',[]);assertCurrent();return result as Awaited<ReturnType<Exchange['previewGameplay']>>;},
  admitMaterialCommand:async(request,beforeCommit,beforeReject)=>{assertCurrent();const result=await run('admitMaterialCommand',[request],async()=>{assertCurrent();await beforeCommit?.();assertCurrent();},async()=>{assertCurrent();await beforeReject?.();assertCurrent();});assertCurrent();return result as Awaited<ReturnType<Exchange['admitMaterialCommand']>>;},
  readCurrent:async()=>{assertCurrent();return await run('readCurrent',[]) as Awaited<ReturnType<Exchange['readCurrent']>>;},
  deriveClearance:(request,beforeCommit)=>captureWildsClearanceAdmissionV128(request.attemptId,async()=>{assertCurrent();return await run('deriveClearance',[request],async()=>{assertCurrent();await beforeCommit?.();assertCurrent();}) as Awaited<ReturnType<Exchange['deriveClearance']>>;}),
  admitClearancePickup:(proposal,beforeCommit)=>captureWildsClearanceAdmissionV128(proposal.command.commandId,async()=>{assertCurrent();return await run('admitClearancePickup',[proposal],async()=>{assertCurrent();await beforeCommit?.();assertCurrent();}) as Awaited<ReturnType<Exchange['admitClearancePickup']>>;}),
  recoverClearance:async(attemptId,beforeCommit)=>{try{assertCurrent();return await run('recoverClearance',[attemptId],async()=>{assertCurrent();await beforeCommit?.();assertCurrent();}) as Awaited<ReturnType<Exchange['recoverClearance']>>;}catch(cause){return {status:'pending',attemptId,members:[],reason:cause instanceof Error?cause.message:'wilds_clearance_worker_failed'};}}
 };
 return {exchange,dispose:()=>client.dispose()};
}

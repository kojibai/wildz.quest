'use client';

import {walletAuthorizationFailureCode} from '../../features/play/wallet/wilds-wallet-authorization-error';

type Configuration = Readonly<{applicationId:string;baseUrl:string}>;
export type WildsResourceSourceConfigurationDependenciesV128 = Readonly<{
 fetcher:typeof fetch;
 authorize(keyId:string):Promise<boolean>;
 reconnect(keyId:string):Promise<boolean>;
}>;
const defaults:WildsResourceSourceConfigurationDependenciesV128={
 fetcher:(...args)=>fetch(...args),
 async authorize(keyId){
  const {authorizeWildsWalletReadWithIdentity}=await import('../../features/play/wallet/wilds-wallet-read-authorization');
  return authorizeWildsWalletReadWithIdentity(keyId);
 },
 async reconnect(keyId){
  const {defaultIdentityRepository,connectWildzProofSession}=await import('./wildz-identity-adapter');
  const {wildzRemoteSessionMatchesIdentity}=await import('./wildz-session-bridge');
  const active=await defaultIdentityRepository.active();
  if(!active||active.keyId!==keyId||active.localAuthority!=='verified')return false;
  const remote=await connectWildzProofSession(active,{forceRemote:true});
  const current=await defaultIdentityRepository.active();
  return current?.keyId===keyId&&remote.status==='connected'&&wildzRemoteSessionMatchesIdentity(active,remote);
 },
};
const readGrantFailures=new Set(['receiz_wallet_read_scope_required','receiz_wallet_authority_revoked']);
const continuationFailures=new Set(['receiz_wallet_authority_required','receiz_wallet_profile_binding_invalid',
 'receiz_wallet_token_binding_invalid','receiz_wallet_connect_session_required','receiz_wallet_connect_session_binding_invalid']);
const sourceProxyPath='/api/wilds/wallet/source-sdk';

export class WildsResourceSourceConfigurationErrorV128 extends Error {
 constructor(readonly code:string){
  super(`The source connection could not finish. Retry the same Market or Wallet action. Reference: ${code}.`);
  this.name='WildsResourceSourceConfigurationErrorV128';
 }
}
function configuration(value:unknown):Configuration|null{
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const item=value as Record<string,unknown>;
 if(Object.keys(item).sort().join()!=='applicationId,baseUrl'||typeof item.applicationId!=='string'||!item.applicationId.trim()||typeof item.baseUrl!=='string')return null;
 try{
  const url=new URL(item.baseUrl);
  if(url.protocol!=='https:'||url.username||url.password||url.origin!==item.baseUrl)return null;
  return {applicationId:item.applicationId,baseUrl:item.baseUrl};
 }catch{return null;}
}

/** Only configuration is retried: no source/value command has started. Healthy
 * sessions perform no extra authorization. Renewal signs with the same Seal
 * through the existing v128 ports; the proxy still admits every actual edge. */
export async function loadWildsResourceSourceConfigurationV128(keyId:string,
 dependencies:WildsResourceSourceConfigurationDependenciesV128=defaults):Promise<Configuration>{
 let authorized=false,reconnected=false;
 for(let attempt=0;attempt<3;attempt++){
  let response:Response;
  try{response=await dependencies.fetcher(sourceProxyPath,{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(10_000)});}
  catch{throw new WildsResourceSourceConfigurationErrorV128('SOURCE_CONNECTION_UNAVAILABLE');}
  const value:unknown=await response.json().catch(()=>null);
  if(response.ok){
   const result=configuration(value);
   if(result)return result;
   throw new WildsResourceSourceConfigurationErrorV128('SOURCE_CONFIGURATION_INVALID');
  }
  const code=walletAuthorizationFailureCode(value);
  if(continuationFailures.has(code)&&!reconnected){
   if(!await dependencies.reconnect(keyId))throw new WildsResourceSourceConfigurationErrorV128(code);
   reconnected=true;
   if(!authorized){
    if(!await dependencies.authorize(keyId))throw new WildsResourceSourceConfigurationErrorV128(code);
    authorized=true;
   }
   continue;
  }
  if(readGrantFailures.has(code)&&!authorized){
   if(!await dependencies.authorize(keyId))throw new WildsResourceSourceConfigurationErrorV128(code);
   authorized=true;
   continue;
  }
  throw new WildsResourceSourceConfigurationErrorV128(code);
 }
 throw new WildsResourceSourceConfigurationErrorV128('SOURCE_CONNECTION_UNAVAILABLE');
}

/** A source-session refusal precedes upstream dispatch. Renew through the same
 * Seal and re-send only that exact transport request, including its key. */
export function createWildsResourceSourceFetchV128(keyId:string,current:Configuration,
 dependencies:Readonly<{fetcher:typeof fetch;configuration(keyId:string):Promise<Configuration>}>=
  {fetcher:(...args)=>fetch(...args),configuration:loadWildsResourceSourceConfigurationV128}):typeof fetch{
 // Atlas resource and civic reads can hit the same expired grant together.
 // Share only in-flight configuration work within this exact client. Each
 // request still checks its own signal and passes server admission separately.
 let renewal:Promise<Configuration>|undefined;
 return async (request,init)=>{
  const response=await dependencies.fetcher(request,init);
  if(request!==sourceProxyPath||init?.method!=='POST'||response.status!==409
   ||response.headers.get('x-wildz-source-stage')!=='source-session')return response;
  const code=walletAuthorizationFailureCode(await response.clone().json().catch(()=>null));
  if(!readGrantFailures.has(code)&&!continuationFailures.has(code))return response;
  init.signal?.throwIfAborted();
  renewal ??= dependencies.configuration(keyId).finally(()=>{renewal=undefined;});
  const renewed=await renewal;
  init.signal?.throwIfAborted();
  if(renewed.applicationId!==current.applicationId||renewed.baseUrl!==current.baseUrl)throw new WildsResourceSourceConfigurationErrorV128('SOURCE_CONFIGURATION_CHANGED');
  return dependencies.fetcher(request,init);
 };
}

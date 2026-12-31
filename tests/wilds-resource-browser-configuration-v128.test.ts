import { prepareTestKai } from "./support/prepare-receiz-kai";
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {openWildsResourcePackageExchangeBrowserV128, type WildsResourceExchangeBrowserDependenciesV128} from '../src/lib/receiz/wilds-resource-exchange-browser-v128';
import {createWildsResourceSourceFetchV128, loadWildsResourceSourceConfigurationV128, WildsResourceSourceConfigurationErrorV128} from '../src/lib/receiz/wilds-resource-source-configuration-v128';
import type {WildsResourceSourceConfigurationDependenciesV128} from '../src/lib/receiz/wilds-resource-source-configuration-v128';
import {NextRequest} from 'next/server';
import {wildsWalletSourceSdkConfigV128,proxyWildsWalletSourceSdkV128} from '../src/lib/receiz/wilds-wallet-source-sdk-runtime';
import type {WildzReceizChatSession} from '../src/lib/receiz/wildz-receiz-chat-session';
import {GET as walletAuthorityChallenge} from '../app/api/auth/wildz/wallet-authority/route';
import {createReceizClient,createReceizIdentityKeyFile,createReceizProofAuthorityChallenge,receizBase64UrlDecode,verifyReceizIdentityLoginProof} from '@receiz/sdk';
import {createWildsWalletSourceSdkClientV128} from '../src/features/play/wallet/wilds-wallet-source-sdk-v128';
import {reopenWildsIssuedAuthoritySession} from '../src/lib/receiz/wilds-authority-session-recovery';
import type {WildzContinuityDatabase} from '../src/lib/storage/wildz-indexed-db';

await prepareTestKai();

const keyId='a'.repeat(64), expected={applicationId:'registered-wildz-client',baseUrl:'https://receiz.example'};
function fixture(responses:Array<Response|Error>){
 const calls:string[]=[];
 const dependencies:WildsResourceSourceConfigurationDependenciesV128={
  fetcher:async(url,init)=>{
   calls.push('configuration');assert.equal(String(url),'/api/wilds/wallet/source-sdk');
   assert.equal(init?.credentials,'same-origin');assert.equal(init?.cache,'no-store');
   const next=responses.shift();if(next instanceof Error)throw next;assert.ok(next);return next;
  },
  authorize:async key=>{assert.equal(key,keyId);calls.push('authorize');return true;},
  reconnect:async key=>{assert.equal(key,keyId);calls.push('reconnect');return true;},
 };
 return {calls,dependencies};
}

test('Market and Build source metadata opens the native SDK with an OAuth client configured',async()=>{
 const previous=process.env.RECEIZ_CLIENT_ID;
 const session={origin:expected.baseUrl} as WildzReceizChatSession;
 try{
  for(const client of ['rc_PtuBxB_Gbm9OkFeflZiwCz-d','another-registered-client']){
   process.env.RECEIZ_CLIENT_ID=client;
   const configuration=await wildsWalletSourceSdkConfigV128(new NextRequest('https://wildz.quest/api/wilds/wallet/source-sdk'),async()=>session);
   // Use the real SDK: plausible slug-only fixtures hid the production failure.
   const sdk=createReceizClient({...configuration,fetchImpl:async()=>{assert.fail('configuration must not perform a source write');}});
   assert.ok(sdk);
   assert.deepEqual(configuration,{applicationId:client,baseUrl:expected.baseUrl});
   const challenge=createReceizProofAuthorityChallenge({applicationId:configuration.applicationId,artifactDigest:'b'.repeat(64),scopes:['receiz:domains.read'],consentStatementDigest:'c'.repeat(64),ttlPulses:60});
   assert.equal(challenge.challenge.audience,client);
  }
 }finally{if(previous===undefined)delete process.env.RECEIZ_CLIENT_ID;else process.env.RECEIZ_CLIENT_ID=previous;}
});

test('source metadata and actual source edges still require admitted current-account authority',async()=>{
 const request=new NextRequest('https://wildz.quest/api/wilds/wallet/source-sdk');
 await assert.rejects(wildsWalletSourceSdkConfigV128(request),/receiz_wallet_read_scope_required/);
 const rejected=await proxyWildsWalletSourceSdkV128(request);
 assert.equal(rejected.status,409);
 assert.equal(rejected.headers.get('x-wildz-source-stage'),'source-session');
 assert.equal(rejected.headers.get('cache-control'),'private, no-store');
 assert.deepEqual(await rejected.json(),{error:'receiz_wallet_read_scope_required'});
});

test('Market and Build carry the native application through real identity signing and SDK exchange transport',async()=>{
 const previous=process.env.RECEIZ_CLIENT_ID;
 const {keyFile}=await createReceizIdentityKeyFile({owner:{uid:'source_application_fixture',username:'source_application_fixture',displayName:'Synthetic'}});
 const calls:Array<{url:string;wire:Record<string,unknown>}>=[];
 try{
  process.env.RECEIZ_CLIENT_ID='rc_PtuBxB_Gbm9OkFeflZiwCz-d';
  const dependencies:WildsResourceExchangeBrowserDependenciesV128={
   configuration:async()=>wildsWalletSourceSdkConfigV128(new NextRequest('https://wildz.quest/api/wilds/wallet/source-sdk'),async()=>({origin:'https://receiz.com'} as WildzReceizChatSession)),
   loadIdentity:async()=>keyFile,
   database:async()=>({read:async()=>null,transaction:async()=>assert.fail('grant rejection must precede source storage writes')} as WildzContinuityDatabase),
   createSdk:configuration=>createWildsWalletSourceSdkClientV128({...configuration,fetcher:async(url,init)=>{
    calls.push({url:String(url),wire:JSON.parse(String(init?.body))});
    throw Error('synthetic upstream boundary');
   }}),
  };
  await assert.rejects(openWildsResourcePackageExchangeBrowserV128({keyId:keyFile.keyId,gameplayOwnerId:'synthetic-explorer'},dependencies),/synthetic upstream boundary/);
  assert.equal(calls.length,1);assert.equal(calls[0].url,'/api/wilds/wallet/source-sdk');
  assert.equal(calls[0].wire.path,'/api/sdk/v1/identity/proof-authority/exchange');
  const body=calls[0].wire.body as {applicationId:string;challenge:{audience:string;proof:{challengeB64Url:string;signatureB64Url:string}}};
  assert.equal(body.applicationId,process.env.RECEIZ_CLIENT_ID);assert.equal(body.challenge.audience,process.env.RECEIZ_CLIENT_ID);
  const basis=JSON.parse(new TextDecoder().decode(receizBase64UrlDecode(body.challenge.proof.challengeB64Url)));
  assert.equal(basis.applicationId,process.env.RECEIZ_CLIENT_ID);assert.equal(basis.audience,process.env.RECEIZ_CLIENT_ID);
  assert.equal(await verifyReceizIdentityLoginProof({keyFile,...body.challenge.proof}),true);
 }finally{if(previous===undefined)delete process.env.RECEIZ_CLIENT_ID;else process.env.RECEIZ_CLIENT_ID=previous;}
});

test('healthy source configuration performs one read with no extra signing, authorization or reconnect',async()=>{
 const f=fixture([Response.json(expected)]);
 assert.deepEqual(await loadWildsResourceSourceConfigurationV128(keyId,f.dependencies),expected);
 assert.deepEqual(f.calls,['configuration']);
});

test('a source seal retries the exact request once after its same-identity read session expires before dispatch',async()=>{
 const body=new FormData();body.set('wildzSdkPath','/api/sdk/v1/assets/seal');body.set('file',new File(['exact source'], 'subject.receizbundle'));
 const init:RequestInit={method:'POST',body,headers:{'x-idempotency-key':'exact-seal'},credentials:'same-origin'};
 const calls:string[]=[];
 const fetcher=createWildsResourceSourceFetchV128(keyId,expected,{configuration:async key=>{
  assert.equal(key,keyId);calls.push('renew');return expected;
 },fetcher:async (url,request)=>{
  assert.equal(url,'/api/wilds/wallet/source-sdk');assert.equal(request,init);assert.equal(request.body,body);
  calls.push('seal');return calls.length===1?Response.json({error:'receiz_wallet_read_scope_required'},{status:409,headers:{'x-wildz-source-stage':'source-session'}}):Response.json({ok:true});
 }});
 assert.equal((await fetcher('/api/wilds/wallet/source-sdk',init)).status,200);
 assert.deepEqual(calls,['seal','renew','seal']);
});

test('an upstream source failure is held for explicit recovery without replaying its signed request',async()=>{
 let count=0;
 const failure=Response.json({error:'receiz_wallet_read_scope_required'},{status:409,headers:{'x-wildz-source-stage':'source-request'}});
 const fetcher=createWildsResourceSourceFetchV128(keyId,expected,{configuration:async()=>assert.fail('upstream was reached'),fetcher:async()=>{count++;return failure;}});
 assert.equal(await fetcher('/api/wilds/wallet/source-sdk',{method:'POST',body:'{}'}),failure);
 assert.equal(count,1);
});

test('a first-issue clock refusal reopens the same signed session request once',async()=>{
 const signedRequest={signedChallenge:{nonce:'same-attempt',proof:'same-signature'}};
 const issuedSession={authoritySessionHandle:'existing-handle'};
 const attempts:typeof signedRequest[]=[];
 const runtime={openAuthoritySessionV124:async (request:typeof signedRequest)=>{
  attempts.push(request);
  if(attempts.length===1)throw Error('V124_AUTHORITY_SESSION_NOT_YET_ACTIVE');
  return issuedSession;
 }};
 assert.equal(await reopenWildsIssuedAuthoritySession(runtime,signedRequest),issuedSession);
 assert.equal(attempts.length,2);
 assert.equal(attempts[0],signedRequest);
 assert.equal(attempts[1],signedRequest);
});

test('an expired or invalid session is never reopened through the clock recovery',async()=>{
 let attempts=0;
 const runtime={openAuthoritySessionV124:async()=>{attempts++;throw Error('V124_AUTHORITY_SESSION_EXPIRED');}};
 await assert.rejects(reopenWildsIssuedAuthoritySession(runtime,{}),/V124_AUTHORITY_SESSION_EXPIRED/);
 assert.equal(attempts,1);
});

test('missing and revoked read grants renew the same identity once before any source edge',async()=>{
 for(const code of ['receiz_wallet_read_scope_required','receiz_wallet_authority_revoked']){
  const f=fixture([Response.json({error:code},{status:409}),Response.json(expected)]);
  assert.deepEqual(await loadWildsResourceSourceConfigurationV128(keyId,f.dependencies),expected);
  assert.deepEqual(f.calls,['configuration','authorize','configuration']);
 }
});

test('missing native continuation reconnects and renews only the same verified Seal',async()=>{
 const f=fixture([Response.json({error:'receiz_wallet_connect_session_required'},{status:409}),Response.json(expected)]);
 assert.deepEqual(await loadWildsResourceSourceConfigurationV128(keyId,f.dependencies),expected);
 assert.deepEqual(f.calls,['configuration','reconnect','authorize','configuration']);
});

test('a Seal missing both grants recovers within one read renewal and one native continuation',async()=>{
 const f=fixture([Response.json({error:'receiz_wallet_read_scope_required'},{status:409}),
  Response.json({error:'receiz_wallet_connect_session_required'},{status:409}),Response.json(expected)]);
 assert.deepEqual(await loadWildsResourceSourceConfigurationV128(keyId,f.dependencies),expected);
 assert.deepEqual(f.calls,['configuration','authorize','configuration','reconnect','configuration']);
});

test('read-renewal challenges retain the same registered wallet audience',async()=>{
 const previous=process.env.RECEIZ_CLIENT_ID;
 const previousSecret=process.env.RECEIZ_OAUTH_STATE_SECRET;
 try{
  process.env.RECEIZ_OAUTH_STATE_SECRET='source-config-synthetic-fixture-secret-only';
  for(const client of ['rc_PtuBxB_Gbm9OkFeflZiwCz-d','another-registered-client']){
   process.env.RECEIZ_CLIENT_ID=client;
   const response=await walletAuthorityChallenge(new NextRequest(`https://wildz.quest/api/auth/wildz/wallet-authority?keyId=${keyId}&artifactDigest=${'b'.repeat(64)}`));
   assert.equal(response.status,200);
   const challenge=await response.json();
   assert.equal(challenge.applicationId,client);assert.equal(challenge.unsigned.audience,client);
   assert.deepEqual(challenge.scopes,['openid','profile','receiz:wallet.read']);
  }
 }finally{
  if(previous===undefined)delete process.env.RECEIZ_CLIENT_ID;else process.env.RECEIZ_CLIENT_ID=previous;
  if(previousSecret===undefined)delete process.env.RECEIZ_OAUTH_STATE_SECRET;else process.env.RECEIZ_OAUTH_STATE_SECRET=previousSecret;
 }
});

test('renewal failure and a repeated blocked configuration stop without an unbounded retry',async()=>{
 const denied=fixture([Response.json({error:'receiz_wallet_read_scope_required'},{status:409})]);
 await assert.rejects(loadWildsResourceSourceConfigurationV128(keyId,{...denied.dependencies,authorize:async()=>false}),WildsResourceSourceConfigurationErrorV128);
 assert.deepEqual(denied.calls,['configuration']);
 const failed=fixture([Response.json({error:'receiz_wallet_read_scope_required'},{status:409}),Response.json({error:'receiz_wallet_read_scope_required'},{status:409})]);
 await assert.rejects(loadWildsResourceSourceConfigurationV128(keyId,failed.dependencies),(cause:unknown)=>cause instanceof WildsResourceSourceConfigurationErrorV128&&cause.code==='receiz_wallet_read_scope_required');
 assert.deepEqual(failed.calls,['configuration','authorize','configuration']);
});

test('transient and malformed source configuration cannot become signing authority',async()=>{
 for(const response of [Response.json({error:'receiz_wallet_introspection_unavailable'},{status:503}),
  Response.json({...expected,applicationId:''}),Response.json({...expected,baseUrl:'not-a-url'}),
  Response.json({...expected,baseUrl:'https://receiz.example/private'}),Response.json({...expected,token:'private'}),
  new Response('invalid JSON'),new TypeError('network disconnected')]){
  const f=fixture([response]);
  await assert.rejects(loadWildsResourceSourceConfigurationV128(keyId,f.dependencies),WildsResourceSourceConfigurationErrorV128);
  assert.deepEqual(f.calls,['configuration']);
 }
});

test('blocked source configuration performs no signing-key read, database open or source SDK work', async()=>{
 const calls:string[]=[];
 const dependencies:WildsResourceExchangeBrowserDependenciesV128={
  configuration:async()=>{calls.push('configuration');throw Error('synthetic configuration blocked');},
  loadIdentity:async()=>{calls.push('identity');throw Error('unexpected identity read');},
  database:async()=>{calls.push('database');throw Error('unexpected database open');},
  createSdk:()=>{calls.push('sdk');throw Error('unexpected source SDK');},
 };
 await assert.rejects(openWildsResourcePackageExchangeBrowserV128({keyId:'a'.repeat(64),gameplayOwnerId:'fixture'},dependencies), /synthetic configuration blocked/);
 assert.deepEqual(calls,['configuration']);
});

test("parallel source session refusals share only the current client's pending renewal", async () => {
  const path = "/api/wilds/wallet/source-sdk";
  const calls: string[] = [];
  let renewals = 0;
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const client = createWildsResourceSourceFetchV128(keyId, expected, {
    configuration: async key => { assert.equal(key, keyId); renewals++; await pending; return expected; },
    fetcher: async (_, init) => {
      const body = String(init?.body);
      const first = !calls.includes(body);
      calls.push(body);
      return first ? Response.json({ error: "receiz_wallet_read_scope_required" }, {
        status: 409, headers: { "x-wildz-source-stage": "source-session" }
      }) : new Response(body);
    }
  });
  const send = (body: string, signal?: AbortSignal) => client(path, { method: "POST", body, signal });
  const controller = new AbortController();
  const resources = send("resources"), civic = send("civic"), cancelled = send("cancel", controller.signal);
  await new Promise<void>(resolve => setImmediate(resolve));
  controller.abort();
  release();
  await assert.rejects(cancelled, { name: "AbortError" });
  assert.equal(await (await resources).text(), "resources");
  assert.equal(await (await civic).text(), "civic");
  assert.equal(renewals, 1);
  assert.deepEqual(calls.sort(), ["cancel", "civic", "civic", "resources", "resources"]);
  assert.equal(await (await send("later")).text(), "later");
  assert.equal(renewals, 2);
});

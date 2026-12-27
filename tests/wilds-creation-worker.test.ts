import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCreationWorkerClient, type CreationWorkerPort } from '../src/features/play/creation/worker-client';
import { creationDefinitionFixture, creationContextFixture } from './support/creation-fixtures';
test('does no generation with the creation HUD closed',()=>{let workerCalls=0,plannerCalls=0;const client=createCreationWorkerClient(()=>{workerCalls++;throw Error('disabled');});assert.equal(plannerCalls,0);assert.equal(workerCalls,0);client.close();assert.equal(workerCalls,0);});
test('cancels obsolete buffers and never compiles synchronously after worker failure',async()=>{let made=0,terminated=0;const messages:unknown[]=[];const port:CreationWorkerPort={onmessage:null,onerror:null,postMessage(m){messages.push(m);},terminate(){terminated++;}};const client=createCreationWorkerClient(()=>{made++;return port;});const pending=client.compile('a',creationDefinitionFixture(),creationContextFixture());client.cancel('a');assert.equal((await pending).status,'blocked');port.onmessage?.({data:{requestId:'a',result:{status:'blocked',blockers:[]}}});assert.equal(made,1);assert.equal(terminated,1);const bad=createCreationWorkerClient(()=>{throw Error('Worker denied');});const r=await bad.compile('b',creationDefinitionFixture(),creationContextFixture());assert.equal(r.status,'blocked');if(r.status==='blocked')assert.equal(r.blockers[0].code,'worker');bad.close();client.close();});

test('a completed preview keeps its worker warm across placement and budget changes',async()=>{
 let starts=0,stops=0;
 const port:CreationWorkerPort={onmessage:null,onerror:null,postMessage(message){
  const {requestId,bindAutomaticBudget}=message as {requestId:string;bindAutomaticBudget:boolean};
  assert.equal(bindAutomaticBudget,true);
  port.onmessage?.({data:{requestId,result:{status:'blocked',blockers:[]}}});
 },terminate(){stops++;}};
 const client=createCreationWorkerClient(()=>{starts++;return port;});
 for(const id of ['first','moved']){
  await client.compile(id,creationDefinitionFixture(),creationContextFixture(),false,true);
  client.cancel(id);
 }
 assert.equal(starts,1);assert.equal(stops,0);
 client.close();assert.equal(stops,1);
});

test('preparing a compiler posts no draft and recovers if speculative startup fails', async () => {
 let made=0, posts=0, stops=0;
 const worker: CreationWorkerPort = {onmessage:null,onerror:null,terminate(){stops++;},postMessage(){posts++;}};
 const client=createCreationWorkerClient(()=>{made++;return worker;});
 client.warm();client.warm();
 assert.deepEqual([made,posts],[1,0]);
 worker.onerror?.({});
 const result=client.compile('retry',creationDefinitionFixture(),creationContextFixture());
 assert.deepEqual([made,posts,stops],[2,1,1]);
 client.cancel('retry');
 assert.equal((await result).status,'blocked');
 client.close();client.warm();
 assert.equal(made,2);
});

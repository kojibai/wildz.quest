import assert from "node:assert/strict";
import { test } from "node:test";
import { createReceizIdIdentity, serializeReceizIdentityArtifact } from "@receiz/sdk";

test("signing reads send only a key coordinate and return no account archive", async () => {
  const runtime = await import(new URL("../src/lib/receiz/wildz-identity-signing-read.js", import.meta.url).href);
  const identity = await createReceizIdIdentity({displayName:"Synthetic signing test"});
  let posted: unknown, stopped = false, localReads = 0;
  const worker = { onmessage: null as ((event: {data:unknown})=>void)|null, onerror:null, onmessageerror:null,
    postMessage(value:unknown){posted=value;},terminate(){stopped=true;} };
  const pending=runtime.readWildzIdentityForSigning(identity.keyFile.keyId,undefined,{createWorker:()=>worker,readLocally:async()=>{localReads++;return identity.keyFile;}});
  assert.deepEqual(posted,{command:"signing-key",keyId:identity.keyFile.keyId});
  worker.onmessage!({data:{ok:true,text:serializeReceizIdentityArtifact({...identity.keyFile,portableState:null})}});
  const result=await pending;
  assert.equal(result.keyId,identity.keyFile.keyId);assert.equal(result.portableState,null);
  assert.equal(localReads,0);assert.equal(stopped,true);
});

test("signing read rejects a different key or a failed local source without falling back", async () => {
  const runtime = await import(new URL("../src/lib/receiz/wildz-identity-signing-read.js", import.meta.url).href);
  const other = await createReceizIdIdentity({ displayName: "Different synthetic key" });
  for (const reply of [
    { ok: true, text: serializeReceizIdentityArtifact({ ...other.keyFile, portableState: null }) },
    { ok: false, error: "wildz_identity_not_found" }
  ]) {
    let stopped = false, localReads = 0;
    const worker = { onmessage: null as ((event: { data: unknown }) => void) | null, onerror: null, onmessageerror: null,
      postMessage() {}, terminate() { stopped = true; } };
    const pending = runtime.readWildzIdentityForSigning("expected-key", undefined, {
      createWorker: () => worker, readLocally: async () => { localReads++; return other.keyFile; }
    });
    worker.onmessage!({ data: reply });
    await assert.rejects(pending);
    assert.equal(localReads, 0);
    assert.equal(stopped, true);
  }
});

test("signing read cancellation terminates its worker and cannot start a fallback", async () => {
  const runtime = await import(new URL("../src/lib/receiz/wildz-identity-signing-read.js", import.meta.url).href);
  let stopped = false, localReads = 0;
  const worker = { onmessage: null, onerror: null, onmessageerror: null, postMessage() {}, terminate() { stopped = true; } };
  const controller = new AbortController();
  const pending = runtime.readWildzIdentityForSigning("expected-key", controller.signal, {
    createWorker: () => worker, readLocally: async () => { localReads++; throw new Error("must not read"); }
  });
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
  assert.equal(localReads, 0);
  assert.equal(stopped, true);
});

test("an unavailable signing worker retains the original local signing portion", async () => {
  const runtime = await import(new URL("../src/lib/receiz/wildz-identity-signing-read.js", import.meta.url).href);
  const identity = await createReceizIdIdentity({ displayName: "Fallback synthetic key" });
  let localReads = 0;
  const result = await runtime.readWildzIdentityForSigning(identity.keyFile.keyId, undefined, {
    createWorker: () => { throw new Error("worker unavailable"); },
    readLocally: async (keyId: string) => { assert.equal(keyId, identity.keyFile.keyId); localReads++; return identity.keyFile; }
  });
  assert.deepEqual(result, { ...identity.keyFile, portableState: null });
  assert.equal(localReads, 1);
});

test("card preparation loads one empty worker and only the tap asks for a key",async()=>{
  const runtime=await import(new URL("../src/lib/receiz/wildz-identity-signing-read.js",import.meta.url).href);
  const {keyFile}=await createReceizIdIdentity({displayName:"Synthetic card test"});
  const messages:unknown[]=[];
  let starts=0,stops=0;
  const worker={onmessage:null as ((event:{data:unknown})=>void)|null,onerror:null,onmessageerror:null,
    postMessage(value:unknown){messages.push(value);},terminate(){stops++;}};
  const create=()=>{starts++;return worker;};
  const dismiss=runtime.prepareCardSigningWorker(create);
  assert.equal(runtime.prepareCardSigningWorker(create),undefined);
  assert.equal(starts,1);
  assert.deepEqual(messages,[]);
  const read=runtime.readWildzIdentityForSigning(keyFile.keyId,undefined,{cardFunding:true});
  dismiss();
  assert.equal(stops,0);
  assert.deepEqual(messages,[{command:"signing-key",keyId:keyFile.keyId}]);
  worker.onmessage!({data:{ok:true,text:serializeReceizIdentityArtifact({...keyFile,portableState:null})}});
  assert.equal((await read).keyId,keyFile.keyId);
  assert.equal(stops,1);
  for(let i=0;i<100;i++){
    const close=runtime.prepareCardSigningWorker(create);
    close();close();
  }
  assert.equal(stops,101);
  assert.equal(messages.length,1);
});

// Run after test compilation. Exercise real project and plan admission with
// both held proofs and detached worker-shaped data crossing the byte budget.
import assert from "node:assert/strict";
import {WildsWorldService} from "../.test-build/src/features/play/wilds-world-service.js";
import {previewWildsContinuousBuild} from "../.test-build/src/features/play/wilds-continuous-builder.js";
import {constructionFixture} from "../.test-build/tests/support/construction-fixture.js";
import {constructionRegion} from "../.test-build/src/features/play/wilds-construction-project.js";
import {projectWildsConstructionPersistence} from "../.test-build/src/features/play/wilds-construction-persistence.js";
import {mergeWildsOwnedWorldAdditions,projectWildsOwnedWorldAdditions} from "../.test-build/src/features/play/wilds-player-world-additions.js";
import {initialPlayState,restorePlayState,serializePlayState} from "../.test-build/src/features/play/game-state.js";
import {retainReceivedWildsWorldProofs} from "../.test-build/src/features/play/wilds-received-proof-immutability.js";
import {createWildsWorldGeometrySelector} from "../.test-build/src/features/play/wilds-world-geometry-selector.js";
import {canonicalPortableCardJson} from "../.test-build/src/features/play/portable-card.js";

const {authority,request}=constructionFixture("keeper");
const service=new WildsWorldService();
const samples=[];
for(let n=0;n<54;n++){
  const req={...request,pointer:{x:20+12*(n%8),y:0,z:20+12*Math.floor(n/8)},snapVersion:2, landscapeRule:"wildz.build-ground.v2"};
  const preview=()=>previewWildsContinuousBuild(service.snapshot(),"keeper","foundation",req);
  const actor={...authority,uPulse:n+11};
  if(!preview().project) service.execute({type:"construction.project.create",name:"Home",region:constructionRegion(req.pointer),commandId:"project:"+n},actor);
  const snap=preview();
  if(!snap.placement.valid) continue;
  service.execute({type:"construction.component.place",projectId:snap.project.projectId,placement:snap.placement,request:snap.request,actorPosition:req.pointer,commandId:"place:"+n},actor);
  const world=service.snapshot();
  const start=performance.now();
  const own=projectWildsOwnedWorldAdditions(world,"keeper");
  const heldMs=performance.now()-start;
  const clone=structuredClone(world);
  const cold=performance.now();
  const restored=projectWildsConstructionPersistence(clone,"keeper");
  const cloneMs=performance.now()-cold;
  assert.deepEqual(restored.constructionComponents,own.constructionComponents);
  assert.deepEqual(restored.constructionRecoverySources,own.constructionRecoverySources);
  const plans=Object.keys(own.constructionComponents).length;
  assert.equal(plans,samples.length+1);
  samples.push({plans,heldMs,cloneMs,characters:JSON.stringify(own).length});
}
assert.ok(samples.length>45);
console.table(samples.slice(-6));
export const denseAdditions=projectWildsOwnedWorldAdditions(service.snapshot(),"keeper");

// Reopen the actual play envelope, then rotate outside and inside the cluster.
// This exercises the verifier and the same placement/obstacle path as the HUD.
const raw=serializePlayState({...initialPlayState,ownedWorldAdditions:denseAdditions});
const start=performance.now();
const restored=restorePlayState(raw,"keeper");
const world=mergeWildsOwnedWorldAdditions(new WildsWorldService().snapshot(),restored.ownedWorldAdditions);
console.log("Cold restore and world merge (ms)",performance.now()-start);
assert.deepEqual(world.constructionComponents,denseAdditions.constructionComponents);
// Compare the former full serialization with the render selector on the
// same received data. Measure transfer and freezing outside both timings.
const select = createWildsWorldGeometrySelector();
const received = retainReceivedWildsWorldProofs(structuredClone(world));
const geometry = select(received);
const samplesFor = {serialize:[], shared:[], detached:[]};
for(let i=0;i<12;i++){
  const shared = {...received, constructionComponents:{...received.constructionComponents}};
  const detached = retainReceivedWildsWorldProofs(structuredClone(received));
  const before = performance.now();
  canonicalPortableCardJson(detached.constructionComponents);
  const serialized = performance.now();
  const sameRows = select(shared);
  const reused = performance.now();
  const cloned = select(detached);
  const finished = performance.now();
  assert.equal(sameRows,geometry);
  assert.equal(cloned,geometry);
  samplesFor.serialize.push(serialized-before);
  samplesFor.shared.push(reused-serialized);
  samplesFor.detached.push(finished-reused);
}
for(const [mode,ms] of Object.entries(samplesFor)){
  ms.sort((a,b)=>a-b);
  console.log("Render comparison", {mode,medianMs:(ms[5]+ms[6])/2, maxMs:ms.at(-1)});
}
for(const [x,z] of [[6176,-34860],[50,50]]){
  const timings=[];
  for(let i=0;i<20;i++){
    const before=performance.now();
    const preview=previewWildsContinuousBuild(world,"keeper","foundation",{
      ...request,pointer:{x,y:0,z},rotationQuarterTurns:i%4,snapVersion:2,landscapeRule:"wildz.build-ground.v2"
    });
    timings.push(performance.now()-before);
    assert.equal(preview.placement.valid,x===6176);
  }
  const firstMs=timings.shift();
  timings.sort((a,b)=>a-b);
  console.log({x,z,firstMs,medianMs:timings[9],maxWarmMs:timings.at(-1)});
}

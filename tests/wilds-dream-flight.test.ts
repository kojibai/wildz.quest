import assert from "node:assert/strict";
import test from "node:test";
import {callCompanion,startFlight,stepFlight} from "../src/features/play/dream-flight";
import {createWildsDreamTrial,verifyWildsDreamTrial,WILDS_DREAM_ECHO_UPULSES} from "../src/features/play/wilds-dream-trial";
import {KAI_PULSE_DURATION_MS} from "../src/features/play/kai-klok-moment";
const trial=createWildsDreamTrial("test-flyer",15900000000000);
test("steering through three realms produces a valid Kai replay on phone and desktop",()=>{
  for(const aspect of [.49,1.8]){
    const f=startFlight(trial);
    let now=trial.enteredUPulse,checkpoints=0;
    for(let i=0;i<6300 && f.phase==="flying";i++){
      f.aimX=f.gateX;f.aimY=f.gateY;
      now+=Math.floor(1e9/60/KAI_PULSE_DURATION_MS);
      const result=stepFlight(f,1/60,aspect,now);
      if(result){
        assert.ok(verifyWildsDreamTrial(result.trial,result.taps,now));
        checkpoints++;
      }
    }
    assert.equal(f.phase,"flying");
    assert.ok(checkpoints>=2 && f.foes>=5);
    assert.equal(f.misses,0);
    assert.ok(f.total>=18);
  }
});
test("misses, empty guidance, expired trials and retries cannot grant free progress",()=>{
  const f=startFlight(trial);
  callCompanion(f);f.shield=0;callCompanion(f);assert.equal(f.shield,0);
  for(let i=0;i<900;i++){
    f.aimX=-f.gateX;f.aimY=-f.gateY;
    stepFlight(f,1/60,1,trial.enteredUPulse+i*4000);
  }
  assert.equal(f.phase,"lost");assert.equal(f.taps.length,0);
  const other=startFlight(trial);
  stepFlight(other,.03,1,trial.enteredUPulse+WILDS_DREAM_ECHO_UPULSES+1);
  assert.equal(other.phase,"flying");assert.equal(other.taps.length,0);assert.notEqual(other.trial.id,trial.id);
});
test("the Kai pulse shapes the sky and gates, and the same flight is reproducible",()=>{
  const f=startFlight(trial), replay=startFlight(trial);
  const later=startFlight(createWildsDreamTrial(trial.assetId,trial.enteredUPulse+1));
  for(let frame=1;frame<=720;frame++){
    const now=trial.enteredUPulse+frame*3200;
    for(const flight of [f,replay,later]){
      flight.aimX=flight.gateX;flight.aimY=flight.gateY;
      stepFlight(flight,1/60,.49,flight===later?now+1:now);
    }
  }
  assert.deepEqual(f,replay);
  assert.ok(f.sky.moment.uPulse>trial.enteredUPulse);
  assert.notDeepEqual([f.seed,f.gateX,f.gateY],[later.seed,later.gateX,later.gateY]);
});
test("collecting a third shard repairs one life exactly once",()=>{
  const f=startFlight(trial);
  f.misses=2;f.shards=2;f.charge=0;
  for(let i=1;i<=80;i++){
    f.aimX=f.shardX;f.aimY=f.shardY;
    stepFlight(f,1/60,.5,trial.enteredUPulse+i*3200);
  }
  assert.equal(f.shards,3);
  assert.equal(f.misses,1);
  assert.ok(f.charge>.35);
});

// Run after compiling the animation reference and candidate with tsconfig.test.json.
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
const [base, changed = ".test-build"] = process.argv.slice(2);
const load = (dir, name) => import(pathToFileURL(resolve(dir, "src/features/play", name+".js")));
const before = await load(base, "wilds-explorer-gait");
const after = await load(changed, "wilds-explorer-gait");
const {WILDS_FOOT_PACE, WILDS_MOVEMENT_REPEAT_MS} = await load(changed, "wilds-movement");
const {initialPlayState, applyWildsInput} = await load(changed, "game-state");
const {createWildsVerticalTraversalState, writeWildsVerticalTraversalStep, requestWildsJump} = await load(changed,"wilds-vertical-traversal");
const {advanceWildsJumpTravel} = await load(changed,"wilds-jump-travel");
const {wildsNourishmentApproach} = await load(changed,"wilds-nourishment-visuals");
function levelJump(mode) {
  const state = createWildsVerticalTraversalState();
  const input = {layer:"ground", intent:0, terrainElevation:0, stamina:100, deltaSeconds:1/60};
  const travel = {input:{type:"move-vector",mode,x:1,z:0},elapsedMs:0};
  writeWildsVerticalTraversalStep(state,input);
  assert.ok(requestWildsJump(state,100).ok);
  let ticks = 0, apex = 0, frames = 0;
  while(state.jumpVelocity!==undefined && frames<120) {
    writeWildsVerticalTraversalStep(state,input);
    apex = Math.max(apex, state.worldY);
    if(state.jumpVelocity!==undefined) ticks += advanceWildsJumpTravel(travel, input.deltaSeconds);
    frames++;
  }
  assert.ok(frames<120 && ticks>0);
  return {frames,apex,ticks,metres:ticks*WILDS_FOOT_PACE[mode].step};
}
function approach(hz) {
  let state={...initialPlayState,player:{x:0,z:0}};
  const goal={x:8,z:0};
  let due = WILDS_MOVEMENT_REPEAT_MS;
  for(let frame=1; frame<=hz*10; frame++) {
    const now=frame*1000/hz;
    if(now<due) continue;
    const next=wildsNourishmentApproach(state.player,goal,goal,0);
    const dx=next.x-state.player.x;
    state=applyWildsInput(state,{type:"move-vector",mode:"walk",onFoot:true,x:dx/Math.max(WILDS_FOOT_PACE.walk.step,Math.abs(dx)),z:0});
    if(Math.abs(goal.x-state.player.x)<=.12) return {hz,ms:now,x:state.player.x};
    due=now+WILDS_MOVEMENT_REPEAT_MS;
  }
  assert.fail("open approach timed out");
}
const results = [];
for (const mode of ["walk","run"]) {
  const running = mode === "run", oldStep = running ? .525 : .42;
  const {cycle,step} = WILDS_FOOT_PACE[mode];
  let maxError = 0, samples = 0;
  for (const hz of [30,60,120]) {
    const a = before.createWildsExplorerGait(), b = after.createWildsExplorerGait();
    const original={}, current={};
    let next=0;
    for(let frame=0;frame<hz*10;frame++) {
      const now=frame*1000/hz;
      if(now>=next){
        const power = now < 4500 ? 1 : .6;
        before.recordWildsExplorerStep(a,oldStep*power,now,running);
        after.recordWildsExplorerStep(b,step*power,now,running);
        next+=WILDS_MOVEMENT_REPEAT_MS;
      }
      before.writeWildsExplorerGait(original,a,now);
      after.writeWildsExplorerGait(current,b,now);
      for (const key of ["sway","weight","stride","footPlant"]) maxError=Math.max(maxError,Math.abs(original[key]-current[key]));
      maxError=Math.max(maxError,Math.abs(before.wildsStrideReach(a.step,running)-after.wildsStrideReach(b.step,running)));
      samples++;
    }
  }
  assert.ok(maxError < 1e-10);
  const rate=1000/WILDS_MOVEMENT_REPEAT_MS;
  results.push({mode, samples, maxError, oldSpeed:oldStep*rate, speed:step*rate, metresPerFootfall:cycle/2, footfallsPerSecond:step*rate*2/cycle,
    jump:levelJump(mode), approach: running ? undefined : [30,60,120].map(approach)});
}
console.log(JSON.stringify(results,null,2));

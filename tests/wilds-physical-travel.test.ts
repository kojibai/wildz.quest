import test from "node:test";
import assert from "node:assert/strict";
import { applyWildsInput, initialPlayState } from "../src/features/play/game-state";
import { WILDS_FOOT_PACE, WILDS_MOVEMENT_REPEAT_MS } from "../src/features/play/wilds-movement";
import { advanceWildsJumpTravel, captureWildsJumpTravel } from "../src/features/play/wilds-jump-travel";
import { presentWildsInputFrame } from "../src/features/play/wilds-first-frame";
import { worldInputForKeyboardEvent } from "../src/features/play/world-keyboard-routing";
import { yieldWildzForeground } from "../src/lib/performance/wildz-foreground-yield";

test("accepted map travel matches physical footfalls without changing full-input cadence or the dead zone", () => {
  const state = {...initialPlayState, player: {x:0,z:0}};
  for (const mode of ["walk","run"] as const) {
    const pace = WILDS_FOOT_PACE[mode];
    const cadence = mode === "run" ? .525/5.2 : .42/5.8;
    assert.equal(pace.cycle / 2, mode === "run" ? .8 : .42);
    for (const [x,z] of [[1,0],[1,1],[0,-1],[.6,.8],[.1,0],[.07,0]] as const) {
      const next = applyWildsInput(state,{type:"move-vector",mode,x,z,onFoot:true});
      const amount = Math.hypot(x,z);
      const expected = amount < .08 ? 0 : Math.min(1, amount) * cadence * pace.cycle;
      assert.ok(Math.abs(Math.hypot(next.player.x,next.player.z)-expected) < .000001);
    }
  }
});

test("jump momentum retains the on-foot input clock at different display rates", () => {
  for (const hz of [30,60,120]) {
    const jump = captureWildsJumpTravel({input:{type:"move-vector", x:1,z:0, mode:"run"},at:12},16)!;
    let ticks = 0;
    for(let i=0; i<hz; i++) ticks += advanceWildsJumpTravel(jump,1/hz);
    assert.equal(ticks,Math.floor(1000/WILDS_MOVEMENT_REPEAT_MS));
    assert.ok(Math.abs(ticks*WILDS_FOOT_PACE.run.step-3.59) < WILDS_FOOT_PACE.run.step);
  }
});

test("only the focused world pad forwards directional keys to the held-key movement clock", () => {
  const key = (world:boolean,blocked:boolean,name:string) => worldInputForKeyboardEvent({
    key:name, defaultPrevented:false, target:{
      closest:(selector:string)=>selector.includes("button") || blocked ? {} : null,
      matches:(selector:string)=>world && selector.includes("[data-world-keys]")
    } as unknown as EventTarget
  });
  assert.deepEqual(key(true,false,"ArrowRight"),{type:"move",direction:"east"});
  assert.deepEqual(key(true,false,"a"),{type:"move",direction:"west"});
  assert.equal(key(true,false,"m"),null);
  assert.equal(key(true,true,"ArrowRight"),null);
  assert.equal(key(false,false,"ArrowRight"),null);
});

test("event draws advance only a live world with normal clock ownership, once per rapid burst", () => {
  const draws: unknown[] = [];
  let lost = false;
  const root = {
    frameloop:"always",clock:{running:true},internal:{active:true,priority:0},
    gl:{xr:{isPresenting:false},getContext:()=>({isContextLost:()=>lost}),getRenderTarget:()=>null},
    advance:(...args:unknown[])=>draws.push(args)
  } as unknown as Parameters<typeof presentWildsInputFrame>[0];
  const last = presentWildsInputFrame(root,100,-Infinity);
  assert.equal(last,100);
  assert.equal(presentWildsInputFrame(root,114,last),last);
  presentWildsInputFrame({...root,frameloop:"never"},180,last);
  root.internal.priority=1;
  presentWildsInputFrame(root,200,last);
  root.internal.priority=0;
  lost=true;
  presentWildsInputFrame(root,250,last);
  lost=false;
  presentWildsInputFrame(root,300,last);
  assert.deepEqual(draws,[[100,false],[300,false]]);
});

test("startup slices resume when scheduler continuations work, throw or reject", async t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis,"scheduler");
  t.after(()=>{if(previous) Object.defineProperty(globalThis,"scheduler",previous); else Reflect.deleteProperty(globalThis,"scheduler");});
  for (const failure of ["none","throw","reject"]) {
    let calls=0;
    Object.defineProperty(globalThis,"scheduler",{configurable:true,value:{yield(){
      calls++;
      if(failure==="throw") throw Error("disabled");
      return failure==="reject" ? Promise.reject(Error("cancelled")) : Promise.resolve();
    }}});
    await yieldWildzForeground();
    assert.equal(calls,1);
  }
});

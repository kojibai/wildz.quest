import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { projectWildsAudioScene } from "../src/features/play/wilds-audio-scene";
import { selectWildsAudioProgram } from "../src/features/play/wilds-audio-director";
import { createWildsAudioRuntime } from "../src/features/play/wilds-audio";

const memory = { activeProgramId: null, enteredAt: 0, recent: [] } as const;

describe("Wilds adaptive audio director", () => {
  it("resumes within the gesture and waits for the default device before playback", async () => {
    for (const fail of [false, true]) {
      let resumes = 0, closes = 0, attempts = 0;
      let finish!: () => void;
      const output = new Promise<void>((resolve, reject) => {
        finish = () => fail ? reject(Error("device unavailable")) : resolve();
      });
      const runtime = createWildsAudioRuntime(() => {
        const context = {
          currentTime: 0, destination: {},
          resume: async () => { resumes++; }, close: async () => { closes++; },
          createGain: () => assert.fail(), createOscillator: () => assert.fail()
        };
        return ++attempts === 1 ? { context, output } : context;
      });
      runtime.prepare();
      const unlocking = runtime.unlock();
      assert.equal(resumes, 1);
      await Promise.resolve();
      assert.equal(runtime.isRunning(), false);
      finish();
      await unlocking;
      assert.equal(runtime.isRunning(), !fail);
      if (fail) {
        assert.equal(closes, 1);
        assert.equal(runtime.isPrepared(), false);
        await runtime.unlock();
        assert.equal(runtime.isRunning(), true);
      }
      await runtime.destroy();
      assert.equal(closes, attempts);
    }
  });

  it("retains fallback ambience and avoids repeated offline scene fetches until reconnect", async () => {
    let online = false, attempts = 0, stopped = 0;
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: { get onLine() { return online; } } });
    const param = { setValueAtTime() {}, exponentialRampToValueAtTime() {} };
    const runtime = createWildsAudioRuntime(() => ({ currentTime: 0, destination: {}, resume: async () => {}, close: async () => {},
      createOscillator: () => ({ type: "sine", frequency: param, connect() {}, disconnect() {}, start() {}, stop() { stopped++; } }),
      createGain: () => ({ gain: param, connect() {}, disconnect() {} }), decodeAudioData: async () => ({}),
      createBufferSource: () => ({ buffer: null, connect() {}, disconnect() {}, start() {}, stop() {} })
    }), async () => { attempts++; if (!online) throw Error("offline"); return { ok: true, arrayBuffer: async () => new ArrayBuffer(1) }; });
    try {
      await runtime.unlock(); runtime.startAmbience();
      const scene = projectWildsAudioScene({ position: { x: 80, z: 80 } });
      await assert.doesNotReject(runtime.setScene(scene));
      const firstAttempts = attempts;
      assert.ok(firstAttempts > 0);
      for (let i = 0; i < 50; i++) await runtime.setScene({ ...scene });
      assert.equal(attempts, firstAttempts, "walking cannot continuously retry unavailable optional files");
      assert.equal(runtime.activeProgramId(), null);
      assert.equal(stopped, 0, "working synthesized ambience is preserved");
      online = true;
      assert.equal(await runtime.setScene(scene), "biome-heartwood");
      assert.ok(attempts > firstAttempts);
      assert.ok(stopped > 0, "decoded ambience replaces the fallback after reconnect");
    } finally {
      await runtime.destroy();
      if (descriptor) Object.defineProperty(globalThis, "navigator", descriptor);
      else Reflect.deleteProperty(globalThis, "navigator");
    }
  });
  it("cancels a pending scene load when its audio context is destroyed during reload",async()=>{
    let release!:()=>void,decodes=0;
    const pendingFetch=new Promise<void>(resolve=>{release=resolve;});
    const param={setValueAtTime(){},exponentialRampToValueAtTime(){}};
    const runtime=createWildsAudioRuntime(()=>({currentTime:0,destination:{},resume:async()=>{},close:async()=>{},
      createOscillator:()=>({type:'sine',frequency:param,connect(){},disconnect(){},start(){},stop(){}}),
      createGain:()=>({gain:param,connect(){},disconnect(){}}),
      decodeAudioData:async()=>{decodes++;return {};},
      createBufferSource:()=>({buffer:null,connect(){},disconnect(){},start(){},stop(){}})
    }),async()=>{await pendingFetch;return {ok:true,arrayBuffer:async()=>new ArrayBuffer(1)};});
    await runtime.unlock();
    const loading=runtime.setScene(projectWildsAudioScene({position:{x:80,z:80}}));
    await runtime.destroy();release();
    await assert.doesNotReject(loading);assert.equal(decodes,0);assert.equal(runtime.activeProgramId(),null);
  });
  it("makes the center Mortal Arena the dominant final-combat score", () => {
    const scene = projectWildsAudioScene({
      position: { x: 0, z: 0 }, districtId: "dawn-commons", activity: "combat",
      threat: 1, combatPhase: "final", vitalityBand: "critical", memorial: false,
      weather: "clear", time: "day", biome: "heartwood", reducedMotion: false
    });
    assert.equal(scene.landmark, "mortal-arena");
    assert.equal(selectWildsAudioProgram(scene, memory, 9_000).id, "mortal-arena-final");
  });

  it("moves from exploration through arena approach without coordinate ambiguity", () => {
    assert.equal(projectWildsAudioScene({ position: { x: 13, z: 0 } }).landmark, null);
    assert.equal(projectWildsAudioScene({ position: { x: 12, z: 0 } }).landmark, "mortal-arena");
    const approach = projectWildsAudioScene({ position: { x: 16, z: 0 }, activity: "travel", threat: .2 });
    assert.equal(approach.arenaProximity, "near");
    assert.equal(selectWildsAudioProgram(approach, memory, 9_000).id, "mortal-arena-approach");
    assert.equal(selectWildsAudioProgram(projectWildsAudioScene({ position: { x: 0, z: 0 }, activity: "idle" }), memory, 9_000).id, "mortal-arena-idle");
  });

  it("prioritizes retirement and sacrifice memorials over combat", () => {
    const retirement = projectWildsAudioScene({ position: { x: 0, z: 0 }, activity: "combat", combatPhase: "final", vitalityBand: "retired", memorial: true });
    assert.equal(selectWildsAudioProgram(retirement, memory, 9_000).id, "canonical-retirement");
    const sacrifice = { ...retirement, vitalityBand: "critical" as const, victorySacrifice: true };
    assert.equal(selectWildsAudioProgram(sacrifice, memory, 9_000).id, "victory-sacrifice");
  });

  it("holds an equal-priority program briefly to prevent musical flicker", () => {
    const scene = projectWildsAudioScene({ position: { x: 80, z: 80 }, districtId: "mosslight-atelier", activity: "idle" });
    const held = selectWildsAudioProgram(scene, { activeProgramId: "district-dawn-commons", enteredAt: 7_000, recent: [] }, 9_000);
    assert.equal(held.id, "district-dawn-commons");
    assert.equal(selectWildsAudioProgram(scene, { activeProgramId: "district-dawn-commons", enteredAt: 1_000, recent: [] }, 9_000).id, "district-mosslight-atelier");
  });

  it("lets weather color exploration without replacing its musical identity", () => {
    const scene = projectWildsAudioScene({ position: { x: 80, z: 80 }, weather: "pollen-drift", activity: "travel" });
    const program = selectWildsAudioProgram(scene, memory, 9_000);
    assert.equal(program.id, "biome-heartwood");
    assert.deepEqual(program.layers, ["exploration-theme", "forest-ambience", "weather-pollen"]);
  });

  it("crossfades decoded location layers and leaves effects independently playable", async () => {
    const starts: string[] = [];
    const ramps: number[] = [];
    const param = {
      setValueAtTime(value: number) { ramps.push(value); },
      exponentialRampToValueAtTime(value: number) { ramps.push(value); }
    };
    const runtime = createWildsAudioRuntime(() => ({
      currentTime: 10, destination: {}, resume: async () => {}, close: async () => {},
      createOscillator: () => ({ type: "sine", frequency: param, connect() {}, disconnect() {}, start() {}, stop() {} }),
      createGain: () => ({ gain: param, connect() {}, disconnect() {} }),
      decodeAudioData: async (data) => ({ id: new Uint8Array(data)[0] }),
      createBufferSource: () => ({ buffer: null, loop: false, connect() {}, disconnect() {}, start() { starts.push("buffer"); }, stop() {} })
    }), async (path) => ({ ok: true, arrayBuffer: async () => new Uint8Array([path.includes("boss") ? 2 : 1]).buffer }));
    await runtime.unlock();
    await runtime.setScene(projectWildsAudioScene({ position: { x: 80, z: 80 } }));
    await runtime.preload(["strike-slice"]);
    runtime.play("battle-hit");
    await runtime.setScene(projectWildsAudioScene({ position: { x: 0, z: 0 }, activity: "combat", combatPhase: "final" }));
    assert.ok(starts.length >= 4);
    assert.ok(ramps.some((value) => value === .72 * .3));
    assert.equal(runtime.activeProgramId(), "mortal-arena-final");
  });

  it("keeps the latest scene when an earlier decode finishes later", async () => {
    let releaseArena!: () => void;
    const arenaDecode = new Promise<void>((resolve) => { releaseArena = resolve; });
    const starts: string[] = [];
    const param = { setValueAtTime() {}, exponentialRampToValueAtTime() {} };
    const runtime = createWildsAudioRuntime(() => ({
      currentTime: 10, destination: {}, resume: async () => {}, close: async () => {},
      createOscillator: () => ({ type: "sine", frequency: param, connect() {}, disconnect() {}, start() {}, stop() {} }),
      createGain: () => ({ gain: param, connect() {}, disconnect() {} }),
      decodeAudioData: async (data) => ({ id: new Uint8Array(data)[0] }),
      createBufferSource: () => ({ buffer: null, connect() {}, disconnect() {}, start() { starts.push("buffer"); }, stop() {} })
    }), async (path) => ({
      ok: true,
      arrayBuffer: async () => {
        if (path.includes("mortal-arena-boss")) await arenaDecode;
        return new Uint8Array([1]).buffer;
      }
    }));
    await runtime.unlock();
    const arena = runtime.setScene(projectWildsAudioScene({ position: { x: 0, z: 0 }, activity: "combat", combatPhase: "final" }));
    await runtime.setScene(projectWildsAudioScene({ position: { x: 80, z: 80 } }));
    const startsAfterExploration = starts.length;
    assert.equal(runtime.activeProgramId(), "biome-heartwood");
    releaseArena();
    await arena;
    assert.equal(runtime.activeProgramId(), "biome-heartwood");
    assert.equal(starts.length, startsAfterExploration, "a stale scene must not start audio sources");
    await runtime.destroy();
  });
});

it("resumes interrupted music in place and reuses decoded layers after a closed context",async()=>{
  let state="suspended", contexts=0, starts=0, reads=0;
  const param={setValueAtTime(){},exponentialRampToValueAtTime(){}};
  const runtime=createWildsAudioRuntime(()=>{
    contexts++;
    state="suspended";
    return {currentTime:12,destination:{},get state(){return state;},
      resume:async()=>{state="running";},close:async()=>{state="closed";},
      createGain:()=>({gain:param,connect(){},disconnect(){}}),
      createOscillator:()=>({type:"sine",frequency:param,connect(){},disconnect(){},start(){},stop(){}}),
      decodeAudioData:async()=>({}),
      createBufferSource:()=>({buffer:null,connect(){},disconnect(){},start(){starts++;},stop(){}})};
  },async()=>{reads++;return {ok:true,arrayBuffer:async()=>new ArrayBuffer(1)};});
  const scene=projectWildsAudioScene({position:{x:80,z:80}});
  await runtime.unlock();
  await runtime.setScene(scene);
  const first={starts,reads};
  assert.ok(starts>0);
  state="interrupted";
  await runtime.unlock();
  await runtime.setScene(scene);
  assert.equal(contexts,1);
  assert.deepEqual({starts,reads},first);
  state="closed";
  await runtime.unlock();
  assert.equal(contexts,2);
  assert.equal(runtime.activeProgramId(),null);
  await runtime.setScene(scene);
  assert.equal(starts,first.starts*2);
  assert.equal(reads,first.reads);
  await runtime.destroy();
});

it("softens both startup bass tones and the first decoded mix without restarting on movement", async () => {
  const gains: Array<[string,number,number][]> = [];
  const stops: number[] = [];
  const starts: number[] = [];
  let now = 10;
  const param = {setValueAtTime() {}, exponentialRampToValueAtTime() {}};
  const runtime = createWildsAudioRuntime(() => ({
    get currentTime() { return now; }, destination: {}, resume: async () => {}, close: async () => {},
    createOscillator: () => ({ type: "sine", frequency: param, connect(){}, disconnect(){},
      start(time = 0){ starts.push(time); }, stop(time = 0){ stops.push(time); } }),
    createGain() {
      const events: [string,number,number][] = [];
      gains.push(events);
      return { connect(){}, disconnect(){}, gain:{
        setValueAtTime(v,t) { events.push(["set",v,t]); },
        linearRampToValueAtTime(v,t) { events.push(["linear",v,t]); },
        exponentialRampToValueAtTime(v,t) { events.push(["exp",v,t]); },
        cancelAndHoldAtTime(t) { events.push(["hold",0,t]); }
      }};
    },
    decodeAudioData: async () => ({}),
    createBufferSource: () => ({buffer:null,connect(){},disconnect(){},start(time=0){ starts.push(time); },stop(){}})
  }), async () => ({ok:true,arrayBuffer:async()=>new ArrayBuffer(1)}));
  await runtime.unlock();
  runtime.startAmbience();
  assert.deepEqual(starts,[10,10]);
  for (const events of gains) {
    assert.deepEqual(events[0],["set",0,10]);
    assert.ok(events[1]![1] < events[3]![1] * .1);
    assert.equal(events[3]![2],11.2);
  }
  now = 10.15;
  const scene = projectWildsAudioScene({position:{x:80,z:80}});
  await runtime.setScene(scene);
  assert.deepEqual(stops,[now+.08,now+.08]);
  assert.deepEqual(gains[0]!.slice(-2),[["hold",0,now],["linear",0,now+.08]]);
  assert.ok(gains.length > 2);
  assert.deepEqual(gains[2]![0],["set",0,now]);
  assert.equal(gains[2]!.at(-1)![1],.72*.3);
  const before = structuredClone(gains);
  runtime.setSettings({master:.72,effects:.5,music:.3,ambience:.42,muted:false});
  runtime.startAmbience();
  await runtime.setScene({...scene,position:{x:81,z:80}});
  assert.deepEqual(gains,before);
  await runtime.destroy();
});

it("crossing a doorway filters the ambience without restarting any sources",async()=>{
  let starts=0, filters=0, disconnected=0;
  const frequencies:number[]=[];
  const param={setValueAtTime(){},exponentialRampToValueAtTime(){}};
  const runtime=createWildsAudioRuntime(()=>({currentTime:1,destination:{},resume:async()=>{},close:async()=>{},
    createOscillator:()=>({type:"sine",frequency:param,connect(){},disconnect(){},start(){},stop(){}}),
    createGain:()=>({gain:param,connect(){},disconnect(){}}),
    createBiquadFilter:()=>{filters++;return {type:"lowpass",Q:param,
      frequency:{...param,exponentialRampToValueAtTime(value){frequencies.push(value);}},
      connect(){},disconnect(){disconnected++;}};},
    decodeAudioData:async()=>({}),
    createBufferSource:()=>({buffer:null,connect(){},disconnect(){},start(){starts++;},stop(){}})
  }),async()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(1)}));
  await runtime.unlock();
  const scene=projectWildsAudioScene({position:{x:80,z:80}});
  await runtime.setScene(scene);
  const initial=starts;
  assert.ok(initial>=2);
  for(let i=0;i<100;i++)await runtime.setScene({...scene,underRoof:true});
  await runtime.setScene(scene);
  const cave=projectWildsAudioScene({...scene,underground:true});
  assert.equal(cave.underRoof,undefined);
  await runtime.setScene(cave);
  await runtime.setScene(cave);
  await runtime.setScene(scene);
  assert.equal(starts,initial);
  assert.equal(filters,1);
  assert.deepEqual(frequencies,[1650,20000,1650,20000]);
  await runtime.destroy();
  assert.equal(disconnected,1);
});

it("dream effects use the existing gesture, bounded effect budget and mute even when offline",async()=>{
  let starts=0,active=0;
  const param={setValueAtTime(){},exponentialRampToValueAtTime(){}};
  const runtime=createWildsAudioRuntime(()=>({
    currentTime:1,destination:{},resume:async()=>{},close:async()=>{},
    createGain:()=>({gain:param,connect(){},disconnect(){}}),
    createOscillator:()=>({type:"sine",frequency:param,connect(){active++;},disconnect(){active--;},start(){starts++;},stop(){}})
  }),async()=>assert.fail("dream effects do not fetch audio"));
  const settings={master:1,music:0,ambience:0,effects:1,muted:false};
  runtime.play("dream-enter");
  assert.equal(starts,0);
  await runtime.unlock();
  runtime.setSettings(settings);
  runtime.play("dream-enter");
  assert.equal(starts,4);
  for(let i=0;i<500;i++)runtime.play("dream-center");
  assert.equal(active,16);
  const before=starts;
  runtime.setSettings({...settings,effects:0});
  runtime.play("dream-break");
  assert.equal(active,0);
  runtime.setSettings({...settings,muted:true});
  runtime.play("dream-vision");
  assert.equal(starts,before);
  await runtime.destroy();
});

it("walking shares a stalled music load and an online failure cannot retry on every step", async t => {
  let now = 10, requests = 0, working = false, started = 0;
  t.mock.method(performance, "now", () => now);
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const param = { setValueAtTime() {}, exponentialRampToValueAtTime() {} };
  const runtime = createWildsAudioRuntime(() => ({
    currentTime: 0, destination: {}, resume: async () => {}, close: async () => {},
    createOscillator: () => ({type:"sine",frequency:param,connect(){},disconnect(){},start(){},stop(){}}),
    createGain: () => ({gain:param,connect(){},disconnect(){}}),
    decodeAudioData: async () => ({}),
    createBufferSource: () => ({buffer:null,connect(){},disconnect(){},start(){started++;},stop(){}})
  }), async () => {
    requests++;
    await gate;
    if (!working) throw Error("503");
    return {ok:true,arrayBuffer:async()=>new ArrayBuffer(1)};
  });
  await runtime.unlock();
  const move = (x: number) => runtime.setScene(projectWildsAudioScene({position:{x,z:80}}));
  const pending = move(80);
  const first = requests;
  assert.ok(first > 0);
  for (let i=0;i<100;i++) assert.equal(move(i), pending);
  assert.equal(requests, first);
  release();
  assert.equal(await pending, null);
  for (let i=0;i<100;i++) await move(i);
  assert.equal(requests, first);
  assert.equal(started, 0);
  now += 4001;
  working = true;
  assert.equal(await move(80), "biome-heartwood");
  assert.equal(requests, first*2);
  assert.equal(started, first);
  await runtime.destroy();
});

it("crossfades only changed layers and carries the running forest loop into the arena", async () => {
  let starts = 0, stops = 0;
  const param = { setValueAtTime() {}, exponentialRampToValueAtTime() {} };
  const runtime = createWildsAudioRuntime(() => ({
    currentTime: 1, destination: {}, resume: async () => {}, close: async () => {},
    createOscillator: () => assert.fail(),
    createGain: () => ({ gain: param, connect() {}, disconnect() {} }),
    decodeAudioData: async () => ({}),
    createBufferSource: () => ({ buffer: null, connect() {}, disconnect() {}, start() { starts++; }, stop() { stops++; } })
  }), async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(1) }));
  await runtime.unlock();
  const scene = { ...projectWildsAudioScene({ position: { x: 80, z: 80 } }), landmark: null, districtId: null, arenaProximity: "far" as const };
  await runtime.setScene(scene);
  assert.equal(starts, 2);
  assert.equal(await runtime.setScene({ ...scene, landmark: "mortal-arena" }), "mortal-arena-idle");
  assert.equal(starts, 3);
  assert.equal(stops, 1);
  await runtime.destroy();
});

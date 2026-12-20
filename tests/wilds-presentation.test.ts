import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  rendererBudgetStatus,
  selectWildsQualityProfile
} from "../src/features/play/wilds-quality-profile";
import {
  activeWildsVisualEvents,
  appendWildsVisualEvent
} from "../src/features/play/wilds-visual-events";
import {
  DEFAULT_WILDS_AUDIO_SETTINGS,
  audioAssetIdForCue,
  audioCuesForTransition,
  createWildsAudioRuntime,
  normalizeWildsAudioSettings
} from "../src/features/play/wilds-audio";
import { readFileSync } from "node:fs";

describe("Wilds presentation quality", () => {
  it("mounts a single responsive campaign owner", () => {
    const campaign = readFileSync(`${process.cwd()}/src/features/play/PlayCampaign.tsx`, "utf8");
    assert.equal(campaign.match(/export function PlayCampaign\b/g)?.length, 1);
    assert.match(campaign, /useWildsQualityProfile/);
    assert.match(campaign, /onFrameSample=\{reportFrameSample\}/);
    assert.doesNotMatch(campaign, /compactLayout|PublicStorefront/);
  });

  it("selects bounded mobile and desktop profiles", () => {
    assert.equal(selectWildsQualityProfile({ width: 390, hardwareConcurrency: 4, deviceMemory: 4, reducedMotion: false }).tier, "medium");
    assert.equal(selectWildsQualityProfile({ width: 360, hardwareConcurrency: 2, deviceMemory: 2, reducedMotion: false }).dpr, 1);
    assert.equal(selectWildsQualityProfile({ width: 1440, hardwareConcurrency: 12, deviceMemory: 8, reducedMotion: false }).dpr, 1.5);
    assert.equal(selectWildsQualityProfile({ width: 1440, hardwareConcurrency: 12, deviceMemory: 8, reducedMotion: true }).particles, 0.35);
  });

  it("reports renderer budget violations", () => {
    const profile = selectWildsQualityProfile({ width: 390, hardwareConcurrency: 4, deviceMemory: 4, reducedMotion: false });
    assert.deepEqual(rendererBudgetStatus(profile, { calls: 45, triangles: 43_672 }), {
      withinBudget: true,
      drawCallRatio: 0.28125,
      triangleRatio: 0.2426222222222222
    });
    assert.equal(rendererBudgetStatus(profile, { calls: 158, triangles: 100_000 }).withinBudget, true);
    assert.equal(rendererBudgetStatus(profile, { calls: 161, triangles: 100_000 }).withinBudget, false);
  });
});

describe("Wilds visual events", () => {
  it("deduplicates, expires, and bounds presentation events", () => {
    const first = appendWildsVisualEvent([], {
      id: "scan-1",
      kind: "search",
      createdAt: 100,
      durationMs: 800,
      intensity: 0.7
    }, 100);
    const duplicate = appendWildsVisualEvent(first, {
      id: "scan-1",
      kind: "search",
      createdAt: 120,
      durationMs: 800,
      intensity: 1
    }, 120);
    assert.equal(duplicate.length, 1);
    let events = duplicate;
    for (let index = 0; index < 40; index += 1) {
      events = appendWildsVisualEvent(events, {
        id: `impact-${index}`,
        kind: "impact",
        createdAt: 200 + index,
        durationMs: 900,
        intensity: 1
      }, 200 + index);
    }
    assert.equal(events.length, 24);
    assert.equal(activeWildsVisualEvents(events, 2_000).length, 0);
  });
});

describe("Wilds synthesized audio", () => {
  it("normalizes persisted audio settings", () => {
    assert.deepEqual(normalizeWildsAudioSettings({
      master: 2,
      effects: -1,
      ambience: 0.4,
      music: 0.3,
      muted: true
    }), {
      master: 1,
      effects: 0,
      ambience: 0.4,
      music: 0.3,
      muted: true
    });
    assert.deepEqual(normalizeWildsAudioSettings(null), DEFAULT_WILDS_AUDIO_SETTINGS);
  });

  it("maps encounter changes onto intentional cues", () => {
    assert.deepEqual(
      audioCuesForTransition(
        { phase: "idle", proximity: "cold" },
        { phase: "hint", proximity: "hot" }
      ),
      ["search", "proximity-hot", "rustle"]
    );
    assert.deepEqual(
      audioCuesForTransition(
        { phase: "capsule", proximity: "hot" },
        { phase: "sealed", proximity: "hot" }
      ),
      ["seal"]
    );
    assert.deepEqual(
      audioCuesForTransition(
        { phase: "hint", proximity: "warm" },
        { phase: "hint", proximity: "hot" }
      ),
      ["proximity-hot", "foliage-surge"]
    );
  });

  it("routes proof sealing through the exact Receiz signature recording", () => {
    assert.equal(audioAssetIdForCue("seal"), "receiz-kai-turah-signature");
    assert.equal(audioAssetIdForCue("confirm"), "ui-confirm");
    assert.equal(audioAssetIdForCue("battle-hit"), "strike-slice");
  });

  it("plays an admitted recording when its decoded buffer is ready", async () => {
    const calls: string[] = [];
    const audioParam = { setValueAtTime() {}, exponentialRampToValueAtTime() {} };
    const runtime = createWildsAudioRuntime(() => ({
      currentTime: 0,
      destination: {},
      resume: async () => {},
      close: async () => {},
      createOscillator: () => ({ type: "sine", frequency: audioParam, connect() {}, disconnect() {}, start() { calls.push("oscillator"); }, stop() {} }),
      createGain: () => ({ gain: audioParam, connect() {}, disconnect() {} }),
      decodeAudioData: async () => ({ duration: 1 }),
      createBufferSource: () => ({ buffer: null, connect() {}, disconnect() {}, start() { calls.push("buffer"); }, stop() {} })
    }), async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) }));
    await runtime.unlock();
    await runtime.preload(["receiz-kai-turah-signature"]);
    runtime.play("seal");
    assert.deepEqual(calls, ["buffer"]);
  });

  it("prepares audio before input without resuming or playing until unlock", async () => {
    const calls: string[] = [];
    const audioParam = { setValueAtTime() {}, exponentialRampToValueAtTime() {} };
    const runtime = createWildsAudioRuntime(() => {
      calls.push("create");
      return {
        currentTime: 0,
        destination: {},
        resume: async () => { calls.push("resume"); },
        close: async () => { calls.push("close"); },
        createOscillator: () => ({
          type: "sine", frequency: audioParam, connect() {}, disconnect() {},
          start() { calls.push("play"); }, stop() {}
        }),
        createGain: () => ({ gain: audioParam, connect() {}, disconnect() {} })
      };
    });
    runtime.prepare();
    runtime.prepare();
    runtime.play("battle-hit");
    assert.deepEqual(calls, ["create"]);
    await runtime.unlock();
    runtime.play("battle-hit");
    await runtime.destroy();
    assert.deepEqual(calls, ["create", "resume", "play", "close"]);
  });

  it("destroys every synthesized audio resource", async () => {
    const calls: string[] = [];
    const audioParam = {
      setValueAtTime() {},
      exponentialRampToValueAtTime() {}
    };
    const runtime = createWildsAudioRuntime(() => ({
      currentTime: 0,
      destination: {},
      resume: async () => { calls.push("resume"); },
      close: async () => { calls.push("close"); },
      createOscillator: () => ({
        type: "sine",
        frequency: audioParam,
        connect() {},
        disconnect() {},
        start() {},
        stop() { calls.push("stop"); }
      }),
      createGain: () => ({
        gain: audioParam,
        connect() {},
        disconnect() {}
      })
    }));
    await runtime.unlock();
    runtime.play("search");
    await runtime.destroy();
    assert.deepEqual(calls, ["resume", "stop", "close"]);
  });
});

it("companion gestures sound immediately, coalesce rapid ticks and leave room for selection", async () => {
  const starts: number[] = [];
  const stops: number[] = [];
  const peaks: number[] = [];
  const param = { setValueAtTime() {}, exponentialRampToValueAtTime() {} };
  const context = {
    currentTime: 1, destination: {}, resume: async () => {}, close: async () => {},
    createOscillator: () => ({
      type: "sine", frequency: param, connect() {}, disconnect() {},
      start(at = 0) { starts.push(at); }, stop(at = 0) { stops.push(at); }
    }),
    createGain: () => ({
      gain: { ...param, linearRampToValueAtTime(_value: number, at: number) { peaks.push(at); } },
      connect() {}, disconnect() {}
    })
  };
  const runtime = createWildsAudioRuntime(() => context);
  await runtime.unlock();
  runtime.play("companion-detent");
  context.currentTime += .01;
  runtime.play("companion-detent");
  assert.deepEqual(starts, [1]);
  assert.ok(peaks[2]! > 1 && peaks[2]! < 1.01);
  context.currentTime = 1.1;
  runtime.play("companion-lift");
  context.currentTime = 1.3;
  runtime.play("companion-choose");
  assert.deepEqual(starts.slice(0, 3), [1, 1.1, 1.3]);
  const phi = (1 + Math.sqrt(5)) / 2;
  const tick = stops[0]! - 1;
  assert.ok(Math.abs(stops[1]! - 1.1 - tick * phi) < 1e-6);
  assert.ok(Math.abs(stops[2]! - 1.3 - tick * phi ** 2) < 1e-6);
  assert.ok(Math.abs(starts[3]! - 1.3 - tick) < 1e-6);
  runtime.setSettings({ ...DEFAULT_WILDS_AUDIO_SETTINGS, effects: 0 });
  runtime.play("companion-tap");
  runtime.setSettings({ ...DEFAULT_WILDS_AUDIO_SETTINGS, muted: true });
  runtime.play("companion-close");
  assert.equal(starts.length, 4);
});

it("keeps tap and decoded effect nodes bounded when the device delays ended events", async () => {
  let sources = 0, gains = 0, started = 0;
  const param = {setValueAtTime() {}, exponentialRampToValueAtTime() {}};
  const live = new Set<{onended?: (()=>void) | null}>();
  const makeSource = () => {
    sources++;
    const source = {
      onended: null as (()=>void) | null, connect() {}, start() { started++; }, stop() {},
      disconnect() { sources--; live.delete(source); }
    };
    live.add(source);
    return source;
  };
  const context = {
    state:"running", currentTime: 1, destination: {}, resume: async () => {}, close: async () => {},
    createOscillator: () => Object.assign(makeSource(), {type:"sine",frequency:param}),
    createBufferSource: () => Object.assign(makeSource(), {buffer:null}),
    decodeAudioData: async () => ({}),
    createGain() { gains++; return {gain:param,connect(){},disconnect(){gains--;}}; }
  };
  const runtime = createWildsAudioRuntime(() => context, async () => ({ok:true,arrayBuffer:async()=>new ArrayBuffer(1)}));
  await runtime.unlock();
  await runtime.preload(["strike-slice"]);
  for (let i=0;i<10_000;i++) runtime.play(i%2 ? "companion-tap" : "battle-hit");
  assert.equal(started,10_000);
  assert.equal(sources,16);
  assert.equal(gains,16);
  for (const source of live) source.onended?.();
  assert.equal(sources,0);
  assert.equal(gains,0);
  context.state="interrupted";
  for (let i=0;i<1_000;i++) runtime.play("companion-tap");
  assert.equal(started,10_000);
  context.state="running";
  runtime.play("companion-tap");
  assert.equal(started,10_001);
  await runtime.destroy();
  assert.equal(sources,0);
  assert.equal(gains,0);
});

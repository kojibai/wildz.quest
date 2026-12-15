"use client";

import { voiceCache, voiceGraph } from "./local-voice-assets";
import { canWarmWorldModel } from "./creature-mind-runtime";
import { wildzNeuralVoiceDelivery, type wildzStreamingVoiceProfile } from "@/lib/receiz/wildz-voice-lock";

type ProofVoiceProfile = ReturnType<typeof wildzStreamingVoiceProfile>;
export type RenderedVoice = Readonly<{ samples: Float32Array<ArrayBuffer>; sampleRate: number }>;
type WorkerReply =
  | Readonly<{ type: "ready"; setupMs?: number; backend?: "webgpu" | "wasm" }>
  | Readonly<{ type: "unavailable" }>
  | Readonly<{ type:"rendering"; id:number; tokens:number; textMs?:number }>
  | Readonly<{ type: "rendered"; id: number; samples: ArrayBuffer; sampleRate: number; backend?: "webgpu" | "wasm" }>
  | Readonly<{ type: "render_failed"; id: number }>;

let worker: Worker | null = null;
let preparing = false;
let preparingAt = 0;
let startupMs = 0;
let setupMs: number | undefined;
let ready = false;
let backend: "webgpu" | "wasm" = "wasm";
let requestId = 0;
export const neuralRenderTimeoutMs = 15_000;
const pending = new Map<number, {
  resolve: (voice: RenderedVoice) => void;
  reject: () => void;
  expire: () => void;
  cleanup:()=>void;
  onRendering?:(tokens:number, startupMs:number, setupMs?:number, textMs?:number)=>void;
}>();

// Both phrases are posted immediately. Kokoro processes them serially, so
// charge the watchdog to the head only. Dropping a queued preview must not
// buy a stalled render more time.
let renderTimer:number | undefined;
function watchHead() {
  const head = pending.values().next().value;
  renderTimer = head && window.setTimeout(head.expire, neuralRenderTimeoutMs);
}

function release(id:number) {
  const request=pending.get(id);
  if (!request) return;
  const active=pending.keys().next().value===id;
  pending.delete(id);
  request.cleanup();
  if (active) {
    window.clearTimeout(renderTimer);
    watchHead();
  }
  return request;
}

// Gameplay, chat and field lines share the same device policy. On phones
// leave the graph unallocated until an actual line needs synthesis.
export function warmLocalNeuralVoice() {
  if (typeof navigator !== "undefined" && !canWarmWorldModel(navigator)) return false;
  return prepareLocalNeuralVoice();
}

// Only explicit, audible microphone sessions can ask to reuse an installed
// graph on mobile. Read its key, never the 88 MiB response body. No model
// request is made on an install miss or after the session has ended.
export async function prepareInstalledCallVoice(active: () => boolean) {
  if (worker || typeof window === "undefined" || typeof document === "undefined" || document.hidden) return;
  try {
    // Even accessing the CacheStorage getter can fail in private browsing.
    const storage = window.caches;
    if (!storage) return;
    for (const name of [voiceCache, "transformers-cache"]) {
      if (!active() || worker || document.hidden) return;
      if (!await storage.has(name)) continue;
      const cache = await storage.open(name);
      if ((await cache.keys(voiceGraph)).length) {
        if (active() && !worker && !document.hidden) prepareLocalNeuralVoice();
        return;
      }
    }
  } catch { /* Storage access is optional. Actual playback can still render. */ }
}

let removeLifecycle: (()=>void) | undefined;
function disposeRenderer() {
  removeLifecycle?.();
  removeLifecycle=undefined;
  ready=false;
  preparing=false;
  worker?.terminate();
  worker=null;
  window.clearTimeout(renderTimer);
  renderTimer=undefined;
  for (const request of pending.values()) {
    request.cleanup();
    request.reject();
  }
  pending.clear();
}

function ensureWorker() {
  if (typeof document!=="undefined" && document.hidden) return null;
  if (worker || typeof window === "undefined" || typeof Worker === "undefined") return worker;
  try {
    worker = new Worker(new URL("./local-neural-voice.worker.ts", import.meta.url), {
      name: "wildz-proof-voice",
      type: "module"
    });
  } catch { return null; }
  const instance = worker;
  if (typeof document!=="undefined" && typeof document.addEventListener==="function" && typeof navigator!=="undefined" && !canWarmWorldModel(navigator)) {
    const hide=()=>{ if(document.hidden && worker===instance) disposeRenderer(); };
    document.addEventListener("visibilitychange",hide);
    window.addEventListener("pagehide",disposeRenderer);
    removeLifecycle=()=>{
      document.removeEventListener("visibilitychange",hide);
      window.removeEventListener("pagehide",disposeRenderer);
    };
  }
  worker.addEventListener("message", (event: MessageEvent<WorkerReply>) => {
    if (worker !== instance) return;
    if (event.data.type === "ready") {
      startupMs = performance.now() - preparingAt;
      setupMs = event.data.setupMs;
      ready = true;
      backend = event.data.backend ?? "wasm";
      preparing = false;
      window.dispatchEvent(new Event("wildz-local-neural-voice-ready"));
      return;
    }
    if (event.data.type === "unavailable") {
      ready = false;
      preparing = false;
      window.dispatchEvent(new Event("wildz-local-neural-voice-unavailable"));
      return;
    }
    if (!("id" in event.data)) return;
    if (event.data.type==="rendering") {
      pending.get(event.data.id)?.onRendering?.(event.data.tokens, startupMs, setupMs, event.data.textMs);
      return;
    }
    const request=release(event.data.id);
    if (!request) return;
    if (event.data.type === "rendered") {
      backend = event.data.backend ?? backend;
      request.resolve({
        samples: new Float32Array(event.data.samples),
        sampleRate: event.data.sampleRate
      });
    } else request.reject();
  });
  worker.addEventListener("error", () => {
    if (worker !== instance) return;
    disposeRenderer();
    window.dispatchEvent(new Event("wildz-local-neural-voice-unavailable"));
  });
  return worker;
}

/** Starts only the isolated acoustic worker; it never blocks proof, UI, or play. */
export function prepareLocalNeuralVoice() {
  const localWorker = ensureWorker();
  if (!localWorker) return false;
  if (ready || preparing) return true;
  preparingAt = performance.now();
  preparing = true;
  localWorker.postMessage({ type: "prepare" });
  return true;
}

export function localNeuralVoiceStarted() {
  return preparing || ready;
}

export function localNeuralVoiceIdle(includeStarting = false) {
  return (ready || (includeStarting && preparing)) && !pending.size;
}

export function localNeuralVoiceReady() {
  return ready;
}

export function localNeuralVoiceBackend() {
  return backend;
}

// Compute once per turn, even when every phrase reuses prior audio.
export function momentCadence(profile: ProofVoiceProfile, speakingUPulse: number) {
  const momentSeed = (Math.trunc(speakingUPulse) ^ Math.imul(profile.seed, 0x9e3779b1)) >>> 0;
  return .992 + ((momentSeed >>> 9) % 17) / 1_000;
}

/** Renders words already authored by the proof Twin. The renderer has no semantic authority. */
export function renderLocalNeuralVoice(
  text: string,
  profile: ProofVoiceProfile,
  signal?: AbortSignal,
  temperament?: string,
  startWhilePreparing = false,
  onRendering?:(tokens:number, startupMs:number, setupMs?:number, textMs?:number)=>void
): Promise<RenderedVoice> {
  if(signal?.aborted)return Promise.reject(new Error("wildz_local_neural_voice_canceled"));
  const localWorker = ensureWorker();
  // The worker serializes render requests and awaits the same renderer()
  // promise as prepare. A short private address can queue behind startup
  // without falling back to synthesizing the whole greeting.
  if (!localWorker || (!ready && !(startWhilePreparing && prepareLocalNeuralVoice()))) return Promise.reject(new Error("wildz_local_neural_voice_not_ready"));
  const id = ++requestId;
  const delivery = wildzNeuralVoiceDelivery(profile, temperament);
  return new Promise<RenderedVoice>((resolve, reject) => {
    const interrupt = (timedOut=false) => {
      // A leader swap invalidates just this utterance. The same Kokoro
      // graph and voice vectors serve every card. Replies without an active
      // request are discarded, even if WASM completed before seeing cancel.
      if (timedOut && worker === localWorker && !pending.size) {
        disposeRenderer();
      } else localWorker.postMessage({ type: "cancel", id });
    };
    const cancel=()=>{
      if (!release(id)) return;
      interrupt();reject(new Error("wildz_local_neural_voice_canceled"));
    };
    const expire = () => {
      if (!release(id)) return;
      interrupt(true);
      reject(new Error("wildz_local_neural_voice_timeout"));
    };
    pending.set(id, { resolve, onRendering, reject: () => reject(new Error("wildz_local_neural_voice_failed")), expire, cleanup:()=>signal?.removeEventListener("abort",cancel) });
    if (pending.size===1) watchHead();
    signal?.addEventListener("abort",cancel,{once:true});
    localWorker.postMessage({
      type: "render",
      id,
      text,
      voice: delivery.voice,
      alternateShare: delivery.alternateShare,
      ...(onRendering ? {reportStart:true} : {}),
      speed: delivery.rate
    });
  });
}

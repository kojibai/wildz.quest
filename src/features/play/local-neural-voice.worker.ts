/// <reference lib="webworker" />

import type { Tensor as InputTensor } from "@huggingface/transformers";
import type { KokoroTTS as Kokoro } from "kokoro-js";
import {createWorkerWorkQueue} from "./worker-work-queue";

import { localVoiceAssets, primeVoiceGraph, voiceModelId as MODEL_ID } from "./local-voice-assets";
const LOCAL_MODEL_ROOT = "/models/";
const LOCAL_WASM_ROOT = "/vendor/onnxruntime/";
const LOCAL_VOICE_ROOT = `/models/${MODEL_ID}/voices/`;
const workerScope = self as unknown as DedicatedWorkerGlobalScope;

type VoiceName = "af_heart" | "am_michael";
type WorkerRequest =
  | Readonly<{ type: "prepare" }>
  | Readonly<{ type: "cancel"; id:number }>
  | Readonly<{
    type: "render";
    id: number;
    text: string;
    voice: VoiceName;
    alternateShare: number;
    speed: number;
    reportStart?:boolean;
  }>;

const wasmBase = self.location.origin + LOCAL_WASM_ROOT + "ort-wasm-simd-threaded";

async function loadCpuBinary() {
  const response = await fetch(wasmBase + ".wasm", { credentials: "omit", redirect: "error" });
  if (response.status !== 200) throw Error("wildz_voice_runtime_unavailable");
  return response.arrayBuffer();
}

async function prepareAssets() {
  try {
    const controlled = !!workerScope.navigator.serviceWorker?.controller;
    if (workerScope.caches) return await primeVoiceGraph(localVoiceAssets(workerScope.caches, controlled), controlled);
  } catch { /* Cache Storage is optional. Keep the normal local file loader. */ }
}

let rendererPromise: ReturnType<typeof loadRenderer> | null = null;
const enqueue=createWorkerWorkQueue();
const scheduled=new Set<number>(),canceled=new Set<number>();

async function loadLocalVoice(voice: VoiceName) {
  const response = await fetch(`${LOCAL_VOICE_ROOT}${voice}.bin`, { cache: "force-cache" });
  if (!response.ok) throw new Error("wildz_local_voice_vector_missing");
  const vector = new Float32Array(await response.arrayBuffer());
  if (vector.length !== 510 * 256) throw new Error("wildz_local_voice_vector_size");
  return vector;
}

async function loadRenderer() {
  // Webpack loads the worker's library chunks via synchronous importScripts.
  // Launch the CPU binary, vectors and graph request before those imports.
  const assets = prepareAssets();
  const data = Promise.all([
    loadCpuBinary().catch(() => undefined),
    loadLocalVoice("af_heart"), loadLocalVoice("am_michael")
  ]);
  const [cache, [binary, heart, michael], { env: transformersEnv, RawAudio, Tensor }, { env: kokoroEnv, KokoroTTS }] =
    await Promise.all([assets, data, assets.then(() => import("@huggingface/transformers")), assets.then(() => import("kokoro-js"))]);
  transformersEnv.allowLocalModels = true;
  transformersEnv.allowRemoteModels = false;
  transformersEnv.localModelPath = LOCAL_MODEL_ROOT;
  transformersEnv.useBrowserCache = false;
  transformersEnv.useCustomCache = !!cache;
  if (cache) transformersEnv.customCache = cache;
  const wasmBackend = transformersEnv.backends.onnx.wasm;
  if (wasmBackend) {
    wasmBackend.numThreads = 1;
    wasmBackend.simd = true;
    wasmBackend.wasmBinary = binary;
  }
  kokoroEnv.wasmPaths = { mjs: wasmBase + ".mjs", wasm: wasmBase + ".wasm" };

  /** Kokoro still phonemizes the actual words and renders them with its acoustic
   * graph. The worker supplies the proof-derived blend at the style tensor. */
  class WildsNeuralRenderer extends KokoroTTS {
    private alternateShare = 0;
    private reportStart?:number;
    private textStartedAt = 0;

    constructor(renderer: Kokoro, private readonly vectors: readonly [Float32Array, Float32Array]) {
      super(renderer.model, renderer.tokenizer);
    }

    render(request: Extract<WorkerRequest, { type: "render" }>) {
      this.reportStart = request.reportStart ? request.id : undefined;
      if (request.reportStart) this.textStartedAt = performance.now();
      this.alternateShare = Math.max(0, Math.min(.25, request.alternateShare));
      return this.generate(request.text.slice(0, 280), {
        voice: request.voice,
        speed: Math.max(.86, Math.min(1.14, request.speed))
      });
    }

    override async generate_from_ids(input: InputTensor, { voice = "af_heart", speed = 1 } = {}) {
      const row = Math.min(Math.max(input.dims.at(-1)! - 2, 0), 509) * 256;
      const base = voice === "af_heart" ? 0 : 1;
      const dominant = this.vectors[base], alternate = this.vectors[1 - base]!;
      const style = new Float32Array(256);
      for (let index = 0; index < style.length; index++) {
        const sample = dominant[row + index]!;
        style[index] = sample + (alternate[row + index]! - sample) * this.alternateShare;
      }
      // An acknowledgement only once the actual input is at the front of
      // the queue. Startup and any preceding renders are already over.
      // A stalled worker can finish setup quickly and then become busy.
      // Keep the name and greeting together if even phonemization took
      // longer than a long task. The full render still proceeds normally.
      if (this.reportStart !== undefined) {
        const textMs = performance.now() - this.textStartedAt;
        if (textMs <= 55) workerScope.postMessage({
          type:"rendering", id:this.reportStart, tokens:input.dims.at(-1), textMs
        });
      }
      const { waveform } = await this.model({
        input_ids: input, style: new Tensor("float32", style, [1, 256]), speed: new Tensor("float32", [speed], [1])
      });
      return new RawAudio(waveform.data as Float32Array, 24_000);
    }
  }

  const start = performance.now();
  try {
    const model = await KokoroTTS.from_pretrained(MODEL_ID, { dtype: "q8", device: "wasm" });
    // ONNX imports the CPU module only after receiving the graph. Its
    // response end excludes cache reads, model transfer and script downloads.
    const runtime = performance.getEntriesByName?.(wasmBase + ".mjs", "resource").at(-1) as PerformanceResourceTiming | undefined;
    const setupMs = runtime && runtime.responseEnd >= start ? performance.now() - runtime.responseEnd : undefined;
    return { engine: new WildsNeuralRenderer(model, [heart, michael]), setupMs };
  } finally {
    if (wasmBackend) wasmBackend.wasmBinary = undefined;
    transformersEnv.customCache = null;
    transformersEnv.useCustomCache = false;
  }
}

function renderer() {
  return rendererPromise ??= loadRenderer().catch(error => {
    rendererPromise = null;
    throw error;
  });
}

workerScope.addEventListener("message", (event: MessageEvent<WorkerRequest>) => {
  if(event.data.type === "cancel") {if(scheduled.has(event.data.id))canceled.add(event.data.id);return;}
  if (event.data.type === "prepare") {
    void renderer().then(({setupMs}) => {
      workerScope.postMessage({ type: "ready", backend: "wasm", setupMs });
    }).catch(() => {
      workerScope.postMessage({ type: "unavailable" });
    });
    return;
  }

  const request = event.data;
  scheduled.add(request.id);
  void enqueue(async () => {
    const {engine:voiceRenderer}=await renderer();
    if(canceled.has(request.id))return;
    const output = await voiceRenderer.render(request);
    if(canceled.has(request.id))return;
    // Transfer owned PCM directly. Never detach a view of the WASM heap.
    const pcm = output.audio;
    const samples = pcm instanceof Float32Array && pcm.buffer instanceof ArrayBuffer
      && pcm.byteOffset===0 && pcm.byteLength===pcm.buffer.byteLength ? pcm : new Float32Array(pcm);
    workerScope.postMessage({
      type: "rendered",
      id: request.id,
      sampleRate: output.sampling_rate,
      backend: "wasm",
      samples: samples.buffer
    }, [samples.buffer]);
  },()=>canceled.has(request.id)).catch(() => {
    workerScope.postMessage({ type: "render_failed", id: request.id });
  }).finally(()=>{scheduled.delete(request.id);canceled.delete(request.id);});
});

import { wildzNeuralVoiceDelivery, type wildzStreamingVoiceProfile } from "@/lib/receiz/wildz-voice-lock";
import type { RenderedVoice } from "./local-neural-voice";
import { fieldLines, fieldMomentLines } from "./field-voice-lines";
import { fieldTrailParts } from "./field-trail-lines";
import { joinSpeech, trimNeuralPadding, shortenSpeechPauses } from "./speech-cadence";
import { packedFieldAudio, packedTrailAudio } from "./field-voice-pack";
export { fieldLines } from "./field-voice-lines";

const fixed = new Set<string>(Object.values(fieldLines).flat());
const moments = new Set<string>(fieldMomentLines);
const store = "wildz-field-audio-v1";
const payload = "wildz-kokoro82m-q8-wasm-v1";
const limit = 8, maxBytes = 384_000;
type Profile = ReturnType<typeof wildzStreamingVoiceProfile>;

async function digest(bytes: ArrayBuffer) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2,"0")).join("");
}

// No network request is made. The key describes the worker input only.
// The current proof and speaking moment still control every playback.
export function fieldVoiceCache(assetId:string, profile:Profile, temperament:string|undefined, text:string) {
  if (!fixed.has(text) || typeof window === "undefined") return;
  let storage: CacheStorage;
  try {
    if (!window.caches || !globalThis.crypto?.subtle) return;
    storage = window.caches;
  } catch { return; }
  const input = JSON.stringify([payload, assetId, profile.signature, wildzNeuralVoiceDelivery(profile,temperament), text]);
  const key = digest(new TextEncoder().encode(input).buffer).then(hash => "/__wildz/field-audio/" + hash);
  const entry = Promise.all([Promise.resolve().then(()=>storage.open(store)), key]).catch(()=>undefined);
  async function read(): Promise<RenderedVoice | undefined> {
    const target = await entry;
    if (!target) return;
    const [cache,url] = target;
    const response = await cache.match(url);
    if (!response || response.headers.get("x-field-key") !== url) return;
    const size = Number(response.headers.get("x-samples-bytes"));
    if (!(size > 0 && size <= maxBytes && size % 4 === 0)) return;
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength !== size || await digest(bytes) !== response.headers.get("x-samples-sha256")) return;
    const samples = new Float32Array(bytes);
    let audible = false;
    for (const sample of samples) {
      if (!Number.isFinite(sample) || Math.abs(sample) > 4) return;
      if (Math.abs(sample) >= .001) audible = true;
    }
    if (audible) return {samples, sampleRate:24_000};
  }
  async function save(voice:RenderedVoice) {
    if (voice.sampleRate !== 24_000 || !voice.samples.byteLength || voice.samples.byteLength > maxBytes) return;
    const target = await entry;
    if (!target) return;
    const [cache,url] = target;
    const bytes = voice.samples.slice().buffer;
    const checksum = await digest(bytes);
    await cache.put(url, new Response(bytes,{headers:{
      "x-field-key":url, "x-samples-bytes":String(bytes.byteLength), "x-samples-sha256":checksum
    }}));
    const keys = await cache.keys();
    for (const old of keys.slice(0,Math.max(0,keys.length-limit))) await cache.delete(old);
  }
  return {
    async read() {
      // A blocked Cache Storage transaction cannot hold a line indefinitely.
      let timer: number | undefined;
      try {
        return await Promise.race([read(), new Promise<undefined>(resolve => {
          timer = setTimeout(resolve, 32);
        })]);
      } catch { return; }
      finally { clearTimeout(timer); }
    },
    save: (voice:RenderedVoice) => save(voice).catch(()=>undefined)
  };
}

// A preview has no speaker or playback rights. Its controller lets the exact
// live utterance adopt in-flight work through the existing phrase cache.
export type FieldVoiceAudio = {
  text: string;
  cache?: ReturnType<typeof fieldVoiceCache>;
  cached?: RenderedVoice;
  ending?: {words:string; audio:Promise<RenderedVoice|undefined>};
  inference?: AbortController;
};

type Address = {
  name:string;
  render:(name:string, profile:Profile, temperament:string|undefined, signal:AbortSignal,
    onRendering:(tokens:number,startupMs:number,setupMs?:number,textMs?:number)=>void)=>Promise<RenderedVoice>;
};

// A slow download says little about synthesis. Estimate from worker setup
// after the WASM response when available. Without resource timing retain
// the conservative full-startup estimate and its original cutoff.
export function addressLeadDelay(tokens: number, startupMs: number, seconds: number, pitch: number, rate = 1, setupMs?: number, textMs?: number) {
  if (!(tokens > 0 && tokens <= 12 && seconds >= 1.25 && startupMs > 0)) return;
  let budget: number;
  if (setupMs && setupMs > 0 && setupMs <= startupMs) {
    if (setupMs >= 850) return;
    // A preloaded WASM binary includes compilation in setup. For those
    // workers use the actual short-name text work as a second CPU sample.
    // Keep the old margin for workers without that measurement.
    budget = textMs && textMs > 0 && Number.isFinite(textMs)
      ? Math.max(2350, setupMs * 3.1, 1650 + textMs * 32)
      : Math.max(2550, setupMs * 4.6);
  } else {
    if (startupMs >= 3000) return;
    budget = Math.max(2700, startupMs * 1.28);
  }
  const renderMs = budget / Math.min(1, rate) + Math.max(0, tokens - 9) * 145;
  return Math.max(0, Math.ceil(renderMs - seconds * 1000 / pitch));
}

async function prepareAddress(clip:Promise<RenderedVoice|undefined>, base:string, words:string, address:Address,
  profile:Profile, temperament:string|undefined, signal:AbortSignal) {
  if (signal.aborted) return;
  let timer:number|undefined;
  let release!: (value: { cached: RenderedVoice }) => void;
  const lead = new Promise<{ cached: RenderedVoice }>(resolve => { release = resolve; });
  // Queue the private suffix immediately. The public bank and the worker
  // are independent. Count any time spent decoding against the lead delay.
  const audio = address.render(words, profile, temperament, signal, (tokens, startupMs, setupMs, textMs) => {
    const started = performance.now();
    void clip.then(body => {
      if (!body || signal.aborted) return;
      const { sampleRate } = body;
      const trimmed = trimNeuralPadding(body.samples, sampleRate, base, .5);
      const samples = shortenSpeechPauses(trimmed, sampleRate, base);
      const { rate } = wildzNeuralVoiceDelivery(profile, temperament);
      const delay = addressLeadDelay(tokens, startupMs, samples.length / sampleRate, profile.pitch, rate, setupMs, textMs);
      if (delay !== undefined) {
        const remaining = Math.max(0, started + delay - performance.now());
        timer = window.setTimeout(() => release({ cached: { samples, sampleRate } }), remaining);
      }
    });
  }).catch(() => undefined);
  try {
    const body = await clip;
    if (!body || signal.aborted) return;
    const result = await Promise.race([audio, lead]);
    if (signal.aborted || !result) return;
    if ("cached" in result) return { ...result, ending: { words, audio } };
    return { cached: joinSpeech([body, result], [36]) };
  } finally { clearTimeout(timer); }
}

export function createFieldVoiceLookup(address?:Address) {
  function addressedBase(text: string) {
    const end = text.slice(-1);
    if (!address?.name || !/[.!?]/.test(end)) return;
    const suffix = ", " + address.name + end;
    if (!text.endsWith(suffix)) return;
    const base = text.slice(0, -suffix.length) + end;
    if (fixed.has(base) || moments.has(base)) return base;
  }
  function lookup(assetId:string, profile:Profile, temperament:string|undefined, text:string, complete:boolean, signal?:AbortSignal, preview=false) {
    // Keep the optional banks public. Never persist a per-asset replay key
    // for a memory, a place, or a milestone.
    if (!fixed.has(text) && !moments.has(text)) {
      const parts=fieldTrailParts(text);
      if (parts) return packedTrailAudio(profile,temperament,parts).then(cached=>({text,cached,cache:undefined}));
      // The exact form of address comes only from this leader's current
      // session. A mismatch or missing part always uses the full live line.
      const base = addressedBase(text);
      if (!address || !signal || !base) return;
      // A preview can use the quiet period and the first second of
      // synthesis for a cold bank read. A live lookup keeps its deadline.
      const clip = packedFieldAudio(profile,temperament,base,preview ? 2200 : 250);
      return prepareAddress(clip,base,address.name+text.slice(-1),address,profile,temperament,signal)
        .then(speech=>speech && {text,cache:undefined,...speech});
    }
    const cache = complete && !text.startsWith("Shh.") ? fieldVoiceCache(assetId,profile,temperament,text) : undefined;
    return Promise.resolve(cache?.read()).then(async prior=>{
      const cached = prior ?? await packedFieldAudio(profile,temperament,text);
      return {text,cache,cached};
    });
  }
  let pending: {
    assetId:string; signature:string; temperament?:string; text:string;
    inference:AbortController; result:Promise<FieldVoiceAudio>;
  } | undefined;
  function clear() {
    pending?.inference.abort();
    pending = undefined;
  }
  return {
    primed: () => !!pending,
    addressedBase,
    prime(assetId:string, profile:Profile, temperament:string|undefined, text:string,
      prepare:(signal:AbortSignal)=>void, complete = true) {
      if (pending) return;
      const inference = new AbortController();
      const read = lookup(assetId,profile,temperament,text,complete,inference.signal,true);
      const result:Promise<FieldVoiceAudio> = Promise.resolve(read).then(audio=>({text,...audio,inference}));
      const candidate = pending = {assetId,signature:profile.signature,temperament,text,inference,result};
      void result.then(({cached})=>{
        if (pending === candidate && !cached) prepare(inference.signal);
      });
    },
    take(assetId:string, profile:Profile, temperament:string|undefined, text:string, complete = true, signal?:AbortSignal) {
      const ready = pending;
      if (ready && ready.assetId === assetId && ready.signature === profile.signature &&
          ready.temperament === temperament && ready.text === text) {
        pending = undefined;
        if (signal?.aborted) ready.inference.abort();
        else signal?.addEventListener("abort",()=>ready.inference.abort(),{once:true});
        return ready.result;
      }
      clear();
      return lookup(assetId,profile,temperament,text,complete,signal);
    },
    clear
  };
}

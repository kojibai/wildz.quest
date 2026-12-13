import { wildzNeuralVoiceDelivery, type wildzStreamingVoiceProfile } from "@/lib/receiz/wildz-voice-lock";
import type { RenderedVoice } from "./local-neural-voice";

// Only public, fixed dialogue from this list may leave the open session.
// Never cache interpolated names, chat, route suggestions or memories.
export const fieldLines = {
  light: ["It’s dark. Want a little light?", "I can light the way. Shall I?"],
  join: ["I'll stay close. Shall we explore?", "I'm ready! You pick the trail."],
  return: ["I'm glad you're back.", "There you are! I missed you."],
  stride: ["Listen. Our steps are in time.", "I know your pace by heart now."],
  curious: ["We've come a long way. What's around the next bend?", "Can I take the lead for a little bit?"],
  rest: ["I'm a little sore. Can we rest?", "My legs feel heavy. Let's take a breath."],
  signal: ["Movement. Can we watch from here this time?", "Something stirred in the water.",
    "Look up. I caught a little movement!", "Shh. Something's moving over there."],
  weather: ["The wind's picking up. Stay close.", "Listen to the rain. All those tiny taps.",
    "Snow! Catch one before it melts.", "Hear the rain on the roof?"],
  travel: ["We're up! Look how small everything is.", "Into the water! I'll stay beside you."]
} as const;

const fixed = new Set<string>(Object.values(fieldLines).flat());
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
  inference?: AbortController;
};

export function createFieldVoiceLookup() {
  function lookup(assetId:string, profile:Profile, temperament:string|undefined, text:string, complete:boolean) {
    const cache = complete ? fieldVoiceCache(assetId,profile,temperament,text) : undefined;
    return cache?.read().then(cached=>({text,cache,cached}));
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
    prime(assetId:string, profile:Profile, temperament:string|undefined, text:string,
      prepare:(signal:AbortSignal)=>void, complete = true) {
      if (pending) return;
      const inference = new AbortController();
      const read = lookup(assetId,profile,temperament,text,complete);
      const result = Promise.resolve(read).then(audio=>({text,...audio,inference}));
      const candidate = pending = {assetId,signature:profile.signature,temperament,text,inference,result};
      void result.then(({cached})=>{
        if (pending === candidate && !cached) prepare(inference.signal);
      });
    },
    take(assetId:string, profile:Profile, temperament:string|undefined, text:string, complete = true) {
      const ready = pending;
      if (ready && ready.assetId === assetId && ready.signature === profile.signature &&
          ready.temperament === temperament && ready.text === text) {
        pending = undefined;
        return ready.result;
      }
      clear();
      return lookup(assetId,profile,temperament,text,complete);
    },
    clear
  };
}

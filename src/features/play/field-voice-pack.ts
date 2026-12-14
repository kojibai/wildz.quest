import { wildzNeuralVoiceDelivery, type wildzStreamingVoiceProfile } from "@/lib/receiz/wildz-voice-lock";
import type { RenderedVoice } from "./local-neural-voice";
import core from "./field-voice-packs.json" with { type: "json" };
import { fieldMomentLines } from "./field-voice-lines";

type Pack = typeof core.packs[number];
type Profile = ReturnType<typeof wildzStreamingVoiceProfile>;
const hz = 24_000;
const voiceCache = "wildz-local-proof-voice-kokoro82m-q8-v1";
let decoder: OfflineAudioContext | undefined;
let current: {pack:Pack; bytes:Promise<ArrayBuffer>} | undefined;

// Each same-origin file interleaves several public lines for one timbre.
// The request carries no line, proof, location, name or account information.
function load(pack: Pack) {
  if (current?.pack === pack) return current.bytes;
  const bytes = (async () => {
    let stored: Response | undefined;
    try {
      stored = await window.caches?.match(pack.url,{cacheName:voiceCache});
    } catch { /* Private mode can still decode a bundled file. */ }
    // A first greeting can beat service worker activation. Once controlled,
    // the existing worker owns the cache write for the entire request.
    let saveDirectly = false;
    try { saveDirectly = !stored && !!window.caches && !window.navigator?.serviceWorker?.controller; }
    catch { /* Cache Storage can be disabled independently of Web Audio. */ }
    const response = stored ?? await fetch(pack.url,{credentials:"omit",cache:"force-cache",redirect:"error"});
    if (response.status !== 200) throw Error("field_pack_unavailable");
    const data = await response.arrayBuffer();
    if (data.byteLength !== pack.ends.at(-1)) throw Error("field_pack_length");
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256",data));
    if (Array.from(hash,x=>x.toString(16).padStart(2,"0")).join("") !== pack.sha) throw Error("field_pack_digest");
    if (saveDirectly) {
      void Promise.resolve().then(async () => {
        const cache = await window.caches.open(voiceCache);
        await cache.put(pack.url,new Response(data,{headers:{"Content-Type":"application/octet-stream"}}));
      }).catch(()=>undefined);
    }
    return data;
  })();
  current = {pack,bytes};
  void bytes.catch(()=>{ if (current?.bytes === bytes) current = undefined; });
  return bytes;
}

// Waveform similarity overlap-add. Match adjacent 20 ms windows near the
// requested source time so temperament can change tempo independently of pitch.
export function fitFieldTempo(input:Float32Array<ArrayBuffer>, rate:number) {
  const hop = 480;
  if (rate === 1 || input.length < hop * 4) return input;
  const output = new Float32Array(Math.round(input.length / rate));
  output.set(input.subarray(0,2*hop));
  for (let at=hop;at<output.length;at+=hop) {
    const length = Math.min(hop*2,output.length-at);
    const overlap = Math.min(hop,length);
    const target = Math.min(input.length-length,Math.round(at*rate));
    let best = target, score = 0;
    // Coarse correlation followed by a sample-accurate refinement.
    for (const step of [4,1]) {
      const radius = step===4 ? 160 : 3;
      const lo = Math.max(0,best-radius), hi = Math.min(input.length-length,best+radius);
      for(let from=lo;from<=hi;from+=step) {
        let cross=0,energy=1e-9;
        for(let j=0;j<overlap;j+=4) {
          const value=input[from+j]!;
          cross+=output[at+j]!*value;
          energy+=value*value;
        }
        if(cross>0 && cross*cross > score*energy) {
          best=from;
          score=cross*cross/energy;
        }
      }
    }
    for(let i=0;i<overlap;i++){
      const mix=i/overlap;
      output[at+i]=output[at+i]!*(1-mix)+input[best+i]!*mix;
    }
    output.set(input.subarray(best+overlap,best+length),at+overlap);
  }
  return output;
}

async function readClip(manifest:typeof core, index:number, profile:Profile, temperament:string|undefined) {
  const {voice,alternateShare,rate}=wildzNeuralVoiceDelivery(profile,temperament);
  let pack: Pack | undefined;
  for (const p of manifest.packs) {
    if (p.group===index%manifest.groups && p.voice===voice && (!pack || Math.abs(p.share-alternateShare)<Math.abs(pack.share-alternateShare))) pack=p;
  }
  if (!pack) return;
  const data=await load(pack);
  const slot=Math.floor(index/manifest.groups);
  const clip=data.slice(pack.ends[slot-1]??0,pack.ends[slot]);
  decoder ??= new window.OfflineAudioContext(1,1,hz);
  const audio=await decoder.decodeAudioData(clip);
  if(audio.numberOfChannels!==1 || audio.sampleRate!==hz || audio.length<2400 || audio.length>120000) return;
  const samples=audio.getChannelData(0);
  if (!samples.some(value=>Math.abs(value)>.001)) return;
  return {samples:fitFieldTempo(samples,rate),sampleRate:hz};
}

export async function packedFieldAudio(profile:Profile, temperament:string|undefined, text:string): Promise<RenderedVoice|undefined> {
  if (typeof window==="undefined" || !window.OfflineAudioContext || !globalThis.crypto?.subtle) return;
  const index = core.lines.indexOf(text);
  const extra = index < 0 ? (fieldMomentLines as readonly string[]).indexOf(text) : -1;
  if (index < 0 && extra < 0) return;
  let timer:number|undefined;
  try {
    // Load the optional index only for an exact match. Its download shares
    // the existing deadline with the audio, including on a cold connection.
    const read = index >= 0 ? readClip(core,index,profile,temperament) :
      import("./field-moment-packs.json", {with:{type:"json"}}).then(({default:bank}) => {
        if (bank.payload !== core.payload || bank.lines[extra] !== text) return;
        return readClip(bank,extra,profile,temperament);
      });
    // A slow first download must not hold up the existing local renderer.
    return await Promise.race([read,new Promise<undefined>(resolve=>{
      timer=window.setTimeout(resolve,250);
    })]);
  } catch { return; }
  finally { clearTimeout(timer); }
}

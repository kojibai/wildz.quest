import { wildzNeuralVoiceDelivery, type wildzStreamingVoiceProfile } from "@/lib/receiz/wildz-voice-lock";
import type { RenderedVoice } from "./local-neural-voice";
import { voiceCache } from "./local-voice-assets";
import core from "./field-voice-packs.json" with { type: "json" };
import { hushAudio } from "./voice-hush";
import { joinSpeech } from "./speech-cadence";
import bonds from "./call-bond-packs.json" with { type: "json" };
import calls from "./call-voice-packs.json" with { type: "json" };
import addresses from "./call-address-packs.json" with {type:"json"};
import recallParts from "./call-recall-packs.json" with {type:"json"};
import weather from "./call-weather-packs.json" with {type:"json"};
import phrasing from "./call-phrasing-packs.json" with {type:"json"};
import details from "./call-detail-packs.json" with {type:"json"};
import interests from "./call-interest-packs.json" with {type:"json"};
import introductions from "./call-introduction-packs.json" with {type:"json"};
import contextLines from "./call-context-packs.json" with { type: "json" };
import followUps from "./call-follow-up-packs.json" with { type: "json" };
import memories from "./trail-memory-packs.json" with { type: "json" };
import views from "./trail-view-packs.json" with { type: "json" };
import lessons from "./trail-lesson-packs.json" with { type: "json" };
import advice from "./trail-advice-packs.json" with { type: "json" };
import walkingReplies from "./walking-reply-packs.json" with { type: "json" };
import replies from "./call-reply-packs.json" with { type: "json" };
import { fieldMomentLines, workLines } from "./field-voice-lines";
import { yieldWildzForeground } from "@/lib/performance/wildz-foreground-yield";

type Pack = typeof core.packs[number];
type Profile = ReturnType<typeof wildzStreamingVoiceProfile>;
const hz = 24_000;
const callLeadLimit = 7;
let decoder: OfflineAudioContext | undefined;
let current: {pack:Pack; bytes:Promise<ArrayBuffer>} | undefined;
// A cache probe can be promoted while Cache Storage is reading. Only an
// explicit foreground request may go to the network on a miss. Keep one
// checked pack after settlement and release every other in-flight entry.
const pending = new Map<Pack,{ bytes:Promise<ArrayBuffer>; allowFetch:boolean }>();

// Each same-origin file interleaves several public lines for one timbre.
// The request carries no line, proof, location, name or account information.
function load(pack: Pack, installedOnly=false) {
  if (current?.pack === pack) return current.bytes;
  const reading = pending.get(pack);
  if (reading) {
    if (!installedOnly) {
      reading.allowFetch = true;
      current = { pack, bytes:reading.bytes };
    }
    return reading.bytes;
  }
  let saving: Promise<void> | undefined;
  const request = { allowFetch: !installedOnly, bytes: read() };
  pending.set(pack,request);
  if (!installedOnly) current = {pack,bytes:request.bytes};
  const done = () => pending.delete(pack);
  void request.bytes.then(() => {
    // Playback already has the verified bytes. Keep sharing them until a
    // new cache probe can see the write, even if another pack became current.
    // Bound retained writes to the size of a call's preparation window.
    if (saving && pending.size <= callLeadLimit) void saving.then(done, done);
    else done();
  }, () => {
    done();
    if (current?.bytes === request.bytes) current = undefined;
  });
  return request.bytes;

  async function read() {
    let stored: Response | undefined;
    try {
      stored = await window.caches?.match(pack.url,{cacheName:voiceCache});
    } catch { /* Private mode can still decode a bundled file. */ }
    if (!stored && installedOnly && !pending.get(pack)?.allowFetch) throw Error("field_pack_not_cached");
    // A first greeting can beat service worker activation. Once controlled,
    // the existing worker owns the cache write for the entire request.
    let saveDirectly = false;
    try { saveDirectly = !stored && !!window.caches && !window.navigator?.serviceWorker?.controller; }
    catch { /* Cache Storage can be disabled independently of Web Audio. */ }
    // A cache lookup can finish while Safari is tearing down the page.
    // Stop only this document's transport, never discard an installed pack.
    const transfer = stored ? undefined : new AbortController();
    const stop = () => transfer?.abort();
    if (transfer) {
      if (window.document?.hidden) throw Error("field_pack_hidden");
      window.addEventListener?.("pagehide",stop,{once:true});
    }
    let data:ArrayBuffer;
    try {
      const response = stored ?? await fetch(pack.url,{credentials:"omit",cache:"force-cache",redirect:"error",signal:transfer?.signal});
      if (response.status !== 200) throw Error("field_pack_unavailable");
      data = await response.arrayBuffer();
    } finally {
      if (transfer) window.removeEventListener?.("pagehide",stop);
    }
    if (data.byteLength !== pack.ends.at(-1)) throw Error("field_pack_length");
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256",data));
    if (Array.from(hash,x=>x.toString(16).padStart(2,"0")).join("") !== pack.sha) throw Error("field_pack_digest");
    if (saveDirectly) {
      saving = Promise.resolve().then(async () => {
        const cache = await window.caches.open(voiceCache);
        await cache.put(pack.url,new Response(data,{headers:{"Content-Type":"application/octet-stream"}}));
      }).catch(()=>undefined);
    }
    return data;
  }
}

// Waveform similarity overlap-add. Match adjacent 20 ms windows near the
// requested source time so temperament can change tempo independently of pitch.
function* tempoWindows(input:Float32Array<ArrayBuffer>, rate:number) {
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
        // The same samples, in the same order. Keep the overlapping
        // multiply-adds together without building intermediate windows.
        let j=0;
        for(;j+12<overlap;j+=16) {
          const a=input[from+j]!, b=input[from+j+4]!, c=input[from+j+8]!, d=input[from+j+12]!;
          cross+=output[at+j]!*a;
          cross+=output[at+j+4]!*b;
          cross+=output[at+j+8]!*c;
          cross+=output[at+j+12]!*d;
          energy+=a*a;
          energy+=b*b;
          energy+=c*c;
          energy+=d*d;
        }
        for(;j<overlap;j+=4) {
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
    if (at % (hop * 8) === 0) yield;
  }
  return output;
}

export function fitFieldTempo(input:Float32Array<ArrayBuffer>, rate:number) {
  const windows = tempoWindows(input, rate);
  let step = windows.next();
  while (!step.done) step = windows.next();
  return step.value;
}

// Most clips finish in one task. On a busy phone give input a turn between
// complete overlap windows, preserving the exact samples and pitch.
export async function fitFieldTempoDuringPlay(input:Float32Array<ArrayBuffer>, rate:number) {
  let start = performance.now();
  const windows = tempoWindows(input, rate);
  for (;;) {
    const step = windows.next();
    if (step.done) return step.value;
    if (performance.now() - start >= 2) {
      await yieldWildzForeground();
      start = performance.now();
    }
  }
}

function selectPack(manifest:typeof core, index:number, profile:Profile, temperament:string|undefined) {
  const {voice,alternateShare,rate}=wildzNeuralVoiceDelivery(profile,temperament);
  let pack: Pack | undefined;
  for (const p of manifest.packs) {
    if (p.group===index%manifest.groups && p.voice===voice && (!pack || Math.abs(p.share-alternateShare)<Math.abs(pack.share-alternateShare))) pack=p;
  }
  return pack && {pack,rate};
}

async function decode(pack:Pack, data:ArrayBuffer, slot:number) {
  const clip=data.slice(pack.ends[slot-1]??0,pack.ends[slot]);
  decoder ??= new window.OfflineAudioContext(1,1,hz);
  const audio=await decoder.decodeAudioData(clip);
  if(audio.numberOfChannels!==1 || audio.sampleRate!==hz || audio.length<2400 || audio.length>120000) return;
  const samples=audio.getChannelData(0);
  if (!samples.some(value=>Math.abs(value)>.001)) return;
  return {samples,sampleRate:hz};
}

// These two original takes spell the first word. Cut in the pause before
// the following word, measured from the first audible sample (MP3 start
// padding varies by decoder). Bind edits to the exact verified recordings.
const hushEdits = new Map<string,number>([
  // "Something's moving over there."
  ["9a2288ebded1151ba2cc",830], ["b6887d7ac1a4c4c23259",820], ["ee731d5832c732a77f1e",830],
  ["541bced652138ebc6548",970], ["5c5649981fdb3c609379",970], ["9fb753930777eebc1bc9",950],
  // "A little bird. Let's stay still."
  ["038605d0ea92d5da3434",720], ["688c1ed6cf33fadc032b",738], ["d9821b4d69b085c84881",780],
  ["743f7054574e2c564c10",820], ["ec2fafbe895307c396a2",795], ["fdc69364eb6d080deed1",795]
]);

async function readClip(manifest:typeof core, index:number, profile:Profile, temperament:string|undefined, installedOnly=false,
  prepared?:(pack:Pack)=>Promise<ArrayBuffer>|undefined) {
  const selected=selectPack(manifest,index,profile,temperament);
  if (!selected) return;
  const bytes = prepared?.(selected.pack) ?? load(selected.pack,installedOnly);
  return renderClip(manifest,index,profile,selected,bytes);
}

async function renderClip(manifest:typeof core, index:number, profile:Profile,
  {pack,rate}:{pack:Pack;rate:number}, bytes:Promise<ArrayBuffer>) {
  let clip=await decode(pack,await bytes,Math.floor(index/manifest.groups));
  if (clip && manifest.lines[index]?.startsWith("Shh.")) {
    const ms = hushEdits.get(pack.sha.slice(0,20));
    if (!ms) return;
    const start = clip.samples.findIndex(value => Math.abs(value) > .003);
    if (start < 0) return;
    const rest = clip.samples.subarray(start + ms * 24);
    clip = joinSpeech([hushAudio(profile.seed), {samples:rest,sampleRate:hz}], [55]);
  }
  if (clip) return {samples:await fitFieldTempoDuringPlay(clip.samples,rate),sampleRate:hz};
}

// Keep just the last few public word groups for a moving explorer. A changed
// distance during preview needs only one new decode. No routes are stored.
let trail: {pack:Pack; clips:Map<number,Promise<RenderedVoice|undefined>>} | undefined;
export async function packedTrailAudio(profile:Profile, temperament:string|undefined, parts:string[]) {
  if (typeof window==="undefined" || !window.OfflineAudioContext || !globalThis.crypto?.subtle) return;
  return withDeadline(async ()=>{
    const {default:bank}=await import("./field-trail-packs.json",{with:{type:"json"}});
    if (bank.payload!==core.payload || bank.groups!==1) return;
    const selected=selectPack(bank,0,profile,temperament);
    const slots=parts.map(part=>bank.lines.indexOf(part));
    if (!selected || slots.includes(-1)) return;
    const {pack,rate}=selected;
    if (trail?.pack!==pack) trail={pack,clips:new Map()};
    const {clips}=trail;
    const data=await load(pack);
    const words=await Promise.all(slots.map(slot=>{
      const prior=clips.get(slot);
      if (prior) return prior;
      const work=decode(pack,data,slot).catch(()=>undefined);
      if (clips.size>=8) clips.delete(clips.keys().next().value!);
      clips.set(slot,work);
      void work.then(value=>{ if (!value && clips.get(slot)===work) clips.delete(slot); });
      return work;
    }));
    if (!words.every((clip):clip is RenderedVoice=>!!clip)) return;
    const joined=joinSpeech(words,words.length===4?[25,10,78]:[25,78]);
    if (joined) return {samples:await fitFieldTempoDuringPlay(joined.samples,rate),sampleRate:hz};
  });
}

export async function packedFieldAudio(profile:Profile, temperament:string|undefined, text:string, deadlineMs=250): Promise<RenderedVoice|undefined> {
  if (typeof window==="undefined" || !window.OfflineAudioContext || !globalThis.crypto?.subtle) return;
  const index = core.lines.indexOf(text);
  const extra = index < 0 ? (momentSlots.get(text) ?? -1) : -1;
  if (index < 0 && extra < 0) {
    const lesson=callSlots.get(text);
    if (lesson?.bank!==lessons) return;
    return withDeadline(()=>readClip(lessons,lesson.index,profile,temperament),deadlineMs);
  }
  return withDeadline(()=>{
    // Load the optional index only for an exact match. Its download shares
    // the existing deadline with the audio, including on a cold connection.
    return index >= 0 ? readClip(core,index,profile,temperament) :
      (workSlots.has(text) ? import("./field-work-packs.json", {with:{type:"json"}})
        : import("./field-moment-packs.json", {with:{type:"json"}})).then(({default:bank}) => {
        if (bank.payload !== core.payload || bank.lines[extra] !== text) return;
        return readClip(bank,extra,profile,temperament);
      });
  },deadlineMs);
}

// Match only whole, already chosen sentences. Never substitute a similar
// line, or join a pre-recorded prefix to a different word or name.
// The optional field bank stays lazy. Only a confirmed line can load it.
const workSlots = new Map<string,number>(Object.values(workLines).map((line,i)=>[line,i]));
const momentSlots = new Map<string,number>(fieldMomentLines.map((line,i)=>[line,i]));
for (const [text, index] of workSlots) momentSlots.set(text,index);
export const hasFieldMoment=(text:string)=>momentSlots.has(text) || callSlots.get(text)?.bank===lessons;
const callSlots = new Map<string, {bank:typeof calls; index:number}>();
for (const bank of [core, bonds, calls, replies, walkingReplies, lessons, advice, views, memories, followUps, contextLines, introductions, interests, details, phrasing, weather]) {
  if (bank.payload === core.payload) bank.lines.forEach((line,index)=>callSlots.set(line,{bank,index}));
}
function canPrimeCall() {
  if (typeof window==="undefined" || !window.OfflineAudioContext ||
      !globalThis.crypto?.subtle || window.document?.hidden) return false;
  const link=(window.navigator as (Navigator & {connection?: {saveData?: boolean;effectiveType?:string}}) | undefined)?.connection;
  return !link?.saveData && !link?.effectiveType?.includes("2g");
}

export function primeCallPack(profile: Profile, temperament: string | undefined, phrase: string) {
  const slot = callSlots.get(phrase);
  if (!slot || !canPrimeCall()) return;
  const selected = selectPack(slot.bank, slot.index, profile, temperament);
  if (selected) void load(selected.pack);
}

// Separate speculative public audio from the six actually spoken phrases.
// Only one active conversation owns five openings and two follow-ups.
// Previewing typed or dictated words never enters this network path.
export function createCallLeads() {
  type Source = {pack:Pack; bytes:Promise<ArrayBuffer>};
  const clips=new Map<string,{source:Source; audio:Promise<RenderedVoice|undefined>}>();
  const key=(voice:Profile,mood:string|undefined,line:string)=>JSON.stringify([voice.signature,mood,line]);
  // Cache Storage can forget a successful write before the next press.
  // Reuse the original verified buffer, never a copy or another voice's
  // decoded delivery. Evict it with its last opening.
  function sourceFor(pack:Pack): Source | undefined {
    for (const clip of clips.values()) if (clip.source.pack===pack) return clip.source;
  }
  return {
    clear:()=>clips.clear(),
    canPrime:canPrimeCall,
    canPrimeOnEntry() {
      // WebKit can expose a coarse primary pointer with zero reported
      // touch points. Use either signal, never a user-agent string.
      if (!canPrimeCall() || (!(window.navigator?.maxTouchPoints>0) &&
          !window.matchMedia?.("(pointer: coarse)").matches)) return false;
      const link=(window.navigator as Navigator & {connection?: {effectiveType?:string;downlink?:number}}).connection;
      return (!link?.effectiveType || link.effectiveType==="4g") && (link?.downlink===undefined || link.downlink>=2);
    },
    prime(voice:Profile,mood:string|undefined,text:string) {
      if (!canPrimeCall()) return;
      const end=packedCallEnd(text,0);
      if (!end) return;
      const line=text.slice(0,end).trim();
      const slot=callSlots.get(line);
      if (!slot) return;
      const id=key(voice,mood,line);
      const prior=clips.get(id);
      if (prior) return prior.audio;
      const selected=selectPack(slot.bank,slot.index,voice,mood);
      if (!selected) return;
      const source=sourceFor(selected.pack) ?? {pack:selected.pack,bytes:load(selected.pack)};
      if (clips.size>=callLeadLimit) clips.delete(clips.keys().next().value!);
      const audio=renderClip(slot.bank,slot.index,voice,selected,source.bytes).catch(()=>undefined);
      clips.set(id,{source,audio});
      void audio.then(clip=>{ if (!clip && clips.get(id)?.audio===audio) clips.delete(id); });
      return audio;
    },
    get:(voice:Profile,mood:string|undefined,line:string)=>clips.get(key(voice,mood,line))?.audio,
    bytes:(pack:Pack)=>sourceFor(pack)?.bytes
  };
}

// Only the fixed surrounding words are public. A missing bank leaves
// the whole line to Kokoro. Never play a prefix while waiting on private words.
export type AddressFrame = boolean | "lastTalk" | "quoted";
const talkStart = recallParts.lines[0]+" “", talkEnd = "” "+recallParts.lines[1];
const quoteStart = recallParts.lines[2]+" “";
// A streamed observer may send the first sentence or quoted question on its
// own. Wait for the rest only while it can still be this exact short form.
export function pendingCallQuotation(phrase:string) {
  if (phrase.length>128) return false;
  if (talkStart.startsWith(phrase) || quoteStart.startsWith(phrase)) return true;
  if (phrase.startsWith(quoteStart)) return !phrase.includes("”");
  if (!phrase.startsWith(talkStart)) return false;
  const end=phrase.indexOf("”");
  return end<0 || talkEnd.startsWith(phrase.slice(end));
}
export function callQuotation(phrase:string):{word:string;recall:AddressFrame}|undefined {
  if (phrase.length>128 || recallParts.payload!==core.payload) return;
  const talk=phrase.startsWith(talkStart) && phrase.endsWith(talkEnd);
  if (!talk && !(phrase.startsWith(quoteStart) && phrase.endsWith("”"))) return;
  const word=talk ? phrase.slice(talkStart.length,-talkEnd.length) : phrase.slice(quoteStart.length,-1);
  // Leave nested quotes, hush sounds and long utterances to the normal parser.
  if (!word || word.trim()!==word || /[“”]|\bsh{2,}\b/i.test(word)) return;
  return {word,recall:talk ? "lastTalk" : "quoted"};
}

export function callAddress(phrase:string) {
  if (typeof window==="undefined" || !window.OfflineAudioContext || !globalThis.crypto?.subtle) return;
  const quotation=callQuotation(phrase);
  if (quotation) return quotation;
  const [intro,recall,ending]=addresses.lines as [string,string,string];
  const suffix=". "+ending;
  const name=phrase.startsWith(intro+" ") && phrase.endsWith(".") ? phrase.slice(intro.length+1,-1)
    : phrase.startsWith(recall+" ") && phrase.endsWith(suffix) ? phrase.slice(recall.length+1,-suffix.length) : "";
  if (!name || name.length>32 || !/^[\p{L}\p{M}'’-]+(?: [\p{L}\p{M}'’-]+)?$/u.test(name)) return;
  return {word:name+".", recall:phrase.endsWith(suffix)};
}

export function addressAudio(profile:Profile, temperament:string|undefined, recall:AddressFrame, installedOnly=false) {
  return withDeadline(async()=>{
    const quote=typeof recall==="string";
    const bank=quote ? recallParts : addresses;
    const opening=quote ? (recall==="quoted" ? 2 : 0) : (recall ? 1 : 0);
    const closing=quote ? (recall==="lastTalk" ? 1 : null) : (recall ? 2 : null);
    const [lead,tail]=await Promise.all([
      readClip(bank,opening,profile,temperament,installedOnly),
      closing!==null ? readClip(bank,closing,profile,temperament,installedOnly) : undefined
    ]);
    if (!lead || (closing!==null && !tail)) return;
    if (quote) return (words:RenderedVoice)=>tail ? joinSpeech([lead,words,tail],[55,75]) : joinSpeech([lead,words],[55]);
    return (word:RenderedVoice)=>tail ? joinSpeech([lead,word,tail],[0,90]) : joinSpeech([lead,word],[0]);
  },250);
}

export function packedCallEnd(text:string,cursor:number,held?:(line:string)=>boolean) {
  if (typeof window==="undefined" || !window.OfflineAudioContext || !globalThis.crypto?.subtle) return;
  return publicCallEnd(text,cursor,held);
}

// Session-only wording exclusion for one player's companions. Never retain
// a transcript, owner, private name, memory or quotation. Preview is read-only.
export function createCallRepertoire() {
  const recent=new Set<string>();
  return {
    recent:recent as ReadonlySet<string>,
    heard(line:string) {
      if (line.length>256 || !publicCallEnd(line,0)) return;
      recent.delete(line);
      if (recent.size>=384) recent.delete(recent.values().next().value!);
      recent.add(line);
    }
  };
}

function publicCallEnd(text:string,cursor:number,held?:(line:string)=>boolean) {
  const remaining=text.slice(cursor).trimEnd();
  if (!/[.!?]["’”)]*$/.test(remaining)) return;
  const available=(line:string)=>callSlots.has(line) || momentSlots.has(line) || !!held?.(line);
  // Keep the original timing of an entire recording whenever possible.
  if (remaining.length<=256 && available(remaining.trimStart())) return cursor+remaining.length;

  // A recording can itself contain several sentences. Work backwards from
  // the end so a familiar opening never strands an unrecorded ending.
  // Only join complete clips at real pauses, never estimate word offsets.
  const ends=[0];
  for (const stop of remaining.matchAll(/[,!?.]+["’”)]*(?=\s)/g)) {
    if (ends.length===8 || remaining.length>256) {
      // Long runs keep the original linear, sentence-only path.
      const sentences=/\s*[^.!?]+[.!?](?=\s|$)/y;
      let first:number|undefined;
      while (sentences.lastIndex<remaining.length) {
        const sentence=sentences.exec(remaining);
        if (!sentence || !available(sentence[0].trim())) return;
        first ??= cursor+sentences.lastIndex;
      }
      return first;
    }
    const end=stop.index+stop[0].length;
    if (stop[0]==="." && /(?:^|\s)(?:\p{L}|mr|mrs|ms|dr|st|prof|etc)\.$/iu.test(remaining.slice(0,end))) continue;
    ends.push(end);
  }
  if (ends.length===1) return;
  const reachable=[remaining.length];
  for (let i=ends.length-1;i>=0;i--) {
    for (const end of reachable) {
      if (!i && end===remaining.length) continue;
      if (!available(remaining.slice(ends[i],end).trimStart())) continue;
      if (!i) return cursor+end;
      reachable.push(ends[i]);
      break;
    }
  }
}

// A recognition hypothesis must never cause a fetch. Only use clips
// already on this device and leave the foreground pack untouched on a miss.
export function installedCallAudio(profile:Profile, temperament:string|undefined, phrase:string) {
  const slot=callSlots.get(phrase);
  if (!slot) return;
  return withDeadline(()=>readClip(slot.bank,slot.index,profile,temperament,true),100);
}

export function packedCallAudio(profile:Profile, temperament:string|undefined, phrase:string, warm=false,
  render?:(signal:AbortSignal)=>Promise<RenderedVoice>, leads?:ReturnType<typeof createCallLeads>) {
  const slot=callSlots.get(phrase);
  if (!slot) return momentSlots.has(phrase) ? packedFieldAudio(profile,temperament,phrase) : undefined;
  if (typeof window==="undefined" || !window.OfflineAudioContext || !globalThis.crypto?.subtle) return;
  const read=()=>leads?.get(profile,temperament,phrase) ?? readClip(slot.bank,slot.index,profile,temperament,false,leads?.bytes);
  const deadline=warm ? 350 : 900;
  return render ? firstCallAudio(read,render,deadline) : withDeadline(read,deadline);
}

async function withDeadline<T>(read:()=>Promise<T|undefined>,deadlineMs=250) {
  let timer:number|undefined;
  try {
    // A slow first download must not hold up the existing local renderer.
    return await Promise.race([read(),new Promise<undefined>(resolve=>{
      timer=window.setTimeout(resolve,deadlineMs);
    })]);
  } catch { return; }
  finally { clearTimeout(timer); }
}

// A deadline starts synthesis, it doesn't invalidate a verified clip.
// Take whichever completes first for these exact words. Never let a late
// miss start a second job or a stalled download hold up a live result.
export async function firstCallAudio(read:()=>Promise<RenderedVoice|undefined>,
  render:(signal:AbortSignal)=>Promise<RenderedVoice>, deadline:number) {
  const clip=read().catch(()=>undefined);
  const ready=await withDeadline(()=>clip,deadline);
  if (ready) return ready;
  const controller=new AbortController();
  const live=render(controller.signal);
  try {
    return await Promise.race([live,clip.then(audio=>audio ?? live)]);
  } finally {
    controller.abort();
  }
}

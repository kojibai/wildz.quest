"use client";

export { trimNeuralPadding } from "./speech-cadence";
import { paceConversationSpeech, shortenSpeechPauses, trimNeuralPadding } from "./speech-cadence";
import type {creatureVoiceExpression} from "./creature-voice-expression";
import type { wildzStreamingVoiceProfile } from "@/lib/receiz/wildz-voice-lock";
import {
  KAI_BREATH_INHALE_SHARE,
  KAI_PULSE_DURATION_MS
} from "./kai-klok-moment";
import {
  localNeuralVoiceReady,
  localNeuralVoiceIdle,
  localNeuralVoiceBackend,
  neuralRenderTimeoutMs,
  momentCadence,
  prepareLocalNeuralVoice,
  renderLocalNeuralVoice, type RenderedVoice
} from "./local-neural-voice";
import { readSpeechFrame, type SpeechFrame } from "./call-expression";
import { filterSample, hushAudio, resonator, seededNoise } from "./voice-hush";
import {createCallLeads, addressAudio, callAddress, callQuotation, pendingCallQuotation, installedCallAudio, packedCallAudio, packedCallEnd, type AddressFrame} from "./field-voice-pack";
import { createFieldVoiceLookup, type FieldVoiceAudio } from "./field-voice-cache";

import { companionSpeaking } from "./wildz-radio-signal";

let sharedAudioContext: AudioContext | null = null;
let activeSpeech: {
  assetId: string;
  abort: () => void;
  completed: Promise<boolean>;
  carry: (phrases: ReturnType<typeof createVoicePhraseCache>) => void;
} | undefined;

export function currentCreatureSpeech(assetId:string) {
  return activeSpeech?.assetId === assetId ? activeSpeech.completed : undefined;
}

export function carryCreatureVoice(assetId:string, phrases:ReturnType<typeof createVoicePhraseCache>) {
  if (activeSpeech?.assetId === assetId) activeSpeech.carry(phrases);
}

export type CreatureVoiceChunk = Readonly<{
  audioB64u?: string;
  startMs?: number;
  endMs?: number;
  confidence?: number;
  contextDigest?: string;
  voiceSignature?: string;
}>;

export type CreatureVoiceStream = Readonly<{
  pushText: (delta: string) => void;
  pushAudio: (chunk: CreatureVoiceChunk) => void;
  finish: () => void;
  abort: () => void;
  completed: Promise<boolean>;
}>;

type ProofVoiceProfile = ReturnType<typeof wildzStreamingVoiceProfile>;
type SpeechUnit = Readonly<{ kind: "vowel" | "voiced" | "noise" | "pause"; key: string; duration: number }>;

type SpeakingMoment = Readonly<{
  uPulse: number;
  birthMomentMs: number;
  temperament?: string;
  performance?: ReturnType<typeof creatureVoiceExpression>;
  quickVoice?: boolean;
  neuralOnly?: boolean;
  conversation?: boolean;
  resonance?: ReturnType<typeof import("./creature-voice-signature").creatureVoiceResonance>;
  fieldContext?: AudioContext;
  fieldPosition?: (out: { pan: number; distance: number }) => void;
  fieldAudio?: FieldVoiceAudio;
  onMouth?: (value: number) => void;
  phrases?: ReturnType<typeof createVoicePhraseCache>;
}>;

// Only the active leader or open chat owns unconditioned audio. Up to six phrases,
// at most 2.3 MB. No text or audio is persisted or shared across cards.
type PhraseCache = ((phrase:string, voice:ProofVoiceProfile, temperament:string|undefined,
  signal:AbortSignal, render:()=>Promise<RenderedVoice>)=>Promise<RenderedVoice>) & {
    has?:(key:string)=>boolean;
    leads?:ReturnType<typeof createCallLeads>;
    preparedAddress?:(key:string)=>ReturnType<typeof addressAudio> | undefined;
  };

export function createVoicePhraseCache():PhraseCache {
  const entries = new Map<string, RenderedVoice>();
  // Let a full sentence use multiple short clips' worth of the existing budget.
  const maxBytes = 6 * 384_000;
  let bytes = 0;
  const pending = new WeakMap<AbortSignal, Map<string, Promise<RenderedVoice>>>();
  const cache = async (phrase: string, voice: ProofVoiceProfile, temperament: string | undefined,
    signal: AbortSignal, render: () => Promise<RenderedVoice>) => {
    const key = JSON.stringify([voice.signature, temperament, phrase]);
    const prior = entries.get(key);
    if (prior) return prior;
    // Adjacent phrases can overlap in the two-slot inference queue. Only
    // share an in-flight render within the same cancellable utterance.
    const active = pending.get(signal) ?? new Map<string, Promise<RenderedVoice>>();
    const running = active.get(key);
    if (running) return running;
    const work = render();
    pending.set(signal, active);
    active.set(key, work);
    try {
      const output = await work;
      const size = output.samples.buffer.byteLength;
      if (!signal.aborted && size <= maxBytes && !entries.has(key)) {
        while (entries.size >= 6 || bytes + size > maxBytes) {
          const oldest = entries.keys().next().value!;
          bytes -= entries.get(oldest)!.samples.buffer.byteLength;
          entries.delete(oldest);
        }
        entries.set(key, output);
        bytes += size;
      }
      return output;
    } finally {
      active.delete(key);
      if (!active.size) pending.delete(signal);
    }
  };
  return Object.assign(cache,{leads:createCallLeads(),has:(key:string)=>entries.has(key)});
}

// Keep the cached renderer outside the React render scope. A leader can
// outlive many movement updates, and capturing that scope links the lookup
// to the previous weather reader and earlier leaders' game states.
export function createFieldOpening(phrases: PhraseCache, firstName: string) {
  return createFieldVoiceLookup({
    name: firstName,
    render: (name, profile, mood, signal, onRendering) => phrases(name, profile, mood, signal,
      () => renderLocalNeuralVoice(name, profile, signal, mood, true, onRendering))
  });
}

function addressKey(voice:ProofVoiceProfile, temperament:string|undefined, recall:AddressFrame) {
  return JSON.stringify([voice.signature,temperament,recall]);
}

// Like Coherent, decode the first two installed sentences together. For
// novel speech reserve one render on the active voice worker. An explicit
// call can queue work while its worker starts. A draft cannot start one.
// The preview owns no audio graph and cannot start playback or write a turn.
export function createConversationOpening(cache?:PhraseCache) {
  type Draft = {phrase:string; signature:string; temperament?:string; running:boolean};
  type Candidate = {key:string; controller:AbortController; audio:Promise<RenderedVoice|undefined>; draft?:Draft; waitingFor?:Candidate};
  let pending:Candidate[]=[];
  // Only a verified local pack can be decoded before submission. Reuse
  // the public lead across name corrections without retaining the name.
  let addressLead: {key:string; audio:ReturnType<typeof addressAudio>} | undefined;
  const keyFor = (phrase:string, voice:ProofVoiceProfile, temperament?:string) =>
    JSON.stringify([voice.signature,temperament,phrase]);
  // A synchronous WASM run cannot read its cancel message until it returns.
  // Keep revisions on this side of the worker. Only the latest exact words
  // may follow the running request, and a correction back reuses its result.
  async function renderDraft(draft:Draft, voice:ProofVoiceProfile, signal:AbortSignal) {
    draft.running=true;
    try {
      while (!signal.aborted && localNeuralVoiceIdle(true)) {
        const words=draft.phrase;
        const audio=await renderLocalNeuralVoice(words,voice,signal,draft.temperament,true);
        if (words===draft.phrase && !signal.aborted) return audio;
      }
    } finally {
      draft.running=false;
    }
  }
  function clear() {
    addressLead=undefined;
    for (const item of pending) item.controller.abort();
    pending=[];
  }
  return {
    clear,
    prepare(text:string, voice:ProofVoiceProfile, temperament:string|undefined,
      render?:(phrase:string,signal:AbortSignal)=>Promise<RenderedVoice|undefined>) {
      const previous=pending;
      const previousLead=addressLead;
      addressLead=undefined;
      pending=[];
      let cursor=0;
      for(let i=0;i<2 && cursor<text.length;i++) {
        const packed=packedCallEnd(text,cursor,line=>!!cache?.has?.(keyFor(line,voice,temperament)));
        // Use exactly the same split as playback. A held first breath leaves
        // the existing single preview slot free for the next unfamiliar one.
        const boundary=packed ?? nextConversationPhraseEnd(text,cursor,false);
        const end=boundary>cursor ? boundary : nextConversationPhraseEnd(text,cursor,true);
        const line=text.slice(cursor,end).trim();
        // packedCallEnd requires the entire remainder to be recorded. A
        // natural first breath can still be installed when the next is new.
        // Keep playback's split, including short lines voiced as one breath.
        const recorded=!!packed || (end<text.length && packedCallEnd(line,0)===line.length);
        const address=recorded ? undefined : callAddress(line);
        const phrase=address?.word ?? line;
        if (address && !cache?.has?.(keyFor(line,voice,temperament))) {
          const key=addressKey(voice,temperament,address.recall);
          addressLead=previousLead?.key===key ? previousLead
            : {key,audio:addressAudio(voice,temperament,address.recall,true)};
        }
        if(!phrase || /\bsh{2,}\b/i.test(phrase))break;
        const key=keyFor(phrase,voice,temperament);
        // Playback already checks its phrase cache. Avoid redundant decodes
        // and never let a preview evict an earlier, actually spoken line.
        if(cache?.has?.(key) || cache?.leads?.get(voice,temperament,phrase)){
          cursor=end;
          continue;
        }
        // A second phrase waiting for an installed lead has no worker job yet.
        // If a correction removes that lead, start the new first phrase now.
        const existing=previous.find(item=>item.key===key && (!item.waitingFor || item.waitingFor===pending[0]));
        const live=previous.find(item=>item.draft?.running);
        if (!existing && !recorded && !render && live?.draft?.running && localNeuralVoiceReady()
          && live.draft.signature===voice.signature && live.draft.temperament===temperament) {
          live.draft.phrase=phrase;
          live.key=key;
          pending.push(live);
          break;
        }
        // Release the obsolete worker slot before considering a corrected
        // transcript. Otherwise a correction during startup lost its preview.
        if (!recorded && !existing) for (const item of previous) if (!pending.includes(item)) item.controller.abort();
        if(existing) pending.push(existing);
        else {
          const controller=new AbortController();
          const draft:Draft|undefined=!recorded && !render && localNeuralVoiceIdle(true)
            ? {phrase,signature:voice.signature,temperament,running:false} : undefined;
          const start=()=>render ? render(phrase,controller.signal)
            : draft ? renderDraft(draft,voice,controller.signal) : undefined;
          // A catalog entry alone does not prove this device has the lead.
          // On a miss leave the worker available for the first sentence.
          const lead=pending[0];
          const waitingFor=recorded ? undefined : lead;
          const audio=recorded ? installedCallAudio(voice,temperament,phrase)
            : waitingFor ? waitingFor.audio.then(clip=>{
              if (!clip || controller.signal.aborted) return;
              candidate.waitingFor=undefined;
              return start();
            }) : start();
          if (!audio) break;
          const candidate:Candidate={key,controller,draft,waitingFor,audio:audio.catch(()=>undefined)};
          pending.push(candidate);
        }
        cursor=end;
        if(!recorded)break;
      }
      for(const item of previous) if(!pending.includes(item))item.controller.abort();
    },
    take(cache:ReturnType<typeof createVoicePhraseCache>, playback:AbortSignal):ReturnType<typeof createVoicePhraseCache> {
      if (!pending.length && !addressLead) return cache;
      let lead=addressLead;
      addressLead=undefined;
      const candidates=pending;
      pending=[];
      const cancel=()=>{ lead=undefined; for(const item of candidates)item.controller.abort(); candidates.length=0; };
      playback.addEventListener("abort",cancel,{once:true});
      const play:PhraseCache = (phrase,voice,temperament,signal,render) => {
        // A cached lead may precede the next prepared sentence.
        if(cache.has?.(keyFor(phrase,voice,temperament)) || cache.leads?.get(voice,temperament,phrase)) return cache(phrase,voice,temperament,signal,render);
        const item=candidates.shift();
        if (!item) return cache(phrase,voice,temperament,signal,render);
        if (item.key!==keyFor(phrase,voice,temperament)) {
          item.controller.abort();
          cancel();
        }
        if(!candidates.length) playback.removeEventListener("abort",cancel);
        if(item.controller.signal.aborted)return cache(phrase,voice,temperament,signal,render);
        return cache(phrase,voice,temperament,signal,async()=>{
          const abort = () => item.controller.abort();
          signal.addEventListener("abort",abort,{once:true});
          try {
            const audio = await item.audio;
            if (signal.aborted) throw new Error("wildz_local_neural_voice_canceled");
            return audio ?? render();
          } finally { signal.removeEventListener("abort",abort); }
        });
      };
      play.has=cache.has;
      play.leads=cache.leads;
      if (lead) play.preparedAddress=key=>{
        const match=lead?.key===key && !playback.aborted ? lead.audio : undefined;
        lead=undefined;
        if (!candidates.length) playback.removeEventListener("abort",cancel);
        return match;
      };
      return play;
    }
  };
}

type PerformanceEnrichment = Readonly<{ durationScale: number; energy: readonly number[] }>;

const VOWEL_FORMANTS: Readonly<Record<string, readonly [number, number, number]>> = {
  a: [730, 1090, 2440], e: [530, 1840, 2480], i: [270, 2290, 3010],
  o: [570, 840, 2410], u: [300, 870, 2240], y: [390, 1990, 2550],
  schwa: [500, 1500, 2500]
};

function proofSpeechUnits(text: string, rate: number) {
  const normalized = text.toLowerCase().replace(/[^a-z0-9'.,!?;:\-\s]/g, " ").slice(0, 1_200);
  const units: SpeechUnit[] = [];
  const digraphs = new Set(["th", "sh", "ch", "ph", "wh", "ng", "qu", "ee", "oo", "ou", "ai", "ay", "oi", "ea"]);
  for (let index = 0; index < normalized.length;) {
    if (normalized[index] === "s" && (index === 0 || !/[a-z0-9]/.test(normalized[index-1]!))) {
      const hush = /^sh{2,}\b/.exec(normalized.slice(index));
      if (hush) {
        units.push({ kind:"noise", key:"hush", duration:.5 / rate });
        index += hush[0].length;
        continue;
      }
    }
    const char = normalized[index]!;
    const pair = normalized.slice(index, index + 2);
    const token = digraphs.has(pair) ? pair : char;
    index += token.length;
    if (/\s/.test(token)) {
      if (units.at(-1)?.kind !== "pause") units.push({ kind: "pause", key: "space", duration: .026 / rate });
      continue;
    }
    if (/[.,!?;:]/.test(token)) {
      // Punctuation clusters ("...", "?!") are one breath.
      const duration = (/[.!?]/.test(token) ? .06 : .037) / rate;
      const prior = units.at(-1);
      if (prior?.kind === "pause") units.pop();
      units.push({ kind: "pause", key: token, duration: Math.max(duration, prior?.kind === "pause" ? prior.duration : 0) });
      continue;
    }
    const vowel = token.match(/[aeiouy]/)?.[0];
    if (vowel) {
      const key = token === "ee" || token === "ea" ? "i" : token === "oo" || token === "ou" ? "u" : token === "oi" ? "o" : vowel;
      units.push({ kind: "vowel", key, duration: (token.length === 2 ? .115 : .082) / rate });
      continue;
    }
    if (/[mnlrw]/.test(token) || token === "ng") units.push({ kind: "voiced", key: token, duration: .062 / rate });
    else if (/[szfvxh]/.test(token) || token === "th" || token === "sh" || token === "ph" || token === "wh") units.push({ kind: "noise", key: token, duration: .058 / rate });
    else if (/[bcdfgjkpqt]/.test(token) || token === "ch" || token === "qu") units.push({ kind: "noise", key: token, duration: .043 / rate });
  }
  return units;
}

/** A compact deterministic source-filter voice instrument derived only from proof-carried parameters. */
function synthesizeProofVoice(
  context: AudioContext,
  text: string,
  profile: ProofVoiceProfile,
  speakingMoment: SpeakingMoment,
  enrichment: PerformanceEnrichment | null
) {
  const sampleRate = 24_000;
  const units = proofSpeechUnits(text, profile.rate);
  const durationScale = enrichment?.durationScale ?? 1;
  const samples = Math.max(1, Math.min(sampleRate * 45, Math.ceil(units.reduce((sum, unit) => sum + unit.duration, 0) * durationScale * sampleRate)));
  const buffer = context.createBuffer(1, samples, sampleRate);
  const channel = buffer.getChannelData(0);
  const birthSeed = (Math.trunc(speakingMoment.birthMomentMs) ^ Math.imul(profile.seed, 0x85ebca6b)) >>> 0;
  const momentSeed = (Math.trunc(speakingMoment.uPulse) ^ Math.imul(birthSeed, 0x9e3779b1)) >>> 0;
  const noise = seededNoise(birthSeed ^ momentSeed);
  // Birth proof fixes the vocal anatomy. The Kai moment only supplies a small,
  // bounded performance contour, so the same being always remains recognizable.
  const fundamental = (96 + birthSeed % 118) * profile.pitch;
  const formantScale = .9 + ((birthSeed >>> 8) % 23) / 100;
  const momentWarmth = .985 + (momentSeed % 31) / 1_000;
  const phraseContour = ((momentSeed >>> 5) % 17 - 8) / 1_000;
  const initialBreathPhase = (Math.trunc(speakingMoment.uPulse) % 1_000_000) / 1_000_000;
  const breathCycleSeconds = KAI_PULSE_DURATION_MS / 1_000;
  let cursor = 0;
  let phase = 0;
  let peak = 0;
  for (let unitIndex = 0; unitIndex < units.length && cursor < channel.length; unitIndex += 1) {
    const unit = units[unitIndex]!;
    const count = Math.min(channel.length - cursor, Math.max(1, Math.round(unit.duration * durationScale * sampleRate)));
    if (unit.kind === "pause") {
      cursor += count;
      continue;
    }
    if (unit.key === "hush") {
      channel.set(hushAudio(profile.seed, count).samples, cursor);
      cursor += count;
      peak = Math.max(peak, .72);
      continue;
    }
    const formants = VOWEL_FORMANTS[unit.kind === "vowel" ? unit.key : "schwa"] ?? VOWEL_FORMANTS.schwa!;
    const filters = formants.map((frequency, index) => resonator(frequency * formantScale, sampleRate, 7 + index * 2));
    let priorNoise = 0;
    for (let offset = 0; offset < count; offset += 1) {
      const progress = offset / count;
      const envelope = Math.min(1, progress / .09, (1 - progress) / .12);
      const syllableStress = unit.kind === "vowel" && unitIndex % 3 === (momentSeed % 3) ? .026 : 0;
      const sentenceFall = phraseContour - progress * (unitIndex > units.length * .72 ? .025 : .006);
      const cadence = 1
        + Math.sin((unitIndex + progress) * 1.73 + (profile.seed % 31)) * .018
        + Math.sin(progress * Math.PI) * syllableStress
        + sentenceFall;
      phase += fundamental * cadence / sampleRate;
      phase -= Math.floor(phase);
      const breath = noise();
      const glottal = 2 * phase - 1 + Math.sin(phase * Math.PI * 2) * .26 + breath * .035;
      let value: number;
      if (unit.kind === "noise") {
        const high = breath - priorNoise;
        priorNoise = breath;
        const voicedEdge = /[bdgjvz]/.test(unit.key) ? glottal * .22 : 0;
        value = high * (/[szhx]/.test(unit.key) ? .38 : .24) + voicedEdge;
      } else {
        value = filterSample(filters[0]!, glottal) * .92
          + filterSample(filters[1]!, glottal) * .5
          + filterSample(filters[2]!, glottal) * .28;
        if (unit.kind === "voiced") value *= .62;
      }
      const performanceEnergy = enrichment?.energy.length
        ? .82 + enrichment.energy[Math.min(enrichment.energy.length - 1, Math.floor((cursor + offset) / channel.length * enrichment.energy.length))]! * .28
        : 1;
      // One canonical Kai Pulse is one complete Golden breath. Speech rides a
      // bounded airflow projection of that exact inhale/exhale cycle.
      const elapsedSeconds = (cursor + offset) / sampleRate;
      const goldenBreathPhase = (initialBreathPhase + elapsedSeconds / breathCycleSeconds) % 1;
      const goldenBreath = goldenBreathPhase < KAI_BREATH_INHALE_SHARE
        ? .86 + Math.sin(goldenBreathPhase / KAI_BREATH_INHALE_SHARE * Math.PI / 2) * .14
        : 1 - Math.sin((goldenBreathPhase - KAI_BREATH_INHALE_SHARE)
          / (1 - KAI_BREATH_INHALE_SHARE) * Math.PI / 2) * .14;
      value *= Math.max(0, envelope) * momentWarmth * performanceEnergy * goldenBreath;
      channel[cursor + offset] = value;
      peak = Math.max(peak, Math.abs(value));
    }
    cursor += count;
  }
  const scale = peak > .001 ? .72 / peak : 1;
  for (let index = 0; index < channel.length; index += 1) channel[index] *= scale;
  return buffer;
}

function conditionNeuralVoice(
  source: Float32Array<ArrayBuffer>,
  samples: Float32Array<ArrayBuffer>,
  sampleRate: number,
  profile: ProofVoiceProfile,
  speakingMoment: SpeakingMoment
) {
  const initialBreathPhase = (Math.trunc(speakingMoment.uPulse) % 1_000_000) / 1_000_000;
  const breathCycleSeconds = KAI_PULSE_DURATION_MS / 1_000;
  const fadeSamples = Math.max(1, Math.round(sampleRate * .008));
  const momentSeed = (Math.trunc(speakingMoment.uPulse) ^ profile.seed) >>> 0;
  const momentPresence = .985 + (momentSeed % 31) / 1_000;
  // Advance the same sine envelope by a rotation per sample. Re-anchor
  // at every breath boundary and every 256 samples to bound roundoff.
  const cycle = sampleRate * breathCycleSeconds;
  if (!Number.isFinite(initialBreathPhase) || !(cycle > 0)) throw Error("wildz_invalid_voice_timing");
  for (let index = 0; index < samples.length;) {
    const phase = (initialBreathPhase + index / cycle) % 1;
    const inhale = phase < KAI_BREATH_INHALE_SHARE;
    const begin = inhale ? 0 : KAI_BREATH_INHALE_SHARE;
    const end = inhale ? KAI_BREATH_INHALE_SHARE : 1;
    const stop = Math.min(samples.length, index + 256, index + Math.ceil((end - phase) * cycle));
    const angle = Math.PI / (2 * (end-begin));
    const stepSin = Math.sin(angle / cycle), stepCos = Math.cos(angle / cycle);
    let sine = Math.sin((phase - begin) * angle), cosine = Math.cos((phase - begin) * angle);
    const base = inhale ? .94 : 1, depth = inhale ? .06 : -.06;
    for (; index < stop; index++) {
      const fade = Math.min(index, samples.length - index - 1, fadeSamples) / fadeSamples;
      samples[index] = source[index]! * ((base + sine * depth) * momentPresence * fade);
      const next = sine * stepCos + cosine * stepSin;
      cosine = cosine * stepCos - sine * stepSin;
      sine = next;
    }
  }
  return samples;
}

// Talk receives the admitted reply in one delta in normal operation.
// Keep a sentence intact instead of making a second inference mid-thought.
// A bounded first sentence gives the same worker time to prepare the next.
export function nextConversationPhraseEnd(text:string,cursor:number,final:boolean) {
  const rest=text.slice(cursor);
  if(!rest)return cursor;
  // A question mark in a recalled message is not the end of this reply.
  // Keep the public frame and private middle together through playback.
  const candidate=rest.trim();
  if (callQuotation(candidate)) return text.length;
  if (!final && pendingCallQuotation(candidate)) return cursor;
  const hush=/\bsh{2,}\b[,.!?:;…]*/i.exec(rest);
  if(hush && !rest.slice(0,hush.index).trim()) return nextNeuralPhraseEnd(text,cursor,final);
  const run=hush ? rest.slice(0,hush.index) : rest;
  const limit=128;
  const stop=/[.!?…]+["’”)]*(?=\s|$)/g;
  let last=0;
  for (const match of run.matchAll(stop)) {
    const end=match.index+match[0].length;
    if(end>limit)break;
    last=end;
    if(end>=36 && run.length>72)break;
  }
  // Keep a name sent as its own delta with the words that follow it.
  if(!final && !hush && last<36 && /…\s*$/.test(run)) return cursor;
  if(last && (last>=36 || !run.slice(last).trim())) {
    return cursor+(run.slice(last).trim() ? last : run.length);
  }
  if(run.length<=limit) return final || hush ? cursor+run.length : cursor;
  // For unusually long sentences, prefer a balanced clause boundary
  // and avoid leaving a dangling article at the end of a phrase.
  const target=Math.min(96,Math.ceil(run.length/2));
  let best=0,score=Infinity;
  for(const match of run.slice(0,limit+1).matchAll(/\s+/g)){
    const at=match.index;
    if(at<36 || at>limit)continue;
    const prefix=run.slice(0,at);
    const cost=Math.abs(at-target) + (/[,;:—]$/.test(prefix) ? -64 :
      /\b(?:a|an|the|my|your|our|and|but|of|to|with|for|in|on|at|is|are)$/i.test(prefix) ? 40 : 0);
    if(cost<score){score=cost;best=at;}
  }
  if(best)return cursor+best;
  return nextNeuralPhraseEnd(text,cursor,final);
}

export function nextNeuralPhraseEnd(text: string, cursor: number, final: boolean) {
  const remaining = text.slice(cursor);
  if (!remaining) return cursor;
  // Keep a hush separate from ordinary words. A partial token may still
  // grow another h, so wait for a boundary or the end of the message.
  const hush = /\bsh{2,}\b[,.!?:;…]*/i.exec(remaining.slice(0, 72));
  if (hush && hush.index < 64) {
    if (remaining.slice(0, hush.index).trim()) return cursor + hush.index;
    const end = hush.index + hush[0].length;
    return !final && end === remaining.length && /h$/i.test(hush[0]) ? cursor : cursor + end;
  }
  // A short reply already in hand can be performed as one utterance.
  // Never wait for another token to fill a batch. Keep partial replies
  // and long openings on the low-latency first-clause path below.
  const ready = remaining.slice(0, 64);
  const sentences = ready.matchAll(/[.!?…]+["’”)]*(?=\s|$)/g);
  let complete = 0, last = 0;
  for (const match of sentences) {
    const end = match.index + match[0].length;
    if (end === ready.length && remaining.length > end && !/\s/.test(remaining[end]!)) break;
    if (ready.slice(last, end).trim().length < 2) continue;
    last = end;
    complete++;
  }
  // A token can include a trailing space. Keep a complete clause pair
  // together even then, and avoid a second render for a short sign-off.
  // Leave longer openings on the streaming path for early first audio.
  if (complete >= 2) return cursor + last;
  if (complete === 1 && (last <= 32 || /[,;:]/.test(ready)) && !remaining.slice(last).trim()) {
    return text.length;
  }
  const first = cursor === 0;
  const ceiling = first ? 22 : 64;
  const minimumClause = first ? 9 : 18;
  const bounded = remaining.slice(0, ceiling);
  // First-audio latency is governed by the first inference length. Select the
  // first natural clause, then give the remaining words room to breathe.
  const punctuation = /[,.!?;:](?:\s|$)/g;
  for (const match of bounded.matchAll(punctuation)) {
    const end = (match.index ?? 0) + match[0].length;
    const sentence = /[.!?]/.test(match[0]) && bounded.slice(0,end).trim().length >= 4;
    if ((sentence || end >= minimumClause) && (end < bounded.length || remaining.length <= ceiling || /\s/.test(remaining[ceiling] ?? ""))) {
      return cursor + end;
    }
  }
  if (remaining.length <= ceiling) return final ? text.length : cursor;
  let wordEnd = remaining.lastIndexOf(" ", ceiling);
  if (first && wordEnd > minimumClause) {
    const opening = remaining.slice(0, wordEnd);
    const weakEnd = /\s(?:a|an|the|my|your|our|and|but|of|to|with|for|in|on|at|is|are)(?: (?:first|last|little|next))?$/i.exec(opening);
    if (weakEnd && weakEnd.index >= minimumClause) wordEnd = weakEnd.index;
  }
  // Do not cut a long word at the target chunk size. The worker's hard input
  // ceiling still bounds pathological single tokens.
  const boundary = wordEnd >= minimumClause ? wordEnd : remaining.indexOf(" ", ceiling);
  if (boundary > 0) return cursor + Math.min(boundary + 1, 280);
  return final || remaining.length >= 280 ? cursor + Math.min(remaining.length, 280) : cursor;
}

function audioContext() {
  if (sharedAudioContext && sharedAudioContext.state !== "closed") return sharedAudioContext;
  const Constructor = window.AudioContext
    ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Constructor) throw new Error("creature_voice_audio_unsupported");
  sharedAudioContext = new Constructor();
  return sharedAudioContext;
}

function emitMouth(assetId: string, openness: number, frame?:SpeechFrame) {
  window.dispatchEvent(new CustomEvent("wildz-creature-mouth", {
    detail: { assetId, openness: Math.max(0, Math.min(1, openness)), spread:frame?.spread, emphasis:frame?.emphasis, lift:frame?.lift }
  }));
}

function encodedAudio(chunk: CreatureVoiceChunk) {
  const encoded = chunk.audioB64u
    ?.replace(/^data:audio\/(?:wav|wave|mpeg|mp3|ogg|webm|mp4);base64,/i, "")
    .replace(/-/g, "+").replace(/_/g, "/") ?? "";
  if (!encoded || encoded.length > 6_000_000) throw new Error("creature_observer_voice_unavailable");
  const binary = atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "="));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes.buffer;
}

export async function unlockCreatureVoice() {
  if (typeof window === "undefined") return false;
  const context = audioContext();
  if (context.state !== "running") await context.resume();
  return context.state === "running";
}

export function creatureVoiceBusy() { return !!activeSpeech; }

// Start one opening phrase on the acoustic worker. No audio graph, playback,
// caption or chat reservation is created until the live observation speaks.
export function prepareFieldOpening(
  lookup: ReturnType<typeof createFieldVoiceLookup>, assetId: string, profile: ProofVoiceProfile,
  temperament: string, text: string, phrases: ReturnType<typeof createVoicePhraseCache>,
  audible: () => boolean, leadMs = 0
) {
  const end = nextNeuralPhraseEnd(text, 0, true);
  const phrase = text.slice(0,end).trim();
  if (!phrase) return;
  const started = performance.now();
  lookup.prime(assetId,profile,temperament,text,signal => {
    const allowed = () => !signal.aborted && !document.hidden && !creatureVoiceBusy() && audible();
    if (!allowed()) return;
    const render = () => {
      if (!allowed()) return;
      const prepare = (words:string):Promise<RenderedVoice | void> => /\bsh{2,}\b/i.test(words) ? Promise.resolve() : phrases(words,profile,temperament,signal,
        () => renderLocalNeuralVoice(words,profile,signal,temperament));
      void prepare(phrase).then(() => {
        // A real opening owns the same signal and two-slot queue. Only use
        // spare preview time for one continuation, never a second worker.
        if (end >= text.length || performance.now()-started + 1500 > leadMs || !allowed()) return;
        const next = text.slice(end,nextNeuralPhraseEnd(text,end,true)).trim();
        if (next) return prepare(next);
      }).catch(()=>undefined);
    };
    if (localNeuralVoiceReady()) render();
    else if (prepareLocalNeuralVoice()) {
      window.addEventListener("wildz-local-neural-voice-ready",render,{once:true,signal});
    }
  }, end === text.length);
}

// A walk-up line is already visible. Let the local worker catch up only while
// that line is current, without reserving the speaker ahead of a conversation.
export function speakFieldLine(
  assetId: string, profile: ProofVoiceProfile, text: string,
  moment: Omit<SpeakingMoment, "quickVoice" | "fieldAudio"> & { fieldContext: AudioContext },
  signal: AbortSignal, caption: { end: number; audioEndedAt?:number }, lookup = createFieldVoiceLookup()
) {
  const readingEnd = caption.end;
  // Name synthesis may still be running when its first words play. Keep
  // lookup cancellation separate so the dialog can adopt the suffix too.
  const lookupTask = new AbortController();
  const cancelLookup = () => lookupTask.abort();
  signal.addEventListener("abort",cancelLookup,{once:true});
  const current = () => !signal.aborted && !document.hidden && performance.now() < caption.end && !creatureVoiceBusy();
  // A PWA can be visible while iOS is still restoring its audio session.
  // Only the game's gesture handler may resume it. Keep this line eligible.
  const whenRunning = (run: () => void) => {
    if (!current()) return;
    const context = moment.fieldContext;
    if (context.state === "running") return run();
    const restored = () => {
      if (context.state !== "running") return;
      context.removeEventListener("statechange", restored);
      if (current()) run();
    };
    context.addEventListener("statechange", restored, {signal});
  };
  const start = (fieldAudio?: SpeakingMoment["fieldAudio"]) => {
    if (!fieldAudio?.cached && !localNeuralVoiceReady()) return;
    // A short caption can expire during first inference even with a cached
    // model. Bound startup, then follow the actual stream through its last buffer.
    caption.end = Math.max(readingEnd, performance.now() + neuralRenderTimeoutMs);
    signal.removeEventListener("abort",cancelLookup);
    const replay = fieldAudio && {...fieldAudio,inference:fieldAudio.inference ?? lookupTask};
    const stream = beginCreatureVoiceStream(assetId, profile, {...moment, fieldAudio:replay}, signal, undefined, () => {
      caption.end = Infinity; // The last buffer owns completion once playback begins.
    });
    void stream.completed.then(played => {
      if (signal.aborted) return;
      const now = performance.now();
      if (played) caption.audioEndedAt = now;
      caption.end = Math.max(readingEnd, now + (played ? 350 : 0));
    });
    stream.pushText(text);
    stream.finish();
  };
  const task = window.setTimeout(() => whenRunning(async () => {
    // A cold name renders inside take(), before the normal worker grace
    // below. Cover a short overrun only for this exact, still visible line.
    // Never extend from a late unlock or reserve the chat speaker here.
    const addressed = lookup.addressedBase(text);
    if (addressed) caption.end = readingEnd + 1500;
    const fieldAudio: FieldVoiceAudio | undefined = await lookup.take(assetId, profile, moment.temperament,
      text, nextNeuralPhraseEnd(text, 0, true) === text.length, lookupTask.signal);
    const pending = fieldAudio?.inference;
    if (!current()) { pending?.abort(); return; }
    if (addressed && !fieldAudio?.cached) {
      caption.end = readingEnd;
      if (!current()) return;
    }
    const play = () => whenRunning(() => start(fieldAudio));
    if (fieldAudio?.cached || localNeuralVoiceReady()) return play();
    // A cached model still has to initialize on cold launch. Allow a short
    // grace period only while preparing, without taking the chat speaker.
    if (!prepareLocalNeuralVoice()) return;
    caption.end = Math.max(readingEnd, performance.now() + 8000);
    const unavailable = () => {
      window.removeEventListener("wildz-local-neural-voice-ready", ready);
      caption.end = readingEnd;
    };
    const ready = () => {
      window.removeEventListener("wildz-local-neural-voice-unavailable", unavailable);
      play();
    };
    window.addEventListener("wildz-local-neural-voice-ready", ready, { once: true, signal });
    window.addEventListener("wildz-local-neural-voice-unavailable", unavailable, { once: true, signal });
  }), 0);
  signal.addEventListener("abort", () => window.clearTimeout(task), { once: true });
}

export function cancelCreatureVoice() {
  activeSpeech?.abort();
}

/**
 * Performs the creature's proof-derived voice locally. A matching Receiz v120
 * performance chunk may enrich it when already available, but never gates text,
 * proof memory, or the deterministic zero-network voice.
 */
export function beginCreatureVoiceStream(
  assetId: string,
  neural: ReturnType<typeof wildzStreamingVoiceProfile>,
  speakingMoment: SpeakingMoment,
  signal: AbortSignal,
  onEnded?: () => void,
  onStarted?: () => void
): CreatureVoiceStream {
  const inference = speakingMoment.fieldAudio?.inference ?? new AbortController();
  const delivery = speakingMoment.performance;
  const turnCadence = momentCadence(neural, speakingMoment.uPulse);
  let context: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let filter: BiquadFilterNode | null = null;
  let warmth: BiquadFilterNode | undefined;
  const resonance = speakingMoment.resonance;
  let gain: GainNode | null = null;
  let pan: StereoPannerNode | undefined;
  const position = { pan: 0, distance: 0 };
  let lastMix = -Infinity;
  // Keep the voice lock and performance intact. Trim the final mix by
  // 5 dB, then let speech recede gently beyond normal walking distance.
  const speakingGain = .56 * neural.volume * (delivery?.presence ?? 1);
  const placeVoice = (now: number) => {
    if (!gain || now - lastMix < .08) return;
    const priorDistance = position.distance, priorPan = position.pan;
    if (speakingMoment.fieldPosition && !carried) speakingMoment.fieldPosition(position);
    else { position.pan = 0; position.distance = 0; }
    const distanceGain = 1 / (1 + .09 * Math.max(0, position.distance - 1.6));
    // Equal-power mono panning splits the signal across two speakers.
    const level = speakingGain * distanceGain * (pan ? Math.SQRT2 : 1);
    if (lastMix === -Infinity) {
      gain.gain.value = level;
      if (pan) pan.pan.value = position.pan;
    } else {
      if (position.distance !== priorDistance) gain.gain.setTargetAtTime(level, now, .055);
      if (position.pan !== priorPan) pan?.pan.setTargetAtTime(position.pan, now, .055);
    }
    lastMix = now;
  };
  let firstTextAt = 0;
  let finishing = false;
  let settled = false;
  let started = false;
  let pendingDecodes = 0;
  let nextStartAt = 0;
  let accumulatedText = "";
  let performanceEnrichment: PerformanceEnrichment | null = null;
  let animationFrame = 0;
  let decodeChain = Promise.resolve();
  const sources = new Set<AudioBufferSourceNode>();
  let resolveCompleted!: (played: boolean) => void;
  const completed = new Promise<boolean>((resolve) => { resolveCompleted = resolve; });

  let carried = false;
  const frame={openness:0,spread:0,emphasis:0,lift:0};
  const accents: {until:number; ending:number}[]=[];
  const mouth = (amount:number, articulation?:SpeechFrame) => {
    if (!carried && speakingMoment.onMouth) speakingMoment.onMouth(amount);
    else emitMouth(assetId,amount,articulation);
  };
  const stopMouth = () => {
    if (animationFrame) cancelAnimationFrame(animationFrame);
    animationFrame = 0;
    mouth(0);
  };

  const settle = (played: boolean) => {
    if (settled) return;
    settled = true;
    if (started) companionSpeaking(false);
    signal.removeEventListener("abort", abort);
    if (activeSpeech?.abort === abort) activeSpeech = undefined;
    context?.removeEventListener?.("statechange", interrupted);
    warmth?.disconnect();
    stopMouth();
    analyser?.disconnect();
    filter?.disconnect();
    gain?.disconnect();
    pan?.disconnect();
    resolveCompleted(played);
    if (played) onEnded?.();
  };

  const maybeFinish = () => {
    if (finishing && pendingDecodes === 0 && sources.size === 0) settle(started);
  };

  const abort = () => {
    if (settled) return;
    inference.abort();
    for (const source of sources) {
      source.onended = null;
      try { source.stop(); } catch { /* already stopped */ }
      source.disconnect();
    }
    sources.clear();
    settle(false);
  };

  const startMouth = () => {
    if (!analyser || animationFrame) return;
    const waveform = new Uint8Array(analyser.fftSize);
    const animate = () => {
      if (!analyser || settled || sources.size === 0) {
        animationFrame = 0;
        mouth(0);
        return;
      }
      analyser.getByteTimeDomainData(waveform);
      const now=context!.currentTime;
      if (speakingMoment.fieldPosition) placeVoice(now);
      while (accents.length && accents[0]!.until<=now) accents.shift();
      const accent=accents[0];
      readSpeechFrame(frame,waveform,context!.sampleRate,1,neural.mouthResponse,
        accent ? accent.until-now : 0,accent?.ending ?? 0);
      mouth(frame.openness,frame);
      animationFrame = requestAnimationFrame(animate);
    };
    animate();
  };

  // Safari can interrupt the game's graph when dictation releases the mic.
  // Resume that same graph once, including when a buffer is already playing.
  let recovery: Promise<void> | undefined;
  const resume = (ctx:AudioContext) => {
    if (recovery) return recovery;
    recovery = new Promise<void>((resolve)=>{
      const done = () => {
        clearTimeout(timer);
        ctx.removeEventListener("statechange",check);
        inference.signal.removeEventListener("abort",done);
        resolve();
      };
      const check = () => { if (ctx.state==="running" || ctx.state==="closed") done(); };
      const timer = setTimeout(done,900);
      ctx.addEventListener("statechange",check);
      inference.signal.addEventListener("abort",done,{once:true});
      void ctx.resume().then(check,check);
    }).finally(()=>{ recovery=undefined; });
    return recovery;
  };
  function interrupted() {
    const ctx=context;
    if (!ctx || settled || !sources.size || ctx.state==="running" || document.hidden) return;
    void resume(ctx).then(()=>{
      if (ctx.state!=="running" && !settled) abort();
    });
  }
  const ensureGraph = async () => {
    const field=speakingMoment.fieldContext;
    context ??= field && field.state!=="closed" ? field : audioContext();
    if (context.state !== "running") {
      if (speakingMoment.conversation || carried) await resume(context);
      else if (!field) await context.resume();
    }
    if (settled || inference.signal.aborted) throw new Error("creature_voice_cancelled");
    if (context.state !== "running") throw new Error("creature_voice_audio_locked");
    if (analyser && filter && gain) return { context, analyser, filter, gain };
    analyser = context.createAnalyser();
    if (speakingMoment.conversation || carried) context.addEventListener?.("statechange",interrupted);
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = .2;
    filter = context.createBiquadFilter();
    filter.type = "peaking";
    filter.frequency.value = neural.brightnessHz * (resonance?.brightness ?? 1);
    filter.Q.value = resonance?.focus ?? .72;
    filter.gain.value = (neural.pitch - 1) * 28 + (delivery?.air ?? 0) + (resonance?.air ?? 0);
    gain = context.createGain();
    if (speakingMoment.fieldPosition) pan = context.createStereoPanner?.();
    placeVoice(context.currentTime);
    if (resonance) {
      warmth = context.createBiquadFilter();
      warmth.type = "peaking";
      warmth.frequency.value = resonance.warmthHz;
      warmth.Q.value = .88;
      warmth.gain.value = resonance.warmthDb;
      filter.connect(warmth);
      warmth.connect(analyser);
    } else filter.connect(analyser);
    // Meter articulation before distance, panning and volume changes.
    analyser.connect(gain);
    if (pan) {
      gain.connect(pan);
      pan.connect(context.destination);
    } else gain.connect(context.destination);
    return { context, analyser, filter, gain };
  };

  const scheduleBuffer = (
    buffer: AudioBuffer,
    phrase: string,
    graph: Awaited<ReturnType<typeof ensureGraph>>,
    engine: "receiz-proof-source-filter" | "receiz-proof-neural-offline"
  ) => {
      if (settled || inference.signal.aborted) return;
      const source = graph.context.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = 1;
      const cents = engine === "receiz-proof-neural-offline"
        ? 1_200 * Math.log2(neural.pitch) + (delivery?.register ?? 0) + (resonance?.cents ?? 0)
        : 0;
      if (source.detune) source.detune.value = cents;
      source.connect(graph.filter);
      sources.add(source);
      // Leave one render quantum for the first call buffer. Later phrases
      // keep the existing scheduling margin and exact phrase joins.
      const margin=!started && speakingMoment.conversation ? 128 / graph.context.sampleRate : .012;
      const startAt = Math.max(graph.context.currentTime + margin, nextStartAt);
      const cadence = engine === "receiz-proof-neural-offline" ? turnCadence : 1;
      const rate = (delivery?.rate ?? 1) * cadence * (source.detune ? 1 : 2 ** (cents / 1200));
      const effectiveRate = rate * 2 ** ((source.detune?.value ?? 0) / 1200);
      nextStartAt = startAt + buffer.duration / effectiveRate;
      if (speakingMoment.conversation) {
        accents.push({until:nextStartAt,ending:/\?\s*$/.test(phrase) ? 1 : /!\s*$/.test(phrase) ? -.85 : 0});
      }
      // A symmetric rise or fall has the same integrated rate as a flat
      // phrase, keeping adjacent buffers and mouth analysis in sync.
      source.playbackRate.value = rate;
      if (delivery && buffer.duration > .16 && source.playbackRate.linearRampToValueAtTime) {
        const arc = delivery.emphasis * (/\?$/.test(phrase.trimEnd()) ? 1 : /!$/.test(phrase.trimEnd()) ? -.95 : -.56);
        source.playbackRate.setValueAtTime(rate * (1 - arc), startAt);
        source.playbackRate.linearRampToValueAtTime(rate * (1 + arc), nextStartAt);
      }
      source.onended = () => {
        // WebKit can retain detached audio nodes. Drop the closure over the
        // speaker, scene callbacks and their player snapshot immediately.
        source.onended = null;
        sources.delete(source);
        source.disconnect();
        if (sources.size === 0) stopMouth();
        maybeFinish();
      };
      source.start(startAt);
      if (!started) {
        started = true;
        companionSpeaking(true);
        onStarted?.();
        const ttfaMs = firstTextAt ? Math.max(0, performance.now() - firstTextAt) : 0;
        window.dispatchEvent(new CustomEvent("wildz-creature-voice-latency", {
          detail: {
            assetId,
            signature: neural.signature,
            ttfaMs: Math.round(ttfaMs * 10) / 10,
            targetMs: 300,
            withinTarget: ttfaMs <= 300,
            engine,
            backend: engine === "receiz-proof-neural-offline" ? localNeuralVoiceBackend() : "proof-dsp"
          }
        }));
      }
      startMouth();
  };

  const queueChunk = async (chunk: CreatureVoiceChunk) => {
    if (settled || inference.signal.aborted) return;
    if (chunk.voiceSignature && chunk.voiceSignature !== neural.signature) {
      throw new Error("creature_voice_signature_mismatch");
    }
    pendingDecodes += 1;
    try {
      const graph = await ensureGraph();
      const bytes = encodedAudio(chunk);
      let buffer: AudioBuffer;
      try {
        buffer = await graph.context.decodeAudioData(bytes.slice(0));
      } catch {
        if (graph.context.state !== "running") await graph.context.resume();
        buffer = await graph.context.decodeAudioData(bytes.slice(0));
      }
      // Receiz performance never replaces the creature's audible proof voice.
      // It contributes only a bounded cadence and emphasis envelope.
      const data = buffer.getChannelData(0);
      const bins = 32;
      const energy = Array.from({ length: bins }, (_, bin) => {
        const start = Math.floor(data.length * bin / bins);
        const end = Math.max(start + 1, Math.floor(data.length * (bin + 1) / bins));
        let sum = 0;
        for (let index = start; index < end; index += 1) sum += data[index]! * data[index]!;
        return Math.sqrt(sum / (end - start));
      });
      const peak = Math.max(.0001, ...energy);
      const localDuration = proofSpeechUnits(accumulatedText, neural.rate).reduce((sum, unit) => sum + unit.duration, 0);
      performanceEnrichment = {
        durationScale: Math.max(.9, Math.min(1.1, buffer.duration / Math.max(.1, localDuration))),
        energy: energy.map((value) => Math.max(0, Math.min(1, value / peak)))
      };
    } finally {
      pendingDecodes -= 1;
      maybeFinish();
    }
  };

  const queueLocalProofVoice = async () => {
    if (!accumulatedText.trim() || settled || inference.signal.aborted) return;
    pendingDecodes += 1;
    try {
      const graph = await ensureGraph();
      const buffer = synthesizeProofVoice(graph.context, accumulatedText, neural, speakingMoment, performanceEnrichment);
      scheduleBuffer(buffer, accumulatedText, graph, "receiz-proof-source-filter");
    } finally {
      pendingDecodes -= 1;
      maybeFinish();
    }
  };

  const replay = speakingMoment.fieldAudio;
  const neuralAvailable = () => speakingMoment.neuralOnly || (!speakingMoment.quickVoice && (!!replay?.cached || localNeuralVoiceReady()));
  let useLocalNeural = neuralAvailable();
  let neuralTextCursor = 0;
  let neuralChain = Promise.resolve();

  // One worker, two outstanding phrases at most. Let the worker start
  // the next phrase while the main thread conditions the previous one.
  // Playback stays ordered even when the second phrase is a cache hit.
  let inFlight = 0;
  const queueNeuralPhrase = (phrase: string, prepared?:Promise<RenderedVoice|undefined>) => {
    pendingDecodes++;
    inFlight++;
    const synthesize = (words:string, signal:AbortSignal) => renderLocalNeuralVoice(words, neural, signal, speakingMoment.temperament, speakingMoment.neuralOnly);
    const live = (words=phrase, signal=inference.signal) => synthesize(words,signal).catch(error=>{
      // Retry an unplayed phrase once. A foreground call may replace a
      // crashed worker, never a timed-out, hidden or superseded utterance.
      if (!speakingMoment.neuralOnly || signal.aborted || document.hidden
        || (!localNeuralVoiceReady() && !speakingMoment.conversation)
        || !(error instanceof Error) || error.message!=="wildz_local_neural_voice_failed") throw error;
      return synthesize(words,signal);
    });
    const render = () => {
      const clip = speakingMoment.conversation && packedCallAudio(neural,speakingMoment.temperament,phrase,
        localNeuralVoiceReady(),stop=>live(phrase,AbortSignal.any([inference.signal,stop])),speakingMoment.phrases?.leads);
      return clip ? clip.then(audio=>audio ?? live()) : live();
    };
    const phrases = speakingMoment.phrases;
    const conversationAudio = async () => {
      if (!phrases) return render();
      const address = speakingMoment.conversation && callAddress(phrase);
      if (address) {
        // A prepared name can be ready before the pack. Never put a
        // second live render behind a cached full line when offline.
        const key = JSON.stringify([neural.signature,speakingMoment.temperament,phrase]);
        if (phrases.has?.(key)) return phrases(phrase,neural,speakingMoment.temperament,inference.signal,render);
        // The final text needs this exact word even on a first encounter.
        // Start the one CPU worker while the independent public clip loads.
        const mood = speakingMoment.temperament;
        if (speakingMoment.neuralOnly && !phrases.has?.(JSON.stringify([neural.signature,mood,address.word]))
          && !inference.signal.aborted && !document.hidden) prepareLocalNeuralVoice();
        const preparedLead = phrases.preparedAddress?.(addressKey(neural,mood,address.recall));
        const installed = preparedLead && await preparedLead;
        if (inference.signal.aborted) return null;
        const join = installed ?? await addressAudio(neural,mood,address.recall);
        if (inference.signal.aborted) return null;
        if (join) {
          const word = await phrases(address.word,neural,speakingMoment.temperament,inference.signal,()=>live(address.word));
          const complete = join(word);
          if (complete) return complete;
        }
      }
      return phrases(phrase,neural,speakingMoment.temperament,inference.signal,render);
    };
    const fixed = replay?.text === phrase ? replay : undefined;
    const hush = /^sh{2,}[,.!?:;…]*$/i.test(phrase);
    const audio = hush ? Promise.resolve(hushAudio(neural.seed)) : prepared ?? (fixed?.cached ? Promise.resolve(fixed.cached) : conversationAudio().catch(() => null));
    neuralChain = neuralChain.then(async () => {
      if (settled || inference.signal.aborted) return;
      const rendered = await audio;
      if (settled || inference.signal.aborted) return;
      const graph = await ensureGraph();
      try {
        if (!rendered) throw new Error("creature_voice_unavailable");
        // Write breath edits straight into the playback channel. With
        // no edits, apply the envelope as we copy the held PCM once.
        const { sampleRate } = rendered;
        let buffer: AudioBuffer | undefined;
        const allocate = (length: number) => {
          buffer = graph.context.createBuffer(1, length, sampleRate);
          return buffer.getChannelData(0);
        };
        let raw = rendered.samples;
        // A streamed lead was already paced when measuring its duration.
        if (!fixed?.ending) {
          const trimmed = trimNeuralPadding(raw, sampleRate, phrase, .5);
          raw = speakingMoment.conversation && !hush
            ? paceConversationSpeech(trimmed, sampleRate, phrase, allocate, !started)
            : shortenSpeechPauses(trimmed, sampleRate, phrase);
        }
        buffer ??= graph.context.createBuffer(1, raw.length, sampleRate);
        conditionNeuralVoice(raw, buffer.getChannelData(0), sampleRate, neural, speakingMoment);
        scheduleBuffer(buffer, phrase, graph, "receiz-proof-neural-offline");
        if (fixed?.ending) nextStartAt += .02; // remaining comma breath after both edge pads
        if (fixed?.cache && !fixed.cached && !inference.signal.aborted) void fixed.cache.save(rendered);
      } catch {
        if (settled || inference.signal.aborted || speakingMoment.fieldContext || speakingMoment.neuralOnly) return;
        // The proof instrument is an always-local acoustic floor. This affects
        // neither authored text nor memory and is never surfaced as a failure.
        const buffer = synthesizeProofVoice(graph.context, phrase, neural, speakingMoment, performanceEnrichment);
        scheduleBuffer(buffer, phrase, graph, "receiz-proof-source-filter");
      }
    }).catch(() => abort()).finally(() => {
      inFlight--;
      pendingDecodes--;
      queueAvailableNeuralPhrases(finishing);
      maybeFinish();
    });
  };

  // A never-before-spoken combination can reuse exact sentences from this
  // leader's bounded cache. Keep mixed cold replies intact to avoid stalls.
  const held = speakingMoment.phrases?.has;
  const hasSentence = held ? (line:string)=>held(JSON.stringify([neural.signature,speakingMoment.temperament,line])) : undefined;
  const queueAvailableNeuralPhrases = (final: boolean) => {
    while (!settled && !inference.signal.aborted && inFlight < 2) {
      // A verified pack can contain a complete line with several clauses.
      // Consume it once, without asking the worker to generate its fragments.
      const recordedEnd = speakingMoment.conversation ? packedCallEnd(accumulatedText,neuralTextCursor,hasSentence) : undefined;
      const end = replay?.cached && replay.text === accumulatedText
        ? accumulatedText.length : recordedEnd ?? (speakingMoment.conversation ? nextConversationPhraseEnd : nextNeuralPhraseEnd)(
          accumulatedText, neuralTextCursor, final);
      if (end <= neuralTextCursor) break;
      const phrase = accumulatedText.slice(neuralTextCursor, end).trim();
      neuralTextCursor = end;
      if (phrase) {
        queueNeuralPhrase(phrase);
        if (replay?.ending && replay.cached && phrase===replay.text)
          queueNeuralPhrase(replay.ending.words,replay.ending.audio);
      }

    }
  };

  cancelCreatureVoice();
  activeSpeech = {
    assetId,abort,completed,
    carry(phrases) {
      if (carried || !speakingMoment.onMouth || phrases !== speakingMoment.phrases) return;
      // The dialog takes over the same source before field cleanup runs.
      carried = true;
      signal.removeEventListener("abort",abort);
      context?.addEventListener?.("statechange",interrupted);
    }
  };
  signal.addEventListener("abort", abort, { once: true });
  if (!speakingMoment.quickVoice && !replay?.cached && !speakingMoment.conversation) prepareLocalNeuralVoice();

  return {
    pushText(delta) {
      if (finishing || settled || inference.signal.aborted) return;
      if (delta && !firstTextAt) firstTextAt = performance.now();
      accumulatedText += delta;
      useLocalNeural ||= neuralAvailable();
      if (useLocalNeural) queueAvailableNeuralPhrases(false);
    },
    pushAudio(chunk) {
      if (finishing || settled || speakingMoment.neuralOnly || speakingMoment.fieldContext) return;
      decodeChain = decodeChain.then(() => queueChunk(chunk)).catch(() => undefined);
    },
    finish() {
      if (finishing || settled) return;
      finishing = true;
      useLocalNeural ||= neuralAvailable();
      if (useLocalNeural) queueAvailableNeuralPhrases(true);
      else if (!speakingMoment.fieldContext) {
        // The compact proof instrument starts without waiting for installation;
        // neural readiness is never placed in the response or memory hot path.
        void queueLocalProofVoice().catch(() => settle(false));
      }
      void decodeChain.finally(maybeFinish);
      void neuralChain.finally(maybeFinish);
      maybeFinish();
    },
    abort,
    completed
  };
}

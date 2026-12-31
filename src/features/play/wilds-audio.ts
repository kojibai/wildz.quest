import type { WildsEcologyFamilyId } from "./wilds-ecology";
import type { WildsBossFamilyId } from "./wilds-boss-ecology";
import { KAI_PULSE_DURATION_MS } from "./kai-klok-moment";
import { WILDS_AUDIO_BY_ID } from "./wilds-audio-catalog";
import { selectWildsAudioProgram, type WildsAudioMemory, type WildsAudioProgram } from "./wilds-audio-director";
import type { WildsAudioScene } from "./wilds-audio-scene";
import type { WildsEmbodiedSound } from "./wilds-embodied-audio";

export type WildsAudioSettings = {
  master: number;
  effects: number;
  ambience: number;
  music: number;
  muted: boolean;
};

// Short, layered phrases. These use the shared effect budget and audio
// clock, so entering a dream never starts a second mixer or music loop.
const dreamVoices = {
  "dream-root": { frequency: 294, endFrequency: 294, duration: .48, gain: .13, type: "sine" },
  "dream-flow": { frequency: 370, endFrequency: 370, duration: .48, gain: .12, type: "sine" },
  "dream-flame": { frequency: 440, endFrequency: 440, duration: .48, gain: .115, type: "sine" },
  "dream-light": { frequency: 587, endFrequency: 587, duration: .48, gain: .1, type: "sine" },
  "dream-enter": { frequency: 147, endFrequency: 294, duration: .95, gain: .115, type: "sine" },
  "dream-wake": { frequency: 587, endFrequency: 294, duration: .74, gain: .105, type: "sine" },
  "dream-guide": { frequency: 294, endFrequency: 880, duration: .56, gain: .095, type: "triangle" },
  "dream-shard": { frequency: 1175, endFrequency: 1173, duration: .38, gain: .09, type: "sine" },
  "dream-mend": { frequency: 587, endFrequency: 588, duration: .68, gain: .11, type: "sine" },
  "dream-threat": { frequency: 146, endFrequency: 73, duration: .8, gain: .14, type: "triangle" },
  "dream-lock": { frequency: 196, endFrequency: 784, duration: .34, gain: .07, type: "triangle" },
  "dream-break": { frequency: 390, endFrequency: 55, duration: .46, gain: .16, type: "triangle" },
  "dream-gate": { frequency: 440, endFrequency: 441, duration: .47, gain: .105, type: "sine" },
  "dream-center": { frequency: 587, endFrequency: 588, duration: .56, gain: .11, type: "sine" },
  "dream-vision": { frequency: 294, endFrequency: 294, duration: 1.32, gain: .135, type: "sine" },
  "dream-miss": { frequency: 220, endFrequency: 98, duration: .45, gain: .135, type: "triangle" },
  "dream-lost": { frequency: 196, endFrequency: 49, duration: 1.08, gain: .15, type: "sine" }
} as const;
export type DreamCue = keyof typeof dreamVoices;

export type WildsAudioCue =
  | DreamCue
  | "search"
  | "proximity-warm"
  | "proximity-hot"
  | "rustle"
  | "emerge"
  | "battle-hit"
  | "capture"
  | "seal"
  | "reveal"
  | "evolve"
  | "lineage"
  | "kai-beat"
  | "kai-ark"
  | "player-arrival"
  | "weather-pollen"
  | "landmark-near"
  | "settlement-arrival"
  | "settlement-service"
  | "route-step"
  | "companion-fold"
  | "companion-arrive"
  | "route-complete"
  | "foliage-surge"
  | "ecology-rumor"
  | "ecology-step"
  | "ecology-resolved"
  | "ecology-market"
  | "ecology-ruin"
  | "ecology-portal"
  | "ecology-festival"
  | "ecology-migration"
  | "ecology-bloom"
  | "ecology-storm"
  | "ecology-distress"
  | "boss-crystal"
  | "boss-skycoil"
  | "boss-mirecrown"
  | "boss-embermane"
  | "boss-tidal"
  | "boss-echo"
  | "boss-lumen"
  | "boss-voidroot"
  | "boss-action"
  | "boss-transform"
  | "boss-vulnerable"
  | "boss-defeat"
  | "trainer-challenge"
  | "companion-detent"
  | "companion-lift"
  | "companion-close"
  | "companion-choose"
  | "companion-tap"
  | "confirm"
  | "error";

export type WildsEncounterAudioState = {
  phase: string;
  proximity?: string;
};

export const DEFAULT_WILDS_AUDIO_SETTINGS: WildsAudioSettings = {
  master: 0.72,
  effects: 0.82,
  ambience: 0.42,
  music: 0.3,
  muted: false
};

type AudioParamLike = {
  setValueAtTime(value: number, time: number): void;
  linearRampToValueAtTime?(value: number, time: number): void;
  cancelAndHoldAtTime?(time: number): void;
  readonly value?: number;
  exponentialRampToValueAtTime(value: number, time: number): void;
  cancelScheduledValues?(time: number): void;
  setTargetAtTime?(value: number, time: number, timeConstant: number): void;
};

// Schedule on the audio clock. No timers, delayed playback or per-frame work.
function fadeIn(gain: AudioParamLike, now: number, duration: number, volume: number) {
  if (!gain.linearRampToValueAtTime) {
    gain.setValueAtTime(.0001, now);
    gain.exponentialRampToValueAtTime(volume, now + duration);
    return;
  }
  gain.setValueAtTime(0, now);
  gain.linearRampToValueAtTime(volume * .08, now + duration * .2);
  gain.linearRampToValueAtTime(volume * .92, now + duration * .8);
  gain.linearRampToValueAtTime(volume, now + duration);
}

function holdGain(gain: AudioParamLike, now: number, fallback: number) {
  if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(now);
  else {
    const level = gain.value ?? fallback;
    gain.cancelScheduledValues?.(now);
    gain.setValueAtTime(level, now);
  }
}

type OscillatorLike = {
  onended?: (() => void) | null;
  type: string;
  frequency: AudioParamLike;
  connect(target: unknown): void;
  disconnect(): void;
  start(time?: number): void;
  stop(time?: number): void;
};

type GainLike = {
  gain: AudioParamLike;
  connect(target: unknown): void;
  disconnect(): void;
};

type AudioBufferSourceLike = {
  buffer: unknown;
  loop?: boolean;
  onended?: (() => void) | null;
  playbackRate?: AudioParamLike;
  connect(target: unknown): void;
  disconnect(): void;
  start(time?: number): void;
  stop(time?: number): void;
};

type WildsAudioFetchResponse = {
  ok: boolean;
  arrayBuffer(): Promise<ArrayBuffer>;
};

export type WildsAudioContextLike = {
  readonly state?: string;
  currentTime: number;
  destination: unknown;
  resume(): Promise<void>;
  suspend?(): Promise<void>;
  close(): Promise<void>;
  createOscillator(): OscillatorLike;
  createGain(): GainLike;
  createBiquadFilter?(): {type:string; frequency:AudioParamLike; Q:AudioParamLike; connect(target:unknown):void; disconnect():void};
  createBufferSource?(): AudioBufferSourceLike;
  decodeAudioData?(data: ArrayBuffer): Promise<unknown>;
  createStereoPanner?(): { pan: AudioParamLike; connect(target: unknown): void; disconnect(): void };
};

type CueVoice = {
  frequency: number;
  endFrequency: number;
  duration: number;
  gain: number;
  type: "sine" | "triangle" | "square" | "sawtooth";
};

// The gesture starts the phrase immediately. Only the envelopes and intervals
// borrow from the Kai breath, so a player's input never waits for a beat.
const PHI = (1 + Math.sqrt(5)) / 2;
const tickSeconds = KAI_PULSE_DURATION_MS / 1000 / PHI ** 9;
const CUE_VOICES: Readonly<Record<WildsAudioCue, CueVoice>> = {
  ...dreamVoices,
  search: { frequency: 440, endFrequency: 760, duration: 0.28, gain: 0.18, type: "sine" },
  "proximity-warm": { frequency: 520, endFrequency: 620, duration: 0.34, gain: 0.16, type: "triangle" },
  "proximity-hot": { frequency: 620, endFrequency: 920, duration: 0.42, gain: 0.2, type: "triangle" },
  rustle: { frequency: 180, endFrequency: 260, duration: 0.24, gain: 0.12, type: "sawtooth" },
  emerge: { frequency: 220, endFrequency: 740, duration: 0.58, gain: 0.22, type: "triangle" },
  "battle-hit": { frequency: 150, endFrequency: 72, duration: 0.2, gain: 0.28, type: "square" },
  capture: { frequency: 380, endFrequency: 720, duration: 0.5, gain: 0.22, type: "triangle" },
  seal: { frequency: 660, endFrequency: 1_180, duration: 0.48, gain: 0.2, type: "sine" },
  reveal: { frequency: 520, endFrequency: 1_320, duration: 0.78, gain: 0.2, type: "triangle" },
  evolve: { frequency: 420, endFrequency: 1_480, duration: 1.1, gain: 0.2, type: "sine" },
  lineage: { frequency: 360, endFrequency: 1_040, duration: 1.15, gain: 0.18, type: "triangle" },
  "kai-beat": { frequency: 392, endFrequency: 523, duration: 0.22, gain: 0.07, type: "sine" },
  "kai-ark": { frequency: 261.63, endFrequency: 659.25, duration: 0.82, gain: 0.1, type: "triangle" },
  "player-arrival": { frequency: 490, endFrequency: 820, duration: 0.36, gain: 0.14, type: "sine" },
  "weather-pollen": { frequency: 310, endFrequency: 470, duration: 0.7, gain: 0.08, type: "sine" },
  "landmark-near": { frequency: 330, endFrequency: 880, duration: 0.72, gain: 0.14, type: "triangle" },
  "settlement-arrival": { frequency: 294, endFrequency: 784, duration: 0.82, gain: 0.16, type: "triangle" },
  "settlement-service": { frequency: 587, endFrequency: 988, duration: 0.42, gain: 0.13, type: "sine" },
  "route-step": { frequency: 440, endFrequency: 554, duration: 0.16, gain: 0.1, type: "triangle" },
  "companion-fold": { frequency: 98, endFrequency: 1568, duration: .46, gain: .16, type: "triangle" },
  "companion-arrive": { frequency: 392, endFrequency: 49, duration: .82, gain: .24, type: "sine" },
  "route-complete": { frequency: 523, endFrequency: 1_176, duration: 0.72, gain: 0.17, type: "sine" },
  "foliage-surge": { frequency: 170, endFrequency: 390, duration: 0.34, gain: 0.11, type: "sawtooth" },
  "ecology-rumor": { frequency: 196, endFrequency: 294, duration: 0.55, gain: 0.09, type: "sine" },
  "ecology-step": { frequency: 392, endFrequency: 523, duration: 0.22, gain: 0.11, type: "triangle" },
  "ecology-resolved": { frequency: 523, endFrequency: 1_318, duration: 0.92, gain: 0.17, type: "sine" },
  "ecology-market": { frequency: 330, endFrequency: 659, duration: 0.58, gain: 0.13, type: "triangle" },
  "ecology-ruin": { frequency: 174, endFrequency: 349, duration: 0.78, gain: 0.12, type: "sine" },
  "ecology-portal": { frequency: 277, endFrequency: 1_109, duration: 0.7, gain: 0.14, type: "sawtooth" },
  "ecology-festival": { frequency: 440, endFrequency: 880, duration: 0.68, gain: 0.13, type: "triangle" },
  "ecology-migration": { frequency: 220, endFrequency: 440, duration: 0.64, gain: 0.12, type: "triangle" },
  "ecology-bloom": { frequency: 349, endFrequency: 988, duration: 0.72, gain: 0.12, type: "sine" },
  "ecology-storm": { frequency: 123, endFrequency: 247, duration: 0.66, gain: 0.15, type: "sawtooth" },
  "ecology-distress": { frequency: 262, endFrequency: 196, duration: 0.48, gain: 0.14, type: "square" },
  "boss-crystal": { frequency: 196, endFrequency: 988, duration: .72, gain: .17, type: "triangle" },
  "boss-skycoil": { frequency: 147, endFrequency: 1_176, duration: .66, gain: .17, type: "sawtooth" },
  "boss-mirecrown": { frequency: 82, endFrequency: 220, duration: .88, gain: .18, type: "triangle" },
  "boss-embermane": { frequency: 110, endFrequency: 659, duration: .58, gain: .19, type: "square" },
  "boss-tidal": { frequency: 123, endFrequency: 523, duration: .82, gain: .16, type: "sine" },
  "boss-echo": { frequency: 174, endFrequency: 698, duration: .9, gain: .15, type: "sine" },
  "boss-lumen": { frequency: 392, endFrequency: 1_318, duration: .78, gain: .14, type: "triangle" },
  "boss-voidroot": { frequency: 73, endFrequency: 294, duration: 1.05, gain: .2, type: "sawtooth" },
  "boss-action": { frequency: 220, endFrequency: 440, duration: .18, gain: .18, type: "square" },
  "boss-transform": { frequency: 147, endFrequency: 880, duration: .94, gain: .2, type: "sawtooth" },
  "boss-vulnerable": { frequency: 523, endFrequency: 1_397, duration: .6, gain: .18, type: "triangle" },
  "boss-defeat": { frequency: 196, endFrequency: 1_568, duration: 1.35, gain: .22, type: "sine" },
  "trainer-challenge": { frequency: 196, endFrequency: 880, duration: .68, gain: .18, type: "triangle" },
  "companion-detent": { frequency: 720, endFrequency: 880, duration: tickSeconds, gain: .065, type: "sine" },
  "companion-tap": { frequency: 540, endFrequency: 660, duration: tickSeconds, gain: .05, type: "sine" },
  "companion-lift": { frequency: 440, endFrequency: 440 * PHI, duration: tickSeconds * PHI, gain: .065, type: "sine" },
  "companion-close": { frequency: 440 * PHI, endFrequency: 440, duration: tickSeconds * PHI, gain: .045, type: "sine" },
  "companion-choose": { frequency: 440, endFrequency: 554, duration: tickSeconds * PHI ** 2, gain: .085, type: "sine" },
  confirm: { frequency: 540, endFrequency: 760, duration: 0.18, gain: 0.14, type: "sine" },
  error: { frequency: 210, endFrequency: 130, duration: 0.24, gain: 0.16, type: "square" }
};

const CUE_ASSETS: Partial<Record<WildsAudioCue, string>> = {
  seal: "receiz-kai-turah-signature",
  confirm: "ui-confirm",
  error: "ui-error",
  "battle-hit": "strike-slice",
  "landmark-near": "door-open",
  "settlement-arrival": "door-open",
  "settlement-service": "receiz-kai-turah-signature",
  "route-step": "step-2",
  "route-complete": "proof-latch"
};

export function audioAssetIdForCue(cue: WildsAudioCue): string | null {
  return CUE_ASSETS[cue] ?? null;
}

export function settlementAudioCue(action: "arrival" | "service" | "route-step" | "route-complete"): WildsAudioCue {
  return action === "arrival" ? "settlement-arrival"
    : action === "service" ? "settlement-service"
      : action === "route-step" ? "route-step"
        : "route-complete";
}

const ECOLOGY_FAMILY_CUES: Record<WildsEcologyFamilyId, WildsAudioCue> = {
  "wandering-market": "ecology-market",
  "echo-ruin": "ecology-ruin",
  "unstable-portal": "ecology-portal",
  "convergence-festival": "ecology-festival",
  "creature-migration": "ecology-migration",
  "resource-bloom": "ecology-bloom",
  stormfront: "ecology-storm",
  "settlement-distress": "ecology-distress"
};

export function ecologyAudioCue(action: "rumor" | "discovered" | "step" | "resolved", familyId: WildsEcologyFamilyId): WildsAudioCue {
  return action === "rumor" ? "ecology-rumor"
    : action === "step" ? "ecology-step"
      : action === "resolved" ? "ecology-resolved"
        : ECOLOGY_FAMILY_CUES[familyId];
}

const BOSS_FAMILY_CUES: Record<WildsBossFamilyId, WildsAudioCue> = {
  "crystal-burrower": "boss-crystal", "skycoil-tempest": "boss-skycoil", "mirecrown-colossus": "boss-mirecrown",
  "embermane-siegebeast": "boss-embermane", "tidal-prism-leviathan": "boss-tidal", "echo-antler-warden": "boss-echo",
  "lumen-moth-sovereign": "boss-lumen", "voidroot-devourer": "boss-voidroot"
};

export function bossAudioCue(action: "telegraph" | "action" | "transform" | "vulnerable" | "defeat", familyId: WildsBossFamilyId): WildsAudioCue {
  return action === "action" ? "boss-action" : action === "transform" ? "boss-transform" : action === "vulnerable" ? "boss-vulnerable" : action === "defeat" ? "boss-defeat" : BOSS_FAMILY_CUES[familyId];
}

function clampUnit(value: unknown, fallback: number) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(1, Math.max(0, value))
    : fallback;
}

export function normalizeWildsAudioSettings(value: unknown): WildsAudioSettings {
  if (!value || typeof value !== "object") return { ...DEFAULT_WILDS_AUDIO_SETTINGS };
  const candidate = value as Partial<WildsAudioSettings>;
  return {
    master: clampUnit(candidate.master, DEFAULT_WILDS_AUDIO_SETTINGS.master),
    effects: clampUnit(candidate.effects, DEFAULT_WILDS_AUDIO_SETTINGS.effects),
    ambience: clampUnit(candidate.ambience, DEFAULT_WILDS_AUDIO_SETTINGS.ambience),
    music: clampUnit(candidate.music, DEFAULT_WILDS_AUDIO_SETTINGS.music),
    muted: typeof candidate.muted === "boolean" ? candidate.muted : DEFAULT_WILDS_AUDIO_SETTINGS.muted
  };
}

export function audioCuesForTransition(
  previous: WildsEncounterAudioState,
  next: WildsEncounterAudioState
): WildsAudioCue[] {
  if (previous.phase === next.phase && previous.proximity === next.proximity) return [];
  if (previous.phase === "hint" && next.phase === "hint") {
    if (next.proximity === "hot") return ["proximity-hot", "foliage-surge"];
    if (next.proximity === "warm") return ["proximity-warm"];
  }
  if (next.phase === "searching") return ["search"];
  if (next.phase === "hint") {
    const proximityCue = next.proximity === "hot"
      ? "proximity-hot"
      : next.proximity === "warm" ? "proximity-warm" : null;
    return ["search", proximityCue, "rustle"].filter((cue): cue is WildsAudioCue => cue !== null);
  }
  if (next.phase === "emerging") return ["emerge"];
  if (next.phase === "capsule") return ["capture"];
  if (next.phase === "sealed") return ["seal"];
  if (next.phase === "revealed") return ["reveal"];
  return [];
}

export function createWildsAudioRuntime(
  factory: () => WildsAudioContextLike | { context: WildsAudioContextLike; output: Promise<void> },
  fetcher: (path: string) => Promise<WildsAudioFetchResponse> = (path) => fetch(path)
) {
  let context: WildsAudioContextLike | null = null;
  let output: Promise<void> | undefined;
  let unlocked = false;
  let settings = { ...DEFAULT_WILDS_AUDIO_SETTINGS };
  let destroyed = false;
  let ambience: Array<{ oscillator: OscillatorLike; gain: GainLike }> = [];
  const buffers = new Map<string, unknown>();
  const loading = new Map<string, Promise<void>>();
  const unavailableOffline = new Set<string>();
  const retryAt = new Map<string, number>();
  // A stalled output device can delay ended events indefinitely. Bound only
  // transient effects. Speech, music and environmental loops are independent.
  type EffectSource = AudioBufferSourceLike | OscillatorLike;
  const activeSources = new Map<EffectSource, GainLike>();
  const releaseEffect = (source: EffectSource, stop = false) => {
    const gain = activeSources.get(source);
    if (!gain) return;
    activeSources.delete(source);
    source.onended = null;
    // Synthesized tones already schedule their stop at creation. Disconnect
    // them immediately without scheduling a second stop on teardown.
    if (stop && "buffer" in source) {
      try { source.stop(); } catch { /* The device may already have closed. */ }
    }
    source.disconnect();
    gain.disconnect();
  };
  const stopEffects = () => {
    for (const source of activeSources.keys()) releaseEffect(source, true);
  };
  const trackEffect = (source: EffectSource, gain: GainLike) => {
    if (activeSources.size >= 16) {
      const oldest = activeSources.keys().next().value;
      if (oldest) releaseEffect(oldest, true);
    }
    activeSources.set(source, gain);
    source.onended = () => releaseEffect(source);
  };
  const embodiedSources = new Map<AudioBufferSourceLike, { cleanup: () => void; gain: GainLike; sound: WildsEmbodiedSound }>();
  let airflowSource: AudioBufferSourceLike | null = null;
  let programSources: Array<{ assetId: string; source: AudioBufferSourceLike; gain: GainLike; kind: "music" | "ambience" }> = [];
  let programMemory: WildsAudioMemory = { activeProgramId: null, enteredAt: 0, recent: [] };
  let sceneRequest = 0;

  const prepare = () => {
    if (destroyed || context) return;
    const created = factory();
    if ("context" in created && "output" in created) {
      context = created.context;
      output = created.output.catch(() => {
        // Never keep a silent device after a failed default-output switch.
        if (context !== created.context) return;
        context = null;
        void created.context.close().catch(() => undefined);
      });
    } else {
      context = created;
      output = undefined;
    }
  };

  const preload = async (assetIds: readonly string[]) => {
    if (!context || destroyed || !context.decodeAudioData || !context.createBufferSource) return;
    const decodingContext=context;
    await Promise.all(assetIds.map(async (assetId) => {
      if (buffers.has(assetId)) return;
      const offline = typeof navigator !== "undefined" && navigator.onLine === false;
      // Cached files may still load offline. Try once; walking must not retry a
      // missing optional recording every scene update. Reconnect permits retry.
      if (offline && unavailableOffline.has(assetId)) return;
      if (!offline) unavailableOffline.delete(assetId);
      if ((retryAt.get(assetId) ?? 0) > performance.now()) return;
      retryAt.delete(assetId);
      const existing = loading.get(assetId);
      if (existing) return existing;
      const asset = WILDS_AUDIO_BY_ID.get(assetId);
      if (!asset) return;
      const request = (async () => {
        try {
          const response = await fetcher(asset.path);
          if(destroyed||context!==decodingContext)return;
          if (!response.ok) throw new Error(`Audio load failed: ${assetId}`);
          const bytes=await response.arrayBuffer();
          if(destroyed||context!==decodingContext)return;
          const buffer=await decodingContext.decodeAudioData!(bytes);
          if(!destroyed&&context===decodingContext)buffers.set(assetId,buffer);
        } catch(error) {
          // A reload can close the context while fetch/decode is in flight.
          if(destroyed||context!==decodingContext)return;
          if (typeof navigator !== "undefined" && navigator.onLine === false) unavailableOffline.add(assetId);
          else retryAt.set(assetId, performance.now() + 4000);
          throw error;
        }
      })().finally(() => loading.delete(assetId));
      loading.set(assetId, request);
      return request;
    }));
  };

  let nextTickAt = 0;
  const play = (cue: WildsAudioCue) => {
    if (!context || !unlocked || destroyed || settings.muted || !settings.effects || !settings.master) return;
    if (context.state && context.state !== "running") return;
    const dream = cue.startsWith("dream-");
    const companion = cue.startsWith("companion-");
    if (cue === "companion-detent") {
      if (context.currentTime < nextTickAt) return;
      nextTickAt = context.currentTime + tickSeconds / PHI;
    }
    const assetId = audioAssetIdForCue(cue);
    const buffer = assetId ? buffers.get(assetId) : null;
    if (buffer && context.createBufferSource) {
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      gain.gain.setValueAtTime(Math.max(0.0001, settings.master * settings.effects), context.currentTime);
      source.connect(gain);
      gain.connect(context.destination);
      trackEffect(source, gain);
      source.start(context.currentTime);
      return;
    }
    const voice = CUE_VOICES[cue];
    const onset = context.currentTime;
    const synth = (transpose = 1, delay = 0, gainScale = 1) => {
      const oscillator = context!.createOscillator();
      const gain = context!.createGain();
      const now = onset + delay;
      const volume = Math.max(0.0001, voice.gain * gainScale * settings.master * settings.effects);
      oscillator.type = voice.type;
      oscillator.frequency.setValueAtTime(voice.frequency * transpose, now);
      oscillator.frequency.exponentialRampToValueAtTime(voice.endFrequency * transpose, now + voice.duration);
      if (dream) fadeIn(gain.gain, now, Math.min(.014,voice.duration*.025), volume);
      else if (companion) fadeIn(gain.gain, now, voice.duration / PHI ** 5, volume);
      else gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + voice.duration);
      trackEffect(oscillator, gain);
      oscillator.connect(gain);
      gain.connect(context!.destination);
      oscillator.start(now);
      oscillator.stop(now + voice.duration);
    };
    synth();
    if (dream) {
      switch (cue) {
        case "dream-enter": case "dream-vision": case "dream-mend":
          synth(1.5,.08,.66); synth(2,.16,.48); synth(3,.26,.24); break;
        case "dream-root": case "dream-flow": case "dream-flame": case "dream-light":
          synth(2,.008,.33); synth(3,.022,.12); break;
        case "dream-shard": case "dream-center":
          synth(2.01,.012,.28); synth(1.5,.066,.56); break;
        case "dream-guide": case "dream-lock": case "dream-gate":
          synth(1.5,.025,.5); synth(.5,0,.52); break;
        case "dream-threat": case "dream-break":
          synth(1.046,0,.63); synth(.5,.044,.72); break;
        default: synth(.75,.084,.55);
      }
    }
    if (cue === "companion-fold") synth(1.5,.04,.45);
    if (cue === "companion-arrive") {
      synth(.5,.13,.64);
      synth(3,.19,.24);
    }
    if (cue === "companion-choose") synth(PHI ** 2, voice.duration / PHI ** 2, .16);
    if (cue === "kai-ark") synth(1.5, 0.075, 0.62);
  };

  const stopEmbodied = () => {
    for (const [source, { cleanup }] of embodiedSources) {
      try { source.stop(); } catch { /* Already ended. */ }
      cleanup();
    }
  };
  const startEmbodied = (sound: WildsEmbodiedSound, loop=false): AudioBufferSourceLike | null => {
    // Optional sounds never await samples and never synthesize a loading fallback.
    if (!context || !unlocked || destroyed || settings.muted || (embodiedSources.size >= 4 && !sound.priority)) return null;
    const buffer = buffers.get(sound.assetId);
    const volume = sound.gain * settings.master * (sound.group === "effects" ? settings.effects : settings.ambience);
    if (!buffer || !context.createBufferSource || !Number.isFinite(volume) || !Number.isFinite(sound.pan) || !Number.isFinite(sound.playbackRate) || volume <= 0) return null;
    // Replace only an incidental one-shot, and only for a playable strike.
    // Leave the airflow loop and other work contacts intact under load.
    if (embodiedSources.size >= 4) {
      for (const [voice, entry] of embodiedSources) {
        if (voice === airflowSource || entry.sound.priority) continue;
        try { voice.stop(); } catch { /* Already ended. */ }
        entry.cleanup();
        break;
      }
      if (embodiedSources.size >= 4) return null;
    }
    const source = context.createBufferSource(), gain = context.createGain();
    const panner = context.createStereoPanner?.();
    source.buffer = buffer;
    source.loop = loop;
    source.playbackRate?.setValueAtTime(Math.min(1.2, Math.max(.8, sound.playbackRate)), context.currentTime);
    gain.gain.setValueAtTime(loop ? .0001 : Math.min(.35, volume), context.currentTime);
    if(loop)gain.gain.exponentialRampToValueAtTime(Math.min(.35, volume),context.currentTime+.16);
    source.connect(gain);
    if (panner) {
      panner.pan.setValueAtTime(Math.max(-1, Math.min(1, sound.pan)), context.currentTime);
      gain.connect(panner); panner.connect(context.destination);
    } else gain.connect(context.destination);
    const cleanup = () => {
      if (!embodiedSources.has(source)) return;
      embodiedSources.delete(source); source.onended = null;
      if(airflowSource===source)airflowSource=null;
      source.disconnect(); gain.disconnect(); panner?.disconnect();
    };
    source.onended = cleanup;
    embodiedSources.set(source, { cleanup, gain, sound });
    try { source.start(context.currentTime); } catch { cleanup(); return null; }
    return source;
  };
  const playEmbodied = (sound: WildsEmbodiedSound) => Boolean(startEmbodied(sound));
  const setEmbodiedAirflow = (sound: WildsEmbodiedSound | null) => {
    const volume=sound ? sound.gain*settings.master*settings.ambience : 0;
    if(!context||!unlocked||destroyed||settings.muted)return false;
    if(!sound||sound.assetId!=='flight-wind'||sound.group!=='ambience'||!Number.isFinite(volume)||!Number.isFinite(sound.playbackRate)||volume<=0){
      if(airflowSource){
        const source=airflowSource,voice=embodiedSources.get(source);airflowSource=null;
        voice?.gain.gain.cancelScheduledValues?.(context.currentTime);
        voice?.gain.gain.exponentialRampToValueAtTime(.0001,context.currentTime+.12);
        try{source.stop(context.currentTime+.12);}catch{voice?.cleanup();}
      }
      return sound===null;
    }
    const voice=airflowSource?embodiedSources.get(airflowSource):null;
    if(voice){
      voice.sound=sound;
      const smooth=(param:AudioParamLike,value:number)=>{
        param.cancelScheduledValues?.(context!.currentTime);
        if(param.setTargetAtTime)param.setTargetAtTime(value,context!.currentTime,.09);
        else param.setValueAtTime(value,context!.currentTime);
      };
      smooth(voice.gain.gain,Math.min(.35,volume));
      if(airflowSource?.playbackRate)smooth(airflowSource.playbackRate,Math.min(1.2,Math.max(.8,sound.playbackRate)));
      return true;
    }
    airflowSource=startEmbodied(sound,true);
    return Boolean(airflowSource);
  };

  const stopAmbience = () => {
    ambience.forEach(({ oscillator, gain }) => {
      try { oscillator.stop(); } catch { /* The oscillator may already be stopped. */ }
      oscillator.disconnect();
      gain.disconnect();
    });
    ambience = [];
  };

  let radio=false;
  const programVolume=(kind:"music"|"ambience")=>kind==="music" && radio ? 0 : settings.master*settings[kind];
  function setRadio(playing:boolean) {
    if(radio===playing)return;
    radio=playing;
    if(!context)return;
    const now=context.currentTime;
    for(const {kind,gain} of programSources) {
      if(kind!=="music")continue;
      holdGain(gain.gain,now,playing?settings.master*settings.music:0);
      const target=programVolume(kind);
      if(gain.gain.linearRampToValueAtTime)gain.gain.linearRampToValueAtTime(target,now+.32);
      else gain.gain.setValueAtTime(target,now);
    }
  }

  const stopProgram = () => {
    programSources.forEach(({ source, gain }) => {
      source.onended = null;
      try { source.stop(); } catch { /* The loop may already be stopped. */ }
      source.disconnect();
      gain.disconnect();
    });
    programSources = [];
    programMemory = { ...programMemory, activeProgramId: null, enteredAt: 0 };
  };

  // One continuous outdoor bed. Doorways change only its tone and level,
  // leaving the playback position, music, voice and interactions alone.
  let sheltered = false;
  let outdoor: { gain:GainLike; filter:ReturnType<NonNullable<WildsAudioContextLike["createBiquadFilter"]>> } | undefined;
  function outdoorDestination(ctx:WildsAudioContextLike) {
    if (!ctx.createBiquadFilter) return ctx.destination;
    if (!outdoor) {
      const gain = ctx.createGain(), filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.Q.setValueAtTime(-3,ctx.currentTime);
      filter.frequency.setValueAtTime(sheltered ? 1650 : 20000,ctx.currentTime);
      gain.gain.setValueAtTime(sheltered ? .42 : 1,ctx.currentTime);
      filter.connect(gain);
      gain.connect(ctx.destination);
      outdoor = {gain,filter};
    }
    return outdoor.filter;
  }
  function setSheltered(next:boolean, now:number) {
    if (sheltered === next) return;
    sheltered = next;
    if (!outdoor) return;
    const adjust = (param:AudioParamLike, value:number) => {
      holdGain(param,now,param.value ?? value);
      param.exponentialRampToValueAtTime(value, now + .3);
    };
    adjust(outdoor.filter.frequency,next ? 1650 : 20000);
    adjust(outdoor.gain.gain,next ? .42 : 1);
  }

  // A walk can publish many positions while the same music is decoding.
  // Keep one continuation for the exact requested program and its layers.
  let loadingProgram: { program: WildsAudioProgram; request: number; result: Promise<string | null> } | undefined;
  const setScene = (scene: WildsAudioScene) => {
    if (!context || !unlocked || destroyed || settings.muted) return Promise.resolve(programMemory.activeProgramId);
    setSheltered(!!scene.underRoof || !!scene.underground, context.currentTime);
    const nowMs = Date.now();
    const next = selectWildsAudioProgram(scene, programMemory, nowMs);
    const pending = loadingProgram;
    if (pending && pending.request === sceneRequest && pending.program.id === next.id &&
        pending.program.layers.length === next.layers.length &&
        next.layers.every((id, index) => pending.program.layers[index] === id)) return pending.result;
    const request = ++sceneRequest;
    if (next.id === programMemory.activeProgramId) return Promise.resolve(next.id);
    const result = startProgram(next, request, nowMs).finally(() => {
      if (loadingProgram?.request === request) loadingProgram = undefined;
    });
    loadingProgram = { program: next, request, result };
    return result;
  };

  const startProgram = async (next: WildsAudioProgram, request: number, nowMs: number) => {
    const assetIds = next.layers.filter((id) => WILDS_AUDIO_BY_ID.has(id));
    try { await preload(assetIds); } catch { return programMemory.activeProgramId; }
    // Keep existing decoded/synthesized ambience when optional files are absent.
    if (assetIds.some(id => !buffers.has(id))) return programMemory.activeProgramId;
    // Decoding can finish out of order while the player moves between scenes.
    // Only the latest requested scene may replace the audible program.
    if (request !== sceneRequest || destroyed || settings.muted || !context) return programMemory.activeProgramId;
    const now = context.currentTime;
    const end = now + next.crossfadeSeconds;
    const oldSources = programSources;
    const transitioning = oldSources.length > 0;
    programSources = [];
    // The temporary low notes can still be rising when decoding finishes.
    // Release them briefly at their actual level instead of cutting mid-cycle.
    for (const { oscillator, gain } of ambience) {
      if (gain.gain.linearRampToValueAtTime) {
        holdGain(gain.gain, now, 0);
        gain.gain.linearRampToValueAtTime(0, now + .08);
        oscillator.onended = () => { oscillator.onended = null; oscillator.disconnect(); gain.disconnect(); };
        oscillator.stop(now + .08);
      } else {
        oscillator.stop();
        oscillator.disconnect();
        gain.disconnect();
      }
    }
    ambience = [];
    for (const assetId of assetIds) {
      const asset = WILDS_AUDIO_BY_ID.get(assetId);
      const buffer = buffers.get(assetId);
      if (!asset || !buffer || !context.createBufferSource || (asset.kind !== "music" && asset.kind !== "ambience")) continue;
      // Two adjacent programs can share the exact same loop. Keep its
      // playback position and live gain instead of layering a second copy.
      const index = asset.loop ? oldSources.findIndex(layer => layer.assetId === assetId) : -1;
      if (index !== -1) {
        programSources.push(oldSources.splice(index, 1)[0]);
        continue;
      }
      const source = context.createBufferSource();
      const gain = context.createGain();
      const volume = Math.max(.0001,programVolume(asset.kind));
      source.buffer = buffer;
      source.loop = asset.loop;
      if (radio && asset.kind==="music") gain.gain.setValueAtTime(0,now);
      else if (!transitioning) fadeIn(gain.gain, now, next.crossfadeSeconds, volume);
      else {
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(volume, end);
      }
      source.connect(gain);
      gain.connect(asset.kind === "ambience" ? outdoorDestination(context) : context.destination);
      source.onended = () => { source.onended = null; source.disconnect(); gain.disconnect(); };
      source.start(now);
      programSources.push({ assetId, source, gain, kind: asset.kind });
    }
    oldSources.forEach(({ source, gain, kind }) => {
      holdGain(gain.gain, now, programVolume(kind));
      if (gain.gain.value === 0 && gain.gain.linearRampToValueAtTime) gain.gain.linearRampToValueAtTime(0, end);
      else gain.gain.exponentialRampToValueAtTime(0.0001, end);
      try { source.stop(end); } catch { /* A completed loop needs no further cleanup. */ }
    });
    programMemory = {
      activeProgramId: next.id,
      enteredAt: nowMs,
      recent: [...programMemory.recent, next.id].slice(-4)
    };
    return next.id;
  };

  return {
    prepare,
    setRadio,
    isPrepared: () => context !== null,
    isRunning: () => unlocked && !destroyed && !!context && (!context.state || context.state === "running"),
    // Reuse the gesture-unlocked stage. A caption never constructs or resumes audio.
    voiceContext: () => unlocked && !destroyed && !settings.muted ? context : null,
    async unlock() {
      // An interrupted context keeps its loop positions. Only a closed
      // context needs fresh nodes, and the decoded tracks are reusable.
      if (context?.state === "closed") {
        nextTickAt = 0;
        sceneRequest++;
        unlocked=false;
        stopAmbience();
        stopEmbodied();
        stopProgram();
        stopEffects();
        context=null;
      }
      prepare();
      const active=context;
      if (!active) return;
      const connecting = output;
      // Call resume inside the gesture even while the device is opening.
      if (active.state !== "running") await active.resume();
      if (connecting) await connecting;
      if (context===active && !destroyed && (!active.state || active.state==="running")) unlocked=true;
    },
    setSettings(next: WildsAudioSettings) {
      const previous = settings;
      settings = normalizeWildsAudioSettings(next);
      if (settings.muted || !settings.effects || !settings.master) stopEffects();
      if (settings.muted) {
        sceneRequest += 1;
        stopAmbience();
        stopProgram();
        stopEmbodied();
      } else if (context) {
        embodiedSources.forEach(({ gain, sound }) => {
          gain.gain.cancelScheduledValues?.(context!.currentTime);
          gain.gain.setValueAtTime(Math.min(.35, sound.gain * settings.master * (sound.group === "effects" ? settings.effects : settings.ambience)),context!.currentTime);
        });
        programSources.forEach(({ gain, kind }) => {
          if (kind==="music" && radio) return;
          if (previous.master === settings.master && previous[kind] === settings[kind]) return;
          const now = context!.currentTime;
          const volume = Math.max(.0001, settings.master * settings[kind]);
          holdGain(gain.gain, now, previous.master * previous[kind]);
          if (gain.gain.linearRampToValueAtTime) gain.gain.linearRampToValueAtTime(volume, now + .04);
          else gain.gain.setValueAtTime(volume, now);
        });
      }
    },
    preload,
    play,
    playEmbodied,
    setEmbodiedAirflow,
    stopEmbodied,
    setScene,
    activeProgramId() {
      return programMemory.activeProgramId;
    },
    startAmbience() {
      if (!context || !unlocked || destroyed || settings.muted || ambience.length || programSources.length) return;
      const now = context.currentTime;
      ambience = [98, 147].map((frequency, index) => {
        const oscillator = context!.createOscillator();
        const gain = context!.createGain();
        oscillator.type = index === 0 ? "sine" : "triangle";
        oscillator.frequency.setValueAtTime(frequency, context!.currentTime);
        const volume = Math.max(0.0001, settings.master * settings.ambience * (index === 0 ? 0.025 : 0.012));
        fadeIn(gain.gain, now, 1.2, volume);
        oscillator.connect(gain);
        gain.connect(context!.destination);
        oscillator.start(context!.currentTime);
        return { oscillator, gain };
      });
    },
    stopAmbience,
    async destroy() {
      if (destroyed) return;
      destroyed = true;
      sceneRequest += 1;
      stopAmbience();
      stopEmbodied();
      stopEffects();
      stopProgram();
      outdoor?.filter.disconnect();
      outdoor?.gain.disconnect();
      outdoor = undefined;
      buffers.clear();
      unavailableOffline.clear();
      retryAt.clear();
      loadingProgram = undefined;
      const activeContext = context;
      context = null;
      if (activeContext) await activeContext.close();
    }
  };
}

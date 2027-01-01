"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  DEFAULT_WILDS_AUDIO_SETTINGS,
  audioCuesForTransition,
  createWildsAudioRuntime,
  normalizeWildsAudioSettings,
  type WildsAudioContextLike,
  type WildsAudioCue,
  type WildsAudioSettings,
  type WildsEncounterAudioState
} from "@/features/play/wilds-audio";
import {
  activeWildsVisualEvents,
  appendWildsVisualEvent,
  type WildsVisualEvent,
  type WildsVisualEventKind
} from "@/features/play/wilds-visual-events";
import type { WildsAudioScene } from "@/features/play/wilds-audio-scene";
import { createWildsEmbodiedAudioPlanner, WILDS_EMBODIED_AUDIO_ASSETS, type WildsEmbodiedSnapshot, type WildsEmbodiedSound } from "./wilds-embodied-audio";
import { wildzGameplayBackground } from "../../lib/performance/wildz-gameplay-background";
import { WILDZ_BEFORE_UPDATE_RELOAD } from "../pwa/pwa-events";
import { consumeUpdateAudio, rememberUpdateAudio } from "./wilds-update-audio";
import { sampleAfterPaint, scheduleAfterPaint } from "./schedule-after-paint";
import { quietMix } from "./wildz-soundtrack";

function restoreAudioSettings(initial?: unknown) {
  return initial ? normalizeWildsAudioSettings(initial) : { ...DEFAULT_WILDS_AUDIO_SETTINGS };
}

function browserAudioFactory() {
  let useDefaultConstructor = false;
  return () => {
    const Constructor = window.AudioContext
      ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Constructor) throw new Error("Web Audio is unavailable in this browser.");
    // Some browsers open the hardware synchronously in new AudioContext().
    // Create the graph first and connect the same default output asynchronously.
    if (!useDefaultConstructor && "setSinkId" in Constructor.prototype) {
      useDefaultConstructor = true;
      let graph: (AudioContext & { setSinkId(id: string): Promise<void> }) | undefined;
      try {
        graph = new Constructor({ sinkId: { type: "none" } } as AudioContextOptions) as typeof graph;
        if (graph) return { context: graph as unknown as WildsAudioContextLike, output: graph.setSinkId("") };
      } catch {
        void graph?.close().catch(() => undefined);
      }
    }
    return new Constructor() as unknown as WildsAudioContextLike;
  };
}

function eventKindForPhase(phase: string): WildsVisualEventKind | null {
  if (phase === "searching") return "search";
  if (phase === "hint") return "rustle";
  if (phase === "emerging") return "emerge";
  if (phase === "capsule") return "capture";
  if (phase === "sealed") return "seal";
  if (phase === "revealed") return "reveal";
  return null;
}

export function useWildsPresentation({
  encounter,
  audioScene,
  enabled,
  prepareAudio = false,
  gameplayVisible,
  lastGameplayInput,
  embodiedEnabled = false,
  readEmbodiedSnapshot,
  audioScope,
  initialAudioSettings
}: {
  encounter: WildsEncounterAudioState;
  audioScene?: WildsAudioScene;
  enabled: boolean;
  prepareAudio?: boolean;
  gameplayVisible: boolean;
  lastGameplayInput: () => number;
  embodiedEnabled?: boolean;
  readEmbodiedSnapshot?: () => WildsEmbodiedSnapshot;
  audioScope:string;
  initialAudioSettings?: unknown;
}) {
  const [audioSettings, setAudioSettingsState] = useState<WildsAudioSettings>(() => quietMix(audioScope,restoreAudioSettings(initialAudioSettings)));
  const [audioReady, setAudioReady] = useState(false);
  const [visualEvents, setVisualEvents] = useState<WildsVisualEvent[]>([]);
  const runtimeRef = useRef<ReturnType<typeof createWildsAudioRuntime> | null>(null);
  const resumeAfterUpdate = useRef<boolean | null>(null);
  const audioReadyRef = useRef(false);
  const audioInputScope = useRef({ gameplayVisible, prepareAudio });
  audioInputScope.current = { gameplayVisible, prepareAudio };
  const audioSceneRef = useRef(audioScene);
  audioSceneRef.current = audioScene;
  const audioSettingsRef = useRef(audioSettings);
  const previousEncounter = useRef<WildsEncounterAudioState>({
    phase: encounter.phase,
    proximity: encounter.proximity
  });
  const transitionSequence = useRef(0);
  const embodiedSnapshotRef = useRef(readEmbodiedSnapshot);
  embodiedSnapshotRef.current = readEmbodiedSnapshot;

  useEffect(() => {
    if (!enabled) return;
    audioReadyRef.current = false;
    setAudioReady(false);
    const runtime = createWildsAudioRuntime(browserAudioFactory());
    runtimeRef.current = runtime;
    resumeAfterUpdate.current ??= consumeUpdateAudio();
    const remember = () => rememberUpdateAudio(audioReadyRef.current && !audioSettingsRef.current.muted);
    window.addEventListener(WILDZ_BEFORE_UPDATE_RELOAD, remember);
    return () => {
      window.removeEventListener(WILDZ_BEFORE_UPDATE_RELOAD, remember);
      if (runtimeRef.current === runtime) runtimeRef.current = null;
      void runtime.destroy();
    };
  }, [enabled]);

  const unlockAudio = useCallback((afterGesturePaint = false) => {
    const runtime = runtimeRef.current;
    if (!runtime || audioSettingsRef.current.muted || (audioReadyRef.current && runtime.isRunning())) return;
    // Autoplay may leave resume() pending indefinitely. Every later real
    // gesture can retry on this same context. Only the first success starts it.
    void runtime.unlock().then(() => {
      if (runtimeRef.current !== runtime || !runtime.isRunning() || audioSettingsRef.current.muted) return;
      if (audioReadyRef.current) {
        const scene=audioSceneRef.current;
        if (!runtime.activeProgramId() && scene) {
          runtime.startAmbience();
          void runtime.setScene(scene).catch(()=>undefined);
        }
        return;
      }
      resumeAfterUpdate.current = false;
      audioReadyRef.current = true;
      // Unlock within the user gesture so the cue can sound immediately.
      // Starting ambience, preloads and a campaign render can wait one paint.
      const startScene = () => {
        if (runtimeRef.current !== runtime) return;
        setAudioReady(true);
        const cues = [
          "receiz-kai-turah-signature",
          "ui-confirm",
          "ui-error",
          "strike-slice",
          "door-open",
          "proof-latch"
        ];
        void (async () => {
          for (const cue of cues) {
            if (runtimeRef.current !== runtime) break;
            await wildzGameplayBackground.run(() => runtime.preload([cue])).catch(() => undefined);
          }
        })();
      };
      if (afterGesturePaint) scheduleAfterPaint(startScene);
      else startScene();
    }).catch(() => { /* An interrupted context can retry on the next gesture. */ });
  }, []);

  useEffect(() => {
    if (!enabled) return;
    if (audioSettings.muted) { resumeAfterUpdate.current = false; return; }
    let clockCheck: number | undefined;
    const resumeVisible = () => {
      window.clearTimeout(clockCheck);
      if (document.hidden || !gameplayVisible) return;
      if (audioReadyRef.current || (resumeAfterUpdate.current && prepareAudio)) {
        resumeAfterUpdate.current = false;
        unlockAudio();
        // A foreground event can arrive before the OS returns the audio
        // session. Probe the existing clock once, never on the frame loop.
        const audio=runtimeRef.current?.voiceContext();
        const time=audio?.currentTime;
        clockCheck=window.setTimeout(()=>{
          if (document.hidden || audioSettingsRef.current.muted || !audioReadyRef.current) return;
          if (!runtimeRef.current?.isRunning()) { unlockAudio(); return; }
          if (audio && audio === runtimeRef.current.voiceContext() && audio.currentTime===time && audio.suspend) {
            void audio.suspend().then(()=>{
              if (!document.hidden && runtimeRef.current?.voiceContext()===audio) unlockAudio();
            }).catch(()=>{ /* The next gameplay gesture can resume audio. */ });
          }
        },320);
      }
    };
    // Focus, pageshow and visibility can arrive together. Probe the native
    // device once after the foreground paint. Trusted gestures below can
    // still resume it immediately, even while the paint is pending.
    let cancelResume: (() => void) | undefined;
    const requestResume = () => {
      if (document.hidden) {
        cancelResume?.();
        cancelResume = undefined;
        window.clearTimeout(clockCheck);
      } else if (gameplayVisible && !cancelResume && (audioReadyRef.current || (resumeAfterUpdate.current && prepareAudio))) {
        cancelResume = scheduleAfterPaint(() => {
          cancelResume = undefined;
          resumeVisible();
        });
      }
    };
    if (resumeAfterUpdate.current || (audioReady && !runtimeRef.current?.isRunning())) requestResume();
    window.addEventListener("pageshow", requestResume);
    window.addEventListener("focus", requestResume);
    document.addEventListener("visibilitychange", requestResume);
    let cancelled = false;
    let cancelPreparation: (() => void) | undefined;
    const stagePointers = new Set<number>();
    // Treat the first playable paint as activity too. Before any input the
    // last gesture is -Infinity, which otherwise opens the device immediately.
    const visibleAt = performance.now();
    const canPrepare = () => !cancelled && audioInputScope.current.prepareAudio
      && !audioReady && !document.hidden && stagePointers.size === 0;
    const prepare = () => {
      if (!canPrepare() || cancelPreparation || runtimeRef.current?.isPrepared()) return;
      const run = () => {
        cancelPreparation = undefined;
        if (!canPrepare()) return;
        // Native context construction can block the main thread. Let a held
        // movement gesture keep its frame budget until the player pauses.
        const asyncOutput = window.AudioContext && "setSinkId" in window.AudioContext.prototype;
        const quietIn = 250 - (performance.now() - Math.max(asyncOutput ? -Infinity : visibleAt, lastGameplayInput()));
        if (quietIn > 0) {
          const timer = window.setTimeout(() => { cancelPreparation = undefined; prepare(); }, quietIn);
          cancelPreparation = () => window.clearTimeout(timer);
          return;
        }
        try {
          runtimeRef.current?.prepare();
        } catch { /* The next gesture can retry audio preparation. */ }
      };
      cancelPreparation = scheduleAfterPaint(run);
    };
    // The native audio device can take longer to open than the entire scene.
    // Warm only after the playable frame. Gesture unlock stays synchronous.
    prepare();
    const notePointer = (event: PointerEvent) => {
      if (event.isTrusted && event.target instanceof Element && event.target.closest(".wilds-stage")) {
        stagePointers.add(event.pointerId);
      }
    };
    const releasePointer = (event: PointerEvent) => {
      if (stagePointers.delete(event.pointerId)) prepare();
    };
    const resetPointers = () => {
      stagePointers.clear();
      prepare();
    };
    const unlock = (event: PointerEvent | KeyboardEvent) => {
      if (!event.isTrusted || !(event.target instanceof Element)) return;
      if (event.target.closest(".wildz-minimap, .wilds-world-map")) return;
      if (!event.target.closest(".wilds-stage") && !(event instanceof KeyboardEvent && audioInputScope.current.prepareAudio)) return;
      // Keep context construction off the opening frame of a mouse drag.
      // Touch release and key presses can unlock directly even if warmup never ran.
      if (event instanceof PointerEvent && (event.button !== 0
        || (event.type === "pointerdown" && (event.pointerType !== "mouse" || !runtimeRef.current?.isPrepared())))) return;
      if (event instanceof KeyboardEvent && (event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.key === "Escape")) return;
      // Keep native unlock in the trusted event. Give the first movement
      // frame priority over the campaign update and ambience preloads.
      const movementKey = event instanceof KeyboardEvent && /^(?:[wasd]|Arrow(?:Up|Down|Left|Right))$/i.test(event.key);
      if (movementKey || event.target.closest(".wilds-wallet-instrument, .wilds-message-instrument, .wilds-companion-command, .wildz-dpad")) void unlockAudio(true);
      else void unlockAudio();
    };
    window.addEventListener("pointerdown", notePointer, true);
    window.addEventListener("pointerup", releasePointer, true);
    window.addEventListener("pointercancel", releasePointer, true);
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("pointerup", unlock, true);
    window.addEventListener("keydown", unlock, true);
    window.addEventListener("blur", resetPointers);
    document.addEventListener("visibilitychange", resetPointers);
    return () => {
      cancelled = true;
      cancelResume?.();
      window.clearTimeout(clockCheck);
      window.removeEventListener("focus", requestResume);
      window.removeEventListener("pageshow", requestResume);
      document.removeEventListener("visibilitychange", requestResume);
      cancelPreparation?.();
      window.removeEventListener("pointerdown", notePointer, true);
      window.removeEventListener("pointerup", releasePointer, true);
      window.removeEventListener("pointercancel", releasePointer, true);
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("pointerup", unlock, true);
      window.removeEventListener("keydown", unlock, true);
      window.removeEventListener("blur", resetPointers);
      document.removeEventListener("visibilitychange", resetPointers);
    };
  }, [audioReady, audioSettings.muted, enabled, gameplayVisible, lastGameplayInput, prepareAudio, unlockAudio]);

  useEffect(() => {
    const runtime = runtimeRef.current;
    runtime?.setSettings(audioSettings);
    if (audioReady && !audioSettings.muted) runtime?.startAmbience();
  }, [audioReady, audioSettings]);

  useEffect(() => {
    if (!audioReady || !audioScene || audioSettings.muted) return;
    void runtimeRef.current?.setScene(audioScene).catch(() => undefined);
  }, [audioReady, audioScene, audioSettings.muted]);

  useEffect(() => {
    if (!audioReady || audioSettings.muted) return;
    const refresh = () => {
      const scene = audioSceneRef.current;
      if (scene) void runtimeRef.current?.setScene(scene).catch(() => undefined);
    };
    window.addEventListener("online", refresh);
    return () => window.removeEventListener("online", refresh);
  }, [audioReady, audioSettings.muted]);

  useEffect(() => {
    if (!audioReady || !embodiedEnabled || audioSettings.muted) return;
    const runtime = runtimeRef.current;
    if (!runtime) return;
    const preload = runtime.preload;
    let active = true, cancelSample: (() => void) | undefined;
    let preloadIndex = 0, preloading = false;
    const planner = createWildsEmbodiedAudioPlanner();
    const pause = () => {
      cancelSample?.();
      cancelSample = undefined;
      planner.reset();
      runtime.stopEmbodied();
    };
    const start = () => {
      if (document.hidden || !active) { pause(); return; }
      if (cancelSample) return;
      // Allow the retained scene and input to paint before restarting
      // optional sample decodes and the nearby-source scan.
      cancelSample = scheduleAfterPaint(() => {
        if (document.hidden || !active) return;
        void loadSamples();
        cancelSample = sampleAfterPaint(() => {
          const snapshot = embodiedSnapshotRef.current?.();
          if (snapshot) {
            for (const sound of planner.sample(snapshot, performance.now())) runtime.playEmbodied(sound);
            runtime.setEmbodiedAirflow(planner.airflow());
          } else runtime.setEmbodiedAirflow(null);
        }, 125);
      });
    };
    document.addEventListener("visibilitychange", start);
    const reconnect = () => { preloadIndex = 0; void loadSamples(); };
    window.addEventListener("online", reconnect);
    start();
    async function loadSamples() {
      if (preloading) return;
      preloading = true;
      // One tiny decode per background opportunity, after playable startup.
      try {
        while (active && !document.hidden && preloadIndex < WILDS_EMBODIED_AUDIO_ASSETS.length) {
          await wildzGameplayBackground.run(async () => {
            if (active && !document.hidden) {
              const asset = WILDS_EMBODIED_AUDIO_ASSETS[preloadIndex++];
              await preload([asset]);
            }
          }, { timeoutMs: 2_500 }).catch(() => undefined);
        }
      } finally { preloading = false; }
    }
    return () => { active = false; document.removeEventListener("visibilitychange", start); window.removeEventListener("online", reconnect); pause(); };
  }, [audioReady, embodiedEnabled, audioSettings.muted]);

  useEffect(() => {
    const previous = previousEncounter.current;
    const next = { phase: encounter.phase, proximity: encounter.proximity };
    if (previous.phase === next.phase && previous.proximity === next.proximity) return;
    const now = Date.now();
    audioCuesForTransition(previous, next).forEach((cue) => runtimeRef.current?.play(cue));
    const kind = eventKindForPhase(next.phase);
    if (kind) {
      transitionSequence.current += 1;
      setVisualEvents((current) => appendWildsVisualEvent(current, {
        id: `${kind}:${transitionSequence.current}`,
        kind,
        createdAt: now,
        durationMs: kind === "reveal" ? 1_800 : 900,
        intensity: next.proximity === "hot" ? 1 : 0.72
      }, now));
    } else {
      setVisualEvents((current) => activeWildsVisualEvents(current, now));
    }
    previousEncounter.current = next;
  }, [encounter.phase, encounter.proximity]);

  const setAudioSettings = useCallback((next: WildsAudioSettings) => {
    const normalized = normalizeWildsAudioSettings(next);
    const unmuting = audioSettingsRef.current.muted && !normalized.muted;
    audioSettingsRef.current = normalized;
    setAudioSettingsState(normalized);
    if (unmuting) unlockAudio();
  }, [unlockAudio]);

  const playCue = useCallback((cue: WildsAudioCue) => {
    runtimeRef.current?.play(cue);
  }, []);
  const prepareContact = useCallback((assets: readonly string[]) => {
    const runtime = runtimeRef.current;
    if (!runtime || !audioReadyRef.current || audioSettingsRef.current.muted || !audioSettingsRef.current.effects) return;
    // Prioritize just the two existing recordings during approach. The mixer
    // shares in-flight decodes with its background loader.
    void runtime.preload(assets).catch(() => undefined);
  }, []);
  const playContact = useCallback((sound: WildsEmbodiedSound) => {
    runtimeRef.current?.playEmbodied(sound);
  }, []);

  const radioScene = useCallback(() => audioSceneRef.current, []);
  const radioMixer = useCallback(() => runtimeRef.current, []);
  const voiceContext = useCallback(() => {
    const audio = runtimeRef.current?.voiceContext() as unknown as AudioContext | undefined;
    return audio?.state === "running" ? audio : null;
  }, []);
  return {
    radioMixer, radioScene,
    voiceContext,
    audioSettings,
    setAudioSettings,
    audioReady,
    unlockAudio,
    playCue,
    prepareContact,
    playContact,
    visualEvents
  };
}

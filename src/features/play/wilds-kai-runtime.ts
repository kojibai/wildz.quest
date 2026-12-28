import {
  deriveKaiKlokMoment,
  deriveKaiKlokMomentFromUPulse,
  KAI_PULSE_DURATION_MS,
  type KaiKlokMoment
} from "./kai-klok-moment";
import type { WildsWorldProjection } from "./wilds-world-state";
import { isWildsTraversal } from "./wilds-input-temporal-root";
import type { WildsInput } from "./game-state";
import { receizKaiNow } from "@receiz/sdk";

type WildsRuntimeMode = "receiz_live" | "kai_live" | "offline" | "local" | string;

function safeUPulse(value: number) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error("wilds_kai_runtime_upulse_invalid");
  return value;
}

export function observeWildsKaiUPulse(epochMs?: number) {
  if (epochMs === undefined) return receizKaiNow().uPulse;
  if (!Number.isFinite(epochMs)) throw new Error("wilds_kai_runtime_observation_invalid");
  return deriveKaiKlokMoment({
    occurredAt: new Date(Math.trunc(epochMs)).toISOString(),
    authority: "local"
  }).uPulse;
}

/** Receiz V123 authority challenges use whole Kai pulses, not micro-pulses. */
export function observeWildsKaiPulse(epochMs?: number) {
  return epochMs === undefined
    ? receizKaiNow().pulse
    : Math.floor(observeWildsKaiUPulse(epochMs) / 1_000_000);
}

export function createWildsKaiRuntimeClock(input: {
  baselineUPulse: number;
  baselineElapsedMs?: number;
  floorUPulse?: number;
}) {
  const baselineUPulse = safeUPulse(input.baselineUPulse);
  const baselineElapsedMs = input.baselineElapsedMs ?? 0;
  if (!Number.isFinite(baselineElapsedMs)) throw new Error("wilds_kai_runtime_elapsed_invalid");
  let floorUPulse = Math.max(baselineUPulse, safeUPulse(input.floorUPulse ?? baselineUPulse));

  return {
    read(elapsedMs: number, observedUPulse?: number) {
      if (!Number.isFinite(elapsedMs)) throw new Error("wilds_kai_runtime_elapsed_invalid");
      const elapsed = Math.max(0, elapsedMs - baselineElapsedMs);
      const projected = safeUPulse(baselineUPulse + Math.floor(elapsed / KAI_PULSE_DURATION_MS * 1_000_000));
      const observed = observedUPulse === undefined ? 0 : safeUPulse(observedUPulse);
      floorUPulse = Math.max(floorUPulse, projected, observed);
      return floorUPulse;
    }
  };
}

export function resolveWildsRuntimeKaiMoment(input: {
  mode: WildsRuntimeMode;
  uPulse: number;
  cursor: WildsWorldProjection["cursor"];
}): KaiKlokMoment {
  const authority = input.mode === "receiz_live" || input.mode === "kai_live" ? "world" : "local";
  return deriveKaiKlokMomentFromUPulse({ uPulse: safeUPulse(input.uPulse), authority });
}

// Locomotion can expend effort at the existing body checkpoint while the
// local SDK observation catches up. Never grant rest for an unseen interval
// or pass this checkpoint to an asset, shared command or execution reader.
export function localTraversalKai(input: WildsInput, reading: ReturnType<typeof receizKaiNow> | undefined, lastBody = 0) {
  if (!reading?.unobserved) return undefined;
  if (!isWildsTraversal(input) && input.type !== "wake" && input.type !== "sleep" && input.type !== "rest") return undefined;
  return Math.max(safeUPulse(reading.uPulse), safeUPulse(lastBody));
}

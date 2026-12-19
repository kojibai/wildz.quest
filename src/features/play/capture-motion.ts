import type { BattleState } from "./battle-engine";

export type CapsuleOrigin = { x: number; y: number; diameter: number };

export type CaptureMotion = {
  escaped: boolean;
  effort: number;
  direction: number;
  onBeat: (beat: "close" | "shake" | "escape" | "seal") => void;
  onReveal: (origin: CapsuleOrigin) => void;
  onEnd: () => void;
};

// Only a locally requested throw with a new capture entry can play. Never
// reroll the encounter or replay the last struggle from a restored record.
export function captureMotionFor(battle: BattleState | null, request: { seed: string; turn: number } | null) {
  if (!request || !battle || battle.encounterSeed !== request.seed) return null;
  const last = battle.transcript.at(-1);
  if (last?.action !== "capture" || last.turn < request.turn) return null;
  const escaped = battle.phase !== "captured";
  const effort = Math.min(1, battle.wild.hpRatio * 2 + battle.wild.speed / 180 + (escaped ? .25 : 0));
  const direction = (battle.wild.speed + last.turn) % 2 ? 1 : -1;
  return { escaped, effort, direction };
}

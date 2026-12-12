import type {CreatureBrainProjection} from "./creature-consciousness";
import type {creatureJourney} from "./creature-journey";

/** Performance only. The existing proof voice lock owns the timbre and seed. */
export function creatureVoiceExpression(brain: CreatureBrainProjection, journey: ReturnType<typeof creatureJourney>) {
  const {expression, neuralInterface} = brain.performance;
  const {condition, level} = brain.embodiment;
  const fatigue = Math.min(1, Math.max(condition.fatigue / 100, journey?.damage ?? 0, condition.injuryCount * .12));
  const pace = expression.cadence === "quick" ? 1 : expression.cadence === "deliberate" ? -1 : 0;
  const familiarity = expression.emotionalOpenness * .6 + (journey?.warmth ?? 0) * .4;
  const lilt = ((neuralInterface.seed >>> 8) & 255) / 255;
  const care = brain.memory.continuity?.livedEvents.at(-1)?.kind;
  const relief = care === "comfort" || care === "treat" || journey?.mending ? 1 : 0;
  const {speed, health} = brain.memory.innateSelf.originalStats;
  const build = (speed - health) / Math.max(1, health + speed);
  return {
    // Stable resonance from innate proportions and the locked voice.
    register: Math.max(-85, Math.min(145, 42 + 180 * build + 130 * (lilt - .5))),
    rate: 1 + .021 * pace + .019 * familiarity - .055 * fatigue - .012 * relief - .002 * (level - 1),
    emphasis: .014 + .021 * lilt + .014 * familiarity - .009 * fatigue,
    presence: 1 + .07 * familiarity - .11 * fatigue + .026 * relief,
    air: .8 * pace + .7 * familiarity - 1.7 * fatigue - .45 * relief
  };
}

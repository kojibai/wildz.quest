import type {CreatureBrainProjection} from "./creature-consciousness";
import type {creatureJourney} from "./creature-journey";

/** Performance only. The existing proof voice lock owns the timbre and seed. */
export function creatureVoiceExpression(brain: CreatureBrainProjection, journey: ReturnType<typeof creatureJourney>, message = "") {
  const {expression, neuralInterface} = brain.performance;
  const {condition, level} = brain.embodiment;
  const fatigue = Math.min(1, Math.max(condition.fatigue / 100, journey?.damage ?? 0, condition.injuryCount * .12));
  const pace = expression.cadence === "quick" ? 1 : expression.cadence === "deliberate" ? -1 : 0;
  const familiarity = expression.emotionalOpenness * .6 + (journey?.warmth ?? 0) * .4;
  const lilt = ((neuralInterface.seed >>> 8) & 255) / 255;
  const care = brain.memory.continuity?.livedEvents.at(-1)?.kind;
  const relief = care === "comfort" || care === "treat" || journey?.mending ? 1 : 0;
  // Project the listener's cue only into this performance, never into memory.
  const gentle = /\b(sad|scared|afraid|lonely|miss you|quiet|whisper|worried|sorry|hurts?)\b/i.test(message);
  const spark = !gentle && /\b(race|play|chase|celebrate|won|excited|explore)\b/i.test(message);
  const energy = gentle ? -1 : spark ? (1 - fatigue) * (.65 + .25 * pace) : 0;
  const {speed, health} = brain.memory.innateSelf.originalStats;
  const build = (speed - health) / Math.max(1, health + speed);
  return {
    // Stable resonance from innate proportions and the locked voice.
    register: Math.max(-85, Math.min(145, 42 + 180 * build + 130 * (lilt - .5))),
    rate: 1 + .034 * energy + .021 * pace + .019 * familiarity - .055 * fatigue - .012 * relief - .002 * (level - 1),
    emphasis: .014 + .006 * energy + .021 * lilt + .014 * familiarity - .009 * fatigue,
    presence: 1 + .048 * energy + .07 * familiarity - .11 * fatigue + .026 * relief,
    air: .72 * energy + .8 * pace + .7 * familiarity - 1.7 * fatigue - .45 * relief
  };
}

// Chat, radio and calls use the walking companion's normal speaking voice.
// Field reactions can still whisper or exclaim without changing identity.
export function trailDelivery(fatigue:number, volume:number, tone:string|undefined, seed:number) {
  // Independent phrasing habits carry across a call, the trail and a duel.
  // Playback applies them after the shared clip, leaving the voice lock intact.
  const pace=((seed>>>12)&1023)/1023-.5;
  const lilt=(seed&4095)/4095;
  const softness=(seed>>>22)/1023;
  const soft=tone==="soft";
  const excited=tone==="joy" || tone==="alert";
  return {
    register:soft ? -28 : excited ? 54 : 12,
    rate:(soft ? .95 : excited ? 1.05 : 1) - .0007 * fatigue + .046 * pace,
    emphasis:(excited ? .032 : .011) + .018*lilt,
    presence:volume * (soft ? .86 : 1),
    air:(soft ? -.38 : .72) - .5*softness
  };
}

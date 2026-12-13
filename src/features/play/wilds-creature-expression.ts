import type { LivingCardGenome } from "./living-card-types";
import type { CardVariantTraitsV3 } from "./card-variant";
import { wildsFaceUnit } from "./wilds-face-motion";

type Gesture = "paw-wave" | "ear-flick" | "tail-heart" | "wing-bow" | "tiny-hop" | "proud-nod";

// Shape can vary within a functional part. It can never grant the part.
function length(variant: string, morph: string) {
  if (variant === "none") return 1;
  const rank = Number(variant.slice(-1));
  return 1 + (rank >= 1 && rank <= 3 ? (rank - 2) * .10 : 0)
    + (wildsFaceUnit(morph, morph.charCodeAt(morph.length - 1)) - .5) * .12;
}

function supportedGesture(value: string, genome: LivingCardGenome): Gesture {
  const parts = genome.appendages;
  switch (value.replaceAll(" ", "-")) {
    case "ear-flick": if (parts.ears !== "none") return "ear-flick"; break;
    case "wing-bow": case "flutter": if (parts.wings !== "none") return "wing-bow"; break;
    case "tail-heart": case "coil-heart": if (parts.tail !== "none") return "tail-heart"; break;
    case "paw-wave": if (["biped", "quadruped"].includes(genome.skeleton.locomotion)) return "paw-wave"; break;
    case "tiny-hop": case "spark-hop": case "bubble-bob": return "tiny-hop";
  }
  return "proud-nod";
}

/** Resolve only display traits, once per projection. A fusion carries the
 * first parent's variant, which is not the child's discovery or eye color. */
export function projectCreatureExpression(genome: LivingCardGenome) {
  const identity = genome.identity;
  if (!identity) return undefined;
  const discovery = identity.family.familyId.startsWith("fusion:") ? undefined
    : (genome.variant as Partial<CardVariantTraitsV3>).identity;
  const { body, behavior, appendageMorphs: morph } = identity;
  const { appendages, auraProfile, face } = genome;
  const { temperament, signatureGesture, battleStance } = genome.behavior;
  const habit = discovery?.motion.idleHabit;
  const energetic = /playful|spirited|brave/.test(temperament);
  const reserved = /patient|gentle|tender/.test(temperament);
  const pitch = { gentle: .04, alert: -.075, heroic: -.11, playful: -.025, watchful: -.045 }[behavior.posture];
  const gaze = { steady: 0, curious: .12, shy: -.09, bright: .045 }[behavior.gaze];
  const tilt = { gentle: .016, brave: 0, curious: .073, mischievous: -.06 }[face.expressionSet];
  const aura = auraProfile.kind;
  return {
    iris: discovery?.palette.eye.css,
    portraitFace: genome.presentation?.face,
    portraitBody: standingPortraitBody(genome),
    hybrid: genome.presentation?.template === "compatible-hybrid",
    paw: genome.presentation?.body.paw ?? 1,
    headRatio: 1 + ((genome.presentation?.body.headToBody ?? 1) - 1) * .28,
    markings: discovery?.markings,
    neck: (body.neck - 1) * .09,
    balance: body.centerOfGravity,
    trunk: 1 + (body.torso - 1) * .26,
    stride: 1 + (body.limb - 1) * .24,
    ears: length(appendages.ears, morph.ears),
    horns: length(appendages.horns, morph.horns),
    wings: length(appendages.wings, morph.wings),
    tail: length(appendages.tail, morph.tail),
    crest: length(appendages.crest, morph.crest),
    pitch: pitch + (behavior.gaze === "shy" ? .065 : 0), gaze, tilt,
    breath: energetic ? 1.15 : reserved ? .78 : 1,
    sway: habit?.endsWith("swaying") ? .063 : habit?.endsWith("listening") ? .035 : .012,
    scan: habit?.endsWith("watching") ? .10 : habit?.endsWith("listening") ? .06 : .022,
    brace: /brace|heroic|ascendant/.test(battleStance) ? -.055 : battleStance === "pounce" ? .09 : .025,
    gesture: supportedGesture(behavior.gesture, genome),
    greeting: supportedGesture(signatureGesture.startsWith("gesture-") ? behavior.gesture : signatureGesture, genome),
    celebration: behavior.celebration,
    aura,
    intensity: Math.min(1.45, Math.max(.2, auraProfile.intensity)),
    phase: wildsFaceUnit(auraProfile.particle, 89) * 2 * Math.PI,
    aspect: aura === "spark" ? 2 : aura === "ember" ? 1.65 : aura === "leaf" ? 1.4
      : aura === "stone" ? .72 : aura === "tide" ? .88 : 1
  };
}

export type CreatureExpression = NonNullable<ReturnType<typeof projectCreatureExpression>>;

// A hybrid can inherit a serpentine skeleton and a standing presentation.
// The latter supplies the visible limbs, never movement or capabilities.
export function standingPortraitBody(genome: LivingCardGenome) {
  const body = genome.presentation?.body;
  return body && body.build !== "floating" && body.build !== "serpentine" ? body : undefined;
}

import { creatureForm, type CreatureRenderRecipe } from "./creature-catalog";

export type WildsBattleGestureKind = "lunge" | "sweep" | "slam" | "throw" | "dart" | "pounce" | "dive" | "charge" | "coil";
type WildsBattleMove = readonly [name: string, kind: WildsBattleGestureKind];

const SIGNATURE_MOVES: Readonly<Record<string, readonly [WildsBattleMove, WildsBattleMove]>> = {
  mintcub: [["Briar Pounce", "pounce"], ["Seed Sling", "throw"]],
  voltray: [["Static Dive", "dive"], ["Arc Javelin", "dart"]],
  ledgerfox: [["Undertow Sweep", "sweep"], ["Riptide Rush", "charge"]],
  titanseal: [["Faultline Stomp", "slam"], ["Rampart Charge", "charge"]]
};

const BODY_MOVES: Record<CreatureRenderRecipe["body"], readonly [WildsBattleMove, WildsBattleMove]> = {
  round: [["Pounce", "pounce"], ["Volley", "throw"]],
  long: [["Sweep", "sweep"], ["Rush", "charge"]],
  armored: [["Stomp", "slam"], ["Charge", "charge"]],
  winged: [["Dive", "dive"], ["Bolt", "dart"]],
  serpentine: [["Coil Strike", "coil"], ["Lash", "sweep"]]
};

export function wildsBattleMoveForForm(form: NonNullable<ReturnType<typeof creatureForm>>, slot: 0 | 1): WildsBattleMove {
  const signature = SIGNATURE_MOVES[form.familyId];
  if (signature) return signature[slot];
  if (slot === 1 && form.anatomy.detail === "horns") return ["Gore Rush", "charge"];
  if (slot === 1 && form.anatomy.detail === "tail" && form.anatomy.body !== "long") return ["Tail Lash", "sweep"];
  if (slot === 1 && form.anatomy.detail === "wings" && form.anatomy.body !== "winged") return ["Wing Dive", "dive"];
  return BODY_MOVES[form.anatomy.body][slot];
}

export function wildsBattleMoveName(formId: string, slot: 0 | 1) {
  const form = creatureForm(formId);
  if (!form) return slot ? "Bond burst" : "Pulse strike";
  const [name] = wildsBattleMoveForForm(form, slot);
  return SIGNATURE_MOVES[form.familyId]
    ? (form.stage === 1 ? name : `${form.name}'s ${name}`)
    : `${form.element} ${name}`;
}

type WildsOpenHit = readonly [resource: "energy" | "focus" | "combo", amount: number];
type WildsMoveCounterplay = {
  guard: number;
  focus: number;
  tell: string;
  openHit?: WildsOpenHit;
};

// Multipliers apply to damage already accepted by the wild encounter rules.
// The same read that drives the telegraph also resolves the counter.
export const WILDS_MOVE_COUNTERPLAY: Readonly<Record<WildsBattleGestureKind, WildsMoveCounterplay>> = {
  lunge: { guard: .36, focus: .55, tell: "It leans in. Guard the lunge." },
  sweep: { guard: .33, focus: .61, tell: "It turns side-on. Guard the sweep." },
  slam: { guard: .28, focus: .66, tell: "Its weight rises. Guard the impact.", openHit: ["focus", 1] },
  throw: { guard: .32, focus: .60, tell: "It winds up. Guard the volley." },
  dart: { guard: .34, focus: .59, tell: "A shot lines up. Guard to keep your energy.", openHit: ["energy", 6] },
  pounce: { guard: .57, focus: .31, tell: "It sinks low. Focus to read the leap." },
  dive: { guard: .63, focus: .28, tell: "Its wings tuck. Focus to read the dive." },
  charge: { guard: .66, focus: .33, tell: "Its head drops. Focus to read the charge.", openHit: ["combo", 1] },
  coil: { guard: .59, focus: .31, tell: "It coils back. Focus to read the strike." }
};

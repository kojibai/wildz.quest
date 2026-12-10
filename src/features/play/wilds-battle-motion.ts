import type { BattleElement, BattleFighter, BattleState } from "./battle-engine";
import { creatureForm, type CreatureRenderRecipe } from "./creature-catalog";

export type WildsBattleSide = "player" | "wild";

export const WILDS_BATTLE_CONTACT_MS = 128;
export const WILDS_BATTLE_STRIKE_MS = 224;
export const WILDS_THROW_RELEASE_MS = 32;

type WildsBattleGestureKind = "lunge" | "sweep" | "slam" | "throw" | "dart" | "pounce" | "dive" | "charge" | "coil";
type WildsBattleMove = readonly [name: string, kind: WildsBattleGestureKind];
type WildsBattleGesture = {
  kind: WildsBattleGestureKind;
  color: string;
  weight: number;
  bank: number;
  arcScale: number;
  spin: number;
  shape: number;
  lift: number;
  reachPitch: number;
  windup: number;
  contactMs: number;
  endMs: number;
};
const BATTLE_GESTURES: Record<BattleElement, readonly [WildsBattleGestureKind, WildsBattleGestureKind, string]> = {
  Grove: ["sweep", "throw", "#9fd471"],
  Spark: ["throw", "lunge", "#eaf38c"],
  Tide: ["throw", "sweep", "#75e9f8"],
  Ember: ["lunge", "throw", "#ff965d"],
  Prism: ["throw", "slam", "#dbadff"],
  Stone: ["slam", "throw", "#cfaa7d"]
};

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

// Lift, head pitch at extension, and the contact beat in milliseconds.
const STRIKE_SHAPES: Record<WildsBattleGestureKind, readonly [number, number, number]> = {
  lunge: [.19, -.24, 108],
  sweep: [.10, .08, 114],
  slam: [.43, .28, 128],
  throw: [.62, -.32, 116],
  dart: [.09, -.16, 96],
  pounce: [.32, -.18, 106],
  dive: [.56, .44, 104],
  charge: [.055, .34, 120],
  coil: [.22, -.4, 112]
};

function moveForForm(form: NonNullable<ReturnType<typeof creatureForm>>, slot: 0 | 1): WildsBattleMove {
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
  const [name] = moveForForm(form, slot);
  return SIGNATURE_MOVES[form.familyId]
    ? (form.stage === 1 ? name : `${form.name}'s ${name}`)
    : `${form.element} ${name}`;
}

/** Project existing fighter traits into body weight and handedness once per accepted strike. */
export function projectWildsBattleGesture(fighter: BattleFighter, slot: 0 | 1, encounterIdentity = "", formId = fighter.id): WildsBattleGesture {
  const element = BATTLE_GESTURES[fighter.element];
  const form = creatureForm(formId);
  const kind = form ? moveForForm(form, slot)[1] : element[slot];
  const [lift, reachPitch, baseContact] = STRIKE_SHAPES[kind];
  const identity = `${formId}/${fighter.id}/${encounterIdentity}`;
  let seed = 0x811c9dc5 ^ slot;
  for (let index = 0; index < identity.length; index++) seed = Math.imul(seed ^ identity.charCodeAt(index), 0x01000193);
  const flank = seed & 1 ? 1 : -1;
  const mass = Math.min(.35, fighter.guard / Math.max(1, fighter.speed) * .15);
  const contactMs = form ? Math.min(WILDS_BATTLE_CONTACT_MS, baseContact + mass * 24) : WILDS_BATTLE_CONTACT_MS;
  return {
    kind,
    color: element[2],
    weight: .85 + mass,
    bank: flank * (.65 + ((seed >>> 8) & 255) / 510),
    arcScale: .82 + ((seed >>> 16) & 255) / 640,
    spin: flank * (4 + ((seed >>> 24) & 255) / 64),
    shape: .7 + ((seed >>> 1) & 127) / 170,
    lift,
    reachPitch,
    windup: .13 + ((seed >>> 6) & 63) / 340,
    contactMs,
    endMs: form ? Math.min(WILDS_BATTLE_STRIKE_MS, contactMs + (kind === "slam" || kind === "charge" ? 100 : 82) + mass * 32)
      : WILDS_BATTLE_STRIKE_MS
  };
}

/** Derive presentation beats from the accepted turn without replaying its rules. */
export function wildsBattleStrikes(before: BattleState | null, after: BattleState | null): WildsBattleSide[] {
  if (!before || !after || before.encounterSeed !== after.encounterSeed
    || after.transcript.length !== before.transcript.length + 1) return [];
  const action = after.transcript.at(-1)?.action;
  const strikes: WildsBattleSide[] = [];
  if (action === "ability" && after.wild.hp < before.wild.hp) strikes.push("player");
  // A switch resets the fighter's health before the wild counter, so its HP
  // cannot be compared with the previous fighter's health.
  if (action === "switch" || (after.player.id === before.player.id && after.player.hp < before.player.hp)) strikes.push("wild");
  return strikes;
}

export function wildsBattleStrikeTravel(elapsedMs: number, kind: WildsBattleGestureKind = "lunge",
  contactMs = WILDS_BATTLE_CONTACT_MS, endMs = WILDS_BATTLE_STRIKE_MS) {
  if (elapsedMs <= contactMs) {
    const approach = Math.max(0, elapsedMs / contactMs);
    if (kind === "slam" || kind === "charge") return approach * (.45 + .55 * approach);
    if (kind === "sweep" || kind === "coil") return approach * approach * (3 - 2 * approach);
    if (kind === "dive") return approach * (.16 + .84 * approach * approach);
    if (kind === "pounce") return approach * (1.2 - .2 * approach);
    return 1 - (1 - approach) ** 2;
  }
  const recovery = Math.min(1, (elapsedMs - contactMs) / (endMs - contactMs));
  if (kind === "slam" || kind === "charge") return 1 - recovery ** 2;
  if (kind === "throw" || kind === "dart") return (1 - recovery) ** 2;
  return 1 - recovery * recovery * (3 - 2 * recovery);
}

type BattleFeedback = {
  battle: BattleState | null;
  strikes: WildsBattleSide[];
  playerSlot: 0 | 1;
  wildSlot: 0 | 1;
  player: BattleFighter | null;
  wild: BattleFighter | null;
  message: string | undefined;
};

const emptyFeedback: BattleFeedback = { battle: null, strikes: [], playerSlot: 0, wildSlot: 0, player: null, wild: null, message: undefined };

export function createWildsBattleFeedback(initial: BattleState | null) {
  const settled = (battle: BattleState | null): BattleFeedback => battle
    ? { battle, strikes: [], playerSlot: 0, wildSlot: 0, player: battle.player, wild: battle.wild, message: battle.transcript.at(-1)?.detail }
    : emptyFeedback;
  let snapshot = settled(initial);
  const subscribers = new Set<() => void>();
  const publish = (next: BattleFeedback) => {
    snapshot = next;
    for (const callback of subscribers) callback();
  };
  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      subscribers.add(listener);
      return () => { subscribers.delete(listener); };
    },
    prepare(battle: BattleState | null, cue?: { before: BattleState; slot: 0 | 1 } | null) {
      if (snapshot.battle === battle) return;
      const before = snapshot.battle;
      const strikes = wildsBattleStrikes(before, battle);
      const playerSlot = cue && cue.before === before && strikes.includes("player") ? cue.slot : 0;
      const wildSlot = before?.intent.kind === "break" ? 1 : 0;
      publish({ ...settled(battle), strikes, playerSlot, wildSlot });
    },
    finish(battle: BattleState | null) {
      if (snapshot.battle === battle && snapshot.strikes.length) publish(settled(battle));
    }
  };
}

export type WildsBattleFeedback = ReturnType<typeof createWildsBattleFeedback>;
export const emptyWildsBattleFeedback = createWildsBattleFeedback(null);

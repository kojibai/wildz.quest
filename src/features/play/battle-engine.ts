import {copyField, createField, fieldFighter, NEUTRAL, stepField, type FieldEvent, type FieldInput, type FieldState} from "./field-combat";
import { clearSide, crossFinish, isFlank, type Flank, type AimedAbility, type Sidestep } from "./wilds-footwork";
import { canonicalPortableCardJson, sha256PortableBasis } from "./portable-card";
import { creatureForm } from "./creature-catalog";
import { WILDS_MOVE_COUNTERPLAY, wildsBattleMoveForForm, type WildsBattleGestureKind } from "./wilds-battle-moves";

export type BattleParticipantInput = {
  assetId?: string;
  formId?: string;
  name: string;
  element?: string;
  health: number;
  currentHealth?: number;
  power: number;
  guard: number;
  speed: number;
};

export type BattleElement = "Grove" | "Spark" | "Tide" | "Ember" | "Prism" | "Stone";
export type BattleConditionKind = "guard_broken" | "rooted" | "charged" | "drenched" | "scorched" | "dazzled" | "fractured";
export type BattleCondition = { kind: BattleConditionKind; turns: 1 | 2 };
export type BattleIntent = {
  kind: "strike" | "break" | "recover";
  label: "Strike" | "Break" | "Recover";
  detail: string;
  power: number;
  move?: { slot: 0 | 1; kind: WildsBattleGestureKind };
};

export type BattleFighter = {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  hpRatio: number;
  energy: number;
  power: number;
  guard: number;
  speed: number;
  element: BattleElement;
  focus: number;
  combo: number;
  conditions: BattleCondition[];
};

export type BattlePhase = "player_turn" | "wild_turn" | "capture_ready" | "captured" | "fled" | "defeated";
export type FieldBatch = {type:"field"; seed:string; from:number; frames:FieldInput[]};
export type BattleAction =
  | FieldBatch
  | AimedAbility | Sidestep
  | { type: "guard" }
  | { type: "focus" }
  | { type: "switch"; player: BattleParticipantInput }
  | { type: "capture" };

export type BattleTranscriptEntry = {
  tick?:number; damage?:number;
  turn: number;
  action: BattleAction["type"];
  slot?: 0 | 1;
  flank?: Flank;
  detail: string;
  playerHp: number;
  wildHp: number;
};

export type BattleState = {
  field?:FieldState;
  playerForm?:string;
  encounterSeed: string;
  phase: BattlePhase;
  turn: number;
  player: BattleFighter;
  wild: BattleFighter;
  intent: BattleIntent;
  transcript: BattleTranscriptEntry[];
  tactics?: "anatomy-v1";
};

export type BattleGrowthAward = {
  kind: "battle_win" | "ability_mastery";
  eventId: string;
  amount: number;
  achievementId?: string;
};

const elements: readonly BattleElement[] = ["Grove", "Spark", "Tide", "Ember", "Prism", "Stone"];
const advantages: Readonly<Record<BattleElement, BattleElement>> = {
  Grove: "Tide",
  Tide: "Ember",
  Ember: "Grove",
  Spark: "Stone",
  Stone: "Prism",
  Prism: "Spark"
};
const elementConditions: Readonly<Record<BattleElement, Exclude<BattleConditionKind, "guard_broken">>> = {
  Grove: "rooted",
  Spark: "charged",
  Tide: "drenched",
  Ember: "scorched",
  Prism: "dazzled",
  Stone: "fractured"
};

export function battleElement(value: string | undefined): BattleElement {
  return elements.find((element) => element.toLowerCase() === value?.toLowerCase()) ?? "Prism";
}

export function elementEffectiveness(attacker: BattleElement, defender: BattleElement) {
  if (advantages[attacker] === defender) return 1.35;
  if (advantages[defender] === attacker) return 0.75;
  return 1;
}

function fighter(input: BattleParticipantInput, fallbackId: string): BattleFighter {
  const maxHp = Math.max(1, Math.round(input.health));
  const hp = Math.max(0, Math.min(maxHp, Math.round(input.currentHealth ?? maxHp)));
  return {
    id: input.assetId ?? input.formId ?? fallbackId,
    name: input.name,
    hp,
    maxHp,
    hpRatio: hp / maxHp,
    energy: 50,
    power: Math.max(1, Math.round(input.power)),
    guard: Math.max(0, Math.round(input.guard)),
    speed: Math.max(1, Math.round(input.speed)),
    element: battleElement(input.element),
    focus: 0,
    combo: 0,
    conditions: []
  };
}

function withHp(target: BattleFighter, hp: number) {
  const nextHp = Math.max(0, Math.min(target.maxHp, Math.round(hp)));
  return { ...target, hp: nextHp, hpRatio: nextHp / target.maxHp };
}

function roll(state: BattleState, action: string, transcriptDigest: string) {
  const digest = sha256PortableBasis(canonicalPortableCardJson({
    encounterSeed: state.encounterSeed,
    turn: state.turn,
    actorId: state.player.id,
    action,
    transcriptDigest
  }));
  return Number.parseInt(digest.slice(7, 15), 16) / 0xffffffff;
}

const legacyWildIntent: BattleIntent = Object.freeze({
  kind: "recover", label: "Recover", detail: "The wild is gathering itself behind a lighter attack.", power: .62
});

function intentFor(encounterSeed: string, wildId: string, turn: number, tactics?: BattleState["tactics"]): BattleIntent {
  const form = tactics === "anatomy-v1" ? creatureForm(wildId) : undefined;
  // The original sampler included the sha256: prefix and always reached Recover.
  // Replay that result for encounters saved under the original rules.
  if (!form) return legacyWildIntent;
  const digest = sha256PortableBasis(canonicalPortableCardJson({ encounterSeed, wildId, turn, purpose: "wild-intent-v2" }));
  const value = Number.parseInt(digest.slice(7, 15), 16) % 6;
  const intent: Pick<BattleIntent, "kind" | "label" | "power"> = value <= 2
    ? { kind: "strike", label: "Strike", power: .76 }
    : value <= 4 ? { kind: "break", label: "Break", power: .94 }
      : { kind: "recover", label: "Recover", power: .46 };
  const slot = intent.kind === "break" ? 1 : 0;
  const [, kind] = wildsBattleMoveForForm(form, slot);
  return { ...intent, move: { slot, kind }, detail: intent.kind === "recover"
    ? "A lighter follow-up. Press the opening."
    : WILDS_MOVE_COUNTERPLAY[kind].tell };
}

function nextIntent(state: BattleState, turn: number) {
  return intentFor(state.encounterSeed, state.wild.id, turn, state.tactics);
}

function tickConditions(fighterState: BattleFighter): BattleFighter {
  return {
    ...fighterState,
    conditions: fighterState.conditions.flatMap((condition) => condition.turns === 2 ? [{ ...condition, turns: 1 as const }] : [])
  };
}

function withCondition(fighterState: BattleFighter, condition: BattleCondition): BattleFighter {
  return {
    ...fighterState,
    conditions: [...fighterState.conditions.filter((candidate) => candidate.kind !== condition.kind), condition].slice(-3)
  };
}

function entry(state: BattleState, action: BattleAction["type"], detail: string, player: BattleFighter, wild: BattleFighter, footwork?: Pick<BattleTranscriptEntry,"slot" | "flank">) {
  return [...state.transcript, { turn: state.turn, action, ...footwork, detail, playerHp: player.hp, wildHp: wild.hp }];
}

export function startWildBattle(input: {
  encounterSeed: string;
  player: BattleParticipantInput;
  wild: BattleParticipantInput;
}): BattleState {
  const wild = fighter(input.wild, "wild");
  // Encounters already held before this release keep their original rules.
  const tactics = creatureForm(wild.id) ? "anatomy-v1" : undefined;
  return {
    encounterSeed: input.encounterSeed,
    phase: "player_turn",
    turn: 1,
    player: fighter(input.player, "player"),
    ...(input.player.formId ? {playerForm:input.player.formId} : {}),
    wild,
    intent: intentFor(input.encounterSeed, wild.id, 1, tactics),
    ...(tactics ? { tactics } : {}),
    transcript: []
  };
}

export function battleTranscriptDigest(state: BattleState) {
  return sha256PortableBasis(canonicalPortableCardJson(state.transcript));
}

export function battleGrowthAwards(previous: BattleState, next: BattleState, options: { boss?: boolean } = {}): BattleGrowthAward[] {
  if (previous.phase === "capture_ready" || next.phase !== "capture_ready") return [];
  const digest = battleTranscriptDigest(next).slice(7, 23);
  const abilityCount = next.transcript.filter((item) => item.action === "ability" && item.damage !== 0).length;
  const comeback = next.player.hpRatio <= 0.3;
  const awards: BattleGrowthAward[] = [{
    kind: "battle_win",
    eventId: `battle_win:${next.encounterSeed}:${digest}`,
    amount: comeback ? 24 : 18,
    ...(options.boss ? { achievementId: `boss_victory:${next.encounterSeed}` } : comeback ? { achievementId: `comeback_victory:${next.encounterSeed}` } : {})
  }];
  if (abilityCount >= 2) awards.push({
    kind: "ability_mastery",
    eventId: `ability_mastery:${next.encounterSeed}:${digest}`,
    amount: Math.min(10, abilityCount * 2)
  });
  return awards;
}

function wildCounter(state: BattleState, player: BattleFighter, wild: BattleFighter, defense: "guard" | "focus" | "open", transcriptDigest: string) {
  const guarded = defense !== "open";
  const variance = Math.floor(roll(state, `wild:${guarded ? "guarded" : "open"}`, transcriptDigest) * 4);
  const breakIntent = state.intent.kind === "break";
  const effectiveGuard = breakIntent && !guarded ? player.guard * 0.45 : player.guard;
  const raw = 8 + Math.floor(wild.power * 0.18) - Math.floor(effectiveGuard * 0.08) + variance;
  const move = state.tactics === "anatomy-v1" && state.intent.move ? WILDS_MOVE_COUNTERPLAY[state.intent.move.kind] : undefined;
  const mitigation = guarded ? move?.[defense] ?? (breakIntent ? 0.58 : 0.42) : 1;
  const damage = Math.max(2, Math.round(raw * state.intent.power * mitigation));
  const hit = withHp(player, player.hp - damage);
  const openHit = !guarded && state.intent.kind !== "recover" ? move?.openHit : undefined;
  if (!openHit) return hit;
  const [resource, amount] = openHit;
  return { ...hit, [resource]: Math.max(0, hit[resource] - amount) };
}

export function canDodgeWild(state: BattleState) {
  return state.player.energy >= 12 && state.transcript.at(-1)?.action !== "dodge"
    && (state.phase === "player_turn" || state.phase === "capture_ready");
}

export function wildClearSide(state: BattleState) {
  return clearSide({ type:"ability", slot:state.intent.move?.slot ?? (state.intent.kind === "break" ? 1 : 0) });
}

function fieldStats(a:BattleFighter,b:BattleFighter,formId:string) {
  const form=creatureForm(formId);
  const kind=form && wildsBattleMoveForForm(form,1)[1];
  return {id:a.id,hp:a.hp,power:a.power,guard:a.guard,speed:a.speed,
    ranged:!form || kind==="throw" || kind==="dart",scale:elementEffectiveness(a.element,b.element)};
}

export function wildField(state:BattleState) {
  if(state.field) return copyField(state.field);
  const field=createField(state.encounterSeed,fieldStats(state.player,state.wild,state.playerForm ?? state.player.id),
    fieldStats(state.wild,state.player,state.wild.id),true);
  field.actors[0].energy=state.player.energy;
  field.actors[0].focus=state.player.focus;
  return field;
}

// The reducer replays inputs from its own predecessor. The renderer can never
// supply HP, a winner, or a capture. Only contact appends combat history.
function replayField(state:BattleState,batch:FieldBatch):BattleState {
  if(batch.seed!==state.encounterSeed || batch.from!==(state.field?.tick??0) ||
    !batch.frames.length || batch.frames.length>120) return state;
  const field=wildField(state);
  const events:FieldEvent[]=[];
  for(const input of batch.frames) stepField(field,input,NEUTRAL,events);
  const [a,b]=field.actors;
  const player={...withHp(state.player,a.hp),energy:Math.floor(a.energy),focus:a.focus,combo:a.combo};
  const wild=withHp(state.wild,b.hp);
  const phase=!player.hp?"defeated":!wild.hp?"fled":wild.hpRatio<=.3?"capture_ready":"player_turn";
  const entries=events.map((e,i):BattleTranscriptEntry=>{
    const actor=e.side ? wild : player;
    const detail=e.result==="parry"?"Perfect parry":e.result==="dodge"?"Clean dodge":e.result==="miss"?actor.name+" missed":
      (e.result==="cross"?"Cross combo · ":e.result==="guard"?"Blocked · ":"")+actor.name+" · "+e.damage+" damage";
    return {turn:state.turn+i,tick:e.tick,damage:e.damage,slot:e.slot,action:e.side?"field":"ability",detail,playerHp:player.hp,wildHp:wild.hp};
  });
  return {...state,field,player,wild,phase,turn:state.turn+entries.length,
    transcript:entries.length?[...state.transcript,...entries]:state.transcript};
}

export function applyBattleAction(state: BattleState, action: BattleAction): BattleState {
  if (state.phase === "captured" || state.phase === "fled" || state.phase === "defeated") return state;
  if (action.type==="field") return replayField(state,action);
  if (state.field && action.type!=="switch" && action.type!=="capture") return state;
  if (action.type === "capture" && state.wild.hpRatio > 0.3) return state;
  const abilityCost = action.type === "ability" ? (action.slot === 0 ? 12 : 18) : 0;
  if (action.type === "ability" && state.player.energy < abilityCost) return state;
  // Every roll within this action binds the same predecessor transcript.
  const transcriptDigest = battleTranscriptDigest(state);

  if (action.type === "dodge") {
    if (!isFlank(action.direction) || !canDodgeWild(state)) return state;
    const step = { ...state.player, energy: state.player.energy - 12, combo: 0 };
    const clear = action.direction === wildClearSide(state);
    const player = clear ? step : wildCounter(state, step, state.wild, "open", transcriptDigest);
    const turn = state.turn + 1;
    return { ...state, turn, player, intent: nextIntent(state, turn), wild: tickConditions(state.wild),
      phase: player.hp === 0 ? "defeated" : state.phase,
      transcript: entry(state, "dodge", clear ? "Clean dodge" : "Caught on the sidestep", player, state.wild, {flank:action.direction}) };
  }
  if (action.type === "switch") {
    const player = fighter(action.player, "player");
    if(state.field){
      const field=copyField(state.field);
      const prior=field.actors[0];
      const replacement=fieldFighter(fieldStats(player,state.wild,action.player.formId??player.id),0);
      replacement.x=prior.x;replacement.z=prior.z;
      field.actors[0]=replacement;
      field.actors[1].scale=elementEffectiveness(state.wild.element,player.element);
      return {...state,field,player,playerForm:action.player.formId,turn:state.turn+1,
        transcript:entry(state,"switch","Switched to "+player.name+".",player,state.wild)};
    }
    const afterCounter = wildCounter(state, player, state.wild, "open", transcriptDigest);
    const phase = afterCounter.hp === 0 ? "defeated" : state.wild.hpRatio <= 0.3 ? "capture_ready" : "player_turn";
    const turn = state.turn + 1;
    return { ...state, phase, turn, player: afterCounter, wild: tickConditions(state.wild), intent: nextIntent(state, turn), transcript: entry(state, "switch", `Switched to ${player.name}.`, afterCounter, state.wild) };
  }

  if (action.type === "capture") {
    const chance = state.wild.hpRatio <= 0.15 ? 1 : 0.58 + (0.3 - state.wild.hpRatio) * 1.4;
    if (roll(state, "capture", transcriptDigest) <= chance) {
      return { ...state, phase: "captured", transcript: entry(state, "capture", "Capture locked.", state.player, state.wild) };
    }
    const player = state.field ? state.player : wildCounter(state, state.player, state.wild, "open", transcriptDigest);
    const turn = state.turn + 1;
    return {
      ...state,
      phase: player.hp === 0 ? "defeated" : "capture_ready",
      turn,
      player,
      wild: tickConditions(state.wild),
      intent: nextIntent(state, turn),
      transcript: entry(state, "capture", "The wild creature broke free.", player, state.wild)
    };
  }

  if (action.type === "focus") {
    const prepared = {
      ...state.player,
      energy: Math.min(50, state.player.energy + 10),
      focus: Math.min(3, state.player.focus + 1),
      combo: Math.min(9, state.player.combo + 1)
    };
    const player = wildCounter(state, prepared, state.wild, "focus", transcriptDigest);
    const turn = state.turn + 1;
    return {
      ...state,
      phase: player.hp === 0 ? "defeated" : state.wild.hpRatio <= 0.3 ? "capture_ready" : "player_turn",
      turn,
      player,
      wild: tickConditions(state.wild),
      intent: nextIntent(state, turn),
      transcript: entry(state, "focus", "Focused through the telegraph and built combo.", player, state.wild)
    };
  }

  if (action.type === "guard") {
    const energized = { ...state.player, energy: Math.min(50, state.player.energy + 16) };
    const player = wildCounter(state, energized, state.wild, "guard", transcriptDigest);
    const turn = state.turn + 1;
    return {
      ...state,
      phase: player.hp === 0 ? "defeated" : state.wild.hpRatio <= 0.3 ? "capture_ready" : "player_turn",
      turn,
      player,
      wild: tickConditions(state.wild),
      intent: nextIntent(state, turn),
      transcript: entry(state, "guard", "Guarded and recovered energy.", player, state.wild)
    };
  }

  const variance = Math.floor(roll(state, `ability:${action.slot}`, transcriptDigest) * 4);
  const critical = roll(state, `critical:${action.slot}`, transcriptDigest) > 0.88;
  const charged = action.slot === 1 && state.player.focus >= 2;
  const guardBroken = state.wild.conditions.some((condition) => condition.kind === "guard_broken");
  const defense = guardBroken ? state.wild.guard * 0.45 : state.wild.guard;
  const effectiveness = elementEffectiveness(state.player.element, state.wild.element);
  const raw = 8 + Math.floor(state.player.power * (action.slot === 0 ? 0.18 : 0.24)) - Math.floor(defense * 0.08) + variance;
  const previous = state.transcript.at(-1);
  const finish = crossFinish(previous?.action === "ability" ? previous.slot : undefined, action);
  const footwork = { slot:action.slot, ...(isFlank(action.flank) ? {flank:action.flank} : {}) };
  const damage = Math.max(3, Math.round(raw * (finish ? 1.15 : 1) * effectiveness * (critical ? 1.45 : 1) * (charged ? 1.3 : 1)));
  let wild = withHp(tickConditions(state.wild), state.wild.hp - damage);
  if (effectiveness > 1 && action.slot === 0) wild = withCondition(wild, { kind: elementConditions[state.player.element], turns: 2 });
  if (charged) wild = withCondition(wild, { kind: "guard_broken", turns: 2 });
  const spent = {
    ...state.player,
    energy: state.player.energy - abilityCost,
    focus: charged ? 0 : state.player.focus,
    combo: Math.min(9, state.player.combo + 1)
  };
  if (wild.hp === 0) {
    return { ...state, phase: "fled", turn: state.turn + 1, player: spent, wild, transcript: entry(state, "ability", "The wild creature was knocked out and fled.", spent, wild, footwork) };
  }
  const player = wildCounter(state, spent, wild, "open", transcriptDigest);
  const recovered = { ...player, energy: Math.min(50, player.energy + 4) };
  const phase = player.hp === 0 ? "defeated" : wild.hpRatio <= 0.3 ? "capture_ready" : "player_turn";
  const turn = state.turn + 1;
  const effectivenessLabel = effectiveness > 1 ? "Super effective " : effectiveness < 1 ? "Resisted " : "";
  return {
    ...state,
    phase,
    turn,
    player: recovered,
    wild,
    intent: nextIntent(state, turn),
    transcript: entry(state, "ability", `${finish ? "Cross combo · " : ""}${effectivenessLabel}${critical ? "critical " : ""}ability dealt ${damage}${charged ? " and broke guard" : ""}.`, recovered, wild, footwork)
  };
}

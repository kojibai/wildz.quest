// Directions are relative to the controlling fighter, including on replay.
export type Flank = -1 | 1;
export type Sidestep = { type: "dodge"; direction: Flank };
export type AimedAbility = { type: "ability"; slot: 0 | 1; flank?: Flank };
export function isFlank(value: unknown): value is Flank { return value === -1 || value === 1; }
export function clearSide(move: AimedAbility): Flank {
  return move.flank ?? (move.slot === 0 ? -1 : 1);
}
// A straight opener into a directed second move. Charge the usual cost
// for both inputs. No timer, device clock or client-reported damage.
export function crossFinish(opener: number | undefined, move: AimedAbility) {
  return opener === 0 && move.slot === 1 && isFlank(move.flank);
}

export function footworkArc(phase: number) {
  const t = Math.min(1, Math.max(0, phase));
  return t * t * (3 - 2 * t);
}

// Ephemeral input shared by the HUD and the field renderer.
type Windup = {seed:string; turn:number; began:number; side:number; guard:boolean; dodge:boolean};
type FollowUp = {seed:string; turn:number; at:number; side:Flank};
export const createBattleStick = () => ({
  x:0, z:0, used:false, live:null as import("./field-driver").FieldDriver|null,
  windup:null as Windup | null,
  follow:null as FollowUp | null,
  flash:null as (()=>void) | null
});
export type BattleStick = ReturnType<typeof createBattleStick>;

// Only translates a timed tap into the same direction a thumb can supply.
// No timing data, extra actions or damage claims travel with the move.
export const CROSS_WINDOW_MS = 210;
export function markOpener(stick:BattleStick, seed:string, turn:number, flank:number, now:number) {
  stick.follow = {seed,turn,at:now,side:flank===1 ? -1 : 1};
  stick.flash?.();
}

export function aimAbility(stick: BattleStick, slot: 0|1, seed?:string, turn?:number, now=performance.now()): AimedAbility {
  stick.used = true;
  const cue = stick.follow;
  stick.follow = null;
  if (Math.abs(stick.x)>=.35) return {type:"ability",slot,flank:stick.x < 0 ? -1 : 1};
  if (slot===1 && cue && cue.seed===seed && cue.turn===turn && now>=cue.at && now-cue.at<=CROSS_WINDOW_MS) {
    return {type:"ability",slot,flank:cue.side};
  }
  return {type:"ability",slot};
}

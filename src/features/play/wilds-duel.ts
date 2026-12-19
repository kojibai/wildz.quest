import { creatureForm, creatureForms } from "./creature-catalog";
import { battleElement, type BattleFighter, type BattleState } from "./battle-engine";
import { abilityDetail, type PvpBattle, type PvpFighter } from "./pvp-battle-engine";
import type { WildsBattleSide } from "./wilds-battle-motion";
import type { WildsChallenge } from "./multiplayer-challenge";
import type { PortableCardAsset } from "./portable-card";
import { projectCardKaiAppearance, type CardKaiAppearance } from "./card-kai-appearance";

// Compact presentation only. Neither the private card nor its history travels
// in the room, and the appearance never enters the battle transcript digest.
export type DuelLook = Pick<CardKaiAppearance, "palette" | "anatomy" | "cadenceMs" | "face" | "morphology" | "fingerprint"> & {
  formId: string; proofDigest: string;
};
export type FieldDuel = { battle: PvpBattle; selfId: string; challenge?: WildsChallenge };

function participant(fighter: PvpFighter, challenge?: WildsChallenge, held?: PortableCardAsset) {
  const {card, hp, maxHp} = fighter;
  const view = challenge?.challengerId === fighter.playerId ? challenge.challengerLook : challenge?.opponentLook;
  const local = held && held.id === card.assetId && held.proof.digest === card.proofDigest && creatureForm(held.manifest.formId)
    ? { ...projectCardKaiAppearance(held), formId:held.manifest.formId, proofDigest:card.proofDigest } : undefined;
  const look = local ?? (view?.proofDigest === card.proofDigest && creatureForm(view.formId) ? view : undefined);
  // Rooms opened on an older client may only have the catalog move pair.
  const form = (look && creatureForm(look.formId)) ?? creatureForms.find(form =>
    form.abilities.every((move, slot) => move.name === card.abilities[slot]?.name));
  const { power, guard, speed } = card.stats;
  const actor: BattleFighter = { id:card.assetId, name:card.name, hp, maxHp, hpRatio:hp/maxHp,
    power, guard, speed, element:battleElement(form?.element), energy:0, focus:0, combo:0, conditions:[] };
  return {actor, look, form};
}

/** Animate exactly the server's resolved actions in speed order from either seat. */
export function projectFieldDuel({ battle, selfId, challenge }: FieldDuel, held?: PortableCardAsset) {
  const other = battle.playerOrder.find(id => id !== selfId)!;
  const player = participant(battle.players[selfId]!, challenge, held);
  const wild = participant(battle.players[other]!, challenge);
  const last = battle.transcript.at(-1);
  const strikes: WildsBattleSide[] = [];
  const impact = {player:0, wild:0};
  const damage = {player:0, wild:0};
  const slots = { player:0, wild:0 } as Record<WildsBattleSide, 0 | 1>;
  const flanks = {player:0,wild:0};
  const steps = {player:0,wild:0};
  const guards = {player:false, wild:false};
  for (const action of last?.actions ?? []) {
    const side = action.playerId === selfId ? "player" : "wild";
    if (action.type === "dodge") steps[side] = action.flank ?? 0;
    if (action.type !== "ability") { if (action.type === "guard" || action.type === "timeout") guards[side] = true; continue; }
    strikes.push(side);
    damage[side] = action.damage;
    // The transcript is resolved before presentation. Scale the receiving
    // reaction by HP actually at stake, with a distinct final stumble.
    const target = side === "player" ? wild.actor : player.actor;
    const fraction = Math.min(1, action.damage / Math.max(1,target.maxHp));
    impact[side] = target.hp === 0 ? 1.32 : .7 + Math.min(.5, fraction * 2);
    const card = battle.players[action.playerId]!.card;
    flanks[side] = action.flank ?? 0;
    if (action.slot === 1 || action.detail === abilityDetail(card, 1, action.damage)) slots[side] = 1;
  }
  const frame: BattleState = {
    encounterSeed: battle.seed, phase:"wild_turn", turn:last?.turn ?? battle.turn,
    player:player.actor, wild:wild.actor, intent:{ kind:"recover", power:0, label:"Recover", detail:"" },
    transcript:last ? [{ turn:last.turn, action:guards.player || guards.wild ? "guard" : "ability", detail:last.actions.map(a=>a.detail).join(" "),
      playerHp:player.actor.hp, wildHp:wild.actor.hp }] : []
  };
  return {player, wild, frame, strikes, slots, guards, impact, damage, flanks, steps,live:battle.live};
}

// Reactions only describe accepted events. A pending choice cannot give away
// the other player's move or trigger a second line on a heartbeat.
export function duelReaction(battle: PvpBattle, selfId: string) {
  const self = battle.players[selfId];
  const rival = battle.players[battle.playerOrder.find(id => id !== selfId)!];
  const last = battle.transcript.at(-1);
  if (!self || !rival || battle.phase === "void" || battle.resultReason === "forfeit") return null;
  if (!last) return {
    text: rival.card.stats.speed > self.card.stats.speed
      ? `${rival.card.name} is quick. Watch their first move!` : `Ready? Let's show ${rival.card.name} what we can do!`,
    tone: "alert" as const
  };
  if (battle.winnerId === selfId) return {text: "We make a good team!", tone: "joy" as const};
  const step = last.actions.find(a => a.type === "dodge");
  const blow = last.actions.find(a => a.type === "ability");
  if (step && blow?.damage === 0) return step.playerId === selfId
    ? {text:"Just past my ear! Now we have an opening.",tone:"joy" as const}
    : {text:"They read us. Try the other side.",tone:"alert" as const};
  const hit = last.actions.find(action => action.playerId !== selfId && action.damage > 0);
  if (hit && !self.hp) return {text: "That stung. Stay close for a little?", tone: "soft" as const};
  if (hit && self.hp <= self.maxHp * .3 && self.hp + hit.damage > self.maxHp * .3)
    return {text: "I'm still here. Help me guard!", tone: "soft" as const};
  if (hit && last.actions.some(action => action.playerId === selfId && action.type === "guard") &&
      !battle.transcript.at(-2)?.actions.some(action => action.playerId === selfId && action.type === "guard"))
    return {text: "We knew when to move that time.", tone: "joy" as const};
  // Only a resolved exchange can prompt a read. Never look at a pending
  // intent. One cue on the second guard, then leave space for the fight.
  const attack=last.actions.find(action=>action.playerId===selfId && action.damage>0);
  if (attack && battle.phase==="active") {
    if (rival.hp>0 && rival.hp<=rival.maxHp*.3 && rival.hp+attack.damage>rival.maxHp*.3)
      return {text:"They're tiring. Let's keep our guard up.", tone:"alert" as const};
    const defended=(back:number)=>battle.transcript.at(-back)?.actions.some(action=>action.playerId===rival.playerId && action.type==="guard");
    if (defended(1) && defended(2) && !defended(3))
      return {text:self.card.abilities[0].power===self.card.abilities[1].power
        ? "Two guards in a row. Watch their next move!" : "They guarded twice. Try our stronger move!",tone:"alert" as const};
  }
  if (last.turn === 1 && hit && last.actions[0] === hit)
    return {text: `${rival.card.name} got the first hit. Stay with me!`, tone: "alert" as const};
  return null;
}

// Leave space for both muzzles and a visible projectile path between them.
export const DUEL_OFFSET = 1.18;

// Pick a clear sight line once on entry. Later position packets must never
// turn the camera or move a fighter mid-strike.
export function duelStage(origin: {x:number; z:number}, ground: (x:number,z:number) => number,
  obstacles: readonly {position:{x:number;z:number}; radius:number}[], peers: readonly {x:number;z:number}[]) {
  let best = {yaw:0, leftY:0, rightY:0, offset:DUEL_OFFSET};
  let lowest = Infinity;
  for (let i=0; i<8; i++) {
    const yaw = i*Math.PI/4, sin = Math.sin(yaw), cos = Math.cos(yaw);
    let offset = DUEL_OFFSET;
    let leftY = ground(origin.x-offset*cos,origin.z+offset*sin);
    let rightY = ground(origin.x+offset*cos,origin.z-offset*sin);
    // A wider shot must not put a fighter on a ledge. Recheck the
    // compact footprint before giving up a clear camera angle.
    if (Math.abs(leftY-rightY) > .5) {
      const compactLeft = ground(origin.x-.84*cos,origin.z+.84*sin);
      const compactRight = ground(origin.x+.84*cos,origin.z-.84*sin);
      if (Math.abs(compactLeft-compactRight) < Math.abs(leftY-rightY)) {
        offset = .84;
        leftY = compactLeft;
        rightY = compactRight;
      }
    }
    let cost = Math.abs(leftY-rightY) + Math.abs(leftY) + Math.abs(rightY);
    for (const distance of [1.5, 3, 5]) {
      const rise = ground(origin.x + distance*sin,origin.z + distance*cos);
      if (rise > distance*.35) cost += 12;
    }
    function score(point:{x:number;z:number},radius:number) {
      const dx=point.x-origin.x, dz=point.z-origin.z;
      const depth=dx*sin+dz*cos, lateral=Math.abs(dx*cos-dz*sin);
      if (depth > -radius && depth < 6+radius && lateral < radius+1.35) cost += 4;
      if (Math.hypot(depth,lateral-offset) < radius+.36) cost += 10;
    }
    for(const obstacle of obstacles) score(obstacle.position,obstacle.radius);
    for(const peer of peers) score(peer,.42);
    if (cost < lowest) { best = {yaw,leftY,rightY,offset}; lowest = cost; }
    if (!lowest) break;
  }
  return best;
}

import { elementEffectiveness, type BattleState } from "./battle-engine";
import { WILDS_MOVE_COUNTERPLAY, wildsBattleMoveName } from "./wilds-battle-moves";

/** Presentation only. No rolls, replay or simulation of a second turn. */
export function readWildsBattle(battle: BattleState) {
  const { phase, player, wild, intent } = battle;
  const advantage = elementEffectiveness(player.element, wild.element);
  const match = advantage > 1 ? "Advantage" : advantage < 1 ? "Resisted" : "Even";
  const last = battle.transcript.at(-1);
  const before = battle.transcript.at(-2);
  // The first row has no predecessor. A switch may refer to a different card.
  const loss = last && before && last.action !== "switch" ? before.playerHp - last.playerHp : 0;
  const impact = loss > 0 ? ` −${loss} HP` : "";
  const close = player.hp > 0 && player.hpRatio <= .3;
  const common = {
    match, impact, close,
    charged: player.focus >= 2,
    option: null as "guard" | "focus" | "capture" | null
  };
  if (phase === "defeated") {
    return { ...common, title: "Defeat", cue: `${player.name} reached zero vitality. Their story remains in your Vault.` };
  }
  if (phase === "fled") {
    return { ...common, title: close ? "Narrow win" : "Battle won",
      cue: `${player.name} finished with ${player.hp} HP. ${wild.name} fled before capture.` };
  }
  if (phase === "captured") {
    return { ...common, title: close ? "Close call" : "Capture locked", cue: `${player.name} held on with ${player.hp} HP.` };
  }
  if (phase === "capture_ready") {
    return { ...common, option: "capture" as const, title: close ? "Close call" : "Capture ready",
      cue: `${wild.name} has ${wild.hp} HP. Another hit could make it flee.` };
  }
  const move = battle.tactics === "anatomy-v1" ? intent.move : undefined;
  const counter = move && intent.kind !== "recover" ? WILDS_MOVE_COUNTERPLAY[move.kind] : undefined;
  return {
    ...common,
    option: counter ? (counter.guard < counter.focus ? "guard" as const : "focus" as const) : null,
    title: move ? wildsBattleMoveName(wild.id, move.slot) : intent.label,
    cue: intent.detail
  };
}

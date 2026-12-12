import type { CreatureForm } from "./creature-catalog";
import { currentCreatureHistoryProjection } from "./living-card-proof";
import { isLivingCardAsset } from "./living-card-types";
import type { PortableCardAsset } from "./portable-card";
import { rarityTicket, tierAt } from "./wilds-rarity";

// One opportunity per earned growth ordinal, bound to this individual and
// target form. Neither a button press, time change nor a new owner is a roll.
export function evolutionWins(assetId:string, target:CreatureForm, ordinal:number) {
  return tierAt(rarityTicket("evolution",assetId,target.id,String(ordinal))) === target.rarity;
}

export function evolutionAvailable(asset:PortableCardAsset, target:CreatureForm) {
  if (target.evolvesFromId !== asset.manifest.formId || !isLivingCardAsset(asset)) return false;
  const current = currentCreatureHistoryProjection(asset);
  const meets = ({level,bond}:{level:number;bond:number}) =>
    level >= target.evolution.level && bond >= target.evolution.bond;
  if (!meets(current)) return false;
  // Reconstruct earned availability from retained checkpoints. Winning
  // does not expire when the player earns another event before evolving.
  const count = current.growth.eventIds.length;
  if (evolutionWins(asset.id,target,count)) return true;
  let last = count;
  const events = asset.manifest.history?.events ?? [];
  for (let i=events.length-1;i>=0;i--) {
    for (const effect of events[i]!.effects) {
      if (effect.kind !== "legacy-checkpoint") continue;
      const prior = effect.projection;
      if (prior.formId !== current.formId) return false;
      const ordinal = prior.growth.eventIds.length;
      if (ordinal >= last || !meets(prior)) continue;
      last=ordinal;
      if (evolutionWins(asset.id,target,ordinal)) return true;
    }
  }
  return false;
}

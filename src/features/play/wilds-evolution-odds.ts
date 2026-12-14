import { applyEffects } from "./creature-history";
import { earnedGrowthIds } from "./growth-engine";
import { creatureForm, type CreatureForm } from "./creature-catalog";
import { currentCreatureHistoryProjection, isLivingCardHistoryDescendant } from "./living-card-proof";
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
  // Level and bond cannot regress. Replay only up to eligibility from
  // the retained checkpoints and compact progress effects. A later rest,
  // save or trade cannot reroll a milestone or erase an earlier win.
  const count = earnedGrowthIds(asset).length;
  if (!count) return false;
  if (evolutionWins(asset.id,target,count)) return true;
  let prior: typeof current | null = null;
  for (const event of asset.manifest.history?.events ?? []) {
    const checkpoint = event.effects.find(effect => effect.kind === "legacy-checkpoint");
    if (checkpoint) prior = checkpoint.projection;
    else if (prior && event.effects.some(effect => effect.kind === "progress")) prior = applyEffects(prior,event.effects,event);
    if (!prior || prior.formId !== current.formId || !meets(prior)) continue;
    const firstEligible = earnedGrowthIds(asset, prior, event.sequence).length;
    for (let ordinal = Math.max(1,firstEligible); ordinal < count; ordinal++) {
      if (evolutionWins(asset.id,target,ordinal)) return true;
    }
    break;
  }
  return false;
}

// Live play observes new growth only. Inspecting, restoring, switching or
// refreshing a card never spends a retained unlock or generates another roll.
export function justEarnedEvolution(before: PortableCardAsset | null | undefined, after: PortableCardAsset | null | undefined) {
  if (!before || !after || before === after || before.id !== after.id || before.manifest.formId !== after.manifest.formId
    || !isLivingCardAsset(before) || !isLivingCardAsset(after) || after.manifest.stage >= 3) return false;
  const next = creatureForm(`${after.manifest.familyId}-${after.manifest.stage + 1}`);
  if (!next) return false;
  const current = currentCreatureHistoryProjection(after);
  const latest = after.manifest.history?.events.at(-1);
  if (latest?.rulesetVersion !== "wildz.gameplay.v4-alpha" || latest.source.authority !== "local"
    || before.manifest.ownerReceizId !== after.manifest.ownerReceizId) return false;
  const count = earnedGrowthIds(after).length;
  const prior = earnedGrowthIds(before).length;
  if (count <= prior || current.level < next.evolution.level || current.bond < next.evolution.bond) return false;
  // Usually one event. Multiple awards can be settled together after travel.
  for (let ordinal = count; ordinal > prior; ordinal--) {
    if (evolutionWins(after.id, next, ordinal)) return isLivingCardHistoryDescendant(before,after) && evolutionAvailable(after,next);
  }
  return false;
}

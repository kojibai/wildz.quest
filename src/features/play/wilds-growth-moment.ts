import { currentRevision } from "./living-card-proof";
import { isLivingCardAsset, type LivingCardAsset, type LivingCardRevision } from "./living-card-types";
import type { PortableCardAsset } from "./portable-card";

const stats = ["health", "power", "guard", "speed"] as const;

// Display adjacent carried revisions. A receipt or a prior render alone
// cannot supply a form, victory, injury or restored point of vitality.
export function growthMoment(asset: LivingCardAsset, index = asset.manifest.currentRevision) {
  const current = asset.manifest.revisions[index];
  const prior = asset.manifest.revisions[index - 1];
  if (!current || !prior || current.previousRevisionDigest !== prior.digest || current.growth.life?.retired) return null;
  if (current.reason.kind === "stage" || current.reason.kind === "ascension") {
    const gained = current.abilityNames.filter(name => !prior.abilityNames.includes(name));
    const changes = stats.flatMap(stat => {
      const delta = current.stats[stat] - prior.stats[stat];
      return delta ? [{stat, delta}] : [];
    });
    const label = current.stage !== prior.stage
      ? `Stage ${prior.stage} → ${current.stage}`
      : `Ascension ${prior.ascensionRank} → ${current.ascensionRank}`;
    return {kind:"evolved" as const, label, changes, gained, prior, current};
  }
  return battleMemory(prior, current);
}

function battleMemory(prior: LivingCardRevision, current: LivingCardRevision) {
  const life = current.growth.life;
  const before = prior.growth.life;
  if (current.reason.kind !== "life" || !life || (before && before.maxVitality !== life.maxVitality)) return null;
  const event = life.eventIds.at(-1);
  if (!event || before?.eventIds.at(-1) === event) return null;
  const from = before?.vitality ?? life.maxVitality;
  const delta = life.vitality - from;
  const track = `${from} → ${life.vitality} vitality`;
  if (before && event.startsWith("camp-recovery:") && delta > 0) {
    const repaired = life.repairedScars.length - before.repairedScars.length;
    const label = life.vitality === life.maxVitality ? "Back to full strength" : "Resting at camp";
    return {kind:"rested" as const, label, track, delta, repaired, prior, current};
  }
  if (event.startsWith("wild-battle:")) {
    const win = life.victories > (before?.victories ?? 0);
    const label = win ? (life.victories === 1 ? "First wild victory" : `Wild victory · ${life.victories} wins`) : "Wild encounter";
    return {kind:delta < 0 ? "hurt" as const : "battle" as const, label, track, delta, prior, current};
  }
  return null;
}

// This is only a visual match between already admitted inventory snapshots.
// An old form from a sibling, a different owner or another history branch
// must never appear over the current card. A cold reopen needs no old art.
export function previousGrowthPortrait(asset: LivingCardAsset, previous?: readonly PortableCardAsset[]) {
  const revision = currentRevision(asset);
  const old = previous?.find(candidate => candidate.id === asset.id);
  if (!old || old.manifest.ownerReceizId !== asset.manifest.ownerReceizId) return;
  if (!isLivingCardAsset(old)) {
    const chain = asset.manifest.history;
    return revision.revision === 1 && asset.manifest.birth.legacyDigest === old.proof.digest &&
      (!chain || (chain.events.length === 2 && chain.rootProofDigest === old.proof.digest)) ? old : undefined;
  }
  if (currentRevision(old).digest !== revision.previousRevisionDigest) return;
  const chain = asset.manifest.history;
  const before = old.manifest.history;
  if (chain || before) {
    if (!chain || !before || chain.rootProofDigest !== before.rootProofDigest ||
        chain.events.at(-1)?.parentDigest !== before.headDigest) return;
  }
  return old;
}

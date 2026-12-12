import { growthMoment } from "./wilds-growth-moment";
import { currentRevision } from "./living-card-proof";
import { isLivingCardAsset } from "./living-card-types";
import type { PortableCardAsset } from "./portable-card";

/** Inspect only the origin, current and immediate predecessor of the held card.
 * Its permanent battle vitality and the adventure fatigue meter are distinct.
 */
export function wildsCardMilestones(asset: PortableCardAsset) {
  if (!isLivingCardAsset(asset)) return null;
  const revision = currentRevision(asset);
  const life = revision.growth.life;
  if (life?.retired) return null;
  const first = asset.manifest.revisions[0];

  const memory = growthMoment(asset);
  const changed = first && (first.stage !== revision.stage || first.ascensionRank !== revision.ascensionRank);
  const campGain = memory?.kind === "rested" ? memory.delta : 0;
  const moment = memory && memory.kind !== "battle" ? memory.kind : null;
  if (!life && !changed) return null;
  return {
    moment, memory,
    digest: revision.digest,
    previous: revision.previousRevisionDigest,
    origin: changed ? first : null,
    stage: revision.stage,
    rank: revision.ascensionRank,
    life,
    campGain
  };
}

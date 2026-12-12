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
  const prior = asset.manifest.revisions[asset.manifest.currentRevision - 1];
  const previousLife = prior?.growth.life;
  const delta = life && previousLife && life.maxVitality === previousLife.maxVitality
    ? life.vitality - previousLife.vitality : 0;
  const changed = first && (first.stage !== revision.stage || first.ascensionRank !== revision.ascensionRank);
  const event = life?.eventIds.at(-1);
  const campGain = delta > 0 && revision.reason.kind === "life" && event?.startsWith("camp-recovery:") ? delta : 0;
  const moment = revision.reason.kind === "stage" || revision.reason.kind === "ascension"
    ? "evolved" : campGain ? "rested" : null;
  if (!life && !changed) return null;
  return {
    moment,
    digest: revision.digest,
    previous: revision.previousRevisionDigest,
    origin: changed ? first : null,
    stage: revision.stage,
    rank: revision.ascensionRank,
    life,
    campGain
  };
}

import {currentCreatureHistoryProjection} from "./living-card-proof";
import {isLivingCardAsset} from "./living-card-types";
import type {PortableCardAsset} from "./portable-card";
import {wildsFaceUnit} from "./wilds-face-motion";

// These are display values only. Never award a bond, injury or recovery here.
export function creatureJourney(asset: PortableCardAsset) {
  if (!isLivingCardAsset(asset)) return;
  const {growth, condition} = currentCreatureHistoryProjection(asset);
  const life = growth.life;
  if (life?.retired || condition.life === "dead") return;
  // Birth stats aren't shared memories. Count only earned moments.
  let bond = 0;
  for (const id of growth.eventIds) {
    if (id.startsWith("bond_moment:") || id.startsWith("active_travel:")) bond++;
    if (bond === 63) break;
  }
  const injury = condition.injuries.at(-1);
  const vitalityLost = life && life.maxVitality > 0 ? Math.max(0, 1 - life.vitality / life.maxVitality) : 0;
  const damage = Math.max(vitalityLost, (injury?.severity ?? 0) / 4);
  const scar = life?.injuries.at(-1) ?? injury?.id ?? life?.repairedScars.at(-1);
  const mending = Boolean(life?.repairedScars.length && !life.injuries.length && !injury);
  if (!damage && !scar && !bond) return;
  // Keep a healing line on the exact same side and angle as the original mark.
  const seed = asset.id + (scar ?? "");
  return {
    bond, damage, mending,
    side: wildsFaceUnit(seed, 32) < .5 ? -1 : 1,
    bondSide: wildsFaceUnit(asset.id, 41) < .5 ? -1 : 1,
    angle: Math.round(wildsFaceUnit(seed, 57) * 45 - 22),
    warmth: Math.min(1, Math.log2(1 + bond) / 6)
  };
}

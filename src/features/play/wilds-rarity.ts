import type { CreatureRarity, CreatureFoil } from "./creature-catalog";
import { sha256PortableBasis, type PortableCardAsset } from "./portable-card";

export const rarityScale = 1_000_000;
const high = { uncommon: 20_000, rare: 1_000, mythic: 10, eternal: 1 };
export const wildsOdds = Object.freeze({
  trail: rarityScale - high.uncommon - high.rare - high.mythic - high.eternal, ...high
});
export const wildsTiers = Object.freeze(Object.keys(wildsOdds) as CreatureRarity[]);
export const oddsLabel = (rarity:CreatureRarity) => rarity === "trail"
  ? (wildsOdds.trail / 10000).toFixed(4) + "%"
  : "1 in " + (rarityScale / wildsOdds[rarity]).toLocaleString("en-US");

export function cardOrigin(asset:PortableCardAsset) {
  const m = asset.manifest;
  if (m.lineage.evolvedAt || ("birth" in m && m.birth.formId !== m.formId)) return "Evolved";
  if (m.lineage.parentAssetIds || ("birth" in m && m.birth.kind === "fusion")) return "Fusion";
  if (m.encounterId.startsWith("starter")) return "Starter";
  if (m.encounterId.startsWith("hotspot:")) return "Wild";
  return "Collected";
}

// A band is never redistributed to another premium tier. Unavailable
// habitat bands revert to Trail. Each million-ticket interval is disjoint.
export function tierAt(ticket:number):CreatureRarity {
  if (!Number.isInteger(ticket) || ticket < 0 || ticket >= rarityScale) throw Error("Invalid rarity ticket");
  let end = 0;
  for (const tier of wildsTiers) {
    end += wildsOdds[tier];
    if (ticket < end) return tier;
  }
  throw Error("Invalid rarity table");
}

// Rejection sampling avoids the extra mass from 2^32 modulo the table size.
export function rarityTicket(domain:"wild"|"evolution"|"starter",...parts:string[]) {
  const limit = Math.floor(0x100000000 / rarityScale) * rarityScale;
  const basis = JSON.stringify(["wildz.rarity.v1",domain,...parts]);
  for (let round=0;;round++) {
    const digest = sha256PortableBasis(round ? basis+"#"+round : basis);
    for (let start=7;start<71;start+=8) {
      const value = parseInt(digest.slice(start,start+8),16);
      if (value < limit) return value % rarityScale;
    }
  }
}

export type CardFinish = Readonly<{rarity:CreatureRarity;foil:CreatureFoil}>;

import { currentCreatureHistoryProjection } from "../play/living-card-proof";
import { isLivingCardAsset } from "../play/living-card-types";
import type { PortableCardAsset } from "../play/portable-card";
import type { HearttreeReceipt } from "../play/hearttree/receipt";
import type { WildsRaidReceipt } from "../play/wilds-raid-history";

export type ProfileBattleHistory = {
  assets: readonly PortableCardAsset[];
  raidEvents?: readonly WildsRaidReceipt[];
  hearttreeReceipts?: readonly HearttreeReceipt[];
};

/** Read the owner's admitted inventory and gameplay history. Public readers can
 * also recover the card portion from an older complete verified Vault delivery. */
export function profileBattleRecord({ assets, raidEvents, hearttreeReceipts }: ProfileBattleHistory) {
  let wins = 0, losses = 0;
  const cards = new Set<string>();
  const settlements = new Set<string>();
  const receipts = new Set<string>();
  for (const card of assets) {
    if (!isLivingCardAsset(card) || cards.has(card.id)) continue;
    cards.add(card.id);
    const { record, growth } = currentCreatureHistoryProjection(card);
    wins += record.wins;
    losses += record.losses;

    // Arena writes the same settlement to every surviving teammate. Only
    // discount the counter that advanced at that revision, never later heals,
    // transformations or an earlier battle carried through the same history.
    if (growth.life?.eventIds.some(id => id.startsWith("arena-settlement:"))) {
      const { revisions } = card.manifest;
      for (const [index, revision] of revisions.entries()) {
        const life = revision.growth.life;
        const id = life?.eventIds.at(-1);
        if (!life || !id?.startsWith("arena-settlement:")) continue;
        const before = revisions[index - 1]?.growth.life;
        if (before?.eventIds.at(-1) === id) continue;
        if (settlements.has(id)) {
          if (life.victories > (before?.victories ?? 0)) wins--;
          if (life.losses > (before?.losses ?? 0)) losses--;
        }
        settlements.add(id);
      }
    }

    // A terminal defeat seals a receipt instead of incrementing life. An
    // Arena sacrifice on a winning team shares the survivors' victory above.
    const final = growth.life?.retirement;
    if (final?.teamOutcome === "defeat" && !receipts.has(final.matchReceiptDigest)) {
      receipts.add(final.matchReceiptDigest);
      losses++;
    }
  }

  for (const receipt of hearttreeReceipts ?? []) {
    if (receipts.has(receipt.digest)) continue;
    receipts.add(receipt.digest);
    if (receipt.consequences.outcome === "completed") wins++;
    if (receipt.consequences.outcome === "squad-defeated") losses++;
  }
  const victories = new Set<string>();
  for (const event of raidEvents ?? []) {
    if (event.result === "victory") victories.add(event.sourceEventId);
  }
  return { wins: wins + victories.size, losses };
}

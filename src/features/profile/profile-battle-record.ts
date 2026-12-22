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

export type BattleOutcome = "wins" | "losses";
export type BattleProof = {
  outcome: BattleOutcome;
  title: string;
  companion?: string;
  at: string;
  digest: string;
  receipt?: string;
  event?: string;
  revision?: number;
  pulse?: string;
};

/** Read the owner's admitted inventory and gameplay history. Public readers can
 * also recover the card portion from an older complete verified Vault delivery. */
export function profileBattleRecord({ assets, raidEvents, hearttreeReceipts }: ProfileBattleHistory, show?: (proof: BattleProof) => void) {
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
    let remainingWins = record.wins, remainingLosses = record.losses;
    if (show || growth.life?.eventIds.some(id => id.startsWith("arena-settlement:"))) {
      const { revisions } = card.manifest;
      for (const [index, revision] of revisions.entries()) {
        const life = revision.growth.life;
        const id = life?.eventIds.at(-1);
        if (!life || !id) continue;
        const before = revisions[index - 1]?.growth.life;
        if (before?.eventIds.at(-1) === id) continue;
        const win = life.victories > (before?.victories ?? 0);
        const loss = life.losses > (before?.losses ?? 0);
        const arena = id.startsWith("arena-settlement:");
        const duplicate = arena && settlements.has(id);
        if (arena) settlements.add(id);
        if (duplicate) {
          if (win) wins--;
          if (loss) losses--;
        }
        if (!show || (!arena && !id.startsWith("wild-battle:"))) continue;
        const outcome = win && remainingWins > 0 ? "wins" : loss && remainingLosses > 0 ? "losses" : null;
        if (!outcome) continue;
        if (outcome === "wins") remainingWins--;
        else remainingLosses--;
        if (!duplicate) show({
          outcome, companion: card.manifest.name, title: arena ? "Mortal Arena" : "Wild encounter",
          at: revision.sealedAt, revision: revision.revision, pulse: revision.kaiPulse,
          digest: revision.digest, event: id, receipt: arena ? undefined : id.slice("wild-battle:".length)
        });
      }
    }

    // Some histories carry an admitted result directly instead of a life revision.
    // An aggregate checkpoint alone cannot tell us which battle was played.
    if (show && (remainingWins || remainingLosses)) {
      for (const event of card.manifest.history?.events ?? []) {
        for (const effect of event.effects) {
          if (effect.kind !== "record") continue;
          const outcome = effect.counters.wins === 1 && remainingWins > 0 ? "wins"
            : effect.counters.losses === 1 && remainingLosses > 0 ? "losses" : null;
          if (!outcome) continue;
          if (outcome === "wins") remainingWins--;
          else remainingLosses--;
          show({ outcome, title: "Battle history", companion: card.manifest.name,
            at: event.occurredAt, digest: event.digest, receipt: event.evidence.receiptDigest, event: event.eventId });
        }
      }
    }

    // A terminal defeat seals a receipt instead of incrementing life. An
    // Arena sacrifice on a winning team shares the survivors' victory above.
    const final = growth.life?.retirement;
    if (final?.teamOutcome === "defeat" && !receipts.has(final.matchReceiptDigest)) {
      receipts.add(final.matchReceiptDigest);
      losses++;
      show?.({ outcome: "losses", title: final.cause === "hearttree-mortal-death" ? "Hearttree"
        : final.cause === "mortal-arena-zero-vitality" ? "Mortal Arena" : "Wild encounter",
        companion: card.manifest.name, at: final.retiredAt, digest: final.sealDigest, receipt: final.matchReceiptDigest });
    }
  }

  for (const receipt of hearttreeReceipts ?? []) {
    if (receipts.has(receipt.digest)) continue;
    receipts.add(receipt.digest);
    const outcome = receipt.consequences.outcome === "completed" ? "wins"
      : receipt.consequences.outcome === "squad-defeated" ? "losses" : null;
    if (!outcome) continue;
    if (outcome === "wins") wins++;
    else losses++;
    show?.({ outcome, title: "Hearttree", at: receipt.createdAt, digest: receipt.digest });
  }
  const victories = new Set<string>();
  for (const event of raidEvents ?? []) {
    if (event.result !== "victory" || victories.has(event.sourceEventId)) continue;
    victories.add(event.sourceEventId);
    show?.({ outcome: "wins", title: "Raid · " + event.familyId.replaceAll("-", " "),
      at: event.occurredAt, digest: event.receiptDigest, event: event.sourceEventId });
  }
  return { wins: wins + victories.size, losses };
}

import type { PublicWildzCard } from "../../features/profile/public-profile";
import { applyEffects } from "../../features/play/creature-history";
import type { CreatureHistoryProjection } from "../../features/play/creature-history-types";
import { isLivingCardAsset } from "../../features/play/living-card-types";
import { verifyAnyWildsCard, type PortableCardAsset } from "../../features/play/portable-card";

/** Display only. A collector publication can advance after the signed gallery.
 * Read the carried history without changing the current card or its custody.
 * Publication time only locates a possible boundary. The full card verifier
 * must reproduce the exact digest pinned by the gallery. */
export function verifiedProfileCard(
  row: PublicWildzCard, publishedAt: string, source: PortableCardAsset
) {
  if (source.id !== row.id || !verifyAnyWildsCard(source).ok) return null;
  const asset = source.manifest.name === row.name ? profileCardAtPublication(row, publishedAt, source) : null;
  return { asset, artworkAsset: asset ?? source };
}

function profileCardAtPublication(
  row: PublicWildzCard, publishedAt: string, source: PortableCardAsset
): PortableCardAsset | null {
  if (source.proof.digest === row.proofDigest) return source;
  if (!isLivingCardAsset(source) || !source.manifest.history) return null;
  const { history, revisions } = source.manifest;
  const { events } = history;
  const revision = revisions.at(-1);
  if (!revision) return null;
  const checkpoint = events.findIndex(event => event.eventId === `living-revision:${revision.digest}`);
  const cutoff = Date.parse(publishedAt);
  let published = events.length - 1;
  while (published >= 0 && !(Date.parse(events[published]!.occurredAt) <= cutoff)) published--;
  // Only replay through the two publication boundaries, never re-verify every
  // event as a separate card. A later evolution can't be used for an older form.
  const start = checkpoint < 0 && revision.revision === 0 ? 0 : checkpoint;
  if (start < 0 || start >= events.length - 1) return null;
  const last = published < events.length - 1 ? Math.max(start, published) : start;
  let projection: CreatureHistoryProjection | null = null;
  for (let i = 0; i <= last; i++) {
    const event = events[i]!;
    projection = applyEffects(projection, event.effects, event);
    if (i !== start && i !== published) continue;
    if (projection.livingRevisionDigest !== revision.digest) continue;
    const prefix = { ...history, events: events.slice(0, i + 1), headDigest: event.digest,
      projection, projectionDigest: event.resultingProjectionDigest };
    const card = { ...source, manifest: { ...source.manifest, history: prefix },
      proof: { ...source.proof, sealedAt: event.occurredAt, digest: row.proofDigest } };
    if (verifyAnyWildsCard(card).ok) return card;
  }
  return null;
}

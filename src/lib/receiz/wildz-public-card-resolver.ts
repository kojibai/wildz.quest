import "server-only";
import { publicCardReader } from "./wildz-public-card-reader";
import { readWildzMarketCollection } from "./wildz-market-collection-reader";
import { sameWildzPlayerCoordinate } from "./wildz-player-coordinate";
import { WILDZ_PRODUCT } from "../wildz/product";

import { createPublicWildsCardRecord, parsePublicCardParam, type PublicWildsCardRecord } from "@/features/play/public-card-record";
import { verifyAnyWildsCard, type PortableCardAsset } from "@/features/play/portable-card";
import { createReceizCommerceAdapter } from "./adapter";
import { resolveSdkPublicWildzCard, resolveSdkPublicWildzCardRecord, resolveSdkPublicWildzCardArtwork } from "./wildz-market-public-card";
import { createReceizWildzPublicRepository } from "./wildz-public-repository";

/** Artwork-only output. Recover verified immutable artwork after the scoped
 * lookup; canonical artwork does not establish a collector's ownership. */
export async function resolvePublicWildsCardArtwork(rawAssetId: string, requestOrigin: string, profileHandle?: string) {
  const {assetId} = parsePublicCardParam(rawAssetId);
  if (profileHandle) {
    const scoped = await resolveSdkPublicWildzCardArtwork(assetId, {adapter: publicCardReader(), requestOrigin, profileHandle});
    if (scoped) return scoped;
  }
  return (await resolvePublicWildsCardRecord(assetId, requestOrigin))?.asset ?? null;
}

// Older QR codes carry just the immutable ID. The signed gallery can carry
// the entire card, or locate its independently signed collector publication.
// A directory title, claim or digest alone is never a card.
async function recoverMarketCard(assetId: string, adapter: ReturnType<typeof createReceizCommerceAdapter>,
  transport: Parameters<typeof resolveSdkPublicWildzCardRecord>[1]["adapter"]) {
  const { cards, profiles } = await readWildzMarketCollection(adapter.client, assetId);
  const entry = cards.find(card => card.assetId === assetId);
  if (!entry) return null;
  const handle = entry.ownerHandle || entry.artworkOwnerHandle;
  if (!handle) return null;
  if (entry.asset) {
    const source = profiles.find(profile => sameWildzPlayerCoordinate(profile.handle, handle)
      && profile.profile.vault.some(row => row.id === assetId && row.proofDigest === entry.proofDigest));
    if (!source || entry.asset.id !== assetId || entry.asset.proof.digest !== entry.proofDigest) return null;
    return createPublicWildsCardRecord(entry.asset, WILDZ_PRODUCT.origin, source.publishedAt);
  }
  const scoped = await resolveSdkPublicWildzCardRecord(assetId, {
    adapter: transport, requestOrigin: WILDZ_PRODUCT.origin, profileHandle: handle
  });
  return scoped?.asset.proof.digest === entry.proofDigest ? scoped : null;
}

export async function resolvePublicWildsCardRecord(
  rawAssetId: string,
  requestOrigin: string,
  profileHandle?: string
): Promise<PublicWildsCardRecord | null> {
  const { assetId } = parsePublicCardParam(rawAssetId);
  if (profileHandle) return resolveSdkPublicWildzCardRecord(assetId, {adapter: publicCardReader(), requestOrigin, profileHandle});
  const adapter = createReceizCommerceAdapter();
  // The exact-record reader and legacy recovery can visit the same URL.
  // Reuse successful transport reads for this request only. A failed read
  // can still retry and the two readers retain their own admission rules.
  const reads = new Map<string,ReturnType<typeof adapter.readAppStateByUrl>>();
  const transport = {
    resolvePublicStore: adapter.resolvePublicStore.bind(adapter),
    readAppStateByUrl(url:string) {
      const existing = reads.get(url);
      if (existing) return existing;
      const read = adapter.readAppStateByUrl(url);
      reads.set(url,read);
      void read.catch(()=>reads.delete(url));
      return read;
    }
  };
  const exact = await resolveSdkPublicWildzCardRecord(assetId,{adapter:transport,requestOrigin,profileHandle});
  if (exact) return exact;
  // A profile-scoped registration must still confirm its own exact URL.
  // Only unscoped display reads may follow the Market directory.
  const recovered = await recoverMarketCard(assetId, adapter, transport).catch(() => null);
  if (recovered) return recovered;
  const repository = createReceizWildzPublicRepository({ adapter });
  let asset: PortableCardAsset | null = await resolveSdkPublicWildzCard(assetId, { adapter:transport, requestOrigin, profileHandle });
  let registeredAt = new Date().toISOString();
  if (asset) return createPublicWildsCardRecord(asset, requestOrigin, registeredAt);
  let repositoryFailure: unknown = null;
  try {
    const { state } = await repository.load();
    const projected = state.cards[assetId];
    if (!asset && projected && verifyAnyWildsCard(projected).ok) {
      asset = projected;
      registeredAt = state.updatedAt;
    }
  } catch (cause) {
    repositoryFailure = cause;
  }
  if (!asset || !verifyAnyWildsCard(asset).ok) {
    if (repositoryFailure) throw repositoryFailure;
    return null;
  }
  return createPublicWildsCardRecord(asset, requestOrigin, registeredAt);
}

/** Only for rendering a public gallery. Never confirm a publication, claim
 * custody or replace the independently registered card with this view. */
export async function resolveProfileDisplayRevision(
  handle: string, assetId: string, digest: string, current?: PortableCardAsset | null
) {
  const { resolvePublicWildzProfileRecord } = await import("./wildz-profile-reader");
  const gallery = await resolvePublicWildzProfileRecord(handle);
  const row = gallery?.profile.vault.find(card => card.id === assetId && card.proofDigest === digest);
  if (!gallery || !row) return null;
  const { publicWildzProfileCards } = await import("./wildz-profile-record");
  const { verifiedProfileCard } = await import("./wildz-profile-card-revision");
  const source = publicWildzProfileCards(gallery).find(card => card.id === assetId) ?? current;
  const asset = source && verifiedProfileCard(row, gallery.publishedAt, source)?.asset;
  return asset ? { asset, publishedAt: gallery.publishedAt } : null;
}

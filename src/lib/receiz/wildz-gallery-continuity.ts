import type { ReceizClient } from "@receiz/sdk";
import { readWildzMarketCollection } from "./wildz-market-collection-reader";
import { ownershipSyncProjection } from "./wildz-ownership-reconcile";
import { sameWildzPlayerCoordinate } from "./wildz-player-coordinate";
import { publicWildzProfileCards } from "./wildz-profile-record";
import { parseWildzSignedUploadOwnershipClaim, verifiedWildzUploadOwnershipProjection, wildzUploadCardRootDigest,
  type WildzSignedUploadOwnershipClaim } from "./wildz-upload-ownership";

type Collection = Awaited<ReturnType<typeof readWildzMarketCollection>>;

// Keep only public routing data. Never copy the directory's cards, portraits,
// packets or private bearer files into a second cache.
export function indexWildzGalleryContinuity({profiles,cards,ownershipRecords,nativeRecords}: Collection) {
  const placements = new Map<string,Map<string,string>>();
  const claims = new Map<string,WildzSignedUploadOwnershipClaim[]>();
  const locations = new Map<string,Set<string>>();
  const byId = new Map(cards.filter(card=>card.ownerHandle && card.claimHead).map(card=>[card.assetId,card]));
  const heads = new Map<string,string>();
  const witnessed = new Set(nativeRecords.map(row=>ownershipSyncProjection(row)).filter(Boolean)
    .map(row=>JSON.stringify(row)));
  for (const raw of ownershipRecords) {
    const claim = verifiedWildzUploadOwnershipProjection(raw);
    if (!claim) continue;
    const signed = raw as WildzSignedUploadOwnershipClaim;
    const rows = claims.get(claim.assetId) ?? [];
    rows.push(signed);
    claims.set(claim.assetId,rows);
  }
  // A bare routing row cannot suppress a gallery entry. Require the winning
  // gallery to carry the corresponding active claim, not just a history row.
  for (const record of profiles) {
    for (const entry of record.profile.vault) {
      const handles = locations.get(entry.id) ?? new Set<string>();
      handles.add(record.handle);
      locations.set(entry.id,handles);
    }
    const signatures = new Set<string>();
    for (const raw of record.ownershipClaims ?? []) {
      const upload = parseWildzSignedUploadOwnershipClaim(raw);
      if (upload) {
        if (upload.claim.keyId === record.publisherKeyId) signatures.add(upload.proof.signatureB64Url);
        continue;
      }
      const native = ownershipSyncProjection(raw);
      if (!native || !witnessed.has(JSON.stringify(native))) continue;
      const winner = byId.get(native.assetId);
      if (winner?.claimHead === native.headReference && sameWildzPlayerCoordinate(record.handle,winner.ownerHandle))
        heads.set(native.assetId,native.headReference);
    }
    for (const entry of record.profile.vault) {
      const winner = byId.get(entry.id);
      if (!winner || !sameWildzPlayerCoordinate(record.handle,winner.ownerHandle)) continue;
      for (const signed of claims.get(entry.id) ?? []) {
        const claim = verifiedWildzUploadOwnershipProjection(signed)!;
        if (claim.headReference === winner.claimHead && signatures.has(signed.proof.signatureB64Url))
          heads.set(entry.id,claim.headReference);
      }
    }
  }
  for (const record of profiles) {
    let roots: Map<string,string> | undefined;
    for (const entry of record.profile.vault) {
      const winner = byId.get(entry.id);
      if (!winner || heads.get(entry.id) !== winner.claimHead || sameWildzPlayerCoordinate(record.handle,winner.ownerHandle)) continue;
      if (entry.proofDigest !== winner.proofDigest) {
        const root = winner.asset ? wildzUploadCardRootDigest(winner.asset) :
          claims.get(entry.id)?.find(row=>verifiedWildzUploadOwnershipProjection(row)?.headReference===winner.claimHead)?.claim.cardRootDigest;
        if (!root) continue;
        roots ??= new Map(publicWildzProfileCards(record).map(card=>[card.id,wildzUploadCardRootDigest(card)]));
        if ((roots.get(entry.id) ?? record.vaultCardRoots?.[entry.id]) !== root) continue;
      }
      const stale = placements.get(record.handle) ?? new Map<string,string>();
      stale.set(entry.id,entry.proofDigest);
      placements.set(record.handle,stale);
    }
  }
  return {placements,claims,locations};
}

type Directory = ReturnType<typeof indexWildzGalleryContinuity>;
export function gallerySourcesForRestore(directory: Directory, owner: string, assetIds: readonly string[]) {
  const candidates = assetIds.filter(id => [...directory.locations.get(id) ?? []]
    .some(handle=>!sameWildzPlayerCoordinate(handle,owner)));
  const uploads = assetIds.flatMap(id=>directory.claims.get(id) ?? [])
    .filter(row=>!sameWildzPlayerCoordinate(row.claim.ownerReceizId,owner));
  return {status:"ready",owner,candidates,uploads};
}

// Only coalesce concurrent reads of the same public gallery. Never carry
// forward a placement from before a completed transfer or cache a session.
const reading = new Map<string,Promise<Directory>>();
export function readWildzGalleryContinuity(sdk: Pick<ReceizClient,"appState">, scope: {owner:string} | {assetIds:readonly string[]}) {
  const read = () => readWildzMarketCollection(sdk, undefined, scope).then(indexWildzGalleryContinuity);
  if ("assetIds" in scope) return read();
  const previous = reading.get(scope.owner);
  if (previous) return previous;
  const pending = read().finally(()=>reading.delete(scope.owner));
  reading.set(scope.owner,pending);
  return pending;
}

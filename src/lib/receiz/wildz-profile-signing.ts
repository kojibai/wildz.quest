import {parseWildzSignedUploadOwnershipClaim} from "./wildz-upload-ownership";
import { createReceizClient, type JsonObject, type ReceizKeyFile } from "@receiz/sdk";
import type { PortableCardAsset } from "../../features/play/portable-card";
import { canonicalWildzProfilePath, type PublicWildzProfile } from "../../features/profile/public-profile";
import { createPublicWildzProfileRecord, verifiedWildzProfileCards } from "./wildz-profile-record";
import { WILDZ_PRODUCT } from "../wildz/product";
import { parseWildzPlayerCoordinate, sameWildzPlayerCoordinate } from "./wildz-player-coordinate";
import type { WildzIdentitySession } from "./wildz-identity-repository";
import {wildzMarketCollectionInput} from './wildz-market-collection';
import {createWildzProfileVaultPacket} from '../../features/profile/profile-vault-packet';
import { WILDZ_PROFILE_INITIAL_CARDS } from '../../features/profile/profile-viewport';

export type WildzProfileSigningInput = {
  profile: PublicWildzProfile;
  assets?: readonly PortableCardAsset[];
  session: WildzIdentitySession;
  keyFile: ReceizKeyFile;
  occurredAt?: string;
  publishMarketCollection?: boolean;
  ownershipClaims?: readonly unknown[];
  ownershipHistory?: readonly unknown[];
};

/** Pure SDK signing work; the browser runs verification, hashing and JSON in a worker. */
export async function signWildzProfilePublication(input: WildzProfileSigningInput, admittedCards = false) {
  const { session, keyFile } = input;
  // Disposable local identities from prepare-gameplay-soak must never
  // sign a public profile or its companion Market publication.
  const fixture = /^pressure-test(?:-([1-8]))?$/.exec(keyFile.owner.uid ?? "");
  if (fixture && keyFile.owner.username === "keeper" + (fixture[1] ?? "")) {
    throw new Error("wildz_local_fixture_publication_disabled");
  }
  const owner = parseWildzPlayerCoordinate(input.profile.username);
  if (session.localAuthority !== "verified") throw new Error("wildz_profile_identity_seal_required");
  if (!owner || !sameWildzPlayerCoordinate(owner.actorId, session.actorId)
    || keyFile.keyId !== session.keyId
    || (session.remoteStatus !== "connected" && !sameWildzPlayerCoordinate(keyFile.owner.username ?? "", owner.actorId))) {
    throw new Error("wildz_public_profile_owner_mismatch");
  }
  if (!keyFile.crypto.privateKeyPkcs8B64u && keyFile.crypto.privateKeyPkcs8CiphertextB64u.length) throw new Error("wildz_profile_identity_unlock_required");
  const record = createPublicWildzProfileRecord(input.profile as unknown as Record<string, unknown>, `${WILDZ_PRODUCT.origin}${canonicalWildzProfilePath(input.profile.username)}`, input.occurredAt);
  if (input.assets !== undefined) {
    const assetsById = new Map(input.assets.map(asset => [asset.id, asset]));
    const gallery = record.profile.vault.map(entry => {
      const asset = assetsById.get(entry.id);
      if (!asset || asset.proof.digest !== entry.proofDigest) throw new Error("wildz_public_profile_card_unverified");
      return asset;
    });
    // Keep the same complete public collection in one compact delivery. Full
    // standalone publications remain independent; rendering never waits on them.
    if (!admittedCards) verifiedWildzProfileCards(record.profile, gallery);
    const packet = createWildzProfileVaultPacket(gallery);
    if (packet) record.vaultPacket = packet;
    // An oversized Vault still travels by reference. Carry the exact first
    // row in the same signed publication so the independent card publisher
    // can catch up without splitting the artwork and valuation revisions.
    else if (gallery.length) record.vaultPreview = gallery.length > WILDZ_PROFILE_INITIAL_CARDS
      ? createWildzProfileVaultPacket(gallery.slice(0, WILDZ_PROFILE_INITIAL_CARDS)) : null;
    record.vaultDeliveryVersion = 1;
  }
  record.publisherKeyId = session.keyId;
  if (input.ownershipClaims?.length) {
    record.ownershipClaims = input.ownershipClaims;
    record.vaultCardRoots = Object.fromEntries(input.ownershipClaims.flatMap(row => {
      const signed = parseWildzSignedUploadOwnershipClaim(row);
      return signed ? [[signed.claim.assetId, signed.claim.cardRootDigest]] : [];
    }));
  }
  if (input.ownershipHistory?.length) record.ownershipHistory = input.ownershipHistory;
  const signedPublication = await createReceizClient().publicStore.signPublish({
    tenantHost: WILDZ_PRODUCT.domain, merchantReceizId: owner.profileHandle,
    title: `${record.profile.displayName} on Wildz`, sourceUrl: record.sourceUrl,
    namespace: `wildz-profile:${record.handle.slice(1)}`, projectionState: "published",
    platform: WILDZ_PRODUCT.name, storeStateRecord: record as unknown as JsonObject, keyFile
  });
  const marketCollectionPublication = input.publishMarketCollection
    ? await createReceizClient().publicStore.signPublish({...wildzMarketCollectionInput(record),keyFile})
    : undefined;
  return { profile: record.profile, body: JSON.stringify({ profile: record.profile, signedPublication, ...(marketCollectionPublication?{marketCollectionPublication}:{}) }) };
}

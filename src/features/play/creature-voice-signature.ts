import { sha256PortableBasis, type PortableCardAsset } from "./portable-card";

// The Vault and the walking companion have one immutable acoustic identity.
export function creatureVoiceSignature(asset: PortableCardAsset) {
  return `expression:${sha256PortableBasis(`${asset.id}:${asset.manifest.variant.traits.visualFingerprint}`).slice(7, 23)}`;
}

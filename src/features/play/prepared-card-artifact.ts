import { isAdmittedWildsCard } from "./admitted-inventory";
import {
  canonicalPortableCardJson,
  sha256PortableBasis,
  type PortableCardAsset
} from "./portable-card";

export type PreparedCardArtifact = {
  bytes: Uint8Array;
  filename: string;
  fingerprint: string;
  mimeType: string;
};

// Preparation and export compare the complete card. Only the same
// immutable admitted revision can share the result across those reads.
const fingerprints = new WeakMap<PortableCardAsset, string>();
export function cardArtifactFingerprint(asset: PortableCardAsset) {
  const retained = fingerprints.get(asset);
  if (retained) return retained;
  const value = sha256PortableBasis(canonicalPortableCardJson(asset));
  if (isAdmittedWildsCard(asset)) fingerprints.set(asset, value);
  return value;
}

export function createPreparedCardArtifactCache(
  prepareArtifact: (asset: PortableCardAsset) => Promise<PreparedCardArtifact>
) {
  const prepared = new Map<string, Promise<PreparedCardArtifact>>();

  return {
    prepare(asset: PortableCardAsset) {
      const fingerprint = cardArtifactFingerprint(asset);
      const existing = prepared.get(fingerprint);
      if (existing) return existing;

      prepared.clear();
      const pending = prepareArtifact(asset).then((artifact) => {
        if (artifact.fingerprint !== fingerprint) throw new Error("wilds_prepared_card_fingerprint_mismatch");
        return artifact;
      }).catch((cause) => {
        prepared.delete(fingerprint);
        throw cause;
      });
      prepared.set(fingerprint, pending);
      return pending;
    },
    peek(asset: PortableCardAsset) {
      return prepared.get(cardArtifactFingerprint(asset));
    },
    clear() {
      prepared.clear();
    }
  };
}

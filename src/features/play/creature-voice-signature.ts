import { deriveBirthGenome, genomeDigest } from "./heartbound-genome";
import { isLivingCardAsset } from "./living-card-types";
import { sha256PortableBasis, type PortableCardAsset } from "./portable-card";

// The Vault and the walking companion have one immutable acoustic identity.
export function creatureVoiceSignature(asset: PortableCardAsset) {
  return `expression:${sha256PortableBasis(`${asset.id}:${asset.manifest.variant.traits.visualFingerprint}`).slice(7, 23)}`;
}

// The original signature stays in proof and in the phrase cache. Apply the
// birth genome to the playback copy so even shared recordings retain the
// individual creature's resonance across growth, transfers and calls.
export function creatureVoiceResonance(asset: PortableCardAsset) {
  const birth = isLivingCardAsset(asset) ? asset.manifest.revisions[0]?.genomeDigest
    : genomeDigest(deriveBirthGenome({
        formId:asset.manifest.formId, proofDigest:asset.proof.digest, variant:asset.manifest.variant.traits
      }));
  if (!birth) return;
  const key = sha256PortableBasis(birth + ":" + creatureVoiceSignature(asset)).slice(7);
  const unit = (i:number) => parseInt(key.slice(i,i+8),16) / 0xffffffff;
  return {
    cents: (unit(0) - .5) * 94,
    warmthHz: 380 + unit(8) * 670,
    warmthDb: .7 + unit(16) * 1.6,
    brightness: .88 + unit(24) * .24,
    focus: .55 + unit(32) * .65,
    air: (unit(40) - .5) * 2.4
  };
}

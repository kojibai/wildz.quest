import { canOperateWildzCrewCard, type WildzCrewCustody } from "../../lib/receiz/wildz-artifact-codec";
import { creatureForm } from "./creature-catalog";
import { applyGrowthEvent, growthReferences } from "./growth-engine";
import { deriveFusionGenome, validateGenome } from "./heartbound-genome";
import { admitLegacyCard, appendLivingCardRevision, currentCreatureHistoryProjection, currentLivingGenome, currentRevision, verifyLivingCard } from "./living-card-proof";
import { isLivingCardAsset, type LivingCardAsset } from "./living-card-types";
import { canonicalPortableCardJson, sealDiscoveredCard, sha256PortableBasis, verifyAnyWildsCard, type PortableCardAsset } from "./portable-card";
import type { FusionInheritance } from "./card-fusion";
import { discoverLivingCreature } from "./living-taxonomy";
import { deriveKaiKlokMoment } from "./kai-klok-moment";
import { isWildsTrailResourceBalance } from "./wilds-trail-resources";
import { isAdmittedWildsCard } from "./admitted-inventory";
import { pinPlainProofData } from "./immutable-proof-data";

const RECOVERY_MS = 24 * 60 * 60 * 1000;

export type LivingLineageInput = {
  ownerReceizId?: string;
  crewCustody?: WildzCrewCustody | null;
  parentA: PortableCardAsset;
  parentB: PortableCardAsset;
  inheritance: FusionInheritance;
  sparkId: string;
  kaiPulse: string;
  createdAt: string;
  fusionSparks: number;
  recovery: Record<string, string>;
};

/** A parent's birth owner stays sealed. A received parent needs the same
 * source admission as Crew, including after it gains a parenthood revision. */
export function canParentInWildzCrew(card: PortableCardAsset, owner: string, custody?: WildzCrewCustody | null) {
  return Boolean(owner) && (card.manifest.ownerReceizId === owner || canOperateWildzCrewCard(card, owner, custody));
}

export function lineageEligibility(input: LivingLineageInput) {
  const reasons: string[] = [];
  if (!verifyAnyWildsCard(input.parentA).ok || !verifyAnyWildsCard(input.parentB).ok) reasons.push("parent_proof_invalid");
  if (input.parentA.id === input.parentB.id) reasons.push("distinct_parents_required");
  const owner = input.ownerReceizId ?? input.parentA.manifest.ownerReceizId;
  if (!canParentInWildzCrew(input.parentA, owner, input.crewCustody)
      || !canParentInWildzCrew(input.parentB, owner, input.crewCustody)) reasons.push("same_owner_required");
  if (!Number.isFinite(Date.parse(input.createdAt)) || !input.kaiPulse.trim()) reasons.push("lineage_time_invalid");
  if (!input.sparkId.trim() || !isWildsTrailResourceBalance(input.fusionSparks) || input.fusionSparks < 1) reasons.push("fusion_spark_required");
  const at = Date.parse(input.createdAt);
  const active = [input.recovery[input.parentA.id], input.recovery[input.parentB.id]]
    .filter((value): value is string => Boolean(value))
    .map(Date.parse)
    .filter((value) => Number.isFinite(value) && value > at);
  if (active.length) reasons.push("parent_recovery_active");
  return { ok: reasons.length === 0, owner, reasons, availableAt: active.length ? new Date(Math.max(...active)).toISOString() : null };
}

function livingParent(asset: PortableCardAsset, at: string) {
  return isLivingCardAsset(asset) ? asset : admitLegacyCard(asset, at);
}

function parenthoodRevision(parent: LivingCardAsset, childId: string, eventId: string, createdAt: string, kaiPulse: string) {
  const prior = currentRevision(parent);
  const growth = applyGrowthEvent(currentCreatureHistoryProjection(parent).growth, {
    eventId: `descendant_milestone:${eventId}`,
    kind: "descendant_milestone",
    path: "legacy",
    amount: 8,
    occurredAt: createdAt,
    achievementId: prior.childEventIds.length ? undefined : "first_verified_child"
  });
  return appendLivingCardRevision({
    asset: parent,
    lineageChildAssetId: childId,
    revision: {
      sealedAt: createdAt,
      kaiPulse,
      reason: { kind: "parenthood", label: `Verified lineage child ${childId} joined this living history` },
      stage: prior.stage,
      ascensionRank: prior.ascensionRank,
      formId: prior.formId,
      growth: growthReferences(growth),
      qualifyingAchievementIds: ["verified_parenthood"],
      consumedCatalystId: null,
      genomeDelta: {},
      stats: { ...prior.stats },
      abilityNames: prior.abilityNames,
      title: prior.title,
      childEventIds: Array.from(new Set([...prior.childEventIds, eventId]))
    }
  });
}

export function createLivingChildTransaction(input: LivingLineageInput) {
  const eligibility = lineageEligibility(input);
  if (!eligibility.ok) throw new Error(`wilds_lineage_ineligible:${eligibility.reasons.join(",")}`);
  const parentA = livingParent(input.parentA, input.createdAt);
  const parentB = livingParent(input.parentB, input.createdAt);
  const ordered = [parentA, parentB].sort((a, b) => currentRevision(a).digest.localeCompare(currentRevision(b).digest));
  const eventBasis = {
    parentDigests: ordered.map((parent) => currentRevision(parent).digest),
    inheritance: input.inheritance,
    sparkId: input.sparkId,
    kaiPulse: input.kaiPulse,
    createdAt: input.createdAt
  };
  const eventDigest = sha256PortableBasis(canonicalPortableCardJson(eventBasis));
  const eventId = `lineage:${eventDigest.slice(7, 39)}`;
  const inherited = input.inheritance === "parent_b" ? parentB : input.inheritance === "parent_a" ? parentA : ordered[0]!;
  const baseForm = creatureForm(`${inherited.manifest.familyId}-1`);
  if (!baseForm) throw new Error("wilds_lineage_base_form_missing");
  const parentGenomeA = currentLivingGenome(ordered[0]!);
  const parentGenomeB = currentLivingGenome(ordered[1]!);
  const parentAssetIds = [ordered[0]!.id, ordered[1]!.id] as const;
  const encounterId = `fusion:${eventDigest.slice(7, 39)}`;
  const childIdentity = discoverLivingCreature({
    encounterId,
    form: baseForm,
    discoveredAt: input.createdAt,
    location: { x: 0, z: 0 },
    ownerScope: eligibility.owner,
    moment: deriveKaiKlokMoment({ occurredAt: input.createdAt, authority: "world" })
  }, new Set([parentA.manifest.name.toLowerCase(), parentB.manifest.name.toLowerCase()]));
  const legacyChild = sealDiscoveredCard({
    identity: childIdentity,
    formId: baseForm.id,
    ownerReceizId: eligibility.owner,
    capturedAt: input.createdAt,
    battleTranscriptDigest: sha256PortableBasis(canonicalPortableCardJson(eventBasis.parentDigests)),
    lineage: { parentAssetIds }
  });
  if (legacyChild.manifest.variant.generatorVersion !== 3) throw new Error("wilds_lineage_child_birth_missing");
  const genome = deriveFusionGenome({
    parentA: parentGenomeA,
    parentB: parentGenomeB,
    emphasis: input.inheritance,
    kaiPulse: legacyChild.manifest.variant.kaiPulse,
    childVariant: legacyChild.manifest.variant.traits,
    mutationNonce: eventId
  });
  if (!validateGenome(genome).ok) throw new Error("wilds_lineage_child_genome_invalid");
  const name = legacyChild.manifest.name;
  const child = admitLegacyCard(legacyChild, input.createdAt, {
    name,
    birth: { kind: "fusion", bornAt: input.createdAt, formId: baseForm.id, legacyDigest: legacyChild.proof.digest },
    birthGenome: genome,
    lineage: {
      rootAssetId: legacyChild.id,
      rootDigest: legacyChild.proof.digest,
      previousAssetId: null,
      previousDigest: null,
      evolvedAt: null,
      parentAssetIds: [...parentAssetIds],
      parentDigests: [currentRevision(ordered[0]!).digest, currentRevision(ordered[1]!).digest],
      fusionSparkId: input.sparkId,
      childAssetIds: []
    }
  });
  const nextParentA = parenthoodRevision(parentA, child.id, eventId, input.createdAt, input.kaiPulse);
  const nextParentB = parenthoodRevision(parentB, child.id, eventId, input.createdAt, input.kaiPulse);
  // Pin the three new outputs before the atomic check so the verifier can
  // reuse its result on the next birth. Only admitted inputs are already
  // immutable. Other callers may still own mutable data shared by a revision.
  if (isAdmittedWildsCard(input.parentA) && isAdmittedWildsCard(input.parentB)) {
    pinPlainProofData(nextParentA);
    pinPlainProofData(nextParentB);
    pinPlainProofData(child);
  }
  if (!verifyLivingCard(child).ok || !verifyLivingCard(nextParentA, parentA).ok || !verifyLivingCard(nextParentB, parentB).ok) throw new Error("wilds_lineage_atomic_validation_failed");
  const recoveryUntil = new Date(Date.parse(input.createdAt) + RECOVERY_MS).toISOString();
  return { child, parentA: nextParentA, parentB: nextParentB, sparkConsumed: 1 as const, recoveryUntil, eventId };
}

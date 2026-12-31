import { applyAdventureConditionDelta, type AdventureCardCondition } from "./adventure/card-condition";
import { createWildsCreatureMandate, evaluateWildsCreatureConsent } from "./wilds-creature-mandate";
import type { workLines } from "./field-voice-lines";
import { creatureForm } from "./creature-catalog";
import { sha256PortableBasis, type PortableCardAsset } from "./portable-card";
import type { WildsResourceSource, WildsResourceWorkFamily } from "./wilds-resource-authority";
import { projectWildsCreatureWorkFamilies } from "./wilds-steward-construction";

export type WildsWorkCapabilityMeter = Readonly<{
  family: WildsVisibleWorkFamily;
  label: string;
  guidance: string;
  value: number;
  state: "ready" | "rest" | "recovering";
}>;

export type WildsVisibleWorkFamily = Extract<WildsResourceWorkFamily, "lumber" | "quarry">;

export type WildsWorkSourceCandidate = Readonly<{
  source: WildsResourceSource;
  availableCapacity: number;
}>;

const DESCRIPTORS: Record<WildsVisibleWorkFamily, Readonly<{ label: string; guidance: string }>> = {
  lumber: { label: "Gather timber", guidance: "Tap to send this companion to the nearest ready tree within reach." },
  quarry: { label: "Gather stone", guidance: "Tap to send this companion to the nearest ready stone within reach." }
};

export const WILDS_COMPANION_WORK_FATIGUE = 3;

export function applyWildsCompanionWork(condition: AdventureCardCondition): AdventureCardCondition {
  return applyAdventureConditionDelta(condition, {
    assetId: condition.assetId,
    lifeBefore: condition.life,
    lifeAfter: condition.life,
    fatigueDelta: WILDS_COMPANION_WORK_FATIGUE,
    injuriesAdded: [],
    xp: { stewardship: 1 },
    mastery: {},
    upgradeIdsAdded: [],
    receiptDigestsAdded: []
  });
}

export function projectWildsWorkCapabilityMeters(asset: PortableCardAsset | null, condition?: AdventureCardCondition | null): readonly WildsWorkCapabilityMeter[] {
  if (!asset) return [];
  const element = creatureForm(asset.manifest.formId)?.element ?? "";
  const fatigue = condition?.fatigue ?? 0;
  const injuries = condition?.injuries.length ?? 0;
  const consentBlocked = fatigue >= 85 || injuries >= 4;
  const value = consentBlocked ? 0 : Math.max(0, Math.min(100, Math.round(100 - fatigue - injuries * 10)));
  const state = consentBlocked || value <= 15 ? "recovering" as const : value < 45 ? "rest" as const : "ready" as const;
  return projectWildsCreatureWorkFamilies(element).filter((family): family is WildsVisibleWorkFamily => family === "lumber" || family === "quarry").map((family) => ({
    family,
    ...DESCRIPTORS[family],
    value,
    state
  }));
}

export function selectWildsResourceWorkPartner(
  assets: readonly PortableCardAsset[],
  conditions: Readonly<Record<string, AdventureCardCondition | undefined>>,
  family: WildsResourceWorkFamily,
  activeAssetId?: string | null
): PortableCardAsset | null {
  // Hay is hand gathered. Its optional companion animation contributes no work.
  if (family === "gather") return null;
  let first: PortableCardAsset | null = null;
  for (const asset of assets) {
    if (first && asset.id !== activeAssetId) continue;
    const condition = conditions[asset.id];
    if (condition && (condition.life === "dead" || condition.retiredAt || condition.fatigue >= 85 || condition.injuries.length >= 4)) continue;
    if (!projectWildsCreatureWorkFamilies(creatureForm(asset.manifest.formId)?.element ?? "").includes(family)) continue;
    if (activeAssetId == null || asset.id === activeAssetId) return asset;
    first ??= asset;
  }
  return first;
}

export function selectNearestWildsWorkSource(
  candidates: readonly WildsWorkSourceCandidate[],
  family: WildsVisibleWorkFamily | "gather",
  actorPosition: Readonly<{ x: number; z: number }>,
  maxDistance?: number
): WildsResourceSource | null;
export function selectNearestWildsWorkSource(
  candidates: readonly WildsResourceSource[],
  family: WildsVisibleWorkFamily | "gather",
  actorPosition: Readonly<{ x: number; z: number }>,
  maxDistance: number,
  available: (source: WildsResourceSource) => boolean
): WildsResourceSource | null;
export function selectNearestWildsWorkSource(
  candidates: readonly WildsWorkSourceCandidate[] | readonly WildsResourceSource[],
  family: WildsVisibleWorkFamily | "gather",
  actorPosition: Readonly<{ x: number; z: number }>,
  maxDistance = 5.5,
  available?: (source: WildsResourceSource) => boolean
) {
  if (!Number.isFinite(actorPosition.x) || !Number.isFinite(actorPosition.z) || !Number.isFinite(maxDistance) || maxDistance < 0) {
    throw new Error("wilds_work_source_selection_invalid");
  }
  let nearest: WildsResourceSource | null = null;
  let best = maxDistance;
  for (const candidate of candidates) {
    const source = "source" in candidate ? candidate.source : candidate;
    if (source.requirements.creature !== family || (family === "gather" && source.kind !== "hay")) continue;
    const distance = Math.hypot(source.position.x - actorPosition.x, source.position.z - actorPosition.z);
    if (distance < best || (distance === best && (!nearest || source.sourceId.localeCompare(nearest.sourceId) < 0))) {
      // Read live clearance and capacity only for candidates that can win.
      if ("source" in candidate ? !(candidate.availableCapacity > 0) : !available?.(source)) continue;
      best = distance;
      nearest = source;
    }
  }
  return nearest;
}

export function wildsWorkCapabilityDescription(family: WildsVisibleWorkFamily) {
  return DESCRIPTORS[family];
}

// Progress belongs to the exact card and can reach a million. Only the
// percentage supplied to the bounded consent contract saturates at 100.
export function createHarvestMandate(source: WildsResourceSource, partner: PortableCardAsset,
  partnerCondition: AdventureCardCondition, bond: number, kaiUPulse: number, supportAvailable: boolean) {
  const creatureHead = sha256PortableBasis(partner.proof.digest);
  const creatureSubjectId = `creature:${sha256PortableBasis(partner.id).slice(0, 32)}`;
  const normalizedProfessions = [source.requirements.creature];
  const consent = evaluateWildsCreatureConsent({
    creatureSubjectId,
    creatureHead,
    condition: {
      energy: Math.max(0, 100 - partnerCondition.fatigue),
      fatigue: partnerCondition.fatigue,
      injury: Math.min(100, partnerCondition.injuries.length * 24),
      stress: Math.min(100, Math.round(partnerCondition.fatigue * .6))
    },
    bond: Number.isSafeInteger(bond) ? Math.min(100, bond) : bond,
    preferences: { professions: normalizedProfessions, avoidHazards: [] },
    capabilities: { professions: normalizedProfessions },
    safety: { risk: 6, hazards: [], supportAvailable },
    requested: { professions: normalizedProfessions, maxActions: 8 },
    kaiUPulse
  });
  if (consent.decision !== "accept") throw new Error(consent.reasons[0] ?? "Your companion needs a pause.");
  return createWildsCreatureMandate({
    consent,
    creatureSubjectId,
    creatureHead,
    region: { x: source.regionX, z: source.regionZ, ...(source.position?.origin ? { origin: { ...source.position.origin } } : {}) },
    professions: normalizedProfessions,
    allowedResourceIds: [source.sourceId],
    maxActions: 8,
    issuedAtKaiUPulse: kaiUPulse,
    expiresAtKaiUPulse: kaiUPulse + 10_000_000
  });
}


export function explainWildsWorkLimit(asset: PortableCardAsset | null | undefined, condition: AdventureCardCondition | null,
  family: WildsVisibleWorkFamily, depleted = false): { message: string; reason?: keyof typeof workLines } {
  const skill = family === "lumber" ? "Woodland" : "Quarry";
  if (!asset || condition?.life === "dead" || condition?.retiredAt) {
    return { message: `Choose a living ${skill} companion to help.` };
  }
  const name = asset.manifest.name;
  if (!projectWildsCreatureWorkFamilies(creatureForm(asset.manifest.formId)?.element ?? "").includes(family)) {
    return { reason: family, message: `${name} lacks ${skill} skills. Choose a rested ${skill} companion.` };
  }
  if (condition && condition.injuries.length >= 4) {
    return { reason: "injured", message: `${name} has ${condition.injuries.length} injuries. Give them care before gathering.` };
  }
  if (condition && condition.fatigue >= 85) {
    return { reason: "tired", message: `${name} is at ${condition.fatigue}% fatigue. Rest at camp until fatigue drops below 85%.` };
  }
  if (depleted && condition && condition.fatigue + condition.injuries.length * 10 >= 100) {
    return { reason: "spent", message: `${name} has no work capacity left. Rest or treat their injuries.` };
  }
  return { message: `Choose a rested companion with ${skill} work available.` };
}

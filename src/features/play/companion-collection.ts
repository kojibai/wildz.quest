import type {AdventureCardCondition} from "./adventure/card-condition";
import {creatureForm} from "./creature-catalog";
import {currentCreatureHistoryProjection, currentRevision} from "./living-card-proof";
import {isLivingCardAsset} from "./living-card-types";
import type {PortableCardAsset} from "./portable-card";
import {projectWildsCreatureWorkFamilies} from "./wilds-steward-construction";

export type HeldConditions = Readonly<Record<string, AdventureCardCondition>>;
export function companionTemperament(card: PortableCardAsset) {
  if (isLivingCardAsset(card)) return card.manifest.birthGenome.behavior.temperament;
  const traits = card.manifest.variant?.traits;
  if (traits && "identity" in traits) return traits.identity.personality.temperament;
  if (traits && "birthProfile" in traits) return traits.birthProfile.characterTraits.join(" · ");
  return creatureForm(card.manifest.formId)?.temperament;
}

export function companionCare(card: PortableCardAsset, fallback?: AdventureCardCondition) {
  const history = isLivingCardAsset(card) ? currentCreatureHistoryProjection(card) : undefined;
  const condition = history?.condition ?? fallback;
  const life = history?.growth.life;
  if (life?.retired || condition?.life === "dead") return "Memorial";
  if (life && life.vitality < life.maxVitality) return "Healing";
  if (condition?.injuries.length) return "Injured";
  if (condition?.recovery && condition.recovery.state !== "stable") return "Recovering";
  if (condition && condition.fatigue > 0) return "Tired";
  return null;
}

export function companionBond(card: PortableCardAsset) {
  return isLivingCardAsset(card) ? currentCreatureHistoryProjection(card).bond : card.manifest.stats?.bond ?? 0;
}

function searchable(value: string) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function companionQuery(value: string) {
  return searchable(value).trim().split(/\s+/).filter(Boolean);
}

// Index display fields lazily for this roster. The last history source and
// aggregate outcomes are sufficient here. Do not scan events or observer text.
export function companionSearch(cards: readonly PortableCardAsset[], conditions?: HeldConditions) {
  const byForm = new Map<string, string>();
  const rows: string[] = [];
  return (index: number) => {
    if (rows[index] !== undefined) return rows[index];
    const card = cards[index]!;
    const m = card.manifest;
    let formText = byForm.get(m.formId);
    if (formText === undefined) {
      const form = creatureForm(m.formId);
      formText = form ? searchable([form.name, form.species, form.habitat, form.element, form.role,
        form.cardNumber, ...form.abilities.map(ability => ability.name), ...projectWildsCreatureWorkFamilies(form.element)].join(" ")) : "";
      byForm.set(m.formId, formText);
    }
    const living = isLivingCardAsset(card) ? card : null;
    const history = living?.manifest.history;
    const record = history?.projection.record;
    const life = history?.projection.growth.life;
    const care = companionCare(card, conditions?.[card.id]);
    const words = [m.name, m.species, m.rarity, m.foil, companionTemperament(card),
      m.abilityNames?.join(" "), living?.manifest.birthGenome.behavior.signatureGesture,
      m.lineage?.parentAssetIds?.length ? "family child" : "",
      living?.manifest.lineage.childAssetIds.length ? "family parent" : "",
      history?.events.at(-1)?.source.mode, living ? currentRevision(living).reason.kind : "",
      record?.rescues ? "rescue" : "", record?.bossVictories ? "boss" : "",
      record?.wins || life?.victories ? "battle victory" : "", record?.losses || life?.losses ? "battle loss" : "",
      life?.repairedScars.length ? "healed" : "", care, care && care !== "Memorial" ? "care" : ""];
    return rows[index] = formText + " " + searchable(words.join(" "));
  };
}

export type FamilyLink = Readonly<{relation: "Parent" | "Child" | "Sibling" | "Half sibling"; asset: PortableCardAsset}>;

// Navigate only the current Vault. Never infer relatedness from color, name
// or species. A card outside the held collection cannot be opened from here.
export function heldFamily(card: PortableCardAsset, inventory: readonly PortableCardAsset[]) {
  const parents: readonly string[] = card.manifest.lineage.parentAssetIds ?? [];
  const children = new Set(isLivingCardAsset(card) ? card.manifest.lineage.childAssetIds : []);
  const links: FamilyLink[] = [];
  for (const asset of inventory) {
    if (asset.id === card.id) continue;
    const otherParents = asset.manifest.lineage.parentAssetIds;
    if (parents.includes(asset.id)) links.push({relation: "Parent", asset});
    else if (children.has(asset.id) || otherParents?.includes(card.id)) links.push({relation: "Child", asset});
    else if (parents.length && otherParents) {
      const shared = otherParents.filter(id => parents.includes(id)).length;
      if (shared) links.push({relation: shared === 2 ? "Sibling" : "Half sibling", asset});
    }
  }
  return links;
}

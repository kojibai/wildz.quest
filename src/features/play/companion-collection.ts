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
  if (!/[^ -~]/.test(value)) return value.toLowerCase();
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function companionQuery(value: string) {
  return searchable(value).trim()
    .replace(/\b(level|stage|ascension)\s+(\d+)\b/g, "$1=$2")
    .split(/\s+/).filter(Boolean).map(token => {
      const term = /^(level|stage|ascension)=(\d+)$/.exec(token);
      return term ? { field: term[1]!, value: Number(term[2]) } : token;
    });
}

const workByElement = new Map<string, ReturnType<typeof projectWildsCreatureWorkFamilies>>();
function workForElement(element: string) {
  const prior = workByElement.get(element);
  if (prior) return prior;
  const families = projectWildsCreatureWorkFamilies(element);
  workByElement.set(element, families);
  return families;
}

export const crewExperiences = ["Care","Family","Lumber","Quarry","Victory","Healed"] as const;
export type CrewExperience = typeof crewExperiences[number];

// Shortcuts select actual traits and records. A creature called "Victory"
// should still be searchable by name before it wins a battle.
export function hasCrewExperience(card: PortableCardAsset, kind: CrewExperience, condition?: AdventureCardCondition) {
  if (kind === "Care") {
    const care = companionCare(card, condition);
    return !!care && care !== "Memorial";
  }
  if (kind === "Family") return !!card.manifest.lineage?.parentAssetIds?.length ||
    (isLivingCardAsset(card) && !!card.manifest.lineage.childAssetIds.length);
  if (kind === "Lumber" || kind === "Quarry") {
    const form = creatureForm(card.manifest.formId);
    return !!form && workForElement(form.element).includes(kind === "Lumber" ? "lumber" : "quarry");
  }
  if (!isLivingCardAsset(card)) return false;
  const projection = currentCreatureHistoryProjection(card);
  const life = projection.growth.life;
  return kind === "Victory" ? !!(projection.record?.wins || life?.victories) : !!life?.repairedScars.length;
}

// Keep names, shared catalog data and per-card experience separate. Opening
// an unfiltered roster never builds strings. A hit in a title needs no history.
export function companionSearch(cards: readonly PortableCardAsset[], conditions?: HeldConditions) {
  const byForm = new Map<string, string>();
  const titles: string[] = [];
  const details: string[] = [];
  // As the first word grows, an earlier miss cannot become a match.
  // Cache one byte per row only after the first miss. Erasing or replacing
  // a word invalidates those misses, as does replacing this roster index.
  let prefix = "";
  let misses: Uint8Array | undefined;
  function searchText(index: number) {
    const m = cards[index]!.manifest;
    return titles[index] ??= searchable(m.name + " " + m.species + " " + m.rarity + " " + (m.foil ?? ""));
  }
  function detail(index: number) {
    if (details[index] !== undefined) return details[index];
    const card = cards[index]!;
    const m = card.manifest;
    const living = isLivingCardAsset(card) ? card : null;
    const history = living?.manifest.history;
    const record = history?.projection.record;
    const life = history?.projection.growth.life;
    const care = companionCare(card, conditions?.[card.id]);
    if (!living && m.variant?.generatorVersion === 1) {
      // Legacy abilities and temperament are usually shared with the catalog,
      // but retain any carried ability names and recorded lineage.
      return details[index] = searchable((companionTemperament(card) ?? "") + " " +
        (m.abilityNames?.join(" ") ?? "") + " " + m.variant.traits.visualFingerprint +
        (m.lineage?.parentAssetIds?.length ? " family child" : "") +
        (care === "Memorial" ? " memorial" : care ? " care " + care : ""));
    }
    const progress = history?.projection;
    const experiences = progress?.continuity;
    const words = [companionTemperament(card), m.variant?.traits.visualFingerprint,
      progress?.ascensionRank ? "ascended ascension " + progress.ascensionRank : "",
      experiences?.relationships.map(friend => friend.name).join(" "),
      experiences?.keepsakes.join(" ").replaceAll("-", " "),
      experiences?.discoveries.join(" ").replaceAll("-", " "),
      m.abilityNames?.join(" "), living?.manifest.birthGenome.behavior.signatureGesture,
      m.lineage?.parentAssetIds?.length ? "family child" : "",
      living?.manifest.lineage.childAssetIds.length ? "family parent" : "",
      history?.events.at(-1)?.source.mode, living ? currentRevision(living).reason.kind : "",
      record?.rescues ? "rescue" : "", record?.bossVictories ? "boss" : "",
      record?.wins || life?.victories ? "battle victory" : "", record?.losses || life?.losses ? "battle loss" : "",
      life?.repairedScars.length ? "healed" : "", care, care && care !== "Memorial" ? "care" : ""];
    return details[index] = searchable(words.join(" "));
  }
  function matches(index: number, tokens: ReturnType<typeof companionQuery>, title?: string) {
    const first = typeof tokens[0] === "string" ? tokens[0] : "";
    if (first !== prefix) {
      if (!first.startsWith(prefix)) misses?.fill(0);
      prefix = first;
    }
    if (misses?.[index]) return false;
    for (const token of tokens) {
      if (typeof token !== "string") {
        const card = cards[index]!;
        if (token.field === "stage") {
          if (card.manifest.stage !== token.value) return false;
        } else {
          if (!isLivingCardAsset(card)) return false;
          const progress = currentCreatureHistoryProjection(card);
          if ((token.field === "level" ? progress.level : progress.ascensionRank) !== token.value) return false;
        }
        continue;
      }
      title ??= searchText(index);
      if (title.includes(token)) continue;
      const id = cards[index]!.manifest.formId;
      let formText = byForm.get(id);
      if (formText === undefined) {
        const form = creatureForm(id);
        formText = form ? searchable([form.name, form.species, form.habitat, form.element, form.role,
          form.cardNumber, ...form.abilities.map(ability => ability.name), ...workForElement(form.element)].join(" ")) : "";
        byForm.set(id, formText);
      }
      if (!formText.includes(token) && !detail(index).includes(token)) {
        if (token === first) (misses ??= new Uint8Array(cards.length))[index] = 1;
        return false;
      }
    }
    return true;
  }
  return {searchText, matches};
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

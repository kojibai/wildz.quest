import { wildsTiers, wildsOdds, rarityTicket, tierAt } from "./wilds-rarity";
import { creatureForms, type CreatureForm, type CreatureRarity } from "./creature-catalog";
import { coverForHabitat, projectedCover, type HiddenHotspot, type HotspotCover } from "./hidden-hotspots";
import type { KaiKlokMoment } from "./kai-klok-moment";
import { isWildsAquaticForm } from "./wilds-creature-habitat";

function hashUnit(value: string) {
  let hash = 2_166_136_261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16_777_619);
  }
  return (hash >>> 0) / 0xffffffff;
}

type Habitat = {cover:HotspotCover; layer:HiddenHotspot["layer"]};
const pools = new Map<string,ReturnType<typeof buildPool>>();
function buildPool(hotspot: Habitat) {
  const aquatic = hotspot.cover === "water";
  const aerial = hotspot.layer === "air";
  const partition = creatureForms.filter((form) => form.stage === 1
    && isWildsAquaticForm(form) === aquatic
    && (!aerial || form.anatomy.body === "winged" || form.anatomy.detail === "wings"));
  // Match the terrain projection. A Tide swimmer may have a cave name,
  // and a land creature from a marsh can appear under land cover.
  const candidates = aquatic ? partition : partition.filter((form) => {
    const native = coverForHabitat(form.habitat, form.positionSeed);
    return projectedCover(native, "grass") === hotspot.cover ||
      projectedCover(native, "rock") === hotspot.cover ||
      projectedCover(native, "soil") === hotspot.cover;
  });
  const forms = Object.freeze(candidates.length ? candidates : partition);
  const tiers = new Map<CreatureRarity, readonly CreatureForm[]>();
  const odds = {...wildsOdds};
  for (const tier of wildsTiers) {
    const group = forms.filter(form => form.rarity === tier);
    if (group.length) tiers.set(tier,Object.freeze(group));
    else { odds.trail += odds[tier]; odds[tier] = 0; }
  }
  if (!tiers.has("trail")) throw Error("Missing Trail forms for this habitat.");
  return {forms,tiers,odds:Object.freeze(odds)};
}

function encounterPool(hotspot:Habitat) {
  const key = hotspot.cover + (hotspot.layer === "air" ? ":air" : ":surface");
  let pool = pools.get(key);
  if (!pool) { pool = buildPool(hotspot); pools.set(key,pool); }
  return pool;
}

export function kaiEncounterCandidates(hotspot:Habitat) { return encounterPool(hotspot).forms; }
export function encounterOdds(hotspot:Habitat) { return encounterPool(hotspot).odds; }
export function eligibleForms(hotspot:Habitat,ticket:number) {
  const {tiers} = encounterPool(hotspot);
  return tiers.get(tierAt(ticket)) ?? tiers.get("trail")!;
}

export function scoreKaiEncounter(form: CreatureForm, moment: KaiKlokMoment) {
  const semantic = `${form.element} ${form.temperament} ${form.role}`.toLowerCase();
  const arkTerms: Record<KaiKlokMoment["ark"], readonly string[]> = {
    Ignite: ["fire", "ember", "root", "brave", "guard"],
    Integrate: ["water", "tide", "flow", "bond", "heal"],
    Harmonize: ["air", "song", "heart", "voice", "bloom"],
    Reflekt: ["light", "mirror", "crystal", "mind", "night"],
    Purify: ["prism", "solar", "storm", "truth", "crown"],
    Dream: ["dream", "moon", "star", "void", "memory"]
  };
  const matches = arkTerms[moment.ark].reduce((sum, term) => sum + (semantic.includes(term) ? 0.12 : 0), 0);
  const geometry = ((form.positionSeed + moment.sides) % Math.max(2, moment.sides)) / Math.max(2, moment.sides) * 0.15;
  return 1 + Math.min(0.75, matches + geometry);
}

export function selectKaiAffinedForm(input: { hotspot: HiddenHotspot; moment: KaiKlokMoment; ownerReceizId: string }) {
  const {hotspot,moment,ownerReceizId} = input;
  // Physical slot is stable even if the seed family changes. Kai shapes
  // the individual within a tier but cannot improve a site's rarity.
  const slot = hotspot.id.match(/^hotspot:-?\d+:-?\d+:\d+/)?.[0] ?? hotspot.id;
  const candidates = eligibleForms(hotspot,rarityTicket("wild",ownerReceizId,slot));
  let best = candidates[0]!, highest = -Infinity;
  for (const form of candidates) {
    const score = scoreKaiEncounter(form,moment) + hashUnit([ownerReceizId,hotspot.id,moment.ark,moment.chakra,form.id].join("|")) * .72;
    if (score > highest || (score === highest && form.id.localeCompare(best.id)<0)) {
      best = form;
      highest = score;
    }
  }
  return best;
}

export function applyKaiAffinityToHotspot(hotspot: HiddenHotspot, moment: KaiKlokMoment, ownerReceizId: string): HiddenHotspot {
  const form = selectKaiAffinedForm({ hotspot, moment, ownerReceizId });
  return { ...hotspot, familyId: form.familyId, formId: form.id };
}

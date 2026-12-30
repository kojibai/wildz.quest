import { companionTemperament } from "./companion-collection";
import { isLivingCardAsset } from "./living-card-types";
import type { WildsJourneyMemory } from "./wilds-journey";
import type { WildsDiscoverySiteFamily } from "./wilds-discovery-sites";
import { currentLivingGenome, currentCreatureHistoryProjection } from "./living-card-proof";
import type { PortableCardAsset } from "./portable-card";
import type { AdventureCardCondition } from "./adventure/card-condition";

export type TrailCharacter = Omit<ReturnType<typeof trailCharacter>, "level" | "rank" | "cadence" | "attentionSpan"> & {
  level?: number; rank?: number; cadence?: number; attentionSpan?:number;
};

// Body centres in world metres. Leave room for the lead step even when
// moving toward the explorer. The traffic solver can tuck in at a doorway.
export const trailFormation = {
  active: { offsetX: -1.62, offsetZ: .6 },
  careful: { offsetX: -1.36, offsetZ: .6 },
  right: { offsetX: 1.48, offsetZ: .86 },
  rear: { offsetX: 2.12, offsetZ: 1.84 }
};

/** Only the currently admitted, carried projection. No revision walk or network. */
export function trailCharacter(asset: PortableCardAsset, condition: AdventureCardCondition) {
  const history = isLivingCardAsset(asset) ? currentCreatureHistoryProjection(asset) : undefined;
  const temperament = companionTemperament(asset) ?? "";
  const quiet = /quiet|patient|cautious|gentle|shy|tender|timid|reserved/i.test(temperament);
  const curious = /bold|curious|alert|playful|brave|spirited|bright|eager|mischiev/i.test(temperament);
  const life = history?.growth.life;
  const injuries = Math.max(condition.injuries.length, life?.injuries.length ?? 0);
  const healing = injuries > 0 || (!!life && life.vitality < life.maxVitality) ||
    (!!condition.recovery && condition.recovery.state !== "stable");
  const tired = condition.fatigue >= 65;
  const bond = history?.bond ?? asset.manifest.stats.bond;
  const wins = history?.record.wins ?? 0;
  const losses = history?.record.losses ?? 0;
  const confidence = Math.min(1, Math.max(0, bond / 100 + .05*Math.min(5,wins)));
  const careful = tired || healing || quiet;
  const fingerprint=Number.parseInt(asset.manifest.variant.traits.visualFingerprint.slice(-6),16) || 0;
  const stride=(fingerprint & 255)/255;
  const attentionSpan=.85 + ((fingerprint >>> 8) & 255)/850;
  return {
    level: history?.level, rank: history?.ascensionRank,
    cadence: isLivingCardAsset(asset) ? asset.manifest.birthGenome.behavior.idleCadenceMs : undefined,
    temperament, quiet, curious, wins, losses, injuries, healing, tired, bond, confidence,
    healed: history?.scars.length ?? 0,
    attentionSpan,
    side: careful ? trailFormation.careful.offsetX : trailFormation.active.offsetX,
    lead: careful ? 0 : (curious ? .16 : .04) + stride*.08 + confidence*.08
  };
}

/** A brief look back during an idle breath. No random draws or extra clock. */
export function trailCheckIn(friend: TrailCharacter, seed: number, elapsed: number, speed: number) {
  if (speed > .08 || elapsed < 0) return 0;
  const cadence = Math.min(5000, Math.max(1600, friend.cadence ?? 3200));
  // Vary successive check-ins inside a stable cycle. A high frame rate or
  // a resumed tab cannot advance a creature through extra random draws.
  const interval = cadence * (friend.curious ? 3 : 4) + seed % 1700;
  const time=elapsed + seed % 3901;
  const cycle=Math.floor(time/interval);
  const stagger=cycle ? (Math.imul(cycle ^ seed,0x9e3779b1) >>> 0) % 950 : 0;
  const phase = time % interval - stagger;
  if (phase < 0) return 0;
  const hold = (friend.healing || friend.tired ? 2150 : friend.quiet ? 1250 : 1650) * (friend.attentionSpan ?? 1);
  if (phase >= hold) return 0;
  const weight = Math.sin(Math.PI * phase / hold);
  return weight * weight * (.35 + .35 * friend.confidence);
}

/** Let a confident companion anticipate sustained travel, not the first
 * packet of a turn. The formation stays on the same side of the explorer. */
export function writeTrailLead(out: {x:number;z:number}, dx:number, dz:number, distance:number, amount:number) {
  const strength = distance > .00001 && distance < 3 ? amount / distance : 0;
  out.x += (dx*strength-out.x)*.22;
  out.z += (dz*strength-out.z)*.22;
}


/** A sighting gets one look, then a glance toward the explorer. Repeated
 * footfalls keep the subject current without restarting the performance. */
export function trailWildlifeGaze(
  friend: Pick<TrailCharacter, "curious" | "quiet" | "healing" | "tired" | "confidence" | "attentionSpan"> | undefined,
  elapsed: number, age: number, animalYaw: number, ownerYaw: number
) {
  const careful = friend?.quiet || friend?.healing || friend?.tired;
  const hold = (careful ? 510 : friend?.curious ? 960 : 740) * (friend?.attentionSpan ?? 1);
  if (age < 0 || age >= 1450 || elapsed < 0 || elapsed >= hold + 720) return 0;
  const weight = Math.min(1, elapsed / 175, (1450 - age) / 360, (hold + 720 - elapsed) / 330);
  const turn = Math.max(0, Math.min(1, (elapsed - hold) / 350));
  const trust = (careful ? .58 : .34) + .33 * (friend?.confidence ?? 0);
  const look = Math.max(-.85, Math.min(.85, animalYaw));
  const check = Math.max(-.85, Math.min(.85, ownerYaw)) * trust;
  return weight * (look + (check - look) * turn * turn * (3 - 2 * turn));
}

// Match a whole, explicit request. A question about a place, a negated
// sentence or a quoted instruction must not become a destination.
const landmarks = new Map<string,WildsDiscoverySiteFamily>([
  ["cave","cave"], ["cavern","cavern"], ["ruin","ruin"], ["old ruin","ruin"],
  ["reef","reef"], ["trench","trench"], ["trenches","trench"], ["grotto","submerged-grotto"],
  ["spring","spring"], ["canyon","canyon"], ["hidden valley","hidden-valley"],
  ["mountain pass","mountain-pass"], ["mountain passes","mountain-pass"],
  ["canopy route","canopy-route"], ["floating island","sky-island"], ["sky island","sky-island"]
]);
const requestTrail = /^(?:please )?(?:(no more|avoid|skip|i don['’]t like)|i (?:love|like)|(?:(?:let['’]s|can we|i want to) )?(?:find|visit|explore|show me))(?: (?:a|an|the|another|some))? ([a-z ]+?)(?: please)?[.!?]*$/i;

// Derive interests from the active leader only. Keep no conversation strings
// in the field, and never convert a question into a sighting or lived event.
export function trailInterests(asset: PortableCardAsset, owner: string, shared: readonly WildsJourneyMemory[]) {
  const places = { summit: new Set<string>(), camp: new Set<string>(), discovered: new Set<string>() };
  for (const note of owner === asset.manifest.ownerReceizId ? shared : []) {
    if (note.companionId !== asset.id) continue;
    if (note.kind === "summit" || note.kind === "camp" || note.kind === "discovered")
      places[note.kind].add(note.subjectId);
  }
  const living = isLivingCardAsset(asset) ? asset : undefined;
  const turns = living && owner === asset.manifest.ownerReceizId ? currentCreatureHistoryProjection(living).observerMemory?.turns ?? [] : [];
  let snow = false, wildlife = false;
  let preferred: WildsDiscoverySiteFamily | undefined;
  let avoid: Set<WildsDiscoverySiteFamily> | undefined;
  for (let i = Math.max(0,turns.length-16); i < turns.length; i++) {
    const turn = turns[i]!;
    if (turn.ownerActorId !== owner) continue;
    snow ||= /\b(?:snow|snowing|snowflakes?|flakes?)\b/i.test(turn.userText);
    wildlife ||= /\b(?:herd|wildlife|animals?|hares?|goats?|birds?|huddling)\b/i.test(turn.userText);
    const match = requestTrail.exec(turn.userText.trim());
    if (!match) continue;
    const noun = match[2]!.toLowerCase();
    const site = landmarks.get(noun) ?? landmarks.get(noun.replace(/s$/, ""));
    if (!site) continue;
    if (match[1]) {
      (avoid ??= new Set()).add(site);
      if (preferred === site) preferred = undefined;
    } else {
      avoid?.delete(site);
      preferred = site;
    }
  }
  return {
    gesture: living ? currentLivingGenome(living).behavior.signatureGesture : "",
    snow, wildlife, preferred, avoid, peaks: places.summit.size, camps: places.camp.size, discoveries: places.discovered.size
  };
}

/** One look across a real drop after coming to rest. The view draws the
 * creature's attention first. Bond shapes the glance back to share it. */
export function trailOutlook(friend: Pick<TrailCharacter,"curious"|"quiet"|"tired"|"healing"|"bond">,
  elapsed:number, viewYaw:number, explorerYaw:number) {
  if (!viewYaw || elapsed<0 || friend.tired || friend.healing) return;
  const hold=friend.quiet ? 610 : friend.curious ? 1320 : 920;
  const trust=Math.max(0,Math.min(1,friend.bond/100));
  const end=hold+800+320*trust;
  if (elapsed>=end) return;
  const ease=(n:number)=>{const t=Math.min(1,Math.max(0,n));return t*t*(3-2*t);};
  const view=Math.max(-.62,Math.min(.62,viewYaw))*(friend.quiet ? .55 : .85);
  const share=Math.max(-.75,Math.min(.75,explorerYaw))*(.18+.68*trust);
  return (view+(share-view)*ease((elapsed-hold)/460))*ease(elapsed/350)*ease((end-elapsed)/340);
}

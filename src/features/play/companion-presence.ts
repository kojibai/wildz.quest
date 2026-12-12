import { companionTemperament } from "./companion-collection";
import { isLivingCardAsset } from "./living-card-types";
import { currentCreatureHistoryProjection } from "./living-card-proof";
import type { PortableCardAsset } from "./portable-card";
import type { AdventureCardCondition } from "./adventure/card-condition";

export type TrailCharacter = ReturnType<typeof trailCharacter>;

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
  return {
    temperament, quiet, curious, wins, losses, injuries, healing, tired, bond, confidence,
    healed: history?.scars.length ?? 0,
    side: careful ? -.85 : -1.08,
    lead: careful ? 0 : (curious ? .22 : .06) + confidence*.10
  };
}

/** Let a confident companion anticipate sustained travel, not the first
 * packet of a turn. The formation stays on the same side of the explorer. */
export function writeTrailLead(out: {x:number;z:number}, dx:number, dz:number, distance:number, amount:number) {
  const strength = distance > .00001 && distance < 3 ? amount / distance : 0;
  out.x += (dx*strength-out.x)*.22;
  out.z += (dz*strength-out.z)*.22;
}

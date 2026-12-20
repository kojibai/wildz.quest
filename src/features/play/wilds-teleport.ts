import { frameShape } from "./wilds-addressed-terrain";
import { creatureForm } from "./creature-catalog";
import { atlasForOrigin, wildsExplorationRangeAt, isWildsExplorationCoordinate, type WildsExplorationAtlas } from "./wilds-exploration-atlas";
import { regionForPosition } from "./multiplayer-core";
import { originKey, type WorldPoint } from "./wilds-world-frame";

export function canTeleport(formId:string) {
  const form=creatureForm(formId);
  return form?.element==="Prism" && (form.rarity==="rare" || form.rarity==="mythic" || form.rarity==="eternal");
}

// Only the chart interval used for this jump travels with the request.
// Geographic knowledge is shareable. Custody is checked separately on the card.
export function teleportMapRange(atlas:WildsExplorationAtlas, destination:WorldPoint) {
  const page=atlasForOrigin(atlas,destination.origin);
  const {x,z}=regionForPosition(destination);
  const range=wildsExplorationRangeAt(page,x,z);
  return range && {origin:originKey(destination.origin),z,...range};
}
export function containsTeleportPoint(value:unknown, destination:WorldPoint) {
  const range=value as ReturnType<typeof teleportMapRange>;
  const {x,z}=regionForPosition(destination);
  return !!range && range.origin===originKey(destination.origin) && range.z===z &&
    isWildsExplorationCoordinate(range.minX) && isWildsExplorationCoordinate(range.maxX) &&
    range.minX<=x && x<=range.maxX;
}

// Wading is always available. Only deep water requires propulsion by this lead.
export function teleportLanding(destination:WorldPoint,swims:boolean){
  const terrain=frameShape(destination.x,destination.z,destination.origin);
  return terrain.surface==="deep-water" && !swims ? null : terrain;
}

import { sampleWildsTerrainForMap } from "./wilds-map-terrain";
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
  const terrain=sampleWildsTerrainForMap(destination.x,destination.z,destination.origin);
  return terrain.surface==="deep-water" && !swims ? null : terrain;
}

export function teleportFailure(error: unknown, name: string) {
  if (error instanceof TypeError) return "The connection faded. Your destination is still marked.";
  switch (error instanceof Error ? error.message : "") {
    case "wilds_rift_activity_locked": return "Finish the encounter before teleporting.";
    case "wilds_rift_uncharted": return "That place is beyond your map.";
    case "wilds_rift_deep_water": return "Deep water. Choose the shallows or lead with a swimmer who can teleport.";
    case "wilds_rift_lead_changed": return "Your lead changed. Reopen the map with "+name+".";
    case "wilds_rift_lead_unavailable": return name+" can’t teleport right now.";
    case "wilds_rift_source_mismatch": return "Your position has changed. Tap again from where you are.";
    case "wilds_multiplayer_card_owner_invalid":
    case "wilds_multiplayer_card_verification_failed": return "Couldn’t verify "+name+" in your crew.";
    default: return "Couldn’t confirm the crossing. Tap to try again.";
  }
}

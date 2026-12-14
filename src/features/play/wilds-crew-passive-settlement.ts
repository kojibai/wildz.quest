import { applyWildsInput, type PlayState } from "./game-state";
import type { PortableCardAsset } from "./portable-card";
import { canOperateWildzCrewCard, type WildzCrewCustody } from "../../lib/receiz/wildz-artifact-codec";

export type WildsCrewActiveTrips = ReadonlyMap<string,{owner:string;proofDigest:string}>;
/** Physical trips retain their admitted proof until completion. This does not mask live conditions. */
export function isWildsCrewPhysicallyActive(card:PortableCardAsset,owner:string,trips:WildsCrewActiveTrips,custody?:WildzCrewCustody|null):boolean {
  const trip=trips.get(card.id);
  return !!trip&&trip.owner===owner&&trip.proofDigest===card.proof.digest&&canOperateWildzCrewCard(card,owner,custody);
}
/** Defer checkpoint sealing, preserving the existing queued growth observations in original order. */
export function settleWildsCrewPendingGrowth(state:PlayState,owner:string,trips:WildsCrewActiveTrips,limit=Infinity,custody?:WildzCrewCustody|null):PlayState {
  if (!state.pendingTravelGrowthEvents.length || limit <= 0) return state;
  // With no protected trips the reducer already retains the remaining queue.
  if (!trips.size) return applyWildsInput(state, {type:"settle-pending-travel-growth", limit});
  const protectedIds = new Set<string>();
  const pendingTrips = new Set<string>();
  for (const event of state.pendingTravelGrowthEvents) {
    if (trips.has(event.assetId)) pendingTrips.add(event.assetId);
  }
  // A trip ID alone is insufficient. Match its exact carried card and custody.
  if (pendingTrips.size) for (const card of state.inventory) {
    if (!pendingTrips.has(card.id) || !isWildsCrewPhysicallyActive(card, owner, trips, custody)) continue;
    protectedIds.add(card.id);
    if (protectedIds.size === pendingTrips.size) break;
  }
  const selected:PlayState["pendingTravelGrowthEvents"]=[],retained:PlayState["pendingTravelGrowthEvents"]=[];
  for(const event of state.pendingTravelGrowthEvents){
    if(!protectedIds.has(event.assetId)&&selected.length<limit)selected.push(event);else retained.push(event);
  }
  if(!selected.length)return state;
  const settled=applyWildsInput({...state,pendingTravelGrowthEvents:selected},{type:"settle-pending-travel-growth"});
  return {...settled,pendingTravelGrowthEvents:retained};
}

/** A hidden checkpoint can drain all earned travel, but yield between
 * batches. Unconsumed rows stay in the existing persisted play state. */
export function settleWildsCrewCheckpointSlice(state: PlayState, owner: string, trips: WildsCrewActiveTrips,
  limit: number, custody?: WildzCrewCustody | null) {
  return settleWildsCrewPendingGrowth(state, owner, trips, Math.min(4, limit), custody);
}

import type { PlayState } from "./game-state";
import { isDeeplyFrozenPlainProofData, isRetainedWorldProof, pinPlainProofData } from "./immutable-proof-data";

export const WILDS_WORLD_TRANSFER_PROOF_MAPS = ["constructionProjects", "constructionChunks", "constructionComponents",
  "constructionMaterialContributions", "constructionWorkContributions", "materialLots", "creations", "creationEvents",
  "harvestedSources", "constructionSites", "structures", "constructionCommandReceipts", "buildingClearances",
  "burrows", "constructionRecoverySources", "consumedMaterialLots", "reservedMaterialLots", "storedMaterialLots"] as const;

type World = PlayState["ownedWorldAdditions"];
export type HeldArchive = Partial<Pick<World,typeof WILDS_WORLD_TRANSFER_PROOF_MAPS[number]>> & Pick<PlayState,"quarantinedInventory">;

// Compare only the private structured clones from IDB / postMessage to
// deeply immutable source rows. No digest, id or serialized flag can match
// a different body. Reject unusual descriptors without evaluating accessors.
function exact(held:unknown, incoming:unknown, depth=0):boolean {
  if (Object.is(held,incoming)) return true;
  if (depth>64 || !held || !incoming || typeof held!=="object" || typeof incoming!=="object"
    || Object.getPrototypeOf(held)!==Object.getPrototypeOf(incoming)) return false;
  // The wire reader inspected every descriptor on both frozen trees.
  // Dense arrays and enumerable string properties are their only fields.
  if (isRetainedWorldProof(held) && isRetainedWorldProof(incoming)) {
    const keys=Object.keys(held), other=Object.keys(incoming);
    if (keys.length!==other.length) return false;
    for (let i=0;i<keys.length;i++) {
      const key=keys[i]!;
      if (other[i]!==key || !exact((held as Record<string,unknown>)[key],
          (incoming as Record<string,unknown>)[key],depth+1)) return false;
    }
    return true;
  }
  const keys=Reflect.ownKeys(held), other=Reflect.ownKeys(incoming);
  if (keys.length!==other.length) return false;
  for(let i=0;i<keys.length;i++){
    const key=keys[i]!;
    if (other[i]!==key || typeof key!=="string") return false;
    const left=Object.getOwnPropertyDescriptor(held,key), right=Object.getOwnPropertyDescriptor(incoming,key);
    if (!left || !right || !("value" in left) || !("value" in right) || left.enumerable!==right.enumerable
        || !exact(left.value,right.value,depth+1)) return false;
  }
  return true;
}

export function captureArchive(state:Pick<PlayState,"ownedWorldAdditions"|"quarantinedInventory">):HeldArchive {
  const world=state.ownedWorldAdditions;
  const held:HeldArchive = {quarantinedInventory:state.quarantinedInventory};
  for (const name of WILDS_WORLD_TRANSFER_PROOF_MAPS) {
    if (world[name]) Object.assign(held,{[name]:world[name]});
  }
  return held;
}

function matchRows<T extends object>(held:T|undefined, next:T|undefined):T|undefined {
  if (!held || !next || held===next) return next;
  let copy:T|undefined;
  for (const key of Object.keys(next) as (keyof T)[]) {
    const prior=held[key];
    if (!prior || prior===next[key] || !isDeeplyFrozenPlainProofData(prior) || !exact(prior,next[key])) continue;
    copy ??= Array.isArray(next) ? next.slice() as T : {...next};
    copy[key]=prior;
  }
  return copy ?? next;
}

export function reuseArchive(state:PlayState, held:HeldArchive|undefined):PlayState {
  const world=state.ownedWorldAdditions;
  if(!held || !world) return state;
  const quarantine=matchRows(held.quarantinedInventory,state.quarantinedInventory);
  let restored = world;
  // Preserve exact immutable rows through the same world projector even
  // when a private worker or IndexedDB clone has lost object identity.
  for (const name of WILDS_WORLD_TRANSFER_PROOF_MAPS) {
    const table = matchRows<object>(held[name],world[name]);
    if (table === world[name]) continue;
    if (restored === world) restored = {...world};
    Object.assign(restored,{[name]:table});
  }
  if (restored===world && quarantine===state.quarantinedInventory) return state;
  return {...state,...(quarantine?{quarantinedInventory:quarantine}:{}),ownedWorldAdditions:restored};
}

export function pinReceivedQuarantine(state:Pick<PlayState,"quarantinedInventory">) {
  if (Array.isArray(state.quarantinedInventory)) for (const card of state.quarantinedInventory) pinPlainProofData(card);
}

// Transport may offer a prior immutable row. Match every property before
// sharing the object. An identifier alone can only locate a candidate.
export function exactHeldRow(prior: unknown, row: unknown) {
  return isDeeplyFrozenPlainProofData(prior) && exact(prior,row);
}

// A worker may reuse only a private snapshot it already received for the
// same owner and request version. These references grant no admission.
// These projections may be shared only after the owning normalizer has
// produced an immutable result. None of the entries grants admission.
export const projectedPlayerFields = ["companionProgress","capturedHotspotIds","discoveredCardIds",
  "pendingSyncAssetIds","fusionCooldowns","ascensionCatalysts","bondCooldowns","civicEvents",
  "adventureConditions","hearttreeConditions","playerLivestock","ecologyEvents","raidEvents",
  "hearttreeReceipts"] as const;
const playerFields = [...projectedPlayerFields,"livingProgress","pendingTravelGrowthEvents","quarantinedInventory","playerNourishment","journeyJournal","explorationAtlas"] as const;
type PlayerField = typeof playerFields[number];
export type PlayerFields = Partial<Pick<PlayState,PlayerField>>;
export type PlayerFieldReuse = { base:string; fields:PlayerField[] };

export function pinTransferredPlayerFields(state:PlayerFields, keys:PlayerField[]) {
  for (const key of keys) {
    if (!playerFields.includes(key) || key==="explorationAtlas") throw Error("wildz_player_fields_invalid");
    if (state[key]) pinPlainProofData(state[key]);
  }
}

export function playerFieldBase(state:PlayerFields, sync=false) {
  const result:PlayerFields = {};
  for (const key of playerFields) {
    // Sync already sends a territory delta against its own atlas baseline.
    if (sync && key==="explorationAtlas") continue;
    const field = state?.[key];
    if (!field || typeof field!=="object") continue;
    if (isDeeplyFrozenPlainProofData(field)) Object.assign(result,{[key]:field});
    else if (key==="quarantinedInventory" && Array.isArray(field) && field.length) {
      const copy = field.slice();
      if (Object.keys(field).length===field.length && copy.every(row=>isDeeplyFrozenPlainProofData(row)))
        Object.assign(result,{[key]:Object.freeze(copy)});
    }
  }
  return result;
}

export function sharedPlayerFields(held:PlayerFields|undefined, current:PlayerFields, base?:string|null, compareCommit=false) {
  if (!held || !base) return;
  const fields = playerFields.filter(key=>{
    const before = held[key], next = current[key];
    if (!before || !next) return false;
    if (before===next) return true;
    // Only a worker may walk a normalized result to compare it to its
    // private input. On the UI thread compare retained identities only.
    if (compareCommit) return exactHeldRow(before,next);
    return key==="quarantinedInventory" && Array.isArray(before) && Array.isArray(next)
      && before.length===next.length && before.every((card,i)=>card===next[i]);
  });
  return fields.length ? {base,fields} : undefined;
}

export function omitPlayerFields<T extends PlayerFields>(state:T, reuse?:PlayerFieldReuse):T {
  if (!reuse) return state;
  const copy = {...state};
  for (const key of reuse.fields) delete copy[key];
  return copy;
}

export function restorePlayerFields<T extends PlayerFields>(state:T, reuse:PlayerFieldReuse|undefined,
  base:string|undefined, held:PlayerFields|undefined):T {
  if (!reuse) return state;
  if (!base || reuse.base!==base || !held || !Array.isArray(reuse.fields) || !reuse.fields.length)
    throw Error("wildz_player_fields_version_invalid");
  const copy = {...state};
  for (const key of reuse.fields) {
    if (!playerFields.includes(key) || Object.hasOwn(copy,key) || !held[key]) throw Error("wildz_player_fields_conflict");
    Object.assign(copy,{[key]:held[key]});
  }
  return copy;
}

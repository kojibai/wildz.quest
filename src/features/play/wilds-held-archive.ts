import type { PlayState } from "./game-state";
import { isDeeplyFrozenPlainProofData, pinPlainProofData } from "./immutable-proof-data";

type World = PlayState["ownedWorldAdditions"];
export type HeldArchive = Pick<World,"creations"|"creationEvents"|"burrows"> & Pick<PlayState,"quarantinedInventory">;

// Compare only the private structured clones from IDB / postMessage to
// deeply immutable source rows. No digest, id or serialized flag can match
// a different body. Reject unusual descriptors without evaluating accessors.
function exact(held:unknown, incoming:unknown, depth=0):boolean {
  if (Object.is(held,incoming)) return true;
  if (depth>64 || !held || !incoming || typeof held!=="object" || typeof incoming!=="object"
    || Object.getPrototypeOf(held)!==Object.getPrototypeOf(incoming)) return false;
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

export function captureArchive(state:PlayState):HeldArchive {
  const {creations,creationEvents,burrows}=state.ownedWorldAdditions;
  return {creations,creationEvents,burrows,quarantinedInventory:state.quarantinedInventory};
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
  const creations=matchRows(held.creations,world.creations);
  const creationEvents=matchRows(held.creationEvents,world.creationEvents);
  const burrows=matchRows(held.burrows,world.burrows);
  if (world.creations===creations && world.creationEvents===creationEvents && world.burrows===burrows &&
    quarantine===state.quarantinedInventory) return state;
  return {...state,...(quarantine?{quarantinedInventory:quarantine}:{}),ownedWorldAdditions:{...world,
    ...(creations?{creations}:{}),...(creationEvents?{creationEvents}:{}),...(burrows?{burrows}:{})}};
}

export function pinReceivedQuarantine(state:PlayState) {
  if (Array.isArray(state.quarantinedInventory)) for (const card of state.quarantinedInventory) pinPlainProofData(card);
}

// Transport may offer a prior immutable row. Match every property before
// sharing the object. An identifier alone can only locate a candidate.
export function exactHeldRow(prior: unknown, row: unknown) {
  return isDeeplyFrozenPlainProofData(prior) && exact(prior,row);
}

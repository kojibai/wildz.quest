import {
  rememberAdmittedWildsCardVerification,
  verifyAnyWildsCard,
  type PortableCardAsset
} from "./portable-card";
import { freezeProofData, isDeeplyFrozenPlainProofData } from "./immutable-proof-data";

declare const admittedInventoryBrand: unique symbol;

export type AdmittedWildsInventory = Readonly<{ [admittedInventoryBrand]: true }>;

type AdmittedInventoryRecord = Readonly<{
  actorId: string;
  inventory: PortableCardAsset[];
}>;

const admittedCards = new WeakSet<PortableCardAsset>();
const admittedInventories = new WeakSet<readonly PortableCardAsset[]>();
// Only exact, dense, deeply immutable sequences can omit future scans.
// Mutable arrays are still inspected on each dispatch, even if previously admitted.
const pinnedInventories = new WeakSet<readonly PortableCardAsset[]>();
export function isPinnedWildsInventory(inventory: readonly PortableCardAsset[]) {
  if (pinnedInventories.has(inventory)) return true;
  if (!Object.isFrozen(inventory) || !admittedInventories.has(inventory) || !isDeeplyFrozenPlainProofData(inventory)) return false;
  for (let i=0;i<inventory.length;i++) {
    if (!Object.hasOwn(inventory,i) || !admittedCards.has(inventory[i]!)) return false;
  }
  pinnedInventories.add(inventory);
  return true;
}
const admittedHandles = new WeakMap<object, AdmittedInventoryRecord>();
let verifierCalls = 0;
let checkpointRestores = 0;

function rememberAdmittedCard(asset: PortableCardAsset) {
  if (admittedCards.has(asset)) return;
  freezeProofData(asset);
  if (!isDeeplyFrozenPlainProofData(asset)) return;
  admittedCards.add(asset);
  rememberAdmittedWildsCardVerification(asset);
}

/** The one explicit proof boundary for externally supplied cards. */
export function verifyAndAdmitWildsCard(asset: PortableCardAsset) {
  // Count every explicit boundary call, including a hit. The portable
  // verifier's execution counter measures actual proof work separately.
  verifierCalls += 1;
  if (admittedCards.has(asset)) return true;
  // Verify the final immutable candidate once, so private verifier provenance
  // belongs to the same object that admission retains.
  freezeProofData(asset);
  if (!isDeeplyFrozenPlainProofData(asset)) return false;
  const verified = verifyAnyWildsCard(asset, { useContentCache: false }).ok;
  if (verified) rememberAdmittedCard(asset);
  return verified;
}

/** Carries admission across a new array only when every exact card object is already admitted. */
export function retainAdmittedWildsInventory(inventory: PortableCardAsset[]) {
  if (isPinnedWildsInventory(inventory) || inventory.every((asset) => admittedCards.has(asset))) admittedInventories.add(inventory);
  return inventory;
}

/** Records cards created by Wildz's own deterministic proof sealer or verified migration. */
export function admitLocallySealedWildsInventory(inventory: PortableCardAsset[]) {
  for (const asset of inventory) rememberAdmittedCard(asset);
  admittedInventories.add(inventory);
  return inventory;
}

export function isAdmittedWildsCard(asset: PortableCardAsset) {
  return admittedCards.has(asset);
}

export function createAdmittedWildsInventory(
  inventory: PortableCardAsset[],
  actorId: string
): AdmittedWildsInventory | null {
  if (!actorId.trim() || !admittedInventories.has(inventory) || (!isPinnedWildsInventory(inventory) && !inventory.every((asset) => admittedCards.has(asset)))) return null;
  const handle = Object.freeze({}) as AdmittedWildsInventory;
  admittedHandles.set(handle, Object.freeze({ actorId, inventory }));
  return handle;
}

export function restoreAdmittedWildsInventory(handle: AdmittedWildsInventory | undefined, actorId: string) {
  if (!handle) return null;
  const admitted = admittedHandles.get(handle);
  if (!admitted || admitted.actorId !== actorId) return null;
  checkpointRestores += 1;
  return admitted.inventory;
}

export function admittedInventoryDiagnostics() {
  return Object.freeze({ verifierCalls, checkpointRestores });
}

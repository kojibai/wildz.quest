import { isAdmittedWildsCard, verifyAndAdmitWildsCard } from "../../features/play/admitted-inventory";
import type { PortableCardAsset } from "../../features/play/portable-card";
import { restoreWildzWorkerPredecessor } from "../../features/identity/wildz-inventory-memory";
import { createWildzContinuityDatabase, type WildzContinuityDatabase } from "../storage/wildz-indexed-db";

let local: WildzContinuityDatabase | undefined;

// A structured clone has no in-process admission. Only the existing owner
// reader can restore that admission, on a match of the complete ordered
// bytes. A miss leaves the cards unadmitted for the ordinary verifier.
export async function restoreWorkerInventory(owner: {keyId:string; actorId:string}, cards: PortableCardAsset[],
  database?: WildzContinuityDatabase) {
  if (!cards.length || cards.every(isAdmittedWildsCard) || (!database && !globalThis.indexedDB)) return;
  await restoreWildzWorkerPredecessor(database ?? (local ??= createWildzContinuityDatabase()), owner, cards);
}

export function admitWorkerCards(cards: PortableCardAsset[], error: string) {
  for (const card of cards) {
    if (!card || (!isAdmittedWildsCard(card) && !verifyAndAdmitWildsCard(card))) throw Error(error);
  }
}

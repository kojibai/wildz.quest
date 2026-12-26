import { WILDZ_OWNERSHIP_RECONCILE_MAX_ASSETS } from "../../lib/receiz/wildz-ownership-reconcile";
import { sameWildzPlayerCoordinate } from "../../lib/receiz/wildz-player-coordinate";
import { retainVerifiedWildzUploadOwnershipClaims, verifyWildzPublishedOwnershipClaims, wildzUploadCardRootDigest } from "../../lib/receiz/wildz-upload-ownership";
import { createWildzTransferReader, recoverSentWildzCard } from "../../lib/receiz/wilds-card-transfer-projection";
import type { WildzContinuityDatabase } from "../../lib/storage/wildz-indexed-db";
import type { PlayState } from "../play/game-state";
import { WILDZ_OWNERSHIP_REFRESH_EVENT } from "./wildz-live-ownership";

export function recoverWildzLoginGallery(database: WildzContinuityDatabase, session: {keyId:string;actorId:string},
  inventory: PlayState["inventory"], signal: AbortSignal, current: () => boolean) {
  const read = createWildzTransferReader(signal,current,async () => {
    const {authorizeWildsWalletReadWithIdentity} = await import("../play/wallet/wilds-wallet-read-authorization");
    return !signal.aborted && current() && authorizeWildsWalletReadWithIdentity(session.keyId);
  });
  return recoverWildzGalleryContinuity(database,session.actorId,inventory,signal,current,globalThis.fetch,
    (db,owner,card,live)=>recoverSentWildzCard(db,owner,card,live,read));
}

// Post-paint, once per login. Never feed a public owner, card list or
// disappearance into active custody. Only the original can trigger a refresh.
export async function recoverWildzGalleryContinuity(
  database: WildzContinuityDatabase, owner: string, inventory: PlayState["inventory"],
  signal: AbortSignal, current: () => boolean, fetcher = globalThis.fetch,
  recover = recoverSentWildzCard, refresh = () => window.dispatchEvent(new Event(WILDZ_OWNERSHIP_REFRESH_EVENT))
) {
  const live = () => !signal.aborted && current();
  for (let i=0; live() && i<inventory.length; i+=WILDZ_OWNERSHIP_RECONCILE_MAX_ASSETS) {
    const cards = new Map(inventory.slice(i,i+WILDZ_OWNERSHIP_RECONCILE_MAX_ASSETS).map(card=>[card.id,card]));
    const response = await fetcher("/api/market/ownership/reconcile",{
      method:"POST", credentials:"same-origin", cache:"no-store", signal,
      headers:{"content-type":"application/json","x-wildz-ownership-view":"restore"},
      body:JSON.stringify({assetIds:[...cards.keys()]})
    });
    if (!live() || !response.ok) return;
    const data = await response.json();
    if (!live() || data?.status !== "ready" || typeof data.owner !== "string" ||
      !sameWildzPlayerCoordinate(owner,data.owner) || !Array.isArray(data.candidates) || !Array.isArray(data.uploads)) return;

    // Exact-byte replay protection only. A signed upload carries no release.
    if (data.uploads.length) {
      const signed = await verifyWildzPublishedOwnershipClaims(data.uploads);
      const uploads = signed.filter(({claim})=>{
        const card = cards.get(claim.assetId);
        return card && !sameWildzPlayerCoordinate(owner,claim.ownerReceizId) && wildzUploadCardRootDigest(card) === claim.cardRootDigest;
      });
      if (live() && uploads.length) await retainVerifiedWildzUploadOwnershipClaims(database,uploads,"source-only");
    }
    let changed = false;
    for (const id of new Set<unknown>(data.candidates)) {
      if (!live()) return;
      const card = typeof id === "string" && cards.get(id);
      if (!card) continue;
      const admitted = await recover(database,owner,card,live).catch(()=>false);
      if (admitted) changed = true;
    }
    if (changed && live()) refresh();
  }
}

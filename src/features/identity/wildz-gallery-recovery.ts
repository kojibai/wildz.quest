import { WILDZ_OWNERSHIP_RECONCILE_MAX_ASSETS } from "../../lib/receiz/wildz-ownership-reconcile";
import type { WildzContinuitySnapshot } from "../../lib/receiz/wildz-identity-adapter";
import { parseWildzPlayerCoordinate, sameWildzPlayerCoordinate } from "../../lib/receiz/wildz-player-coordinate";
import { retainVerifiedWildzUploadOwnershipClaims, verifyWildzPublishedOwnershipClaims, wildzUploadCardRootDigest } from "../../lib/receiz/wildz-upload-ownership";
import { createWildzTransferReader, recoverSentWildzCard } from "../../lib/receiz/wilds-card-transfer-projection";
import type { WildzContinuityDatabase } from "../../lib/storage/wildz-indexed-db";
import type { PlayState } from "../play/game-state";
import { WILDZ_OWNERSHIP_REFRESH_EVENT } from "./wildz-live-ownership";

export async function recoverWildzLoginGallery(database: WildzContinuityDatabase, session: {keyId:string;actorId:string},
  inventory: PlayState["inventory"], signal: AbortSignal, current: () => boolean,
  snapshot: () => WildzContinuitySnapshot | null, restored: boolean) {
  const read = createWildzTransferReader(signal,current,async () => {
    const {authorizeWildsWalletReadWithIdentity} = await import("../play/wallet/wilds-wallet-read-authorization");
    return !signal.aborted && current() && authorizeWildsWalletReadWithIdentity(session.keyId);
  });
  const unresolved = new Set<string>();
  const gallery = recoverWildzGalleryContinuity(database,session.actorId,inventory,signal,current,globalThis.fetch,
    async (db,owner,card,live)=>{
      const found = await recoverSentWildzCard(db,owner,card,live,read).catch(()=>false);
      if (!found && live()) unresolved.add(card.id);
      return found;
    });
  const owner = parseWildzPlayerCoordinate(session.actorId)?.profileHandle;
  const recover = async (ids: Set<string>) => {
    if (!owner || !current() || !ids.size) return;
    const {readPrivateGiftHistory} = await import("./wildz-private-gift-history");
    const card = (id:string) => snapshot()?.playState?.inventory.find(item=>item.id===id);
    await readPrivateGiftHistory({owner,keyId:session.keyId,ids,signal,current,async needed(id,sourceSha) {
      const item = card(id);
      if (!item || !current()) return false;
      const {readTransferMemory} = await import("./wildz-transfer-memory");
      const held = (await readTransferMemory(database,[item])).heads.get(id);
      return current() && (!held || (held.source==="native" && held.artifact===sourceSha));
    },async open(id,messages) {
      const {recoverDeliveredWildsGifts} = await import("../play/wallet/wilds-wallet-gift-restore");
      await recoverDeliveredWildsGifts({
        database, owner, keyId:session.keyId, messages, current,
        custody:()=>snapshot()?.crewCustody ?? null,
        card:assetId=>id===assetId ? card(id) : undefined,
        release:()=>window.dispatchEvent(new Event(WILDZ_OWNERSHIP_REFRESH_EVENT))
      });
    }});
  };
  // Restoring an identity must work even if no one has published a gallery.
  // On ordinary reopen only pursue unresolved overlapping public entries.
  if (restored) await Promise.allSettled([gallery,recover(new Set(inventory.map(card=>card.id)))]);
  else {
    await gallery;
    await recover(unresolved);
  }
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

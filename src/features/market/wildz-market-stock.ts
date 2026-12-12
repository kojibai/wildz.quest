import type { WildsWalletAssetSendAsset as Asset, WildsWalletAssetSendSelection as Selection } from "../play/wallet/wilds-wallet-asset-send";
import { WILDS_RESOURCE_PACKAGE_MAX_MEMBERS as limit } from "../play/wilds-resource-package-limits";
import type { WildzMarketSellableV128 as Sellable } from "./wildz-market-service-v128";
import { canonicalPortableCardJson } from "../play/portable-card";

const inventoryIds = (asset: Extract<Asset,{kind:"inventory"}>) =>
  [...asset.materialLotIds,...asset.foodItemIds,...asset.resourceLotIds];

// Display only. Native qualification and source reservation still reopen the exact members.
export function projectSellableStock(held: readonly Selection[], locked: readonly Asset[]): Sellable[] {
  const creatures = new Set<string>(), packages = new Set<string>(), members = new Set<string>();
  for (const asset of locked) {
    if (asset.kind === "creature") creatures.add(asset.assetId);
    else if (asset.kind === "package") packages.add(asset.packageId);
    else for (const id of inventoryIds(asset)) members.add(id);
  }
  return held.map(selection => {
    let asset = selection.asset;
    let blocked: boolean;
    let maxQuantity: number | undefined;
    if (asset.kind === "creature") blocked = creatures.has(asset.assetId);
    else if (asset.kind === "package") blocked = packages.has(asset.packageId);
    else if (selection.adjustableQuantity) {
      const available = {...asset,materialLotIds: asset.materialLotIds.filter(id=>!members.has(id)).slice(0,limit),
        foodItemIds:asset.foodItemIds.filter(id=>!members.has(id)).slice(0,limit)};
      const count = available.materialLotIds.length + available.foodItemIds.length;
      blocked = !count || !!asset.resourceLotIds.length || !!available.foodItemIds.length === !!available.materialLotIds.length;
      if (!blocked) { asset = available; maxQuantity = count; }
    } else blocked = inventoryIds(asset).some(id=>members.has(id));
    return {id:selection.id,title:selection.label,kind:asset.kind,asset,summary:selection.detail??selection.label,
      ...(maxQuantity ? {maxQuantity} : {}),
      ...(blocked ? {disabledReason:"This source has an active listing or an exact listing continuation."} : {})};
  });
}

export function sellableBatch(row:Sellable, quantity:number):Sellable | null {
  if (!row.maxQuantity) return row;
  const {asset} = row;
  if (asset.kind!=="inventory" || !Number.isSafeInteger(quantity) || quantity<1 || quantity>row.maxQuantity || quantity>limit) return null;
  return {...row,title:quantity+" × "+row.title,asset:{...asset,
    foodItemIds:asset.foodItemIds.slice(0,quantity),materialLotIds:asset.materialLotIds.slice(0,quantity)}};
}

// Resolve the exact selected IDs against current holdings, even when the order
// has changed. Never replace a missing member with a different unit on retry.
export function resolveHeldSelection(held: readonly Selection[], requested: Asset, previousSummary?: string): Selection | undefined {
  const exact = canonicalPortableCardJson(requested);
  for (const row of held) {
    const asset = row.asset;
    if (asset.kind!==requested.kind) continue;
    if (asset.kind==="creature" && requested.kind==="creature" && asset.assetId!==requested.assetId) continue;
    if (asset.kind==="package" && requested.kind==="package" && asset.packageId!==requested.packageId) continue;
    if (row.adjustableQuantity && asset.kind==="inventory" && requested.kind==="inventory") {
      const ids = inventoryIds(requested);
      if (!ids.length || ids.length>limit || new Set(ids).size!==ids.length || requested.resourceLotIds.length ||
          !!requested.foodItemIds.length===!!requested.materialLotIds.length) continue;
      const available = new Set(requested.foodItemIds.length ? asset.foodItemIds : asset.materialLotIds);
      if (ids.every(id=>available.has(id))) {
        // Pre-batch listings used the bare name. Reconstruct that exact summary
        // only when it still matches the held group, never arbitrary seller text.
        const label = previousSummary === row.label ? row.label : ids.length+" × "+row.label;
        return {...row,asset:requested,quantity:ids.length,label};
      }
      continue;
    }
    if (canonicalPortableCardJson(asset)===exact) return row;
  }
}

export const sellPageSize = 40;
export function sellPage(stock:readonly Sellable[], query:string, page:number) {
  const term=query.trim().toLowerCase();
  const matches=term ? stock.filter(row=>row.title.toLowerCase().includes(term) ||
    row.id.toLowerCase().includes(term) || row.kind.includes(term)) : stock;
  const start=Math.min(Math.max(page,0),Math.max(0,Math.ceil(matches.length/sellPageSize)-1))*sellPageSize;
  return {rows:matches.slice(start,start+sellPageSize),start,total:matches.length};
}

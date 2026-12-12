import { WILDS_RESOURCE_PACKAGE_MAX_MEMBERS } from "../wilds-resource-package-limits";
import { parseWildzPlayerCoordinate, sameWildzPlayerCoordinate } from "@/lib/receiz/wildz-player-coordinate";

export type WildsWalletAssetSendAsset =
  | Readonly<{ kind: "creature"; assetId: string }>
  | Readonly<{ kind: "inventory"; foodItemIds: readonly string[]; materialLotIds: readonly string[]; resourceLotIds: readonly string[] }>
  | Readonly<{ kind: "package"; packageId: string }>;

export type WildsWalletAssetSendRequest = Readonly<{ attemptId: string; recipientHandle: string; asset: WildsWalletAssetSendAsset }>;
export type WildsWalletAssetSendResult = Readonly<{ status: "sent" | "pending" | "failed"; message: string; retryable?: boolean }>;
export type WildsWalletAssetSendSelection = Readonly<{ id: string; label: string; detail?: string; quantity: number; adjustableQuantity?: boolean; asset: WildsWalletAssetSendAsset }>;
export type WildsWalletAssetSend = (request: WildsWalletAssetSendRequest) => Promise<WildsWalletAssetSendResult>;

export function createWildsWalletAssetSendReview(selection: WildsWalletAssetSendSelection, recipient: string, quantity: number, attemptId: string, selfHandle?: string | null) {
  const coordinate = parseWildzPlayerCoordinate(recipient);
  if (!coordinate) throw Error("Enter a valid Receiz username.");
  if (selfHandle && sameWildzPlayerCoordinate(coordinate.profileHandle, selfHandle)) throw Error("Choose another user to receive this asset.");
  const maximum = selection.adjustableQuantity ? Math.min(selection.quantity, WILDS_RESOURCE_PACKAGE_MAX_MEMBERS) : selection.quantity;
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > maximum || !selection.adjustableQuantity && quantity !== selection.quantity) throw Error("Choose an available whole quantity.");
  if (!attemptId) throw Error("A send attempt is required.");
  if (selection.adjustableQuantity) {
    const source = selection.asset;
    if (source.kind !== "inventory" || source.resourceLotIds.length || !!source.materialLotIds.length === !!source.foodItemIds.length
      || source.materialLotIds.length + source.foodItemIds.length !== selection.quantity) throw Error("Select the available items again.");
  }
  const asset = selection.asset.kind === "inventory" ? Object.freeze({
    ...selection.asset,
    foodItemIds: Object.freeze(selection.asset.foodItemIds.slice(0, selection.adjustableQuantity ? quantity : undefined)),
    materialLotIds: Object.freeze(selection.asset.materialLotIds.slice(0, selection.adjustableQuantity ? quantity : undefined)),
    resourceLotIds: Object.freeze([...selection.asset.resourceLotIds])
  }) : Object.freeze({ ...selection.asset });
  return Object.freeze({ label: selection.label, detail: selection.detail, quantity,
    request: Object.freeze({ attemptId, recipientHandle: coordinate.profileHandle, asset }) });
}

// One review may authorize several independent native gifts. No larger
// package or new settlement format is admitted. Freeze every offer up front.
export function reviewWildsWalletGifts(selection: WildsWalletAssetSendSelection, recipient: string, quantity: number, attemptId: string, self?: string | null) {
  const size = WILDS_RESOURCE_PACKAGE_MAX_MEMBERS;
  const source = selection.asset;
  if (!selection.adjustableQuantity || source.kind !== "inventory") {
    return Object.freeze([createWildsWalletAssetSendReview(selection, recipient, quantity, attemptId, self)]);
  }
  const ids = source.materialLotIds.length ? source.materialLotIds : source.foodItemIds;
  if (ids.length !== selection.quantity || source.resourceLotIds.length || source.materialLotIds.length && source.foodItemIds.length
    || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > ids.length) throw Error("Choose an available whole quantity.");
  const chosen = ids.slice(0, quantity);
  if (new Set(chosen).size !== quantity || chosen.some(id => !id || id.length > 800)) throw Error("Select distinct available items again.");
  const offers = [];
  for (let start = 0; start < quantity; start += size) {
    const members = chosen.slice(start, start + size);
    const asset = { ...source, materialLotIds: source.materialLotIds.length ? members : [], foodItemIds: source.foodItemIds.length ? members : [] };
    const id = start ? `${attemptId}:${start / size}` : attemptId;
    offers.push(createWildsWalletAssetSendReview({ ...selection, quantity: members.length, asset }, recipient, members.length, id, self));
  }
  return Object.freeze(offers);
}

export async function submitWildsWalletGifts(offers: ReturnType<typeof reviewWildsWalletGifts>, send: WildsWalletAssetSend,
  start: number, current: () => boolean, progress: (index: number) => void): Promise<WildsWalletAssetSendResult> {
  for (let index = start; index < offers.length; index++) {
    if (!current()) return { status: "pending", message: "Review the original offers in Wallet before continuing." };
    let result: WildsWalletAssetSendResult;
    try {
      result = await send(offers[index]!.request);
    } catch {
      result = { status: "pending", retryable: false, message: "Delivery is uncertain. Check Wallet before sending again." };
    }
    if (result.status !== "sent") {
      if (!index && offers.length === 1) return result;
      return { ...result, message: `${index} of ${offers.length} offers submitted. Offer ${index + 1} stopped. ${result.message}` };
    }
    progress(index + 1);
    if (offers.length === 1) return result;
  }
  return { status: "sent", message: `${offers.length} gift offers submitted. Each needs separate acceptance in Wallet.` };
}

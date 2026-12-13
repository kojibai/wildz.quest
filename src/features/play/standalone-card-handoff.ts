import { verifyAnyWildsCard, type PortableCardAsset } from "./portable-card";

const HANDOFF_PREFIX = "receiz:wildz:standalone-card:v1:";

type CardHandoffStorage = Pick<Storage, "getItem" | "removeItem" | "setItem">;

function browserSessionStorage(): CardHandoffStorage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function handoffKey(assetId: string) {
  return `${HANDOFF_PREFIX}${assetId}`;
}

export function rememberStandaloneWildzCard(
  asset: PortableCardAsset,
  storage: CardHandoffStorage | null = browserSessionStorage()
) {
  if (!storage) return false;
  try {
    if (!verifyAnyWildsCard(asset).ok) return false;
    storage.setItem(handoffKey(asset.id), JSON.stringify(asset));
    return true;
  } catch {
    return false;
  }
}

export function recallStandaloneWildzCard(
  assetId: string,
  storage: CardHandoffStorage | null = browserSessionStorage()
): PortableCardAsset | null {
  if (!storage) return null;
  try {
    const serialized = storage.getItem(handoffKey(assetId));
    if (!serialized) return null;
    const asset = JSON.parse(serialized) as PortableCardAsset;
    if (asset.id !== assetId || !verifyAnyWildsCard(asset).ok) {
      storage.removeItem(handoffKey(assetId));
      return null;
    }
    return structuredClone(asset);
  } catch {
    try { storage.removeItem(handoffKey(assetId)); } catch { /* Storage cleanup is best effort. */ }
    return null;
  }
}

// One in-memory view for a same-tab Next transition. Never write a public QR
// card to the owner/Vault storage above. No listing, seller or approval data.
export type MarketView = Readonly<{
  asset: PortableCardAsset;
  digest: string;
  qr: string;
  movement?: import("../market/WildzValueChart").ChartMovement;
  estimate?: import("../market/wildz-market-value").WildzMarketValueRead;
}>;
let pendingView: MarketView | undefined;

export function carryCardToMarket(asset: PortableCardAsset, estimate?: MarketView["estimate"], qr="", movement?:MarketView["movement"]) {
  if (typeof window === "undefined") return;
  pendingView = undefined;
  if (!verifyAnyWildsCard(asset).ok) return;
  const digest = asset.proof.digest;
  const matches = estimate?.status === "ready" && estimate.value.assetId === asset.id && estimate.value.proofDigest === digest;
  pendingView = {asset,digest,qr,estimate:matches ? estimate : undefined,movement:matches ? movement : undefined};
  return pendingView;
}

export function marketCardView(id?: string) {
  if (!pendingView || id !== pendingView.asset.id || pendingView.digest !== pendingView.asset.proof.digest) return;
  return pendingView;
}

// Reattach on a React effect remount, without overriding a newer navigation.
export function retainMarketCardView(view: MarketView) {
  pendingView ??= view;
  return () => releaseMarketCardView(view);
}

export function releaseMarketCardView(view: MarketView) {
  if (pendingView === view) pendingView = undefined;
}

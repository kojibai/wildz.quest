"use client";

import { useStudioRevision } from "../../wardrobe/use-studio-revision";
import type { WildsActivityEntry } from "./wilds-activity-history";
import type { WildsLivingOperationPlanV1 } from "../wilds-living-operation";
import type { StylePurchase } from "../../wardrobe/custody";
import React, { useEffect, useState, useRef, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Wallet, Send, QrCode, Boxes, ArrowLeftRight, History, Gift } from "lucide-react";
import { RECEIZ_SDK_VERSION } from "@receiz/sdk";
import type { WildsWalletControllerState, WildsWalletPage, WildsWalletPresentationState } from "./wilds-wallet-controller";
import { PhiNetworkMark } from "./PhiNetworkMark";
import { WildsWalletAssets } from "./WildsWalletAssets";
import { WildsWalletLedger } from "./WildsWalletLedger";
import { WildsWalletOverview } from "./WildsWalletOverview";
import { WildsWalletReceive } from "./WildsWalletReceive";
import { WildsWalletSend, type WildsWalletSendActions } from "./WildsWalletSend";
import type { PortableCardAsset } from "@/features/play/portable-card";
import type { AdventureCardCondition } from "@/features/play/adventure/card-condition";
import type { WildzPreparedIdentityOwnedCard } from "@/lib/receiz/wildz-identity-adapter";
import type { WildsResourceLotV1 } from "@/features/play/wilds-resource-lot";
import type { WildsMaterialLotV1, WildsStewardPhiAwardV1 } from "@/features/play/wilds-steward-construction";
import type { WildsNourishmentState } from "@/features/play/wilds-nourishment";
import type { ExchangeCard } from "@/features/play/WildsResourceExchange";
import type { WildsWalletAssetSend } from "./wilds-wallet-asset-send";
import { WildsWalletTrade } from "./WildsWalletTrade";
import type { WildsWalletApproveTrade, WildsWalletTradeExchangeResult, WildsWalletProposeTrade } from "./wilds-wallet-trade";
import type { WildsWalletTradeInboxItem } from "./wilds-wallet-trade-messaging";
import type { WildsWalletStagedTradeInboxItem } from "./wilds-wallet-staged-trade-inbox";
import type { WildsWalletStagedTradeIncomingAsset, WildsWalletStagedTradeAcceptIncomingAsset } from "./wilds-wallet-staged-trade-types";

const pages: readonly Readonly<{ page: WildsWalletPage; label: string; Icon: typeof Wallet }>[] = [
  { page: "overview", label: "Overview", Icon: Wallet }, { page: "send", label: "Send", Icon: Send },
  { page: "receive", label: "Receive", Icon: QrCode }, { page: "assets", label: "Assets", Icon: Boxes },
  { page: "trade", label: "Trade", Icon: ArrowLeftRight },
  { page: "ledger", label: "Ledger", Icon: History }
];

export function nextWildsWalletPageForKey(page: WildsWalletPage, key: string): WildsWalletPage | null {
  const index = pages.findIndex((item) => item.page === page);
  if (key === "Home") return pages[0]!.page;
  if (key === "End") return pages[pages.length - 1]!.page;
  if (key === "ArrowRight" || key === "ArrowDown") return pages[(index + 1) % pages.length]!.page;
  if (key === "ArrowLeft" || key === "ArrowUp") return pages[(index - 1 + pages.length) % pages.length]!.page;
  return null;
}

export function canCloseWildsWalletTerminal(state: WildsWalletControllerState) {
  return !["stage", "authorize-pending"].includes(state.transfer.phase) && state.transfer.authorizationPointerId === null;
}

export type WildsWalletTerminalActions = WildsWalletSendActions & Readonly<{
  onClose(): void;
  onNavigate(page: WildsWalletPage): void;
  onOpenVaultCard?(assetId: string): void;
  onRefresh(): void;
  onRequestReceive(amountPhiMicro?: string): void;
  onReturnToMessages?(): void;
}>;

const emptyRows: readonly never[] = [];
const emptyMap = {};

export function WildsWalletTerminal({ threads, actor, fundingScope, resumeFunding, actionHistory, livingOperations, cards = emptyRows, cardConditions = emptyMap, materialLots = emptyRows, ledgerMaterialLots, inventoryCounts, nourishment, resourceLots = emptyRows, resourceCards = emptyRows, stewardPhiAwards = emptyRows, onPrepareCard, onListCard, marketListedAssetIds, onSendCard, onSendMaterial, onSendResource, onSendAsset, onUnpackResourceCard, onProposeTrade, incomingTrades, incomingAgreements, incomingAssets, onAcceptIncomingAsset, nativeTradeResults, onApproveTrade, onRecoverTrade, publicUsername, state, ...actions }: {
  fundingScope?: { keyId: string; ownerHandle: string };
  resumeFunding?: boolean;
  actionHistory?: readonly WildsActivityEntry[];
  livingOperations?: Readonly<Record<string, WildsLivingOperationPlanV1>>;
  cards?: readonly PortableCardAsset[];
  cardConditions?: Readonly<Record<string, AdventureCardCondition>>;
  resourceLots?: readonly WildsResourceLotV1[];
  nourishment?: WildsNourishmentState;
  resourceCards?: readonly ExchangeCard[];
  onSendAsset?: WildsWalletAssetSend;
  onUnpackResourceCard?: (packageId: string) => Promise<void>;
  onProposeTrade?: WildsWalletProposeTrade;
  incomingTrades?: readonly WildsWalletTradeInboxItem[];
  incomingAgreements?: readonly WildsWalletStagedTradeInboxItem[];
  incomingAssets?: readonly WildsWalletStagedTradeIncomingAsset[];
  onAcceptIncomingAsset?: WildsWalletStagedTradeAcceptIncomingAsset;
  onApproveTrade?: WildsWalletApproveTrade;
  onRecoverTrade?: WildsWalletApproveTrade;
  nativeTradeResults?:Readonly<Record<string,WildsWalletTradeExchangeResult>>;
  materialLots?: readonly WildsMaterialLotV1[];
  threads?:readonly import("../wilds-messenger-core").WildsConversation[];
  actor?:string;
  ledgerMaterialLots?: readonly WildsMaterialLotV1[];
  stewardPhiAwards?: readonly WildsStewardPhiAwardV1[];
  onPrepareCard?: (asset: PortableCardAsset) => Promise<WildzPreparedIdentityOwnedCard>;
  onListCard?: (asset: PortableCardAsset, priceCents: number) => Promise<PortableCardAsset | null>;
  marketListedAssetIds?: readonly string[];
  onSendCard?: (asset: PortableCardAsset, targetHandle: string) => Promise<unknown>;
  onSendResource?: (resourceLot: WildsResourceLotV1, targetHandle: string) => Promise<Readonly<{ claimUrl: string }>>;
  onSendMaterial?: (materialLot: WildsMaterialLotV1, targetHandle: string) => Promise<Readonly<{ claimUrl: string }>>;
  inventoryCounts?: { resourceUnits: number; creatureCards: number; resourceUnitsPending?: boolean };
  publicUsername: string | null;
  state: WildsWalletPresentationState;
} & WildsWalletTerminalActions) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const keyId=fundingScope?.keyId, owner=fundingScope?.ownerHandle;
  const studioRevision=useStudioRevision(state.open ? keyId : undefined);
  const [history,setHistory]=useState<{keyId:string;owner:string;orders:StylePurchase[]}|null>(null);
  useEffect(()=>{
    if(!state.open || !keyId || !owner || (state.page!=="overview" && state.page!=="ledger")){setHistory(null);return;}
    const controller=new AbortController();
    const {signal}=controller;
    void import("../../wardrobe/custody").then(async({readStylePurchases})=>{
      if(signal.aborted)return;
      const orders=await readStylePurchases(keyId,owner,signal,state.page==="overview");
      if(!signal.aborted)setHistory({keyId,owner,orders});
    }).catch(()=>{ /* Local receipts can reopen independently of the wallet feed. */ });
    return ()=>controller.abort();
  },[state.open,state.page,keyId,owner,studioRevision]);
  const purchases=history && history.keyId===keyId && history.owner===owner ? history.orders : emptyRows;
  if (!state.open) return null;
  const moveTab = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    const next = nextWildsWalletPageForKey(state.page, event.key);
    if (!next) return;
    event.preventDefault();
    actions.onNavigate(next);
    const index = pages.findIndex((item) => item.page === next);
    window.requestAnimationFrame(() => tabRefs.current[index]?.focus());
  };
  const closeAllowed = canCloseWildsWalletTerminal(state);
  const authority = state.status === "idle" || state.status === "loading" ? "SYNCING" : state.status === "verified" || state.status === "source-verified" || (state.status === "authority-required" && state.edgeAuthorityVerified) ? "VERIFIED" : state.status === "offline-verified" ? (state.requestId !== null ? "SYNCING" : "LAST VERIFIED") : state.status === "authority-required" ? "AUTHORIZATION REQUIRED" : state.transfer.phase === "unknown" ? "RECOVERY PENDING" : "UNAVAILABLE";
  return <div className="wilds-wallet-layer" data-wallet-page={state.page}>
    <button aria-label="Close sovereign wallet" className="wilds-wallet-scrim" disabled={!closeAllowed} onClick={actions.onClose} tabIndex={-1} type="button" />
    <section aria-labelledby="wilds-wallet-terminal-title" aria-modal="true" className="wilds-wallet-terminal" role="dialog" tabIndex={-1}>
      <header className="wilds-wallet-terminal-header">
        <PhiNetworkMark className="wilds-wallet-phi-seal" />
        <span><small>YOUR WILDZ ACCOUNT</small><h1 id="wilds-wallet-terminal-title">Wallet</h1></span>
        <span className="wilds-wallet-identity"><b title={publicUsername ? `@${publicUsername}` : undefined}>{publicUsername ? `@${publicUsername}` : "PUBLIC HANDLE NOT AVAILABLE"}</b><small data-wallet-authority={authority.toLowerCase().replaceAll(" ", "-")}>{authority}</small></span>
        <button aria-label="Close sovereign wallet" disabled={!closeAllowed} onClick={actions.onClose} type="button">×</button>
      </header>
      <nav aria-label="Wallet terminal" data-wildz-lens="wallet" className="wilds-wallet-navigation" role="tablist">{pages.map((item, index) => <button aria-controls={`wilds-wallet-panel-${item.page}`} aria-selected={state.page === item.page} key={item.page} onClick={() => actions.onNavigate(item.page)} onKeyDown={moveTab} ref={(node) => { tabRefs.current[index] = node; }} role="tab" tabIndex={state.page === item.page ? 0 : -1} type="button"><item.Icon aria-hidden="true" size={17} strokeWidth={1.8}/><span>{item.label}</span></button>)}</nav>
      <main key={state.page} className="wilds-wallet-terminal-content" id={`wilds-wallet-panel-${state.page}`} role="tabpanel">
        {state.operationError ? <p className="wilds-wallet-state-strip" role="status">{state.operationError}</p> : null}
        {(state.page === "assets" || state.page === "send" && state.transfer.phase === "recipient") && <div className="wilds-wallet-send-kind" role="group" aria-label="What to send">
          <button type="button" aria-pressed={state.page === "send"} onClick={() => actions.onNavigate("send")}><Send size={16} aria-hidden="true"/>Send PHI</button>
          <button type="button" aria-pressed={state.page === "assets"} onClick={() => actions.onNavigate("assets")}><Boxes size={17} aria-hidden="true"/>Send assets</button>
        </div>}
        {(state.page === "overview" || state.page === "receive") && Boolean(incomingAssets?.length || incomingAgreements?.length) &&
          <button className="wilds-wallet-inbox-link" type="button" onClick={() => actions.onNavigate("trade")}>
            <Gift size={18} aria-hidden="true"/>{incomingAssets?.length ? "View incoming deliveries" : "Review gifts and exchanges"}<span>→</span>
          </button>}
        {state.page === "overview" ? <WildsWalletOverview fundingScope={fundingScope} resumeFunding={resumeFunding} inventoryCounts={inventoryCounts} ledgerProps={{ purchases, actionHistory, livingOperations, cards, materialLots: ledgerMaterialLots ?? materialLots, resourceLots, nourishment, resourceCards }} state={state} stewardPhiAwards={stewardPhiAwards} onNavigate={actions.onNavigate} onRefresh={actions.onRefresh} /> : null}
        {state.page === "send" ? <WildsWalletSend key={state.identityKey} fundingScope={fundingScope} state={state} {...actions} /> : null}
        {state.page === "receive" ? <WildsWalletReceive key={JSON.stringify([state.identityKey, publicUsername])} publicUsername={publicUsername} state={state} onRequestReceive={actions.onRequestReceive} /> : null}
        {state.page === "assets" ? <WildsWalletAssets key={JSON.stringify([state.identityKey, publicUsername])} cards={cards} cardConditions={cardConditions} inventoryCounts={inventoryCounts} materialLots={materialLots} nourishment={nourishment} resourceLots={resourceLots} resourceCards={resourceCards} stewardPhiAwards={stewardPhiAwards} publicUsername={publicUsername} onSendAsset={onSendAsset} onUnpackResourceCard={onUnpackResourceCard} onOpenVaultCard={closeAllowed ? actions.onOpenVaultCard : undefined} onPrepareCard={onPrepareCard} onListCard={onListCard} marketListedAssetIds={marketListedAssetIds} onSendCard={onSendCard} onSendMaterial={onSendMaterial} onSendResource={onSendResource} state={state} /> : null}
        {state.page === "trade" ? <WildsWalletTrade key={publicUsername ?? "signed-out"} cards={cards} nourishment={nourishment} materialLots={materialLots} resourceLots={resourceLots} resourceCards={resourceCards} publicUsername={publicUsername} onProposeTrade={onProposeTrade} incomingTrades={incomingTrades} incomingAgreements={incomingAgreements} incomingAssets={incomingAssets} onAcceptIncomingAsset={onAcceptIncomingAsset} nativeTradeResults={nativeTradeResults} onApproveTrade={onApproveTrade} onRecoverTrade={onRecoverTrade} /> : null}
        {state.page === "ledger" ? <WildsWalletLedger threads={threads} actor={actor} purchases={purchases} actionHistory={actionHistory} livingOperations={livingOperations} cards={cards} materialLots={ledgerMaterialLots ?? materialLots} resourceLots={resourceLots} nourishment={nourishment} resourceCards={resourceCards} state={state} stewardPhiAwards={stewardPhiAwards} /> : null}
      </main>
      <footer><span>{`RECEIZ V${RECEIZ_SDK_VERSION} · PROOF-NATIVE CUSTODY`}</span><span>PRIVATE · NO-STORE</span></footer>
    </section>
  </div>;
}

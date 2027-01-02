"use client";

import { exchangesFor } from "../wilds-exchange-history";
import { useWildsPageTurn } from "../use-wilds-page-turn";
import { useStudioRevision } from "../../wardrobe/use-studio-revision";
import React, { useEffect, useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { kaiUPulseFromISOString } from "../kai-klok-moment";
import { WildsPageJump } from "../WildsPageJump";
import { matchesLedgerDigest, WildsLedgerEvidence, type LedgerSource } from "./WildsLedgerEvidence";
import styles from "./WildsLedger.module.css";
import type { PortableCardAsset } from "../portable-card";
import type { WildsResourceLotV1 } from "../wilds-resource-lot";
import type { WildsMaterialLotV1, WildsStewardPhiAwardV1 } from "../wilds-steward-construction";
import type { WildsWalletControllerState } from "./wilds-wallet-controller";
import type { StylePurchase } from "../../wardrobe/custody";
import { formatWildsPhiExact, formatWildsUsdCents } from "./wilds-wallet-format";
import type { WildsLivingOperationPlanV1 } from "../wilds-living-operation";
import { activityPrefixKey, ledgerKaiTime, type WildsActivityEntry } from "./wilds-activity-history";
import { PhiNetworkAmount } from "./PhiNetworkMark";
import { availableWildsFood, type WildsNourishmentState } from "../wilds-nourishment";
import type { ExchangeCard } from "../WildsResourceExchange";
import { countWildsWalletResourceInventory, walletFoodLabel } from "./wilds-wallet-inventory";

type LedgerFilter = "all" | "purchases" | "value" | "creatures" | "materials" | "resources" | "activity";
type LocalEntry = Readonly<{ id:string; kind:Exclude<LedgerFilter,"all">; title:string; detail:string; value:string; uPulse:number|null; source:LedgerSource }>;
const pageSize = 20;
function recordedPulse(time: string) {
  try { return kaiUPulseFromISOString(time); } catch { return null; }
}
function pulse(value?: number) { return value !== undefined && Number.isSafeInteger(value) && value >= 0 ? value : null; }

// Each source can contribute at most the three displayed rows. Compare times
// before building labels or evidence objects. Later input wins a time tie just
// as it does in the full ledger's reversed, stable sort.
const previewSize = 3;
function ledgerRows<T>(
  source: readonly T[], preview: boolean, at: (value:T) => number | null,
  project: (value:T, uPulse:number | null, index:number) => LocalEntry,
  end = source.length
) {
  if (!preview) return source.map((value,index) => project(value,at(value),index));
  const selected: number[] = [], times: (number|null)[] = [];
  for (let i=end-1; i>=0; i--) {
    const time=at(source[i]!);
    let slot=0;
    while (slot<selected.length && (times[slot] ?? -1) >= (time ?? -1)) slot++;
    if (slot===previewSize) continue;
    selected.splice(slot,0,i);
    times.splice(slot,0,time);
    if (selected.length>previewSize) { selected.pop(); times.pop(); }
  }
  return selected.map((index,i)=>project(source[index]!,times[i]!,index)).reverse();
}

// Only normalized, frozen histories carry this key. Coalesced movement
// keeps the prefix but changes the last row, including its order on a tie.
// Project the complete journal on demand. The overview needs just the best
// prefix candidates plus the current tail for its final cross-source sort.
const activityPreviews = new WeakMap<object, readonly LocalEntry[]>();
const activityTime = (entry: WildsActivityEntry) => pulse(entry.uPulse);
const projectActivity = (entry: WildsActivityEntry, uPulse: number | null): LocalEntry => ({ id:entry.id, kind:entry.kind, title:entry.title, detail:entry.detail, value: entry.authority === "local" ? "Local activity" : "World activity", uPulse,source:{activity:entry} });
function activityRows(history: readonly WildsActivityEntry[], preview: boolean) {
  const key = preview && history.length ? activityPrefixKey(history) : undefined;
  if (!key) return ledgerRows(history, preview, activityTime, projectActivity);
  let prefix = activityPreviews.get(key);
  if (!prefix) {
    prefix = ledgerRows(history, true, activityTime, projectActivity, history.length - 1);
    activityPreviews.set(key, prefix);
  }
  const tail = history[history.length - 1]!;
  return [...prefix, projectActivity(tail, activityTime(tail))];
}

function LedgerRow({entry, preview}:{entry:LocalEntry;preview:boolean}) {
  const [open,setOpen] = useState(false);
  const timing = entry.uPulse === null ? "Time unavailable" : ledgerKaiTime({uPulse:entry.uPulse}).timing;
  const label = <>
    <span className={styles.name}><b>{entry.title}</b><small>{entry.detail}</small></span>
    <span className={styles.value}><strong>{(entry.kind === "value" || entry.kind === "purchases") && entry.value !== "—" ? <PhiNetworkAmount value={entry.value} /> : entry.value}</strong><small>{timing}</small></span>
  </>;
  return <article className={styles.row} role="listitem">{preview ? <div className={styles.line}>{label}</div> :
    <details onToggle={event=>setOpen(event.currentTarget.open)}>
      <summary className={styles.line}>{label}<ChevronDown size={16} aria-hidden="true"/></summary>
      {open && <WildsLedgerEvidence source={entry.source} pulse={entry.uPulse}/>}
    </details>}</article>;
}

export type WildsWalletLedgerProps = {
  threads?:readonly import("../wilds-messenger-core").WildsConversation[];
  actor?:string;
  fundingScope?: { keyId:string; ownerHandle:string };
  purchases?: readonly StylePurchase[];
  actionHistory?: readonly WildsActivityEntry[];
  livingOperations?: Readonly<Record<string, WildsLivingOperationPlanV1>>;
  cards?: readonly PortableCardAsset[];
  materialLots?: readonly WildsMaterialLotV1[];
  resourceLots?: readonly WildsResourceLotV1[];
  nourishment?: WildsNourishmentState;
  resourceCards?: readonly ExchangeCard[];
  state: WildsWalletControllerState;
  stewardPhiAwards?: readonly WildsStewardPhiAwardV1[];
  preview?: boolean;
  onOpenLedger?(): void;
};

const emptyRows: readonly never[] = [];
const emptyMap = {};

export function WildsWalletLedger({ threads=emptyRows, actor, fundingScope, purchases:providedPurchases = emptyRows, actionHistory = emptyRows, livingOperations = emptyMap, cards = emptyRows, materialLots = emptyRows, resourceLots = emptyRows, nourishment, resourceCards = emptyRows, state, stewardPhiAwards = emptyRows, preview = false, onOpenLedger }: WildsWalletLedgerProps) {
  const [filter, setFilter] = useState<LedgerFilter>("all");
  const [index,setIndex] = useState(0);
  const [query,setQuery] = useState("");
  const localEntries = useMemo<readonly LocalEntry[]>(() => [
    ...ledgerRows(stewardPhiAwards, preview, award => pulse(livingOperations[award.operationId]?.kaiUPulse), (award, uPulse) => ({ id: award.awardId, kind: "value", title: "Stewardship award", detail: "Settlement", value: formatWildsPhiExact(award.amountPhiMicro), uPulse, source:{award} })),
    ...ledgerRows(cards, preview, card => recordedPulse(card.manifest.capturedAt), (card, uPulse) => ({ id: card.id, kind: "creatures", title: "Creature admitted", detail: `${card.manifest.name} · ${card.manifest.rarity}`, value: `Stage ${card.manifest.stage}`, uPulse,source:{card} })),
    ...ledgerRows(materialLots, preview, lot => pulse(lot.source.kaiUPulse), (lot, uPulse) => ({ id: lot.lotId, kind: "materials", title: lot.kind === "timber" ? "Timber gathered" : lot.kind === "hay" ? "Hay gathered" : "Stone gathered", detail: `Quality ${lot.quality}`, value: "1 exact unit", uPulse,source:{material:lot} })),
    ...ledgerRows(availableWildsFood(nourishment), preview, item => pulse(item.gatheredKaiUPulse), (item, uPulse) => ({ id: item.itemId, kind: "resources", title: `${walletFoodLabel(item, nourishment!)} gathered`, detail: "Stored food", value: "1 stored portion", uPulse,source:{food:item} })),
    ...ledgerRows(resourceCards, preview, () => null, (card, uPulse) => ({ id: card.id, kind: "resources", title: card.title, detail: card.summary, value: "1 resource package", uPulse,source:{pack:card} })),
    ...ledgerRows(resourceLots, preview, lot => pulse(lot.source.kaiUPulse), (lot, uPulse) => ({ id: lot.lotId, kind: "resources", title: "Living Honey gathered", detail: `Quality ${lot.quality}`, value: `${lot.quantity} exact unit${lot.quantity === 1 ? "" : "s"}`, uPulse,source:{resource:lot} })),
    ...activityRows(actionHistory, preview)
  ], [actionHistory, cards, livingOperations, materialLots, nourishment, preview, resourceLots, resourceCards, stewardPhiAwards]);
  const remoteEntries = useMemo(() => ledgerRows((state.ledger?.entries ?? []), preview, entry => recordedPulse(entry.createdAt), (entry, uPulse, index) => ({
    id: `transfer:${entry.createdAt}:${index}`, kind: "value",
    title: entry.direction === "sent" ? "Sent" : entry.direction === "received" ? "Received" : "Transfer",
    detail: `${entry.state} · ${entry.counterpartyUsername ? `@${entry.counterpartyUsername}` : "Privacy-safe counterparty"}`,
    value: entry.amountPhiMicro ? formatWildsPhiExact(entry.amountPhiMicro) : "—",
    uPulse, source:{transfer:entry}
  })), [state.ledger, preview]);
  // Only a mounted ledger needs Studio originals. Local rows already bound
  // the oldest purchase which could possibly be visible on the overview.
  const minimumUPulse = useMemo(() => preview
    ? [...localEntries,...remoteEntries].map(row=>row.uPulse ?? 0).sort((a,b)=>b-a)[previewSize-1] ?? 0
    : 0, [localEntries,remoteEntries,preview]);
  const keyId=fundingScope?.keyId, owner=fundingScope?.ownerHandle;
  const studioRevision=useStudioRevision(keyId);
  const [history,setHistory]=useState<{keyId:string;owner:string;orders:StylePurchase[]}|null>(null);
  useEffect(()=>{
    if(!keyId || !owner){setHistory(null);return;}
    const controller=new AbortController();
    const {signal}=controller;
    void import("../../wardrobe/custody").then(async({readStylePurchases})=>{
      if(signal.aborted)return;
      const orders=await readStylePurchases(keyId,owner,signal,preview,minimumUPulse);
      if(!signal.aborted)setHistory(orders.length ? {keyId,owner,orders} : null);
    }).catch(()=>{ /* Local receipts can reopen independently of the wallet feed. */ });
    return ()=>controller.abort();
  },[preview,minimumUPulse,keyId,owner,studioRevision]);
  const purchases=history && history.keyId===keyId && history.owner===owner ? history.orders : providedPurchases;
  const orders = useMemo(() => ledgerRows(purchases, preview, purchase => purchase.issuedPulse===null?null:pulse(purchase.issuedPulse*1_000_000), (purchase, uPulse) => ({
    id:purchase.purchaseId, kind:"purchases", title:"Studio purchase · @wildz",
    detail:formatWildsUsdCents(String(purchase.totalCents))+" · "+purchase.pieces.map(piece=>piece.name).join(", "),
    value:formatWildsPhiExact(purchase.amountPhiMicro),
    uPulse,source:{purchase}
  })),[purchases,preview]);
  const exchanges=useMemo(()=>actor && !preview ? exchangesFor(threads,actor)
    .filter(row=>row.creature).map((row):LocalEntry=>({
      id:"message:"+row.id,kind:"creatures",title:row.title,detail:row.sender+" → "+row.recipient,
      value:row.status,uPulse:recordedPulse(row.at),source:{exchange:row}
    })) : [],[actor,threads,preview]);
  const entries = useMemo(() => {
    const rows = [...localEntries, ...remoteEntries, ...orders, ...exchanges].reverse();
    const byTime = (a:LocalEntry,b:LocalEntry) => (b.uPulse ?? -1) - (a.uPulse ?? -1);
    rows.sort(byTime);
    return preview ? rows.slice(0,previewSize) : rows;
  }, [localEntries,remoteEntries,orders,exchanges,preview]);
  const term = query.trim().toLowerCase();
  const hex = /^(?:sha256:)?([a-f0-9]{8,64})$/.exec(term)?.[1];
  const filtered = useMemo(() => filter === "all" && !term ? entries : entries.filter(row => (filter==="all" || filter===row.kind || (filter==="value" && row.kind==="purchases")) &&
    (!term || `${row.title} ${row.detail} ${row.value}`.toLowerCase().includes(term) ||
      (!("food" in row.source) && !("transfer" in row.source) && row.id.toLowerCase().includes(term)) ||
      ("purchase" in row.source && row.source.purchase.transferId.includes(term)) ||
      (hex && matchesLedgerDigest(row.source,hex)))), [entries,filter,term,hex]);
  const pages = Math.ceil(filtered.length/pageSize);
  const page = Math.max(0, Math.min(index, pages-1));
  const pageTurn = useWildsPageTurn(page, preview ? 0 : pages, setIndex);
  const shownLocal = filtered.slice(page*pageSize,(page+1)*pageSize);
  const resourceCount = useMemo(() => preview ? 0 : countWildsWalletResourceInventory({ nourishment, resourceLots, resourceCards }), [preview, nourishment, resourceLots, resourceCards]);
  const counts = { all: entries.length, purchases: orders.length, value: orders.length + remoteEntries.length + stewardPhiAwards.length, creatures: cards.length, materials: materialLots.length, resources: resourceCount, activity: actionHistory.length };
  return <section aria-labelledby="wilds-wallet-ledger-title" className={`wilds-wallet-surface${preview ? " wilds-wallet-activity-preview" : ""}`}>
    {preview ? <header><h2 id="wilds-wallet-ledger-title">Recent activity</h2><button type="button" onClick={onOpenLedger}>View all ↗</button></header> : <header className={styles.heading}><small>ACTIVITY & RECEIPTS</small><h2 id="wilds-wallet-ledger-title">Ledger</h2><a href="/laws" target="_blank" rel="noreferrer">World law ↗</a></header>}
    {!preview && <div aria-label="Ledger activity filters" className="wilds-wallet-ledger-filters" role="group">{([[
      "all", "All activity"], ["value", "Value"], ["purchases", "Purchases"], ["creatures", "Creatures"], ["materials", "Materials"], ["resources", "Resources"], ["activity", "Gameplay"]
    ] as const).map(([value, label]) => <button aria-pressed={filter === value} key={value} onClick={() => { setFilter(value); setIndex(0); }} type="button"><span>{label}</span><b>{counts[value]}</b></button>)}</div>}
    {!preview && <input aria-label="Search wallet activity" type="search" className={styles.search} placeholder="Name, amount, ID or digest" value={query}
      onChange={event=>{setQuery(event.target.value);setIndex(0);}}/>}
    {pages>1 && <nav className={styles.pages} aria-label="Activity pages">
      <button type="button" disabled={!page} onClick={()=>setIndex(page-1)}>Newer</button>
      <WildsPageJump label="Activity page" page={page} pages={pages} onPage={setIndex}/>
      <button type="button" disabled={page+1===pages} onClick={()=>setIndex(page+1)}>Older</button>
    </nav>}
    <div className={styles.list} role="list" {...pageTurn}>{shownLocal.map(entry => <LedgerRow key={entry.kind+":"+entry.id} entry={entry} preview={preview}/>)}
    {!shownLocal.length ? <p className="wilds-wallet-empty-ledger">{term ? "No matches. Try another name or clear the search." : "No entries here yet."}</p> : null}</div>
  </section>;
}

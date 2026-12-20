"use client";

import { exchangesFor } from "../wilds-exchange-history";
import { useWildsPageTurn } from "../use-wilds-page-turn";
import React, { useMemo, useState } from "react";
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
import { ledgerKaiTime, type WildsActivityEntry } from "./wilds-activity-history";
import { PhiNetworkAmount } from "./PhiNetworkMark";
import { availableWildsFood, type WildsNourishmentState } from "../wilds-nourishment";
import type { ExchangeCard } from "../WildsResourceExchange";
import { countWildsWalletResourceInventory, projectWildsWalletFoodInventory } from "./wilds-wallet-inventory";

type LedgerFilter = "all" | "purchases" | "value" | "creatures" | "materials" | "resources" | "activity";
type LocalEntry = Readonly<{ id:string; kind:Exclude<LedgerFilter,"all">; title:string; detail:string; value:string; uPulse:number|null; source:LedgerSource }>;
const pageSize = 20;
function recordedPulse(time: string) {
  try { return kaiUPulseFromISOString(time); } catch { return null; }
}
function pulse(value?: number) { return value !== undefined && Number.isSafeInteger(value) && value >= 0 ? value : null; }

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

export function WildsWalletLedger({ threads=emptyRows, actor, purchases = emptyRows, actionHistory = emptyRows, livingOperations = emptyMap, cards = emptyRows, materialLots = emptyRows, resourceLots = emptyRows, nourishment, resourceCards = emptyRows, state, stewardPhiAwards = emptyRows, preview = false, onOpenLedger }: WildsWalletLedgerProps) {
  const [filter, setFilter] = useState<LedgerFilter>("all");
  const [index,setIndex] = useState(0);
  const [query,setQuery] = useState("");
  const foodLabels = useMemo(() => new Map(projectWildsWalletFoodInventory(nourishment).flatMap(group => group.itemIds.map(id => [id, group.label] as const))), [nourishment]);
  const localEntries = useMemo<readonly LocalEntry[]>(() => [
    ...stewardPhiAwards.map((award): LocalEntry => ({ id: award.awardId, kind: "value", title: "Stewardship award", detail: "Settlement", value: formatWildsPhiExact(award.amountPhiMicro), uPulse:pulse(livingOperations[award.operationId]?.kaiUPulse), source:{award} })),
    ...cards.map((card): LocalEntry => ({ id: card.id, kind: "creatures", title: "Creature admitted", detail: `${card.manifest.name} · ${card.manifest.rarity}`, value: `Stage ${card.manifest.stage}`, uPulse:recordedPulse(card.manifest.capturedAt),source:{card} })),
    ...materialLots.map((lot): LocalEntry => ({ id: lot.lotId, kind: "materials", title: lot.kind === "timber" ? "Timber gathered" : lot.kind === "hay" ? "Hay gathered" : "Stone gathered", detail: `Quality ${lot.quality}`, value: "1 exact unit", uPulse:pulse(lot.source.kaiUPulse),source:{material:lot} })),
    ...availableWildsFood(nourishment).map((item): LocalEntry => ({ id: item.itemId, kind: "resources", title: `${foodLabels.get(item.itemId)} gathered`, detail: "Stored food", value: "1 stored portion", uPulse:pulse(item.gatheredKaiUPulse),source:{food:item} })),
    ...resourceCards.map((card): LocalEntry => ({ id: card.id, kind: "resources", title: card.title, detail: card.summary, value: "1 resource package", uPulse:null,source:{pack:card} })),
    ...resourceLots.map((lot): LocalEntry => ({ id: lot.lotId, kind: "resources", title: "Living Honey gathered", detail: `Quality ${lot.quality}`, value: `${lot.quantity} exact unit${lot.quantity === 1 ? "" : "s"}`, uPulse:pulse(lot.source.kaiUPulse),source:{resource:lot} })),
    ...actionHistory.map((entry): LocalEntry => ({ id:entry.id, kind:entry.kind, title:entry.title, detail:entry.detail, value: entry.authority === "local" ? "Local activity" : "World activity", uPulse:pulse(entry.uPulse),source:{activity:entry} }))
  ], [actionHistory, cards, livingOperations, materialLots, nourishment, foodLabels, resourceLots, resourceCards, stewardPhiAwards]);
  const orders = useMemo(() => purchases.map((purchase): LocalEntry => ({
    id:purchase.purchaseId, kind:"purchases", title:"Studio purchase · @wildz",
    detail:formatWildsUsdCents(String(purchase.totalCents))+" · "+purchase.pieces.map(piece=>piece.name).join(", "),
    value:formatWildsPhiExact(purchase.amountPhiMicro),
    uPulse:purchase.issuedPulse===null?null:pulse(purchase.issuedPulse*1_000_000),source:{purchase}
  })),[purchases]);
  const remoteEntries = useMemo(() => (state.ledger?.entries ?? []).map((entry, index): LocalEntry => ({
    id: `transfer:${entry.createdAt}:${index}`, kind: "value",
    title: entry.direction === "sent" ? "Sent" : entry.direction === "received" ? "Received" : "Transfer",
    detail: `${entry.state} · ${entry.counterpartyUsername ? `@${entry.counterpartyUsername}` : "Privacy-safe counterparty"}`,
    value: entry.amountPhiMicro ? formatWildsPhiExact(entry.amountPhiMicro) : "—",
    uPulse:recordedPulse(entry.createdAt), source:{transfer:entry}
  })), [state.ledger]);
  const exchanges=useMemo(()=>actor && !preview ? exchangesFor(threads,actor)
    .filter(row=>row.creature).map((row):LocalEntry=>({
      id:"message:"+row.id,kind:"creatures",title:row.title,detail:row.sender+" → "+row.recipient,
      value:row.status,uPulse:recordedPulse(row.at),source:{exchange:row}
    })) : [],[actor,threads,preview]);
  const entries = useMemo(() => {
    const rows = [...localEntries, ...remoteEntries, ...orders, ...exchanges].reverse();
    const byTime = (a:LocalEntry,b:LocalEntry) => (b.uPulse ?? -1) - (a.uPulse ?? -1);
    if (!preview) return rows.sort(byTime);
    // Maintain just the three visible rows, preserving the full ledger tie order.
    const top: LocalEntry[] = [];
    for (const row of rows) {
      if (top.length === 3 && !(byTime(row,top[2]!) < 0)) continue;
      top.push(row);
      top.sort(byTime);
      if (top.length > 3) top.pop();
    }
    return top;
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

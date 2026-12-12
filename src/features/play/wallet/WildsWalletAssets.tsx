"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Boxes, PawPrint, Trees, Mountain, Wheat, Apple } from "lucide-react";
import { Icons } from "@/components/icons";
import type { AdventureCardCondition } from "@/features/play/adventure/card-condition";
import { downloadBlob } from "@/features/play/card-export";
import { WildsCardScene } from "@/features/play/WildsCardScene";
import type { PortableCardAsset } from "@/features/play/portable-card";
import type { WildzPreparedIdentityOwnedCard } from "@/lib/receiz/wildz-identity-adapter";
import type { WildsWalletControllerState } from "./wilds-wallet-controller";
import { formatWildsPhiExact } from "./wilds-wallet-format";
import { PhiNetworkAmount } from "./PhiNetworkMark";
import type { WildsResourceLotV1 } from "@/features/play/wilds-resource-lot";
import type { WildsMaterialLotV1 } from "@/features/play/wilds-steward-construction";
import type { WildsStewardPhiAwardV1 } from "@/features/play/wilds-steward-construction";
import { groupWildsWalletMaterials, countWildsWalletResourceInventory, projectWildsWalletFoodInventory, totalWildsStewardPhiMicro } from "./wilds-wallet-inventory";
import type { WildsNourishmentState } from "@/features/play/wilds-nourishment";
import type { ExchangeCard } from "@/features/play/WildsResourceExchange";
import { WildsWalletAssetSend } from "./WildsWalletAssetSend";
import { parseWildzMarketUsdInput } from "../../market/wildz-market-presentation";
import type { WildsWalletAssetSend as WildsWalletAssetSendCallback, WildsWalletAssetSendSelection } from "./wilds-wallet-asset-send";

type AssetFilter = "all" | "creatures" | "timber" | "stone" | "hay" | "resources";
const PAGE_SIZE = 24;
type ResourceContentsState = Readonly<{ busyId: string | null; message: string; error: boolean }>;

/** UI continuation only. The supplied action must qualify the real SDK source;
 * this prevents duplicate clicks without issuing resource custody or receipts. */
export function createWildsWalletResourceContentsRuntime(input: Readonly<{
  onUnpackResourceCard?: (packageId: string) => Promise<void>;
  onChange(state: ResourceContentsState): void;
}>) {
  let busy = false;
  return { async unpack(card: ExchangeCard) {
    if (busy || !card.unpackable || !input.onUnpackResourceCard) return;
    busy = true;
    input.onChange({ busyId: card.id, message: card.unpackLabel === "Refresh contents" ? "Checking the exact remaining contents…" : "Opening the exact package contents…", error: false });
    let message = "Contents are ready to use.", error = false;
    try { await input.onUnpackResourceCard(card.id); }
    catch (cause) { error = true; message = cause instanceof Error ? cause.message : "Contents could not be opened. Retry this same package."; }
    finally { busy = false; input.onChange({ busyId: null, message, error }); }
  } };
}

export function WildsWalletAssets({ cards, cardConditions, inventoryCounts, materialLots, nourishment, resourceLots, resourceCards = [], stewardPhiAwards, publicUsername = null, onOpenVaultCard, onPrepareCard, onListCard, marketListedAssetIds = [], onSendAsset, onUnpackResourceCard, state }: {
  cards: readonly PortableCardAsset[];
  cardConditions: Readonly<Record<string, AdventureCardCondition>>;
  inventoryCounts?: { resourceUnits: number; creatureCards: number; resourceUnitsPending?: boolean };
  resourceLots: readonly WildsResourceLotV1[];
  nourishment?: WildsNourishmentState;
  resourceCards?: readonly ExchangeCard[];
  publicUsername?: string | null;
  onSendAsset?: WildsWalletAssetSendCallback;
  onUnpackResourceCard?: (packageId: string) => Promise<void>;
  materialLots: readonly WildsMaterialLotV1[];
  stewardPhiAwards: readonly WildsStewardPhiAwardV1[];
  onOpenVaultCard?: (assetId: string) => void;
  onPrepareCard?: (asset: PortableCardAsset) => Promise<WildzPreparedIdentityOwnedCard>;
  onListCard?: (asset: PortableCardAsset, priceCents: number) => Promise<PortableCardAsset | null>;
  marketListedAssetIds?: readonly string[];
  onSendCard?: (asset: PortableCardAsset, targetHandle: string) => Promise<unknown>;
  onSendResource?: (resourceLot: WildsResourceLotV1, targetHandle: string) => Promise<Readonly<{ claimUrl: string }>>;
  onSendMaterial?: (materialLot: WildsMaterialLotV1, targetHandle: string) => Promise<Readonly<{ claimUrl: string }>>;
  state: WildsWalletControllerState;
}) {
  const [selectedId, setSelectedId] = useState(cards[0]?.id ?? "");
  const [origin, setOrigin] = useState("https://wildz.quest");
  const [exporting, setExporting] = useState(false);
  const [listing, setListing] = useState(false);
  const [priceUsd, setPriceUsd] = useState("");
  const [message, setMessage] = useState("");
  const [sendLocked, setSendLocked] = useState(false);
  const [contentsState, setContentsState] = useState<ResourceContentsState>({ busyId: null, message: "", error: false });
  const contentsRuntime = useMemo(() => createWildsWalletResourceContentsRuntime({ onUnpackResourceCard, onChange: setContentsState }), [onUnpackResourceCard]);
  const [sendSelectionVersion, setSendSelectionVersion] = useState(0);
  const [sendSelection, setSendSelection] = useState<WildsWalletAssetSendSelection | null>(cards[0] ? { id: cards[0].id, label: cards[0].manifest.name, quantity: 1, asset: { kind: "creature", assetId: cards[0].id } } : null);
  const sendPanelRef = useRef<HTMLDivElement | null>(null);
  const [filter, setFilter] = useState<AssetFilter>("all");
  const [query, setQuery] = useState("");
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);

  const normalizedQuery = query.trim().toLocaleLowerCase();
  const filteredCards = useMemo(() => filter !== "all" && filter !== "creatures" ? []
    : !normalizedQuery ? cards : cards.filter(card => `${card.manifest.name} ${card.manifest.species} ${card.id}`.toLocaleLowerCase().includes(normalizedQuery)),
    [cards, filter, normalizedQuery]);
  const selected = useMemo(() => filteredCards.find(card => card.id === selectedId) ?? filteredCards[0] ?? null, [filteredCards, selectedId]);
  const materialGroups = useMemo(() => groupWildsWalletMaterials(materialLots), [materialLots]);
  const filteredMaterials = useMemo(() => materialLots.filter(lot => (filter === "all" || filter === lot.kind)
    && (!normalizedQuery || `${lot.kind === "timber" ? "living timber lumber" : lot.kind === "stone" ? "foundation stone" : "hay"} ${lot.lotId} ${lot.source.sourceId}`.toLocaleLowerCase().includes(normalizedQuery))),
    [materialLots, filter, normalizedQuery]);
  const showResources = filter === "all" || filter === "resources";
  const filteredResources = useMemo(() => !showResources ? [] : !normalizedQuery ? resourceLots : resourceLots.filter(lot =>
    `living honey ${lot.lotId} ${lot.source.groveId}`.toLocaleLowerCase().includes(normalizedQuery)), [resourceLots, normalizedQuery, showResources]);
  const foodGroups = useMemo(() => projectWildsWalletFoodInventory(nourishment), [nourishment]);
  const resourceCount = useMemo(() => countWildsWalletResourceInventory({ nourishment, resourceLots, resourceCards }), [nourishment, resourceLots, resourceCards]);
  const filteredFood = !showResources ? [] : !normalizedQuery ? foodGroups : foodGroups.filter(food =>
    `${food.label} ${food.foodKind} ${food.itemIds.join(" ")} ${food.sourceIds.join(" ")}`.toLocaleLowerCase().includes(normalizedQuery));
  const filteredResourceCards = !showResources ? [] : !normalizedQuery ? resourceCards : resourceCards.filter(card =>
    `${card.title} ${card.summary} ${card.id}`.toLocaleLowerCase().includes(normalizedQuery));
  const visibleMaterials = filteredMaterials.slice(0, visibleLimit);
  const visibleResources = filteredResources.slice(0, visibleLimit);
  const more = [filteredCards, filteredMaterials, filteredResources, filteredResourceCards]
    .reduce((sum, rows) => sum + Math.min(PAGE_SIZE, Math.max(0, rows.length - visibleLimit)), 0);
  const sourceSettledPhiMicro = useMemo(() => totalWildsStewardPhiMicro(stewardPhiAwards), [stewardPhiAwards]);
  const reservedCardCount = useMemo(() => {
    const listed = new Set(marketListedAssetIds);
    return cards.reduce((count, card) => count + Number(card.status === "listed" || listed.has(card.id) || card.status === "suspended" || card.status === "revoked"), 0);
  }, [cards, marketListedAssetIds]);
  useEffect(() => { setOrigin(window.location.origin); }, []);
  useEffect(() => { setVisibleLimit(PAGE_SIZE); }, [filter, query]);
  const selectSendAsset = (selection: WildsWalletAssetSendSelection) => {
    if (sendLocked || contentsState.busyId) return;
    setSendSelection(selection);
    setSendSelectionVersion(version => version + 1);
    window.requestAnimationFrame(() => sendPanelRef.current?.scrollIntoView({ block: "nearest" }));
  };
  const selectedSendCreatureId = sendSelection?.asset.kind === "creature" ? sendSelection.asset.assetId : null;
  const selectedSendPackageId = sendSelection?.asset.kind === "package" ? sendSelection.asset.packageId : null;
  const unavailableInventory = useMemo(() => {
    const asset = sendSelection?.asset;
    if (asset?.kind !== "inventory") return false;
    if (asset.materialLotIds.length) {
      const ids = new Set(materialLots.map(lot => lot.lotId));
      return asset.materialLotIds.some(id => !ids.has(id));
    }
    if (asset.resourceLotIds.length) return asset.resourceLotIds.some(id => !resourceLots.some(lot => lot.lotId === id));
    const held = new Set(foodGroups.find(group => group.id === sendSelection?.id)?.itemIds);
    return asset.foodItemIds.some(id => !held.has(id));
  }, [sendSelection, materialLots, resourceLots, foodGroups]);
  const selectedSendUnavailable = unavailableInventory || selectedSendCreatureId !== null && !cards.some(card => card.id === selectedSendCreatureId && !marketListedAssetIds.includes(card.id) && (card.status === "sealed_local" || card.status === "verified"))
    || selectedSendPackageId !== null && !resourceCards.some(card => card.id === selectedSendPackageId && card.transferable);

  const exportSelectedCard = async () => {
    if (!selected) return;
    setExporting(true);
    setMessage("Preparing the exact verified card…");
    try {
      if (!onPrepareCard) throw new Error("Verified card export is unavailable.");
      const artifact = await onPrepareCard(selected);
      const blob = new Blob([artifact.bytes.slice().buffer], { type: artifact.mimeType });
      downloadBlob(blob, artifact.filename);
      setMessage("Verified card downloaded.");
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Card send could not be prepared.");
    } finally {
      setExporting(false);
    }
  };

  const listSelectedCard = async () => {
    if (!selected || !onListCard) return;
    const cents = parseWildzMarketUsdInput(priceUsd);
    if (!cents || BigInt(cents) > 1_000_000_000n) return;
    const priceCents = Number(cents);
    setListing(true);
    setMessage("Binding this exact card proof to its market listing…");
    try {
      const listed = await onListCard(selected, priceCents);
      setMessage(listed ? `${selected.manifest.name} is listed from its exact custody proof.` : "The listing did not commit; the card remains yours.");
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Card listing could not be committed.");
    } finally {
      setListing(false);
    }
  };

  const chooseCategory = (value: AssetFilter) => {
    if (sendLocked || contentsState.busyId) return;
    setFilter(value);
    setQuery("");
    setMessage("");
    const group = materialGroups.find(group => group.kind === value);
    const creature = value === "creatures" || value === "all" ? cards.find(card => card.id === selectedId) ?? cards[0] : null;
    if (group) selectSendAsset(group);
    else if (creature) {
      setSelectedId(creature.id);
      setSendSelection({id:creature.id, label:creature.manifest.name, quantity:1, asset:{kind:"creature",assetId:creature.id}});
    } else setSendSelection(null);
  };

  return <section aria-labelledby="wilds-wallet-assets-title" className="wilds-wallet-surface">
    <header><small>YOUR INVENTORY</small><h2 id="wilds-wallet-assets-title">Assets</h2></header>
    <div className="wilds-wallet-asset-browser">
      <div aria-label="Asset categories" className="wilds-wallet-asset-filters" role="group">
        {([
          ["all", "All assets", cards.length + materialLots.length + resourceCount, Boxes],
          ["creatures", "Creatures", cards.length, PawPrint],
          ["resources", "Resources", resourceCount, Apple],
          ["timber", "Timber", materialGroups.find(group => group.kind === "timber")?.quantity ?? 0, Trees],
          ["stone", "Stone", materialGroups.find(group => group.kind === "stone")?.quantity ?? 0, Mountain],
          ["hay", "Hay", materialGroups.find(group => group.kind === "hay")?.quantity ?? 0, Wheat]
        ] as const).map(([value, label, count, Glyph]) => <button key={value} type="button"
          disabled={sendLocked || Boolean(contentsState.busyId)} aria-pressed={filter === value}
          onClick={() => chooseCategory(value)}><Glyph aria-hidden="true" size={18}/><span>{label}</span><b>{count}</b></button>)}
      </div>
      <label className="wilds-wallet-asset-search"><input aria-label="Search exact wallet assets" disabled={sendLocked}
        onChange={event => { setQuery(event.target.value); setSendSelection(null); setMessage(""); }}
        placeholder="Search by name, type or proof ID" type="search" value={query} /></label>
    </div>
    {state.summary ? <details className="wilds-wallet-holdings"><summary>Balance and holdings</summary><dl className="wilds-wallet-asset-register">
      <div><dt>{state.balanceBasis === "current" ? (state.status === "offline-verified" ? "Last known PHI" : "Available PHI") : "PHI balance"}</dt><dd><PhiNetworkAmount value={formatWildsPhiExact(state.summary.admittedPhiMicro)} /></dd><small>{state.balanceBasis === "current" ? "Wallet balance after settled earnings, receipts, and spending." : "Last verified balance."}</small></div>
      <div><dt>Stewardship earned</dt><dd><PhiNetworkAmount value={formatWildsPhiExact(sourceSettledPhiMicro)} /></dd><small>Lifetime world rewards. Settled rewards are already included in your available PHI.</small></div>
      <div><dt>{inventoryCounts?.resourceUnitsPending ? "Last known resources" : "Resource units"}</dt><dd>{(inventoryCounts?.resourceUnitsPending ? state.summary.transferableResourceCount : inventoryCounts?.resourceUnits ?? state.summary.transferableResourceCount)?.toLocaleString("en-US") ?? "—"}</dd><small>{inventoryCounts?.resourceUnitsPending ? "Last observed resource count. Retained contents are loading." : "Your current stored food, beans, fusion sparks, catalysts, available building materials, and Living Honey units."}</small></div>
      <div><dt>Creature cards</dt><dd>{cards.length}</dd><small>Verified cards in your active Wildz Vault.</small></div>
      {reservedCardCount ? <div><dt>Unavailable to send</dt><dd>{reservedCardCount}</dd><small>Already listed, committed, suspended, or revoked.</small></div> : null}
    </dl></details> : null}
    {sendSelection ? <div ref={sendPanelRef}><WildsWalletAssetSend key={`${sendSelection.id}:${sendSelectionVersion}`} selection={sendSelection} publicUsername={publicUsername} onSendAsset={onSendAsset} disabled={Boolean(selectedSendUnavailable || contentsState.busyId)} onLockChange={setSendLocked} /></div> : <p>{filteredCards.length || filteredMaterials.length || filteredResources.length || filteredFood.length || filteredResourceCards.length ? "Choose what to send below." : normalizedQuery ? "No matching assets. Try another name or type." : "No items of this type yet."}</p>}
    {filteredCards.length ? <div className="wilds-wallet-card-vault">
      <div aria-label="Choose a wallet card" className="wilds-wallet-card-selector">{filteredCards.slice(0, visibleLimit).map((card) => <button aria-pressed={selected?.id === card.id} disabled={sendLocked} key={card.id} onClick={() => { setSelectedId(card.id); setMessage(""); selectSendAsset({ id: card.id, label: card.manifest.name, quantity: 1, asset: { kind: "creature", assetId: card.id } }); }} type="button"><span>{card.manifest.name}</span><small>{card.manifest.rarity} · Stage {card.manifest.stage}</small></button>)}</div>
      {selected ? <div className="wilds-wallet-card-detail">
        {onOpenVaultCard ? <div className="wilds-wallet-card-heading"><small>SELECTED CARD</small><button aria-label={`Open ${selected.manifest.name} in Card Vault`} className="wilds-wallet-vault-pill" onClick={() => onOpenVaultCard(selected.id)} type="button"><Icons.box aria-hidden="true" size={16} /><span>Vault</span></button></div> : null}
        <div className="wilds-wallet-card-stage"><WildsCardScene asset={selected} condition={cardConditions[selected.id]} origin={origin} qr="" tapToFlip /></div>
        <small>Tap or swipe the card to see its complete verified back.</small>
        {onPrepareCard ? <button disabled={exporting || sendLocked} onClick={() => { void exportSelectedCard(); }} type="button">{exporting ? "Preparing verified card…" : "Download verified card"}</button> : null}
        {onListCard ? <div className="wilds-wallet-resource-send"><label><span>Sell on Receiz Market</span><input aria-label="Card listing price in USD" inputMode="decimal" min="0.01" onChange={(event) => setPriceUsd(event.target.value)} placeholder="0.00" step="0.01" type="number" value={priceUsd} /></label><button disabled={listing || sendLocked || (selected.status === "listed" || marketListedAssetIds.includes(selected.id)) || !parseWildzMarketUsdInput(priceUsd) || BigInt(parseWildzMarketUsdInput(priceUsd) ?? "0") > 1_000_000_000n} onClick={() => { void listSelectedCard(); }} type="button">{(selected.status === "listed" || marketListedAssetIds.includes(selected.id)) ? "Already listed" : listing ? "Committing listing…" : `List ${selected.manifest.name}`}</button></div> : null}
        {message ? <p aria-live="polite">{message}</p> : null}
      </div> : null}
    </div> : filter === "creatures" && !cards.length ? <p>No creature cards are carried by this Receiz ID yet.</p> : null}
    {filteredFood.length ? <section aria-label="Stored food resources" className="wilds-wallet-resource-vault">
      <header><small>STORED FOOD</small><strong>Food supplies</strong></header>
      <div>{filteredFood.map((food) => <article className={sendSelection?.id === food.id ? "is-selected" : undefined} key={food.id}>
        <span aria-hidden="true" className="wilds-wallet-resource-mark">{food.foodKind === "wild-meat" ? "◆" : "●"}</span>
        <div><strong>{food.label}</strong><small>{food.quantity} stored portion{food.quantity === 1 ? "" : "s"}</small><p>Available in your Satchel.</p></div>
        <button aria-label={`Select ${food.label} for wallet send`} aria-pressed={sendSelection?.id === food.id} disabled={sendLocked} onClick={() => selectSendAsset({ id: food.id, label: food.label, quantity: food.quantity, adjustableQuantity: true, asset: { kind: "inventory", foodItemIds: food.itemIds, materialLotIds: [], resourceLotIds: [] } })} type="button">Select to send</button>
      </article>)}</div>
    </section> : null}
    {filter === "resources" && !resourceCount ? <p>No stored food or harvested resources yet.</p> : null}
    {filteredResources.length ? <section aria-label="Verified world resources" className="wilds-wallet-resource-vault">
      <header><small>WORLD-BORN CUSTODY</small><strong>Harvested resources</strong></header>
      <div>{visibleResources.map((lot) => <article className={sendSelection?.id === lot.lotId ? "is-selected" : undefined} key={lot.lotId}>
        <span aria-hidden="true" className="wilds-wallet-resource-mark">✦</span>
        <div><strong>Living Honey</strong><small>{lot.quantity} sealed unit{lot.quantity === 1 ? "" : "s"} · Quality {lot.quality}</small><p>Harvested with a willing companion in a living grove.</p></div>
        <button aria-label={`Select exact Living Honey ${lot.lotId}`} aria-pressed={sendSelection?.id === lot.lotId} disabled={sendLocked} onClick={() => selectSendAsset({ id: lot.lotId, label: "Living Honey", quantity: lot.quantity, detail: "This entire sealed lot is sent together.", asset: { kind: "inventory", foodItemIds: [], materialLotIds: [], resourceLotIds: [lot.lotId] } })} type="button">Select to send</button>
      </article>)}</div>
    </section> : null}
    {filteredMaterials.length ? <section aria-label="Verified construction materials" className="wilds-wallet-resource-vault">
      <header><strong>Individual materials</strong><small>CHOOSE EXACT UNIT</small></header>
      <div>{visibleMaterials.map((lot) => <article className={sendSelection?.id === lot.lotId ? "is-selected" : undefined} key={lot.lotId}>
        <span aria-hidden="true" className="wilds-wallet-resource-mark">{lot.kind === "timber" ? "⌁" : "◆"}</span>
        <div><strong>{lot.kind === "timber" ? "Living Timber" : lot.kind === "stone" ? "Foundation Stone" : "Hay"}</strong><small>1 exact unit · Quality {lot.quality}</small><p>Gathered with a willing companion from {lot.source.sourceId.slice(-18)}.</p></div>
        <button aria-label={`Select exact ${lot.kind} ${lot.lotId}`} aria-pressed={sendSelection?.id === lot.lotId} disabled={sendLocked} onClick={() => selectSendAsset({ id: lot.lotId, label: lot.kind === "timber" ? "Living Timber" : lot.kind === "stone" ? "Foundation Stone" : "Hay", quantity: 1, asset: { kind: "inventory", foodItemIds: [], materialLotIds: [lot.lotId], resourceLotIds: [] } })} type="button">Select to send</button>
      </article>)}</div>
    </section> : null}
    {filteredResourceCards.length ? <section aria-label="Resource packages" className="wilds-wallet-resource-vault">
      <header><small>PACKED RESOURCES</small><strong>Resource cards</strong></header>
      <div>{filteredResourceCards.slice(0, visibleLimit).map((card) => <article className={sendSelection?.id === card.id ? "is-selected" : undefined} key={card.id}>
        <span aria-hidden="true" className="wilds-wallet-resource-mark">◇</span>
        <div><strong>{card.title}</strong><small>{card.summary}</small><p>{card.status}</p></div>
        <button aria-label={`Select ${card.title} for wallet send`} aria-pressed={sendSelection?.id === card.id} disabled={sendLocked || Boolean(contentsState.busyId) || !card.transferable} onClick={() => selectSendAsset({ id: card.id, label: card.title, detail: card.summary, quantity: 1, asset: { kind: "package", packageId: card.id } })} type="button">Select to send</button>
        {card.unpackable && onUnpackResourceCard ? <button aria-label={`${card.unpackLabel ?? "Use contents"} of ${card.title}`} disabled={sendLocked || Boolean(contentsState.busyId)} onClick={() => { if (!sendLocked) void contentsRuntime.unpack(card); }} type="button">{contentsState.busyId === card.id ? "Opening contents…" : card.unpackLabel ?? "Use contents"}</button> : null}
      </article>)}</div>
      {contentsState.message ? <p aria-live="polite" role={contentsState.error ? "alert" : "status"}>{contentsState.message}</p> : null}
    </section> : null}
    {more > 0 ? <button className="wilds-wallet-show-more" onClick={() => setVisibleLimit((value) => value + PAGE_SIZE)} type="button">Show {more} more exact assets</button> : null}
  </section>;
}

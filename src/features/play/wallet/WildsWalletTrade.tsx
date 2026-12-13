"use client";

import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { PortableCardAsset } from "../portable-card";
import type { WildsNourishmentState } from "../wilds-nourishment";
import type { WildsMaterialLotV1 } from "../wilds-steward-construction";
import type { WildsResourceLotV1 } from "../wilds-resource-lot";
import type { ExchangeCard } from "../WildsResourceExchange";
import { WildsWalletTradeAssetSelector } from "./WildsWalletTradeAssetSelector";
import { createWildsWalletTradeRequestNote, projectWildsWalletTradeSelections, projectWildsWalletTradeWishlist } from "./wilds-wallet-trade-selection";
import { formatWildsPhiExact, parseWildsPhiInput } from "./wilds-wallet-format";
import { createWildsWalletTradeDraft, createWildsWalletTradeAgreement, type WildsWalletTradeAgreement, type WildsWalletTradeExchangeResult, type WildsWalletApproveTrade, type WildsWalletTradeDraft, type WildsWalletTradeResult, type WildsWalletProposeTrade } from "./wilds-wallet-trade";
import { admitWildsWalletTradeReview, sendSavedWildsWalletTradeReview, wildsWalletBrowserTradeRecoveryStore, type WildsWalletTradeRecoveryStore, type WildsWalletTradeReview } from "./wilds-wallet-trade-recovery";
import type { WildsWalletTradeInboxItem, WildsWalletTradeReply } from "./wilds-wallet-trade-messaging";
import type { WildsWalletAssetSendAsset } from "./wilds-wallet-asset-send";
import { wildsWalletTradeAgreementDigest } from "./wilds-wallet-trade";
import { sameWildzPlayerCoordinate } from "@/lib/receiz/wildz-player-coordinate";
import type { WildsWalletStagedTradeInboxItem } from "./wilds-wallet-staged-trade-inbox";
import type { WildsWalletStagedTradeIncomingAsset, WildsWalletStagedTradeAcceptIncomingAsset } from "./wilds-wallet-staged-trade-types";
import styles from "./WildsWalletTrade.module.css";

function describeTradeAsset(asset: WildsWalletAssetSendAsset) {
  if (asset.kind === "creature") return `Creature · ${asset.assetId}`;
  if (asset.kind === "package") return `Resource package · ${asset.packageId}`;
  const materials = asset.materialLotIds;
  const kind = materials.length && materials.every(id => id.startsWith("wildz:material:timber:")) ? "timber"
    : materials.length && materials.every(id => id.startsWith("wildz:material:stone:")) ? "stone"
    : materials.length && materials.every(id => id.startsWith("wildz:material:hay:")) ? "hay" : null;
  return [asset.foodItemIds.length ? `${asset.foodItemIds.length} food unit${asset.foodItemIds.length === 1 ? "" : "s"}` : "",
    kind ? `${materials.length} × ${kind}` : asset.materialLotIds.length ? `${asset.materialLotIds.length} material lot${asset.materialLotIds.length === 1 ? "" : "s"}` : "",
    asset.resourceLotIds.length ? `${asset.resourceLotIds.length} resource lot${asset.resourceLotIds.length === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ");
}

function TradeAmounts({ offer, request, offered, requested }: {
  offer: string; request: string; offered: string | null; requested: string | null;
}) {
  return <dl className={styles.amounts}>
    {([ [offer, offered], [request, requested] ] as const).map(([label, amount]) =>
      <div key={label}><dt>{label}</dt><dd>{amount === null ? "Check amount" : "Φ" + formatWildsPhiExact(amount)}</dd></div>)}
  </dl>;
}

function TradeAssets({ assets, names }: { assets: readonly WildsWalletAssetSendAsset[]; names: ReadonlyMap<string, string> }) {
  if (!assets.length) return null;
  return <ul className={styles.package}>{assets.map((asset, index) => {
    const name = asset.kind === "creature" && names.get(asset.assetId);
    const ids = asset.kind === "inventory" ? [...asset.foodItemIds, ...asset.materialLotIds, ...asset.resourceLotIds] : [];
    return <li key={index}><div>{name && <strong>{name}</strong>}{describeTradeAsset(asset)}
      {ids.length > 0 && <details><summary>View exact units</summary>{ids.map(id => <code key={id}>{id}</code>)}</details>}
    </div></li>;
  })}</ul>;
}

// A server render cannot see a browser-held review. Hydrate the same shell
// first, then open the saved review exactly once. In-game mounts are already
// client-side and read it synchronously without an effect or a network call.
const subscribeToClient = () => () => {};
export function WildsWalletTrade(props: React.ComponentProps<typeof TradePanel>) {
  const client = useSyncExternalStore(subscribeToClient, () => true, () => false);
  if (!client && props.publicUsername && (props.recoveryStore ?? wildsWalletBrowserTradeRecoveryStore) === wildsWalletBrowserTradeRecoveryStore) {
    return <section className={styles.panel} aria-label="Trade" aria-busy="true">Opening trade…</section>;
  }
  return <TradePanel key={props.publicUsername} {...props} />;
}

function TradePanel({ publicUsername, cards, nourishment, materialLots, resourceLots, resourceCards, incomingTrades = [], incomingAgreements = [], incomingAssets = [], onAcceptIncomingAsset, nativeTradeResults = {}, onProposeTrade, onApproveTrade, onRecoverTrade, recoveryStore = wildsWalletBrowserTradeRecoveryStore }: {
  publicUsername: string | null;
  cards?: readonly PortableCardAsset[];
  nourishment?: WildsNourishmentState;
  materialLots?: readonly WildsMaterialLotV1[];
  resourceLots?: readonly WildsResourceLotV1[];
  resourceCards?: readonly ExchangeCard[];
  onProposeTrade?: WildsWalletProposeTrade;
  incomingTrades?: readonly WildsWalletTradeInboxItem[];
  incomingAgreements?: readonly WildsWalletStagedTradeInboxItem[];
  incomingAssets?: readonly WildsWalletStagedTradeIncomingAsset[];
  onAcceptIncomingAsset?: WildsWalletStagedTradeAcceptIncomingAsset;
  onApproveTrade?: WildsWalletApproveTrade;
  onRecoverTrade?: WildsWalletApproveTrade;
  nativeTradeResults?: Readonly<Record<string,WildsWalletTradeExchangeResult>>;
  recoveryStore?: WildsWalletTradeRecoveryStore;
}) {
  const [restored] = useState(() => {
    try { return { review: publicUsername ? admitWildsWalletTradeReview(recoveryStore.load(publicUsername), publicUsername) : null, error: "" }; }
    catch { return { review: null, error: "Saved trade recovery is unavailable. Restore it before creating another offer." }; }
  });
  const [recipient, setRecipient] = useState("");
  const [phi, setPhi] = useState("");
  const [requestedPhi, setRequestedPhi] = useState("");
  const [note, setNote] = useState("");
  const [selected, setSelected] = useState<Readonly<Record<string, number>>>({});
  const [requestedAssets, setRequestedAssets] = useState<Readonly<Record<string, number>>>({});
  const [requestedCreatureName, setRequestedCreatureName] = useState("");
  const [review, setReview] = useState<WildsWalletTradeDraft | null>(restored.review?.draft ?? null);
  const [savedReview, setSavedReview] = useState<WildsWalletTradeReview | null>(restored.review);
  const [result, setResult] = useState<WildsWalletTradeResult | null>(restored.review?.result ?? (restored.review?.status === "pending" ? { status: "pending", message: "Recover this same trade offer." } : null));
  const [error, setError] = useState(restored.error);
  const [busy, setBusy] = useState(false);
  const [inReplyTo, setInReplyTo] = useState<WildsWalletTradeReply | undefined>(restored.review?.inReplyTo);
  const [agreement, setAgreement] = useState<WildsWalletTradeAgreement | null>(null);
  const [exchange, setExchange] = useState<WildsWalletTradeExchangeResult | null>(null);
  const [receiveResult, setReceiveResult] = useState<WildsWalletTradeExchangeResult | null>(null);
  const running = useRef(false);
  const agreementDigest=useMemo(()=>agreement?wildsWalletTradeAgreementDigest(agreement):null,[agreement]);
  const nativeResult=agreementDigest?nativeTradeResults[agreementDigest]:undefined;
  useEffect(()=>{if(nativeResult)setExchange(nativeResult);},[nativeResult]);
  const editing = !agreement && !review;
  const selections = useMemo(() => !editing ? [] : projectWildsWalletTradeSelections({ cards, nourishment, materialLots, resourceLots, resourceCards }), [editing, cards, nourishment, materialLots, resourceLots, resourceCards]);
  const wishlist = useMemo(() => projectWildsWalletTradeWishlist(selections.filter(item => item.category !== "creatures")), [selections]);
  const names = useMemo(() => agreement || incomingTrades.length || incomingAgreements.length || inReplyTo
    ? new Map(cards?.map(card => [card.id, card.manifest.name])) : new Map<string, string>(),
    [cards, agreement, incomingTrades.length, incomingAgreements.length, inReplyTo]);
  const requestNote = useMemo(() => createWildsWalletTradeRequestNote(wishlist, requestedAssets, note, requestedCreatureName),
    [wishlist, requestedAssets, note, requestedCreatureName]);
  const amount = phi.trim() ? parseWildsPhiInput(phi, { allowZero: true }) : "0";
  const requested = requestedPhi.trim() ? parseWildsPhiInput(requestedPhi, { allowZero: true }) : "0";
  const resetComposer = () => {
    setRecipient(""); setPhi(""); setRequestedPhi(""); setNote(""); setRequestedCreatureName("");
    setSelected({}); setRequestedAssets({}); setInReplyTo(undefined); setError("");
  };
  const prepare = () => {
    try {
      if (!publicUsername) throw Error("Sign in with your Receiz ID to propose a trade.");
      if (restored.error) throw Error(restored.error);
      if (inReplyTo && !sameWildzPlayerCoordinate(recipient, inReplyTo.senderHandle)) throw Error("Reply to the original sender or start a new offer.");
      if (Object.keys(requestedAssets).length !== wishlist.filter(item => requestedAssets[item.id] !== undefined).length)
        throw Error("The requested items changed. Clear the wishlist and choose again.");
      if (amount === null || requested === null) throw Error("Enter an exact PHI amount with up to six decimal places.");
      // Resolve exact units only when reviewing. Typing a recipient, amount
      // or note never needs to scan the entire collection.
      const chosen = selections.filter(item => selected[item.id] !== undefined).map(selection => ({ selection, quantity: selected[selection.id]! }));
      if (chosen.length !== Object.keys(selected).length) {
        setSelected(Object.fromEntries(chosen.map(({selection, quantity}) => [selection.id, quantity])));
        throw Error("Your inventory changed. Check the remaining selections before reviewing this trade.");
      }
      const draft = createWildsWalletTradeDraft({ attemptId: `wallet:trade:${crypto.randomUUID()}`, recipient, selfHandle: publicUsername,
        phiMicro: amount, requestedPhiMicro: requested, requestNote, selections: chosen });
      const saved: WildsWalletTradeReview = { schema: "wildz.wallet.trade-review.v1", owner: publicUsername, draft,
        labels: chosen.map(({selection, quantity}) => ({id: selection.id, label: selection.label, quantity})), status: "reviewed", ...(inReplyTo ? {inReplyTo} : {}) };
      recoveryStore.write(publicUsername, saved);
      setSavedReview(saved); setReview(draft);
      setError(""); setResult(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Check the trade details."); }
  };
  const propose = async () => {
    if (!review || !savedReview || !onProposeTrade || running.current) return;
    running.current = true; setBusy(true); setError("");
    try {
      const saved = await sendSavedWildsWalletTradeReview({ review: savedReview, store: recoveryStore, propose: onProposeTrade });
      setSavedReview(saved); setResult(saved.result ?? null);
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Trade recovery is unavailable."); }
    finally { running.current = false; setBusy(false); }
  };
  const approve = async (recover = false) => {
    const action = recover ? onRecoverTrade : onApproveTrade;
    if (!agreement || !action || running.current) return;
    running.current = true; setBusy(true); setError("");
    try { setExchange(await action(agreement)); }
    catch { setExchange({status: "pending", message: "Check this same exchange to recover its status."}); }
    finally { running.current = false; setBusy(false); }
  };
  const acceptIncoming = async (item: WildsWalletStagedTradeIncomingAsset) => {
    if (!onAcceptIncomingAsset || running.current) return;
    running.current = true; setBusy(true); setError("");
    try {
      const next = await onAcceptIncomingAsset(item.leg.legId);
      setReceiveResult(next);
      if (agreementDigest === wildsWalletTradeAgreementDigest(item.authority.plan.agreement)) setExchange(next);
    } catch { setReceiveResult({ status: "pending", message: "Check this same approved delivery to recover its acceptance." }); }
    finally { running.current = false; setBusy(false); }
  };
  const gift = agreement?.purpose === "gift";
  const receivingGift = gift && !!publicUsername && sameWildzPlayerCoordinate(agreement.second.senderHandle, publicUsername);
  return <section aria-labelledby="wilds-wallet-trade-title" className={styles.panel}>
    <header><small>PEER EXCHANGE</small><h2 id="wilds-wallet-trade-title">{gift ? "Review gift" : agreement ? "Review final exchange" : review ? "Review trade package" : inReplyTo ? "Build your counteroffer" : "Build a trade"}</h2><p>{gift ? "Review the exact gift before agreeing to receive it." : "Combine PHI, creatures and resources in one offer."}</p></header>
    {incomingAssets.length ? <div className={styles.inbox}><h3>Ready to receive</h3>{incomingAssets.map(item => <article key={item.leg.legId}>
      <h4>@{item.leg.senderHandle} · {describeTradeAsset(item.leg.request.asset)}</h4>
      <p>{item.status === "projection-pending" ? "Delivery is verified. Add the same saved received asset to your wallet." : item.status === "pending" ? "Check the same acceptance. Its original source will be preserved." : "This is the next delivery in your approved agreement."}</p>
      <button disabled={busy || !onAcceptIncomingAsset} type="button" onClick={() => { void acceptIncoming(item); }}>{busy ? "Checking acceptance…" : item.status === "projection-pending" ? "Refresh received asset" : item.status === "pending" ? "Check same acceptance" : item.authority.plan.agreement.purpose === "gift" ? "Accept gift delivery" : "Accept received asset"}</button>
    </article>)}</div> : null}
    {receiveResult ? <p role="status">{receiveResult.message}</p> : null}
    {!agreement && incomingAgreements.length ? <div className={styles.inbox}><h3>Agreements to review</h3>{incomingAgreements.map(item => <article key={item.id}>
      <h4>@{item.senderHandle} · {item.agreement.purpose === "gift" ? "Gift" : "Staged exchange"}</h4>
      {[item.agreement.first, item.agreement.second].filter(side => side.draft.offered.assets.length || side.draft.offered.phiMicro !== "0").map(side =>
        <div key={side.senderHandle}><p>@{side.senderHandle} sends Φ{formatWildsPhiExact(side.draft.offered.phiMicro)}</p>
          <TradeAssets assets={side.draft.offered.assets} names={names} /></div>)}
      <button disabled={busy || !onApproveTrade} type="button" onClick={() => { setAgreement(item.agreement); setExchange(null); setError(""); }}>{item.agreement.purpose === "gift" ? "Review gift" : "Review final exchange"}</button>
    </article>)}</div> : null}
    {editing && !inReplyTo && incomingTrades.length ? <div className={styles.inbox}><h3>Trade inbox</h3>{incomingTrades.map(item => <article key={item.id}>
      <h4>@{item.senderHandle} · {item.message.stage === "counteroffer" ? "Counteroffer" : "Trade offer"}</h4>
      <TradeAmounts offer="They offer" request="They ask" offered={item.message.draft.offered.phiMicro} requested={item.message.draft.requestedPhiMicro} />
      <TradeAssets assets={item.message.draft.offered.assets} names={names} />
      {item.message.draft.requestNote ? <p>{item.message.draft.requestNote}</p> : null}
      {item.message.stage === "offer" ? <button disabled={busy || savedReview?.status === "pending"} type="button" onClick={() => {
        try {if (publicUsername) recoveryStore.clear(publicUsername); setReview(null); setSavedReview(null); setResult(null); setError(""); setRecipient(item.senderHandle); setPhi(formatWildsPhiExact(item.message.draft.requestedPhiMicro)); setRequestedPhi(formatWildsPhiExact(item.message.draft.offered.phiMicro)); setNote("Your offered package"); setSelected({}); setRequestedAssets({}); setRequestedCreatureName(""); setInReplyTo({senderHandle: item.senderHandle, draft: item.message.draft});}
        catch (cause) {setError(cause instanceof Error ? cause.message : "Trade recovery is unavailable.");}
      }}>Choose what you send</button> : item.message.inReplyTo ? <button disabled={busy || savedReview?.status === "pending"} type="button" onClick={() => {
        try {setAgreement(createWildsWalletTradeAgreement(item.message.inReplyTo!, {senderHandle: item.senderHandle, draft: item.message.draft})); setExchange(null); setError("");}
        catch (cause) {setError(cause instanceof Error ? cause.message : "Check the trade agreement.");}
      }}>Review final trade</button> : null}
    </article>)}</div> : null}
    {agreement ? <>
      {(gift ? [agreement.first] : [agreement.first, agreement.second]).map(side => <div key={side.senderHandle}><h3>@{side.senderHandle} sends</h3>{side.draft.offered.phiMicro !== "0" ? <p>{formatWildsPhiExact(side.draft.offered.phiMicro)} Φ</p> : null}<TradeAssets assets={side.draft.offered.assets} names={names} /></div>)}
      <p>{gift ? "Both people approve this exact gift. Once it is delivered, the recipient accepts it below. Nothing is requested in return." : "Both people approve these exact packages. Sends then complete in order. Completed sends remain delivered if a later send needs recovery."}</p>
      {!exchange || exchange.status === "failed" ? <div className={styles.actions}><button disabled={busy} onClick={() => {setAgreement(null); setExchange(null);}} type="button">Back</button><button disabled={busy || !onApproveTrade} onClick={() => {void approve();}} type="button">{busy ? "Preparing approval…" : receivingGift ? "Accept gift" : gift ? "Approve gift" : "Approve exchange"}</button></div> : null}
      {exchange?.status === "awaiting-peer" || exchange?.status === "pending" ? <button disabled={busy || !onRecoverTrade} onClick={() => {void approve(true);}} type="button">{busy ? "Checking…" : gift ? "Check same gift" : "Check same exchange"}</button> : null}
      {exchange?.status === "committed" && exchange.assetRecoveryRequired ? <button disabled={busy || !onRecoverTrade} onClick={() => {void approve(true);}} type="button">{busy ? "Refreshing assets…" : "Refresh received assets"}</button> : null}
      {exchange ? <p role="status">{exchange.message}</p> : null}
      {exchange && exchange.status !== "failed" && <button type="button" disabled={busy} onClick={() => {setAgreement(null); setExchange(null); setReceiveResult(null);}}>Back to inbox</button>}
    </> : review ? <>
      <dl className={styles.review}><div><dt>Trade with</dt><dd>@{review.recipientHandle}</dd></div><div><dt>Your PHI</dt><dd>{formatWildsPhiExact(review.offered.phiMicro)} Φ</dd></div><div><dt>Requested PHI</dt><dd>{formatWildsPhiExact(review.requestedPhiMicro)} Φ</dd></div></dl>
      <ul className={styles.package}>{savedReview?.labels.map(({id, label, quantity}) => <li key={id}><span>{label}</span><b>{quantity}</b></li>)}</ul>
      {review.requestNote ? <p><strong>In exchange for:</strong> {review.requestNote}</p> : null}
      <p>They can accept or counteroffer. You both review the final packages before sending them in agreed stages.</p>
      {(!result && savedReview?.status !== "pending") || result?.status === "failed" ? <div className={styles.actions}><button disabled={busy} onClick={() => {
        try { if (publicUsername) recoveryStore.clear(publicUsername); setReview(null); setSavedReview(null); }
        catch (cause) { setError(cause instanceof Error ? cause.message : "Trade recovery is unavailable."); }
      }} type="button">Edit package</button><button disabled={busy || !onProposeTrade} onClick={() => { void propose(); }} type="button">{busy ? "Sending offer…" : "Send trade offer"}</button></div> : null}
      {result?.status === "pending" ? <button disabled={busy} onClick={() => { void propose(); }} type="button">{busy ? "Checking offer…" : "Check same offer"}</button> : null}
      {result ? <p role="status">{result.message}</p> : null}
      {result?.status === "offered" && savedReview?.inReplyTo && publicUsername ? <button type="button" onClick={() => {
        try {setAgreement(createWildsWalletTradeAgreement(savedReview.inReplyTo!, {senderHandle: publicUsername, draft: savedReview.draft})); setExchange(null); setError("");}
        catch (cause) {setError(cause instanceof Error ? cause.message : "Check the trade agreement.");}
      }}>Review final trade</button> : null}
      {result?.status === "offered" ? <button type="button" onClick={() => {
        try {if (publicUsername) recoveryStore.clear(publicUsername); setReview(null); setSavedReview(null); setResult(null); resetComposer();}
        catch (cause) {setError(cause instanceof Error ? cause.message : "Trade recovery is unavailable.");}
      }}>Build another offer</button> : null}
    </> : <>
      {inReplyTo && <div className={styles.inbox}><article>
        <h4>Replying to @{inReplyTo.senderHandle}</h4>
        <TradeAmounts offer="They offer" request="They ask" offered={inReplyTo.draft.offered.phiMicro} requested={inReplyTo.draft.requestedPhiMicro} />
        <TradeAssets assets={inReplyTo.draft.offered.assets} names={names} />
        {inReplyTo.draft.requestNote && <p>{inReplyTo.draft.requestNote}</p>}
        <button type="button" onClick={resetComposer}>Cancel counteroffer</button>
      </article></div>}
      <label><span>Trade with</span><input readOnly={Boolean(inReplyTo)} aria-label="Trade recipient" autoCapitalize="none" autoCorrect="off" placeholder="@username" value={recipient} onChange={event => setRecipient(event.target.value)} /></label>
      <div className={styles.columns}><label><span>PHI you offer</span><input aria-label="PHI offered in trade" inputMode="decimal" placeholder="0.00" value={phi} onChange={event => setPhi(event.target.value)} /></label><label><span>PHI you request</span><input aria-label="PHI requested in trade" inputMode="decimal" placeholder="0.00" value={requestedPhi} onChange={event => setRequestedPhi(event.target.value)} /></label></div>
      <WildsWalletTradeAssetSelector mode="offer" choices={selections} selected={selected} onChange={setSelected} />
      <label><span>Creature you request</span><input aria-label="Requested creature name" maxLength={120} placeholder="Enter the creature's name" value={requestedCreatureName} onChange={event => setRequestedCreatureName(event.target.value)} /><small>Your peer selects their exact creature when they respond.</small></label>
      <WildsWalletTradeAssetSelector mode="request" choices={wishlist} selected={requestedAssets} onChange={setRequestedAssets} />
      <label><span>Request note or other items</span><textarea aria-label="Assets requested in trade" maxLength={500} placeholder="Other items, quality or a note for your peer…" value={note} onChange={event => setNote(event.target.value)} /></label>
      {requestNote ? <p className={styles.requestPreview}>{requestNote}<small>{requestNote.length}/500 characters</small></p> : null}
      <TradeAmounts offer="You offer" request="You request" offered={amount} requested={requested} />
      {requestNote.length > 500 && <p role="alert">Shorten the request by {requestNote.length - 500} characters.</p>}
      <button className={styles.primary} disabled={busy || requestNote.length > 500} onClick={prepare} type="button">Review package</button>
    </>}
    {error ? <p role="alert">{error}</p> : null}
  </section>;
}

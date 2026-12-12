"use client";

import React, { useEffect, useRef, useState } from "react";
import { parseWildzPlayerCoordinate } from "@/lib/receiz/wildz-player-coordinate";
import { reviewWildsWalletGifts, submitWildsWalletGifts, type WildsWalletAssetSend, type WildsWalletAssetSendResult, type WildsWalletAssetSendSelection } from "./wilds-wallet-asset-send";
import styles from "./WildsWalletAssetSend.module.css";

export function WildsWalletAssetSend({ selection, publicUsername, onSendAsset, disabled = false, onLockChange }: {
  selection: WildsWalletAssetSendSelection;
  publicUsername: string | null;
  onSendAsset?: WildsWalletAssetSend;
  disabled?: boolean;
  onLockChange(locked: boolean): void;
}) {
  const [recipient, setRecipient] = useState("");
  const [input, setInput] = useState(selection.adjustableQuantity ? "1" : String(selection.quantity));
  const quantity = /^\d+$/.test(input) ? Number(input) : NaN;
  const valid = Number.isSafeInteger(quantity) && quantity > 0 && quantity <= selection.quantity;
  const [submitted, setSubmitted] = useState(0);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const [offers, setReview] = useState<ReturnType<typeof reviewWildsWalletGifts> | null>(null);
  const review = offers?.[0];
  const [result, setResult] = useState<WildsWalletAssetSendResult | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);
  const pending = result?.status === "pending";
  const prepare = () => {
    try {
      setReview(reviewWildsWalletGifts(selection, recipient, quantity, `wallet:asset-send:${crypto.randomUUID()}`, publicUsername));
      setResult(null); setError("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Check the send details."); }
  };
  const send = async () => {
    if (!offers || !review || !onSendAsset || running.current || disabled && !pending) return;
    running.current = true; setSending(true); onLockChange(true); setError("");
    let locked = true;
    try {
      const outcome = await submitWildsWalletGifts(offers, onSendAsset, submitted, () => mounted.current, setSubmitted);
      if (!mounted.current) return;
      setResult(outcome); locked = outcome.status === "pending";
    } catch {
      setResult({ status: "pending", retryable: false, message: "Delivery is still being checked. Check Messages before sending this asset again." });
    } finally { running.current = false; if (mounted.current) { setSending(false); onLockChange(locked); } }
  };
  return <section aria-label="Send selected wallet asset" className={styles.panel}>
    <header><small>DIRECT SEND</small><h3>{review ? "Review asset send" : `Send ${selection.label}`}</h3></header>
    {review ? <>
      <dl className={styles.review}>
        <div><dt>Asset</dt><dd>{review.label}</dd></div>
        <div><dt>Quantity</dt><dd>{quantity}{selection.asset.kind === "package" ? " whole resource card" : ""}</dd></div>
        <div><dt>Recipient</dt><dd>@{review.request.recipientHandle.replace(/\.receiz\.id$/, "")}</dd></div>
      </dl>
      {review.detail ? <p>{review.detail}</p> : null}
      {offers.length > 1 ? <p>{offers.length} separate offers of up to {offers[0]!.quantity} units. The recipient accepts each in Wallet. Earlier offers remain active if a later one stops.</p>
        : <p>The recipient reviews and accepts this gift in Wallet.</p>}
      {!result || result.status === "failed" ? <div className={styles.actions}>
        {!submitted && <button disabled={sending} onClick={() => { setReview(null); setResult(null); }} type="button">Edit details</button>}
        <button disabled={sending || disabled || !onSendAsset} onClick={() => { void send(); }} type="button">{sending ? "Sending…" : submitted ? "Continue remaining offers" : "Confirm send"}</button>
      </div> : null}
      {pending && result?.retryable ? <button disabled={sending} onClick={() => { void send(); }} type="button">{sending ? "Checking same send…" : "Retry same send"}</button> : null}
    </> : <>
      {selection.detail ? <p>{selection.detail}</p> : null}
      {selection.adjustableQuantity ? <>
        <div className={styles.quantity}>
          <label><span>Quantity · {selection.quantity} available</span>
            <input aria-label="Wallet asset quantity" aria-invalid={!valid} inputMode="numeric" pattern="[0-9]*" type="text" value={input}
              onFocus={event => event.currentTarget.select()} onChange={event => setInput(event.target.value)} />
          </label>
          <button type="button" disabled={disabled} onClick={() => setInput(String(selection.quantity))}>All</button>
        </div>
        {!valid && <p role="alert">Enter a whole number from 1 to {selection.quantity}.</p>}
      </> : <p>{selection.quantity} {selection.asset.kind === "package" ? "whole resource card" : selection.quantity === 1 ? "exact unit" : "exact units"}</p>}
      <label><span>Recipient</span><input aria-label="Wallet asset recipient" autoCapitalize="none" autoCorrect="off" value={recipient} placeholder="@username" onChange={(event) => setRecipient(event.target.value)} /></label>
      <button disabled={disabled || !onSendAsset || !parseWildzPlayerCoordinate(recipient) || !valid} onClick={prepare} type="button">Review send</button>
      {disabled || !onSendAsset ? <p>This asset is currently unavailable to send.</p> : null}
    </>}
    {sending ? <p role="status">Sending {quantity} {selection.label} to @{review?.request.recipientHandle.replace(/\.receiz\.id$/, "")}…{offers && offers.length > 1 ? ` Offer ${Math.min(submitted + 1, offers.length)} of ${offers.length}` : ""}</p> : null}
    {result ? <p role="status">{result.message}</p> : null}
    {error ? <p role="alert">{error}</p> : null}
  </section>;
}

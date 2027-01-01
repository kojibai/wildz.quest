"use client";

import React from "react";

import type { WildsWalletPresentationState } from "./wilds-wallet-controller";
import { formatWildsPhiCompact, formatWildsPhiExact } from "./wilds-wallet-format";
import { Icons } from "@/components/icons";
import { PhiNetworkAmount } from "./PhiNetworkMark";

function instrumentState(state: WildsWalletPresentationState) {
  if (state.status === "verified") return { tone: "verified", spoken: "verified" };
  if (state.status === "source-verified") return { tone: "verified", spoken: "verified" };
  if (state.status === "loading") return { tone: "pending", spoken: "verifying" };
  if (state.status === "authority-required" && state.edgeAuthorityVerified) return { tone: "verified", spoken: "balance projection unavailable" };
  if (state.status === "authority-required") return { tone: "secure", spoken: "authorization required" };
  if (state.status === "offline-verified") return { tone: "offline", spoken: state.requestId !== null ? "checking current balance" : "last verified balance" };
  if (state.status === "failed" || state.status === "revoked") return { tone: "failed", spoken: "unavailable" };
  return { tone: "secure", spoken: "not yet verified" };
}

export function WildsWalletInstrument({
  disabled,
  onOpen,
  state
}: {
  disabled: boolean;
  onOpen: (origin: HTMLButtonElement) => void;
  state: WildsWalletPresentationState;
}) {
  const status = instrumentState(state);
  const balanceLabel = state.balanceBasis === "observed" ? "Last known Phi" : state.balanceBasis === "current" ? (state.status === "offline-verified" ? "Last known Phi" : "Available Phi") : state.balanceBasis === "saved" ? "Verified Phi balance" : "Exact admitted Phi reserve";
  const exact = state.summary ? formatWildsPhiExact(state.summary.admittedPhiMicro) : null;
  return <button
    aria-label={exact
      ? `Open sovereign wallet. ${balanceLabel}: ${exact} Phi. Status: ${status.spoken}.`
      : `Open sovereign wallet. Phi reserve ${status.spoken}.`}
    className="wilds-wallet-instrument"
    data-wallet-status={status.tone}
    disabled={disabled}
    onClick={(event) => onOpen(event.currentTarget)}
    type="button"
  >
    <span aria-hidden="true" className="wilds-wallet-glyph"><Icons.wallet strokeWidth={1.8} /></span>
    <strong aria-hidden="true"><PhiNetworkAmount value={state.summary ? formatWildsPhiCompact(state.summary.admittedPhiMicro) : state.status === "loading" ? "…" : "—"} /></strong>
  </button>;
}

"use client";

import type { WildzWalletObservation, WildzWalletObservationPort } from "../../../lib/receiz/wildz-wallet-observation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { gateWildsWalletClientCapabilities, hydrateWildsWalletControllerState, renewWildsWalletControllerState, type WildsWalletControllerState, type WildsWalletPage, type WildsWalletReadResponse } from "./wilds-wallet-controller";
import { createWildsWalletControllerDriver, type WildsWalletControllerDriver, wildsWalletSharedSessionCache } from "./wilds-wallet-controller-driver";

import { walletConfigurationMissing, WildsWalletAuthorizationError } from "./wilds-wallet-authorization-error";
import { wildzGameplayBackground } from "@/lib/performance/wildz-gameplay-background";
import { createWildsWalletSendReadiness } from "./wilds-wallet-send-readiness";

type FetchResponse = Readonly<{ ok: boolean; status: number; json(): Promise<unknown> }>;
export type WildsWalletClientAuthorizationPort = Readonly<{
  authorize(input: Readonly<{ attempt: string; recipientUsername: string; amountPhiMicro: string; rail: "settlement" | "reserve" }>): Promise<Readonly<{ artifact: unknown; challenge: unknown }>>;
}>;
export type WildsWalletReadAuthorizationPort = Readonly<{
  authorize(): Promise<boolean>;
  projectSource?(): Promise<WildsWalletReadResponse | null>;
}>;

export function wildsWalletStatusNeedsIdentityReadAuthority(status: WildsWalletControllerState["status"], transportAuthorityRequired = false) {
  return transportAuthorityRequired || status === "authority-required" || status === "revoked";
}

export function useWildsWalletController(
  identityKey: string,
  authorityGeneration: string,
  options: Readonly<{ authorization?: WildsWalletClientAuthorizationPort; readAuthorization?: WildsWalletReadAuthorizationPort; backgroundReady?: boolean; sourceKey?: string; incarnation?: string; observation?: WildzWalletObservation | null; observationPort?: WildzWalletObservationPort }> = {}
) {
  const sourceKey = options.sourceKey ?? authorityGeneration;
  const [state, setState] = useState<WildsWalletControllerState>(() => hydrateWildsWalletControllerState(identityKey, authorityGeneration, wildsWalletSharedSessionCache, options.sourceKey, options.incarnation, options.observation));
  const [operationError, setOperationError] = useState<string | null>(null);
  const stateRef = useRef(state);
  const driverRef = useRef<WildsWalletControllerDriver | null>(null);
  if (!driverRef.current) {
    driverRef.current = createWildsWalletControllerDriver({
      identityKey,
      authorityGeneration,
      sourceKey: options.sourceKey,
      incarnation: options.incarnation, observation: options.observation, observationPort: options.observationPort,
      fetcher: (path, init) => fetch(path, { ...init, cache: "no-store", credentials: "same-origin", headers: init.method === "POST" ? { "content-type": "application/json" } : undefined }) as Promise<FetchResponse>,
      publish(next) { stateRef.current = next; setState(next); }
    });
    stateRef.current = driverRef.current.state;
  }
  const driver = driverRef.current;
  const sendReadinessRef = useRef<ReturnType<typeof createWildsWalletSendReadiness> | null>(null);
  if (!sendReadinessRef.current) sendReadinessRef.current = createWildsWalletSendReadiness({
    current: () => ({ ...driver.state, sourceKey: driver.sourceKey }),
    async continueSession(expected) {
      // Identity and network work begins only when Send is explicitly entered.
      const { defaultIdentityRepository, connectWildzProofSession } = await import("@/lib/receiz/wildz-identity-adapter");
      const active = await defaultIdentityRepository.active();
      if (!active || active.localAuthority !== "verified" || active.keyId !== expected.sourceKey || active.actorId !== expected.identityKey) return false;
      const connected = await connectWildzProofSession(active, { forceRemote: true });
      const current = await defaultIdentityRepository.active();
      return current?.keyId === active.keyId && current.actorId === active.actorId && connected.status === "connected" && connected.sessionKeyId === active.keyId;
    },
    refresh: () => driver.refresh({ replace: true })
  });
  const ensureSendReady = useCallback(() => driver.state.capabilities?.send.available ? Promise.resolve(true) : sendReadinessRef.current!(), [driver]);
  const readAuthorityErrorRef = useRef<WildsWalletAuthorizationError | null>(null);
  const readAuthorityPromiseRef = useRef<Promise<boolean> | null>(null);
  const backgroundReady = options.backgroundReady ?? true;
  const preloadGenerationRef = useRef("");
  useEffect(() => {
    if (stateRef.current.identityKey !== identityKey || stateRef.current.authorityGeneration !== authorityGeneration || driver.sourceKey !== sourceKey || stateRef.current.sourceKey !== options.sourceKey || stateRef.current.incarnation !== (options.incarnation ?? "legacy")) {
      readAuthorityPromiseRef.current = null;
      readAuthorityErrorRef.current = null;
      setOperationError(null);
      driver.setAuthority(identityKey, authorityGeneration, options.sourceKey, options.incarnation, options.observation, options.observationPort);
    }
  }, [authorityGeneration, driver, identityKey, sourceKey, options.sourceKey, options.incarnation, options.observation, options.observationPort]);
  useEffect(() => () => driver.dispose(), [driver]);
  useEffect(() => {
    const onVisibilityChange = () => { if (document.visibilityState === "hidden") driver.cancelPending(); };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [driver]);
  const renewReadAuthority = useCallback(() => {
    if (readAuthorityPromiseRef.current) return readAuthorityPromiseRef.current;
    if (!options.readAuthorization) return Promise.resolve(false);
    readAuthorityErrorRef.current = null;
    const operation = options.readAuthorization.authorize().catch((cause: unknown) => {
      // A late rejection from another identity must not affect this one's retries.
      if (readAuthorityPromiseRef.current === operation) {
        readAuthorityErrorRef.current = cause instanceof WildsWalletAuthorizationError ? cause : null;
      }
      return false;
    });
    readAuthorityPromiseRef.current = operation;
    void operation.finally(() => { if (readAuthorityPromiseRef.current === operation) readAuthorityPromiseRef.current = null; });
    return operation;
  }, [options.readAuthorization]);
  const secureTransferAuthority = useCallback(async () => {
    const current = driver.state;
    if (options.readAuthorization) {
      if (!await renewReadAuthority()) throw readAuthorityErrorRef.current ?? new Error("Wallet connection could not be renewed. Your funds and assets have not moved. Please retry.");
    }
    if (driver.state.identityKey !== current.identityKey || driver.state.authorityGeneration !== current.authorityGeneration) {
      throw new Error("The active account changed. Reopen Send for the current account.");
    }
  }, [driver, options.readAuthorization, renewReadAuthority]);
  const refreshWithIdentityAuthority = useCallback(async (refreshOptions: Readonly<{ replace?: boolean }> = {}) => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      if (driver.state.open) setOperationError("Wallet connection is offline. Reconnect when your device is online.");
      return;
    }
    const expected = driver.state;
    if (!options.readAuthorization) return driver.refresh(refreshOptions);
    const renewed = await driver.refreshAuthorized(renewReadAuthority, refreshOptions);
    const current = driver.state;
    if (current.identityKey !== expected.identityKey || current.authorityGeneration !== expected.authorityGeneration
      || current.sourceKey !== expected.sourceKey || current.incarnation !== expected.incarnation) return;
    if (!renewed) {
      if (current.open) setOperationError(readAuthorityErrorRef.current?.message ??
        `Wallet connection could not be renewed. Reference: ${current.readFailureCode ?? "WALLET_READ_UNAVAILABLE"}.`);
    } else if (current.status === "verified" && current.balanceBasis === "current") {
      readAuthorityErrorRef.current = null;
      setOperationError(message => message?.startsWith("Wallet connection") || message?.includes("No transfer was submitted. Reference:") ? null : message);
    }
  }, [driver, options.readAuthorization, renewReadAuthority]);
  const preloadKey = useMemo(() => JSON.stringify([identityKey, authorityGeneration, sourceKey, options.incarnation]),
    [identityKey, authorityGeneration, sourceKey, options.incarnation]);
  const admitSourceThenRefresh = useCallback(async (refreshOptions: Readonly<{ replace?: boolean }> = {}) => {
    const expected = { identityKey: driver.state.identityKey, authorityGeneration: driver.state.authorityGeneration };
    const authorization = options.readAuthorization;
    // Any actual read satisfies a queued preload for this exact source.
    // Scheduling alone never counts as reading, even under Strict Mode.
    if (authorization && expected.authorityGeneration) preloadGenerationRef.current = preloadKey;
    if (authorization?.projectSource) {
      void driver.projectSourceAuthority(() => authorization.projectSource!())
        .catch(() => { /* Failed projection grants no source authority; retry the read below. */ });
    }
    // Saved identity projection enriches the view independently. It must not
    // hold the live balance request behind a large imported proof archive.
    if (driver.state.identityKey !== expected.identityKey || driver.state.authorityGeneration !== expected.authorityGeneration) return;
    await refreshWithIdentityAuthority(refreshOptions);
  }, [driver, options.readAuthorization, preloadKey, refreshWithIdentityAuthority]);
  useEffect(() => {
    if (!backgroundReady) return;
    if (!authorityGeneration || !options.readAuthorization || preloadGenerationRef.current === preloadKey) return;
    let disposed = false;
    const preload = () => {
      if (disposed || preloadGenerationRef.current === preloadKey || document.visibilityState !== "visible") return;
      void admitSourceThenRefresh();
    };
    void wildzGameplayBackground.run(preload, { timeoutMs: 1_500 }).catch(() => undefined);
    return () => { disposed = true; };
  }, [backgroundReady, admitSourceThenRefresh, authorityGeneration, options.readAuthorization, preloadKey]);
  useEffect(() => {
    if (!backgroundReady) return;
    let disposed = false;
    const resume = () => {
      if (document.visibilityState !== "visible" || !options.readAuthorization) return;
      void wildzGameplayBackground.run(() => {
        if (disposed || document.visibilityState !== "visible") return;
        const current = driver.state;
        if (current.identityKey !== identityKey || current.authorityGeneration !== authorityGeneration) return;
        if (current.status !== "verified" || current.balanceBasis === "saved"
          || wildsWalletStatusNeedsIdentityReadAuthority(current.status, current.transportAuthorityRequired)) {
          return admitSourceThenRefresh();
        }
      }).catch(() => undefined);
    };
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      disposed = true;
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [backgroundReady, admitSourceThenRefresh, authorityGeneration, driver, identityKey, options.readAuthorization]);
  // Retry read-only work after cancellation or transient failure, even when the
  // terminal is closed and only the world HUD needs the balance.
  useEffect(() => {
    if (!backgroundReady) return;
    if (!authorityGeneration || !options.readAuthorization || state.status === "verified") return;
    // A known scope refusal needs an explicit open, resume or online event.
    // Do not even schedule a retry while that panel is closed.
    if (!state.open && wildsWalletStatusNeedsIdentityReadAuthority(state.status, state.transportAuthorityRequired)) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    let failures = 0;
    const retry = async () => {
      if (disposed) return;
      await wildzGameplayBackground.run(async () => {
        // A timer cannot repair missing deployment settings. Explicit actions,
        // account changes and reconnects can still retry immediately.
        if (disposed || readAuthorityPromiseRef.current || walletConfigurationMissing(readAuthorityErrorRef.current?.code)) return;
        if (!driver.state.open && wildsWalletStatusNeedsIdentityReadAuthority(driver.state.status, driver.state.transportAuthorityRequired)) return;
        if (document.visibilityState === "visible" && navigator.onLine !== false
          && driver.state.status !== "verified" && driver.state.requestId === null) {
          await admitSourceThenRefresh();
          failures = (driver.state as WildsWalletControllerState).status === "verified" ? 0 : failures + 1;
        }
      }).catch(() => undefined);
      if (!disposed) timer = setTimeout(retry, Math.min(30_000, 2_000 * 2 ** Math.min(failures, 4)));
    };
    timer = setTimeout(retry, 2_000);
    return () => { disposed = true; clearTimeout(timer); };
  }, [backgroundReady, admitSourceThenRefresh, authorityGeneration, driver, options.readAuthorization, state.open, state.status, state.transportAuthorityRequired]);
  const openTerminal = useCallback(() => { driver.open(); void admitSourceThenRefresh(); }, [admitSourceThenRefresh, driver]);
  const displayState = driver.state;
  const visible = displayState.identityKey === identityKey && displayState.authorityGeneration === authorityGeneration && displayState.sourceKey === options.sourceKey && displayState.incarnation === (options.incarnation ?? "legacy") ? displayState
    : renewWildsWalletControllerState(displayState, hydrateWildsWalletControllerState(identityKey, authorityGeneration, wildsWalletSharedSessionCache, options.sourceKey, options.incarnation, options.observation));
  const capabilities = visible.capabilities
    ? gateWildsWalletClientCapabilities(visible.capabilities, { proofAuthorization: Boolean(options.authorization) && visible.balanceBasis !== "observed" })
    : null;
  const lookupRecipient = useCallback(async (username: string) => {
    if (!await ensureSendReady()) return;
    return driver.lookupRecipient(username);
  }, [driver, ensureSendReady]);
  const stageTransfer = useCallback(async () => {
    setOperationError(null);
    const before = driver.state;
    if (!await ensureSendReady()) return;
    // Preview already verifies live balance, heads and scopes. A second full
    // wallet read would add three requests without strengthening that boundary.
    if (wildsWalletStatusNeedsIdentityReadAuthority(before.status, before.transportAuthorityRequired)) await refreshWithIdentityAuthority();
    if (driver.state.identityKey !== before.identityKey || driver.state.authorityGeneration !== before.authorityGeneration
      || driver.state.transfer.operationNonce !== before.transfer.operationNonce) return;
    if (driver.state.transportAuthorityRequired) { setOperationError(readAuthorityErrorRef.current?.message ?? "Wallet connection could not be renewed. Please retry."); return; }
    await driver.stageTransfer();
  }, [driver, ensureSendReady, refreshWithIdentityAuthority]);
  const authorizeTransfer = useCallback(async (pointerId: number) => {
    const authorization = options.authorization;
    const transfer = driver.state.transfer;
    if (!authorization || transfer.phase !== "authorize" || transfer.authorizationPointerId !== pointerId || !transfer.attempt
      || !transfer.recipientUsername || !transfer.amountPhiMicro || !transfer.rail) {
      driver.authorizationPointerCancel(pointerId);
      return;
    }
    setOperationError(null);
    try {
      await driver.signAndAuthorizeTransfer(pointerId, async (reviewed) => {
        if (wildsWalletStatusNeedsIdentityReadAuthority(driver.state.status, driver.state.transportAuthorityRequired)) await secureTransferAuthority();
        if (driver.state.transfer.phase !== "signing" || driver.state.transfer.attempt !== reviewed.attempt) throw new Error("wilds_wallet_transfer_review_changed");
        return authorization.authorize({ attempt: reviewed.attempt!, recipientUsername: reviewed.recipientUsername!, amountPhiMicro: reviewed.amountPhiMicro!, rail: reviewed.rail! });
      });
    } catch (cause) {
      setOperationError(cause instanceof WildsWalletAuthorizationError ? cause.message : "Transfer authorization could not be completed. Nothing was sent. Please retry.");
      driver.authorizationPointerCancel(pointerId);
    }
  }, [driver, options.authorization, secureTransferAuthority]);
  const recoverTransfer = useCallback(async () => {
    setOperationError(null);
    try {
      await secureTransferAuthority();
      await driver.recoverTransfer();
    } catch (cause) {
      setOperationError(cause instanceof WildsWalletAuthorizationError ? cause.message : "Payment status could not be checked. Reconnect and try again; this will not send another payment.");
    }
  }, [driver, secureTransferAuthority]);
  return {
    ...visible,
    operationError,
    edgeAuthorityVerified: visible.sourceAuthorityVerified || Boolean(authorityGeneration && options.readAuthorization),
    capabilities,
    openTerminal,
    closeTerminal: driver.close,
    navigate: (page: WildsWalletPage) => {
      driver.navigate(page);
      if (page === "send" && options.authorization) void ensureSendReady().catch(() => { if (driver.state.open && driver.state.page === "send") setOperationError("Send could not reconnect. Your wallet is unchanged. Please retry."); });
    },
    refresh: admitSourceThenRefresh,
    markObservationPending: driver.markObservationPending,
    lookupRecipient,
    selectTransferRecipient: driver.selectTransferRecipient,
    selectReceiveCoordinate: driver.selectReceiveCoordinate,
    reviewTransferAmount: driver.reviewTransferAmount,
    stageTransfer,
    secureTransferAuthority,
    authorizationPointerStart: driver.authorizationPointerStart,
    authorizationPointerCancel: driver.authorizationPointerCancel,
    authorizeTransfer: options.authorization ? authorizeTransfer : null,
    recoverTransfer,
    editTransfer(field: "recipient" | "amount") { setOperationError(null); driver.editTransfer(field); },
    resetTransfer() { setOperationError(null); driver.resetTransfer(); },
    expireTransferReview: driver.expireTransferReview,
    requestReceive: driver.requestReceive,
    cancelPending: driver.cancelPending,
    cancelForExclusiveOwner: driver.cancelForExclusiveOwner
  };
}

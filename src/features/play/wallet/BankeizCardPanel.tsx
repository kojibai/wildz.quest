"use client";

import { useEffect, useRef, useState } from "react";
import { mountBankeizCheckout, type BankeizCheckout } from "@bankeiz/payments/embedded";
import { formatWildsUsdCents } from "./wilds-wallet-format";
import styles from "./BankeizCardPanel.module.css";

export function BankeizCardPanel({ checkout, onDismiss, onCheck }: {
  checkout: BankeizCheckout;
  onDismiss(): void;
  onCheck(): void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const check = useRef(onCheck);
  check.current = onCheck;
  const [state, setState] = useState<"opening" | "ready" | "error">("opening");
  useEffect(() => {
    const panel = dialog.current!;
    panel.showModal();
    let dispose: (() => void) | undefined;
    try {
      dispose = mountBankeizCheckout(host.current!, checkout, {
        onReady: () => setState("ready"),
        onError: () => setState("error"),
        onCheck: () => check.current()
      });
    } catch { setState("error"); }
    return () => { dispose?.(); panel.close(); };
  }, [checkout]);
  return <dialog ref={dialog} className={styles.panel} aria-label="Add funds by card"
    onKeyDown={e => e.stopPropagation()} onCancel={e => { e.preventDefault(); onDismiss(); }}>
    <div className={styles.bar}>
      <strong>Add {formatWildsUsdCents(checkout.amountUsdCents)} to Wallet</strong>
      <button type="button" aria-label="Close checkout" onClick={onDismiss}>×</button>
    </div>
    <div className={styles.host} ref={host} />
    {state !== "ready" && <div role="status" className={styles.status}>
      {state === "opening" ? "Opening secure checkout…" : <>Checkout hasn’t loaded. <button type="button" onClick={onCheck}>Check status</button></>}
    </div>}
  </dialog>;
}

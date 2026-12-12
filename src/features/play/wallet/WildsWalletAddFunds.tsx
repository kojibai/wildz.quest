"use client";

import { CreditCard, Plus } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { parseWildzDepositAmount } from "@/lib/receiz/wildz-wallet-card-funding";
import { formatWildsPhiExact, formatWildsUsdCents } from "./wilds-wallet-format";
import styles from "./WildsWalletAddFunds.module.css";

type Saved = Awaited<ReturnType<typeof import("./wilds-wallet-card-funding-browser").readWalletDeposit>>;
const loadFunding = () => import("./wilds-wallet-card-funding-browser");

export function WildsWalletAddFunds({ scope, onRefresh, resume }: {
  scope: { keyId: string; ownerHandle: string };
  onRefresh?: () => void;
  resume?: boolean;
}) {
  const [open, setOpen] = useState(Boolean(resume));
  const [amount, setAmount] = useState("");
  const [saved, setSaved] = useState<Saved>(null);
  const [readFailed, setReadFailed] = useState(false);
  const [working, setWorking] = useState(false);
  const [settling, setSettling] = useState(false);
  const [status, setStatus] = useState("");
  const id = useId();
  const mounted = useRef(false);
  const inFlight = useRef(false);
  const successfulRefresh = useRef(onRefresh);
  successfulRefresh.current = onRefresh;
  const session = saved?.stage === "checkout" ? saved.checkout : null;
  const cents = parseWildzDepositAmount(amount);

  async function perform(action: "read" | "start" | "check", original = saved) {
    if (inFlight.current || action === "start" && (!cents || saved || readFailed)) return;
    inFlight.current = true;
    setWorking(true);
    setStatus("");
    const isCurrent = () => mounted.current;
    try {
      const funding = await loadFunding();
      if (!isCurrent()) return;
      if (action === "start" && cents) {
        const next = await funding.startWalletDeposit(scope, cents, isCurrent);
        if (isCurrent()) { setSaved(next); window.location.assign(next.checkout.checkoutUrl); }
      } else if (action === "check" && original?.stage === "checkout") {
        const result = await funding.checkWalletDeposit(scope, original, isCurrent);
        if (!isCurrent()) return;
        setSettling(result.status === "settling");
        if (result.status === "credited") {
          setStatus(`${formatWildsPhiExact(result.amountPhiMicro)} PHI added to your Wallet.`);
          setSaved(null);
          setAmount("");
          successfulRefresh.current?.();
        } else if (result.status === "expired") {
          setStatus("This checkout expired. Choose an amount to start again.");
          setSaved(null);
        } else if (result.status === "settling") setStatus("Receiz is confirming your deposit. Check this same deposit again shortly.");
        else setStatus("This deposit is still open.");
      } else {
        const next = await funding.readWalletDeposit(scope);
        if (isCurrent()) { setReadFailed(false); setSaved(next); if (next?.stage !== "checkout") setSettling(false); }
      }
    } catch (error) {
      if (!isCurrent()) return;
      if (action === "read") { setReadFailed(true); setSaved(null); setSettling(false); }
      if (action === "check") checks.current = 3;
      setStatus(error instanceof Error ? error.message : "The deposit is temporarily unavailable.");
      if (action === "start") {
        try {
          const next = await (await loadFunding()).readWalletDeposit(scope);
          if (isCurrent()) { setReadFailed(false); setSaved(next); if (next?.stage !== "checkout") setSettling(false); }
        } catch { if (isCurrent()) setReadFailed(true); }
      }
    } finally {
      inFlight.current = false;
      if (isCurrent()) setWorking(false);
    }
  }

  const loadSaved = useRef(perform);
  loadSaved.current = perform;
  useEffect(() => {
    mounted.current = true;
    if (resume) { setOpen(true); void loadSaved.current("read"); }
    return () => { mounted.current = false; };
  }, [resume]);
  useEffect(() => {
    if (!resume || !session || !open) return;
    const checkOnReturn = () => {
      if (document.visibilityState !== "visible") return;
      document.removeEventListener("visibilitychange", checkOnReturn);
      checks.current = 0;
      void loadSaved.current("check", { stage: "checkout", checkout: session });
    };
    document.addEventListener("visibilitychange", checkOnReturn);
    checkOnReturn();
    return () => document.removeEventListener("visibilitychange", checkOnReturn);
  }, [resume, session, open]);

  // Read only the original checkout. Bounded polling stops when hidden,
  // closed, settled or manually interrupted. Never reopen a payment here.
  const checks = useRef(0);
  useEffect(() => {
    if (!open || !session || !settling || working || checks.current >= 3) return;
    let timeout: number | undefined;
    const check = () => {
      if (document.visibilityState !== "visible" || inFlight.current || checks.current >= 3) return;
      checks.current += 1;
      void loadSaved.current("check", { stage: "checkout", checkout: session });
    };
    const visibility = () => {
      window.clearTimeout(timeout);
      if (document.visibilityState === "visible") check();
    };
    if (document.visibilityState === "visible") timeout = window.setTimeout(check, 3000 * 2 ** checks.current);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.clearTimeout(timeout);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [open, session, settling, working]);

  return <div className={styles.root}>
    <button className={styles.toggle} type="button" aria-expanded={open} aria-controls={id} onClick={() => {
      if (!open) { checks.current = 0; void perform("read"); }
      setOpen(!open);
    }}><Plus size={17} aria-hidden="true" />Add funds</button>
    {open && <section className={styles.panel} id={id} aria-label="Add funds">
      {readFailed ? <button type="button" disabled={working} className={styles.secondary} onClick={() => void perform("read")}>
        {working ? "Checking…" : "Retry saved deposit"}
      </button> : saved?.stage === "submitting" ? <p role="status">Receiz is still confirming this checkout. Keep this device and recovery reference <code>{saved.basis.reference}</code>.</p>
        : session ? <>
          <div className={styles.summary}><CreditCard size={19} aria-hidden="true" /><span>Card deposit</span><strong>{formatWildsUsdCents(session.cents)}</strong></div>
          {!settling && <a className={styles.secondary} href={session.checkoutUrl}>Continue secure checkout</a>}
          <button type="button" className={styles.secondary} disabled={working} onClick={() => void perform("check")}>{working ? "Checking…" : "Check deposit status"}</button>
        </> : <form onSubmit={event => { event.preventDefault(); void perform("start"); }}>
          <label className={styles.label} htmlFor={id + "-amount"}>Deposit amount</label>
          <div className={styles.entry}><span aria-hidden="true">$</span><input id={id + "-amount"} inputMode="decimal" value={amount}
            aria-invalid={Boolean(amount.trim() && !cents)} aria-describedby={id + "-limits"}
            maxLength={9} placeholder="0.00" disabled={working} onChange={event => setAmount(event.target.value)} /><span>USD</span></div>
          <p id={id + "-limits"} role={amount.trim() && !cents ? "status" : undefined}>{amount.trim() && !cents
            ? "Enter $0.50 to $100,000.00 with up to two decimal places."
            : "Minimum $0.50 · Maximum $100,000.00"}</p>
          <div className={styles.presets} aria-label="Suggested amounts">{["10", "25", "50"].map(preset =>
            <button key={preset} type="button" disabled={working} aria-pressed={cents === preset + "00"} onClick={() => setAmount(preset + ".00")}>${preset}</button>)}</div>
          <button className={styles.primary} type="submit" disabled={!cents || working}><CreditCard size={16} aria-hidden="true" />
            {working ? "Preparing checkout…" : cents ? `Continue with ${formatWildsUsdCents(cents)}` : "Continue with card"}
          </button>
          <p>You’ll return here after secure checkout. Your balance updates when Receiz confirms the deposit.</p>
        </form>}
      {status && <p className={styles.status} role="status">{status}</p>}
    </section>}
  </div>;
}

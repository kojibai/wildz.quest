import { observeReceizKai } from "@receiz/sdk";
import { formatWildsPhiMoney, formatWildsUsdCents } from "../play/wallet/wilds-wallet-format";
import { marketPhiMicroForCents } from "../../lib/receiz/wildz-market-quote-v128";
import { receizLocalDisplayRateAmountV129 } from "./receiz-local-display-rate-v129";
import styles from "./WildzPrice.module.css";

// Browsing uses the shared local Receiz pulse projection. A wallet review
// always supplies its actual Phi amount, including after a funding return.
export function WildzPrice({ cents, exact, rate, phiFirst = false }: { phiFirst?: boolean; cents: string | number; exact?: string; rate?: string }) {
  const usd = formatWildsUsdCents(String(cents));
  if (String(cents) === "0") return <>Free</>;
  let micro = exact;
  if (!micro) {
    try {
      let displayRate = rate;
      if (displayRate == null) {
        const { coordinate } = observeReceizKai();
        if (!coordinate) return <>{usd}</>;
        displayRate = receizLocalDisplayRateAmountV129(String(coordinate.uPulse));
      }
      micro = marketPhiMicroForCents(String(cents), displayRate);
    } catch { return <>{usd}</>; }
  }
  const phi = formatWildsPhiMoney(micro);
  const payment = <>{!exact && <span className={styles.approx} aria-label="Estimated">≈</span>}{phi}</>;
  const primary = phiFirst ? phi : usd, secondary = phiFirst ? usd : phi;
  return <span className={styles.price} title={exact ? "Exact wallet payment" : "Estimated Φ · Confirm the wallet quote before paying"}>
    <span style={{fontSize:`min(1em, ${132 / primary.length}cqi)`}}>
      {phiFirst ? payment : usd}
    </span>
    <small style={{fontSize:`min(13px, max(10px, .64em), ${140 / secondary.length}cqi)`}}>{phiFirst ? usd : payment}</small>
  </span>;
}

import { receizKaiNow } from "@receiz/sdk";
import { formatWildsPhiMoney, formatWildsUsdCents } from "../play/wallet/wilds-wallet-format";
import { marketPhiMicroForCents } from "../../lib/receiz/wildz-market-quote-v128";
import { receizLocalDisplayRateAmountV129 } from "./receiz-local-display-rate-v129";
import styles from "./WildzPrice.module.css";

// Browsing uses the shared local Receiz pulse projection. A wallet review
// always supplies its actual Phi amount, including after a funding return.
export function WildzPrice({ cents, exact, rate }: { cents: string | number; exact?: string; rate?: string }) {
  const usd = formatWildsUsdCents(String(cents));
  if (String(cents) === "0") return <>Free</>;
  let micro = exact;
  if (!micro) {
    try {
      const displayRate = rate ?? receizLocalDisplayRateAmountV129(String(receizKaiNow().uPulse));
      micro = marketPhiMicroForCents(String(cents), displayRate);
    } catch { return <>{usd}</>; }
  }
  const phi = formatWildsPhiMoney(micro);
  return <span className={styles.price} title={exact ? "Exact wallet payment" : "Estimated Φ · Confirm the wallet quote before paying"}>
    <span style={{fontSize:`min(1em, ${132 / phi.length}cqi)`}}>
      {!exact && <span className={styles.approx} aria-label="Estimated">≈</span>}{phi}
    </span>
    <small style={{fontSize:`min(13px, max(10px, .64em), ${140 / usd.length}cqi)`}}>{usd}</small>
  </span>;
}

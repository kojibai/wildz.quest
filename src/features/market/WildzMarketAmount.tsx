import {formatWildsPhiExact,formatWildsUsdCents} from "../play/wallet/wilds-wallet-format";
import styles from "./WildzMarketSheet.module.css";

// Size against the available column without DOM measurements, observers or
// floating-point currency conversion. Never substitute a rounded label.
export function MarketAmount({amount,unit,badge=false}:{amount:string;unit:"usd"|"phi";badge?:boolean}) {
  const exact = unit === "usd" ? formatWildsUsdCents(amount) : `${formatWildsPhiExact(amount)} Φ`;
  const width = exact.length - (exact.match(/[., ]/g)?.length ?? 0) * 0.35;
  return <span className={styles.amount} title={exact} style={{fontSize:`min(1em, ${130/width}cqi)`}}>{badge ? <strong>{exact}</strong> : exact}</span>;
}

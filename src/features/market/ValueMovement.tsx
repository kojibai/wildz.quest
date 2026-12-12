import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { formatWildzMarketValueChange } from "./wildz-market-value";
import styles from "./WildzMarketSheet.module.css";

export function ValueMovement({ bps, period }: { bps?: string | null; period: string }) {
  const label = bps ? formatWildzMarketValueChange(bps) : "—";
  if (!bps || label === "—") return <small className={styles.movement} title="No comparison yet">—</small>;
  const amount = BigInt(bps);
  const Icon = amount > 0n ? ArrowUpRight : amount < 0n ? ArrowDownRight : Minus;
  return <small className={styles.movement} data-direction={amount > 0n ? "up" : amount < 0n ? "down" : "flat"}
    title={`Value change · ${period} · ${label}`}>
    <Icon size={14} strokeWidth={2.5} aria-hidden/>{label}
  </small>;
}

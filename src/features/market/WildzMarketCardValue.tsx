"use client";

import { MarketAssetContext } from "./market-asset-context";
import { useContext, useCallback, useEffect, useRef } from "react";
import { ValueMovement } from "./ValueMovement";
import type { WildzMarketOwnedCard } from "../../lib/receiz/wildz-market-collection";
import { MarketAmount } from "./WildzMarketAmount";

import styles from "./WildzMarketSheet.module.css";

export function CardValue({ card, onChart, onVisible, compact = false, href, period }: {
  period?: string;
  card: WildzMarketOwnedCard | Pick<WildzMarketOwnedCard,"assetId"|"title"|"proofDigest"|"value"|"valueUnavailable">;
  onChart?(origin: HTMLElement): void;
  onVisible?(assetId: string): void;
  compact?: boolean;
  href?: string;
}) {
  const badge = useRef<HTMLElement | null>(null);
  const setBadge = useCallback((node: HTMLElement | null) => { badge.current = node; }, []);
  useEffect(() => {
    if (!onVisible || !badge.current) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); onVisible(card.assetId); }
    }, { rootMargin: "80px" });
    observer.observe(badge.current);
    return () => observer.disconnect();
  }, [card.assetId, card.proofDigest, onVisible]);
  const scope = useContext(MarketAssetContext);
  const live = compact && scope?.assetId === card.assetId && scope.digest === card.proofDigest ? scope : null;
  const value = live?.badge ?? card.value;
  const bps = live?.movement ? live.movement.bps : value?.changeBps;
  const phi = live?.movement?.unit === "phi" || value?.displayUsdCents === null;
  const content = <>{!compact ? <span>Proof value</span> : null}<div>
    <span className={styles.amountSlot}>{value ? <MarketAmount badge amount={phi ? value.proofValuePhiMicro : value.displayUsdCents!} unit={phi ? "phi" : "usd"}/> : <strong>{card.valueUnavailable ? "Value unavailable" : "—"}</strong>}</span>
    {value && <ValueMovement bps={bps} period={live?.movement?.period??period??"Recent chart window"}/>}
  </div></>;
  const props = { ref: setBadge, className: styles.tileValue, "data-market-value-asset": card.assetId, title: card.valueUnavailable };
  return href
    ? <a {...props} href={href} aria-label={onChart ? `View value chart · ${card.title}` : `Open ${card.title} standalone card · proof value`} onClick={onChart ? event => { event.preventDefault(); onChart(event.currentTarget); } : undefined}>{content}</a>
    : <button {...props} type="button" aria-label={`View value chart · ${card.title}`} onClick={event => onChart?.(event.currentTarget)}>{content}</button>;
}

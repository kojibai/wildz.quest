import { WildzPrice } from "./WildzPrice";

export function WildzTradeConfirm({ listing, onConfirm, busy, disabled = false }: { listing: { priceCents: number }; onConfirm: () => void; busy: boolean; disabled?: boolean }) { return <div className="wildz-trade-confirm"><span>Pay with your Receiz wallet</span><strong><WildzPrice cents={listing.priceCents}/></strong><button type="button" onClick={onConfirm} disabled={busy || disabled}>{busy ? "Confirming…" : "Confirm purchase"}</button></div>; }

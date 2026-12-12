import { sameWildzPlayerCoordinate } from "../../lib/receiz/wildz-player-coordinate";
import { formatWildsUsdCents } from "../play/wallet/wilds-wallet-format";

export const isWildzHouse = (handle:string) => sameWildzPlayerCoordinate(handle,"wildz.receiz.id");

/** Price suggestions only. The normal offer, reservation, payment and accepted
 * delivery checks still belong to the named participants' Market service. */
export function housePrices(estimate?:string|null) {
  if (!estimate || !/^[1-9][0-9]{0,9}$/.test(estimate) || BigInt(estimate)>1_000_000_000n) return null;
  const bid = (BigInt(estimate)*80n+50n)/100n;
  return { offerCents:String(bid), resaleCents:estimate };
}

export function marketPriceInput(cents:string) {
  return formatWildsUsdCents(cents).replace(/[$,]/g,"");
}

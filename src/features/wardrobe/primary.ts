import { canonicalPortableCardJson, sha256PortableBasis } from "../play/portable-card";
import { parseWildzCharacter, type WildzCharacterGenesis } from "../identity/wildz-genesis";
import { reviewPrimary, tailor } from "./styles";
import { admitWildzMarketConnectQuoteV128, type WildzMarketConnectQuoteV128 } from "../../lib/receiz/wildz-market-quote-v128";

import { SPARK_BEANS, REST_BEANS, SHORTFALL_CENTS_PER_BEAN } from "../play/fusion-plan";

export const PHOTO_FACE_CENTS = 499;
export type StudioCart = { character: WildzCharacterGenesis; ids: string[]; designs?: string[]; photo: boolean; cents: number; beans?: {quantity:number; lot:string} };
export const studioDigest = (input: unknown) => sha256PortableBasis(canonicalPortableCardJson(input)).slice(7);

export function primaryDesigns(cart: StudioCart, keyId: string, owner: string) {
  const character = parseWildzCharacter(JSON.stringify(cart?.character));
  if (!character || character.identityRef !== keyId || owner === tailor || !Array.isArray(cart.ids)
    || typeof cart.photo !== "boolean" || (cart.photo && cart.ids.length)) throw Error("Invalid explorer selection.");
  const beans = cart.beans;
  if (beans !== undefined && (!beans || cart.ids.length || cart.photo || !Number.isSafeInteger(beans.quantity)
    || beans.quantity < 1 || beans.quantity > SPARK_BEANS + 2 * REST_BEANS ||
    typeof beans.lot !== "string" || !/^[a-f0-9]{32}$/.test(beans.lot))) throw Error("Invalid Trail Bean order.");
  const {items,total} = beans ? {items:[], total: beans.quantity * SHORTFALL_CENTS_PER_BEAN} : cart.photo ? {items: [], total: PHOTO_FACE_CENTS} : reviewPrimary(character,cart.ids,new Set(),cart.designs);
  const ids = items.map(p => p.id);
  if (total !== cart.cents || !ids.every((id,i)=>id===cart.ids[i])) throw Error("The reviewed price or designs changed.");
  const editions = beans ? [studioDigest(["trail-beans",keyId,beans.lot,beans.quantity])] : cart.photo ? [studioDigest(["photo-face",keyId])] : ids;
  const reference = studioDigest(["wildz.studio.primary.v1",keyId,owner,tailor,editions,total]);
  return {items,total,editions,reference};
}

export function studioOrder(cart:StudioCart,keyId:string,owner:string,value:WildzMarketConnectQuoteV128) {
  return reviewStudioCart(cart,keyId,owner).orderFor(value);
}

// Scope one validated selection to one request. Every quote (including a
// renewal) must still bind the buyer, exact price and its own operation nonce.
export function reviewStudioCart(cart:StudioCart,keyId:string,owner:string) {
  const terms=primaryDesigns(cart,keyId,owner);
  return {terms,orderFor:(value:WildzMarketConnectQuoteV128)=>bindStudioQuote(terms,owner,value)};
}

function bindStudioQuote(terms:ReturnType<typeof primaryDesigns>,owner:string,value:WildzMarketConnectQuoteV128) {
  const quote=admitWildzMarketConnectQuoteV128(value);
  if (quote.ownerHandle!==owner || quote.priceUsdCents!==String(terms.total)) throw Error("Wrong buyer or price.");
  const purchaseId="market:purchase:"+studioDigest([terms.reference,quote]);
  const leg={attemptId:purchaseId+":studio",senderHandle:owner,recipientHandle:tailor,amountPhiMicro:quote.amountPhiMicro};
  return {...terms,purchaseId,quote,leg,operationNonce:sha256PortableBasis(leg.attemptId).slice(7)};
}

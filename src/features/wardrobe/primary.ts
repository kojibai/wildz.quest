import { canonicalPortableCardJson, sha256PortableBasis } from "../play/portable-card";
import { parseWildzCharacter, type WildzCharacterGenesis } from "../identity/wildz-genesis";
import { reviewPrimary, tailor } from "./styles";
import { admitWildzMarketConnectQuoteV128, type WildzMarketConnectQuoteV128 } from "../../lib/receiz/wildz-market-quote-v128";

export const PHOTO_FACE_CENTS = 499;
export type StudioCart = { character: WildzCharacterGenesis; ids: string[]; photo: boolean; cents: number };
export const studioDigest = (input: unknown) => sha256PortableBasis(canonicalPortableCardJson(input)).slice(7);

export function primaryDesigns(cart: StudioCart, keyId: string, owner: string) {
  const character = parseWildzCharacter(JSON.stringify(cart?.character));
  if (!character || character.identityRef !== keyId || owner === tailor || !Array.isArray(cart.ids)
    || typeof cart.photo !== "boolean" || (cart.photo && cart.ids.length)) throw Error("Invalid explorer selection.");
  const {items,total} = cart.photo ? {items: [], total: PHOTO_FACE_CENTS} : reviewPrimary(character,cart.ids,new Set());
  const ids = items.map(p => p.id);
  if (total !== cart.cents || !ids.every((id,i)=>id===cart.ids[i])) throw Error("The reviewed price or designs changed.");
  const editions = cart.photo ? [studioDigest(["photo-face",keyId])] : ids;
  const reference = studioDigest(["wildz.studio.primary.v1",keyId,owner,tailor,editions,total]);
  return {items,total,editions,reference};
}

export function studioOrder(cart:StudioCart,keyId:string,owner:string,value:WildzMarketConnectQuoteV128) {
  const terms=primaryDesigns(cart,keyId,owner);
  const quote=admitWildzMarketConnectQuoteV128(value);
  if (quote.ownerHandle!==owner || quote.priceUsdCents!==String(terms.total)) throw Error("Wrong buyer or price.");
  const purchaseId="market:purchase:"+studioDigest([terms.reference,quote]);
  const leg={attemptId:purchaseId+":studio",senderHandle:owner,recipientHandle:tailor,amountPhiMicro:quote.amountPhiMicro};
  return {...terms,purchaseId,quote,leg,operationNonce:sha256PortableBasis(leg.attemptId).slice(7)};
}

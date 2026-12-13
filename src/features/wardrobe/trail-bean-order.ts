import { serializeReceizPortableAssetDocument } from "@receiz/sdk";
import { prepareWildsPortableDocumentV128 } from "../../lib/receiz/wilds-portable-document-v128";
import { studioSettlement, type StudioSettlement } from "../../lib/receiz/wildz-wardrobe";
import { sameWildzPlayerCoordinate } from "../../lib/receiz/wildz-player-coordinate";
import type { PlayState } from "../play/game-state";
import { openWildsWalletNativeOriginal, type WildsWalletBearerOpenPort } from "../play/wallet/wilds-wallet-bearer-gift-proof";
import { studioOrder, type StudioCart } from "./primary";

// One non-transferable receipt for the exact reviewed lot. The server issues it
// only after opening the bound Connect attempt and observing actual proceeds.
type Order = ReturnType<typeof studioOrder>;
export async function beanDocument(order:Order, quantity:number, settlement:StudioSettlement) {
  const purchase=studioSettlement(settlement,order.leg.senderHandle);
  if(purchase.purchaseId!==order.purchaseId || purchase.totalCents!==order.total ||
    purchase.amountPhiMicro!==order.leg.amountPhiMicro) throw Error("Trail Bean settlement changed.");
  const lot=order.editions[0]!;
  return prepareWildsPortableDocumentV128({assetType:"proof_object",
    payload:{mimeType:"application/vnd.wildz.trail-beans.v1+json",bytes:new TextEncoder().encode(JSON.stringify({lot,quantity}))},
    ownership:{ownerReceizId:purchase.buyer,custody:"current",proofRef:"genesis"},
    provenance:{root:"wildz:trail-beans:"+lot,appends:[]},settlement:purchase});
}

// Called with the delivery from the authenticated purchase route. Reopen
// the exact Original before retaining it or updating the explorer's balance.
export async function openBeanDelivery(input:unknown, cart:StudioCart, keyId:string, owner:string,
  quote:Order["quote"], artifacts?:WildsWalletBearerOpenPort) {
  const order=studioOrder(cart,keyId,owner,quote);
  if(!cart.beans) throw Error("Expected a Trail Bean order.");
  const {quantity}=cart.beans;
  const {original,opened}=await openWildsWalletNativeOriginal(input,artifacts);
  const bytes=opened.verifiedPayload.bytes;
  const {settlement}=JSON.parse(new TextDecoder().decode(bytes));
  const expected=serializeReceizPortableAssetDocument(await beanDocument(order,quantity,settlement));
  if(opened.sealedArtifact.continuity.ownerReceizId!==owner || bytes.length!==expected.length ||
    expected.some((byte,i)=>byte!==bytes[i])) throw Error("The Trail Bean receipt is for a different order.");
  const transfer=String(settlement.transferId);
  return {original, transfer, credit(state:PlayState) {
    if(!sameWildzPlayerCoordinate(state.explorerProgress?.ownerReceizId??"",owner))
      throw Error("Return to the explorer who bought these Beans.");
    const prior=state.beanPurchases?.[transfer];
    if(prior===original.artifactSha256) return state;
    if(prior || !Number.isSafeInteger(state.beans+quantity)) throw Error("Check the original Trail Bean delivery.");
    return {...state,beans:state.beans+quantity,beanPurchases:{...state.beanPurchases,[transfer]:original.artifactSha256},
      lastEvent:quantity+" Trail Bean"+(quantity===1?"":"s")+" added. Review the pair before starting a family."};
  }};
}

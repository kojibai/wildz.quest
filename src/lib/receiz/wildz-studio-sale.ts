import { serializeReceizPortableAssetDocument, transportReceizSealedArtifactV124, type ReceizClient } from "@receiz/sdk";
import type {Piece} from "../../features/wardrobe/styles";
import {openStyle,styleDocument,type StudioSettlement} from "./wildz-wardrobe";
import {openPhotoPass,photoPassDocument} from "../../features/wardrobe/photo-pass";
import {beanDocument, openBeanDelivery} from "../../features/wardrobe/trail-bean-order";
import {studioDigest, studioOrder, type StudioCart} from "../../features/wardrobe/primary";

export async function issuePurchasedDesign(item:Piece|null,keyId:string,settlement:StudioSettlement,
  buyer:{assets:Pick<ReceizClient["assets"],"createProofObject">; artifacts:Pick<ReceizClient["artifacts"],"verifyAndOpen">}) {
  const document=item ? await styleDocument(item,settlement) : await photoPassDocument(keyId,settlement);
  const id=item?.id??studioDigest(["photo-face",keyId]);
  const bytes=serializeReceizPortableAssetDocument(document);
  const seal=await buyer.assets.createProofObject({assetType:"proof_object",
    payload:{bytes,mimeType:"application/vnd.receiz.portable-asset.v1+json"}},
    {idempotencyKey:"wildz:studio:1:"+id,filename:"wildz-"+id+".receizbundle"});
  if(seal.continuity.ownerReceizId!==settlement.buyer)throw Error("Wrong Studio owner.");
  const original=await transportReceizSealedArtifactV124(seal);
  if(!item)return openPhotoPass(original,keyId,settlement.buyer,settlement.purchaseId);
  const source=await openStyle(original,buyer.artifacts);
  if(source.item.id!==id || source.derived.ownerReceizId!==settlement.buyer || source.derived.appendCount!==0 ||
     source.opened.verifiedPayload.bytes.length!==bytes.length || bytes.some((byte,i)=>byte!==source.opened.verifiedPayload.bytes[i]))
    throw Error("Wrong Studio original.");
  return original;
}

// Serialize competing payment attempts, never payment evidence or custody. Every
// fulfillment still reopens the authenticated attempt and checks native settlement.
export async function holdStudioEditions(redis:(command:(string|number)[])=>Promise<unknown>,
  editions:string[],purchaseId:string,attempt:string,action:"lock"|"check"|"release", originalHold?:string) {
  const keys=editions.map(id=>"wildz:{studio}:edition:"+id);
  const result=await redis(["EVAL",`
    for i,k in ipairs(KEYS) do
      local old=redis.call('GET',k)
      if old and old~=ARGV[1] then return 0 end
      if ARGV[2]~='lock' and not old then return 0 end
    end
    for i,k in ipairs(KEYS) do
      if ARGV[2]=='lock' then redis.call('SET',k,ARGV[1]) end
      if ARGV[2]=='release' then redis.call('DEL',k) end
    end
    return 1`,keys.length,...keys,originalHold??studioDigest([purchaseId,attempt]),action]);
  if(result!==1)throw Error("edition_locked");
}

export async function issuePurchasedBeans(cart:StudioCart,keyId:string,quote:Parameters<typeof studioOrder>[3],
  settlement:StudioSettlement,buyer:Parameters<typeof issuePurchasedDesign>[3]) {
  if (!cart.beans) throw Error("Missing Trail Bean lot.");
  const order=studioOrder(cart,keyId,settlement.buyer,quote);
  const id=order.editions[0];
  const bytes=serializeReceizPortableAssetDocument(await beanDocument(order,cart.beans.quantity,settlement));
  const seal=await buyer.assets.createProofObject({assetType:"proof_object",
    payload:{bytes,mimeType:"application/vnd.receiz.portable-asset.v1+json"}},
    {idempotencyKey:"wildz:beans:1:"+id,filename:"wildz-beans-"+id+".receizbundle"});
  const original=await transportReceizSealedArtifactV124(seal);
  const delivery=await openBeanDelivery(original,cart,keyId,settlement.buyer,quote,buyer.artifacts);
  if(delivery.transfer!==settlement.transferId)throw Error("Wrong Trail Bean payment.");
  return original;
}

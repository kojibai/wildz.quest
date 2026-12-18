import { ReceizHttpError, receizBase64UrlDecode, sha256ReceizBytes, serializeReceizPortableAssetDocument, transportReceizSealedArtifactV124, type ReceizClient } from "@receiz/sdk";
import type {Piece} from "../../features/wardrobe/styles";
import {admitWildsWalletBearerOriginal,verifyWildsBearerContinuity} from "../../features/play/wallet/wilds-wallet-bearer-gift-proof";
import {styleDocument,type StudioSettlement} from "./wildz-wardrobe";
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
  const original=admitWildsWalletBearerOriginal(await transportReceizSealedArtifactV124(seal));
  if(!item)return openPhotoPass(original,keyId,settlement.buyer,settlement.purchaseId);
  // createProofObject already verified the native signature and bound the
  // supplied payload. Reuse that evidence here. The device still opens every
  // original independently before the single Owned transaction.
  if(seal.kind!=="receiz.native-record-seal" || seal.continuity.signatureVersion!==4 ||
     original.payloadSha256!==await sha256ReceizBytes(bytes) ||
     original.artifactSha256!==await sha256ReceizBytes(receizBase64UrlDecode(original.exactBytesB64u)))throw Error("Wrong Studio original.");
  const {derived}=await verifyWildsBearerContinuity(document,seal);
  if(derived.ownerReceizId!==settlement.buyer || derived.appendCount!==0)throw Error("Wrong Studio original.");
  return original;
}

// Discovery only. Store edition locators in the existing reservation script,
// never seals, player inventory, or a second purchase/ownership ledger.
export const studioLocatorKey=(keyId:string)=>"wildz:{studio}:locators:"+studioDigest(keyId);

// Serialize competing payment attempts, never payment evidence or custody. Every
// fulfillment still reopens the authenticated attempt and checks native settlement.
export async function holdStudioEditions(redis:(command:(string|number)[])=>Promise<unknown>,
  editions:string[],purchaseId:string,attempt:string,action:"lock"|"check"|"release", originalHold?:string, locator?:string) {
  const keys=editions.map(id=>"wildz:{studio}:edition:"+id);
  const result=await redis(["EVAL",`
    local count=tonumber(ARGV[3])
    for i=1,count do
      local old=redis.call('GET',KEYS[i])
      if old and old~=ARGV[1] then return 0 end
      if ARGV[2]~='lock' and not old then return 0 end
    end
    if #KEYS>count then
      if ARGV[2]=='lock' then redis.call('SADD',KEYS[count+1],unpack(ARGV,4)) end
      if ARGV[2]=='release' then redis.call('SREM',KEYS[count+1],unpack(ARGV,4)) end
    end
    for i=1,count do
      if ARGV[2]=='lock' then redis.call('SET',KEYS[i],ARGV[1]) end
      if ARGV[2]=='release' then redis.call('DEL',KEYS[i]) end
    end
    return 1`,keys.length+(locator?1:0),...keys,...(locator?[locator]:[]),
    originalHold??studioDigest([purchaseId,attempt]),action,keys.length,...(locator?editions:[])]);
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

// Call only after opening the authenticated sender original. Flush the payment
// result before sealing. Keep the JSON envelope readable by installed PWAs.
export function streamStudioOutfit(transferId:string,items:readonly Piece[],issue:(piece:Piece)=>Promise<unknown>) {
  const encoder=new TextEncoder();
  const body=new ReadableStream<Uint8Array>({
    async start(controller){
      controller.enqueue(encoder.encode("{"));
      let timer:ReturnType<typeof setTimeout>|undefined;
      let result:string;
      try {
        const originals=await Promise.race([
          Promise.all(items.map(async item=>issue(item))),
          new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error("delivery_timeout")),18_000);})
        ]);
        if(!originals.length || originals.some(piece=>!piece))throw Error("invalid_original");
        result='"originals":'+JSON.stringify(originals)+'}';
      } catch(error) {
        const timeout=error instanceof Error && error.message==="delivery_timeout";
        const interrupted=timeout || (error instanceof ReceizHttpError && error.status>=500 && error.descriptor.retryable);
        const code=error instanceof Error && /^artifact_[a-z_]+$/.test(error.message)?error.message:"original_invalid";
        console.warn("Studio delivery incomplete",timeout?"delivery_timeout":code);
        result=JSON.stringify({originals:[],code:interrupted?"STUDIO_DELIVERY_INTERRUPTED":undefined,error:timeout?
          "Payment verified. Delivery timed out. Resume this order without paying again.":
          "Payment verified. A piece could not be verified. Resume this order without paying again."}).slice(1);
      } finally {
        clearTimeout(timer);
      }
      controller.enqueue(encoder.encode(result));
      controller.close();
    }
  });
  return new Response(body,{headers:{"content-type":"application/json","cache-control":"private, no-store, no-transform",
    "x-wildz-studio-transfer":transferId,"x-accel-buffering":"no"}});
}

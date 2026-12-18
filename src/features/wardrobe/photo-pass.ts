import { serializeReceizPortableAssetDocument } from "@receiz/sdk";
import { prepareWildsPortableDocumentV128 } from "../../lib/receiz/wilds-portable-document-v128";
import { openWildsWalletNativeOriginal, type WildsWalletBearerOpenPort } from "../play/wallet/wilds-wallet-bearer-gift-proof";
import { studioSettlement,type StudioSettlement } from "../../lib/receiz/wildz-wardrobe";
import { studioDigest,PHOTO_FACE_CENTS } from "./primary";

// A non-transferable studio service. The original contains no picture or facial data.
export async function photoPassDocument(keyId:string,settlement:StudioSettlement) {
  const subject=studioDigest(["photo-face",keyId]);
  return prepareWildsPortableDocumentV128({assetType:"proof_object",
    payload:{mimeType:"application/vnd.wildz.photo-face.v1+json",bytes:new TextEncoder().encode(JSON.stringify({subject}))},
    ownership:{ownerReceizId:settlement.buyer,custody:"current",proofRef:"genesis"},
    provenance:{root:"wildz:photo-face:"+subject,appends:[]},settlement});
}
export const passKey=(keyId:string)=>"wildz:studio:photo:"+keyId;
export async function openPhotoPass(input:unknown,keyId:string,owner:string,purchaseId?:string,artifacts?:WildsWalletBearerOpenPort) {
  const {original,opened}=await openWildsWalletNativeOriginal(input,artifacts);
  const data=JSON.parse(new TextDecoder().decode(opened.verifiedPayload.bytes));
  const settlement=studioSettlement(data.settlement,owner);
  if(settlement.totalCents!==PHOTO_FACE_CENTS || (purchaseId && settlement.purchaseId!==purchaseId))throw Error("Wrong Photo Face order.");
  const expected=serializeReceizPortableAssetDocument(await photoPassDocument(keyId,settlement));
  const bytes=opened.verifiedPayload.bytes;
  if(opened.sealedArtifact.continuity.ownerReceizId!==owner || bytes.length!==expected.length ||
      expected.some((byte,i)=>byte!==bytes[i])) throw Error("This Photo Face upgrade belongs to a different explorer.");
  return original;
}

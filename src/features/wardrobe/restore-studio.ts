import { receizBase64UrlDecode, sha256ReceizBytes } from "@receiz/sdk";
import type { StyleOriginal } from "../../lib/receiz/wildz-wardrobe";
import { defaultContinuityDatabase } from "../../lib/receiz/wildz-active-identity";
import type { WildzCharacterGenesis } from "../identity/wildz-genesis";
import { wardrobeStore } from "./custody";
import { collection, tailor } from "./styles";
import { studioDigest } from "./primary";

export async function restoreStudio(character:WildzCharacterGenesis,owner:string,signal:AbortSignal,
  store=wardrobeStore(defaultContinuityDatabase),fetcher=fetch) {
  const keyId=character.identityRef;
  if(owner===tailor)return false;
  const photoId=studioDigest(["photo-face",keyId]);
  const missing=await store.missingPurchases(keyId,collection(character).map(item=>item.id),photoId);
  if(!missing.size || signal.aborted)return false;
  const query=new URLSearchParams({keyId,owner});
  for(const id of missing)query.append("edition",id);
  const response=await fetcher("/api/wilds/wardrobe/restore?"+query,{
    credentials:"same-origin",cache:"no-store",redirect:"error",signal
  });
  if(!response.ok)return false;
  const {originals}=await response.json();
  if(!Array.isArray(originals) || originals.length>missing.size)return false;
  const deliveries=new Map<string,StyleOriginal>();
  for(const row of originals){
    if(!row || !missing.has(row.id) || deliveries.has(row.id) || typeof row.bytes!=="string" ||
      row.bytes.length>175000 || !/^[a-f0-9]{64}$/.test(row.payloadSha256))return false;
    const {id,bytes,payloadSha256}=row;
    deliveries.set(id,{schema:"receiz.sealed-artifact-bytes.v124",filename:"wildz-"+id+".receizbundle",
      mimeType:"application/octet-stream",exactBytesB64u:bytes,payloadSha256,
      artifactSha256:await sha256ReceizBytes(receizBase64UrlDecode(bytes))});
  }
  return store.restorePurchases(keyId,owner,missing,photoId,deliveries,signal);
}

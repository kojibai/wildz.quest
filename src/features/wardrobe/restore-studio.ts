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
  if(signal.aborted)return false;
  async function read(ids:string[],discover=false) {
    const query=new URLSearchParams({keyId,owner});
    if(discover)query.set("discover","1");
    for(const id of ids)query.append("edition",id);
    const response=await fetcher("/api/wilds/wardrobe/restore?"+query,{
      credentials:"same-origin",cache:"no-store",redirect:"error",signal
    });
    if(!response.ok)return null;
    const page=await response.json();
    if(!Array.isArray(page.originals) || page.originals.length>ids.length ||
      page.originals.some((row:{id:string})=>!row || !ids.includes(row.id)))return null;
    return page;
  }
  const initial=await read([...missing],true);
  if(!initial)return false;
  const {originals,hints}=initial;
  if(Array.isArray(hints) && hints.length){
    const ids=hints.filter(id=>typeof id==="string" && /^[a-f0-9]{64}$/.test(id) && !missing.has(id));
    const extra=await store.missingPurchases(keyId,ids,photoId);
    extra.delete(photoId);
    const pending=[...extra];
    // A single payment may span pages, including the original collection.
    // Gather all parts before the custody reader verifies complete orders.
    for(let offset=0;offset<pending.length;offset+=21){
      const batch=pending.slice(offset,offset+21);
      const page=await read(batch).catch(()=>null);
      signal.throwIfAborted();
      if(!page)continue;
      for(const id of batch)missing.add(id);
      originals.push(...page.originals);
    }
  }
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

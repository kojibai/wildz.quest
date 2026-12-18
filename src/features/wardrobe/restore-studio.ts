import { receizBase64UrlDecode, sha256ReceizBytes } from "@receiz/sdk";
import type { StyleOriginal } from "../../lib/receiz/wildz-wardrobe";
import { defaultContinuityDatabase } from "../../lib/receiz/wildz-active-identity";
import type { WildzCharacterGenesis } from "../identity/wildz-genesis";
import { wardrobeStore } from "./custody";
import { collection, tailor } from "./styles";
import { studioDigest } from "./primary";

async function readPage(keyId:string,owner:string,ids:string[],signal:AbortSignal,fetcher:typeof fetch,discover=false) {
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

type Row={id:string;payloadSha256:string;bytes:string};
async function decodeOriginals(originals:Row[],missing:ReadonlySet<string>){
  const deliveries=new Map<string,StyleOriginal>();
  const seen=new Set<string>();
  for(const row of originals){
    if(!row || !missing.has(row.id) || seen.has(row.id) || typeof row.bytes!=="string" ||
      row.bytes.length>175000 || !/^[a-f0-9]{64}$/.test(row.payloadSha256))return null;
    seen.add(row.id);
  }
  for(let i=0;i<originals.length;i+=4){
    const batch=originals.slice(i,i+4);
    const hashes=await Promise.all(batch.map(row=>sha256ReceizBytes(receizBase64UrlDecode(row.bytes))));
    batch.forEach(({id,bytes,payloadSha256},index)=>deliveries.set(id,{
      schema:"receiz.sealed-artifact-bytes.v124",filename:"wildz-"+id+".receizbundle",
      mimeType:"application/octet-stream",exactBytesB64u:bytes,payloadSha256,artifactSha256:hashes[index]
    }));
  }
  return deliveries;
}

// A paid stream can outlive a successful reconnect or the server's storage
// commit. Return transport candidates only. retainPurchase reopens the full
// order and checks the original owner, settlement and editions in both cases.
export function watchPaidStyles(keyId:string,owner:string,ids:string[],signal:AbortSignal,
  ready:(originals:"held"|unknown[])=>void,parts:ReadonlyMap<string,unknown>,events:EventTarget=window,
  store=wardrobeStore(defaultContinuityDatabase),fetcher=fetch){
  if(signal.aborted || !ids.length)return;
  const event="wildz:studio:restored:"+keyId;
  let timer:ReturnType<typeof setTimeout>,attempt=0;
  const local=async()=>{
    const held=await store.hasStyleHeads(keyId,ids);
    if(held && !signal.aborted)ready("held");
    return held;
  };
  const check=()=>{void local().catch(()=>{});};
  const lookup=async()=>{
    try{
      if(signal.aborted || await local() || signal.aborted)return;
      const missing=ids.filter(id=>!parts.has(id));
      if(!missing.length)return ready(ids.map(id=>parts.get(id)));
      const page=await readPage(keyId,owner,missing,AbortSignal.any([signal,AbortSignal.timeout(12000)]),fetcher);
      if(!page || signal.aborted || page.originals.length!==missing.length)return;
      const found=await decodeOriginals(page.originals,new Set(missing));
      if(found && !signal.aborted && ids.every(id=>parts.has(id)||found.has(id)))
        ready(ids.map(id=>parts.get(id)??found.get(id)));
    }catch{ /* A failed lookup leaves the paid stream and retries intact. */ }
    finally{
      if(!signal.aborted)timer=setTimeout(lookup,attempt++===0?12000:30000);
    }
  };
  events.addEventListener(event,check);
  signal.addEventListener("abort",()=>{clearTimeout(timer);events.removeEventListener(event,check);},{once:true});
  check();
  timer=setTimeout(lookup,5000);
}

export async function restoreStudio(character:WildzCharacterGenesis,owner:string,signal:AbortSignal,
  store=wardrobeStore(defaultContinuityDatabase),fetcher=fetch) {
  const keyId=character.identityRef;
  if(owner===tailor)return false;
  const photoId=studioDigest(["photo-face",keyId]);
  const missing=await store.missingPurchases(keyId,collection(character).map(item=>item.id),photoId);
  if(signal.aborted)return false;
  const read=(ids:string[],discover=false)=>readPage(keyId,owner,ids,signal,fetcher,discover);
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
    const pageSize=21;
    for(let offset=0;offset<pending.length;offset+=2*pageSize){
      signal.throwIfAborted();
      const batches=[pending.slice(offset,offset+pageSize),pending.slice(offset+pageSize,offset+2*pageSize)];
      const pages=await Promise.all(batches.map(ids=>ids.length ? read(ids).catch(()=>null) : null));
      signal.throwIfAborted();
      for(const [i,page] of pages.entries()){
        if(!page)continue;
        for(const id of batches[i])missing.add(id);
        originals.push(...page.originals);
      }
    }
  }
  const deliveries=await decodeOriginals(originals,missing);
  if(!deliveries)return false;
  return store.restorePurchases(keyId,owner,missing,photoId,deliveries,signal);
}

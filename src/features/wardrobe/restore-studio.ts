import { receizBase64UrlDecode, sha256ReceizBytes } from "@receiz/sdk";
import type { StyleOriginal } from "../../lib/receiz/wildz-wardrobe";
import type { WildzCharacterGenesis } from "../identity/wildz-genesis";
import { defaultWardrobeStore } from "./custody";
import { collection, tailor } from "./styles";
import { studioDigest } from "./primary";

async function readPage(keyId:string,owner:string,ids:string[],signal:AbortSignal,fetcher:typeof fetch,cursor?:string) {
  const query=new URLSearchParams({keyId,owner});
  if(cursor!==undefined){query.set("discover","1");query.set("cursor",cursor);}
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
  store=defaultWardrobeStore,fetcher=fetch){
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
  store=defaultWardrobeStore,fetcher=fetch) {
  const keyId=character.identityRef;
  if(owner===tailor)return false;
  const photoId=studioDigest(["photo-face",keyId]);
  const missing=await store.missingPurchases(keyId,collection(character).map(item=>item.id),photoId);
  if(signal.aborted)return false;
  const read=(ids:string[],cursor?:string)=>readPage(keyId,owner,ids,signal,fetcher,cursor);
  let page=await read([...missing],"0");
  if(!page)return false;
  const originals:Row[]=page.originals;
  let cursor="0";
  for(;;){
    signal.throwIfAborted();
    const hints=Array.isArray(page.hints)?page.hints:[];
    // Older servers may return a single large set. Keep the database
    // request queue bounded even during a rolling client upgrade.
    for(let offset=0;offset<Math.max(1,hints.length);offset+=512){
      const ids=hints.slice(offset,offset+512).filter((id:unknown)=>typeof id==="string" && /^[a-f0-9]{64}$/.test(id));
      const extra=await store.missingPurchases(keyId,ids,undefined,cursor==="0" && !offset?character.digest:undefined);
      const pending=[...extra].filter(id=>!missing.has(id));
      // A single purchase may span discovery pages. Only the existing
      // complete-order reader can retain the returned originals.
      const size=21;
      for(let i=0;i<pending.length;i+=2*size){
        signal.throwIfAborted();
        const batches=[pending.slice(i,i+size),pending.slice(i+size,i+2*size)];
        const pages=await Promise.all(batches.map(batch=>batch.length?read(batch).catch(()=>null):null));
        signal.throwIfAborted();
        for(const [index,response] of pages.entries()){
          if(!response)continue;
          for(const id of batches[index])missing.add(id);
          originals.push(...response.originals);
        }
      }
    }
    if(typeof page.next!=="string" || !/^\d{1,20}$/.test(page.next) || page.next==="0" || page.next===cursor)break;
    cursor=page.next;
    page=await read([],cursor).catch(()=>null);
    if(!page)break;
  }
  const deliveries=await decodeOriginals(originals,missing);
  if(!deliveries)return false;
  return store.restorePurchases(keyId,owner,missing,photoId,deliveries,signal);
}

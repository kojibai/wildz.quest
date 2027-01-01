import type { WildzContinuityTransaction as Tx } from "../../lib/storage/wildz-indexed-db";
import type { openStyle } from "../../lib/receiz/wildz-wardrobe";
import { firstPattern, patternsPerSource } from "./atelier";
import { craftsmanship, styleSlots, type Category, type Piece } from "./styles";
import { pageSize, type Sort } from "./studio-catalog";

// Only locators. Never display, equip or trade using a row in this index.
// Readers open the original at the current head and check its actual owner.
export type Heads = Record<string,string>;
export type VerifiedStyle = Pick<Awaited<ReturnType<typeof openStyle>>, "original"|"derived"|"item"|"purchase"|"acceptedKai">;
export type ShelfQuery = {slot?:Category; sort:Sort; page:number; source:number; include:string[]; shuffle?:boolean};
type Row = {id:string;sha:string;owner:string;slot:Category;seq:number;price:number;rarity:number;recent?:string};
type Totals = {seq:number; counts:Record<string,number>};
const numberKey=(n:number)=>String(n).padStart(12,"0");
const lane=(owner:string,slot?:Category)=>owner+"/"+(slot??"all");
const rack=(key:string,origin:string,source:number)=>key+":rack:"+origin+":"+source;
const sourceOf=(item:Piece)=>item.pattern<firstPattern?-1:Math.floor((item.pattern-firstPattern)/patternsPerSource);

// Key order is acquisition order within a price or rarity. Jump by rank
// and then by sequence block. Advancing an IndexedDB cursor from zero
// takes linear time even when no intermediate records reach JavaScript.
const blockSize=1024;
type Counts=Record<number,number>;
const list=(key:string,owner:string,slot:Category|undefined,sort:Sort)=>
  key+":list:"+lane(owner,slot)+":"+sort+":";
function locate(counts:Counts|null,offset:number) {
  // Integer property names enumerate in ascending order.
  for(const name of Object.keys(counts??{})){
    const n=counts![Number(name)];
    if(offset<n)return {key:Number(name),offset};
    offset-=n;
  }
  throw Error("Wardrobe index changed.");
}
const slice=<T>(tx:Tx,prefix:string,size:number,after?:string,skip=0)=>{
  if(!tx.getAllByPrefix)throw Error("Wardrobe range reads are unavailable.");
  return tx.getAllByPrefix<T>("meta",prefix,size,after,skip);
};

async function pageAt(tx:Tx,prefix:string,sort:Sort,offset:number,limit:number){
  if(!offset)return slice<string>(tx,prefix,limit);
  let group=prefix;
  if(sort!=="featured"){
    const rank=locate(await tx.get<Counts>("meta","ranks:"+prefix),offset);
    group+=numberKey(rank.key);
    offset=rank.offset;
  }
  const block=locate(await tx.get<Counts>("meta","blocks:"+group),offset);
  return slice<string>(tx,prefix,limit,group+numberKey(block.key*blockSize),block.offset);
}

export async function findHeads(tx:Tx,key:string,ids:readonly string[]):Promise<Heads>{
  const heads:Heads={};
  const [legacy,rows]=await Promise.all([
    tx.get<Heads>("meta",key),
    Promise.all(ids.map(id=>tx.get<Row>("meta",key+":id:"+id)))
  ]);
  ids.forEach((id,i)=>{
    const sha=rows[i]?.sha??legacy?.[id];
    if(sha)heads[id]=sha;
  });
  return heads;
}

// Full-fidelity exports and the explicit full-history reader enumerate all
// editions, including sold ones. Hot paths use findHeads or shelfWindow.
export async function allHeads(tx:Tx,key:string){
  const heads=await tx.get<Heads>("meta",key)??{};
  const prefix=key+":id:";
  let after:string|undefined;
  const ordered:Row[]=[];
  for(;;){
    const rows:Row[]=await slice<Row>(tx,prefix,256,after);
    for(const row of rows)ordered[row.seq]=row;
    if(rows.length<256)break;
    after=prefix+rows[rows.length-1].id;
  }
  for(const row of ordered)if(row)heads[row.id]=row.sha;
  return heads;
}

export async function receiptHeads(tx:Tx,key:string,transfers:Set<string>){
  const legacy=await tx.get<Heads>("meta",key)??{};
  const ids=await Promise.all([...transfers].map(id=>slice<string>(tx,key+":receipt:"+id+":",styleSlots.length)));
  return {...legacy,...await findHeads(tx,key,ids.flat())};
}

// Overview shows three entries. Even if an order fills every slot, the
// first three distinct purchases are within this many item locators.
export async function previewHeads(tx:Tx,key:string,handle:string,minimumUPulse=0){
  if(await tx.get("meta",key))return allHeads(tx,key);
  const prefix=key+":recent:"+handle+":";
  let limit=3*styleSlots.length;
  // Keys are ordered by descending issue pulse. Skip strictly older orders
  // before cloning any originals. A tie can still win in the combined ledger.
  if(minimumUPulse>0 && tx.getAllKeysByPrefix){
    const keys=await tx.getAllKeysByPrefix("meta",prefix,limit);
    const end=prefix+numberKey(999999999999-Math.ceil(minimumUPulse/1_000_000))+"\uffff";
    const older=keys.findIndex(locator=>typeof locator==="string" && locator>end);
    if(!keys.length || older===0)return {};
    if(older>0)limit=older;
  }
  const ids=await slice<string>(tx,prefix,limit);
  return receiptHeads(tx,key,new Set([...new Set(ids)].slice(0,3).reverse()));
}

export async function indexStyles(tx:Tx,key:string,sources:readonly VerifiedStyle[]){
  if(!sources.length)return;
  const [stats,legacy,prior]=await Promise.all([
    tx.get<Totals>("meta",key+":totals"),tx.get<Heads>("meta",key),
    Promise.all(sources.map(({item})=>tx.get<Row>("meta",key+":id:"+item.id)))
  ]);
  const totals:Totals=stats??{seq:0,counts:{}};
  const writes:Promise<void>[]=[];
  const racks=new Map<string,string[]>();
  const changes=new Map<string,Counts>();
  function increment(name:string,index:number,delta:number){
    const counts=changes.get(name)??{};
    counts[index]=(counts[index]??0)+delta;
    changes.set(name,counts);
  }
  function count(row:Row,delta:number){
    for(const slot of [undefined,row.slot]){
      const name=lane(row.owner,slot);
      totals.counts[name]=(totals.counts[name]??0)+delta;
      if(!totals.counts[name])delete totals.counts[name];
      for(const sort of ["featured","price","rare"] as const){
        const prefix=list(key,row.owner,slot,sort);
        let group=prefix;
        if(sort!=="featured"){
          const rank=sort==="price"?row.price:row.rarity;
          increment("ranks:"+prefix,rank,delta);
          group+=numberKey(rank);
        }
        increment("blocks:"+group,Math.floor((row.seq-1)/blockSize),delta);
        const address=group+numberKey(row.seq);
        writes.push(delta>0?tx.put("meta",row.id,address):tx.delete("meta",address));
      }
    }
  }
  for(const [i,{item,original,derived,purchase,acceptedKai}] of sources.entries()){
    const old=prior[i],id=item.id;
    if(legacy)delete legacy[id];
    if(old?.sha===original.artifactSha256)continue;
    const grade=craftsmanship(item);
    const row:Row={id,sha:original.artifactSha256,owner:derived.ownerReceizId,slot:item.category,
      seq:old?.seq??++totals.seq,price:grade.cents,rarity:1000000-grade.multiplier*10000-grade.score};
    if(old?.recent)writes.push(tx.delete("meta",old.recent));
    if(purchase){
      const pulse=!derived.appendCount && Number.isSafeInteger(Number(acceptedKai)*1_000_000)?Number(acceptedKai):0;
      row.recent=key+":recent:"+purchase.buyer+":"+numberKey(999999999999-pulse)+numberKey(999999999999-row.seq);
      writes.push(tx.put("meta",purchase.transferId,row.recent));
    }
    if(old){
      count(old,-1);
    }else{
      const group=rack(key,item.origin,sourceOf(item));
      const batch=racks.get(group)??[];
      batch.push(id);
      racks.set(group,batch);
      if(purchase)writes.push(tx.put("meta",id,key+":receipt:"+purchase.transferId+":"+numberKey(row.seq)));
    }
    count(row,1);
    writes.push(tx.put("meta",row,key+":id:"+id));
  }
  for(const [name,deltas] of changes)writes.push(tx.get<Counts>("meta",name).then(existing=>{
    const counts=existing??{};
    for(const [index,delta] of Object.entries(deltas)){
      const i=Number(index);
      counts[i]=(counts[i]??0)+delta;
      if(!counts[i])delete counts[i];
    }
    return Object.keys(counts).length?tx.put("meta",counts,name):tx.delete("meta",name);
  }));
  for(const [group,added] of racks)writes.push(tx.get<string[]>("meta",group).then(existing=>
    tx.put("meta",[...existing??[],...added],group)));
  if(legacy)writes.push(Object.keys(legacy).length?tx.put("meta",legacy,key):tx.delete("meta",key));
  writes.push(tx.put("meta",totals,key+":totals"));
  await Promise.all(writes);
}

export async function shelfWindow(tx:Tx,key:string,owner:string,origin:string,query:ShelfQuery){
  const stats=await tx.get<Totals>("meta",key+":totals");
  if(!stats || stats.seq<=pageSize*2)return null;
  const count=(slot?:Category)=>stats.counts[lane(owner,slot)]??0;
  const filtered=count(query.slot);
  const page=Math.min(query.page,Math.max(0,Math.ceil(filtered/pageSize)-1));
  const read=(slot:Category|undefined,offset:number,limit:number)=>
    pageAt(tx,list(key,owner,slot,query.sort),query.sort,offset,limit);
  const [ids,classic,designs,random]=await Promise.all([
    read(query.slot,page*pageSize,pageSize),
    tx.get<string[]>("meta",rack(key,origin,-1)),
    tx.get<string[]>("meta",rack(key,origin,query.source)),
    query.shuffle?Promise.all(styleSlots.map(slot=>count(slot)?read(slot,Math.floor(Math.random()*count(slot)),1):[])):[]
  ]);
  return {ids,total:count(),filtered,issued:[...classic??[],...designs??[]],random:random.flat()};
}

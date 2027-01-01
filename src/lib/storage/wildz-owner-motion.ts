import { exactHeldRow } from "../../features/play/wilds-held-archive";
import { pinPlainProofData } from "../../features/play/immutable-proof-data";
import type { OwnerRows } from "./wildz-owner-storage";

// A physical split of an IndexedDB value. No chain of prior movements,
// no inferred defaults. A cold read always uses the two current halves.
type Fields = Record<string,unknown>;
const plain = (v:unknown):v is Fields => !!v && typeof v==="object" && Object.getPrototypeOf(v)===Object.prototype;
const invalid = () => Error("wildz_owner_storage_incomplete");
export const motion = "wildz.owner.motion.v1";
const moving = ["player", "playerBreaths", "siteSpace", "energy", "lastEvent"] as const;
type Frame = {value:Fields; rows:unknown[]; pages:string[]; start:number; prefix:string[]; initial:unknown[]};
export type OwnerFrame = {id:string; frame:Frame};

// Keep object keys in the frame, in their original order. Changing the
// shape, including absent vs undefined, changes the frame as well.
function transfer(record:Fields, values:unknown[], reading=false) {
  const state = record.playState;
  if (!plain(state)) throw invalid();
  let cursor=0;
  function slot(target:Fields,key:string) {
    if (reading) {
      if (target[key]!==null || !Object.hasOwn(values,cursor)) throw invalid();
      target[key]=values[cursor++];
    } else {
      values.push(target[key]);
      target[key]=null;
    }
  }
  if (Object.hasOwn(record,"updatedAt")) slot(record,"updatedAt");
  for (const name of moving) {
    if (!Object.hasOwn(state,name)) continue;
    const field=state[name];
    if (plain(field)) {
      const copy={...field};
      state[name]=copy;
      for (const key of Object.keys(copy)) slot(copy,key);
    } else slot(state,name);
  }
  if (reading && cursor!==values.length) throw invalid();
}

// Keep the exact insertion order on export. Moving a field within the
// same set of keys need only record the corresponding index permutation.
function reorder(state:Fields, order:number[]) {
  const keys=Object.keys(state);
  const entries=keys.map((k,i)=>[k,i] as const);
  for (let i=0;i<order.length;i+=2) {
    const to=order[i]!, from=order[i+1]!;
    if (!Number.isSafeInteger(to) || !Number.isSafeInteger(from) || !entries[to] || !entries[from]) throw invalid();
    entries[to]=[keys[from]!,from];
  }
  const result=Object.fromEntries(entries.map(([k])=>[k,state[k]]));
  if (Object.keys(result).length!==keys.length) throw invalid();
  return result;
}

export function packMotion(scope:string, record:Fields, rows:[string,string,string][], pages:string[], prior?:OwnerFrame) {
  const values:unknown[]=[];
  const value={...record,playState:{...record.playState as Fields}};
  transfer(value,values);
  const tail:string[]=[];
  let start=0;
  for (const [name,k,id] of rows) {
    if (name!=="actionHistory") break;
    if (!tail.length) start=Number(k);
    if (k!==String(start+tail.length)) throw invalid();
    tail.push(id.slice(scope.length+1));
  }
  const fixed=rows.slice(tail.length);
  let anchor=prior;
  const order:number[]=[];
  if (anchor) {
    const base=anchor.frame;
    const state=value.playState;
    const keys=Object.keys(state);
    const original=Object.keys(base.value.playState as Fields);
    if (original.length===keys.length && keys.some((k,i)=>k!==original[i])) {
      const index=new Map(original.map((k,i)=>[k,i]));
      if (keys.every(k=>index.has(k))) {
        keys.forEach((k,i)=>{ if (k!==original[i]) order.push(i,index.get(k)!); });
        value.playState=Object.fromEntries(original.map(k=>[k,state[k]]));
      }
    }
    if (base.start!==start || base.prefix.length>=tail.length || !base.prefix.every((id,i)=>id===tail[i])
        || !exactHeldRow(base.rows,fixed) || !exactHeldRow(base.pages,pages) || !exactHeldRow(base.value,value)) anchor=undefined;
  }
  if (!anchor) {
    const copy=structuredClone({value,rows:fixed,pages,start,prefix:tail.slice(0,-1),initial:values});
    if (!pinPlainProofData(copy)) return;
    anchor={id:scope+"\0"+crypto.randomUUID(),frame:copy};
  }
  // The immutable frame already carries the initial values. Store only
  // differing slots, always against this frame, never a previous delta.
  const changed:number[]=[], live:unknown[]=[];
  values.forEach((v,i)=>{
    if (!exactHeldRow(anchor.frame.initial[i],v)) { changed.push(i); live.push(v); }
  });
  return {anchor,packed:{layout:motion,scope,frame:anchor.id.slice(scope.length+1),values:live,changed,order,
    count:tail.length,tail:tail.slice(anchor.frame.prefix.length)}};
}

export async function unpackMotion(raw:Fields,bodies:OwnerRows,scope?:string,known?:OwnerFrame) {
  if (typeof raw.scope!=="string" || (scope!==undefined && scope!==raw.scope) ||
      typeof raw.frame!=="string" || !raw.frame || raw.frame.includes("\0") ||
      !Array.isArray(raw.values) || !Array.isArray(raw.order) || !Array.isArray(raw.tail) || !raw.tail.length) throw invalid();
  const prefix=raw.scope+"\0", id=prefix+raw.frame;
  const frame=known?.id===id ? known.frame : await bodies.read(id);
  if (!plain(frame) || !Array.isArray(frame.prefix) || frame.prefix.length+raw.tail.length!==raw.count || !plain(frame.value) || !plain(frame.value.playState) ||
      !Array.isArray(frame.rows) || !Array.isArray(frame.pages) || !Number.isSafeInteger(frame.start) ||
      (frame.start as number)<0) throw invalid();
  const value=known?.id===id ? structuredClone(frame.value) : frame.value;
  let values=raw.values;
  // v8 held every live slot inline. Read it verbatim until the next save.
  if (Object.hasOwn(frame,"initial") || Object.hasOwn(raw,"changed")) {
    if (!Array.isArray(frame.initial) || !Array.isArray(raw.changed) || raw.changed.length!==values.length) throw invalid();
    const expanded=frame.initial.slice();
    let last=-1;
    for (const [j,index] of raw.changed.entries()) {
      if (!Number.isSafeInteger(index) || index<=last || index>=expanded.length || !Object.hasOwn(values,j)) throw invalid();
      expanded[index]=values[j];
      last=index;
    }
    values=expanded;
  }
  transfer(value,values,true);
  if (raw.order.length) value.playState=reorder(value.playState as Fields,raw.order);
  const rows=frame.prefix.concat(raw.tail).map((suffix,i)=>{
    if (typeof suffix!=="string" || !suffix || suffix.includes("\0")) throw invalid();
    return ["actionHistory",String((frame.start as number)+i),prefix+suffix];
  });
  return {id,value,rows:rows.concat(frame.rows),pages:frame.pages};
}

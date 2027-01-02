import { motion, packMotion, unpackMotion, type OwnerFrame } from "./wildz-owner-motion";
import { exactHeldRow } from "../../features/play/wilds-held-archive";
import { retainedHistory, activityPrefixKey, extendsActivityHistory } from "../../features/play/wallet/wilds-activity-history";
import { openingTransfer } from "./wildz-owner-pages";
import { freezePlainProof, isDeeplyFrozenPlainProofData, pinPlainProofData } from "../../features/play/immutable-proof-data";
import type { WildzContinuityTransaction, WildzStoreName } from "./wildz-indexed-db";

// Physical IndexedDB layout only. Cold reads always return the original
// complete object to the existing owner reader, never an index as evidence.
type Fields = Record<string,unknown>;
// Split immutable maps by source row. Scalar maps and mutable application
// objects keep the existing table format. Earlier table values still read.
const worldRows = ["constructionCommandReceipts","constructionSites","structures","constructionProjects",
  "constructionChunks","constructionComponents","constructionMaterialContributions","constructionWorkContributions",
  "constructionRecoverySources","materialLots","harvestedSources","buildingClearances"] as const;
const playerRows = ["livingProgress","adventureConditions","hearttreeConditions","companionProgress"] as const;
type Section = typeof worldRows[number] | typeof playerRows[number] | "actionHistory" | "inventory" | "quarantinedInventory" | "creations" | "creationEvents" | "burrows";
// These are physical storage locations inside the already held record.
// Never expose a location as a proof, a revision, or an admission.
const areas = {
  playerTables: ["discoveredCardIds","fusionCooldowns","ascensionCatalysts","companionProgress","capturedHotspotIds","pendingSyncAssetIds","bondCooldowns","civicEvents",
    "journeyJournal","playerLivestock","livingProgress","explorationAtlas","pendingTravelGrowthEvents","playerNourishment","adventureConditions","hearttreeConditions"],
  worldTables: ["constructionCommandReceipts","constructionSites","structures","consumedMaterialLots","reservedMaterialLots",
    "constructionProjects","constructionChunks","constructionComponents","constructionMaterialContributions",
    "constructionWorkContributions","constructionRecoverySources","materialLots","harvestedSources",
    "materialCustody","storedMaterialLots","buildingClearances","clearanceTaken"],
  ownerTables: ["personalEvents","receipts"]
};
type Area = keyof typeof areas;
type Entry = [Section | Area,string,string];
type Tables = Map<string,{body:unknown}>;
function area(value:Fields, state:Fields, name:Area) {
  return name==="ownerTables" ? value : name==="playerTables" ? state : state.ownedWorldAdditions as Fields;
}
type Directory = Map<string,Entry[]>;
type Group = { name:Section; entries:Entry[]; frozen?: WeakRef<Fields|object[]> };
type MovementIndex = {
  snapshot?:object;
  rows:Entry[]; inline:Entry[]; tail:string[]; groups:Group[]; tables:Entry[]; active:number;
};
type Head = { index?:MovementIndex;layout:typeof layout; scope:string; value:Fields; rows:Entry[]; directory?:Directory; frame?:string};
const paged = "wildz.owner.rows.v2";
const layout = "wildz.owner.rows.v1";
const sections:Section[] = ["actionHistory","inventory","quarantinedInventory","creations","creationEvents","burrows",...worldRows,...playerRows];
const plain = (v:unknown):v is Fields => !!v && typeof v==="object" && Object.getPrototypeOf(v)===Object.prototype;
const invalid = () => Error("wildz_owner_storage_incomplete");

export type OwnerRows = {
  read(id:string):Promise<unknown>;
  readGroup?(ids:string[]):Promise<unknown[]>;
  write(id:string,value:unknown):Promise<void>;
  drop(id:string):Promise<void>;
};
export type OwnerRowMemory = { scope:string; rows:Map<string,WeakRef<object>>; tables?: Tables; history?: unknown[]; directory?: Directory; frame?:OwnerFrame; index?:MovementIndex };

// A directory is only an ordered list of physical row locations. It is
// immutable at one owner-scoped address until its transaction replaces it.
async function header(value:unknown, bodies:OwnerRows, scope?:string, memory?:OwnerRowMemory):Promise<Head|null> {
  const known=memory?.directory;
  let frame:string|undefined;
  if (plain(value) && value.layout===motion) {
    const restored=await unpackMotion(value,bodies,scope,memory?.frame);
    frame=restored.id;
    // Immutable page addresses and the complete ordered tail must both
    // match. A stale writer or another tab takes the ordinary read path.
    const index=memory?.index;
    if (index && frame===memory?.frame?.id && exactHeldRow(index.tail,value.tail)) {
      return {layout,scope:scope!,frame,value:restored.value,rows:index.rows,directory:known,index};
    }
    value={layout:paged,scope:value.scope,value:restored.value,rows:restored.rows,pages:restored.pages};
  }
  if (plain(value) && value.layout===paged) {
    if (typeof value.scope!=="string" || (scope!==undefined && value.scope!==scope) ||
        !Array.isArray(value.pages) || !value.pages.length || !Array.isArray(value.rows)) throw invalid();
    const prefix = value.scope+"\0";
    const directory:Directory = new Map();
    const rows:Entry[] = [];
    for (let start=0;start<value.pages.length;start+=16) {
      const ids = value.pages.slice(start,start+16);
      const pages = await Promise.all(ids.map(id=>{
        if (typeof id!=="string" || !id.startsWith(prefix)) throw invalid();
        return known?.get(id) ?? bodies.read(id);
      }));
      for (const [i,page] of pages.entries()) {
        if (!Array.isArray(page) || !page.length || page.length>128 || directory.has(ids[i])) throw invalid();
        if (!known?.has(ids[i])) {
          for (const entry of page) {
            if (!Array.isArray(entry) || entry.length!==3 || typeof entry[2]!=="string" || !entry[2] || entry[2].includes("\0"))
              throw invalid();
            entry[2] = prefix+entry[2];
          }
        }
        directory.set(ids[i],page);
        rows.push(...page);
      }
    }
    const expanded = validateHeader({...value,layout,rows:rows.concat(value.rows)},scope);
    if (!expanded) throw invalid();
    return {...expanded,directory,frame};
  }
  return validateHeader(value,scope);
}

function validateHeader(value:unknown,scope?:string) {
  if (!plain(value) || value.layout!==layout) return null;
  if (typeof value.scope!=="string" || (scope!==undefined && value.scope!==scope) ||
      !plain(value.value) || !plain(value.value.playState) || !Array.isArray(value.rows)) throw invalid();

  for (const entry of value.rows) {
    if (!Array.isArray(entry) || entry.length!==3) throw invalid();
    const [name,key,id] = entry;
    if ((!sections.includes(name) && !(Object.hasOwn(areas,name) && areas[name as Area].includes(key))) || typeof key!=="string" || typeof id!=="string" ||
        !id.startsWith(value.scope+"\0")) throw invalid();

  }
  return value as Head;
}

function table(state:Fields,name:Section) {
  return (playerRows as readonly string[]).includes(name) || name==="inventory" || name==="quarantinedInventory" || name==="actionHistory" ? state : state.ownedWorldAdditions as Fields;
}

// The current action changes during travel. Isolate it from completed
// pages so taking another step never rewrites its neighbors.
const historyPages = new WeakMap<object,{entries:readonly unknown[]}>();
const pageLists = new WeakMap<object,readonly object[]>();
function pages(history:unknown[], priorHistory?:unknown[]) {
  const prior = pageLists.get(history);
  if (prior) return prior;
  const prefix = activityPrefixKey(history);
  const complete = Math.max(0, history.length - 1);
  // An odd completed length keeps the previous one-entry page intact.
  // A carry into a larger page still uses the ordinary page builder.
  const previous = prefix && (pageLists.get(prefix) ?? (priorHistory && complete%2===1 &&
    extendsActivityHistory(priorHistory,history) ? pageLists.get(priorHistory) : undefined));
  const result:object[] = previous ? previous.slice() : [];
  for (let start = previous ? complete : 0; start < history.length;) {
    const first = history[start];
    if (!plain(first)) return;
    // Seal full pages. Split only the unfinished block into descending
    // powers of two, so appending one entry preserves all larger slices.
    const remaining=complete-start;
    const size = remaining>=128 ? 128 : remaining ? 2 ** Math.floor(Math.log2(remaining)) : 1;
    const held = historyPages.get(first);
    if (held && held.entries.length === size && held.entries.every((entry,index)=>entry===history[start+index])) {
      result.push(held);
    } else {
      const entries = history.slice(start,start+size);
      const page = Object.freeze({entries:Object.freeze(entries)});
      if (entries.every(entry=>isDeeplyFrozenPlainProofData(entry))) historyPages.set(first,page);
      result.push(page);
    }
    start += size;
  }
  if (prefix && !pageLists.has(prefix)) pageLists.set(prefix,result.slice(0,-1));
  if (retainedHistory(history)) pageLists.set(history,result);
  return result;
}

// Keep only immutable locations for the latest committed generation.
// Card bodies stay weakly held. Never retain a second copy of the Vault.
function snapshotOf(packed:object) {
  const snapshot=structuredClone(packed);
  return pinPlainProofData(snapshot) ? snapshot : undefined;
}
function movementIndex(rows:Entry[],inline:Entry[],packed:{tail:string[]}, frozen:Map<Section,WeakRef<Fields|object[]>>):MovementIndex|undefined {
  const tail=packed.tail;
  const groups:Group[]=[], tables:Entry[]=[];
  let active=-1;
  for (const [i,entry] of rows.entries()) {
    const name=entry[0];
    if (name==="actionHistory") { active=i; continue; }
    if (name==="playerTables" || name==="worldTables" || name==="ownerTables") {
      tables.push(entry);
      continue;
    }
    if (groups.at(-1)?.name!==name) groups.push({name,entries:[],frozen:frozen.get(name)});
    groups.at(-1)!.entries.push(entry);
  }
  if (active<0 || !tail.length) return;
  return {rows,inline,snapshot:snapshotOf(packed),tail:Object.freeze(tail) as string[],groups,tables,active};
}

function readGroups(index:MovementIndex,memory:OwnerRowMemory) {
  const result=new Map<Section,Fields|object[]>();
  for (const {name,entries,frozen} of index.groups) {
    const held=frozen?.deref();
    if (held) { result.set(name,held); continue; }
    const list=name==="inventory" || name==="quarantinedInventory";
    const group:Fields|object[]=list ? [] : {};
    for (const [,k,id] of entries) {
      const row=memory.rows.get(id)?.deref();
      if (!row) return;
      if (Array.isArray(group)) group.push(row);
      else Object.defineProperty(group,k,{value:row,writable:true,enumerable:true,configurable:true});
    }
    result.set(name,group);
  }
  return result;
}

// Compare the supplied maps to the exact rows retained by this writer.
// Any edit, omission, insertion or reorder selects the normal row writer.
function unchangedGroups(record:Fields,state:Fields,index:MovementIndex,memory:OwnerRowMemory) {
  for (const {name,entries,frozen} of index.groups) {
    const container=table(state,name);
    const field=container?.[name];
    if (!plain(field) && !Array.isArray(field)) return false;
    const list=name==="inventory" || name==="quarantinedInventory";
    if (Array.isArray(field)!==list) return false;
    if (frozen?.deref()===field) { container[name]=list ? [] : {}; continue; }
    const keys=Object.keys(field);
    if (keys.length!==entries.length || (Array.isArray(field) && field.length!==keys.length)) return false;
    for (let i=0;i<entries.length;i++) {
      const [,k,id]=entries[i]!;
      if (keys[i]!==k) return false;
      const old=memory.rows.get(id)?.deref(), row=(field as Fields)[k];
      if (!old || (old!==row && (list || !exactHeldRow(old,row)))) return false;
    }
    container[name]=list ? [] : {};
  }
  for (const [name,k,id] of index.tables) {
    const source=area(record,state,name as Area);
    const slot=memory.tables?.get(id);
    if (!slot || !source || !exactHeldRow(slot.body,source[k])) return false;
    source[k]=null;
  }
  return true;
}

// Retain addresses only, never a second owner graph. The transfer hands
// back its private source exactly once, before any mutable alias escapes.
// This is the writer's existing pin step. No location grants admission.
function holdOpeningRows(memory:OwnerRowMemory,key:string,entries?:Entry[],directory?:Directory){
  return (state:Fields)=>{
    if(!entries||memory.scope||typeof WeakRef==="undefined")return;
    const rows=new Map<string,WeakRef<object>>();
    for(const [name,k,id] of entries){
      if(name==="actionHistory"||name==="ownerTables"||name==="worldTables"||name==="playerTables"||
         (playerRows as readonly string[]).includes(name))continue;
      const field=table(state,name)?.[name] as Fields|undefined;
      const row=field?.[k];
      if(!plain(row)||rows.has(id))continue;
      if(name==="inventory"||name==="quarantinedInventory"){
        if(!pinPlainProofData(row))continue;
      }else{
        freezePlainProof(row);
        if(!isDeeplyFrozenPlainProofData(row))continue;
      }
      rows.set(id,new WeakRef(row));
    }
    memory.scope=key;
    memory.rows=rows;
    memory.directory=directory;
  };
}

// Only the durable writer can ask for the immutable objects it previously
// committed. The cache is private to this database instance. Addresses are
// never reassigned to a replacement, including after concurrent writes.
export function ownerStorage(tx:WildzContinuityTransaction, bodies:OwnerRows, memory:OwnerRowMemory) {
  const snapshots=new Map<string,object>();
  const nextIndexes=new Map<string,MovementIndex>();
  const replaced=new Map<string,{old?:string; id:string; row:object}>();
  const nextFrames = new Map<string,OwnerFrame>();
  const nextHistory = new Map<string,unknown[]>();
  const nextDirectories = new Map<string,Directory>();
  const nextTables = new Map<string,Tables>();
  const heads = new Map<string,Head|null>();
  const pending = new Map<string,Map<string,WeakRef<object>>>();
  const remember = async (key:string,raw:unknown,held=false) => {
    const h = await header(raw,bodies,key,held && memory.scope===key ? memory : undefined);
    heads.set(key,h);
    return h;
  };
  async function unpack(raw:unknown, scope?:string, held=false) {
    const h = scope===undefined ? await header(raw,bodies) : await remember(scope,raw,held);
    if (!h) return raw;
    const state = h.value.playState as Fields;
    const known = held && memory.scope===scope ? memory.rows : undefined;
    // Layout metadata grants no admission. A collected reference falls
    // through to the original body reader without publishing partial state.
    if (known && h.index && memory.history) {
      const groups = readGroups(h.index,memory);
      if (groups) {
        for (const [name,body] of groups) table(state,name)[name]=body;
        for (const [areaName,k,id] of h.index.tables) area(h.value,state,areaName as Area)[k]=memory.tables!.get(id)!.body;
        state.actionHistory=memory.history;
        // Only after reconstructing every exact immutable row. A different
        // live scalar, field order, tab or frame invalidates this match.
        if (h.index.snapshot && exactHeldRow(h.index.snapshot,raw)) snapshots.set(scope!,h.index.snapshot);
        return h.value;
      }
    }
    const loaded = new Map<string,object>();
    const missing = new Set<string>();
    for (const [,,id] of h.rows) {
      if (loaded.has(id) || missing.has(id)) continue;
      const row = known && (memory.tables?.get(id) ?? known.get(id)?.deref());
      if (row) loaded.set(id,row);
      else missing.add(id);
    }
    // A fresh reader needs the complete ordered record. Read contiguous
    // ranges in physical key order, excluding directory pages. Reassemble
    // by exact address, never by the position of a value in a partial result.
    if (missing.size) {
      const grouped = bodies.readGroup && missing.size>=16;
      const order = grouped ? [...missing,...loaded.keys(),...(h.directory?.keys() ?? []),...(h.frame ? [h.frame] : [])].sort() : [...missing];
      let pending:string[] = [];
      const reads:Promise<void>[]=[];
      const drain = async () => {
        const ids = pending;
        pending=[];
        const values = grouped && ids.length>1 ? await bodies.readGroup!(ids) : await Promise.all(ids.map(id=>bodies.read(id)));
        if (values.length!==ids.length) throw invalid();
        for (const [i,value] of values.entries()) {
          if (!plain(value)) throw invalid();
          loaded.set(ids[i]!,value);
        }
      };
      // Two wider ranges replace four smaller ones with the same number
      // of bodies in flight. Drain every address in this transaction.
      for (const id of order) {
        if (missing.has(id)) pending.push(id);
        else if (pending.length) reads.push(drain());
        if (pending.length===(grouped ? 32 : 16)) reads.push(drain());
        if (reads.length>=(grouped ? 2 : 1)) await Promise.all(reads.splice(0));
      }
      if (pending.length) reads.push(drain());
      if (reads.length) await Promise.all(reads);
    }
    for (const [name,key,id] of h.rows) {
      if (name==="playerTables" || name==="worldTables" || name==="ownerTables") {
        const target = area(h.value,state,name);
        const slot = loaded.get(id);
        if (!plain(target) || !Object.hasOwn(target,key) || target[key] !== null ||
            !plain(slot) || (!plain(slot.body) && !Array.isArray(slot.body))) throw invalid();
        target[key] = slot.body;
        continue;
      }
      const target = table(state,name)?.[name];
      if ((!plain(target) && !Array.isArray(target)) || Object.hasOwn(target,key) ||
          (Array.isArray(target) && key!==String(target.length))) throw invalid();
      if (Array.isArray(target)) target.push(loaded.get(id));
      else Object.defineProperty(target,key,{value:loaded.get(id),enumerable:true,configurable:true,writable:true});
    }
    if (Array.isArray(state.actionHistory) && h.rows.some(([name])=>name==="actionHistory")) {
      const pages = state.actionHistory;
      const prior = known && memory.history && pageLists.get(memory.history);
      state.actionHistory = prior && prior.length === pages.length && prior.every((page,i)=>pages[i]===page)
        ? memory.history : pages.flatMap(page=>{
        if (!plain(page) || !Array.isArray(page.entries)) throw invalid();
        return page.entries;
      });
    }
    return h.value;
  }
  async function prior(key:string) {
    if (!heads.has(key)) await remember(key,await tx.get("ownerStates",key),true);
    return heads.get(key);
  }
  async function writeMovement(key:string,owner:Fields,before:Head) {
    const index=before.index!, base=memory.frame;
    if (!base || !memory.history || !plain(owner.playState) || owner.schema!=="receiz.wildz.owner_state.v1") return false;
    const state={...owner.playState}, history=state.actionHistory;
    if (!Array.isArray(history) || !retainedHistory(history)) return false;
    const append=extendsActivityHistory(memory.history,history) && history.length%2===0;
    if (!append && (activityPrefixKey(history)!==activityPrefixKey(memory.history) ||
        history.length!==memory.history.length)) return false;
    if (plain(state.ownedWorldAdditions)) state.ownedWorldAdditions={...state.ownedWorldAdditions};
    const record={...owner,playState:state};
    if (!unchangedGroups(record,state,index,memory)) return false;
    state.actionHistory=[];
    const page=pages(history,memory.history)?.at(-1);
    if (!page || !isDeeplyFrozenPlainProofData(page)) return false;
    const [,k,old]=index.rows[index.active]!;
    const same=!append && page===memory.rows.get(old)?.deref();
    const id=same ? old : key+"\0"+crypto.randomUUID();
    const inline=index.inline.slice();
    const slot=inline.findIndex(([name,field])=>name==="actionHistory" && field===k);
    if (slot<0) return false;
    const entry:Entry=["actionHistory",append ? String(Number(k)+1) : k,id];
    if (append) inline.splice(slot+1,0,entry);
    else inline[slot]=entry;
    const split=packMotion(key,record,inline,base.frame.pages,base);
    if (!split || split.anchor!==base) return false;
    if (!same) {
      await bodies.write(id,page);
      if (!append) await bodies.drop(old);
      replaced.set(key,{old:append ? undefined : old,id,row:page});
    }
    await tx.put("ownerStates",split.packed,key);
    const rows=index.rows.slice();
    if (append) rows.splice(index.active+1,0,entry);
    else rows[index.active]=entry;
    const next={...index,rows,inline,active:index.active+Number(append),snapshot:snapshotOf(split.packed),tail:Object.freeze(split.packed.tail) as string[]};
    heads.set(key,{...before,index:next,rows,value:record});
    nextIndexes.set(key,next);
    nextHistory.set(key,history);
    nextFrames.set(key,base);
    nextDirectories.set(key,memory.directory!);
    nextTables.set(key,memory.tables!);
    pending.set(key,memory.rows);
    return true;
  }
  async function store(key:string,value:unknown) {
    const before = await prior(key);
    if (before?.index && !pending.has(key) && plain(value) && await writeMovement(key,value,before)) return;
    nextIndexes.delete(key);
    replaced.delete(key);
    nextFrames.delete(key);
    const stale = new Set(before?.rows.map(([, ,id])=>id));
    const next = new Map<string,WeakRef<object>>();
    const directory:Directory = new Map();
    if (plain(value) && (value.layout===layout || value.layout===paged || value.layout===motion)) throw invalid();
    const writes: Promise<void>[] = [];
    let packed:unknown = value;
    if (plain(value) && value.schema==="receiz.wildz.owner_state.v1" && plain(value.playState)) {
      const state = {...value.playState};
      if (plain(state.ownedWorldAdditions)) state.ownedWorldAdditions = {...state.ownedWorldAdditions};
      const rows:Entry[] = [];
      const stateHistoryLength=Array.isArray(state.actionHistory) ? state.actionHistory.length : 0;
      if (Array.isArray(state.actionHistory) && retainedHistory(state.actionHistory)) nextHistory.set(key,state.actionHistory);
      // Identity is useful only for immutable rows retained by this writer.
      // Compare by reference across reorders and insertions, not by card id.
      const held = new Map<object,string>();
      if (memory.scope===key) for (const id of stale) {
        const row = memory.rows.get(id)?.deref();
        if (row) held.set(row,id);
      }
      const oldRows = new Map<string,string>();
      if (memory.scope===key) for (const [name,k,id] of before?.rows ?? []) {
        if ((playerRows as readonly string[]).includes(name) || (worldRows as readonly string[]).includes(name))
          oldRows.set(name+"."+k,id);
      }
      const frozen=new Map<Section,WeakRef<Fields|object[]>>();
      for (const name of sections) {
        const container = table(state,name);
        const field = container?.[name];
        if ((name==="inventory" || name==="quarantinedInventory" || name==="actionHistory") && !Array.isArray(field)) continue;
        if (name!=="inventory" && name!=="quarantinedInventory" && name!=="actionHistory" && !plain(field)) continue;
        if (((worldRows as readonly string[]).includes(name) || (playerRows as readonly string[]).includes(name)) &&
            (!plain(field) || !Object.values(field).every(row=>plain(row) && isDeeplyFrozenPlainProofData(row)))) continue;
        const data = name==="actionHistory" && Array.isArray(field) ? pages(field) : field;
        if (!plain(data) && !Array.isArray(data)) continue;
        const entries = Object.entries(data);
        if (!entries.length || (Array.isArray(data) && (entries.length!==data.length ||
            entries.some(([k],i)=>k!==String(i)))) || entries.some(([,v])=>!plain(v))) continue;
        // Keep only an exact private immutable index. Mutable caller maps
        // still take the per-row path, including reorders and deletions.
        if (name!=="actionHistory" && typeof WeakRef!=="undefined" && isDeeplyFrozenPlainProofData(data)
            && Reflect.ownKeys(data).length===entries.length+Number(Array.isArray(data))) {
          frozen.set(name,new WeakRef(data));
        }
        container[name] = Array.isArray(data) ? [] : {};
        for (const [k,row] of entries) {
          let existing = held.get(row);
          if (!existing && oldRows.size) {
            const priorId=oldRows.get(name+"."+k);
            const previous=priorId && memory.rows.get(priorId)?.deref();
            if (previous && exactHeldRow(previous,row)) existing=priorId || undefined;
          }
          const address = existing ?? key+"\0"+crypto.randomUUID();
          if (existing) {
            if (stale.delete(existing)) next.set(address,held.has(row) ? memory.rows.get(address)! : new WeakRef(row));
          } else {
            if (isDeeplyFrozenPlainProofData(row)) {
              held.set(row,address);
              if (typeof WeakRef!=="undefined") next.set(address,new WeakRef(row));
            }
            writes.push(bodies.write(address,row));
            if (writes.length===16) await Promise.all(writes.splice(0));
          }
          rows.push([name,k,address]);
        }
      }
      // Only the last committed generation is retained. Compare private
      // normalized copies exactly, including array order and missing keys.
      // A cold writer reads the complete source through the ordinary reader.
      const record = {...value,playState:state};
      const tables:Tables = new Map();
      const priorFields = new Map<string,string>();
      if (memory.scope===key) for (const [name,k,id] of before?.rows ?? []) {
        if (memory.tables?.has(id)) priorFields.set(name+"."+k,id);
      }
      for (const name of Object.keys(areas) as Area[]) {
        const source = area(record,state,name);
        if (!plain(source)) continue;
        for (const field of areas[name]) {
          const body = source[field];
          if ((!plain(body) && !Array.isArray(body)) || !Object.keys(body).length) continue;
          const old = priorFields.get(name+"."+field);
          const heldField = old && memory.tables?.get(old);
          if (old && heldField && exactHeldRow(heldField.body,body)) {
            stale.delete(old);
            tables.set(old,heldField);
            rows.push([name,field,old]);
          } else {
            // Keep the immutable rows the projector already owns. Clone
            // only the mutable index. A mutable descendant still requires
            // an independent private copy before it can be retained.
            let snapshot = body;
            if (!isDeeplyFrozenPlainProofData(body)) {
              const index = plain(body) ? {...body} : undefined;
              snapshot = index && Object.values(index).every(row=>isDeeplyFrozenPlainProofData(row))
                ? index : structuredClone(index ?? body);
            }
            const slot = {body:snapshot};
            if (!pinPlainProofData(slot)) continue;
            const address = key+"\0"+crypto.randomUUID();
            tables.set(address,slot);
            rows.push([name,field,address]);
            writes.push(bodies.write(address,slot));
            if (writes.length===16) await Promise.all(writes.splice(0));
          }
          // Keep the field's original insertion order across an offline
          // structured-clone round trip, including export as ordinary JSON.
          source[field] = null;
        }
      }
      nextTables.set(key,tables);
      if (rows.length) {
        // Keep the current action inline. Completed pages and large tables
        // reuse their directory even when the player moves on every save.
        const priorPages = before?.directory;
        const byFirst = new Map<string,string>();
        for (const [id,page] of priorPages ?? []) byFirst.set(page[0]![2],id);
        const inline:Entry[] = [];
        for (let start=0;start<rows.length;) {
          const name = rows[start]![0];
          let end = start+1;
          while (end<rows.length && rows[end]![0]===name) end++;
          // Only completed blocks enter the stable journal directory.
          const stable = name==="actionHistory" ? start+Math.floor((stateHistoryLength-1)/128) : end;
          // Short lists cost less inline. A page boundary never limits history.
          while (stable-start>=8) {
            const page = rows.slice(start,Math.min(stable,start+128));
            const id = byFirst.get(page[0]![2]);
            const previous = id && !directory.has(id) && priorPages?.get(id);
            if (id && previous && previous.length===page.length &&
                page.every(([n,k,a],i)=>previous[i]![0]===n && previous[i]![1]===k && previous[i]![2]===a)) {
              directory.set(id,previous);
            } else {
              const address = key+"\0"+crypto.randomUUID();
              directory.set(address,page);
              // The owner scope is already on the header. Store it once
              // instead of repeating it on every directory entry.
              writes.push(bodies.write(address,page.map(([name,k,id])=>[name,k,id.slice(key.length+1)])));
              if (writes.length===16) await Promise.all(writes.splice(0));
            }
            start+=page.length;
          }
          while (start<end) inline.push(rows[start++]!);
        }
        packed = directory.size ? {layout:paged,scope:key,value:record,rows:inline,pages:[...directory.keys()]}
          : {layout,scope:key,value:record,rows};
        const split=directory.size && stateHistoryLength && Array.isArray(state.actionHistory) && !state.actionHistory.length
          ? packMotion(key,record,inline,[...directory.keys()],before?.frame===memory.frame?.id ? memory.frame : undefined)
          : undefined;
        if (split) {
          packed=split.packed;
          if (nextHistory.has(key) && typeof WeakRef!=="undefined") {
            const index=movementIndex(rows,inline,split.packed,frozen);
            if (index) nextIndexes.set(key,index);
          }
          nextFrames.set(key,split.anchor);
          if (split.anchor.id!==before?.frame) writes.push(bodies.write(split.anchor.id,split.anchor.frame));
        }
        heads.set(key,{layout,scope:key,value:record,rows,directory,frame:split?.anchor.id});
      }
    }
    for (const id of before?.directory?.keys() ?? []) if (!directory.has(id)) stale.add(id);
    if (before?.frame && before.frame!==nextFrames.get(key)?.id) stale.add(before.frame);
    nextDirectories.set(key,directory);
    if (!directory.size) heads.set(key,validateHeader(packed,key));
    for (const id of stale) {
      writes.push(bodies.drop(id));
      if (writes.length===16) await Promise.all(writes.splice(0));
    }
    if (writes.length) await Promise.all(writes);
    await tx.put("ownerStates",packed,key);
    pending.set(key,next);
  }
  const port:WildzContinuityTransaction = {
    ...tx,
    async get<T>(store:WildzStoreName,key:IDBValidKey) {
      const value = await tx.get<T>(store,key);
      return store==="ownerStates" && typeof key==="string" ? await unpack(value,key) as T|null : value;
    },
    ownerSnapshot(key) { return pending.has(key) ? nextIndexes.get(key)?.snapshot : snapshots.get(key); },
    async ownerForOpening(key) {
      const record=await unpack(await tx.get("ownerStates",key),key);
      const head=heads.get(key);
      return openingTransfer(record,holdOpeningRows(memory,key,head?.rows,head?.directory));
    },
    async ownerForSave(key) {
      snapshots.delete(key);
      return unpack(await tx.get("ownerStates",key),key,true);
    },
    async getAll<T>(store:WildzStoreName) {
      const all = await tx.getAll<T>(store);
      if (store==="ownerStates") for (let i=0;i<all.length;i++) all[i]=await unpack(all[i]) as T;
      return all;
    },
    async getAllByPrefix<T>(store:WildzStoreName,prefix:string,limit:number,after?:string,skip?:number) {
      const all = await tx.getAllByPrefix!<T>(store,prefix,limit,after,skip);
      if (store==="ownerStates") for (let i=0;i<all.length;i++) all[i]=await unpack(all[i]) as T;
      return all;
    },
    async put(storeName,value,key) {
      if (storeName==="ownerStates" && typeof key==="string") return store(key,value);
      return tx.put(storeName,value,key);
    },
    async delete(storeName,key) {
      if (storeName==="ownerStates" && typeof key==="string") {
        const held = await prior(key);
        for (const id of new Set(held?.rows.map(row=>row[2]))) await bodies.drop(id);
        for (const id of held?.directory?.keys() ?? []) await bodies.drop(id);
        if (held?.frame) await bodies.drop(held.frame);
        nextIndexes.delete(key);
        replaced.delete(key);
        nextFrames.delete(key);
        nextDirectories.delete(key);
        heads.set(key,null);
        pending.set(key,new Map());
        nextTables.delete(key);
        nextHistory.delete(key);
      }
      return tx.delete(storeName,key);
    }
  };
  return {port, committed() {
    for (const [scope,rows] of pending) {
      const change=replaced.get(scope);
      if (change) {
        if (change.old) rows.delete(change.old);
        rows.set(change.id,new WeakRef(change.row));
      }
      memory.index=nextIndexes.get(scope);
      memory.scope=scope; memory.rows=rows; memory.tables=nextTables.get(scope); memory.history=nextHistory.get(scope); memory.directory=nextDirectories.get(scope); memory.frame=nextFrames.get(scope); }
  }};
}

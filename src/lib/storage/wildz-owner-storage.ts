import { exactHeldRow } from "../../features/play/wilds-held-archive";
import { retainedHistory, activityPrefixKey } from "../../features/play/wallet/wilds-activity-history";
import { isDeeplyFrozenPlainProofData, pinPlainProofData } from "../../features/play/immutable-proof-data";
import type { WildzContinuityTransaction, WildzStoreName } from "./wildz-indexed-db";

// Physical IndexedDB layout only. Cold reads always return the original
// complete object to the existing owner reader, never an index as evidence.
type Fields = Record<string,unknown>;
type Section = "actionHistory" | "inventory" | "quarantinedInventory" | "creations" | "creationEvents" | "burrows";
// These are physical storage locations inside the already held record.
// Never expose a location as a proof, a revision, or an admission.
const areas = {
  playerTables: ["companionProgress","capturedHotspotIds","pendingSyncAssetIds","bondCooldowns","civicEvents",
    "journeyJournal","playerLivestock","livingProgress","explorationAtlas","pendingTravelGrowthEvents","playerNourishment","adventureConditions","hearttreeConditions"],
  worldTables: ["constructionCommandReceipts","constructionSites","structures","consumedMaterialLots","reservedMaterialLots",
    "constructionProjects","constructionChunks","constructionComponents","constructionMaterialContributions",
    "constructionWorkContributions","constructionRecoverySources","materialLots","harvestedSources"],
  ownerTables: ["personalEvents","receipts"]
};
type Area = keyof typeof areas;
type Entry = [Section | Area,string,string];
type Tables = Map<string,{body:unknown}>;
function area(value:Fields, state:Fields, name:Area) {
  return name==="ownerTables" ? value : name==="playerTables" ? state : state.ownedWorldAdditions as Fields;
}
type Head = {layout:"wildz.owner.rows.v1"; scope:string; value:Fields; rows:Entry[]};
const layout = "wildz.owner.rows.v1";
const sections:Section[] = ["actionHistory","inventory","quarantinedInventory","creations","creationEvents","burrows"];
const plain = (v:unknown):v is Fields => !!v && typeof v==="object" && Object.getPrototypeOf(v)===Object.prototype;
const invalid = () => Error("wildz_owner_storage_incomplete");

export type OwnerRows = {
  read(id:string):Promise<unknown>;
  write(id:string,value:unknown):Promise<void>;
  drop(id:string):Promise<void>;
};
export type OwnerRowMemory = { scope:string; rows:Map<string,WeakRef<object>>; tables?: Tables; history?: unknown[] };

function header(value:unknown,scope?:string) {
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
  return name==="inventory" || name==="quarantinedInventory" || name==="actionHistory" ? state : state.ownedWorldAdditions as Fields;
}

// The current action changes during travel. Isolate it from completed
// pages so taking another step never rewrites its neighbors.
const historyPages = new WeakMap<object,{entries:readonly unknown[]}>();
const pageLists = new WeakMap<object,readonly object[]>();
function pages(history:unknown[]) {
  const prior = pageLists.get(history);
  if (prior) return prior;
  const prefix = activityPrefixKey(history);
  const complete = Math.max(0, history.length - 1);
  const previous = prefix && pageLists.get(prefix);
  const result:object[] = previous ? previous.slice() : [];
  for (let start = previous ? complete : 0; start < history.length;) {
    const first = history[start];
    if (!plain(first)) return;
    const size = start === complete ? 1 : Math.min(128,complete - start);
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
  if (prefix && !previous) pageLists.set(prefix,result.slice(0,-1));
  if (retainedHistory(history)) pageLists.set(history,result);
  return result;
}

// Only the durable writer can ask for the immutable objects it previously
// committed. The cache is private to this database instance. Addresses are
// never reassigned to a replacement, including after concurrent writes.
export function ownerStorage(tx:WildzContinuityTransaction, bodies:OwnerRows, memory:OwnerRowMemory) {
  const nextHistory = new Map<string,unknown[]>();
  const nextTables = new Map<string,Tables>();
  const heads = new Map<string,Head|null>();
  const pending = new Map<string,Map<string,WeakRef<object>>>();
  const remember = (key:string,raw:unknown) => {
    const h = header(raw,key);
    heads.set(key,h);
    return h;
  };
  async function unpack(raw:unknown, scope?:string, held=false) {
    const h = scope===undefined ? header(raw) : remember(scope,raw);
    if (!h) return raw;
    const state = h.value.playState as Fields;
    const known = held && memory.scope===scope ? memory.rows : undefined;
    const loaded = new Map<string,object>();
    // Keep requests in flight together instead of one round trip per card.
    // Only missing bodies are fetched. Warm saves issue no archive requests.
    const requests = new Map<string,Promise<unknown>>();
    async function drain() {
      const entries = [...requests];
      const values = await Promise.all(requests.values());
      for (let i=0;i<entries.length;i++) {
        const value = values[i];
        if (!plain(value)) throw invalid();
        loaded.set(entries[i]![0],value);
      }
      requests.clear();
    }
    for (const [,,id] of h.rows) {
      if (loaded.has(id) || requests.has(id)) continue;
      const row = known && (memory.tables?.get(id) ?? known.get(id)?.deref());
      if (row) loaded.set(id,row);
      else requests.set(id,bodies.read(id));
      if (requests.size===16) await drain();
    }
    if (requests.size) await drain();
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
      Object.defineProperty(target,key,{value:loaded.get(id),enumerable:true,configurable:true,writable:true});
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
    if (!heads.has(key)) remember(key,await tx.get("ownerStates",key));
    return heads.get(key);
  }
  async function store(key:string,value:unknown) {
    const before = await prior(key);
    const stale = new Set(before?.rows.map(([, ,id])=>id));
    const next = new Map<string,WeakRef<object>>();
    if (plain(value) && value.layout===layout) throw invalid();
    const writes: Promise<void>[] = [];
    let packed:unknown = value;
    if (plain(value) && value.schema==="receiz.wildz.owner_state.v1" && plain(value.playState)) {
      const state = {...value.playState};
      if (plain(state.ownedWorldAdditions)) state.ownedWorldAdditions = {...state.ownedWorldAdditions};
      const rows:Entry[] = [];
      if (Array.isArray(state.actionHistory) && retainedHistory(state.actionHistory)) nextHistory.set(key,state.actionHistory);
      // Identity is useful only for immutable rows retained by this writer.
      // Compare by reference across reorders and insertions, not by card id.
      const held = new Map<object,string>();
      if (memory.scope===key) for (const id of stale) {
        const row = memory.rows.get(id)?.deref();
        if (row) held.set(row,id);
      }
      for (const name of sections) {
        const container = table(state,name);
        const field = container?.[name];
        const data = name==="actionHistory" && Array.isArray(field) ? pages(field) : field;
        if (!plain(data) && !Array.isArray(data)) continue;
        const entries = Object.entries(data);
        if (!entries.length || (Array.isArray(data) && (entries.length!==data.length ||
            entries.some(([k],i)=>k!==String(i)))) || entries.some(([,v])=>!plain(v))) continue;
        container[name] = Array.isArray(data) ? [] : {};
        for (const [k,row] of entries) {
          const existing = held.get(row);
          const address = existing ?? key+"\0"+crypto.randomUUID();
          if (existing) {
            if (stale.delete(existing)) next.set(address,memory.rows.get(address)!);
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
            const slot = {body:isDeeplyFrozenPlainProofData(body) ? body : structuredClone(body)};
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
      if (rows.length) packed = {layout,scope:key,value:record,rows} satisfies Head;
    }
    for (const id of stale) {
      writes.push(bodies.drop(id));
      if (writes.length===16) await Promise.all(writes.splice(0));
    }
    if (writes.length) await Promise.all(writes);
    await tx.put("ownerStates",packed,key);
    remember(key,packed);
    pending.set(key,next);
  }
  const port:WildzContinuityTransaction = {
    ...tx,
    async get<T>(store:WildzStoreName,key:IDBValidKey) {
      const value = await tx.get<T>(store,key);
      return store==="ownerStates" && typeof key==="string" ? await unpack(value,key) as T|null : value;
    },
    async ownerForSave(key) { return unpack(await tx.get("ownerStates",key),key,true); },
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
        for (const id of new Set((await prior(key))?.rows.map(row=>row[2]))) await bodies.drop(id);
        heads.set(key,null);
        pending.set(key,new Map());
        nextTables.delete(key);
        nextHistory.delete(key);
      }
      return tx.delete(storeName,key);
    }
  };
  return {port, committed() {
    for (const [scope,rows] of pending) { memory.scope=scope; memory.rows=rows; memory.tables=nextTables.get(scope); memory.history=nextHistory.get(scope); }
  }};
}

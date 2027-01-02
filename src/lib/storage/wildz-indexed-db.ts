import { ownerStorage, type OwnerRowMemory } from "./wildz-owner-storage";
export type WildzStoreName = "wrappingKeys" | "identities" | "ownerStates" | "meta" | "pendingRestores" | "artifacts";

export interface WildzContinuityTransaction {
  /** Process-local identity of the exact motion record just read or written. */
  ownerSnapshot?(scope:string):object|undefined;
  /** Private worker read. Only immutable physical rows may survive into a save. */
  ownerForOpening?(scope:string):Promise<ReturnType<typeof import("./wildz-owner-pages").openingTransfer>>;
  ownerForSave?(scope:string):Promise<unknown>;
  get<T>(store: WildzStoreName, key: IDBValidKey): Promise<T | null>;
  getAll<T>(store: WildzStoreName): Promise<T[]>;
  getAllKeys?(store: WildzStoreName): Promise<IDBValidKey[]>;
  getAllKeysByPrefix?(store: WildzStoreName, prefix: string, limit: number): Promise<IDBValidKey[]>;
  /** Bounded string-key range; filtering happens before IndexedDB clones values. */
  getAllByPrefix?<T>(store: WildzStoreName, prefix: string, limit: number, after?: string, skip?: number): Promise<T[]>;
  put<T>(store: WildzStoreName, value: T, key?: IDBValidKey): Promise<void>;
  delete(store: WildzStoreName, key: IDBValidKey): Promise<void>;
  /** Optional for in-memory adapters. Production deletes by expiry keys without cloning upload bytes. */
  deleteExpiredPendingRestores?(nowMs: number): Promise<number | null>;
}

export interface WildzContinuityDatabase {
  prepare?: () => Promise<void>;
  read<T>(store: WildzStoreName, key: IDBValidKey): Promise<T | null>;
  transaction<T>(
    stores: readonly WildzStoreName[],
    mode: IDBTransactionMode,
    operation: (tx: WildzContinuityTransaction) => Promise<T>
  ): Promise<T>;
}

export const DEFAULT_DATABASE_NAME = "receiz.wildz.continuity.v1";
// Read v4 inline owners and v5–v8 archives until the next atomic save.
// Older writers cannot resolve split movement headers.
const DATABASE_VERSION = 9;
const OWNER_BODIES = "ownerBodies";
type OwnerBodyStore = IDBObjectStore & {
  getAllRecords?(options:{query:IDBKeyRange;count:number}):IDBRequest<{key:IDBValidKey;value:unknown}[]>;
};
const PENDING_EXPIRY_INDEX = "expiresAtMs";
const STORE_NAMES: readonly WildzStoreName[] = ["wrappingKeys", "identities", "ownerStates", "meta", "pendingRestores", "artifacts"];

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.addEventListener("success", () => resolve(request.result), { once: true });
    request.addEventListener("error", () => reject(request.error ?? new Error("wildz_indexed_db_request_failed")), { once: true });
  });
}

function transactionCompletion(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.addEventListener("complete", () => resolve(), { once: true });
    transaction.addEventListener("abort", () => reject(transaction.error ?? new Error("wildz_indexed_db_transaction_aborted")), { once: true });
  });
}

function prefixRange(prefix: string, limit: number) {
  if (!prefix || prefix.length > 1024 || !Number.isInteger(limit) || limit < 1 || limit > 256)
    throw Error("wildz_indexed_db_range_invalid");
  return IDBKeyRange.bound(prefix, `${prefix}\uffff`);
}

function transactionPort(transaction: IDBTransaction): WildzContinuityTransaction {
  return {
    async get<T>(store: WildzStoreName, key: IDBValidKey) {
      const value = await requestResult(transaction.objectStore(store).get(key));
      return (value as T | undefined) ?? null;
    },
    async getAll<T>(store: WildzStoreName) {
      return requestResult(transaction.objectStore(store).getAll()) as Promise<T[]>;
    },
    getAllKeys(store) { return requestResult(transaction.objectStore(store).getAllKeys()); },
    getAllKeysByPrefix: typeof IDBKeyRange === "undefined" ? undefined : (store, prefix, limit) =>
      requestResult(transaction.objectStore(store).getAllKeys(prefixRange(prefix, limit), limit)),
    async getAllByPrefix<T>(store: WildzStoreName, prefix: string, limit: number, after?:string, skip=0) {
      if (typeof IDBKeyRange === "undefined") throw Error("wildz_indexed_db_key_range_unavailable");
      const source=transaction.objectStore(store);
      const bounds=prefixRange(prefix,limit);
      if((after!==undefined && !after.startsWith(prefix)) || !Number.isInteger(skip) || skip<0 || skip>1023)
        throw Error("wildz_indexed_db_range_invalid");
      const range=after===undefined?bounds:IDBKeyRange.bound(after,bounds.upper,true);
      if(!skip)return requestResult(source.getAll(range,limit)) as Promise<T[]>;
      // Skip in the storage engine. Only clone values on the requested page.
      return new Promise<T[]>((resolve,reject)=>{
        const request=source.openKeyCursor(range);
        let skipped=false;
        request.onerror=()=>reject(request.error);
        request.onsuccess=()=>{
          const cursor=request.result;
          if(!cursor)return resolve([]);
          if(!skipped){skipped=true;cursor.advance(skip);return;}
          const page=IDBKeyRange.bound(cursor.key,range.upper);
          resolve(requestResult(source.getAll(page,limit)) as Promise<T[]>);
        };
      });
    },
    async put<T>(store: WildzStoreName, value: T, key?: IDBValidKey) {
      const objectStore = transaction.objectStore(store);
      await requestResult(key === undefined ? objectStore.put(value) : objectStore.put(value, key));
    },
    async delete(store: WildzStoreName, key: IDBValidKey) {
      await requestResult(transaction.objectStore(store).delete(key));
    },
    async deleteExpiredPendingRestores(nowMs: number) {
      const store = transaction.objectStore("pendingRestores");
      if (!store.indexNames?.contains(PENDING_EXPIRY_INDEX) || typeof IDBKeyRange === "undefined") return null;
      return new Promise<number>((resolve, reject) => {
        let deleted = 0;
        const request = store.index(PENDING_EXPIRY_INDEX).openKeyCursor(IDBKeyRange.upperBound(nowMs));
        request.onerror = () => reject(request.error ?? Error("wildz_pending_expiry_read_failed"));
        request.onsuccess = () => {
          const cursor = request.result;
          if (!cursor) { resolve(deleted); return; }
          const removal = store.delete(cursor.primaryKey);
          removal.onerror = () => reject(removal.error ?? Error("wildz_pending_expiry_delete_failed"));
          removal.onsuccess = () => { deleted++; cursor.continue(); };
        };
      });
    }
  };
}

export function createWildzContinuityDatabase(options: {
  factory?: IDBFactory;
  name?: string;
  /** A paused mobile storage process must not hold gameplay indefinitely. */
  timeoutMs?: number;
} = {}): WildzContinuityDatabase {
  const memory:OwnerRowMemory = {scope:"",rows:new Map()};
  let openPromise: Promise<IDBDatabase> | null = null;
  const timeoutMs = options.timeoutMs ?? 20_000;

  const open = () => {
    if (openPromise) return openPromise;
    const pendingOpen = new Promise<IDBDatabase>((resolve, reject) => {
      const factory = options.factory ?? globalThis.indexedDB;
      if (!factory) {
        reject(new Error("wildz_indexed_db_unavailable"));
        return;
      }
      const request = factory.open(options.name ?? DEFAULT_DATABASE_NAME, DATABASE_VERSION);
      let settled = false;
      const deadline = setTimeout(() => {
        settled = true;
        reject(new Error("wildz_indexed_db_open_timeout"));
      }, timeoutMs);
      const fail = (cause: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(deadline);
        reject(cause);
      };
      request.addEventListener("upgradeneeded", () => {
        if (!request.result.objectStoreNames.contains(OWNER_BODIES)) request.result.createObjectStore(OWNER_BODIES);
        for (const store of STORE_NAMES) {
          const created = !request.result.objectStoreNames.contains(store) ? request.result.createObjectStore(store) : null;
          if (store === "pendingRestores") {
            const pending = created ?? request.transaction?.objectStore(store);
            if (pending?.createIndex && !pending.indexNames.contains(PENDING_EXPIRY_INDEX)) {
              pending.createIndex(PENDING_EXPIRY_INDEX, "expiresAtMs");
            }
          }
        }
      });
      request.addEventListener("success", () => {
        const database = request.result;
        if (settled) { database.close(); return; }
        settled = true;
        clearTimeout(deadline);
        database.addEventListener("versionchange", () => {
          if (openPromise === pendingOpen) openPromise = null;
          database.close();
        }, { once: true });
        resolve(database);
      }, { once: true });
      request.addEventListener("error", () => fail(request.error ?? new Error("wildz_indexed_db_open_failed")), { once: true });
      request.addEventListener("blocked", () => fail(new Error("wildz_indexed_db_open_blocked")), { once: true });
    });
    openPromise = pendingOpen;
    void pendingOpen.catch(() => {
      if (openPromise === pendingOpen) openPromise = null;
    });
    return pendingOpen;
  };

  const continuityDatabase: WildzContinuityDatabase = {
    async prepare() { await open(); },
    async read<T>(store: WildzStoreName, key: IDBValidKey) {
      return continuityDatabase.transaction([store], "readonly", (tx) => tx.get<T>(store, key));
    },
    async transaction<T>(
      stores: readonly WildzStoreName[],
      mode: IDBTransactionMode,
      operation: (tx: WildzContinuityTransaction) => Promise<T>
    ) {
      if (stores.length === 0) throw new Error("wildz_indexed_db_stores_required");
      const database = await open();
      const owner = stores.includes("ownerStates");
      const names = [...new Set<string>(stores)];
      if (owner) names.push(OWNER_BODIES);
      const transaction = database.transaction(names, mode);
      const completion = transactionCompletion(transaction);
      // Attach a rejection handler immediately, including when a request itself stalls.
      void completion.catch(() => undefined);
      let timedOut = false;
      let deadline: ReturnType<typeof setTimeout>;
      const expiry = new Promise<never>((_, reject) => {
        deadline = setTimeout(() => {
          timedOut = true;
          if (openPromise) openPromise = null;
          try { transaction.abort(); } catch { /* It may already have committed; callers reconcile its exact source. */ }
          database.close();
          reject(new Error("wildz_indexed_db_transaction_timeout"));
        }, timeoutMs);
      });
      const work = async () => {
      try {
        const raw = transactionPort(transaction);
        const bodies = owner ? transaction.objectStore(OWNER_BODIES) as OwnerBodyStore : null;
        const split = bodies ? ownerStorage(raw,{
          read: id => requestResult(bodies.get(id)),
          readGroup: typeof IDBKeyRange==="undefined" || typeof bodies.getAllKeys!=="function" ? undefined : async ids=>{
            const range = IDBKeyRange.bound(ids[0]!,ids.at(-1)!);
            // Read the key together with its body when supported. A partial
            // or interleaved range must resolve the requested keys individually.
            if (typeof bodies.getAllRecords==="function") {
              const records=await requestResult(bodies.getAllRecords({query:range,count:ids.length}));
              if (records.length===ids.length && records.every((row,i)=>row.key===ids[i]))
                return records.map(row=>row.value);
              return Promise.all(ids.map(id=>requestResult(bodies.get(id))));
            }
            const [keys,values] = await Promise.all([
              requestResult(bodies.getAllKeys(range,ids.length)),
              requestResult(bodies.getAll(range,ids.length))
            ]);
            // A migrated store may have extra keys in this range. Resolve
            // individually in that case, including any missing references.
            if (keys.length!==ids.length || keys.some((k,i)=>k!==ids[i]))
              return Promise.all(ids.map(id=>requestResult(bodies.get(id))));
            return values;
          },
          write: async (id,value) => { await requestResult(bodies.put(value,id)); },
          drop: async id => { await requestResult(bodies.delete(id)); }
        }, memory) : null;
        const result = await operation(split?.port ?? raw);
        await completion;
        split?.committed();
        return result;
      } catch (cause) {
        try {
          transaction.abort();
        } catch {
          // The request failure may already have aborted the transaction.
        }
        if (!timedOut) await completion.catch(() => undefined);
        throw cause;
      }
      };
      try { return await Promise.race([work(), expiry]); }
      finally { clearTimeout(deadline!); }
    }
  };

  return continuityDatabase;
}

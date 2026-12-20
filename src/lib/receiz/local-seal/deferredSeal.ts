// Adapted from Receiz v130.2.0 app/lib/offline/deferredSeal.ts. Keep in sync with the pinned SDK.
// Unsigned, local input only. Never replay a signed action or a network request.
// This module also ships inside the self-contained Offline Studio.
export type SealDownload = {
  blob: Blob;
  filename: string;
  pulse?: string;
  sourceFormat?: string | null;
  sealEmbedding?: string;
};
type Checkpoint = { commitment: string; count: number } | null;
type Phase = "waiting" | "signing" | "review" | "ready";
type Draft<Input, Output, History = Checkpoint> = {
  id: string;
  surface: string;
  owner: string;
  checkpoint: History;
  label: string;
  phase: Phase;
  input?: Input;
  output?: Output;
};
export type SealNotice<Output = SealDownload> = Pick<Draft<unknown, Output>, "id" | "phase" | "output" | "label">;
export const isKaiGap = (error: unknown) => error instanceof Error && error.message === "KAI_RECONNECT_REQUIRED";

const database = "receiz.deferred-seals.v1";
const store = "drafts";
function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(database, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(store, { keyPath: "id" }).createIndex("surface", "surface");
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

async function transact<T>(mode: IDBTransactionMode, run: (rows: IDBObjectStore, finish: (value: T) => void) => void) {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(store, mode);
      let value: T;
      tx.oncomplete = () => resolve(value);
      tx.onabort = () => reject(tx.error ?? Error("draft_write_failed"));
      run(tx.objectStore(store), result => { value = result; });
    });
  } finally { db.close(); }
}

// Private WebKit rejects Blob/File values even when the transaction has
// room. Only materialize bytes when native structured cloning fails.
async function byteStore(value: unknown): Promise<unknown> {
  if (value instanceof Blob) {
    const bytes = await value.arrayBuffer();
    if (bytes.byteLength !== value.size) throw Error("incomplete_draft");
    return { deferredFileBytes: bytes, type: value.type,
      ...(value instanceof File ? { name: value.name, lastModified: value.lastModified } : {}) };
  }
  if (Array.isArray(value)) return Promise.all(value.map(byteStore));
  if (!value || typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype) return value;
  const result: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) result[key] = await byteStore(item);
  return result;
}

function restoreBytes(value: unknown): unknown {
  if (!value || typeof value !== "object" || value instanceof Blob) return value;
  if (Array.isArray(value)) return value.map(restoreBytes);
  if (Object.getPrototypeOf(value) !== Object.prototype) return value;
  if ("deferredFileBytes" in value && value.deferredFileBytes instanceof ArrayBuffer) {
    const type = "type" in value && typeof value.type === "string" ? value.type : "";
    return "name" in value && typeof value.name === "string" && "lastModified" in value && typeof value.lastModified === "number"
      ? new File([value.deferredFileBytes], value.name, { type, lastModified: value.lastModified })
      : new Blob([value.deferredFileBytes], { type });
  }
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, restoreBytes(item)]));
}

async function writeExact<T, R>(value: T, write: (value: T) => Promise<R>) {
  try { return await write(value); }
  catch (error) {
    if (!(error instanceof DOMException) || !["UnknownError", "DataCloneError"].includes(error.name)) throw error;
    return write(await byteStore(value) as T);
  }
}

export function sealNoticeText(phase: Phase) {
  switch (phase) {
    case "waiting": return "Saved on this device. Still unsealed. Reconnect with this page open to seal at the recovered Kai pulse.";
    case "signing": return "Sealing saved work. If interrupted, check your saved files before trying again.";
    case "review": return "Automatic sealing stopped. Check the original identity and saved files before resubmitting.";
    case "ready": return "Sealed after Kai recovery. Save the signed original before removing this copy.";
  }
}

export function deferredSeals<Input, Output extends object = SealDownload, History = Checkpoint>(options: {
  surface: string;
  owner: () => Promise<string | undefined>;
  history: () => Promise<History>;
  prepare: (checkpoint: History) => Promise<void>;
  seal: (input: Input, checkOwner: () => Promise<void>) => Promise<Output>;
  display: (items: SealNotice<Output>[]) => void;
  failed: (message: string) => void;
}) {
  const { surface } = options;
  let running = false, again = false, mounted = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let delay = 1500;
  let channel: BroadcastChannel | undefined;
  const volatile = new Map<string, Output>();

  // The read and change share a write transaction. Only one tab can win a
  // waiting draft, even across simultaneous reconnect, reload and cancellation.
  function change(row: Draft<Input, Output, History>, from: Phase, to?: Phase, output?: Output) {
    return transact<boolean>("readwrite", (rows, finish) => {
      const request = rows.get(row.id);
      request.onsuccess = () => {
        const old: Draft<Input, Output, History> = request.result;
        if (!old || old.surface !== surface || old.owner !== row.owner || old.phase !== from) return finish(false);
        if (!to) rows.delete(row.id);
        else rows.put(output ? { ...old, phase: to, input: undefined, output } : { ...old, phase: to });
        finish(true);
      };
    });
  }

  async function read() {
    const rows = await transact<Draft<Input, Output, History>[]>("readonly", (store, finish) => {
      const request = store.index("surface").getAll(surface);
      request.onsuccess = () => finish(request.result);
    });
    if (!rows.length) return [];
    const owner = await options.owner();
    return rows.filter(row => owner && row.owner === owner).map(row => restoreBytes(row) as Draft<Input, Output, History>);
  }

  async function refresh() {
    const rows = await read();
    if (mounted) options.display(rows.map(({ id, phase, output, label }) => {
      const held = volatile.get(id);
      return held ? { id, label, phase: "ready", output: held } : { id, label, phase, output };
    }));
    return rows;
  }

  function wake() {
    clearTimeout(timer);
    if (!mounted) return;
    if (running) { again = true; return; }
    running = true;
    const work = navigator.locks
      ? navigator.locks.request(database + ".drain", () => drain(true))
      : drain(false);
    void work.catch(() => {
      if (mounted) options.failed("Unable to read saved work on this device.");
    }).finally(() => {
      running = false;
      if (again) { again = false; wake(); }
    });
  }

  async function drain(exclusive: boolean) {
    const rows = await refresh();
    if (exclusive) {
      // A previous document exited during execution. The lock proves it
      // stopped, not whether it signed. Never dispatch that operation again.
      for (const row of rows) {
        if (row.phase === "signing" && !volatile.has(row.id)) await change(row, "signing", "review");
      }
      if (rows.some(row => row.phase === "signing")) await refresh();
    }
    for (const row of rows) {
      if (!mounted || navigator.onLine === false) return;
      if (row.phase !== "waiting" || !row.input) continue;
      const checkOwner = async () => {
        if (await options.owner() !== row.owner) throw Error("deferred_signer_changed");
      };
      try {
        await checkOwner();
        await options.prepare(row.checkpoint);
        await checkOwner();
      } catch (error) {
        if (error instanceof Error && error.message === "deferred_signer_changed") { await refresh(); return; }
        if (isKaiGap(error)) {
          if (mounted) timer = setTimeout(wake, delay);
          delay = Math.min(60000, delay * 2);
          return;
        }
        await change(row, "waiting", "review");
        channel?.postMessage(surface);
        continue;
      }
      if (!mounted || !await change(row, "waiting", "signing")) continue;
      channel?.postMessage(surface);
      await refresh().catch(() => undefined);
      delay = 1500;
      // Once signing starts, never automatically replay an uncertain result.
      // Only preparation is retryable. Keep the exact completed bytes on disk.
      let result: Output;
      try {
        await checkOwner();
        result = await options.seal(row.input, checkOwner);
      } catch {
        await change(row, "signing", "review");
        channel?.postMessage(surface);
        continue;
      }
      try {
        await writeExact(result, value => change(row, "signing", "ready", value));
      } catch {
        volatile.set(row.id, result);
        if (mounted) options.failed("Storage full. Save the sealed file before closing this page.");
      }
      channel?.postMessage(surface);
    }
    if (rows.some(row => row.phase === "waiting")) await refresh();
  }

  return {
    async save(input: Input, label: string, id:string=crypto.randomUUID()) {
      const owner = await options.owner();
      if (!owner) throw Error("deferred_signer_missing");
      const checkpoint = await options.history();
      if (owner !== await options.owner()) throw Error("deferred_signer_changed");

      await writeExact(input, value => transact<void>("readwrite", rows => {
        rows.add({ id, surface, label, owner, checkpoint, phase: "waiting", input: value } satisfies Draft<Input, Output, History>);
      }));
      channel?.postMessage(surface);
      wake();
    },
    async remove(id: string, expected: Phase) {
      const row = (await read()).find(item => item.id === id);
      if (!row || (row.phase !== expected && !(expected === "ready" && volatile.has(id)))) return;
      if (expected === "signing") return;
      if (await change(row, row.phase)) volatile.delete(id);
      channel?.postMessage(surface);
      wake();
    },
    read, wake,
    start() {
      mounted = true;
      window.addEventListener("online", wake);
      window.addEventListener("pageshow", wake);
      window.addEventListener("focus", wake);

      try {
        channel = new BroadcastChannel(database + "." + surface);
        channel.onmessage = wake;
      } catch { /* Cross-tab exclusion lives in IndexedDB. */ }
      if (typeof indexedDB !== "undefined") wake();
      return () => {
        mounted = false;
        clearTimeout(timer);
        window.removeEventListener("online", wake);
        window.removeEventListener("pageshow", wake);
        window.removeEventListener("focus", wake);

        channel?.close();
        channel = undefined;
      };
    },
  };
}

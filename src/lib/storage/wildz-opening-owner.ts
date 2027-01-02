import { yieldOpeningPaint } from "../../features/play/schedule-after-paint";
import { receiveOwnerPages } from "./wildz-owner-pages";

export type OpeningReader = Pick<Worker, "onmessage" | "onerror" | "onmessageerror" | "postMessage" | "terminate">;

function createReader() {
  return new Worker(new URL("./wildz-owner-read.worker.ts", import.meta.url), { type: "module" });
}

let prepared: { worker: Worker; timer: ReturnType<typeof setTimeout> } | undefined;

// Overlap loading the script with shell evaluation. The worker receives
// no scope and opens no database until the actual owner read.
export function prepareOpeningReader() {
  if (prepared || typeof Worker === "undefined") return;
  try {
    const worker = createReader();
    const release = () => {
      if (prepared?.worker !== worker) return;
      clearTimeout(prepared.timer);
      prepared = undefined;
      worker.terminate();
    };
    prepared = { worker, timer: setTimeout(release, 3000) };
    worker.onerror = event => { event.preventDefault(); release(); };
  } catch { /* The default database remains available. */ }
}

function takeReader() {
  if (!prepared) return createReader();
  const { worker, timer } = prepared;
  prepared = undefined;
  clearTimeout(timer);
  return worker;
}

// Only the default browser bootstrap uses this transport. A worker never
// selects an identity or authorizes a card. Retry the ordinary local read
// on a missing offline chunk, unavailable worker IDB or interrupted transfer.
export async function readOpeningOwner(scope: string, fallback: () => Promise<unknown>,
  onCards: (cards: unknown[]) => void, create?: () => OpeningReader,
  handoff?: (worker: OpeningReader, version: string) => void): Promise<unknown> {
  if (!create && (typeof window === "undefined" || typeof Worker === "undefined")) return fallback();
  let reader: OpeningReader | undefined;
  try {
    const worker = create ? create() : takeReader();
    reader = worker;
    return await new Promise<unknown>((resolve, reject) => {
      const receive = receiveOwnerPages(onCards);
      const fail = () => {
        clearTimeout(timer);
        reject(Error("wildz_owner_read_unavailable"));
      };
      let timer = setTimeout(fail, 2000);
      let started = 0;
      let paint: Promise<void> | undefined;
      const more = () => {
        if (reader) worker.postMessage("next");
      };
      worker.onmessageerror = fail;
      worker.onerror = event => { event.preventDefault(); fail(); };
      worker.onmessage = ({ data }) => {
        try {
          if (!started) started = performance.now();
          // Overlap one worker delivery with the current page. Hold credit
          // near the end of a slice so a large page cannot build a backlog.
          const ahead = data?.kind === "inventory" && performance.now() - started < 7;
          paint ??= yieldOpeningPaint();
          if (ahead) more();
          const result = receive(data);
          clearTimeout(timer);
          if (result) {
            if (handoff && data.kind === "end" && typeof data.version === "string" && data.version) {
              worker.onmessage = worker.onerror = worker.onmessageerror = null;
              handoff(worker, data.version);
              reader = undefined;
            }
            return resolve(result.value);
          }
          timer = setTimeout(fail, 2000);
          // Limit outstanding work even if a fast worker fills the entire
          // browser queue before the next animation callback.
          if (ahead) return;
          if (performance.now() - started < 11) more();
          else {
            started = 0;
            void paint.then(more).catch(fail);
            paint = undefined;
          }
        } catch { fail(); }
      };
      try { worker.postMessage(scope); } catch { fail(); }
    });
  } catch {
    return fallback();
  } finally {
    reader?.terminate();
    reader = undefined;
  }
}

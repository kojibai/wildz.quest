type Samples = Float32Array<ArrayBuffer>;
type Job = { length: number; finish: (output?: Samples) => void };

let worker: Worker | undefined;
let serial = 0;
let retryAt = 0;
const pending = new Map<number, Job>();

function fail(instance: Worker) {
  if (worker !== instance) return;
  worker = undefined;
  retryAt = performance.now() + 30_000;
  instance.terminate();
  for (const job of pending.values()) job.finish();
  pending.clear();
}

// Only decoded mono samples and the chosen rate cross this boundary. Retain
// the caller's input for an offline worker miss and transfer the result back.
export function tryFieldTempo(samples: Samples, rate: number) {
  if (typeof Worker === "undefined" || performance.now() < retryAt) return;
  try {
    if (!worker) {
      const instance = new Worker(new URL("./field-voice-tempo.worker.ts", import.meta.url),
        { type: "module", name: "wildz-field-tempo" });
      worker = instance;
      instance.onerror = event => { event.preventDefault(); fail(instance); };
      instance.onmessageerror = () => fail(instance);
      instance.onmessage = ({data}) => {
        if (worker !== instance) return;
        const job = pending.get(data?.id);
        if (!job || !(data.output instanceof Float32Array) || data.output.length !== job.length) {
          fail(instance);
          return;
        }
        pending.delete(data.id);
        job.finish(data.output);
      };
    }
    const instance = worker, id = ++serial;
    return new Promise<Samples | undefined>(resolve => {
      // Leave room within the 250 ms field clip deadline for a local retry.
      const timer = setTimeout(() => fail(instance), 120);
      pending.set(id, { length: Math.round(samples.length / rate), finish: output => {
        clearTimeout(timer);
        resolve(output);
      } });
      try { instance.postMessage({id, samples, rate}); }
      catch { fail(instance); }
    });
  } catch {
    retryAt = performance.now() + 30_000;
  }
}

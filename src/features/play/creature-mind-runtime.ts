import type { MindDecision, MindInput, MindRequest, MindResponse } from "./creature-local-mind";

// One inference at a time. Addressed speech preempts speculative attention.
// Every exit settles the caller, including cancellation and a lost GPU.
export function mindScheduler(post:(message:MindRequest)=>void) {
  let sequence = 0;
  let current: {id:number; field:boolean; end:(decision?:MindDecision)=>void} | undefined;
  function cancel() {
    if (!current) return;
    const {id,end} = current;
    end();
    post({cancel:id});
  }
  return {
    cancel,
    receive(id:number, decision?:MindDecision) {
      if (id === current?.id) current.end(decision);
    },
    ask(input:MindInput, signal:AbortSignal, budget:number):Promise<MindDecision | undefined> {
      if (signal.aborted || budget <= 0 || (current && !current.field && input.attention)) return Promise.resolve(undefined);
      cancel();
      const id = ++sequence;
      return new Promise(resolve=>{
        const timer = setTimeout(cancel,budget);
        signal.addEventListener("abort",cancel,{once:true});
        current = {id,field:!!input.attention,end(decision){
          clearTimeout(timer);
          signal.removeEventListener("abort",cancel);
          current = undefined;
          resolve(decision);
        }};
        try { post({id,input}); } catch { current.end(); }
      });
    }
  };
}

let worker: Worker | undefined;
let prepared: ReturnType<typeof mindScheduler> | undefined;
let retryAfter = 0;
let preparing = false;

export function localMind() { return prepared; }

async function startMind() {
  if (worker || preparing || Date.now() < retryAfter || document.hidden) return;
  preparing = true;
  try {
    const device = navigator as Navigator & {gpu?:{requestAdapter:()=>Promise<{features:Set<string>} | null>};deviceMemory?:number};
    if (!device.gpu || (device.deviceMemory && device.deviceMemory < 4)) return;
    const adapter = await device.gpu.requestAdapter();
    if (!adapter?.features.has("shader-f16") || document.hidden) return;
    const active = new Worker(new URL("./creature-local-mind.worker.ts",import.meta.url),{type:"module",name:"wildz-companion"});
    worker = active;
    const stop = ()=>{
      if (worker !== active) return;
      clearTimeout(timer);
      prepared?.cancel();
      prepared = undefined;
      worker = undefined;
      active.terminate();
      retryAfter = Date.now()+60000;
    };
    let timer = window.setTimeout(stop,120000);
    active.onerror = stop;
    active.onmessageerror = stop;
    active.onmessage = ({data}:MessageEvent<MindResponse>)=>{
      if (worker !== active) return;
      if ("id" in data) { prepared?.receive(data.id,data.decision); return; }
      clearTimeout(timer);
      if ("progress" in data) timer = window.setTimeout(stop,120000);
      else if (data.status === "ready") prepared = mindScheduler(message=>active.postMessage(message));
      else stop();
    };
  } catch { retryAfter = Date.now()+60000; }
  finally { preparing = false; }
}

// Never on first paint. WebLLM can reopen verified IndexedDB shards offline.
// Connections with data restrictions may read the cache but never fetch weights.
export function warmCompanionMind() {
  if (typeof window === "undefined" || !("gpu" in navigator) || worker) return;
  let idle: number | undefined;
  const schedule = ()=>{
    if (document.hidden || worker) return;
    if (window.requestIdleCallback) idle = window.requestIdleCallback(()=>void startMind());
    else void startMind();
  };
  const delay = window.setTimeout(schedule,2500);
  document.addEventListener("visibilitychange",schedule);
  window.addEventListener("online",schedule);
  return ()=>{
    window.clearTimeout(delay);
    if (idle !== undefined) window.cancelIdleCallback(idle);
    document.removeEventListener("visibilitychange",schedule);
    window.removeEventListener("online",schedule);
  };
}

// One private, disposable thought per surface. Neither preparation nor a late
// answer can play sound, submit text or append a turn.
export function createThought() {
  let pending: {key:string; controller:AbortController; decision?:MindDecision} | undefined;
  function clear() {
    pending?.controller.abort();
    pending = undefined;
  }
  return {
    clear,
    prepare(mind:ReturnType<typeof mindScheduler>, key:string, input:MindInput, budget:number,
      onReady?:(decision:MindDecision)=>void) {
      if (pending?.key === key) return;
      clear();
      const controller = new AbortController();
      pending = {key,controller};
      void mind.ask(input,controller.signal,budget).then(decision=>{
        if (pending?.controller !== controller || !decision) return;
        pending.decision = decision;
        onReady?.(decision);
      });
    },
    take(key:string) {
      const result = pending?.key === key ? pending.decision : undefined;
      clear();
      return result;
    }
  };
}

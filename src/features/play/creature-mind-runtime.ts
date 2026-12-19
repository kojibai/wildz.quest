import { isDeeplyFrozenPlainProofData } from "./immutable-proof-data";
import type { WildsQualityGovernorState } from "./wilds-quality-governor";
import type { MindDecision, MindInput, MindRequest, MindResponse } from "./creature-local-mind";

// Avoid structured-cloning a long, unchanged card on every interim
// correction. The reference only addresses this worker's last exact copy.
export type MindDispatch = MindRequest | {id:number; input:Omit<MindInput,"asset">; reuse:number; preview?:boolean};
export function mindTransport(post:(message:MindDispatch)=>void) {
  let prior:{asset:MindInput["asset"];owner:string;id:number}|undefined;
  return (message:MindRequest)=>{
    if ("cancel" in message) return post(message);
    const {asset,...request}=message.input;
    if (prior?.asset===asset && request.owner===prior.owner) {
      post({id:message.id,input:request,reuse:prior.id,...(message.preview ? {preview:true} : {})});
      return;
    }
    post(message);
    prior=isDeeplyFrozenPlainProofData(asset) ? {asset,owner:request.owner,id:message.id} : undefined;
  };
}

// One inference at a time. Addressed speech preempts speculative attention.
// Every exit settles the caller, including cancellation and a lost GPU.
export function mindScheduler(post:(message:MindRequest)=>void) {
  let sequence = 0;
  let current: {id:number; field:boolean; preview?:(text:string)=>void; end:(decision?:MindDecision)=>void} | undefined;
  function cancel() {
    if (!current) return;
    const {id,end} = current;
    end();
    post({cancel:id});
  }
  return {
    cancel,
    preview(id:number,text:string) {
      if (current?.id!==id) return;
      const notify=current.preview;
      current.preview=undefined;
      notify?.(text);
    },
    receive(id:number, decision?:MindDecision) {
      if (id === current?.id) current.end(decision);
    },
    ask(input:MindInput, signal:AbortSignal, budget:number, preview?:(text:string)=>void):Promise<MindDecision | undefined> {
      if (signal.aborted || budget <= 0 || (current && !current.field && input.attention)) return Promise.resolve(undefined);
      cancel();
      const id = ++sequence;
      return new Promise(resolve=>{
        const timer = setTimeout(cancel,budget);
        signal.addEventListener("abort",cancel,{once:true});
        current = {id,field:!!input.attention,preview,end(decision){
          clearTimeout(timer);
          signal.removeEventListener("abort",cancel);
          current = undefined;
          resolve(decision);
        }};
        try { post(preview ? {id,input,preview:true} : {id,input}); } catch { current.end(); }
      });
    }
  };
}

// The pinned 1.2B WebGPU engine alone lists ~1 GB of VRAM. Storage quota
// and shader support say nothing about room for that alongside WebGL + ONNX.
// Keep the existing proof Twin and voice path on memory-constrained devices.
export function canWarmWorldModel(device: {userAgent?:string; maxTouchPoints?:number; deviceMemory?:number}) {
  const ua=device.userAgent ?? "";
  const appleTouch=/iPhone|iPod|iPad/i.test(ua) || (/Macintosh|Mac OS X/i.test(ua) && (device.maxTouchPoints ?? 0)>1);
  if (appleTouch) return false;
  if (device.deviceMemory !== undefined) return device.deviceMemory>=8;
  return !/Android|Mobile/i.test(ua) && (device.maxTouchPoints ?? 0)<2;
}

// Read the renderer's existing rolling window. No second sampler, frame
// timer or React updates. Stop optional inference before reducing visuals.
export function worldModelBudget(state:Pick<WildsQualityGovernorState,"tier"|"averageFrameMs"|"slowInWindow"|"frameWindow">,running:boolean) {
  if (state.tier==="low") return false;
  if (state.frameWindow.length<120) return running;
  return running ? state.averageFrameMs<22 && state.slowInWindow<48
    : state.averageFrameMs<18 && state.slowInWindow<8;
}
let hasRoom=false;
let scheduleWarmup:(()=>void)|undefined;
export function reportWorldModelBudget(state:WildsQualityGovernorState) {
  if (!consumers) return;
  const room=worldModelBudget(state,hasRoom);
  if (room===hasRoom) return;
  hasRoom=room;
  if (room) scheduleWarmup?.();
  else {
    releaseMind?.();
    retryAfter=Date.now()+60000;
  }
}

let consumers=0;
let releaseMind: (()=>void)|undefined;
let worker: Worker | undefined;
let prepared: ReturnType<typeof mindScheduler> | undefined;
let retryAfter = 0;
let preparing = false;

export function localMind() { return prepared; }

async function startMind() {
  if (!hasRoom || worker || preparing || Date.now() < retryAfter || document.hidden) return;
  preparing = true;
  try {
    const device = navigator as Navigator & {gpu?:{requestAdapter:()=>Promise<{features:Set<string>} | null>};deviceMemory?:number};
    if (!canWarmWorldModel(device) || !device.gpu) return;
    const adapter = await device.gpu.requestAdapter();
    if (!consumers || !hasRoom || !adapter?.features.has("shader-f16") || document.hidden) return;
    const active = new Worker(new URL("./creature-local-mind.worker.ts",import.meta.url),{type:"module",name:"wildz-companion"});
    worker = active;
    const stop = (failed=true)=>{
      if (worker !== active) return;
      clearTimeout(timer);
      prepared?.cancel();
      prepared = undefined;
      worker = undefined;
      active.terminate();
      releaseMind = undefined;
      if (failed) retryAfter = Date.now()+60000;
    };
    let timer = window.setTimeout(stop,120000);
    releaseMind = ()=>stop(false);
    active.onerror = ()=>stop();
    active.onmessageerror = ()=>stop();
    active.onmessage = ({data}:MessageEvent<MindResponse>)=>{
      if (worker !== active) return;
      if ("id" in data) {
        if (data.preview!==undefined) prepared?.preview(data.id,data.preview);
        else prepared?.receive(data.id,data.decision);
        return;
      }
      clearTimeout(timer);
      if ("progress" in data) timer = window.setTimeout(stop,120000);
      else if (data.status === "ready") prepared = mindScheduler(mindTransport(message=>active.postMessage(message)));
      else stop();
    };
  } catch { retryAfter = Date.now()+60000; }
  finally { preparing = false; }
}

// Never on first paint. WebLLM can reopen verified IndexedDB shards offline.
// Connections with data restrictions may read the cache but never fetch weights.
export function warmCompanionMind() {
  if (typeof window === "undefined" || !canWarmWorldModel(navigator) || !("gpu" in navigator)) return;
  if (++consumers>1) return releaseConsumer;
  let idle:number|undefined, delay:number|undefined;
  const cancel=()=>{
    window.clearTimeout(delay);
    if (idle!==undefined) window.cancelIdleCallback(idle);
    idle=undefined;
  };
  const suspend=()=>{ cancel(); hasRoom=false; releaseMind?.(); };
  const schedule=()=>{
    cancel();
    if (document.hidden) { suspend(); return; }
    if (!hasRoom || worker || preparing) return;
    delay=window.setTimeout(()=>{
      if (document.hidden || worker || preparing) return;
      if (window.requestIdleCallback) idle=window.requestIdleCallback(()=>void startMind());
      else void startMind();
    },Math.max(2500,retryAfter-Date.now()+50));
  };
  scheduleWarmup=schedule;
  document.addEventListener("visibilitychange",schedule);
  window.addEventListener("pagehide",suspend);
  window.addEventListener("pageshow",schedule);
  window.addEventListener("online",schedule);
  cleanupWarmup=()=>{
    suspend();
    document.removeEventListener("visibilitychange",schedule);
    window.removeEventListener("pagehide",suspend);
    window.removeEventListener("pageshow",schedule);
    window.removeEventListener("online",schedule);
  };
  return releaseConsumer;
}
let cleanupWarmup:(()=>void)|undefined;
function releaseConsumer() {
  if (--consumers) return;
  cleanupWarmup?.();
  cleanupWarmup=scheduleWarmup=undefined;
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
      onReady?:(decision:MindDecision)=>void, preview?:(text:string)=>void) {
      if (pending?.key === key) return;
      clear();
      const controller = new AbortController();
      pending = {key,controller};
      void mind.ask(input,controller.signal,budget,preview).then(decision=>{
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

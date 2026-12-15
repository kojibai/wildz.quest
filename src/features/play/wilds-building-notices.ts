import { sha256PortableBasis } from "./portable-card";

// A short-lived cache invalidation carried by an existing heartbeat. No
// material, event, ownership or construction data is taken from another client.
export type BuildChannel = "atlas" | "world";
export function buildNotice(channel: BuildChannel, commandId: string) {
  return channel + ":" + sha256PortableBasis(commandId).slice(7,31);
}

export function validBuildNotice(value: unknown): value is string {
  return typeof value === "string" && /^(atlas|world):[a-f0-9]{24}$/.test(value);
}

// Coalesce simultaneous work across an entire village. Keep a short history
// for overlapping packets and enforce a cooldown even for untrusted notices.
export function buildingRefreshQueue(read: (channel: BuildChannel)=>Promise<void>) {
  const recent = new Set<string>();
  const pending = new Set<BuildChannel>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let busy=false, stopped=false, after=0;
  function arm() {
    if (stopped || busy || timer !== undefined || !pending.size) return;
    timer=setTimeout(async()=>{
      timer=undefined;
      busy=true;
      after=Date.now()+1500;
      const run=Array.from(pending);
      pending.clear();
      try {
        for (const channel of run) {
          if (stopped) break;
          try { await read(channel); } catch { /* The held world stays playable. */ }
        }
      } finally { busy=false; arm(); }
    },Math.max(0,after-Date.now()));
  }
  return {
    observe(values: readonly string[]) {
      if (stopped) return;
      for (const value of values) {
        if (!validBuildNotice(value) || recent.has(value)) continue;
        if (recent.size >= 512) recent.delete(recent.values().next().value!);
        recent.add(value);
        pending.add(value.startsWith("atlas:") ? "atlas" : "world");
      }
      arm();
    },
    reconcile() {
      if (stopped) return;
      pending.add("world");
      pending.add("atlas");
      arm();
    },
    stop() { stopped=true; clearTimeout(timer); pending.clear(); }
  };
}

// One per signed-in explorer. No state is persisted or shared across accounts.
// Use the already scheduled presence samples for missed-packet recovery.
export function createBuildSignals(owner = "") {
  let dirty = false;
  const outgoing = new Map<BuildChannel,{value:string;until:number}>();
  let receiver: ReturnType<typeof buildingRefreshQueue> | undefined;
  let checkAt = 0;
  return {
    published(channel: BuildChannel, id: string) {
      outgoing.set(channel,{value:buildNotice(channel,owner+"\n"+id),until:Date.now()+9000});
      dirty = true;
    },
    pending() { return dirty; },
    current() {
      dirty = false;
      const now = Date.now();
      // Alternate when both kinds of work were published in the same burst.
      for (const [key,item] of outgoing) {
        outgoing.delete(key);
        if (item.until > now) {
          outgoing.set(key,item);
          return item.value;
        }
      }
    },
    listen(read: (channel: BuildChannel)=>Promise<void>) {
      const active = buildingRefreshQueue(read);
      receiver=active;
      checkAt=Date.now()+60000;
      return () => {
        active.stop();
        if (receiver===active) receiver=undefined;
      };
    },
    resume() { checkAt=0; },
    sample(values?: readonly string[]) {
      if (!receiver) return;
      if (values?.length) receiver.observe(values);
      if (Date.now() >= checkAt) {
        checkAt=Date.now()+60000;
        receiver.reconcile();
      }
    }
  };
}
export type BuildSignals = ReturnType<typeof createBuildSignals>;

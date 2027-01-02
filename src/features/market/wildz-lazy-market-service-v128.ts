import type { WildzMarketServiceV128, WildzMarketSnapshotV128 } from "./wildz-market-service-v128";

/** The game can expose actions to the shell without importing, opening or
 * enrolling a source runtime. Opening Market or an explicit sale action starts
 * the service; reading the cached snapshot and subscribing remain local. */
export function createLazyWildzMarketServiceV128(input: Readonly<{
  binding: WildzMarketServiceV128["binding"];
  currentBinding(): WildzMarketServiceV128["binding"];
  open(): Promise<WildzMarketServiceV128>;
}>) {
  let snapshot: WildzMarketSnapshotV128 = { status: "loading", message: "Open the market to check current listings.", listings: [], purchases: [], sellables: [] };
  let service: WildzMarketServiceV128 | null = null, opening: Promise<WildzMarketServiceV128> | null = null;
  let unsubscribe: (() => void) | null = null, disposed = false;
  const listeners = new Set<(snapshot: WildzMarketSnapshotV128) => void>();
  const current = () => {
    const binding = input.currentBinding();
    if (disposed || binding.keyId !== input.binding.keyId || binding.ownerHandle !== input.binding.ownerHandle) throw Error("The Explorer changed. Reopen the same marketplace action.");
  };
  const emit = (next: WildzMarketSnapshotV128) => { current(); snapshot = next; for (const listener of listeners) listener(next); };
  const attach = () => {
    if (!service || unsubscribe || !listeners.size) return;
    unsubscribe = service.subscribe(value => {
      try { current(); } catch { return; }
      emit(value);
    });
  };
  const open = async () => {
    current();
    if (service) return service;
    if (!opening) {
      const operation = (async () => {
        const next = await input.open(); current();
        if (next.binding.keyId !== input.binding.keyId || next.binding.ownerHandle !== input.binding.ownerHandle) throw Error("The market belongs to another Explorer.");
        service = next;
        attach();
        emit(next.snapshot()); return next;
      })();
      opening = operation;
      void operation.finally(() => { if (opening === operation) opening = null; }).catch(() => undefined);
    }
    return opening;
  };
  const run = async <T>(action: (service: WildzMarketServiceV128) => Promise<T>) => {
    const next = await open(); current();
    const result = await action(next); current(); return result;
  };
  // Multiple panels can mount in one frame. Only share an outstanding
  // browse read on this binding. Mutating operations never share a result.
  let reading: Promise<WildzMarketSnapshotV128> | null = null;
  const mutate = <T,>(action:(next:WildzMarketServiceV128)=>Promise<T>) => {
    reading=null;
    return run(action).finally(()=>{reading=null;});
  };
  const lazy: WildzMarketServiceV128 = {
    binding: input.binding, snapshot: () => snapshot,
    subscribe(listener) {
      current(); listeners.add(listener); attach();
      return () => { listeners.delete(listener); if (!listeners.size) { unsubscribe?.(); unsubscribe = null; } };
    },
    read: async () => {
      current();
      if (!reading) {
        const operation=run(next=>next.read());
        reading=operation;
        void operation.finally(()=>{if(reading===operation)reading=null;}).catch(()=>undefined);
      }
      const result=await reading;
      current();
      return result;
    },
    readHistory: () => run(next => next.readHistory ? next.readHistory() : Promise.resolve(next.snapshot())),
    readValue: id => run(next => next.readValue ? next.readValue(id) : Promise.resolve({status:'unavailable',message:'No verified valuation is available for this card yet.'})),
    refreshGallery: async signal => {
      current();
      if (!signal.aborted) await service?.refreshGallery?.(signal);
    },
    showRevision: (prior,next) => {current();service?.showRevision?.(prior,next);},
    releaseValue: () => service?.releaseValue?.(),
    list: request => mutate(next => next.list(request)),
    cancel: id => mutate(next => next.cancel(id)),
    activateListing: id => mutate(next => next.activateListing ? next.activateListing(id) : Promise.resolve({status:'failed',message:'Reopen Market to activate this listing.'})),
    makeOffer: request => mutate(next => next.makeOffer ? next.makeOffer(request) : Promise.resolve({status:'failed',message:'Reopen Market to make an offer.'})),
    respondToOffer: (id,outcome) => mutate(next => next.respondToOffer ? next.respondToOffer(id,outcome) : Promise.resolve({status:'failed',message:'Reopen Market to respond to an offer.'})),
    previewPurchase: id => mutate(next => next.previewPurchase(id)),
    approvePurchase: id => mutate(next => next.approvePurchase(id)),
    resume: id => mutate(next => next.resume(id)),
    accept: id => mutate(next => next.accept(id)),
    receive: (context, sender) => mutate(next => next.receive(context, sender)),
  };
  return { service: lazy, opened: () => service !== null, dispose() { disposed = true; service?.releaseValue?.(); unsubscribe?.(); unsubscribe = null; listeners.clear(); } };
}

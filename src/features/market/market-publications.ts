// A confirmed local publication invalidates a display snapshot. The signal
// carries no records and cannot grant ownership. Closed panels do no work.
let publication = 0;
const listeners = new Set<() => void>();

export function marketCollectionPublished() {
  publication++;
  for (const listener of listeners) listener();
}

export const marketPublicationVersion = () => publication;

export function watchMarketCollection(
  refresh: (signal: AbortSignal) => Promise<void>,
  observed: number,
  visible: () => boolean
) {
  const controller = new AbortController();
  let running = false;
  const update = () => {
    if (!visible() || controller.signal.aborted) return;
    if (running) return;
    running = true;
    const version = publication;
    void refresh(controller.signal).catch(() => {
      // Keep the complete held snapshot. Retry on a new notification or return.
    }).finally(() => {
      running = false;
      if (version !== publication) update();
    });
  };
  listeners.add(update);
  if (observed !== publication) update();
  return {
    resume: update,
    stop() { listeners.delete(update); controller.abort(); }
  };
}

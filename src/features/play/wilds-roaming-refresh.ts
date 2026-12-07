export function wildsRoamingRefreshDelay(hasEncounters: boolean, selected: boolean, visible: boolean) {
  return !hasEncounters ? null : selected && visible ? 450 : 1_500;
}

/** Wake immediately for relevant UI or discovery changes and coalesce wakes
 * during a read. A request already in flight keeps its admission sequence. */
export function createWildsRoamingRefresh(
  refresh: () => Promise<void>,
  readDelay: () => number | null,
  clock: Pick<typeof globalThis, "setTimeout" | "clearTimeout"> = globalThis
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;
  let running = false;
  let pending = false;
  const schedule = (delay: number) => {
    if (timer !== undefined) clock.clearTimeout(timer);
    timer = clock.setTimeout(() => {
      timer = undefined;
      running = true;
      void refresh().finally(() => {
        running = false;
        if (disposed) return;
        const next = pending ? 0 : readDelay();
        pending = false;
        if (next !== null) schedule(next);
      });
    }, delay);
  };
  return {
    wake() {
      if (disposed) return;
      if (running) pending = true;
      else schedule(0);
    },
    close() {
      disposed = true;
      if (timer !== undefined) clock.clearTimeout(timer);
    }
  };
}

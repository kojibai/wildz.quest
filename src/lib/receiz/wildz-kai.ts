import { observeReceizKai, prepareReceizKai, receizKaiNow, subscribeReceizKai, type ReceizKaiObservation } from "@receiz/sdk";

/** Read-only display and preview. This does not issue a tick or start recovery. */
export function displayWildzKai() {
  return observeReceizKai().coordinate;
}

/** Game actions still use the SDK's strict reader. A counterless receipt can
 * support issuance even while its passive observation says local-projection.
 * Only the SDK can make that distinction. */
export function availableWildzKai(scope?: "local"): ReturnType<typeof receizKaiNow> | undefined {
  try { return scope === "local" ? receizKaiNow({ scope }) : receizKaiNow(); }
  catch (error) {
    if (error instanceof Error && error.message === "KAI_RECONNECT_REQUIRED") return undefined;
    throw error;
  }
}

/** The SDK owns recovery. A view joining an opening listens for the actual
 * change, including a restored local reader while transport is still pending. */
export function watchWildzKai(onPrepared?: () => void, onLocal?: () => void, alreadyRead = false) {
  let disposed = false;
  const initial = observeReceizKai();
  let status = initial.status;
  const publish = (next: ReceizKaiObservation) => {
    if (disposed || next.status === "unavailable") return;
    if (next.status === "verified-continuity") onPrepared?.();
    else if (onLocal) onLocal();
    else if (onPrepared && availableWildzKai()) onPrepared();
  };
  const unsubscribe = subscribeReceizKai(next => {
    if (next.status === status) return;
    status = next.status;
    publish(next);
  });
  const prepare = (next: ReceizKaiObservation) => {
    if (next.status === "verified-continuity" || next.refreshing) return;
    void prepareReceizKai().catch(() => { /* The SDK retains any local projection. */ });
  };
  const reconnect = () => {
    const next = observeReceizKai();
    // The SDK may already be refreshing a counterless receipt. Its held
    // reading remains usable even if the request never returns.
    if (next.status === "local-projection") publish(next);
    prepare(next);
  };
  const onVisible = () => {
    if (document.visibilityState === "visible") prepare(observeReceizKai());
  };
  if (!alreadyRead) {
    if (initial.status === "unavailable") prepare(initial);
    else publish(initial);
  }
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVisible);
  window.addEventListener?.("online", reconnect);
  return () => {
    disposed = true;
    unsubscribe();
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener?.("online", reconnect);
  };
}

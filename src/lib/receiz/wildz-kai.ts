import { prepareReceizKai, receizKaiNow } from "@receiz/sdk";

/** Synchronous presentation can use a carried projection while the SDK reopens.
 * Never manufacture a new coordinate from a save, device date or HTTP header. */
export function availableWildzKai() {
  try { return receizKaiNow(); }
  catch (error) {
    if (error instanceof Error && error.message === "KAI_RECONNECT_REQUIRED") return undefined;
    throw error;
  }
}

/** The SDK owns the verified head, counter and concurrent preparation. */
export function watchWildzKai(onPrepared?: () => void) {
  let disposed = false;
  const prepare = () => {
    void prepareReceizKai().then(() => { if (!disposed) onPrepared?.(); }, () => {
      // Keep held data visible. The next reconnect or live action retries.
    });
  };
  const onVisible = () => {
    if (document.visibilityState === "visible" && !availableWildzKai()) prepare();
  };
  prepare();
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVisible);
  window.addEventListener?.("online", prepare);
  return () => {
    disposed = true;
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener?.("online", prepare);
  };
}

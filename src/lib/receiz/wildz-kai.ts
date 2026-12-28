import { prepareReceizKai, receizKaiNow } from "@receiz/sdk";

/** Synchronous presentation can use a carried projection while the SDK reopens.
 * Never manufacture a new coordinate from a save, device date or HTTP header. */
export function availableWildzKai(scope?: "local") {
  try { return scope === "local" ? receizKaiNow({ scope }) : receizKaiNow(); }
  catch (error) {
    if (error instanceof Error && error.message === "KAI_RECONNECT_REQUIRED") return undefined;
    throw error;
  }
}

/** The SDK owns the verified head, counter and concurrent preparation. */
export function watchWildzKai(onPrepared?: () => void, onLocal?: () => void, alreadyRead = false) {
  let disposed = false;
  const prepare = () => {
    void prepareReceizKai().then(() => { if (!disposed) onPrepared?.(); }, () => {
      // The SDK can retain a verified local projection even when the
      // execution reader requires a fresh observation.
      if (!disposed && onLocal && availableWildzKai("local")) onLocal();
    });
  };
  const onVisible = () => {
    if (document.visibilityState === "visible" && !availableWildzKai()) prepare();
  };
  // The visible campaign has already sampled the SDK synchronously.
  // Preserve recovery listeners without issuing a duplicate opening tick.
  if (!alreadyRead) prepare();
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVisible);
  window.addEventListener?.("online", prepare);
  return () => {
    disposed = true;
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener?.("online", prepare);
  };
}

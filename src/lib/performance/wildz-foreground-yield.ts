/** Required startup admission releases input/rendering between short slices.
 * Waiting for an animation frame/idle slot per slice adds a display interval
 * to each history batch on mobile. A message task yields without that delay. */
export function yieldWildzForeground(): Promise<void> {
  // A browser continuation yields to input and paint, then resumes ahead
  // of ordinary work at the same priority. Avoid creating a pair of ports
  // per startup slice. A cancelled scheduler task must never strand a read.
  const scheduler = (globalThis as {scheduler?: {yield?: () => Promise<void>}}).scheduler;
  if (typeof scheduler?.yield === "function") {
    try { return scheduler.yield().catch(messageTask); }
    catch { /* A host can expose a disabled scheduling API. */ }
  }
  return messageTask();
}

function messageTask(): Promise<void> {
  return new Promise(resolve => {
    if (typeof MessageChannel !== "undefined") {
      const channel = new MessageChannel();
      channel.port1.onmessage = () => { channel.port1.close(); channel.port2.close(); resolve(); };
      channel.port2.postMessage(null);
    } else setTimeout(resolve, 0);
  });
}

"use client";

import { yieldOpeningPaint } from "../play/schedule-after-paint";
import { lazy } from "react";

// Request the first paint as the entry evaluates, so hydration and
// the existing paint opportunity can overlap on a warm offline reopen.
const entryPaint = typeof window === "undefined" ? undefined : yieldOpeningPaint(window, "entry");

// Begin the SDK's own shared preparation before the game modules execute.
// Never await a remote observation here. The shell retains its normal
// visibility/reconnection watcher, including offline local traversal.
async function loadShell() {
  if (typeof window !== "undefined") {
    // Keep entry-script evaluation and the SDK in separate frames.
    // Both modules ship in the same offline shell.
    await entryPaint;
    let start = performance.now();
    const { prepareWildzOpeningServices } = await import(/* webpackMode: "eager" */ "./wildz-opening-services");
    prepareWildzOpeningServices();
    if (performance.now() - start >= 10) {
      await yieldOpeningPaint();
      start = performance.now();
    }
    // Ownership already imports the world reducer through the Vault.
    // Split cold evaluation at that boundary. No extra network chunk,
    // reducer call or ownership read. Warm reopens share the original slice.
    await import(/* webpackMode: "eager" */ "../play/wilds-world-state");
    if (performance.now() - start >= 10) {
      await yieldOpeningPaint();
      start = performance.now();
    }
    await import(/* webpackMode: "eager" */ "../../lib/receiz/wildz-published-ownership");
    // Evaluate this existing static shell dependency in the smaller
    // ownership slice. It mounts and reads data only when opened.
    await import(/* webpackMode: "eager" */ "../market/WildzMarketSheet");
    if (performance.now() - start >= 10) await yieldOpeningPaint();
  }
  const { WildzApp } = await import(/* webpackMode: "eager" */ "./WildzApp");
  return { default: WildzApp };
}

// Use the same server-rendered opening and keep the shell in the initial
// offline bundle. Module evaluation can yield without a second download.
// On a restored document the first paint can precede hydration. Begin
// module preparation at that paint and let React join the same promise.
// Only the mounted app selects the active session and reads held state.
const preparing = typeof window === "undefined" ? undefined : loadShell();
void preparing?.catch(() => undefined);
const Shell = lazy(() => preparing ?? loadShell());

// Next already resolves the client entry lazily. Export a concrete component
// so React never receives a lazy component as the result of another lazy load.
export function WildzApp() {
  return <Shell />;
}

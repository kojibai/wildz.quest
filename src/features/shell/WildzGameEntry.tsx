"use client";

import { yieldOpeningPaint } from "../play/schedule-after-paint";
import { lazy } from "react";

// Request the first paint as the entry evaluates, so hydration and
// the existing paint opportunity can overlap on a warm offline reopen.
const entryPaint = typeof window === "undefined" ? undefined : yieldOpeningPaint();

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
    // The shell already imports this graph. Evaluate its static dependencies
    // separately on a cold load. This performs no ownership read or admission.
    await import(/* webpackMode: "eager" */ "../../lib/receiz/wildz-published-ownership");
    if (performance.now() - start >= 10) await yieldOpeningPaint();
  }
  const { WildzApp } = await import(/* webpackMode: "eager" */ "./WildzApp");
  return { default: WildzApp };
}

// Use the same server-rendered opening and keep the shell in the initial
// offline bundle. Module evaluation can yield without a second download.
const Shell = lazy(loadShell);

// Next already resolves the client entry lazily. Export a concrete component
// so React never receives a lazy component as the result of another lazy load.
export function WildzApp() {
  return <Shell />;
}

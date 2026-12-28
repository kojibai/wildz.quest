"use client";

import { defaultContinuityDatabase } from "@/lib/receiz/wildz-active-identity";
import { lazy } from "react";
import { observeReceizKai, prepareReceizKai } from "@receiz/sdk";
import { yieldWildzForeground } from "@/lib/performance/wildz-foreground-yield";

// Begin the SDK's own shared preparation before the game modules execute.
// Never await a remote observation here. The shell retains its normal
// visibility/reconnection watcher, including offline local traversal.
async function loadShell() {
  if (typeof window !== "undefined") {
    // Open the existing connection during module evaluation. Session selection
    // and all source reads still belong to the normal bootstrap operation.
    void defaultContinuityDatabase.prepare?.().catch(() => undefined);
    const kai = observeReceizKai();
    if (kai.status === "unavailable" && !kai.refreshing) void prepareReceizKai().catch(() => undefined);
    await yieldWildzForeground();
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

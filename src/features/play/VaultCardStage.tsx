"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";

// On phones the selected card starts below the entire roster. WebKit otherwise
// paints its 3D layers even while they're outside the sheet's scrollport.
export function VaultCardStage({ defer, name, children }: { defer: boolean; name: string; children: ReactNode }) {
  const slot = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(!defer || typeof IntersectionObserver === "undefined");
  useEffect(() => {
    if (ready) return;
    const target = slot.current;
    const root = target?.closest(".wilds-command-sheet-content");
    if (!defer || !target || !root) {
      setReady(true);
      return;
    }
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      setReady(true);
    }, { root, rootMargin: "112px 0px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, [defer, ready]);

  // Keep the exact scene dimensions and tab order. Once revealed, leave the
  // scene mounted so scrolling away and back preserves its turned side.
  if (ready) return children;
  return <div ref={slot} className="wilds-card-scene" role="group" aria-label={`${name} card`} tabIndex={0}
    onFocus={event => {
      const stage = event.currentTarget.parentElement;
      flushSync(() => setReady(true));
      stage?.querySelector<HTMLElement>(".wilds-card-scene")?.focus({ preventScroll: true });
    }} />;
}

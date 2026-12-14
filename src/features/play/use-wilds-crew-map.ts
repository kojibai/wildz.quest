"use client";
import { useEffect, useMemo, useState } from "react";
import { projectWildsCrewMap, type WildsCrewMapSource } from "./wilds-crew-map";

/** Sample the mutable physical bridge locally; movement does not rerender the game. */
export function useWildsCrewMap(source: WildsCrewMapSource | undefined, active: boolean) {
  const [revision, refresh] = useState(0);
  // The timer revision invalidates a snapshot of the mutable physical runtime.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const markers = useMemo(() => projectWildsCrewMap(source), [source, revision]);
  const hasMarkers = markers.length > 0;
  useEffect(() => {
    if (!active || !source) return;
    const timer = window.setInterval(() => {
      // Rows can change in place. Clear the last marker once and keep
      // checking for departures without repainting an empty map twice a second.
      if (hasMarkers || source.expeditions.size) refresh(value => value + 1);
    }, 500);
    return () => window.clearInterval(timer);
  }, [active, source, hasMarkers]);
  return markers;
}

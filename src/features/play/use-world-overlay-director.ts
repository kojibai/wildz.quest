"use client";

import { useCallback, useEffect, useReducer, useRef, useState, useSyncExternalStore } from "react";
import {recordWildzBrowserLifecycle} from "../pwa/pwa-lifecycle";
import {
  createWorldOverlayStore,
  type WorldOverlayEvent,
  type WorldOverlayOwner
} from "./world-overlay-state";

export function useWorldOverlayDirector({
  dismissSignal,
  exclusiveOwner
}: {
  dismissSignal: number;
  exclusiveOwner: WorldOverlayOwner;
}) {
  const [store] = useState(createWorldOverlayStore);
  const { reduce } = store;
  const state = useSyncExternalStore(store.subscribe, store.readStage, store.readStage);
  const [gestureCancelSignal, cancelGestures] = useReducer((signal: number) => signal + 1, 0);
  const priorDismissSignal = useRef(dismissSignal);
  const panelOwnershipRef = useRef(false);
  const exclusiveOriginRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    let priorPanel: string | null = null;
    const recordPanel = () => {
      const { exclusiveOwner, panelKey, toolsOpen, drawerSnap } = store.readControls();
      const panel = exclusiveOwner !== "none" ? exclusiveOwner
        : panelKey ?? (toolsOpen ? "tools" : drawerSnap !== "closed" ? "creature" : null);
      if (priorPanel === panel) return;
      if (priorPanel) recordWildzBrowserLifecycle({event:"panel-close"});
      if (panel) recordWildzBrowserLifecycle({event:"panel-open"});
      priorPanel = panel;
    };
    recordPanel();
    return store.subscribe(recordPanel);
  }, [store]);
  const dispatch = useCallback((event: WorldOverlayEvent) => {
    if (event.type === "panel") panelOwnershipRef.current = event.key !== null;
    else if (event.type === "dismiss" || event.type === "viewport-change" || event.type === "exclusive") panelOwnershipRef.current = false;
    reduce(event);
  }, [reduce]);
  const claimExclusiveOwner = useCallback((
    owner: Exclude<WorldOverlayOwner, "none" | "command">,
    restoreOrigin?: HTMLElement | null
  ) => {
    exclusiveOriginRef.current = restoreOrigin
      ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    panelOwnershipRef.current = true;
    cancelGestures();
    reduce({ type: "exclusive", owner });
  }, [reduce]);
  const releaseExclusiveOwner = useCallback(() => {
    panelOwnershipRef.current = false;
    reduce({ type: "exclusive", owner: "none" });
  }, [reduce]);

  const resetTransientState = useCallback((event: Extract<WorldOverlayEvent, { type: "dismiss" | "viewport-change" }>) => {
    cancelGestures();
    dispatch(event);
    if (exclusiveOwner !== "none") dispatch({ type: "exclusive", owner: exclusiveOwner });
  }, [dispatch, exclusiveOwner]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && exclusiveOwner === "none") resetTransientState({ type: "dismiss" });
    };
    const onViewportChange = () => {
      // Mobile keyboards and rotation resize the viewport. A mounted sheet
      // can reflow without dropping its focused field or releasing the world.
      if (state.panelKey && exclusiveOwner === "none") cancelGestures();
      else resetTransientState({ type: "viewport-change" });
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") resetTransientState({ type: "viewport-change" });
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onViewportChange, { passive: true });
    window.addEventListener("orientationchange", onViewportChange, { passive: true });
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onViewportChange);
      window.removeEventListener("orientationchange", onViewportChange);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [exclusiveOwner, resetTransientState, state.panelKey]);

  useEffect(() => {
    if (priorDismissSignal.current === dismissSignal) return;
    priorDismissSignal.current = dismissSignal;
    resetTransientState({ type: "dismiss" });
  }, [dismissSignal, resetTransientState]);

  useEffect(() => {
    cancelGestures();
    dispatch({ type: "exclusive", owner: exclusiveOwner });
  }, [dispatch, exclusiveOwner]);

  return { state, dispatch, gestureCancelSignal, panelOwnershipRef, exclusiveOriginRef, claimExclusiveOwner, releaseExclusiveOwner };
}

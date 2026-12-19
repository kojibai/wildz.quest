"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import {
  advanceCompanionGesture,
  cancelCompanionGesture,
  companionCommandKeyResult,
  COMPANION_HOLD_MS,
  createCompanionGesture,
  moveCompanionGesture,
  releaseCompanionGesture,
  type CompanionGestureResult,
  type CompanionGestureState
} from "./companion-command-gesture";
import { companionCarousel, type CompanionCarouselProjection } from "./companion-command-model";
import { scheduleAfterPaint } from "./schedule-after-paint";
import { playWildsHaptic } from "./wilds-haptics";
import type { WildsAudioCue } from "./wilds-audio";
import { WildsCreatureThumbnail } from "./WildsCreatureThumbnail";
import type { VaultCompanionRosterEntry } from "./vault-companion-roster";
import { canRestoreFocus } from "./focus-recovery";

export function WildsCompanionCommand({
  entries,
  carousel,
  activeEntry,
  onSelectCard,
  onRequestDrawer,
  onTrainCharacter,
  onRecoverCharacter,
  onViewInVault,
  onCommandButtonReady,
  onAudioCue,
  cancelSignal = 0
}: {
  carousel?: CompanionCarouselProjection;
  entries: readonly VaultCompanionRosterEntry[];
  activeEntry: VaultCompanionRosterEntry | null;
  onSelectCard: (assetId: string) => void;
  onRequestDrawer: (snap: "preview" | "expanded") => void;
  onTrainCharacter: (familyId: string, assetId: string) => void;
  onRecoverCharacter: () => void;
  onViewInVault: () => void;
  onCommandButtonReady?: (button: HTMLButtonElement | null) => void;
  onAudioCue?: (cue: WildsAudioCue) => void;
  cancelSignal?: number;
}) {
  const gestureRef = useRef<CompanionGestureState | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const pointerCaptureTargetRef = useRef<HTMLButtonElement | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const renderFrameRef = useRef<number | null>(null);
  const cancelLift = useRef<(() => void) | null>(null);
  const commandButtonRef = useRef<HTMLButtonElement | null>(null);
  const quickActionsRef = useRef<HTMLDivElement | null>(null);
  const [mode, setMode] = useState<CompanionGestureState["mode"]>("pending");
  const [quickActionsOpen, setQuickActionsOpen] = useState(false);
  const projection = useMemo(
    () => carousel ?? companionCarousel(entries.map((entry) => ({ id: entry.asset.id })), activeEntry?.asset.id ?? null),
    [activeEntry?.asset.id, carousel, entries]
  );
  const clearHold = () => {
    if (holdTimerRef.current !== null) window.clearTimeout(holdTimerRef.current);
    holdTimerRef.current = null;
  };

  const renderGesture = (gesture: CompanionGestureState) => {
    if (renderFrameRef.current !== null) window.cancelAnimationFrame(renderFrameRef.current);
    renderFrameRef.current = window.requestAnimationFrame(() => {
      renderFrameRef.current = null;
      setMode(gesture.mode);
    });
  };

  const releaseActivePointerCapture = () => {
    const pointerId = activePointerIdRef.current;
    const target = pointerCaptureTargetRef.current;
    if (pointerId !== null && target) {
      target.style.removeProperty("--wildz-lean");
      try {
        if (target.hasPointerCapture(pointerId)) target.releasePointerCapture(pointerId);
      } catch { /* capture is optional */ }
    }
    activePointerIdRef.current = null;
    pointerCaptureTargetRef.current = null;
  };

  useEffect(() => () => {
    clearHold();
    cancelLift.current?.();
    if (renderFrameRef.current !== null) window.cancelAnimationFrame(renderFrameRef.current);
  }, []);

  const cycle = (direction: -1 | 1) => {
    const assetId = direction === 1 ? projection.nextId : projection.previousId;
    if (!assetId || assetId === activeEntry?.asset.id) return;
    playWildsHaptic("cycle");
    onAudioCue?.("companion-detent");
    onSelectCard(assetId);
  };

  const consume = (result: CompanionGestureResult) => {
    if (renderFrameRef.current !== null) window.cancelAnimationFrame(renderFrameRef.current);
    renderFrameRef.current = null;
    if (result.kind === "open-quick-actions") {
      playWildsHaptic("drawer-open");
      onAudioCue?.(quickActionsOpen ? "companion-close" : "companion-tap");
      setQuickActionsOpen((open) => !open);
    } else if (result.kind === "open-drawer-preview") {
      setQuickActionsOpen(false);
      onRequestDrawer("preview");
      // Vibration and the first native audio node can block the same
      // frame. Keep unlock in the gesture and pair both cues at the reveal.
      cancelLift.current?.();
      cancelLift.current = scheduleAfterPaint(() => {
        cancelLift.current = null;
        if (document.hidden) return;
        playWildsHaptic("drawer-open");
        onAudioCue?.("companion-lift");
      });
    } else if (result.kind === "cycle-next") {
      cycle(1);
    } else if (result.kind === "cycle-previous") {
      cycle(-1);
    } else if (result.kind === "cancel") {
      playWildsHaptic("cancel");
    }
    setMode("pending");
  };

  const pointerPoint = (event: Pick<PointerEvent, "clientX" | "clientY">) => ({ x: event.clientX, y: event.clientY });

  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!activeEntry) return;
    if (activePointerIdRef.current !== null) {
      // A new primary touch means the previous touch sequence ended, even
      // if the OS swallowed its release. Never let a second finger take over.
      if (event.pointerId !== activePointerIdRef.current && !(event.pointerType === "touch" && event.isPrimary)) return;
      cancelAllInteractions();
    }
    event.preventDefault();
    activePointerIdRef.current = event.pointerId;
    pointerCaptureTargetRef.current = event.currentTarget;
    const gesture = createCompanionGesture(pointerPoint(event), performance.now());
    gestureRef.current = gesture;
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* capture is optional */ }
    setMode("pending");
    clearHold();
    holdTimerRef.current = window.setTimeout(() => {
      if (!gestureRef.current) return;
      const advanced = advanceCompanionGesture(gestureRef.current, performance.now());
      gestureRef.current = advanced;
      renderGesture(advanced);
    }, COMPANION_HOLD_MS);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!gestureRef.current || activePointerIdRef.current !== event.pointerId) return;
    const moved = moveCompanionGesture(gestureRef.current, pointerPoint(event), performance.now());
    const x = Math.max(-5, Math.min(5, (moved.last.x - moved.origin.x) * .1));
    const y = Math.max(-6, Math.min(2, (moved.last.y - moved.origin.y) * .1));
    event.currentTarget.style.setProperty("--wildz-lean", `${x}px ${y}px`);
    if (gestureRef.current.mode !== moved.mode) renderGesture(moved);
    gestureRef.current = moved;
    if (moved.mode !== "pending") clearHold();
  };

  const finishPointer = (event?: Pick<PointerEvent, "pointerId" | "clientX" | "clientY" | "type">) => {
    if (event && activePointerIdRef.current !== event.pointerId) return;
    const gesture = gestureRef.current;
    if (!gesture) return;
    clearHold();
    gestureRef.current = null;
    releaseActivePointerCapture();
    consume(event?.type === "pointerup"
      ? releaseCompanionGesture(gesture, pointerPoint(event), performance.now())
      : cancelCompanionGesture(gesture));
  };

  const cancelPointer = (event?: ReactPointerEvent<HTMLButtonElement>) => finishPointer(event);

  const cancelAllInteractions = () => {
    clearHold();
    if (renderFrameRef.current !== null) window.cancelAnimationFrame(renderFrameRef.current);
    renderFrameRef.current = null;
    gestureRef.current = null;
    releaseActivePointerCapture();
    setQuickActionsOpen(false);
    setMode("pending");
  };
  const handlers = useRef({ finishPointer, cancelAllInteractions });
  handlers.current = { finishPointer, cancelAllInteractions };

  useEffect(() => {
    handlers.current.cancelAllInteractions();
  }, [cancelSignal]);

  useEffect(() => {
    // Like the D-pad, own the release even if capture failed and the
    // finger lifted outside the button. Only the initiating pointer counts.
    const capture = { capture: true };
    const end = (event: PointerEvent) => handlers.current.finishPointer(event);
    const interrupt = () => handlers.current.cancelAllInteractions();
    document.addEventListener("pointerup", end, capture);
    document.addEventListener("pointercancel", end, capture);
    window.addEventListener("blur", interrupt);
    window.addEventListener("pagehide", interrupt);
    return () => {
      document.removeEventListener("pointerup", end, capture);
      document.removeEventListener("pointercancel", end, capture);
      window.removeEventListener("blur", interrupt);
      window.removeEventListener("pagehide", interrupt);
    };
  }, []);

  useEffect(() => {
    if (!quickActionsOpen) return;
    const frame = window.requestAnimationFrame(() => quickActionsRef.current?.querySelector<HTMLElement>("button")?.focus());
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setQuickActionsOpen(false);
      window.requestAnimationFrame(() => commandButtonRef.current?.focus());
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [quickActionsOpen]);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const result = companionCommandKeyResult(event.key);
    if (!result) return;
    event.preventDefault();
    if (result === "cycle-previous") cycle(-1);
    else if (result === "cycle-next") cycle(1);
    else if (result === "open-quick-actions") consume({ kind: result });
    else if (result === "open-drawer-preview") consume({ kind: result });
    else cancelPointer();
  };

  const runQuickAction = (action: () => void) => {
    setQuickActionsOpen(false);
    action();
    window.requestAnimationFrame(() => {
      if (canRestoreFocus(commandButtonRef.current)) commandButtonRef.current.focus();
    });
  };

  return <div className={`wilds-companion-command-zone mode-${mode}${quickActionsOpen ? " quick-actions-open" : ""}`}>
    {quickActionsOpen && activeEntry ? <div aria-label={`${activeEntry.name} character actions`} className="wilds-companion-quick-actions" ref={quickActionsRef} role="dialog">
      <header>
        <WildsCreatureThumbnail asset={activeEntry.asset} className="wilds-companion-quick-portrait" />
        <span><strong>{activeEntry.name}</strong><small>Lv. {activeEntry.level} · {activeEntry.xp} XP · Bond {activeEntry.bond}</small><b>{activeEntry.element} · {activeEntry.conditionLabel}</b></span>
      </header>
      <div>
        <button onClick={() => runQuickAction(() => onTrainCharacter(activeEntry.asset.manifest.familyId, activeEntry.asset.id))} type="button">Bond</button>
        <button onClick={() => runQuickAction(onRecoverCharacter)} type="button">Recover</button>
        <button onClick={() => runQuickAction(onViewInVault)} type="button">View in Vault</button>
      </div>
    </div> : null}
    <button
      aria-expanded={quickActionsOpen}
      aria-label={activeEntry ? `${activeEntry.name}. Open character actions. Swipe sideways to change character, flick up for Slate, or hold for character actions.` : "No selectable creature in this Vault."}
      className="wilds-companion-command"
      style={activeEntry ? { "--companion-light": activeEntry.asset.manifest.variant.traits.palette.glow } as CSSProperties : undefined}
      disabled={!activeEntry}
      onKeyDown={onKeyDown}
      onLostPointerCapture={cancelPointer}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      ref={(button) => {
        commandButtonRef.current = button;
        onCommandButtonReady?.(button);
      }}
      type="button"
    >
      {activeEntry ? <>
        <WildsCreatureThumbnail asset={activeEntry.asset} className="wilds-companion-active-portrait" />
        <strong className="wilds-companion-real-name">{activeEntry.name}</strong>
        <small>{projection.position}/{projection.total}</small>
      </> : <span className="wilds-companion-empty-copy">No selectable creature in this Vault.</span>}
    </button>
  </div>;
}

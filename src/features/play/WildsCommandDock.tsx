"use client";

import { useCallback, useEffect, useLayoutEffect, useId, useMemo, useRef, type ReactNode } from "react";
import { presentSheetDrag } from "./wilds-sheet-drag";
import { createPortal } from "react-dom";
import { Icons } from "@/components/icons";
import type { WorldOverlayOwner } from "./world-overlay-state";
import { canRestoreFocus } from "./focus-recovery";

export type WildsCommandKey = "crew" | "journal" | "commandCenter" | "mission" | "fieldGuide" | "satchel" | "construction" | "deck" | "vault";

export type WildsCommandItem = {
  key: WildsCommandKey;
  label: string;
  icon: ReactNode;
  badge?: string | number;
  status?: string;
  dockVisible?: boolean;
  renderContent: () => ReactNode;
};

const WORLD_TOOLS_SWIPE_UP_PX = 44;
const WORLD_TOOLS_SWIPE_AXIS_RATIO = 1.15;
const COMMAND_BUTTON_SWIPE_UP_PX = 24;

export function isWildsWorldToolsSwipeUp(
  origin: Readonly<{ x: number; y: number }>,
  current: Readonly<{ x: number; y: number }>
) {
  const dx = current.x - origin.x;
  const dy = current.y - origin.y;
  return dy <= -WORLD_TOOLS_SWIPE_UP_PX && Math.abs(dy) >= Math.abs(dx) * WORLD_TOOLS_SWIPE_AXIS_RATIO;
}

export function isWildsWorldToolsSwipeDown(
  origin: Readonly<{ x: number; y: number }>,
  current: Readonly<{ x: number; y: number }>
) {
  const dx = current.x - origin.x;
  const dy = current.y - origin.y;
  return dy >= WORLD_TOOLS_SWIPE_UP_PX && Math.abs(dy) >= Math.abs(dx) * WORLD_TOOLS_SWIPE_AXIS_RATIO;
}

export function isWildsCommandButtonSwipeUp(
  origin: Readonly<{ x: number; y: number }>,
  current: Readonly<{ x: number; y: number }>
) {
  const dx = current.x - origin.x;
  const dy = current.y - origin.y;
  return dy <= -COMMAND_BUTTON_SWIPE_UP_PX && Math.abs(dy) >= Math.abs(dx) * WORLD_TOOLS_SWIPE_AXIS_RATIO;
}

export function WildsCommandDock({ items, toolsOpen, panelKey, onToolsOpenChange, onPanelKeyChange, commandOrigin, dismissSignal = 0, exclusiveOwner }: {
  items: readonly WildsCommandItem[];
  toolsOpen: boolean;
  panelKey: WildsCommandKey | null;
  onToolsOpenChange: (open: boolean) => void;
  onPanelKeyChange: (key: WildsCommandKey | null) => void;
  commandOrigin?: React.MutableRefObject<HTMLElement | null>;
  dismissSignal?: number;
  exclusiveOwner: WorldOverlayOwner;
}) {
  const brandId = useId();
  const toolsTriggerRef = useRef<HTMLButtonElement | null>(null);
  const sheetRef = useRef<HTMLElement | null>(null);
  const localOrigin = useRef<HTMLElement | null>(null);
  const originTriggerRef = commandOrigin ?? localOrigin;
  const focusFrameRef = useRef<number | null>(null);
  const toolsGestureRef = useRef<Readonly<{ pointerId: number; x: number; y: number; committed: boolean }> | null>(null);
  const commandGestureRef = useRef<Readonly<{ key: WildsCommandKey; pointerId: number; x: number; y: number; committed: boolean }> | null>(null);
  const suppressToolsClickRef = useRef(false);
  const dragStartRef = useRef<{ id: number; y: number } | null>(null);
  const dragDistanceRef = useRef(0);
  const priorDismissSignal = useRef(dismissSignal);
  const priorActiveKey = useRef<WildsCommandKey | null>(panelKey);
  const activeKey = panelKey;
  const activeItem = items.find((item) => item.key === activeKey) ?? null;
  const requestedItem = activeItem?.key;
  const activeContent = useMemo(() => activeItem?.renderContent(), [activeItem]);

  const openCommandItem = useCallback((key: WildsCommandKey) => {
    originTriggerRef.current = toolsTriggerRef.current;
    onToolsOpenChange(false);
    onPanelKeyChange(key);
  }, [onPanelKeyChange, onToolsOpenChange, originTriggerRef]);

  const commitCommandGesture = useCallback((key: WildsCommandKey, pointerId: number, x: number, y: number) => {
    const gesture = commandGestureRef.current;
    if (!gesture || gesture.key !== key || gesture.pointerId !== pointerId || gesture.committed) return false;
    if (!isWildsCommandButtonSwipeUp(gesture, { x, y })) return false;
    commandGestureRef.current = { ...gesture, committed: true };
    openCommandItem(key);
    return true;
  }, [openCommandItem]);

  const resetCommandGesture = useCallback((target?: HTMLButtonElement, pointerId?: number) => {
    commandGestureRef.current = null;
    if (target && pointerId !== undefined) {
      try { if (target.hasPointerCapture(pointerId)) target.releasePointerCapture(pointerId); } catch { /* capture is optional */ }
    }
  }, []);

  const resetToolsGesture = useCallback((target?: HTMLButtonElement, pointerId?: number) => {
    toolsGestureRef.current = null;
    if (target && pointerId !== undefined) {
      try { if (target.hasPointerCapture(pointerId)) target.releasePointerCapture(pointerId); } catch { /* capture is optional */ }
    }
  }, []);

  const commitToolsGesture = useCallback((pointerId: number, x: number, y: number) => {
    const gesture = toolsGestureRef.current;
    if (!gesture || gesture.pointerId !== pointerId || gesture.committed) return false;
    const point = { x, y };
    const next = isWildsWorldToolsSwipeUp(gesture, point)
      ? true
      : isWildsWorldToolsSwipeDown(gesture, point)
        ? false
        : null;
    if (next === null || next === toolsOpen) return false;
    toolsGestureRef.current = { ...gesture, committed: true };
    suppressToolsClickRef.current = true;
    originTriggerRef.current = toolsTriggerRef.current;
    onToolsOpenChange(next);
    return true;
  }, [onToolsOpenChange, toolsOpen, originTriggerRef]);

  const restoreOriginFocus = useCallback(() => {
    if (focusFrameRef.current !== null) window.cancelAnimationFrame(focusFrameRef.current);
    focusFrameRef.current = window.requestAnimationFrame(() => {
      focusFrameRef.current = null;
      const origin = originTriggerRef.current;
      if (exclusiveOwner === "none" && canRestoreFocus(origin)) origin.focus();
    });
  }, [exclusiveOwner,originTriggerRef]);

  useEffect(() => () => {
    if (focusFrameRef.current !== null) window.cancelAnimationFrame(focusFrameRef.current);
  }, []);

  const close = useCallback(() => {
    onPanelKeyChange(null);
    dragStartRef.current = null;
    dragDistanceRef.current = 0;
    presentSheetDrag(sheetRef.current, 0);
  }, [onPanelKeyChange]);

  const resetDrag = () => {
    dragStartRef.current = null;
    dragDistanceRef.current = 0;
    presentSheetDrag(sheetRef.current, 0);
  };

  const releaseDrag = (target: HTMLButtonElement, pointerId: number) => {
    if (dragStartRef.current?.id !== pointerId) return;
    const shouldClose = dragDistanceRef.current > 72;
    resetDrag();
    if (target.hasPointerCapture?.(pointerId)) target.releasePointerCapture(pointerId);
    if (shouldClose) close();
  };

  useEffect(() => {
    if (priorActiveKey.current && !activeKey) restoreOriginFocus();
    priorActiveKey.current = activeKey;
  }, [activeKey, restoreOriginFocus]);

  useEffect(() => {
    if (priorDismissSignal.current === dismissSignal) return;
    priorDismissSignal.current = dismissSignal;
    if (activeKey) close();
  }, [activeKey, close, dismissSignal]);

  useLayoutEffect(() => {
    if (!activeKey) return;
    if (!requestedItem) {
      // A command may disappear when permissions or the active crew change.
      // Release the overlay so the close transition restores valid focus.
      close();
      return;
    }
    const previousOverflow = document.body.style.overflow;
    document.documentElement.classList.add("wilds-command-open");
    document.body.classList.add("wilds-command-open");
    document.body.style.overflow = "hidden";
    // The Vault contains nested grids. Read its first layout notification
    // before paint instead of forcing layout inside the tap handler. Keep
    // focus if a user has already interacted with a control in this sheet.
    const sheet = sheetRef.current;
    let observer: ResizeObserver | undefined;
    const focusClose = () => {
      observer?.disconnect();
      if (sheet && sheetRef.current === sheet && !sheet.contains(document.activeElement)) {
        sheet.querySelector<HTMLButtonElement>(".wilds-command-close")?.focus({ preventScroll: true });
      }
    };
    if (sheet && activeKey === "vault" && typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(focusClose);
      observer.observe(sheet);
    } else focusClose();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close();
        return;
      }
      if (event.key === "Tab") {
        const focusable = Array.from(sheetRef.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), select:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
        ) ?? []);
        if (!focusable.length) return;
        const first = focusable[0]!;
        const last = focusable[focusable.length - 1]!;
        if (event.shiftKey && (document.activeElement === first || !sheetRef.current?.contains(document.activeElement))) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && (document.activeElement === last || !sheetRef.current?.contains(document.activeElement))) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    const containFocus = (event: FocusEvent) => {
      if (event.target instanceof Node && !sheetRef.current?.contains(event.target)) {
        sheetRef.current?.querySelector<HTMLElement>("[autofocus], button:not([disabled])")?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("focusin", containFocus);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      observer?.disconnect();
      document.removeEventListener("focusin", containFocus);
      document.body.style.overflow = previousOverflow;
      document.documentElement.classList.remove("wilds-command-open");
      document.body.classList.remove("wilds-command-open");
    };
  }, [activeKey, close, requestedItem]);

  return (
    <section className="wilds-command-system" aria-label="Wilds command center">
      <button
        aria-controls="wilds-world-tools-fan"
        aria-expanded={toolsOpen}
        aria-hidden={activeItem ? true : undefined}
        aria-label="Open world tools"
        className="wilds-world-tools-trigger"
        disabled={Boolean(activeItem)}
        onClick={() => {
          if (suppressToolsClickRef.current) {
            suppressToolsClickRef.current = false;
            return;
          }
          originTriggerRef.current = toolsTriggerRef.current;
          onToolsOpenChange(!toolsOpen);
        }}
        onLostPointerCapture={(event) => {
          if (!toolsGestureRef.current) return;
          resetToolsGesture(event.currentTarget, event.pointerId);
          suppressToolsClickRef.current = false;
        }}
        onPointerCancel={(event) => {
          resetToolsGesture(event.currentTarget, event.pointerId);
          suppressToolsClickRef.current = false;
        }}
        onPointerDown={(event) => {
          if (toolsGestureRef.current) return;
          toolsGestureRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, committed: false };
          try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* capture is optional */ }
        }}
        onPointerMove={(event) => { commitToolsGesture(event.pointerId, event.clientX, event.clientY); }}
        onPointerUp={(event) => {
          commitToolsGesture(event.pointerId, event.clientX, event.clientY);
          resetToolsGesture(event.currentTarget, event.pointerId);
          if (suppressToolsClickRef.current) {
            window.setTimeout(() => { suppressToolsClickRef.current = false; }, 0);
          }
        }}
        ref={toolsTriggerRef}
        title="World tools · tap or swipe up"
        type="button"
      >
        <svg aria-hidden="true" className="wilds-world-tools-mark" focusable="false" viewBox="8 14 48 42">
          <defs>
            <linearGradient id={`${brandId}-trail`} x1="14" y1="18" x2="48" y2="47" gradientUnits="userSpaceOnUse">
              <stop stopColor="#B8FF6A" />
              <stop offset="0.55" stopColor="#5EE59B" />
              <stop offset="1" stopColor="#23B77C" />
            </linearGradient>
            <radialGradient id={`${brandId}-seed`}>
              <stop stopColor="#FFF5A8" stopOpacity="0.45" />
              <stop offset="1" stopColor="#5EE59B" stopOpacity="0" />
            </radialGradient>
          </defs>
          <path d="M11 18 22.5 47 32 33.5 41.5 47 53 18 42 30.5 32 18.5 22 30.5Z" fill={`url(#${brandId}-trail)`} stroke="#DFFFAE" strokeOpacity="0.28" strokeWidth="0.6" />
          <circle cx="32" cy="45.5" r="10" fill={`url(#${brandId}-seed)`} />
          <path d="M32 39.5c1.2 3.1 3.3 5.2 6.5 6.4-3.2 1.1-5.3 3.3-6.5 6.5-1.1-3.2-3.3-5.4-6.5-6.5 3.2-1.2 5.4-3.3 6.5-6.4Z" fill="#FFF3BC" />
        </svg>
      </button>

      {toolsOpen ? (
        <div className="wilds-world-tools-fan" id="wilds-world-tools-fan">
          <nav className="wilds-command-dock" aria-label="Game panels">
            {items.filter((item) => item.dockVisible !== false).map((item) => {
              const active = activeKey === item.key;
              const controls = `wilds-command-sheet-${item.key}`;
              return (
                <button
                  aria-controls={controls}
                  aria-expanded={active}
                  aria-label={`${item.label}${item.badge === undefined ? "" : ` · ${item.badge}`}`}
                  aria-pressed={active}
                  className="wilds-command-button"
                  key={item.key}
                  onClick={() => { openCommandItem(item.key); }}
                  onLostPointerCapture={(event) => {
                    if (commandGestureRef.current?.pointerId === event.pointerId) resetCommandGesture();
                  }}
                  onPointerCancel={(event) => { resetCommandGesture(event.currentTarget, event.pointerId); }}
                  onPointerDown={(event) => {
                    if (event.button !== 0 || commandGestureRef.current) return;
                    commandGestureRef.current = { key: item.key, pointerId: event.pointerId, x: event.clientX, y: event.clientY, committed: false };
                    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* capture is optional */ }
                  }}
                  onPointerMove={(event) => { commitCommandGesture(item.key, event.pointerId, event.clientX, event.clientY); }}
                  onPointerUp={(event) => {
                    commitCommandGesture(item.key, event.pointerId, event.clientX, event.clientY);
                    resetCommandGesture(event.currentTarget, event.pointerId);
                  }}
                  title={item.label}
                  type="button"
                >
                  <span className="wilds-command-icon" aria-hidden="true">
                    {item.icon}
                    {item.badge === undefined ? null : <b className="wilds-command-badge">{item.badge}</b>}
                  </span>
                  <span className="wilds-command-name" aria-hidden="true">
                    {({fieldGuide:"Guide",satchel:"Satchel",deck:"Trail Pack",vault:"Vault",journal:"Journal"} as Partial<Record<WildsCommandKey,string>>)[item.key] ?? item.label}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>
      ) : null}

      {activeItem && typeof document !== "undefined" ? createPortal((
        <div
          className="wilds-command-overlay"
          onPointerCancel={(event) => event.stopPropagation()}
          onPointerDown={(event) => event.stopPropagation()}
          onPointerMove={(event) => event.stopPropagation()}
          onPointerUp={(event) => event.stopPropagation()}
        >
          <button tabIndex={-1} className="wilds-command-backdrop" aria-label={`Close ${activeItem.label}`} onClick={close} type="button" />
          <section
            aria-labelledby={`wilds-command-title-${activeItem.key}`}
            aria-modal="true"
            className={`wilds-command-sheet wilds-command-sheet-${activeItem.key}`}
            id={`wilds-command-sheet-${activeItem.key}`}
            role="dialog"
            ref={sheetRef}
          >
            <div className="wilds-command-sheet-chrome">
              <button
                aria-label={`Drag down to close ${activeItem.label}`}
                className="wilds-command-handle"
                onLostPointerCapture={event => { if (event.pointerId === dragStartRef.current?.id) resetDrag(); }}
                onPointerCancel={event => { if (event.pointerId === dragStartRef.current?.id) resetDrag(); }}
                onPointerDown={(event) => {
                  if (dragStartRef.current || event.button !== 0) return;
                  dragStartRef.current = { id: event.pointerId, y: event.clientY };
                  dragDistanceRef.current = 0;
                  event.currentTarget.setPointerCapture(event.pointerId);
                }}
                onPointerMove={(event) => {
                  if (dragStartRef.current?.id !== event.pointerId) return;
                  const distance = Math.max(0, event.clientY - dragStartRef.current.y);
                  dragDistanceRef.current = distance;
                  presentSheetDrag(sheetRef.current, distance);
                }}
                onPointerUp={(event) => releaseDrag(event.currentTarget, event.pointerId)}
                type="button"
              >
                <span aria-hidden="true" />
              </button>
              <header className="wilds-command-sheet-header">
                <span className="wilds-command-sheet-icon" aria-hidden="true">{activeItem.icon}</span>
                <span><h3 id={`wilds-command-title-${activeItem.key}`}>{activeItem.label}</h3>{activeItem.status ? <small className="wilds-command-sheet-status">{activeItem.status}</small> : null}</span>
                <button aria-label={`Close ${activeItem.label}`} className="wilds-command-close" onClick={close} type="button">
                  <Icons.close aria-hidden="true" size={18} />
                </button>
              </header>
            </div>
            <div className="wilds-command-sheet-content">{activeContent}</div>
          </section>
        </div>
      ), document.body) : null}
    </section>
  );
}

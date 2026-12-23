"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type UIEvent } from "react";
import { Icons } from "@/components/icons";
import { sortWildzCards, type WildzCardSort } from "./card-sort";
import {
  creatureBookWindow,
  creatureDrawerMetrics,
  creatureRailOffsetForIndex,
  creatureRailOpeningWindow,
  creatureRailRenderWindow,
  creatureRailSlots,
  creatureRailWindow,
  drawerHapticPattern,
  settleCreatureDrawer,
  type CreatureDrawerSnap
} from "./creature-drawer";
import { creatureForm } from "./creature-catalog";
import type { PortableCardAsset } from "./portable-card";
import type { WildsAudioCue } from "./wilds-audio";
import type { VaultCompanionRosterEntry } from "./vault-companion-roster";
import { WildsVerifiedBadge } from "./WildsVerifiedBadge";
import { playHapticPattern } from "./wilds-haptics";
import { WildsCreatureThumbnail } from "./WildsCreatureThumbnail";

const RAIL_CARD_WIDTH = 184;
const RAIL_CARD_GAP = 8;
const RAIL_END_GUTTER = 40;

function useStableEvent<Arguments extends unknown[]>(handler: (...args: Arguments) => void) {
  const handlerRef = useRef(handler);
  useEffect(() => {
    handlerRef.current = handler;
  }, [handler]);
  return useCallback((...args: Arguments) => handlerRef.current(...args), []);
}

const CreatureChoice = memo(function CreatureChoice({
  asset,
  readEntry,
  selectAndClose,
  register
}: {
  asset: PortableCardAsset;
  readEntry: (asset: PortableCardAsset) => VaultCompanionRosterEntry | undefined;
  selectAndClose: (assetId: string) => void;
  register: (id: string, element: HTMLButtonElement | null) => void;
}) {
  const entry = useMemo(() => readEntry(asset), [readEntry, asset]);
  if (!entry) return null;
  return <button
      aria-label={`${entry.name}, level ${entry.level}, ${entry.xp} XP, bond ${entry.bond}, ${entry.conditionLabel}${entry.active ? ", active" : ""}${entry.newlyCaptured ? ", new" : ""}`}
      aria-pressed={entry.active}
      className="wildz-creature-choice"
      onClick={() => selectAndClose(entry.asset.id)}
      ref={node => register(asset.id, node)}
      type="button"
    >
      <WildsCreatureThumbnail asset={entry.asset} className="wildz-slate-creature-art" />
      <span className="wildz-creature-choice-copy">
        <span className="wildz-creature-choice-kicker"><b>Lv. {entry.level}</b><i>{entry.xp} XP</i></span>
        <strong className="wilds-creature-name"><span>{entry.name}</span><WildsVerifiedBadge /></strong>
        <span aria-valuemax={100} aria-valuemin={0} aria-valuenow={entry.xp % 100} className="wildz-creature-xp-meter" role="progressbar"><i style={{ width: `${entry.xp % 100}%` }} /></span>
        <em>{entry.element} · {entry.species}</em>
        <span className="wildz-creature-stat-row"><b>Bond {entry.bond}</b><b>{entry.conditionLabel}</b></span>
      </span>
      {entry.newlyCaptured ? <span className="wildz-creature-new">New</span> : null}
      {entry.active ? <span className="wildz-creature-choice-active">Active</span> : null}
    </button>;
});

export const WildzCreatureDrawer = memo(function WildzCreatureDrawer({
  entries,
  members,
  projectMember,
  onAudioCue,
  cardOrder,
  onCardOrderChange,
  onSelectCard,
  snap,
  onSnapChange
}: {
  entries: readonly VaultCompanionRosterEntry[];
  members?: readonly PortableCardAsset[];
  projectMember?: (asset: PortableCardAsset) => VaultCompanionRosterEntry | undefined;
  onAudioCue?: (cue: WildsAudioCue) => void;
  cardOrder: WildzCardSort;
  onCardOrderChange: (order: WildzCardSort) => void;
  onSelectCard: (assetId: string) => void;
  snap: CreatureDrawerSnap;
  onSnapChange: (snap: CreatureDrawerSnap) => void;
}) {
  const [viewport, setViewport] = useState(() => typeof window === "undefined"
    ? { width: 390, height: 844 } : { width: window.innerWidth, height: window.innerHeight });
  const [showAffordanceSweep, setShowAffordanceSweep] = useState(false);
  const [scrollRange, setRange] = useState({ start: 0, end: 8 });
  const [bookPage, setBookPage] = useState(0);
  const drawerRef = useRef<HTMLElement>(null);
  const entryButtonRefs = useRef(new Map<string, HTMLButtonElement>());
  const entryFocusFrameRef = useRef<number | null>(null);
  const pendingFocusAssetIdRef = useRef<string | null>(null);
  const previousSnapRef = useRef<CreatureDrawerSnap>(snap);
  const bookRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const railFrameRef = useRef<number | null>(null);
  const dragHeight = useRef<number | null>(null);
  const drag = useRef<{ startY: number; startHeight: number; lastY: number; lastAt: number; velocityY: number; moved: boolean } | null>(null);
  const suppressHandleClick = useRef(false);
  const metrics = useMemo(() => creatureDrawerMetrics(viewport.height), [viewport.height]);
  const height = metrics[snap];
  const mode = snap;
  const drawerOpen = mode !== "closed";
  // Keep just one sort for this exact membership and order. Closed drawers
  // never sort, and opening again or changing leader reuses the same order.
  // Cache data only. A lazy callback here can retain the entire previous
  // drawer render through the selection handlers on each card change.
  const order = useMemo(() => ({
    members, cardOrder, sorted: undefined as PortableCardAsset[] | undefined
  }), [members, cardOrder]);
  const sortedEntries = useMemo(() => {
    if (!drawerOpen) return [];
    if (!order.members) return sortWildzCards(entries.map((entry) => entry.asset), order.cardOrder);
    return order.sorted ??= sortWildzCards(order.members, order.cardOrder);
  }, [drawerOpen, entries, order]);
  const readEntry = useMemo(() => {
    if (projectMember) return projectMember;
    const byId = new Map(entries.map(entry => [entry.asset.id, entry]));
    return (asset: PortableCardAsset) => byId.get(asset.id);
  }, [entries, projectMember]);
  const activeEntry = entries.find((entry) => entry.active) ?? null;
  const activeId = activeEntry?.asset.id;
  const activeIndex = useMemo(() => {
    const activeIndex = sortedEntries.findIndex(asset => asset.id === activeId);
    return activeIndex;
  }, [sortedEntries, activeId]);
  const opening = drawerOpen && previousSnapRef.current === "closed";
  const bookWindow = useMemo(() => creatureBookWindow(sortedEntries, bookPage, 1), [bookPage, sortedEntries]);
  const lastCount = sortedEntries.length % bookWindow.pageSize || bookWindow.pageSize;
  const activeWindowRange = useMemo(() => creatureRailOpeningWindow(
    sortedEntries.length, activeIndex, viewport.width, RAIL_CARD_WIDTH + RAIL_CARD_GAP
  ), [activeIndex, sortedEntries.length, viewport.width]);
  const range = opening ? activeWindowRange : scrollRange;
  const activeForm = activeEntry ? creatureForm(activeEntry.asset.manifest.formId) : null;
  const changeCardOrder = useStableEvent(onCardOrderChange);
  const selectCard = useStableEvent(onSelectCard);
  const selectAndClose = useCallback((assetId: string) => {
    playHapticPattern([9]);
    onAudioCue?.("companion-choose");
    selectCard(assetId);
    onSnapChange("closed");
  }, [onSnapChange, selectCard, onAudioCue]);

  const registerEntryButton = useCallback((assetId: string, element: HTMLButtonElement | null) => {
    if (element) entryButtonRefs.current.set(assetId, element);
    else entryButtonRefs.current.delete(assetId);
  }, []);

  useEffect(() => {
    const closeForViewportChange = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight });
      if (snap !== "closed") onSnapChange("closed");
    };
    window.addEventListener("resize", closeForViewportChange, { passive: true });
    window.addEventListener("orientationchange", closeForViewportChange);
    return () => {
      window.removeEventListener("resize", closeForViewportChange);
      window.removeEventListener("orientationchange", closeForViewportChange);
    };
  }, [onSnapChange, snap]);

  useEffect(() => {
    if (snap === "closed") return;
    const key = "wildz:drawer-affordance-seen:v1";
    if (window.localStorage.getItem(key)) return;
    setShowAffordanceSweep(true);
    window.localStorage.setItem(key, "seen");
    const timer = window.setTimeout(() => setShowAffordanceSweep(false), 1_450);
    return () => window.clearTimeout(timer);
  }, [snap]);

  useEffect(() => {
    if (drawerOpen) return;
    setRange({ start: 0, end: 8 });
    setBookPage(0);
  }, [drawerOpen]);

  useEffect(() => () => {
    if (railFrameRef.current !== null) window.cancelAnimationFrame(railFrameRef.current);
    if (entryFocusFrameRef.current !== null) window.cancelAnimationFrame(entryFocusFrameRef.current);
  }, []);

  useLayoutEffect(() => {
    const opened = previousSnapRef.current === "closed" && snap !== "closed";
    previousSnapRef.current = snap;
    if (snap === "closed") {
      pendingFocusAssetIdRef.current = null;
      return;
    }
    if (opened) pendingFocusAssetIdRef.current = activeId ?? sortedEntries[0]?.id ?? null;
    if (railRef.current && (!opened || activeIndex > 0)) {
      railRef.current.scrollLeft = creatureRailOffsetForIndex(activeIndex, RAIL_CARD_WIDTH, RAIL_CARD_GAP);
    }
    setRange(activeWindowRange);
    if (activeIndex >= 0) setBookPage(Math.floor(activeIndex / bookWindow.pageSize));
  }, [activeId, activeIndex, activeWindowRange, bookWindow.pageSize, snap, sortedEntries]);

  useEffect(() => {
    const assetId = pendingFocusAssetIdRef.current;
    if (!assetId || snap === "closed") return;
    entryFocusFrameRef.current = window.requestAnimationFrame(() => {
      entryFocusFrameRef.current = null;
      const target = entryButtonRefs.current.get(assetId);
      if (!target) return;
      target.focus({ preventScroll: true });
      pendingFocusAssetIdRef.current = null;
    });
    return () => {
      if (entryFocusFrameRef.current !== null) window.cancelAnimationFrame(entryFocusFrameRef.current);
      entryFocusFrameRef.current = null;
    };
  }, [activeIndex, bookPage, range, snap, sortedEntries]);

  useEffect(() => {
    if (snap === "closed") return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      onSnapChange("closed");
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      if (entryFocusFrameRef.current !== null) window.cancelAnimationFrame(entryFocusFrameRef.current);
      entryFocusFrameRef.current = null;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [onSnapChange, snap]);

  useEffect(() => {
    if (snap !== "expanded") return;
    const focusables = () => Array.from(drawerRef.current?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), select:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
    ) ?? []);
    const containFocus = (event: FocusEvent) => {
      if (event.target instanceof Node && !drawerRef.current?.contains(event.target)) focusables()[0]?.focus();
    };
    const trapFocus = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const items = focusables();
      if (!items.length) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("focusin", containFocus);
    window.addEventListener("keydown", trapFocus);
    return () => {
      document.removeEventListener("focusin", containFocus);
      window.removeEventListener("keydown", trapFocus);
    };
  }, [snap]);

  // Align the active spread before paint. Its rows may be taller than the
  // visible viewport, so use the actual sheet height for paging.
  useLayoutEffect(() => {
    const book = bookRef.current;
    if (!book) return;
    const page = Math.floor(Math.max(0, activeIndex) / bookWindow.pageSize);
    const height = book.firstElementChild?.getBoundingClientRect().height;
    if (height) {
      // Reveal the lower rows too when the expanded sheet exceeds the screen.
      const lowerHalf = activeIndex % bookWindow.pageSize >= bookWindow.pageSize / 2;
      book.scrollTop = page * height + (lowerHalf ? height / 2 : 0);
    }
  }, [snap, cardOrder, activeIndex, bookWindow.pageSize]);

  const commitSnap = useCallback((next: CreatureDrawerSnap) => {
    const pattern = drawerHapticPattern(snap, next);
    if (pattern.length) {
      playHapticPattern(pattern);
      onAudioCue?.(metrics[next] > metrics[snap] ? "companion-lift" : "companion-close");
    }
    onSnapChange(next);
  }, [onSnapChange, snap, metrics, onAudioCue]);

  const finishDrag = (target: HTMLElement, pointerId: number) => {
    const gesture = drag.current;
    drag.current = null;
    drawerRef.current?.classList.remove("is-dragging");
    if (target.hasPointerCapture?.(pointerId)) target.releasePointerCapture(pointerId);
    if (!gesture) return;
    const next = settleCreatureDrawer(dragHeight.current ?? gesture.startHeight, gesture.velocityY, metrics);
    dragHeight.current = null;
    drawerRef.current?.style.setProperty("--wildz-drawer-height", `${metrics[next]}px`);
    commitSnap(next);
    suppressHandleClick.current = gesture.moved;
  };

  const cancelDrag = () => {
    if (!drag.current) return;
    drag.current = null;
    dragHeight.current = null;
    drawerRef.current?.classList.remove("is-dragging");
    drawerRef.current?.style.setProperty("--wildz-drawer-height", `${metrics[snap]}px`);
  };

  const cancelAndClose = () => {
    cancelDrag();
    if (snap !== "closed") onSnapChange("closed");
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const now = performance.now();
    drag.current = {
      startY: event.clientY,
      startHeight: metrics[snap],
      lastY: event.clientY,
      lastAt: now,
      velocityY: 0,
      moved: false
    };
    dragHeight.current = metrics[snap];
    drawerRef.current?.classList.add("is-dragging");
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* capture is optional */ }
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const gesture = drag.current;
    if (!gesture) return;
    const now = performance.now();
    const elapsed = Math.max(1, now - gesture.lastAt);
    const nextHeight = Math.max(metrics.closed, Math.min(metrics.expanded, gesture.startHeight + gesture.startY - event.clientY));
    gesture.velocityY = (event.clientY - gesture.lastY) / elapsed;
    gesture.lastY = event.clientY;
    gesture.lastAt = now;
    gesture.moved ||= Math.abs(event.clientY - gesture.startY) > 6;
    dragHeight.current = nextHeight;
    drawerRef.current?.style.setProperty("--wildz-drawer-height", `${nextHeight}px`);
  };

  const updateVirtualRange = (event: UIEvent<HTMLDivElement>) => {
    const target = event.currentTarget;
    if (mode === "preview" && railFrameRef.current === null) {
      railFrameRef.current = window.requestAnimationFrame(() => {
        railFrameRef.current = null;
        if (!target.isConnected) return;
        const next = creatureRailRenderWindow(sortedEntries.length, target.scrollLeft, target.clientWidth, RAIL_CARD_WIDTH, RAIL_CARD_GAP, 2);
        setRange((previous) => previous.start === next.start && previous.end === next.end ? previous : next);
      });
    }
  };

  const longRail = mode === "preview" && sortedEntries.length > 128;
  const renderChoiceShell = (asset: PortableCardAsset, logicalIndex: number, renderContent = true) => <article
    aria-hidden={renderContent ? undefined : true}
    aria-posinset={logicalIndex + 1}
    aria-setsize={sortedEntries.length}
    className="wildz-creature-choice-shell"
    style={longRail ? { position: "absolute", insetBlock: 0, left: creatureRailOffsetForIndex(logicalIndex, RAIL_CARD_WIDTH, RAIL_CARD_GAP) } : undefined}
    data-wildz-card-id={asset.id}
    key={asset.id}
    role="listitem"
  >
    {renderContent ? <CreatureChoice asset={asset} readEntry={readEntry} register={registerEntryButton} selectAndClose={selectAndClose} /> : null}
  </article>;

  const railSlots = mode !== "preview" ? [] : longRail
    ? creatureRailWindow(sortedEntries, range.start, range.end, activeIndex)
    : creatureRailSlots(sortedEntries, range.start, range.end, activeIndex);

  return <section
    aria-label="Active creature selector"
    className={`wildz-creature-drawer mode-${mode} ${mode === "closed" ? "is-closed" : ""}`}
    ref={drawerRef}
    style={{
      "--wildz-drawer-height": `${height}px`,
      "--wildz-drawer-creature": activeForm?.palette.accent ?? "#78dda1"
    } as CSSProperties}
  >
    {mode !== "closed" ? <button
      aria-controls="wildz-creature-drawer-content"
      aria-expanded={true}
      aria-label={mode === "preview" ? "Expand creature selector" : "Close creature selector"}
      className={`wildz-creature-drawer-handle ${showAffordanceSweep ? "show-affordance-sweep" : ""}`}
      onClick={() => {
        if (suppressHandleClick.current) {
          suppressHandleClick.current = false;
          return;
        }
        commitSnap(snap === "preview" ? "expanded" : "closed");
      }}
      onLostPointerCapture={cancelDrag}
      onPointerCancel={cancelAndClose}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(event) => finishDrag(event.currentTarget, event.pointerId)}
      type="button"
    >
      <span aria-hidden="true" className="wildz-creature-drawer-peek" />
      <span aria-hidden="true" className="wildz-creature-drawer-grip" />
      <span aria-hidden="true" className="wildz-creature-drawer-dots">
        {(["closed", "preview", "expanded"] as const).map((state) => <i className={mode === state ? "is-active" : ""} key={state} />)}
      </span>
      <Icons.chevronUp aria-hidden="true" size={14} />
      <span aria-hidden="true" className="wildz-creature-drawer-sweep" />
    </button> : null}
    <div aria-hidden={mode === "closed"} className="wildz-creature-drawer-content" id="wildz-creature-drawer-content" inert={mode === "closed" ? true : undefined}>
      {drawerOpen ? <>
      <div className="wildz-creature-drawer-tools">
        <span><b>{sortedEntries.length}</b> companion{sortedEntries.length === 1 ? "" : "s"}</span>
        <label><span>Sort</span><select aria-label="Sort creature selector" onChange={(event) => changeCardOrder(event.target.value as WildzCardSort)} value={cardOrder}>
          <option value="rarity">Rarity</option>
          <option value="newest">Newest</option>
          <option value="oldest">Oldest</option>
        </select></label>
      </div>
      {mode === "expanded" ? <div
        aria-label={`Creature roster page ${bookWindow.page + 1} of ${bookWindow.pageCount}`}
        className="wildz-creature-book"
        ref={bookRef}
        style={{
          "--wildz-pairs": Math.ceil(lastCount / 2),
          "--wildz-quads": Math.ceil(lastCount / 4),
          gridTemplateRows: bookWindow.pageCount === 1 ? "var(--wildz-final-height)"
            : `repeat(${bookWindow.pageCount - 1}, var(--wildz-spread-height)) var(--wildz-final-height)`
        } as CSSProperties}
        onScroll={(event) => {
          const height = Math.max(1, event.currentTarget.firstElementChild?.getBoundingClientRect().height ?? 1);
          setBookPage(Math.max(0, Math.min(bookWindow.pageCount - 1, Math.floor(event.currentTarget.scrollTop / height))));
        }}
        role="region"
      >
        {Array.from({ length: bookWindow.windowEndPage - bookWindow.windowStartPage }, (_, offset) => {
          const page = bookWindow.windowStartPage + offset;
          const start = page * bookWindow.pageSize;
          return <div className={page === bookWindow.pageCount - 1 ? "wildz-creature-spread is-final" : "wildz-creature-spread"} key={page} style={{ gridRow: page + 1 }} role="list">
            {sortedEntries.slice(start, start + bookWindow.pageSize).map((entry, index) => renderChoiceShell(entry, start + index))}
          </div>;
        })}
      </div> : <div
        aria-label="Scroll companions horizontally"
        className="wildz-creature-window"
        style={longRail ? { position: "relative" } : undefined}
        onScroll={updateVirtualRange}
        ref={railRef}
        role="list"
      >
        {railSlots.map((slot) => renderChoiceShell(slot.item, slot.index, slot.renderContent))}
        {sortedEntries.length ? <span aria-hidden="true" className="wildz-creature-window-end" style={longRail ? { position: "absolute", left: creatureRailOffsetForIndex(sortedEntries.length, RAIL_CARD_WIDTH, RAIL_CARD_GAP) } : { flexBasis: RAIL_END_GUTTER }} /> : null}
        {!sortedEntries.length ? <p className="wildz-card-rail-empty">No living companions in the Vault yet.</p> : null}
      </div>}
      </> : null}
    </div>
  </section>;
});

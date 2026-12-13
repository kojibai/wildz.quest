import { useRef, type MouseEvent, type PointerEvent } from "react";
import { inventorySwipePageDelta, shouldCaptureInventorySwipe } from "./inventory-pagination";

/** Bind to the entries only. Native scrolling owns vertical drags, filter
 * strips and proof viewers. A completed drag must never activate a row. */
export function useWildsPageTurn(page: number, pages: number, go: (page: number) => void) {
  const start = useRef<{ id: number; x: number; y: number; page: number } | null>(null);
  const suppressClick = useRef(false);

  if (pages < 2) return {};
  return {
    style: { touchAction: "pan-y" },
    onPointerDownCapture(event: PointerEvent<HTMLElement>) {
      suppressClick.current = false;
      start.current = null;
      if (!event.isPrimary || event.button !== 0 ||
          (event.target as Element).closest("input, select, textarea, a, pre, [contenteditable], [role=slider]")) return;
      start.current = { id: event.pointerId, x: event.clientX, y: event.clientY, page };
    },
    onPointerMoveCapture(event: PointerEvent<HTMLElement>) {
      const from = start.current;
      if (!from || from.id !== event.pointerId || !shouldCaptureInventorySwipe(from, { x: event.clientX, y: event.clientY })) return;
      const list = event.currentTarget;
      if (!list.hasPointerCapture?.(event.pointerId)) list.setPointerCapture?.(event.pointerId);
    },
    onPointerCancelCapture() { start.current = null; },
    onPointerUpCapture(event: PointerEvent<HTMLElement>) {
      const from = start.current;
      start.current = null;
      if (!from || from.id !== event.pointerId || from.page !== page) return;
      const delta = inventorySwipePageDelta(from, { x: event.clientX, y: event.clientY });
      if (!delta) return;
      suppressClick.current = true;
      const next = page + delta;
      if (next < 0 || next >= pages) return;
      const list = event.currentTarget;
      const scroller = list.closest(".wilds-command-sheet-content, .wilds-popover-scroll, .wilds-wallet-terminal-content");
      if (scroller) {
        const offset = list.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
        if (offset < 0) scroller.scrollTop += offset;
      }
      go(next);
      if (list.animate && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        list.animate([
          { transform: `perspective(950px) rotateY(${delta * 12}deg)`, opacity: .76 },
          { transform: "none", opacity: 1 }
        ], { duration: 185, easing: "ease-out" });
      }
    },
    onClickCapture(event: MouseEvent<HTMLElement>) {
      if (!suppressClick.current || event.detail === 0) return;
      suppressClick.current = false;
      event.preventDefault();
      event.stopPropagation();
    }
  };
}

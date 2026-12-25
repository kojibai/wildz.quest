import { useEffect, useRef, useState } from "react";

type CardWindow = { first: number; end: number; before: number; after: number };

// Two columns. Keep at least three rows on either side, moving the window
// four rows at a time so a swipe through one row costs no React updates.
export function profileCardWindow(count: number, offset: number, height: number, pitch: number): CardWindow {
  const rows = Math.ceil(count / 2);
  const size = Math.max(12, Math.ceil(height / pitch) + 10);
  const start = Math.max(0, Math.min(rows - size, Math.floor((offset / pitch - 3) / 4) * 4));
  const end = Math.min(rows, start + size);
  return { first: start * 2, end: Math.min(count, end * 2), before: start * pitch, after: (rows - end) * pitch };
}

export function useProfileCardWindow(count: number, enabled: boolean, detail: boolean) {
  const grid = useRef<HTMLDivElement>(null);
  const [range, setRange] = useState<CardWindow | null>(null);
  useEffect(() => {
    if (!enabled || count <= 24) {
      setRange(null);
      return;
    }
    // Keep the tapped row mounted while the chart covers the sheet.
    if (detail || typeof ResizeObserver === "undefined") return;
    const node = grid.current;
    const sheet = node?.closest<HTMLElement>(".wildz-profile-sheet");
    if (!node || !sheet) return;
    let pitch = 0, height = 0;
    let last: CardWindow | undefined;
    const scroll = () => {
      if (!pitch || !height) return;
      const offset = sheet.getBoundingClientRect().top - node.getBoundingClientRect().top;
      const next = profileCardWindow(count, offset, height, pitch);
      if (last && last.first === next.first && last.end === next.end &&
          last.before === next.before && last.after === next.after) return;
      last = next;
      setRange(next);
    };
    const observer = new ResizeObserver(() => {
      // Measure real rows including the gap, fractional pixels and font sizing.
      const first = node.children[0], third = node.children[2];
      if (!first || !third) return;
      pitch = third.getBoundingClientRect().top - first.getBoundingClientRect().top;
      height = sheet.clientHeight;
      scroll();
    });
    observer.observe(node);
    observer.observe(sheet);
    sheet.addEventListener("scroll", scroll, { passive: true });
    return () => {
      sheet.removeEventListener("scroll", scroll);
      observer.disconnect();
    };
  }, [count, enabled, detail]);
  // A transfer can shrink the roster while the last rows are in view.
  // Fall back to the initial batch if the previous measuring rows are gone.
  return { grid, range: enabled && count > 24 && range && range.first + 2 < count ? range : null };
}

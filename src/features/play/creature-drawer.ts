export type CreatureDrawerMode = "closed" | "preview" | "expanded";
export type CreatureDrawerSnap = CreatureDrawerMode;

export type CreatureDrawerMetrics = Record<CreatureDrawerSnap, number>;

const SNAP_ORDER: readonly CreatureDrawerSnap[] = ["closed", "preview", "expanded"];
const BOOK_PAGE_SIZE = 8;

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

export function creatureDrawerMetrics(viewportHeight: number, safeBottom = 0): CreatureDrawerMetrics {
  const safeViewport = Number.isFinite(viewportHeight) ? viewportHeight : 720;
  const safeInset = Number.isFinite(safeBottom) ? Math.max(0, safeBottom) : 0;
  const available = clamp(Math.round((safeViewport - safeInset) * 0.52), 300, 438);
  return {
    closed: 32,
    preview: Math.min(184, available),
    expanded: available
  };
}

export function creatureDrawerMode(height: number, metrics: CreatureDrawerMetrics): CreatureDrawerMode {
  const safeHeight = clamp(Number.isFinite(height) ? height : metrics.closed, metrics.closed, metrics.expanded);
  if (safeHeight < (metrics.closed + metrics.preview) / 2) return "closed";
  if (safeHeight < (metrics.preview + metrics.expanded) / 2) return "preview";
  return "expanded";
}

export function settleCreatureDrawer(
  height: number,
  velocityY: number,
  metrics: CreatureDrawerMetrics
): CreatureDrawerSnap {
  const current = creatureDrawerMode(height, metrics);
  const currentIndex = SNAP_ORDER.indexOf(current);
  if (velocityY <= -0.45) return SNAP_ORDER[Math.min(SNAP_ORDER.length - 1, currentIndex + 1)];
  if (velocityY >= 0.45) return SNAP_ORDER[Math.max(0, currentIndex - 1)];

  return SNAP_ORDER.reduce((closest, candidate) => (
    Math.abs(metrics[candidate] - height) < Math.abs(metrics[closest] - height) ? candidate : closest
  ), "closed");
}

export function drawerHapticPattern(previous: CreatureDrawerSnap, next: CreatureDrawerSnap): number[] {
  if (previous === next) return [];
  return next === "expanded" ? [9, 28, 14] : [9];
}

export function creatureRailOffsetForIndex(index: number, itemWidth: number, gap: number) {
  const safeIndex = Math.max(0, Math.trunc(Number.isFinite(index) ? index : 0));
  const safeWidth = Math.max(0, Number.isFinite(itemWidth) ? itemWidth : 0);
  const safeGap = Math.max(0, Number.isFinite(gap) ? gap : 0);
  return safeIndex * (safeWidth + safeGap);
}

// Bound the first render without measuring the just-mounted rail. Keep a
// backward snap target, and fill from the left when scrollLeft clamps at the end.
export function creatureRailOpeningWindow(total: number, activeIndex: number, viewportWidth: number, stride: number) {
  const visible = Math.max(1, Math.ceil(Math.min(620, viewportWidth) / stride));
  const first = clamp(activeIndex, 0, Math.max(0, total - visible));
  return { start: Math.max(0, first - 1), end: Math.min(total, first + visible) };
}

export function creatureRailRenderWindow(
  totalItems: number,
  scrollLeft: number,
  viewportWidth: number,
  itemWidth: number,
  gap: number,
  overscan = 4
) {
  const safeTotal = Math.max(0, Math.trunc(Number.isFinite(totalItems) ? totalItems : 0));
  const stride = Math.max(1, Math.max(0, itemWidth) + Math.max(0, gap));
  const start = Math.max(0, Math.floor(Math.max(0, scrollLeft) / stride) - overscan);
  const count = Math.ceil(Math.max(0, viewportWidth) / stride) + overscan * 2 + 2;
  return { start, end: Math.min(safeTotal, start + count) };
}

export function creatureRailSlots<Item>(
  items: readonly Item[],
  start: number,
  end: number,
  activeIndex: number
) {
  const safeStart = clamp(Math.trunc(Number.isFinite(start) ? start : 0), 0, items.length);
  const safeEnd = clamp(Math.trunc(Number.isFinite(end) ? end : safeStart), safeStart, items.length);
  const safeActive = Number.isFinite(activeIndex) ? Math.trunc(activeIndex) : -1;
  return items.map((item, index) => ({
    item,
    index,
    renderContent: (index >= safeStart && index < safeEnd) || index === safeActive
  }));
}

export type CreatureBookWindow<Item> = {
  page: number;
  pageSize: 8;
  pageCount: number;
  windowStartPage: number;
  windowEndPage: number;
  visible: Item[];
};

export function creatureBookWindow<Item>(
  items: readonly Item[],
  requestedPage: number,
  overscanPages = 1
): CreatureBookWindow<Item> {
  const pageCount = Math.max(1, Math.ceil(items.length / BOOK_PAGE_SIZE));
  const page = clamp(Number.isFinite(requestedPage) ? Math.trunc(requestedPage) : 0, 0, pageCount - 1);
  const overscan = clamp(Number.isFinite(overscanPages) ? Math.trunc(overscanPages) : 0, 0, 2);
  const windowStartPage = Math.max(0, page - overscan);
  const windowEndPage = Math.min(pageCount, page + overscan + 1);

  return {
    page,
    pageSize: BOOK_PAGE_SIZE,
    pageCount,
    windowStartPage,
    windowEndPage,
    visible: items.slice(windowStartPage * BOOK_PAGE_SIZE, windowEndPage * BOOK_PAGE_SIZE)
  };
}

// Preserve the native scroll coordinates and absolute list positions while
// materializing just the snap targets around the viewport and the active card.
export function creatureRailWindow<Item>(items: readonly Item[], start: number, end: number, activeIndex: number) {
  const first = clamp(start, 0, items.length);
  const last = clamp(end, first, items.length);
  const slots: { item: Item; index: number; renderContent: boolean }[] = [];
  const append = (index: number) => slots.push({ item: items[index]!, index, renderContent: true });
  if (activeIndex >= 0 && activeIndex < first) append(activeIndex);
  for (let i = first; i < last; i++) append(i);
  if (activeIndex >= last && activeIndex < items.length) append(activeIndex);
  return slots;
}

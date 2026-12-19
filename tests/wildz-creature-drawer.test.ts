import assert from "node:assert/strict";
import { test } from "node:test";
import {
  creatureBookWindow,
  creatureDrawerMetrics,
  creatureDrawerMode,
  creatureRailOffsetForIndex,
  creatureRailOpeningWindow,
  creatureRailRenderWindow,
  creatureRailSlots,
  creatureRailWindow,
  drawerHapticPattern,
  settleCreatureDrawer
} from "../src/features/play/creature-drawer";
import { playHapticPattern } from "../src/features/play/wilds-haptics";

test("first preview covers the active card and clamped end without projecting the vault", () => {
  const open = (count: number, index: number, width: number) => creatureRailOpeningWindow(count, index, width, 192);
  assert.deepEqual(open(0, -1, 416), { start: 0, end: 0 });
  assert.deepEqual(open(1, -1, 416), { start: 0, end: 1 });
  assert.deepEqual(open(3003, 0, 320), { start: 0, end: 2 });
  assert.deepEqual(open(3003, 0, 416), { start: 0, end: 3 });
  assert.deepEqual(open(3003, 1532, 844), { start: 1531, end: 1536 });
  assert.deepEqual(open(3003, 3002, 1440), { start: 2998, end: 3003 });
});

test("drawer projection keeps its slim closed handle visible with three deliberate snaps", () => {
  const metrics = creatureDrawerMetrics(844, 34);

  assert.ok(metrics.closed >= 30);
  assert.ok(metrics.preview - metrics.closed >= 72);
  assert.ok(metrics.expanded - metrics.preview >= 140);
  assert.equal(creatureDrawerMode(metrics.closed, metrics), "closed");
  assert.equal(creatureDrawerMode(metrics.preview, metrics), "preview");
  assert.equal(creatureDrawerMode(metrics.expanded, metrics), "expanded");
});

test("drawer settling uses flick direction and otherwise chooses the nearest snap", () => {
  const metrics = creatureDrawerMetrics(844);

  assert.equal(settleCreatureDrawer(metrics.preview + 10, -0.8, metrics), "expanded");
  assert.equal(settleCreatureDrawer(metrics.expanded - 10, 0.9, metrics), "preview");
  assert.equal(settleCreatureDrawer(metrics.closed + 4, 0.1, metrics), "closed");
  assert.equal(settleCreatureDrawer(metrics.expanded - 4, 0.1, metrics), "expanded");
  assert.deepEqual(drawerHapticPattern("closed", "preview"), [9]);
  assert.deepEqual(drawerHapticPattern("preview", "expanded"), [9, 28, 14]);
});

test("drawer snap haptics tolerate missing, non-callable, and throwing vibration capabilities", () => {
  const pattern = drawerHapticPattern("preview", "expanded");
  assert.equal(playHapticPattern(pattern, undefined), false);
  assert.equal(playHapticPattern(pattern, "not-callable" as never), false);
  assert.equal(playHapticPattern(pattern, () => { throw new Error("blocked"); }), false);
});

test("book windows expose eight-card spreads and preload adjacent spreads without duplicates", () => {
  const cards = Array.from({ length: 19 }, (_, index) => `card-${index + 1}`);
  const first = creatureBookWindow(cards, 0, 1);
  const last = creatureBookWindow(cards, 2, 1);

  assert.equal(first.pageSize, 8);
  assert.equal(first.pageCount, 3);
  assert.deepEqual(first.visible, cards.slice(0, 16));
  assert.equal(first.windowStartPage, 0);
  assert.deepEqual(last.visible, cards.slice(8, 19));
  assert.equal(last.windowStartPage, 1);
  assert.equal(new Set(last.visible).size, last.visible.length);
});

test("book windows remain valid for empty and out-of-range collections", () => {
  assert.deepEqual(creatureBookWindow([], 8, 1).visible, []);
  const cards = ["one", "two"];
  const window = creatureBookWindow(cards, 99, 1);
  assert.equal(window.page, 0);
  assert.deepEqual(window.visible, cards);
});

test("large single-row Slate uses the complete card-and-gap stride", () => {
  assert.equal(creatureRailOffsetForIndex(14, 184, 8), 2_688);
  assert.deepEqual(creatureRailRenderWindow(17, 2_688, 320, 184, 8), {
    start: 10,
    end: 17
  });
});

test("large single-row Slate keeps every native snap slot mounted", () => {
  const cards = Array.from({ length: 100 }, (_, index) => `card-${index}`);
  const slots = creatureRailSlots(cards, 40, 52, 70);

  assert.equal(slots.length, 100);
  assert.deepEqual(slots.map((slot) => slot.index), Array.from({ length: 100 }, (_, index) => index));
  assert.deepEqual(slots.filter((slot) => slot.renderContent).map((slot) => slot.index), [
    40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 70
  ]);
});

test("large rails read only visible cards and at most one offscreen leader", () => {
  let reads = 0;
  const cards = new Proxy(Array.from({ length: 10_000 }, (_, i) => i), {
    get(target, key) {
      if (key !== "length") reads++;
      return Reflect.get(target, key);
    }
  });
  assert.deepEqual(creatureRailWindow(cards, 5000, 5003, 0).map(slot => slot.item), [0, 5000, 5001, 5002]);
  assert.deepEqual(creatureRailWindow(cards, 9998, 10010, 9999).map(slot => slot.index), [9998, 9999]);
  assert.deepEqual(creatureRailWindow(cards, -1, 2, 9999).map(slot => slot.index), [0, 1, 9999]);
  assert.equal(reads, 9);
});

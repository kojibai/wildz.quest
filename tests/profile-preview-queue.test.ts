import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createProfilePreviewQueue, createProfilePreviewWindow } from '../src/features/profile/profile-preview-queue';

function fixture() {
  const frames = new Map<number, () => void>(); let nextId = 0;
  const queue = createProfilePreviewQueue(task => {
    const id = ++nextId; frames.set(id, task);
    return () => { frames.delete(id); };
  });
  const paint = () => { const next = frames.entries().next().value; if (next) { frames.delete(next[0]); next[1](); } };
  return { queue, frames, paint };
}

// Catch a visible-card batch executing in the opening input commit or a single following frame.
test('visible profile card details are queued one per rendering opportunity', () => {
  const { queue, frames, paint } = fixture(), rendered: number[] = [];
  for (let i = 0; i < 34; i++) queue.enqueue(() => rendered.push(i));
  assert.deepEqual(rendered, []);
  assert.equal(frames.size, 1);
  paint(); assert.deepEqual(rendered, [0]); assert.equal(frames.size, 1);
  paint(); assert.deepEqual(rendered, [0, 1]);
  for (let i = 2; i < 34; i++) paint();
  assert.deepEqual(rendered, Array.from({ length: 34 }, (_, i) => i));
  assert.equal(frames.size, 0);
});

// Catch hidden/closed profile tiles doing deferred genome and DOM work after dismissal.
test('closing the profile cancels every queued preview before further card work', () => {
  const { queue, frames, paint } = fixture(); let renders = 0;
  const cancellations = Array.from({ length: 34 }, () => queue.enqueue(() => renders++));
  paint(); assert.equal(renders, 1);
  for (const cancel of cancellations) cancel();
  assert.equal(frames.size, 0);
  paint(); assert.equal(renders, 1);
  queue.enqueue(() => renders++); paint();
  assert.equal(renders, 2, 'reopening can resume useful visible detail work');
});

// Catch removal of one card accidentally canceling other still-visible work.
test('canceling an offscreen preview preserves the next visible card task', () => {
  const { queue, paint } = fixture(), rendered: string[] = [];
  const cancel = queue.enqueue(() => rendered.push('hidden'));
  queue.enqueue(() => rendered.push('visible'));
  cancel(); cancel(); paint();
  assert.deepEqual(rendered, ['visible']);
});

test("a long profile scroll reuses one observer, drops distant art and cancels queued previews", () => {
  let notify!: (tile: Element, near: boolean) => void;
  let created = 0, disconnected = 0;
  const watched = new Set<Element>(), pending = new Set<() => void>(), live = new Set<Element>();
  const watch = createProfilePreviewWindow(callback => {
    created++;
    notify = callback;
    return {
      observe(tile) { watched.add(tile); },
      unobserve(tile) { watched.delete(tile); },
      disconnect() { disconnected++; }
    };
  }, task => { pending.add(task); return () => { pending.delete(task); }; });
  const tiles = Array.from({length: 1000}, () => ({} as Element));
  const stop = tiles.map(tile => watch(tile, visible => {
    if (visible) live.add(tile);
    else live.delete(tile);
  }));
  for (const tile of tiles) {
    notify(tile,true);
    notify(tile,false);
    assert.equal(pending.size,0);
    notify(tile,true);
    notify(tile,true);
    assert.equal(pending.size,1);
    for (const draw of pending) draw();
    pending.clear();
    assert.equal(live.size,1);
    notify(tile,false);
    assert.equal(live.size,0);
  }
  assert.equal(created,1);
  notify(tiles[0]!,true);
  stop.forEach(cancel => cancel());
  notify(tiles[0]!,true);
  assert.equal(watched.size,0);
  assert.equal(pending.size,0);
  assert.equal(disconnected,1);
});

import { scheduleAfterPaint } from '../play/schedule-after-paint';

export type ProfilePreviewScheduler = (task: () => void) => () => void;

/** A single visible preview per paint keeps a gallery reveal from mounting a full card batch. */
export function createProfilePreviewQueue(schedule: ProfilePreviewScheduler): { enqueue(task: () => void): () => void } {
  const tasks = new Map<symbol, () => void>();
  let cancelScheduled: (() => void) | null = null;
  const scheduleNext = () => {
    if (cancelScheduled || !tasks.size) return;
    cancelScheduled = schedule(() => {
      cancelScheduled = null;
      const next = tasks.entries().next().value;
      if (!next) return;
      tasks.delete(next[0]);
      try { next[1](); } finally { scheduleNext(); }
    });
  };
  return {
    enqueue(task) {
      const id = Symbol('profile-preview');
      tasks.set(id, task);
      scheduleNext();
      return () => {
        tasks.delete(id);
        if (!tasks.size) { cancelScheduled?.(); cancelScheduled = null; }
      };
    },
  };
}

const browserProfilePreviews = createProfilePreviewQueue(task => scheduleAfterPaint(task));
export const enqueueProfileCardPreview = browserProfilePreviews.enqueue;

type PreviewObserver = Pick<IntersectionObserver, "observe" | "unobserve" | "disconnect">;

// One observer for the whole gallery. Keep listening after the first paint so
// scrolling past a card frees its artwork without changing the tile or link.
export function createProfilePreviewWindow(
  create: (notify: (target: Element, near: boolean) => void) => PreviewObserver,
  enqueue: ProfilePreviewScheduler
) {
  const tiles = new Map<Element, (near: boolean) => void>();
  let observer: PreviewObserver | undefined;
  return (target: Element, display: (visible: boolean) => void) => {
    observer ??= create((element, near) => tiles.get(element)?.(near));
    let cancel: (() => void) | undefined;
    let near = false;
    tiles.set(target, next => {
      if (near === next) return;
      near = next;
      if (near) cancel = enqueue(() => { cancel = undefined; display(true); });
      else { cancel?.(); cancel = undefined; display(false); }
    });
    observer.observe(target);
    return () => {
      cancel?.();
      tiles.delete(target);
      observer?.unobserve(target);
      if (!tiles.size) {
        observer?.disconnect();
        observer = undefined;
      }
    };
  };
}

export const watchProfileCardPreview = createProfilePreviewWindow(notify => new IntersectionObserver(entries => {
  for (const entry of entries) notify(entry.target, entry.isIntersecting);
}, {rootMargin: "160px 0px"}), enqueueProfileCardPreview);

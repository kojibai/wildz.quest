// A quick tab switch or reopen can reuse the exact URL WebKit decoded. A
// changed proof produces a different Blob. Never key this by a card ID.
const idle = new Map<Blob, { url: string; expires: number }>();
let idleBytes = 0;
let cleanup: ReturnType<typeof setTimeout> | undefined;
function expire() {
  cleanup = undefined;
  for (const [blob, entry] of idle) {
    const remaining = entry.expires - performance.now();
    if (remaining > 0) {
      cleanup = setTimeout(expire, Math.ceil(remaining));
      break;
    }
    URL.revokeObjectURL(entry.url);
    idleBytes -= blob.size;
    idle.delete(blob);
  }
}

export function takeGalleryFront(blob: Blob) {
  const url = idle.get(blob)?.url ?? URL.createObjectURL(blob);
  if (idle.delete(blob)) idleBytes -= blob.size;
  let held = true;
  return { url, release() {
    if (!held) return;
    held = false;
    // WebKit may encode the same gallery front as a larger PNG instead of WebP.
    if (idle.has(blob) || idle.size >= 112 || idleBytes + blob.size > 32 * 1024 * 1024 || typeof document === "undefined" || document.hidden) {
      URL.revokeObjectURL(url);
      return;
    }
    idleBytes += blob.size;
    idle.set(blob, {url, expires: performance.now() + 1200});
    cleanup ??= setTimeout(expire, 1200);
  }};
}

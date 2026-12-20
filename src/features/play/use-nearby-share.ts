import { useEffect, useState } from "react";

// Only an open sharing surface needs connectivity hints. The OS owns
// destination discovery and approval. canShare can't promise a nearby peer.
export function useOfflineShare(active: boolean) {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    if (!active || typeof navigator.share !== "function" || typeof navigator.canShare !== "function") return;
    const update = () => setOffline(navigator.onLine === false);
    update();
    window.addEventListener?.("online", update);
    window.addEventListener?.("offline", update);
    return () => {
      window.removeEventListener?.("online", update);
      window.removeEventListener?.("offline", update);
    };
  }, [active]);
  return active && offline;
}

export function canShareNearby(blob: Blob, filename: string) {
  try {
    return navigator.onLine === false && typeof navigator.share === "function" &&
      navigator.canShare({ files: [new File([blob], filename, { type: blob.type })] });
  } catch {
    return false;
  }
}

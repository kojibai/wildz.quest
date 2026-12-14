import NextImage from "next/image";
import { useCallback, useState } from "react";

export const marketForest = "/images/market/forest-header.webp";
const media = {forest:marketForest,wordmark:"/brand/wildz-wordmark.svg"};
type Part = keyof typeof media;

// Only these two shipped decorations can be reused across Explorers.
// Keep the decoded elements themselves so a service worker taking control
// between the warmup and the first tap cannot start another image request.
const prepared = new Map<Part,HTMLImageElement>();
export function warmMarketHeader() {
  if (typeof window === "undefined") return;
  for (const part of ["forest","wordmark"] as const) {
    if (prepared.has(part)) continue;
    const image = new Image();
    image.alt = part === "forest" ? "" : "Wildz";
    image.fetchPriority = "low";
    image.decoding = "async";
    prepared.set(part,image);
    image.src = media[part];
    void image.decode?.().catch(() => {
      if (prepared.get(part) === image) prepared.delete(part);
    });
  }
}

export function MarketHeaderImage({part}: {part:Part}) {
  const [image] = useState(() => {
    const held = prepared.get(part);
    return held?.naturalWidth && !held.isConnected ? held : null;
  });
  const attach = useCallback((host:HTMLSpanElement|null) => {
    if (!host || !image) return;
    host.appendChild(image);
    return () => {if (image.parentNode === host) image.remove();};
  },[image]);
  if (image) return <span style={{display:"contents"}} ref={attach}/>;
  // Standalone pages and immediate taps work without any background warmup.
  return part==="forest"
    ? <NextImage src={marketForest} alt="" unoptimized fill priority/>
    : <NextImage src={media.wordmark} alt="Wildz" width={320} height={64} loading="eager" unoptimized/>;
}

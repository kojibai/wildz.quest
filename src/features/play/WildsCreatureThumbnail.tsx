"use client";

import { useMemo } from "react";
import {renderWildsCollectibleArt} from "./wilds-collectible-art";
import type { PortableCardAsset } from "./portable-card";

// Share the same immutable revision across the HUD, drawer, Crew and Vault.
type Portrait = {svg: string; image?: string};
let portraits = new WeakMap<PortableCardAsset, Portrait>();
let portraitCount = 0;
function portraitFor(asset: PortableCardAsset): Portrait {
  const cached = portraits.get(asset);
  if (cached !== undefined) return cached;
  const svg = renderWildsCollectibleArt(asset, {width: 180, height: 180, habitat: "transparent"});
  const portrait = {svg};
  if (Object.isFrozen(asset)) {
    // The roster itself keeps visited cards alive. Bound the SVG cache too.
    if (portraitCount >= 120) { portraits = new WeakMap(); portraitCount = 0; }
    portraits.set(asset, portrait);
    portraitCount++;
  }
  return portrait;
}

export function renderPortableCreatureThumbnail(asset: PortableCardAsset) {
  return portraitFor(asset).svg;
}

export function WildsCreatureThumbnail({ asset, className = "", asImage = false }: { asset: PortableCardAsset; className?: string; asImage?: boolean }) {
  const artwork = useMemo(() => {
    const portrait = portraitFor(asset);
    // Crew can reuse the decoded, self-contained image across opens instead
    // of parsing thousands of SVG elements on every tap.
    if (asImage) return portrait.image ??= `data:image/svg+xml,${encodeURIComponent(portrait.svg)}`;
    // React rewrites the entire SVG when the innerHTML object changes,
    // even if the only change in the Vault was a keystroke.
    return { __html: portrait.svg };
  }, [asset, asImage]);

  return (
    <span
      aria-hidden="true"
      className={`wilds-creature-thumbnail${className ? ` ${className}` : ""}`}
      style={{
        "--creature-primary": asset.manifest.variant.traits.palette.primary,
        "--creature-glow": asset.manifest.variant.traits.palette.glow
      } as React.CSSProperties}
    >
      {typeof artwork === "string" ? <span className="wilds-creature-artwork">
        {/* Local generated SVG. No remote image loader or optimization request. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img alt="" width="180" height="180" loading="lazy" decoding="async" src={artwork} />
      </span> : <span className="wilds-creature-artwork" dangerouslySetInnerHTML={artwork} />}
    </span>
  );
}

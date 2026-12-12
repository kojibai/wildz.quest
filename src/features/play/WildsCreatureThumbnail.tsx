"use client";

import { useMemo } from "react";
import {renderWildsCollectibleArt} from "./wilds-collectible-art";
import type { PortableCardAsset } from "./portable-card";

// Share the same immutable revision across the HUD, drawer, Crew and Vault.
let portraits = new WeakMap<PortableCardAsset, string>();
let portraitCount = 0;
export function renderPortableCreatureThumbnail(asset: PortableCardAsset) {
  const cached = portraits.get(asset);
  if (cached !== undefined) return cached;
  const svg = renderWildsCollectibleArt(asset, {width: 180, height: 180, habitat: "transparent"});
  if (Object.isFrozen(asset)) {
    // The roster itself keeps visited cards alive. Bound the SVG cache too.
    if (portraitCount >= 120) { portraits = new WeakMap(); portraitCount = 0; }
    portraits.set(asset, svg);
    portraitCount++;
  }
  return svg;
}

export function WildsCreatureThumbnail({ asset, className = "" }: { asset: PortableCardAsset; className?: string }) {
  const artwork = useMemo(() => renderPortableCreatureThumbnail(asset), [asset]);

  return (
    <span
      aria-hidden="true"
      className={`wilds-creature-thumbnail${className ? ` ${className}` : ""}`}
      style={{
        "--creature-primary": asset.manifest.variant.traits.palette.primary,
        "--creature-glow": asset.manifest.variant.traits.palette.glow
      } as React.CSSProperties}
    >
      <span className="wilds-creature-artwork" dangerouslySetInnerHTML={{ __html: artwork }} />
    </span>
  );
}

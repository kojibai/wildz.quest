import type {PortableCardAsset} from "./portable-card";
import {renderWildsCollectibleArt} from "./wilds-collectible-art";

// Assets are immutable proof revisions. Cache by object so retired revisions can be collected.
const artwork = new WeakMap<PortableCardAsset, string>();
export function wildsCardArtworkForDisplay(asset: PortableCardAsset, retain: boolean) {
  const cached = artwork.get(asset);
  if (cached !== undefined) return cached;
  const svg = renderWildsCollectibleArt(asset,{width:640,height:405});
  // The roster holds every key alive. A scrolling gallery can reuse a warm
  // portrait without pinning a new SVG for every card visited.
  if (retain) artwork.set(asset, svg);
  return svg;
}

export function wildsCardArtwork(asset: PortableCardAsset) {
  return wildsCardArtworkForDisplay(asset, true);
}

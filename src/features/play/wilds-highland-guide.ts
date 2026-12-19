import type { PortableCardAsset } from "./portable-card";
import { wildsDiscoveryMountainSurfaceAt } from "./wilds-discovery-sites";
import { numericAxis, readWorldAddress } from "./wilds-world-address";
import type { WorldPoint } from "./wilds-world-frame";

// Only read the discovery carried by the active card. No perk inventory,
// ownership copy, network lookup or player-bound unlock to reconcile on trade.
const guides = new WeakMap<PortableCardAsset, boolean>();

export function highlandHabitat(point: WorldPoint) {
  if (!numericAxis(point.x) || !numericAxis(point.z) || (point.origin && !readWorldAddress(point.origin))) return false;
  const ridge = wildsDiscoveryMountainSurfaceAt(point.x, point.z, point.origin);
  return !!ridge && ridge.rise >= 8 && ridge.worldY > 0;
}

export function knowsHighlandTrails(asset: PortableCardAsset) {
  const variant = asset.manifest.variant;
  if (variant.generatorVersion !== 3 || !asset.manifest.encounterId.startsWith("hotspot:")) return false;
  const known = guides.get(asset);
  if (known !== undefined) return known;
  const result = highlandHabitat(variant.traits.identity.discovery.location);
  guides.set(asset, result);
  return result;
}

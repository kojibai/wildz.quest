import {sameOrigin,type WorldPoint} from "./wilds-world-frame";
import { canonicalPortableCardJson } from "./portable-card";
import type { WildsWorldProjection } from "./wilds-world-state";

const keys = ["sites", "bosses", "structures", "burrows", "constructionComponents", "constructionMaterialContributions", "constructionWorkContributions"] as const;
type Geometry = Pick<WildsWorldProjection, typeof keys[number]>;

/** Worker snapshots clone every record. Preserve geometry references when only
 * harvest, inventory, or settlement data changes, using exact data comparison. */
export function createWildsWorldGeometrySelector() {
  let previous: Geometry | null = null;
  let signatures = new Map<string, string>();
  return (world: WildsWorldProjection | null): Geometry | null => {
    if (!world) { previous = null; signatures.clear(); return null; }
    const nextSignatures = new Map(keys.map(key => [key, canonicalPortableCardJson(world[key] ?? null)]));
    if (previous && keys.every(key => signatures.get(key) === nextSignatures.get(key))) return previous;
    const next = Object.fromEntries(keys.map(key => [key,
      previous && signatures.get(key) === nextSignatures.get(key) ? previous[key] : world[key]
    ])) as Geometry;
    previous = next;
    signatures = nextSignatures;
    return next;
  };
}

/** Keep the source collections intact. A frame change invalidates the
 * spatial view once, without admitting or rewriting any component. */
export function geometryInFrame(geometry: Geometry | null,origin?:WorldPoint["origin"]) {
  if (!geometry) return null;
  const structures = inFrame(geometry.structures,origin,s=>s.position);
  const constructionComponents = inFrame(geometry.constructionComponents,origin,c=>c.transform.position);
  return structures === geometry.structures && constructionComponents === geometry.constructionComponents
    ? geometry : {...geometry,structures,constructionComponents};
}

function inFrame<T>(items:Record<string,T>,origin:WorldPoint["origin"],point:(item:T)=>WorldPoint) {
  let selected:Record<string,T> | undefined;
  for (const key in items) {
    if (sameOrigin(point(items[key]!).origin,origin)) continue;
    selected ??= {...items};
    delete selected[key];
  }
  return selected ?? items;
}

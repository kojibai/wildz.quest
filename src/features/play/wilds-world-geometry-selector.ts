import { deeplyImmutable } from "./wilds-construction-geometry";
import { buildingOffsetReader } from "./wilds-construction-frame";
import {type WorldPoint} from "./wilds-world-frame";
import { canonicalPortableCardJson } from "./portable-card";
import type { WildsWorldProjection } from "./wilds-world-state";

const keys = ["sites", "bosses", "structures", "burrows", "constructionComponents", "constructionMaterialContributions", "constructionWorkContributions"] as const;
type Geometry = Pick<WildsWorldProjection, typeof keys[number]>;

/** Worker snapshots clone every record. Preserve geometry references when only
 * harvest, inventory, or settlement data changes, using exact data comparison. */
export function createWildsWorldGeometrySelector() {
  let previous: Geometry | null = null;
  const fixed = new Map<string, object>();
  let signatures = new Map<string, string>();
  return (world: WildsWorldProjection | null): Geometry | null => {
    if (!world) { previous = null; fixed.clear(); signatures.clear(); return null; }
    const nextSignatures = new Map(keys.map(key => {
      const collection = world[key];
      if (collection && fixed.get(key) === collection) return [key, signatures.get(key)!] as const;
      if (collection && deeplyImmutable(collection)) fixed.set(key, collection);
      else fixed.delete(key);
      return [key, canonicalPortableCardJson(collection ?? null)] as const;
    }));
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
  const offset = buildingOffsetReader(origin);
  let selected:Record<string,T> | undefined;
  for (const key in items) {
    if (offset(point(items[key]!))) continue;
    selected ??= {...items};
    delete selected[key];
  }
  // Keep filtered immutable views eligible for the same shared spatial index.
  return selected && Object.isFrozen(items) ? Object.freeze(selected) : selected ?? items;
}

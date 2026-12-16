import { deeplyImmutable } from "./wilds-construction-geometry";
import { retainedProofIndex } from "./wilds-received-proof-immutability";
import { sameProofContents } from "./same-proof-contents";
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
  const fixed = new Map<keyof Geometry, object>();
  const signatures = new Map<keyof Geometry, string>();
  return (world: WildsWorldProjection | null): Geometry | null => {
    if (!world) { previous = null; fixed.clear(); signatures.clear(); return null; }
    let changed = !previous;
    const next = Object.fromEntries(keys.map(key => {
      const collection = world[key];
      const prior = previous?.[key];
      if (collection && (fixed.get(key) === collection || (collection === prior && !signatures.has(key)))) return [key, prior];
      // Compare retained proof rows directly, including every nested field on
      // a worker clone. Never pin the source map itself, which can change in place.
      const index = collection && key.startsWith("construction") ? retainedProofIndex(collection) : undefined;
      if (index) {
        fixed.delete(key);
        if (prior && !signatures.has(key) && sameProofContents(index, prior)) return [key, prior];
        signatures.delete(key);
        changed = true;
        return [key, index];
      }
      if (collection && deeplyImmutable(collection)) fixed.set(key, collection);
      else fixed.delete(key);
      const signature = canonicalPortableCardJson(collection ?? null);
      if (previous && signature === signatures.get(key)) return [key, prior];
      signatures.set(key, signature);
      changed = true;
      return [key, collection];
    })) as Geometry;
    if (changed) previous = next;
    return previous;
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

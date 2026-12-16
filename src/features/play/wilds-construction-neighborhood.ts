import { sameOrigin, type WorldPoint } from "./wilds-world-frame";
import { createWildsOrderedSpatialIndex } from "./wilds-ordered-spatial-index";
import { createWildsConstructionGeometryProjector, deeplyImmutable } from "./wilds-construction-geometry";
import type { WildsWorldProjection } from "./wilds-world-state";

type Components = WildsWorldProjection["constructionComponents"];
function hasConstructionPosition(component: Components[string]): boolean {
  const position = component?.transform?.position;
  return !!position && Number.isFinite(position.x) && Number.isFinite(position.z);
}
export function indexWildsConstruction(components: Components, origin?: WorldPoint["origin"]) {
  return createWildsOrderedSpatialIndex(Object.values(components).filter(c => hasConstructionPosition(c) && sameOrigin(c.transform.position.origin, origin)), component => {
    const { x, z } = component.transform.position;
    return { minX: x, maxX: x, minZ: z, maxZ: z };
  });
}
// Retain just the latest view of an immutable collection, even after long travel.
const indexes = new WeakMap<Components, { origin: WorldPoint["origin"]; query: ReturnType<typeof indexWildsConstruction> }>();
export function nearbyWildsConstruction(components: Components, point: WorldPoint, radius: number) {
  let view = indexes.get(components);
  if (!view || !sameOrigin(view.origin, point.origin)) {
    if (!deeplyImmutable(components)) {
      return Object.values(components).filter(c => hasConstructionPosition(c) && sameOrigin(c.transform.position.origin, point.origin));
    }
    view = { origin: point.origin, query: indexWildsConstruction(components, point.origin) };
    indexes.set(components, view);
  }
  return view.query({ minX: point.x - radius, maxX: point.x + radius, minZ: point.z - radius, maxZ: point.z + radius });
}
type Materials = WildsWorldProjection["constructionMaterialContributions"];
type Work = WildsWorldProjection["constructionWorkContributions"];
const projectors = new WeakMap<Materials, WeakMap<Work, ReturnType<typeof createWildsConstructionGeometryProjector>>>();
export function constructionGeometryForCollections(materials: Materials, work: Work) {
  const cached = projectors.get(materials)?.get(work);
  if (cached) return cached;
  const project = createWildsConstructionGeometryProjector(Object.values(materials), Object.values(work));
  if (deeplyImmutable(materials) && deeplyImmutable(work)) {
    let byWork = projectors.get(materials);
    if (!byWork) { byWork = new WeakMap(); projectors.set(materials, byWork); }
    byWork.set(work, project);
  }
  return project;
}

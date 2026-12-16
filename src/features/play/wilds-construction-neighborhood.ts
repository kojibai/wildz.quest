import { buildingOffsetReader, shiftedPoint } from "./wilds-construction-frame";
import { sameOrigin, type WorldPoint } from "./wilds-world-frame";
import { createWildsOrderedSpatialIndex } from "./wilds-ordered-spatial-index";
import { createWildsConstructionGeometryProjector, deeplyImmutable } from "./wilds-construction-geometry";
import type { WildsWorldProjection } from "./wilds-world-state";

type Components = WildsWorldProjection["constructionComponents"];
function hasConstructionPosition(component: Components[string]): boolean {
  const position = component?.transform?.position;
  return !!position && Number.isFinite(position.x) && Number.isFinite(position.z);
}
function buildIndex(components: Components, origin?: WorldPoint["origin"]) {
  const offset = buildingOffsetReader(origin);
  const candidates: Components[string][] = [];
  const projected = new Map<Components[string], Components[string]["transform"]["position"]>();
  for (const component of Object.values(components)) {
    if (!hasConstructionPosition(component)) continue;
    const p = component.transform.position;
    const d = offset(p);
    if (!d) continue;
    if (d.x || d.z) projected.set(component, shiftedPoint(p, d, origin));
    candidates.push(component);
  }
  const position = (component: Components[string]) => projected.get(component) ?? component.transform.position;
  const query = createWildsOrderedSpatialIndex(candidates, component => {
    const { x, z } = position(component);
    return { minX: x, maxX: x, minZ: z, maxZ: z };
  });
  // The renderer can reuse the exact point used by the index on every step.
  return Object.assign(query, { position });
}
// Four frames can meet at a corner. Reuse the same bounded views for
// rendering, placement and interaction only while their source is immutable.
type View = { origin: WorldPoint["origin"]; query: ReturnType<typeof buildIndex> };
const indexes = new WeakMap<Components, View[]>();
function immutableIndex(components: Components, origin?: WorldPoint["origin"]) {
  let views = indexes.get(components);
  if (!views) {
    if (!deeplyImmutable(components)) return null;
    views = [];
    indexes.set(components, views);
  }
  for (const view of views) if (sameOrigin(view.origin, origin)) return view.query;
  const frame = origin && Object.freeze({...origin});
  const query = buildIndex(components, frame);
  if (views.length === 4) views.shift();
  views.push({origin:frame, query});
  return query;
}
export function indexWildsConstruction(components: Components, origin?: WorldPoint["origin"]) {
  return immutableIndex(components, origin) ?? buildIndex(components, origin);
}
export function nearbyWildsConstruction(components: Components, point: WorldPoint, radius: number) {
  const query = immutableIndex(components, point.origin);
  if (!query) {
    const offset = buildingOffsetReader(point.origin);
    return Object.values(components).filter(c => {
      if (!hasConstructionPosition(c)) return false;
      const p = c.transform.position;
      const d = offset(p);
      return d && Math.abs(p.x + d.x - point.x) <= radius && Math.abs(p.z + d.z - point.z) <= radius;
    });
  }
  return query({ minX: point.x - radius, maxX: point.x + radius, minZ: point.z - radius, maxZ: point.z + radius });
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

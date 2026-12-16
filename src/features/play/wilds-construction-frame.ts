import { creationFrameOffset } from "./creation/frame";
import type { WildsBlueprintPlacement } from "./wilds-world-construction";
import type { WildsConstructionComponentV1 } from "./wilds-construction-component";
import type { projectWildsConstructionStageGeometry } from "./wilds-construction-geometry";
import { sameOrigin, withinWorldFrame, type WorldPoint } from "./wilds-world-frame";

type Offset = { x: number; z: number };
type Origin = WorldPoint["origin"];
type Stage = ReturnType<typeof projectWildsConstructionStageGeometry>;

// Include the adjoining strip before doing any stage or mesh work. The apron
// exceeds the drawing, interaction and collision radii. Offsets are local.
export function buildingOffset(point: WorldPoint, origin?: Origin) {
  return visibleOffset(point, origin, creationFrameOffset(point, origin));
}

function visibleOffset(point: WorldPoint, origin: Origin, d: Offset | null) {
  if (!d || (!d.x && !d.z)) return d;
  return withinWorldFrame(point.x + d.x, point.z + d.z, origin, 256) ? d : null;
}

// A row of pieces typically has the same exact origin, even after a
// structured clone. Share only the translation within a synchronous scan.
// Visibility still depends on each piece's position.
export function buildingOffsetReader(origin: Origin) {
  let previous: Origin;
  let delta: Offset | null | undefined;
  return (point: WorldPoint) => {
    if (delta === undefined || !sameOrigin(previous,point.origin)) {
      previous = point.origin;
      delta = creationFrameOffset(point,origin);
    }
    return visibleOffset(point,origin,delta);
  };
}

export function shiftedPoint<T extends WorldPoint>(p: T, d: Offset, origin?: Origin): T {
  if (!d.x && !d.z) return p;
  const view = { ...p, x: p.x + d.x, z: p.z + d.z };
  if (origin) view.origin = origin;
  else delete view.origin;
  return view;
}

// Only for spatial views. Never pass the translated position back to the journal.
export function visibleBuildings<T extends {position: WorldPoint}>(items: readonly T[], origin?: Origin) {
  const visible: T[] = [];
  const offset = buildingOffsetReader(origin);
  for (const item of items) {
    const d = offset(item.position);
    if (d) visible.push(d.x || d.z ? {...item, position: shiftedPoint(item.position,d,origin)} : item);
  }
  return visible;
}

function box<T extends {center: WorldPoint}>(b: T, d: Offset, origin?: Origin) {
  return {...b, center: shiftedPoint(b.center, d, origin)};
}

export function stageInFrame(component: WildsConstructionComponentV1, project: (component: WildsConstructionComponentV1) => Stage, origin?: Origin): Stage | null {
  const d = buildingOffset(component.transform.position, origin);
  if (!d) return null;
  const stage = project(component);
  if (!d.x && !d.z) return stage;
  return {...stage, solids: stage.solids.map(s => box(s, d, origin)),
    anchors: stage.anchors.map(a => ({...a, position: shiftedPoint(a.position,d,origin)}))};
}

// A blueprint is projected only after its source passes component verification.
export function placementInFrame(p: WildsBlueprintPlacement, origin?: Origin): WildsBlueprintPlacement | null {
  const d = buildingOffset(p.transform.position, origin);
  if (!d || (!d.x && !d.z)) return d ? p : null;
  return {...p, transform: {...p.transform, position: shiftedPoint(p.transform.position, d, origin)},
    geometry: box(p.geometry,d,origin), interior: p.interior && box(p.interior,d,origin),
    anchors: p.anchors.map(a => ({...a, position: shiftedPoint(a.position,d,origin)})),
    collisionSolids: p.collisionSolids.map(s => box(s,d,origin))};
}

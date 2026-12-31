import { sameOrigin } from "./wilds-world-frame";
import { isDeeplyFrozenPlainProofData } from "./immutable-proof-data";
import {stageInFrame} from "./wilds-construction-frame";
import type {WorldPoint} from "./wilds-world-frame";
import {creationFrameOffset,offsetSolids} from "./creation/frame";
import {projectWildsBuildSceneryFootprints,wildsBuildSceneryClearedAt} from './wilds-build-scenery';
import { wildsProductionPlacementGradesGround } from './wilds-world-construction';
import { isWildsBuildingClearanceCandidate } from './wilds-building-clearance';
import { deeplyImmutable } from './wilds-construction-geometry';
import type { WildsWorldProjection } from './wilds-world-state';
import { compileWorldCreationSource, projectWildsCreationPersistence, type WildsCreationSourceRecord } from './creation/world-source';
import { constructionGeometryForCollections } from './wilds-construction-neighborhood';
import { wildsMountainFieldValue, WILDS_DISCOVERY_SITE_REGION_SIZE, type WildsMountainField, type WildsDiscoveryPhysicalNeighborhood } from './wilds-discovery-sites';
import type { CreationSolid } from './creation/geometry';
import { projectCreationPhysical } from './creation/projection';
import { creationFloorReference, creationUsesTerrainSupport, creationClearsNaturalScenery } from './creation/ground-placement';
import { frameHeight } from './wilds-addressed-terrain';
import { constructionProofDigest, freezeConstructionProof } from './wilds-construction-project';
import { canonicalPortableCardJson } from './portable-card';
import { wildsMaterialCustodian } from './wilds-world-state';
import { sampleWildsBuildGround, sampleWildsBuildGrading, WILDS_BUILD_FLAT_APRON, WILDS_BUILD_EDGE_BLEND } from './wilds-build-ground';

export type WildsConstructionTerrainPad = Readonly<{
  id: string; ownerId: string; sourceHead: string; center: Readonly<{ x: number; y: number; z: number }>;
  halfExtents: Readonly<{ x: number; z: number }>; yaw: number;
  clearsScenery?: true;
  /** Permanent original-source retirement after its building is withdrawn. */
  historicalScenery?: true;
  /** Positive finite history retains the connecting grade and exact pile floor. */
  retainedLaydown?: true;
}>;
// A worker can finish after the player has changed frames. Until its next
// result arrives, keep the last admitted grade under the same world position.
// Always derive from that snapshot so consecutive crossings never accumulate drift.
export function terrainPadsInFrame(pads: readonly WildsConstructionTerrainPad[], from: WorldPoint["origin"], to: WorldPoint["origin"]) {
  if (!pads.length) return pads;
  const d = creationFrameOffset({x:0,z:0,origin:from}, to);
  if (!d) return [];
  if (!d.x && !d.z) return pads;
  // Pad centers are local XYZ triples. The batch carries the origin once.
  return pads.map(pad => ({...pad, center: {x: pad.center.x + d.x, y: pad.center.y, z: pad.center.z + d.z}}));
}

const q = (value: number) => Math.round(value * 1_000_000) / 1_000_000;
const FLAT_APRON = WILDS_BUILD_FLAT_APRON, EDGE_BLEND = WILDS_BUILD_EDGE_BLEND;
function creationSupportsTerrain(source: WildsCreationSourceRecord) {
  return source.instance.spaceId === 'wildz.space.outer.v1' && !Object.values(source.instance.nodeStates).some(node => node.kind === 'equipment');
}
function footingPads(solids: readonly CreationSolid[], id: string, ownerId: string, sourceHead: string): WildsConstructionTerrainPad[] {
  const bottom = Math.min(...solids.map(solid => solid.center.y - solid.halfExtents.y));
  return solids.filter(solid => solid.center.y - solid.halfExtents.y <= bottom + .025).map(solid => ({
    id: `${id}:${solid.id}`, ownerId, sourceHead, center: { ...solid.center, y: q(bottom) },
    halfExtents: { x: solid.halfExtents.x, z: solid.halfExtents.z }, yaw: solid.yaw
  }));
}

const emptyCollection = Object.freeze({});
const constructionTerrainIdentities = new WeakMap<object, number>();
let constructionTerrainIdentitySequence = 0;
function constructionTerrainIdentity(value: object) {
  let identity = constructionTerrainIdentities.get(value);
  if (identity === undefined) { identity = ++constructionTerrainIdentitySequence; constructionTerrainIdentities.set(value, identity); }
  return identity;
}
export type WildsConstructionTerrainSource = Pick<WildsWorldProjection, 'creations' | 'creationEvents' | 'materialLots' | 'materialCustody'
  | 'applicationSourceCustody' | 'consumedMaterialLots' | 'constructionComponents' | 'constructionMaterialContributions'
  | 'constructionWorkContributions' | 'buildingClearances'>;
export function wildsConstructionTerrainSourceIsImmutable(world: WildsConstructionTerrainSource | null | undefined) {
  return [world?.creations, world?.creationEvents, world?.materialLots, world?.materialCustody, world?.applicationSourceCustody,
    world?.consumedMaterialLots, world?.constructionComponents, world?.constructionMaterialContributions,
    world?.constructionWorkContributions, world?.buildingClearances].every(value => deeplyImmutable(value ?? emptyCollection));
}
// These are the three loops that can emit pads in the projector below.
// Loose lots and contributions alone have no footing. Check every snapshot,
// including mutable imports and the transition back to an empty landscape.
export function hasConstructionTerrainInputs(world: WildsConstructionTerrainSource) {
  return [world.creations, world.constructionComponents, world.buildingClearances]
    .some(rows => rows && Object.keys(rows).length > 0);
}

/** Cheap render dependency only; the worker still verifies and projects the
 * exact admitted source. Frozen source collections share this token across
 * unrelated world updates; mutable sources include their snapshot identity. */
export function wildsConstructionTerrainSourceTrigger(world: WildsConstructionTerrainSource | null | undefined) {
  if (!world) return '';
  const collections = terrainCollections(world);
  const retained = retainedTerrainInputs(world, collections);
  if (retained) return retained;
  const ids = collections.map(constructionTerrainIdentity).join(':');
  return collections.every(Object.isFrozen) ? ids : `${ids}:${constructionTerrainIdentity(world as object)}`;
}
function terrainCollections(world: WildsConstructionTerrainSource) {
  return [world.creations, world.creationEvents, world.materialLots, world.materialCustody, world.applicationSourceCustody,
    world.consumedMaterialLots, world.constructionComponents, world.constructionMaterialContributions,
    world.constructionWorkContributions, world.buildingClearances].map(value => value ?? emptyCollection);
}

function retainedTerrainInputs(world: WildsConstructionTerrainSource, collections = terrainCollections(world)) {
  // A world refresh rebuilds the indexes even when it preserves every
  // received proof. Keep the ordered keys and exact immutable row identities
  // in the render dependency instead of sending those histories twice.
  if (world.creations && Object.keys(world.creations).length) {
    const indexes: unknown[][] = [];
    for (const table of collections) {
      const rows: unknown[] = [];
      const prototype = Object.getPrototypeOf(table);
      if (prototype !== Object.prototype && prototype !== null) break;
      const ids = Reflect.ownKeys(table);
      for (const id of ids) {
        const field = Object.getOwnPropertyDescriptor(table, id);
        if (typeof id !== "string" || !field?.enumerable || !("value" in field)
          || !(typeof field.value === "string" || (field.value && typeof field.value === "object"
            && isDeeplyFrozenPlainProofData(field.value)))) break;
        rows.push([id, typeof field.value === "string" ? field.value : constructionTerrainIdentity(field.value)]);
      }
      if (rows.length !== ids.length) break;
      indexes.push(rows);
    }
    if (indexes.length === collections.length) return JSON.stringify(indexes);
  }
  return undefined;
}

// The initial pose already required this exact terrain. Share its frozen
// pads with the renderer without posting the complete worker histories a
// second time. Only one opening is retained per immutable first record.
const openingTerrain = new WeakMap<WildsCreationSourceRecord, {
  inputs: string; origin?: WorldPoint["origin"]; pads: readonly WildsConstructionTerrainPad[];
}>();

export function projectOpeningConstructionTerrain(world: WildsWorldProjection, origin?: WorldPoint["origin"]) {
  const rows = Object.values(world.creations ?? {});
  if (!rows.length || Object.keys(world.applicationSourceCustody ?? {}).length)
    return projectWildsConstructionTerrain(world, origin);
  const inputs = retainedTerrainInputs(world);
  // Repeated owner projections need the same ground as the first pose.
  // A different frame, mutable input or changed custody must project anew.
  const previous = inputs && openingTerrain.get(rows[0]);
  if (previous && previous.inputs===inputs && sameOrigin(origin,previous.origin)) return previous.pads;
  const pads = projectWildsConstructionTerrain(world, origin);
  if (inputs && rows.every(row => [row, ...row.history ?? []].every(record =>
    record.command.workerSources.every(worker => !worker.custody)))) {
    openingTerrain.set(rows[0], { inputs, origin: origin && { ...origin }, pads });
  }
  return pads;
}

export function readOpeningConstructionTerrain(world: WildsConstructionTerrainSource, origin?: WorldPoint["origin"]) {
  const first = Object.values(world.creations ?? {})[0];
  const entry = first && openingTerrain.get(first);
  if (entry && sameOrigin(origin, entry.origin) && retainedTerrainInputs(world) === entry.inputs) return entry.pads;
}

export function wildsConstructionTerrainSourceKey(world: WildsConstructionTerrainSource | null | undefined) {
  const heads = (collection: Readonly<Record<string, { head: string }>>) => Object.entries(collection).map(([id, record]) => [id, record.head]).sort((a, b) => a[0].localeCompare(b[0]));
  return world ? canonicalPortableCardJson({
    creations: Object.entries(world.creations ?? {}).filter(([, source]) => creationSupportsTerrain(source)).sort(([a], [b]) => a.localeCompare(b)).map(([id, source]) => [id,
      source.instance.head, source.commandDigest, source.ruleHead, source.instance.ownerId,
      source.instance.embeddedResources.map(ref => {
        const lot = world.materialLots[ref.id];
        return [ref.id, lot?.head ?? null, lot ? wildsMaterialCustodian(world, lot) : null, world.consumedMaterialLots[ref.id] ?? null];
      })]),
    clearances: world.buildingClearances ?? null, components: heads(world.constructionComponents), materials: heads(world.constructionMaterialContributions), work: heads(world.constructionWorkContributions)
  }) : '';
}
/** Cache solely by immutable source/custody collections. Draft project maps do
 * not affect the landscape. Mutable imports always execute the full verifier. */
export function createWildsConstructionLandscapeCache<T>() {
  type Entry = { children: WeakMap<object, Entry>; value?: T };
  const root: Entry = { children: new WeakMap() };
  return (world: WildsWorldProjection, compute: () => T): T => {
    const collections = [world.creations, world.creationEvents, world.materialLots, world.materialCustody,
      world.applicationSourceCustody, world.consumedMaterialLots, world.constructionComponents,
      world.constructionMaterialContributions, world.constructionWorkContributions, world.burrows, world.buildingClearances]
      .map(value => value ?? emptyCollection);
    if (!collections.every(value => deeplyImmutable(value))) return compute();
    let entry = root;
    for (const collection of collections) {
      let next = entry.children.get(collection);
      if (!next) { next = { children: new WeakMap() }; entry.children.set(collection, next); }
      entry = next;
    }
    if (entry.value === undefined) entry.value = compute();
    return entry.value;
  };
}
const terrainProjectionCache = createWildsConstructionLandscapeCache<readonly WildsConstructionTerrainPad[]>();
export function projectWildsConstructionTerrain(world: WildsWorldProjection,origin?:WorldPoint["origin"]): readonly WildsConstructionTerrainPad[] {
  if (origin) return freezeConstructionProof(projectWildsConstructionTerrainUncached(world,origin));
  return terrainProjectionCache(world, () => freezeConstructionProof(projectWildsConstructionTerrainUncached(world)));
}

/** Landscape is a disposable projection of admitted paid construction. It has
 * no separate save, ownership, receipt, database row, or mutation authority. */
function projectWildsConstructionTerrainUncached(world: WildsWorldProjection,origin?:WorldPoint["origin"]): WildsConstructionTerrainPad[] {
  const pads: WildsConstructionTerrainPad[] = [], protectedPads: WildsConstructionTerrainPad[] = [];
  const creations = projectWildsCreationPersistence(world).creations;
  for (const source of Object.values(creations)) {
    if (!creationSupportsTerrain(source) || creationFloorReference(source.command.context)) continue;
    const delta = creationFrameOffset(source.instance.pose.position,origin);
    if (!delta) continue;
    const plan = compileWorldCreationSource(source);
    const physical = projectCreationPhysical(source.instance, source.command.definition, plan);
    const footings = footingPads(offsetSolids(physical.solids,delta), source.instance.instanceId, source.instance.ownerId, source.instance.head);
    if (creationUsesTerrainSupport(source.command.context)) pads.push(...footings.map(pad=>creationClearsNaturalScenery(source.command.context)?{...pad,clearsScenery:true as const}:pad));
    else protectedPads.push(...footings.filter(pad => Math.abs(pad.center.y - sampleWildsBuildGround(pad.center.x, pad.center.z,origin).elevation) <= .65));
  }
  const geometry = constructionGeometryForCollections(world.constructionMaterialContributions, world.constructionWorkContributions);
  for (const component of Object.values(world.constructionComponents)) {
    if ((component.evidence.spaceId ?? 'wildz.space.outer.v1') !== 'wildz.space.outer.v1'
      || !['foundation', 'floor', 'path', 'garden', 'workshop'].includes(component.kind)) continue;
    const built = stageInFrame(component, geometry, origin);
    if (!built) continue;
    if (component.evidence.physical.groundSupport === 'wildz.build-ground.v2' && !wildsProductionPlacementGradesGround(component.evidence, component.kind)) continue;
    if (!built.solids.length) continue;
    const footings = footingPads(built.solids.map(solid => ({ ...solid, yaw: 0 })), component.componentId, component.ownerReceizId, component.head);
    if (component.evidence.physical.groundSupport) pads.push(...footings.map(pad=>component.evidence.physical.groundSupport==='wildz.build-ground.v2'?{...pad,clearsScenery:true as const}:pad));
    else protectedPads.push(...footings.filter(pad => Math.abs(pad.center.y - sampleWildsBuildGround(pad.center.x, pad.center.z,origin).elevation) <= .65));
  }
  // A new grading blend cannot erode a neighbouring legacy building's real
  // footing. Unrelated old sources retain their original landscape and heads.
  pads.push(...protectedPads.filter(old => wildsConstructionTerrainPadsInBounds(pads,
    old.center.x - old.halfExtents.x, old.center.z - old.halfExtents.z,
    old.center.x + old.halfExtents.x, old.center.z + old.halfExtents.z).length > 0));
  for (const clearance of Object.values(world.buildingClearances ?? {})) {
    if (!isWildsBuildingClearanceCandidate(clearance)) continue;
    for (const [index, footprint] of clearance.footprints.entries()) {
      if (pads.some(pad => pad.clearsScenery && constructionProofDigest({ center: pad.center, halfExtents: pad.halfExtents, yaw: pad.yaw }) === constructionProofDigest(footprint))) continue;
      pads.push({ ...footprint, center: { ...footprint.center }, halfExtents: { ...footprint.halfExtents }, id: `clearance:${clearance.clearanceId}:${index}`, ownerId: clearance.buildingOwnerId,
        sourceHead: clearance.buildingHead, clearsScenery: true, historicalScenery: true,
        ...(clearance.sources.some(source => source.remaining > 0) ? { retainedLaydown: true as const } : {}) });
    }
    // Fixed pile positions also retain their exact floor when a side was laid
    // down beyond the original flat apron. No source is added or refilled here.
    for (const source of clearance.sources.filter(source => source.remaining > 0)) {
      pads.push({ id: `clearance:${clearance.clearanceId}:laydown:${source.sourceId}`, ownerId: clearance.buildingOwnerId,
        sourceHead: clearance.buildingHead, center: { ...source.position }, halfExtents: { x: .45, z: .45 }, yaw: 0, retainedLaydown: true });
    }
  }
  return pads.sort((left, right) => left.id.localeCompare(right.id));
}

/** Worker snapshots clone unchanged sources. Retain pad identity when inventory
 * or time changes so streaming meshes and their textures are not rebuilt.
 * The input is an admitted snapshot: compact current heads select work here;
 * the projection verifies full source/history only when that selection changes. */
export function createWildsConstructionTerrainSelector() {
  let sourceSignature = '', padSignature = '', pads: readonly WildsConstructionTerrainPad[] = Object.freeze([]);
  return (world: WildsWorldProjection | null | undefined) => {
    const nextSource = wildsConstructionTerrainSourceKey(world);
    const immutable = wildsConstructionTerrainSourceIsImmutable(world);
    if (immutable && nextSource === sourceSignature) return pads;
    const next = world ? projectWildsConstructionTerrain(world) : [], signature = canonicalPortableCardJson(next);
    sourceSignature = nextSource;
    if (signature !== padSignature) { padSignature = signature; pads = Object.freeze(next); }
    return pads;
  };
}

export function wildsConstructionTerrainPadsInBounds(pads: readonly WildsConstructionTerrainPad[], minX: number, minZ: number, maxX: number, maxZ: number) {
  return pads.filter(pad => {
    const c = Math.abs(Math.cos(pad.yaw)), s = Math.abs(Math.sin(pad.yaw)),
      hx = c * pad.halfExtents.x + s * pad.halfExtents.z + FLAT_APRON + EDGE_BLEND,
      hz = s * pad.halfExtents.x + c * pad.halfExtents.z + FLAT_APRON + EDGE_BLEND;
    return pad.center.x + hx >= minX && pad.center.x - hx <= maxX && pad.center.z + hz >= minZ && pad.center.z - hz <= maxZ;
  });
}

const gradingPads = new WeakMap<readonly WildsConstructionTerrainPad[], readonly WildsConstructionTerrainPad[]>();
/** Retired scenery still removes trees, but collected history has no floor to grade. */
export function wildsConstructionGradingPads(pads: readonly WildsConstructionTerrainPad[]): readonly WildsConstructionTerrainPad[] {
  const cached = gradingPads.get(pads);
  if (cached) return cached;
  const next = pads.every(pad => !pad.historicalScenery || pad.retainedLaydown)
    ? pads : pads.filter(pad => !pad.historicalScenery || pad.retainedLaydown);
  if (deeplyImmutable(pads)) gradingPads.set(pads, Object.freeze(next));
  return next;
}
export function sampleWildsConstructionTerrainAt(pads: readonly WildsConstructionTerrainPad[], x: number, z: number, fallback: number): number {
  return sampleWildsBuildGrading(wildsConstructionGradingPads(pads), x, z, fallback);
}

/** Rebuild only affected mountain meshes. These same nodes drive mountain
 * rendering, collision, camera, water transitions and grounded movement. */
export function composeWildsConstructionTerrain(physical: WildsDiscoveryPhysicalNeighborhood, pads: readonly WildsConstructionTerrainPad[]): WildsDiscoveryPhysicalNeighborhood {
  if (!pads.length) return physical;
  const local = wildsConstructionTerrainPadsInBounds(pads,
    (physical.regionX - 1) * WILDS_DISCOVERY_SITE_REGION_SIZE, (physical.regionZ - 1) * WILDS_DISCOVERY_SITE_REGION_SIZE,
    (physical.regionX + 2) * WILDS_DISCOVERY_SITE_REGION_SIZE, (physical.regionZ + 2) * WILDS_DISCOVERY_SITE_REGION_SIZE);
  if (!local.length) return physical;
  const grading = local.filter(pad => !pad.historicalScenery || pad.retainedLaydown);
  // Keep the original ridge grid and its grip clearances. A held build can
  // cut into the skirt, but it must never push rock up through a landing.
  const climbingLandmarks = physical.climbingLandmarks?.map(landmark => {
    const {ridge} = landmark;
    const relevant = wildsConstructionTerrainPadsInBounds(grading, ridge.center.x - ridge.halfExtents.x,
      ridge.center.z - ridge.halfExtents.z, ridge.center.x + ridge.halfExtents.x, ridge.center.z + ridge.halfExtents.z);
    if (!relevant.length) return landmark;
    const nodes = ridge.nodes.map(node => {
      const topY = Math.min(node.topY, sampleWildsBuildGrading(relevant, node.x, node.z, node.topY));
      return topY === node.topY ? node : {...node, topY, baseY: Math.min(node.baseY, topY)};
    });
    return {...landmark, ridge: {...ridge, nodes}};
  });
  const mountainFields = physical.mountainFields.map(field => {
    const relevant = wildsConstructionTerrainPadsInBounds(grading, field.center.x - field.halfExtents.x, field.center.z - field.halfExtents.z,
      field.center.x + field.halfExtents.x, field.center.z + field.halfExtents.z);
    if (!relevant.length) return field;
    const columns = Math.max(field.columns, Math.ceil(field.halfExtents.x * 4) + 1),
      rows = Math.max(field.rows, Math.ceil(field.halfExtents.z * 4) + 1), nodes = [];
    for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
      const x = field.center.x - field.halfExtents.x + column / (columns - 1) * field.halfExtents.x * 2,
        z = field.center.z - field.halfExtents.z + row / (rows - 1) * field.halfExtents.z * 2,
        original = wildsMountainFieldValue(field, x, z, 'topY'), topY = sampleWildsBuildGrading(relevant, x, z, original);
      nodes.push({ x: q(x), z: q(z), baseY: Math.min(wildsMountainFieldValue(field, x, z, 'baseY'), topY), topY });
    }
    let minimum = Infinity, maximum = -Infinity;
    for (const node of nodes) { minimum = Math.min(minimum, node.baseY, node.topY); maximum = Math.max(maximum, node.topY); }
    return { ...field, columns, rows, nodes, center: { ...field.center, y: (minimum + maximum) / 2 },
      halfExtents: { ...field.halfExtents, y: (maximum - minimum) / 2 } };
  });
  // Additional fields provide the same floor to movement and water transition
  // logic where the original landscape had no authored mountain mesh.
  for (const pad of grading) {
    const c = Math.abs(Math.cos(pad.yaw)), s = Math.abs(Math.sin(pad.yaw)),
      hx = c * pad.halfExtents.x + s * pad.halfExtents.z + FLAT_APRON + EDGE_BLEND,
      hz = s * pad.halfExtents.x + c * pad.halfExtents.z + FLAT_APRON + EDGE_BLEND,
      columns = Math.ceil(hx * 4) + 1, rows = Math.ceil(hz * 4) + 1;
    const minX = pad.center.x - hx, maxX = pad.center.x + hx, minZ = pad.center.z - hz, maxZ = pad.center.z + hz;
    // Terrain grading only has an effect inside this pad's blend footprint.
    // Restrict each grid sample to those planes so building a new floor does
    // not repeatedly scan every distant pad and mountain in the world region.
    const nearbyGrading = wildsConstructionTerrainPadsInBounds(grading, minX, minZ, maxX, maxZ);
    const nearbyMountains = physical.mountainFields.filter(field => field.spaceId === 'wildz.space.outer.v1'
      && field.center.x + field.halfExtents.x >= minX && field.center.x - field.halfExtents.x <= maxX
      && field.center.z + field.halfExtents.z >= minZ && field.center.z - field.halfExtents.z <= maxZ);
    const nodes: WildsMountainField['nodes'][number][] = [];
    let minimum = Infinity, maximum = -Infinity;
    for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
      const x = q(pad.center.x - hx + column / (columns - 1) * hx * 2),
        z = q(pad.center.z - hz + row / (rows - 1) * hz * 2);
      let original = frameHeight(x, z, physical.origin), mountain = -Infinity;
      for (const field of nearbyMountains) { const y = wildsMountainFieldValue(field, x, z, 'topY'); if (Number.isFinite(y)) mountain = Math.max(mountain, y); }
      if (Number.isFinite(mountain)) original = mountain;
      const topY = sampleWildsBuildGrading(nearbyGrading, x, z, original);
      minimum = Math.min(minimum, original, topY); maximum = Math.max(maximum, original, topY);
      nodes.push({ x, z, baseY: Math.min(original, topY), topY });
    }
    mountainFields.push({ id: `construction-terrain:${pad.id}`, siteKey: `construction-terrain:${pad.id}`,
      spaceId: 'wildz.space.outer.v1', center: { x: pad.center.x, y: (minimum + maximum) / 2, z: pad.center.z },
      halfExtents: { x: hx, y: (maximum - minimum) / 2, z: hz }, columns, rows, nodes });
  }
  // Own only the derived footprint; mutable callers remain independently
  // observable and cannot invalidate a cached movement index by mutation.
  const constructionClearance=projectWildsBuildSceneryFootprints(local.filter(pad=>pad.clearsScenery));
  const sceneryClearance=physical.sceneryClearance?.length ? Object.freeze([...physical.sceneryClearance,...constructionClearance]) : constructionClearance;
  const solids=physical.solids.filter(solid=>!solid.id.startsWith('waterfall-chute:')||!wildsBuildSceneryClearedAt(constructionClearance,solid.center.x,solid.center.z,Math.hypot(solid.halfExtents.x,solid.halfExtents.z)));
  return { ...physical, climbingLandmarks, mountainFields,solids, sceneryClearance, surfaces: [...physical.surfaces, ...grading.map(pad => ({
    id: `construction-terrain:${pad.id}`, siteKey: `construction-terrain:${pad.id}`, spaceId: 'wildz.space.outer.v1',
    kind: 'terrain-overlay' as const, center: pad.center, halfExtents: { ...pad.halfExtents, y: 0 }, yaw: pad.yaw, flooded: false
  }))] };
}

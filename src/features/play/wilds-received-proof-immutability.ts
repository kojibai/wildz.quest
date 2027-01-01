import type { PlayState } from "./game-state";
import { yieldWildzForeground } from "../../lib/performance/wildz-foreground-yield";
import { prepareCreationWorldCustody } from './creation/world-worker-custody';

import { WILDS_WORLD_TRANSFER_PROOF_MAPS } from "./wilds-held-archive";
export { WILDS_WORLD_TRANSFER_PROOF_MAPS };
const retainedProofs = new WeakSet<object>();

/** Copy only the mutable index. Retained rows are already deeply frozen plain
 * data. A caller-owned or malformed row needs the ordinary comparison path. */
export function retainedProofIndex<T extends object>(table: T, name?:WorldProofKey): T | undefined {
  const prototype = Object.getPrototypeOf(table);
  if (prototype !== Object.prototype && prototype !== null) return;
  for (const key of Reflect.ownKeys(table)) {
    const field = Object.getOwnPropertyDescriptor(table, key);
    if (typeof key !== "string" || !field?.enumerable || !("value" in field)) return;
    if (!retainedProofs.has(field.value) && !(typeof field.value==="string" &&
        (name==="consumedMaterialLots" || name==="reservedMaterialLots" || name==="storedMaterialLots"))) return;
  }
  return Object.freeze({...table});
}

type World = PlayState["ownedWorldAdditions"];
export type WorldProofKey = typeof WILDS_WORLD_TRANSFER_PROOF_MAPS[number];
type WorldProofBase = Partial<Pick<World,WorldProofKey>>;

// Both worker protocols snapshot the caller's mutable maps at dispatch.
// Only exact retained rows in the same order can omit a table in transit.
export function worldProofBase(world: WorldProofBase, keys: readonly WorldProofKey[] = WILDS_WORLD_TRANSFER_PROOF_MAPS) {
  const held: WorldProofBase = {};
  for (const key of keys) {
    if (!WILDS_WORLD_TRANSFER_PROOF_MAPS.includes(key)) throw Error("wildz_world_proof_key_invalid");
    const table = world?.[key];
    const index = table && retainedProofIndex(table,key);
    if (index && Object.keys(index).length) Object.assign(held,{[key]:index});
  }
  return held;
}

export function sharedWorldProofs(prior: WorldProofBase | undefined, current: WorldProofBase) {
  if (!prior) return [];
  return WILDS_WORLD_TRANSFER_PROOF_MAPS.filter(key=>{
    const a = prior[key], b = current[key];
    if (!a || !b) return false;
    if (a===b) return true;
    const keys = Object.keys(a), other = Object.keys(b);
    return keys.length === other.length && keys.every((id,i)=>id===other[i] && a[id]===b[id]);
  });
}

export function omitWorldProofs(world:World, keys:WorldProofKey[]) {
  if (!keys.length) return world;
  const out = {...world};
  for (const key of keys) out[key] = {};
  return out;
}

export function restoreWorldProofs(world:World, held:WorldProofBase, keys:WorldProofKey[]) {
  if (!Array.isArray(keys) || !keys.length) throw Error("wildz_world_proof_base_invalid");
  const out = {...world};
  for (const key of keys) {
    const empty = out[key];
    if (!WILDS_WORLD_TRANSFER_PROOF_MAPS.includes(key) || !held[key] || !empty ||
        Object.getPrototypeOf(empty)!==Object.prototype || Reflect.ownKeys(empty).length)
      throw Error("wildz_world_proof_base_invalid");
    Object.assign(out,{[key]:{...held[key]}});
  }
  return out;
}

type Rows = [string, unknown][];
type GeometryContext = { components: Rows; material: Rows; work: Rows };
const preparedGeometry = new WeakMap<object, GeometryContext>();
const sameRows = (left: Rows, right: Rows) => left.length === right.length && left.every(([key, row], index) => right[index]?.[0] === key && right[index]?.[1] === row);

/** Snapshot mutable maps without cloning private immutable proofs a second
 * time on the main thread. Unprepared caller data is still copied in full. */
export function cloneRetainedWildsWorldProofs<T extends object>(world: T): T {
  const plain = { ...world } as Record<string, unknown>;
  const tables = new Map<string, object>();
  for (const key of WILDS_WORLD_TRANSFER_PROOF_MAPS) {
    const table = Object.getOwnPropertyDescriptor(world, key)?.value;
    if (!table || typeof table !== "object" || Array.isArray(table)) continue;
    tables.set(key, table);
    delete plain[key];
  }
  const copy = structuredClone(plain);
  for (const [key, table] of tables) copy[key] = Object.fromEntries(Object.entries(table).map(([id, row]) => [id,
    row && typeof row === "object" && retainedProofs.has(row) ? row : structuredClone(row)]));
  return copy as T;
}
/** Prepare the first verified geometry in yielding slices before publishing a
 * received world. Subsequent synchronous render selectors reuse the same rows. */
export async function prepareReceivedWildsWorldProofs<T>(projection: T, options: { cancelled?(): boolean } = {}): Promise<T> {
  if (options.cancelled?.()) return projection;
  if (!projection || typeof projection !== "object") return projection;
  // Worker delivery previously walked every proof before its first yield.
  // Keep a row atomic, and hand input back between rows in large snapshots.
  let started = performance.now();
  for (const row of receivedRows(projection)) {
    freezePlainProof(row);
    if (performance.now() - started >= 2) {
      await yieldWildzForeground();
      if (options.cancelled?.()) return projection;
      started = performance.now();
    }
  }
  const world = projection as unknown as import("./wilds-world-state").WildsWorldProjection;
  await prepareCreationWorldCustody(world.creations);
  if (options.cancelled?.()) return projection;
  const rows = Object.getOwnPropertyDescriptor(projection, "constructionComponents");
  if (!rows || !("value" in rows) || !rows.value || typeof rows.value !== "object") return projection;
  const components = Object.entries(rows.value) as Rows;
  if (!components.length) return projection;
  const context = { components, material: Object.entries(world.constructionMaterialContributions ?? {}), work: Object.entries(world.constructionWorkContributions ?? {}) };
  const first = components[0]?.[1];
  const previous = first && typeof first === "object" ? preparedGeometry.get(first) : undefined;
  if (previous && sameRows(previous.components, components) && sameRows(previous.material, context.material) && sameRows(previous.work, context.work)) return projection;
  const { createWildsConstructionGeometryProjector } = await import("./wilds-construction-geometry");
  const project = createWildsConstructionGeometryProjector(Object.values(world.constructionMaterialContributions ?? {}), Object.values(world.constructionWorkContributions ?? {}));
  const yieldToRendering = () => new Promise<void>(resolve => setTimeout(resolve, 0));
  await yieldToRendering();
  let sliceStarted = performance.now();
  for (const [, component] of components) {
    if (options.cancelled?.()) return projection;
    try { project(component as Parameters<typeof project>[0]); } catch { /* Normal admission rejects malformed evidence; preparation grants no authority. */ }
    if (performance.now() - sliceStarted >= 3) { await yieldWildzForeground(); sliceStarted = performance.now(); }
  }
  if (first && typeof first === "object" && [components, context.material, context.work].every(group => group.every(([, row]) => row && typeof row === "object" && retainedProofs.has(row)))) preparedGeometry.set(first, context);
  return projection;
}

/** Freeze private JSON/worker proof rows once after transfer. This grants no
 * authority: normal admission still validates every proof before using it.
 * Projection maps stay mutable, and caller-owned input must not enter here. */
export function retainReceivedWildsWorldProofs<T>(projection: T): T {
  if (!projection || typeof projection !== "object") return projection;
  for (const row of receivedRows(projection)) freezePlainProof(row);
  return projection;
}

function* receivedRows(projection: object) {
  for (const key of WILDS_WORLD_TRANSFER_PROOF_MAPS) {
    const table = Object.getOwnPropertyDescriptor(projection, key);
    if (!table || !("value" in table) || !table.value || typeof table.value !== "object") continue;
    for (const id of Object.getOwnPropertyNames(table.value)) {
      const row = Object.getOwnPropertyDescriptor(table.value, id);
      if (row && "value" in row && row.value && typeof row.value === "object"
        && !retainedProofs.has(row.value)) yield row.value;
    }
  }
}

function freezePlainProof(value: unknown) {
  if (value && typeof value === "object" && retainedProofs.has(value)) return;
  const objects = new Set<object>(), active = new Set<object>();
  const inspect = (item: unknown, depth: number): boolean => {
    if (item === null || typeof item === "string" || typeof item === "boolean") return true;
    if (typeof item === "number") return Number.isFinite(item);
    if (typeof item !== "object" || depth > 64 || active.has(item)) return false;
    if (objects.has(item)) return true;
    const array = Array.isArray(item), prototype = Object.getPrototypeOf(item);
    if (array ? prototype !== Array.prototype : prototype !== Object.prototype && prototype !== null) return false;
    const keys = Reflect.ownKeys(item);
    active.add(item);
    // Dense arrays enumerate their indices first and length last. Inspect
    // descriptors individually so no second descriptor table is allocated.
    for (let index = 0; index < keys.length; index++) {
      const key = keys[index]!;
      if (typeof key !== "string" || key === "toJSON") return false;
      const descriptor = Object.getOwnPropertyDescriptor(item, key);
      if (!descriptor || !("value" in descriptor)) return false;
      if (array && index === keys.length - 1) {
        if (key !== "length" || descriptor.value !== index) return false;
      } else if (!descriptor.enumerable || (array && key !== String(index))) return false;
      if (!inspect(descriptor.value, depth + 1)) return false;
    }
    active.delete(item);
    objects.add(item);
    return true;
  };
  // Inspect the entire row before changing any part of malformed input.
  try { if (inspect(value, 0)) for (const object of objects) { Object.freeze(object); retainedProofs.add(object); } } catch { /* Malformed data still reaches its ordinary verifier. */ }
}

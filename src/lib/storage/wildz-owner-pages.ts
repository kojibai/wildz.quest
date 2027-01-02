import type { OpenedSaveSource } from "../performance/wildz-durable-save-projection";
import { shareCreationBodies } from "./wildz-creation-bodies";
import { parsePinnedProofPage } from "../../features/play/immutable-proof-data";

// Transport a single private IndexedDB read. No page is a game save or a
// verified inventory. Only the existing owner reader consumes the result.
const columns = ["inventory", "adventureConditions", "hearttreeConditions", "livingProgress"] as const;
type Column = typeof columns[number];
type Fields = Record<string, unknown>;
type Frame =
  | { kind: "whole"; value: unknown }
  | { kind: "start"; value: Fields; counts: Record<Column, number> }
  | { kind: Column; offset: number; rows: unknown[] }
  | { kind: "inventory"; offset: number; json: string[] }
  | { kind: Exclude<Column, "inventory">; offset: number; table: string }
  | { kind: "end" };

function record(value: unknown): value is Fields {
  return !!value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype;
}

// Only used on the worker's private structured clone. IndexedDB restores
// plain objects with enumerable data properties. Fall back to native clone
// for any value that would be changed by JSON, including binary media.
function jsonTree(value: unknown, depth = 0): boolean {
  if (depth > 64) return false;
  if (value === null || typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value) && !Object.is(value, -0);
  if (Array.isArray(value)) {
    if (Object.keys(value).length !== value.length) return false;
    for (let i = 0; i < value.length; i++) if (!Object.hasOwn(value, i) || !jsonTree(value[i], depth + 1)) return false;
    return true;
  }
  if (!record(value)) return false;
  for (const key of Object.keys(value)) if (!jsonTree(value[key], depth + 1)) return false;
  return true;
}

export function* ownerPages(value: unknown): Generator<Frame> {
  const state = record(value) && value.playState;
  if (!record(value) || !record(state) || !Array.isArray(state.inventory) || state.inventory.length < 64 ||
      !record(state.adventureConditions) || !record(state.hearttreeConditions)) {
    yield { kind: "whole", value };
    return;
  }
  const progress = record(state.livingProgress) ? state.livingProgress : undefined;
  const tables = {
    livingProgress: progress ? Object.entries(progress) : [],
    inventory: state.inventory,
    adventureConditions: Object.entries(state.adventureConditions),
    hearttreeConditions: Object.entries(state.hearttreeConditions)
  };
  const world = shareCreationBodies(state.ownedWorldAdditions);
  yield { kind: "start", value: { ...value, playState: { ...state,
    ...(world !== state.ownedWorldAdditions && { ownedWorldAdditions: world }), inventory: [], adventureConditions: {},
    hearttreeConditions: {}, ...(progress && { livingProgress: {} }) } },
    counts: { inventory: tables.inventory.length, livingProgress: tables.livingProgress.length, adventureConditions: tables.adventureConditions.length,
      hearttreeConditions: tables.hearttreeConditions.length } };
  for (const kind of columns) {
    const size = kind === "inventory" ? 64 : 256;
    for (let offset = 0; offset < tables[kind].length; offset += size) {
      const rows = tables[kind].slice(offset, offset + size);
      if (!jsonTree(rows)) yield { kind, offset, rows };
      else if (kind === "inventory") {
        // Count encoded characters too. A single older creature can carry
        // more history than an entire page of new cards.
        let json: string[] = [], chars = 0, at = offset;
        for (const row of rows) {
          const text = JSON.stringify(row);
          if (json.length && chars + text.length > 1024 * 1024) {
            yield {kind, offset: at, json};
            at += json.length;
            json = [];
            chars = 0;
          }
          json.push(text);
          chars += text.length;
        }
        if (json.length) yield {kind, offset: at, json};
      }
      else yield { kind, offset, table: JSON.stringify(rows) };
    }
  }
  yield { kind: "end" };
}

// This only tracks JSON copying, never admission. On the first normalization
// the private condition tables already have the same isolation as a JSON
// round trip. All other inputs retain the ordinary serializer.
const privateTables = new WeakSet<object>();
export function takeOpeningTable(table: object) {
  return privateTables.delete(table);
}

export function receiveOwnerPages(onCards: (cards: unknown[]) => void) {
  let start: Extract<Frame, { kind: "start" }> | undefined;
  let done = false;
  const nativeTables = new Set<Column>();
  const seen = { inventory: 0, livingProgress: 0, adventureConditions: 0, hearttreeConditions: 0 };
  const invalid = () => { throw Error("wildz_owner_read_incomplete"); };
  return (frame: Frame): { value: unknown } | undefined => {
    if (done || !frame) return invalid();
    if (frame.kind === "whole") {
      if (start) return invalid();
      done = true;
      return { value: frame.value };
    }
    if (frame.kind === "start") {
      if (start || !record(frame.value?.playState) || columns.some(k => !Number.isSafeInteger(frame.counts[k]) ||
          frame.counts[k] < 0) || frame.counts.inventory < 64) return invalid();
      const state = frame.value.playState;
      if (!Array.isArray(state.inventory) || state.inventory.length ||
          !record(state.adventureConditions) || Object.keys(state.adventureConditions).length ||
          !record(state.hearttreeConditions) || Object.keys(state.hearttreeConditions).length) return invalid();
      const progress = record(state.livingProgress);
      if (progress ? Object.keys(state.livingProgress as Fields).length : frame.counts.livingProgress) return invalid();
      start = { ...frame, counts: { ...frame.counts }, value: { ...frame.value,
        playState: { ...state, inventory: [], adventureConditions: {}, hearttreeConditions: {},
          ...(progress && { livingProgress: {} }) } } };
      return;
    }
    if (!start) return invalid();
    if (frame.kind === "end") {
      const { counts } = start;
      if (columns.some(k => seen[k] !== counts[k])) return invalid();
      done = true;
      const state = start.value.playState as Fields;
      for (const kind of columns) {
        if (kind !== "inventory" && !nativeTables.has(kind) && record(state[kind])) privateTables.add(state[kind]);
      }
      return { value: start.value };
    }
    const { kind, offset } = frame;
    const rows = "json" in frame ? parsePinnedProofPage(frame.json) : "table" in frame ? JSON.parse(frame.table) as unknown[] : frame.rows;
    if (!columns.includes(kind) || !Array.isArray(rows) || !rows.length || offset !== seen[kind] ||
        offset + rows.length > start.counts[kind]) return invalid();
    const state = start.value.playState as Fields;
    if (kind === "inventory") {
      onCards(rows);
      (state.inventory as unknown[]).push(...rows);
    } else {
      if ("rows" in frame) nativeTables.add(kind);
      const table = state[kind] as Fields;
      for (const row of rows) {
        if (!Array.isArray(row) || row.length !== 2 || typeof row[0] !== "string" || Object.hasOwn(table, row[0])) return invalid();
        if (row[0] === "__proto__") Object.defineProperty(table, row[0], { value: row[1], writable: true, enumerable: true, configurable: true });
        else table[row[0]] = row[1];
      }
    }
    seen[kind] += rows.length;
  };
}


// The worker posts structured clones. Neither a caller nor a worker message
// can supply the source retained for writing. Release non-save columns as
// soon as the last page leaves and only pin rows if a save actually arrives.
export function openingTransfer(value:unknown,retain:(state:Fields)=>void){
  let pages:ReturnType<typeof ownerPages>|undefined=ownerPages(value);
  let next=pages.next();
  let source:OpenedSaveSource|undefined;
  if(record(value)&&record(value.playState)&&!next.done&&next.value.kind==="start"){
    const {inventory,actionHistory,quarantinedInventory}=value.playState;
    const {ownedWorldAdditions}=next.value.value.playState as Fields;
    source={keyId:value.keyId as string,actorId:value.actorId as string,version:crypto.randomUUID(),
      playState:{inventory,actionHistory,quarantinedInventory,ownedWorldAdditions} as OpenedSaveSource["playState"]};
  }
  return {
    send(){
      if(!pages||next.done)throw Error("wildz_owner_read_finished");
      if(next.value.kind==="end"&&source){
        pages=undefined;
        self.postMessage({kind:"end",version:source.version});
        return true;
      }
      self.postMessage(next.value);
      next=pages.next();
      return false;
    },
    take(){
      const held=source;
      source=undefined;
      if(held)retain(held.playState);
      return held;
    }
  };
}

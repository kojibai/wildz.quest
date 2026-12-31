import { retainedHistory } from "../../features/play/wallet/wilds-activity-history";
import { isDeeplyFrozenPlainProofData } from "../../features/play/immutable-proof-data";
import { isAdmittedWildsCard } from "../../features/play/admitted-inventory";
import { retainedProofIndex } from "../../features/play/wilds-received-proof-immutability";
import { PLAYER_SEGMENT_CHARS } from "./wildz-player-state-transport";

export type StagePlayerRun = (run:string, index:number) => Promise<unknown>;
type Receipt = { digest:string; segment:unknown };
type Retained = { prefix:string; rows: object[]; keys: string[]; start:number; end:number };
type Bound = { player: { playState: object }; binding: unknown };

async function fingerprint(text:string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2,"0")).join("");
}

// This encodes the already bound JSON for transport. Group the large tables
// before moving fields so an extra digit in x or a timestamp cannot shift
// every following byte. No projection, receipt or index grants admission.
function* fields(value: object, omit: string[], leadingComma: boolean) {
  for (const [name, child] of Object.entries(value)) {
    if (omit.includes(name) || child === undefined) continue;
    yield (leadingComma ? "," : "") + JSON.stringify(name) + ":";
    yield* pieces(child);
    leadingComma = true;
  }
}

function* pieces(value: unknown): Generator<string> {
  if (Array.isArray(value)) {
    yield "[";
    for (let i=0; i<value.length; i++) {
      if (i) yield ",";
      // Keep a long action history or a set of carried cards out of
      // a single intermediate string. A row is the unit of encoding.
      yield JSON.stringify(value[i]) ?? "null";
    }
    yield "]";
  } else if (value && typeof value === "object") {
    yield "{";
    let comma = "";
    for (const [key,row] of Object.entries(value)) {
      if (row === undefined) continue;
      yield comma + JSON.stringify(key) + ":";
      comma = ",";
      yield JSON.stringify(row);
    }
    yield "}";
  } else yield JSON.stringify(value);
}

function retained(value: unknown, name:string) {
  if (Array.isArray(value) && ((name==="actionHistory" && retainedHistory(value)) ||
    (name==="quarantinedInventory" && value.every(row=>isDeeplyFrozenPlainProofData(row))))) {
    return {keys:[] as string[],rows:value.slice() as object[]};
  }
  if (Array.isArray(value)) return value.every(isAdmittedWildsCard)
    ? { keys: [] as string[], rows: value.slice() as object[] } : undefined;
  const table = value && typeof value === "object" ? retainedProofIndex(value) : undefined;
  if (table) return { keys:Object.keys(table), rows:Object.values(table) as object[] };
}

// Only one generation of server-sealed references. Never hold prior JSON
// strings. A changed owner, expired envelope or missing part starts cold.
export function createPlayerRunWriter() {
  let scope: string | undefined;
  let receipts: Receipt[] = [];
  let held = new Map<string,Retained>();
  function clear() { scope = undefined; receipts = []; held.clear(); }
  async function write(bound: Bound, owner: string, stage: StagePlayerRun) {
    if (owner !== scope) clear();
    const next: Receipt[] = [];
    const retainedNext = new Map<string,Retained>();
    let buffer = "";
    async function flush() {
      if (!buffer) return;
      const index = next.length;
      const digest = await fingerprint(buffer);
      const previous = receipts[index];
      const segment = previous?.digest === digest ? previous.segment : await stage(buffer,index);
      if (!segment) throw Error("wildz_player_state_run_interrupted");
      next.push({digest,segment});
      buffer = "";
    }
    async function append(parts: Iterable<string>) {
      for (const part of parts) {
        let start = 0;
        while (part.length-start + buffer.length > PLAYER_SEGMENT_CHARS) {
          let end = start + PLAYER_SEGMENT_CHARS - buffer.length;
          if (end > start && /[\uD800-\uDBFF]/.test(part[end-1]!)) end--;
          buffer += part.slice(start,end);
          await flush();
          start = end;
        }
        buffer += part.slice(start);
      }
    }
    async function table(name:string, prefix:string, value:unknown) {
      const prior = held.get(name), current = retained(value,name);
      const start = next.length;
      if (!buffer && prior && current && prior.start === start && prior.prefix === prefix &&
          prior.keys.length === current.keys.length && prior.keys.every((k,i)=>current.keys[i]===k) &&
          prior.rows.length === current.rows.length && prior.rows.every((row,i)=>row===current.rows[i])) {
        next.push(...receipts.slice(start,prior.end));
        retainedNext.set(name,prior);
        return;
      }
      const aligned = !buffer;
      await append([prefix]);
      await append(pieces(value));
      if (next.length > start || buffer.length >= PLAYER_SEGMENT_CHARS) {
        await flush();
        if (aligned && current) retainedNext.set(name,{...current,prefix,start,end:next.length});
      }
    }
    const state = bound.player.playState as Record<string, unknown>;
    const world = state.ownedWorldAdditions as Record<string,unknown> | undefined;
    let prefix = '{"player":{"playState":{';
    if (world && world.creations && world.creationEvents) {
      await table("creations", prefix+'"ownedWorldAdditions":{"creations":',world.creations);
      await table("events", ',"creationEvents":',world.creationEvents);
      await append(fields(world,["creations","creationEvents"],true));
      await append(["},"]);
      if (next.length) await flush();
      prefix = "";
    }
    const inventory = state.inventory;
    if (Array.isArray(inventory) && (next.length || inventory.length >= 32) && inventory.every(isAdmittedWildsCard)) {
      await flush();
      // Preserve previous card boundaries. A new card belongs to the group
      // ending at the next retained card. All later groups can stay intact.
      const positions = new Map<object,number>(inventory.map((card,i)=>[card,i]));
      let offset = 0;
      for (let group=0; offset<inventory.length; group++) {
        const name = "cards:"+group;
        const prior = held.get(name);
        const priorLast = prior?.rows.at(-1);
        let end = priorLast && positions.get(priorLast);
        if (end === undefined || end < offset) end = Math.min(inventory.length-1,offset+7);
        if (inventory.length-end < 3) end = inventory.length-1;
        const rows = inventory.slice(offset,end+1);
        const opening = offset ? "," : prefix+'"inventory":[';
        if (prior && prior.start === next.length && prior.prefix === opening && rows.length === prior.rows.length &&
            rows.every((card,i)=>card===prior.rows[i])) {
          next.push(...receipts.slice(prior.start,prior.end));
          retainedNext.set(name,prior);
        } else {
          const start = next.length;
          await append([opening]);
          for (const [i,card] of rows.entries()) {
            await append([i ? "," : "",JSON.stringify(card)]);
          }
          await flush();
          retainedNext.set(name,{start,end:next.length,rows,prefix:opening,keys:[]});
        }
        offset = end+1;
      }
      await append([inventory.length ? "]" : prefix+'"inventory":[]']);
    } else await table("inventory",prefix+'"inventory":',inventory);
    const omit = prefix ? ["inventory"] : ["inventory","ownedWorldAdditions"];
    // Append-heavy journals and stable archived evidence should not move
    // when a coordinate or a live condition elsewhere changes length.
    for (const name of ["quarantinedInventory","actionHistory"]) {
      if (state[name] === undefined) continue;
      omit.push(name);
      await table(name,","+JSON.stringify(name)+":",state[name]);
      if (next.length) await flush();
    }
    await append(fields(state,omit,true));
    await append(["}"]);
    await append(fields(bound.player,["playState"],true));
    await append(['},"binding":',JSON.stringify(bound.binding),"}"]);
    if (!next.length) { clear(); return buffer; }
    await flush();
    scope = owner;
    receipts = next;
    held = retainedNext;
    return JSON.stringify({segments:next.map(entry=>entry.segment)});
  }
  return Object.assign(write,{clear});
}

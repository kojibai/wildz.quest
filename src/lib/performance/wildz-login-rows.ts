import { playerStateRuns } from "./wildz-player-state-transport";
import type { PlayState } from "../../features/play/game-state";
import type { WildsPlayerVaultPayload } from "../../features/play/wilds-player-vault";
import type { WildzPlayerStateRecord } from "../receiz/wildz-player-state-sync";
import { isAdmittedWildsCard } from "../../features/play/admitted-inventory";
import { exactHeldRow } from "../../features/play/wilds-held-archive";
import { yieldWildzForeground } from "./wildz-foreground-yield";

type Source = Pick<WildzPlayerStateRecord,"playerId"|"binding"|"player">;
export const LOGIN_ROWS = "application/x-ndjson";
const invalid = () => Error("wildz_login_rows_invalid");
function separate(player: WildsPlayerVaultPayload) {
  const state = player.playState;
  const world = state.ownedWorldAdditions;
  const header = {
    ...player, personalEvents:[], receipts:[],
    playState:{
      ...state, inventory:[],
      ...(state.actionHistory && {actionHistory:[]}),
      ...(state.quarantinedInventory && {quarantinedInventory:[]}),
      ownedWorldAdditions:{
        ...world, ...(world.creations && {creations:{}}), ...(world.creationEvents && {creationEvents:{}})
      }
    }
  };
  return {header, inventory:state.inventory, creations:world.creations ?? {}, creationEvents:world.creationEvents ?? {}};
}

function historyArrays(player: WildsPlayerVaultPayload) {
  return { personalEvents:player.personalEvents, receipts:player.receipts,
    actionHistory:player.playState.actionHistory, quarantinedInventory:player.playState.quarantinedInventory };
}

export function canSeparatePlayer(player: WildsPlayerVaultPayload) {
  const state = player?.playState;
  const world = state?.ownedWorldAdditions;
  return player?.schema === "receiz.wilds_player_vault.v3" && Array.isArray(state?.inventory)
    && Object.values(historyArrays(player)).every(rows=>rows===undefined || Array.isArray(rows))
    && !!world && [world.creations,world.creationEvents].every(table => table === undefined || (table !== null && Object.getPrototypeOf(table) === Object.prototype));
}

// Transport only. The complete reconstructed player still goes through
// openBoundPlayer including the V3 digest, retirement and owner binding.
function* lines(source: Source) {
  const split = separate(source.player);
  yield JSON.stringify({playerId:source.playerId,binding:source.binding,player:split.header});
  for (const [name,rows] of Object.entries(historyArrays(source.player))) {
    if (rows) for (const row of rows) yield JSON.stringify([name,null,row]);
  }
  for (const card of split.inventory) yield JSON.stringify(["inventory",null,card]);
  for (const name of ["creations","creationEvents"] as const) {
    for (const [key,row] of Object.entries(split[name])) {
      if (row !== undefined) yield JSON.stringify([name,key,row]);
    }
  }
  yield "null";
}

function* transportRuns(source: Source) {
  let run = "";
  for (const line of lines(source)) {
    run += line + "\n";
    if (run.length >= 64*1024) {
      yield* playerStateRuns(run);
      run = "";
    }
  }
  if (run) yield run;
}

export function loginStream(source: Source) {
  const iterator = transportRuns(source);
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      const item = iterator.next();
      if (item.done) controller.close();
      else controller.enqueue(encoder.encode(item.value));
    },
    cancel() { iterator.return(undefined); }
  });
}

export async function readLoginStream(body: ReadableStream<Uint8Array>, local?: PlayState | null) {
  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8",{fatal:true});
  const held = new Map(local?.inventory.filter(isAdmittedWildsCard).map(card=>[card.id,card]));
  let source: Source | undefined;
  let arrays: Record<string,unknown[]|undefined> = {};
  let end = false, pending = "", start = performance.now();
  const accept = (line:string) => {
    if (end) throw invalid();
    const item = JSON.parse(line);
    if (!source) {
      if (!item?.binding || !canSeparatePlayer(item.player)) throw invalid();
      const state = item.player.playState;
      arrays = historyArrays(item.player);
      if (Object.values(arrays).some(rows=>rows?.length) || state.inventory.length || Object.keys(state.ownedWorldAdditions.creations ?? {}).length ||
          Object.keys(state.ownedWorldAdditions.creationEvents ?? {}).length) throw invalid();
      source = {playerId:item.playerId, binding:item.binding, player:item.player};
      return;
    }
    if (item === null) { end = true; return; }
    if (!Array.isArray(item) || item.length !== 3) throw invalid();
    const [name,key,row] = item;
    const state = source.player.playState;
    if (name === "inventory" && key === null) {
      const card = held.get(row?.id);
      state.inventory.push(card && exactHeldRow(card,row) ? card : row);
    } else if (typeof name === "string" && key === null && Object.hasOwn(arrays,name)) {
      const rows = arrays[name];
      if (!rows) throw invalid();
      const prior = name === "quarantinedInventory" ? local?.quarantinedInventory?.[rows.length] : undefined;
      rows.push(prior && exactHeldRow(prior,row) ? prior : row);
    } else if ((name === "creations" || name === "creationEvents") && typeof key === "string") {
      const table = state.ownedWorldAdditions[name as "creations"|"creationEvents"];
      if (!table || Object.hasOwn(table,key)) throw invalid();
      const prior = Object.getOwnPropertyDescriptor(local?.ownedWorldAdditions?.[name as "creations"|"creationEvents"] ?? {},key)?.value;
      Object.defineProperty(table,key,{value:prior && exactHeldRow(prior,row) ? prior : row,
        writable:true,enumerable:true,configurable:true});
    } else throw invalid();
  };
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      const text = decoder.decode(chunk.value,{stream:true});
      let offset = 0;
      for (let i=text.indexOf("\n"); i>=0; i=text.indexOf("\n",offset)) {
        accept(pending + text.slice(offset,i));
        pending = "";
        offset = i+1;
        if (performance.now()-start >= 4) { await yieldWildzForeground(); start = performance.now(); }
      }
      pending += text.slice(offset);
    }
    if (!end || pending || decoder.decode() || !source) throw invalid();
    return source;
  } catch (error) {
    await reader.cancel().catch(()=>undefined);
    throw error;
  } finally { reader.releaseLock(); }
}

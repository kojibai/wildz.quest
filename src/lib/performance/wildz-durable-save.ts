import { playerFieldBase, sharedPlayerFields, omitPlayerFields, restorePlayerFields, type PlayerFields } from "../../features/play/wilds-held-archive";
import { retainedActivity, retainedHistory, sharedActivityCount } from "../../features/play/wallet/wilds-activity-history";
import { worldProofBase, sharedWorldProofs, omitWorldProofs, restoreWorldProofs } from "../../features/play/wilds-received-proof-immutability";
import { inventoryChanges } from "./wildz-inventory-delta";
import { postWildzSave, type ComponentTransfer } from "./wildz-component-transfer";
import type { PlayState } from "../../features/play/game-state";
import { isAdmittedWildsCard, isPinnedWildsInventory, retainAdmittedWildsInventory, verifyAndAdmitWildsCard } from "../../features/play/admitted-inventory";
import { wildzGameplayBackground } from "./wildz-gameplay-background";
import { wildzInventoryPinsMatch, type WildzDurableSaveInput, type WildzDurableSaveMessage, type WildzDurableSaveReply } from "./wildz-durable-save-projection";

type DurableSaveWorker = {
  onmessage: ((event: MessageEvent<WildzDurableSaveReply>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  onmessageerror?: ((event: MessageEvent) => void) | null;
  postMessage(message: WildzDurableSaveMessage & { components?: ComponentTransfer }): void;
  postMessage(message: WildzDurableSaveMessage & { components?: ComponentTransfer }, ports: MessagePort[]): void;
  terminate(): void;
};
export type WildzDurablePlayStateSaver = {
  save(input: WildzDurableSaveInput, fallback: () => Promise<PlayState>): Promise<PlayState>;
  adoptOpening(worker: DurableSaveWorker, owner: WildzDurableSaveInput["session"], version: string, state: PlayState): boolean;
  close(): void;
};

/** One in-flight save, awaited by the existing identity-operation queue. Only
 * a failure before dispatch uses the caller's saver. An unknown commit outcome
 * rejects without issuing a second write, so the scheduler can retain its retry. */
export function createWildzDurablePlayStateSaver(options: {
  createWorker?: () => DurableSaveWorker;
  createId?: () => string;
  timeoutMs?: number;
} = {}): WildzDurablePlayStateSaver {
  let worker: DurableSaveWorker | null = null, unavailable = false;
  let lastInventory: PlayState["inventory"] | null = null, lastScope: string | null = null, lastVersion: string | null = null;
  let lastHistory: PlayState["actionHistory"] = [];
  let lastFields:PlayerFields|undefined;
  let lastProofs: ReturnType<typeof worldProofBase> | undefined;
  let pending: { reuseBase?:string; fields:PlayerFields; actions?:PlayState["actionHistory"]; held: ReturnType<typeof worldProofBase>; id: string; input: WildzDurableSaveInput; fallback(): Promise<PlayState>; resolve(value: PlayState): void; reject(error: Error): void; timer: ReturnType<typeof setTimeout> } | null = null;
  const resetInventory = () => { lastHistory = []; lastInventory = null; lastScope = null; lastVersion = null; lastProofs = undefined; lastFields = undefined; };
  const close = () => {
    worker?.terminate(); worker = null; resetInventory();
    if (pending) { clearTimeout(pending.timer); pending.reject(Error("wildz_durable_save_outcome_unknown")); pending = null; }
  };
  const ensureWorker = (opened?: DurableSaveWorker) => {
    if (worker || unavailable) return worker;
    if (!opened && !options.createWorker && (typeof window === "undefined" || typeof Worker === "undefined")) return null;
    try {
      const created = opened ?? options.createWorker?.() ?? new Worker(new URL("./wildz-durable-save.worker.ts", import.meta.url), { type: "module" }) as unknown as DurableSaveWorker;
      worker = created;
      const failWorker = () => { if (worker === created) { unavailable = true; close(); } };
      created.onerror = event => { event.preventDefault?.(); failWorker(); };
      created.onmessageerror = failWorker;
      created.onmessage = event => {
        if (worker !== created || !pending) return;
        const reply = event.data, request = pending;
        if (!reply || reply.id !== request.id || typeof reply.ok !== "boolean") { failWorker(); return; }
        clearTimeout(request.timer); pending = null;
        if (!reply.ok) {
          resetInventory();
          if (opened && reply.fallbackSafe && reply.error === "wildz_durable_save_opening_unavailable") {
            // Only a pre-write miss can try the ordinary worker. A missing
            // acknowledgement must never cause a second write.
            close();
            void saver.save(request.input, request.fallback).then(request.resolve, request.reject);
          } else if (reply.fallbackSafe === true && reply.error === "wildz_durable_save_worker_storage_unavailable") {
            unavailable = true; created.terminate(); worker = null;
            void wildzGameplayBackground.run(request.fallback).then(request.resolve, request.reject);
          } else request.reject(Error(reply.error));
          return;
        }
        try {
          if (!reply.playState || !Array.isArray(reply.inventoryPins) || !Array.isArray(reply.playState.inventory)) throw Error("wildz_durable_save_reply_invalid");
          const incoming = request.input.playState.inventory;
          const reused = reply.reusedInventoryVersion !== undefined;
          if (reused && (!request.reuseBase || request.reuseBase!==reply.reusedInventoryVersion ||
              lastVersion!==request.reuseBase || reply.inventoryVersion!==request.id || reply.inventoryPins.length ||
              reply.includesInventory || reply.playState.inventory.length || !lastInventory ||
              (lastInventory!==incoming && (lastInventory.length!==incoming.length || !lastInventory.every((card,i)=>card===incoming[i])))))
            throw Error("wildz_durable_save_reply_inventory_invalid");
          const exactInventory = reused || wildzInventoryPinsMatch(reply.inventoryPins, incoming);
          let inventory: PlayState["inventory"];
          if (reused || (exactInventory && incoming.every(isAdmittedWildsCard))) inventory = incoming;
          else {
            if (!reply.includesInventory || !wildzInventoryPinsMatch(reply.inventoryPins, reply.playState.inventory)) throw Error("wildz_durable_save_reply_inventory_invalid");
            inventory = reply.playState.inventory;
            // A mixed import can include already held cards. Keep those exact
            // objects and admit only the returned bodies we actually adopt.
            for (let i = 0; i < inventory.length; i++) {
              const held = incoming[i];
              if (exactInventory && held && isAdmittedWildsCard(held)) inventory[i] = held;
              else if (!verifyAndAdmitWildsCard(inventory[i]!)) throw Error("wildz_durable_save_reply_card_invalid");
            }
            inventory = retainAdmittedWildsInventory(inventory);
          }
          let world = reply.playState.ownedWorldAdditions;
          if (reply.retainedProofs) {
            if (!exactInventory || reply.inventoryVersion !== request.id) throw Error("wildz_durable_save_creation_reply_invalid");
            world = restoreWorldProofs(world,request.held,reply.retainedProofs);
          }
          let history = reply.playState.actionHistory;
          if (reply.reusedActions) {
            if (!exactInventory || reply.inventoryVersion !== request.id || !Number.isSafeInteger(reply.reusedActions)
                || reply.reusedActions<0 || reply.reusedActions>lastHistory.length || !Array.isArray(history))
              throw Error("wildz_durable_save_history_reply_invalid");
            history = lastHistory.slice(0,reply.reusedActions).concat(history);
          }
          if (reply.sameActions) {
            if (!exactInventory || reply.inventoryVersion !== request.id || history.length || !request.actions)
              throw Error("wildz_durable_save_history_reply_invalid");
            history = request.actions;
          }
          const state = restorePlayerFields(reply.playState,reply.retainedFields,
            exactInventory && reply.inventoryVersion===request.id ? request.id : undefined,request.fields);
          if (exactInventory && reply.inventoryVersion === request.id) {
            lastFields = playerFieldBase(state);
            lastHistory = retainedHistory(history) ? history : Array.isArray(history) ? history.slice() : [];
            lastProofs = worldProofBase(request.held, reply.retainedProofs ?? []);
            if (!reused) lastInventory = isPinnedWildsInventory(inventory) ? inventory : inventory.slice();
            lastScope = `${encodeURIComponent(request.input.session.keyId)}:${encodeURIComponent(request.input.session.actorId)}`; lastVersion = reply.inventoryVersion;
          } else resetInventory();
          request.resolve({ ...state, actionHistory:history, ownedWorldAdditions: world, inventory });
        } catch (cause) { resetInventory(); request.reject(cause instanceof Error ? cause : Error("wildz_durable_save_reply_invalid")); }
      };
      return created;
    } catch { unavailable = true; return null; }
  };
  const saver: WildzDurablePlayStateSaver = {
    // Both sides saw the same private opening read. Keep only immutable
    // reference bases. The worker independently admits its own original bytes.
    adoptOpening(opened, owner, version, state) {
      if (pending || !version || !state.inventory.every(isAdmittedWildsCard)) return false;
      close();
      if (ensureWorker(opened) !== opened) return false;
      lastScope = `${encodeURIComponent(owner.keyId)}:${encodeURIComponent(owner.actorId)}`;
      lastVersion = version;
      lastInventory = state.inventory.slice();
      lastHistory = retainedHistory(state.actionHistory) ? state.actionHistory : [];
      lastProofs = worldProofBase(state.ownedWorldAdditions);
      lastFields = playerFieldBase({quarantinedInventory:state.quarantinedInventory});
      return true;
    },
    save(input, fallback) {
      if (pending) return Promise.reject(Error("wildz_durable_save_busy"));
      const activeWorker = ensureWorker();
      if (!activeWorker) return wildzGameplayBackground.run(fallback);
      const id = options.createId?.() ?? crypto.randomUUID();
      const inventory = input.playState.inventory, scope = `${encodeURIComponent(input.session.keyId)}:${encodeURIComponent(input.session.actorId)}`;
      const sameScope = lastScope === scope;
      const reuseInventory = sameScope && lastInventory && (inventory===lastInventory ||
        (inventory.length === lastInventory.length && inventory.every((card, index) => card === lastInventory![index])));
      const admitted = reuseInventory || inventory.every(isAdmittedWildsCard);
      const inventoryDelta = !reuseInventory && sameScope && lastInventory ? inventoryChanges(lastInventory, inventory) : undefined;
      return new Promise<PlayState>((resolve, reject) => {
        const timer = setTimeout(() => { if (pending?.id === id) { unavailable = true; close(); } }, Math.max(100, Math.min(60_000, options.timeoutMs ?? 30_000)));
        const world = input.playState.ownedWorldAdditions;
        const held = worldProofBase(world);
        const reuse = sharedWorldProofs(sameScope ? lastProofs : undefined,held);
        const fields = playerFieldBase(input.playState);
        const fieldReuse = sharedPlayerFields(sameScope ? lastFields : undefined,fields,lastVersion);
        pending = { id, input, fields, held, reuseBase:reuseInventory ? lastVersion! : undefined, fallback, resolve, reject, timer };
        try {
          const history = input.playState.actionHistory;
          const normalized = retainedHistory(history);
          const keepActions = Array.isArray(history) && history.length > 0 && (normalized || history.every(retainedActivity));
          if (keepActions) pending.actions = normalized ? history : history.slice();
          const prefix = sameScope && lastVersion && Array.isArray(history)
            ? sharedActivityCount(lastHistory, history) : 0;
          const body = { ...input, playState: { ...omitPlayerFields(input.playState,fieldReuse),
            ...(prefix ? {actionHistory:history.slice(prefix)} : {}),
            ...(reuseInventory || inventoryDelta ? { inventory: [] } : {}),
            ownedWorldAdditions:omitWorldProofs(world,reuse) } };
          postWildzSave(body, (snapshot, components) => {
            const message = { id, input: snapshot, inventoryVersion: id, fieldReuse,
              offeredFields: Object.keys(fields) as (keyof PlayerFields)[],
              ...(keepActions ? {retainActions:true} : {}),
              ...(prefix ? {actionBase:lastVersion!,actionCount:prefix} : {}), ...(reuseInventory ? { reuseInventory: true } : {}),
              ...(inventoryDelta ? { inventoryDelta } : {}), ...(reuseInventory || inventoryDelta ? { baseInventoryVersion: lastVersion! } : {}),
              retainProofs: Object.keys(held) as (keyof typeof held)[], ...(reuse.length ? {creationBaseId:lastVersion!,reuseProofs:reuse} : {}),
              returnInventory: !admitted };
            if (components) activeWorker.postMessage({ ...message, components }, [components.port]);
            else activeWorker.postMessage(message);
          }, () => worker === activeWorker && pending?.id === id);
        } catch {
          clearTimeout(timer); pending = null; resetInventory(); unavailable = true; activeWorker.terminate(); worker = null;
          // postMessage throws before delivery (for example, structured-clone failure).
          void wildzGameplayBackground.run(fallback).then(resolve, reject);
        }
      });
    },
    close
  };
  return saver;
}

export const wildzDurablePlayStateSaver = createWildzDurablePlayStateSaver();

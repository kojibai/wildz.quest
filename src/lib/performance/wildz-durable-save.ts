import { retainedActivity, retainedHistory } from "../../features/play/wallet/wilds-activity-history";
import { creationBase, unchangedRows } from "../../features/play/wilds-received-proof-immutability";
import { inventoryChanges } from "./wildz-inventory-delta";
import { postWildzSave, type ComponentTransfer } from "./wildz-component-transfer";
import type { PlayState } from "../../features/play/game-state";
import { isAdmittedWildsCard, retainAdmittedWildsInventory, verifyAndAdmitWildsCard } from "../../features/play/admitted-inventory";
import { wildzGameplayBackground } from "./wildz-gameplay-background";
import { wildzInventoryPinsMatch, type WildzDurableSaveInput, type WildzDurableSaveMessage, type WildzDurableSaveReply } from "./wildz-durable-save-projection";

type DurableSaveWorker = {
  onmessage: ((event: MessageEvent<WildzDurableSaveReply>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  onmessageerror?: ((event: MessageEvent) => void) | null;
  postMessage(message: WildzDurableSaveMessage & { components?: ComponentTransfer }, ports?: MessagePort[]): void;
  terminate(): void;
};
export type WildzDurablePlayStateSaver = {
  save(input: WildzDurableSaveInput, fallback: () => Promise<PlayState>): Promise<PlayState>;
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
  let lastCreations: ReturnType<typeof creationBase>;
  let pending: { actions?:PlayState["actionHistory"]; held: ReturnType<typeof creationBase>; id: string; input: WildzDurableSaveInput; fallback(): Promise<PlayState>; resolve(value: PlayState): void; reject(error: Error): void; timer: ReturnType<typeof setTimeout> } | null = null;
  const resetInventory = () => { lastHistory = []; lastInventory = null; lastScope = null; lastVersion = null; lastCreations = undefined; };
  const close = () => {
    worker?.terminate(); worker = null; resetInventory();
    if (pending) { clearTimeout(pending.timer); pending.reject(Error("wildz_durable_save_outcome_unknown")); pending = null; }
  };
  const ensureWorker = () => {
    if (worker || unavailable) return worker;
    if (!options.createWorker && (typeof window === "undefined" || typeof Worker === "undefined")) return null;
    try {
      const created = options.createWorker ? options.createWorker() : new Worker(new URL("./wildz-durable-save.worker.ts", import.meta.url), { type: "module" }) as unknown as DurableSaveWorker;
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
          if (reply.fallbackSafe === true && reply.error === "wildz_durable_save_worker_storage_unavailable") {
            unavailable = true; created.terminate(); worker = null;
            void wildzGameplayBackground.run(request.fallback).then(request.resolve, request.reject);
          } else request.reject(Error(reply.error));
          return;
        }
        try {
          if (!reply.playState || !Array.isArray(reply.inventoryPins) || !Array.isArray(reply.playState.inventory)) throw Error("wildz_durable_save_reply_invalid");
          const incoming = request.input.playState.inventory;
          const exactInventory = wildzInventoryPinsMatch(reply.inventoryPins, incoming);
          let inventory: PlayState["inventory"];
          if (exactInventory && incoming.every(isAdmittedWildsCard)) inventory = incoming;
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
          if (reply.retainedCreations) {
            if (!request.held || reply.inventoryVersion !== request.id || !world?.creations || !world.creationEvents ||
                Object.keys(world.creations).length || Object.keys(world.creationEvents).length)
              throw Error("wildz_durable_save_creation_reply_invalid");
            world = { ...world, creations: { ...request.held.creations }, creationEvents: { ...request.held.creationEvents } };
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
          if (exactInventory && reply.inventoryVersion === request.id) {
            lastHistory = retainedHistory(history) ? history : Array.isArray(history) ? history.slice() : [];
            lastCreations = reply.retainedCreations ? request.held : undefined;
            lastInventory = inventory.slice(); lastScope = `${encodeURIComponent(request.input.session.keyId)}:${encodeURIComponent(request.input.session.actorId)}`; lastVersion = reply.inventoryVersion;
          } else resetInventory();
          request.resolve({ ...reply.playState, actionHistory:history, ownedWorldAdditions: world, inventory });
        } catch (cause) { resetInventory(); request.reject(cause instanceof Error ? cause : Error("wildz_durable_save_reply_invalid")); }
      };
      return created;
    } catch { unavailable = true; return null; }
  };
  return {
    save(input, fallback) {
      if (pending) return Promise.reject(Error("wildz_durable_save_busy"));
      const activeWorker = ensureWorker();
      if (!activeWorker) return wildzGameplayBackground.run(fallback);
      const id = options.createId?.() ?? crypto.randomUUID();
      const inventory = input.playState.inventory, scope = `${encodeURIComponent(input.session.keyId)}:${encodeURIComponent(input.session.actorId)}`;
      const admitted = inventory.every(isAdmittedWildsCard), sameScope = lastScope === scope;
      const reuseInventory = admitted && sameScope && lastInventory && inventory.length === lastInventory.length && inventory.every((card, index) => card === lastInventory![index]);
      const inventoryDelta = !reuseInventory && sameScope && lastInventory ? inventoryChanges(lastInventory, inventory) : undefined;
      return new Promise<PlayState>((resolve, reject) => {
        const timer = setTimeout(() => { if (pending?.id === id) { unavailable = true; close(); } }, Math.max(100, Math.min(60_000, options.timeoutMs ?? 30_000)));
        const world = input.playState.ownedWorldAdditions;
        const held = creationBase(world);
        const reuseCreations = sameScope && held && lastCreations &&
          unchangedRows(lastCreations.creations, held.creations) && unchangedRows(lastCreations.creationEvents, held.creationEvents);
        pending = { id, input, held, fallback, resolve, reject, timer };
        try {
          const history = input.playState.actionHistory;
          const normalized = retainedHistory(history);
          const keepActions = Array.isArray(history) && history.length > 0 && (normalized || history.every(retainedActivity));
          if (keepActions) pending.actions = normalized ? history : history.slice();
          let prefix = 0;
          if (sameScope && lastVersion && Array.isArray(history)) {
            if (history === lastHistory) prefix = history.length;
            else while (prefix < history.length && lastHistory[prefix] === history[prefix] &&
              (keepActions || retainedActivity(history[prefix]!))) prefix++;
          }
          const body = { ...input, playState: { ...input.playState,
            ...(prefix ? {actionHistory:history.slice(prefix)} : {}),
            ...(reuseInventory || inventoryDelta ? { inventory: [] } : {}),
            ...(reuseCreations ? {ownedWorldAdditions: {...world, creations: {}, creationEvents: {}}} : {}) } };
          postWildzSave(body, (snapshot, components) => {
            const message = { id, input: snapshot, inventoryVersion: id,
              ...(keepActions ? {retainActions:true} : {}),
              ...(prefix ? {actionBase:lastVersion!,actionCount:prefix} : {}), ...(reuseInventory ? { reuseInventory: true } : {}),
              ...(inventoryDelta ? { inventoryDelta } : {}), ...(reuseInventory || inventoryDelta ? { baseInventoryVersion: lastVersion! } : {}),
              ...(held ? {retainCreations: true} : {}), ...(reuseCreations ? {creationBaseId:lastVersion!} : {}),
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
}

export const wildzDurablePlayStateSaver = createWildzDurablePlayStateSaver();

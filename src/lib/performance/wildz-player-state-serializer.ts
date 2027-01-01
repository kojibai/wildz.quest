import { playerFieldBase, sharedPlayerFields, omitPlayerFields, type PlayerFields } from "../../features/play/wilds-held-archive";
import { retainedHistory, sharedActivityCount } from "../../features/play/wallet/wilds-activity-history";
import type { StagePlayerRun } from "./wildz-player-runs";
import { isAdmittedWildsCard, isPinnedWildsInventory } from "../../features/play/admitted-inventory";
import { inventoryChanges } from "./wildz-inventory-delta";
import { worldProofBase, sharedWorldProofs, omitWorldProofs } from "../../features/play/wilds-received-proof-immutability";
import type { createWildsPlayerVault } from "../../features/play/wilds-player-vault";
import type { WildzPlayerProjectionMessage } from "./wildz-player-state-projection";
import type { ReceizKeyFile } from "@receiz/sdk";
import type { WildzPlayerStatePublication } from "../receiz/wildz-player-state-signing";
import { isNormalizedWildsExplorationAtlas, wildsExplorationCheckpointDelta, type WildsExplorationAtlas } from "../../features/play/wilds-exploration-atlas";

export type WildzPlayerStateProjectionInput = Parameters<typeof createWildsPlayerVault>[0];

type WorkerReply =
  | { id:string; run:string; index:number }
  | { id: string; ok: true; body: string }
  | { id: string; ok: false; error: string };

type ProjectionWorker = {
  onmessage: ((event: MessageEvent<WorkerReply>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  postMessage(message: WildzPlayerProjectionMessage | WildzPlayerStateSigningMessage): void;
  terminate(): void;
};

export type WildzPlayerStateSigningMessage = {
  id: string;
  publication: WildzPlayerStatePublication;
  actorId: string;
  origin: string;
  keyFile: ReceizKeyFile;
};

export type WildzPlayerStateSerializer = {
  serialize(input: WildzPlayerStateProjectionInput, keyFile?: ReceizKeyFile, stage?:StagePlayerRun): Promise<string | null>;
  forgetRuns(): void;
  sign(input: Omit<WildzPlayerStateSigningMessage, "id">): Promise<string | null>;
  close(): void;
};

export function createWildzPlayerStateSerializer(options: {
  createWorker?: () => ProjectionWorker;
  createId?: () => string;
} = {}): WildzPlayerStateSerializer {
  let worker: ProjectionWorker | null = null;
  let unavailable = false;
  let resetRuns = false;
  let previous: { fields:PlayerFields; id: string; owner: string; inventory: Parameters<typeof inventoryChanges>[0];
    history?: WildzPlayerStateProjectionInput["playState"]["actionHistory"]; held: ReturnType<typeof worldProofBase> } | undefined;
  let lastAtlas: { id: string; owner: string; value: WildsExplorationAtlas } | undefined;
  const pending = new Map<string, { stage?: StagePlayerRun; resolve(value: string | null): void; reject(cause: Error): void }>();

  const close = () => {
    worker?.terminate();
    worker = null;
    previous = undefined;
    lastAtlas = undefined;
    for (const request of pending.values()) request.resolve(null);
    pending.clear();
  };

  const ensureWorker = () => {
    if (worker || unavailable) return worker;
    if (!options.createWorker && (typeof window === "undefined" || typeof Worker === "undefined")) return null;
    try {
      const created = options.createWorker
        ? options.createWorker()
        : new Worker(new URL("./wildz-player-state-serializer.worker.ts", import.meta.url), { type: "module" }) as unknown as ProjectionWorker;
      worker = created;
      created.onmessage = (event) => {
        const request = pending.get(event.data.id);
        if ("run" in event.data) {
          const port = event.ports[0];
          if (!port) return;
          const {run,index} = event.data;
          void Promise.resolve().then(()=>request?.stage?.(run,index))
            .then(segment=>port.postMessage(segment ?? null),()=>port.postMessage(null))
            .finally(()=>port.close());
          return;
        }
        if (!request) return;
        pending.delete(event.data.id);
        if (event.data.ok) request.resolve(event.data.body);
        else {
          previous = undefined;
          lastAtlas = undefined;
          request.reject(new Error(event.data.error));
        }
      };
      created.onerror = (event) => {
        event.preventDefault?.();
        unavailable = true;
        close();
      };
      return created;
    } catch {
      unavailable = true;
      return null;
    }
  };

  return {
    sign(input) {
      const activeWorker = ensureWorker();
      if (!activeWorker) return Promise.resolve(null);
      const id = options.createId?.() ?? crypto.randomUUID();
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        try {
          activeWorker.postMessage({ id, ...input });
        } catch (cause) {
          pending.delete(id);
          reject(cause);
        }
      });
    },
    forgetRuns() { resetRuns = true; },
    serialize(input, keyFile, stage) {
      const activeWorker = ensureWorker();
      if (!activeWorker) return Promise.resolve(null);
      const id = options.createId?.() ?? crypto.randomUUID();
      return new Promise<string | null>((resolve, reject) => {
        pending.set(id, { resolve, reject, stage });
        try {
          const inventory = input.playState?.inventory;
          // Structured cloning a restored Vault on every movement sync blocks
          // the caller even though JSON is generated in a worker. Send those
          // exact immutable cards only when the inventory actually changes.
          const base = previous?.owner === input.playerId ? previous : undefined;
          const delta = inventory && base
            ? base.inventory===inventory ? {length:inventory.length,changes:[],moves:[]} : inventoryChanges(base.inventory, inventory) : undefined;
          const reuseInventory = delta && delta.length === base?.inventory.length && !delta.changes.length && !delta.moves?.length;
          const world = input.playState?.ownedWorldAdditions;
          const held = worldProofBase(world);
          const fields = playerFieldBase(input.playState,true);
          const fieldReuse = sharedPlayerFields(base?.fields,fields,base?.id);
          const reuse = sharedWorldProofs(base?.held,held);
          const atlas = input.playState?.explorationAtlas;
          let atlasBaseId: string | undefined;
          let territory = atlas;
          if (lastAtlas?.owner === input.playerId && isNormalizedWildsExplorationAtlas(atlas)) {
            const removed = wildsExplorationCheckpointDelta(atlas, lastAtlas.value);
            if (!removed.rows.length && !removed.siteKeys.length) {
              atlasBaseId = lastAtlas.id;
              territory = wildsExplorationCheckpointDelta(lastAtlas.value, atlas);
            }
          }
          const history = input.playState?.actionHistory;
          const retained = retainedHistory(history);
          const actionCount = base?.history && retained ? sharedActivityCount(base.history,history) : 0;
          const playState = input.playState && {
            ...omitPlayerFields(input.playState,fieldReuse),
            ...(actionCount ? {actionHistory:history.slice(actionCount)} : {}),
            inventory: delta ? [] : inventory,
            ownedWorldAdditions:omitWorldProofs(world,reuse),
            explorationAtlas: territory
          };
          activeWorker.postMessage({
            id,
            ...(keyFile ? { keyFile } : {}),
            ...(stage ? {incremental:true, resetRuns} : {}),
            input: playState ? { ...input, playState } : input,
            offeredFields: Object.keys(fields) as (keyof PlayerFields)[],
            ...(fieldReuse ? {fieldReuse} : {}),
            ...(reuseInventory ? { reuseInventory: true } : {}),
            ...(delta ? { inventoryBaseId: base!.id } : {}),
            ...(delta && !reuseInventory ? { inventoryDelta: delta } : {}),
            ...(reuse.length ? { creationBaseId: base!.id, reuseProofs:reuse } : {}),
            ...(actionCount ? {actionCount,actionBase:base!.id} : {}),
            ...(atlasBaseId ? { atlasBaseId } : {})
          });
          if (stage) resetRuns = false;
          lastAtlas = isNormalizedWildsExplorationAtlas(atlas) ? { id, owner: input.playerId, value: atlas } : undefined;
          // Never reuse a slot that was mutable at dispatch, even if
          // the caller later admits that same object after an edit.
          previous = inventory ? { fields, id, owner: input.playerId, history: retained ? history : undefined,
            inventory: reuseInventory ? base!.inventory : isPinnedWildsInventory(inventory) ? inventory : inventory.map(card => isAdmittedWildsCard(card) ? card : undefined), held } : undefined;
        } catch {
          pending.delete(id);
          previous = undefined;
          lastAtlas = undefined;
          resolve(null);
        }
      });
    },
    close
  };
}

export const wildzPlayerStateSerializer = createWildzPlayerStateSerializer();

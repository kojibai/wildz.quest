import type { createWildsPlayerVault } from "../../features/play/wilds-player-vault";
import type { WildzPlayerProjectionMessage } from "./wildz-player-state-projection";
import type { ReceizKeyFile } from "@receiz/sdk";
import type { WildzPlayerStatePublication } from "../receiz/wildz-player-state-signing";
import { isAdmittedWildsCard } from "../../features/play/admitted-inventory";
import { isNormalizedWildsExplorationAtlas, wildsExplorationCheckpointDelta, type WildsExplorationAtlas } from "../../features/play/wilds-exploration-atlas";

export type WildzPlayerStateProjectionInput = Parameters<typeof createWildsPlayerVault>[0];

type WorkerReply =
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
  serialize(input: WildzPlayerStateProjectionInput, keyFile?: ReceizKeyFile): Promise<string | null>;
  sign(input: Omit<WildzPlayerStateSigningMessage, "id">): Promise<string | null>;
  close(): void;
};

export function createWildzPlayerStateSerializer(options: {
  createWorker?: () => ProjectionWorker;
  createId?: () => string;
} = {}): WildzPlayerStateSerializer {
  let worker: ProjectionWorker | null = null;
  let unavailable = false;
  let lastInventory: WildzPlayerStateProjectionInput["playState"]["inventory"] | undefined;
  let lastAtlas: { id: string; owner: string; value: WildsExplorationAtlas } | undefined;
  const pending = new Map<string, { resolve(value: string | null): void; reject(cause: Error): void }>();

  const close = () => {
    worker?.terminate();
    worker = null;
    lastInventory = undefined;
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
        if (!request) return;
        pending.delete(event.data.id);
        if (event.data.ok) request.resolve(event.data.body);
        else {
          lastInventory = undefined;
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
    serialize(input, keyFile) {
      const activeWorker = ensureWorker();
      if (!activeWorker) return Promise.resolve(null);
      const id = options.createId?.() ?? crypto.randomUUID();
      return new Promise<string | null>((resolve, reject) => {
        pending.set(id, { resolve, reject });
        try {
          const inventory = input.playState?.inventory;
          // Structured cloning a restored Vault on every movement sync blocks
          // the caller even though JSON is generated in a worker. Send those
          // exact immutable cards only when the inventory actually changes.
          let inventoryDelta: WildzPlayerProjectionMessage["inventoryDelta"];
          if (inventory && lastInventory) {
            inventoryDelta = { length: inventory.length, changes: [] };
            for (let index = 0; index < inventory.length; index++) {
              const card = inventory[index]!;
              if (!isAdmittedWildsCard(card)) { inventoryDelta = undefined; break; }
              if (card !== lastInventory[index]) inventoryDelta.changes.push({ index, card });
            }
          }
          const reuseInventory = !!inventoryDelta && inventoryDelta.length === lastInventory?.length
            && !inventoryDelta.changes.length;
          if (reuseInventory) inventoryDelta = undefined;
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
          const playState = input.playState && {
            ...input.playState,
            inventory: reuseInventory || inventoryDelta ? [] : inventory,
            explorationAtlas: territory
          };
          activeWorker.postMessage({
            id,
            ...(keyFile ? { keyFile } : {}),
            input: playState ? { ...input, playState } : input,
            ...(reuseInventory ? { reuseInventory: true } : {}),
            ...(inventoryDelta ? { inventoryDelta } : {}),
            ...(atlasBaseId ? { atlasBaseId } : {})
          });
          lastAtlas = isNormalizedWildsExplorationAtlas(atlas) ? { id, owner: input.playerId, value: atlas } : undefined;
          if (!reuseInventory) lastInventory = inventory?.slice();
        } catch {
          pending.delete(id);
          lastInventory = undefined;
          lastAtlas = undefined;
          resolve(null);
        }
      });
    },
    close
  };
}

export const wildzPlayerStateSerializer = createWildzPlayerStateSerializer();

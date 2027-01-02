/// <reference lib="webworker" />
import { type WildzContinuityDatabase } from "../storage/wildz-indexed-db";
import { createWildzDurableSaveProcessor, OpeningUnavailable, type OpenedSaveSource, type WildzDurableSaveMessage } from "./wildz-durable-save-projection";

import { receiveWildzComponents } from "./wildz-receive-components";
import type { ComponentTransfer } from "./wildz-component-transfer";
const scope = self as unknown as DedicatedWorkerGlobalScope;
export function createSaveHandler(database: WildzContinuityDatabase, opened?: OpenedSaveSource) {
  const save = createWildzDurableSaveProcessor(database, opened);
  return async (event: MessageEvent<WildzDurableSaveMessage & { components?: ComponentTransfer }>) => {
    if (!globalThis.indexedDB) {
      event.data.components?.port.close();
      // This platform cannot store in a worker. No save has started, so the
      // guarded caller can use its original main-thread transaction once.
      scope.postMessage({ id: event.data.id, ok: false, error: "wildz_durable_save_worker_storage_unavailable", fallbackSafe: true });
      return;
    }
    try {
      const { components, ...message } = event.data;
      if (components) await receiveWildzComponents(message.input, components);
      scope.postMessage(await save(message));
    } catch (cause) {
      scope.postMessage({ id: event.data.id, ok: false, ...(cause instanceof OpeningUnavailable && {fallbackSafe:true}), error: cause instanceof Error ? cause.message : "wildz_durable_save_failed" });
    }
  };
}

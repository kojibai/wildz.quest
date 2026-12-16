/// <reference lib="webworker" />
import { createWildzContinuityDatabase } from "../storage/wildz-indexed-db";
import { createWildzDurableSaveProcessor, type WildzDurableSaveMessage } from "./wildz-durable-save-projection";

import { receiveWildzComponents } from "./wildz-receive-components";
import type { ComponentTransfer } from "./wildz-component-transfer";
const scope = self as unknown as DedicatedWorkerGlobalScope;
const save = createWildzDurableSaveProcessor(createWildzContinuityDatabase());
scope.addEventListener("message", async (event: MessageEvent<WildzDurableSaveMessage & { components?: ComponentTransfer }>) => {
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
    scope.postMessage({ id: event.data.id, ok: false, error: cause instanceof Error ? cause.message : "wildz_durable_save_failed" });
  }
});

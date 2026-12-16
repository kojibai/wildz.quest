/// <reference lib="webworker" />

import { receiveWildzComponents } from "./wildz-receive-components";
import type { ComponentTransfer, WorldSave } from "./wildz-component-transfer";
type WorkerRequest = { id: string; value: unknown; components?: ComponentTransfer };
const workerScope = self as unknown as DedicatedWorkerGlobalScope;

workerScope.addEventListener("message", async (event: MessageEvent<WorkerRequest>) => {
  try {
    if (event.data.components) await receiveWildzComponents(event.data.value as WorldSave, event.data.components);
    workerScope.postMessage({ id: event.data.id, ok: true, json: JSON.stringify(event.data.value) });
  } catch (cause) {
    workerScope.postMessage({
      id: event.data.id,
      ok: false,
      error: cause instanceof Error ? cause.message : "wildz_json_serialization_failed"
    });
  }
});

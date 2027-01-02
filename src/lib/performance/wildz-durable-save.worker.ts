/// <reference lib="webworker" />
import { createWildzContinuityDatabase } from "../storage/wildz-indexed-db";
import { createSaveHandler } from "./wildz-durable-save-handler";

const scope = self as unknown as DedicatedWorkerGlobalScope;
scope.onmessage = createSaveHandler(createWildzContinuityDatabase());

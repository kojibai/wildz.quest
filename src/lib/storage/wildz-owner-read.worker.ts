import { createWildzContinuityDatabase } from "./wildz-indexed-db";
import type { openingTransfer } from "./wildz-owner-pages";

const database = createWildzContinuityDatabase();
let opening: ReturnType<typeof openingTransfer> | undefined;

// Keep only the original columns that can participate in a delta. Load
// the writer on its first actual request, never on the opening read.
async function firstSave(event: MessageEvent) {
  const prior = opening?.take();
  opening = undefined;
  const writer = await import("../performance/wildz-durable-save-handler").catch(() => null);
  if (!writer || !prior) {
    event.data.components?.port.close();
    self.postMessage({ id: event.data.id, ok: false, fallbackSafe: true, error: "wildz_durable_save_opening_unavailable" });
    return;
  }
  const handle = writer.createSaveHandler(database, prior);
  self.onmessage = handle;
  await handle(event);
}

self.onmessage = async ({ data }: MessageEvent<string>) => {
  try {
    opening ??= await database.transaction(["ownerStates"], "readonly", tx => tx.ownerForOpening!(data));
    if (opening.send()) self.onmessage = firstSave;
  } catch {
    self.postMessage(null);
  }
};

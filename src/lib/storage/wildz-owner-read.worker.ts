import { createWildzContinuityDatabase } from "./wildz-indexed-db";
import { ownerPages } from "./wildz-owner-pages";
import type { OpenedSaveSource } from "../performance/wildz-durable-save-projection";

const database = createWildzContinuityDatabase();
let pages: ReturnType<typeof ownerPages> | undefined;
let next: ReturnType<ReturnType<typeof ownerPages>["next"]> | undefined;
let opened: OpenedSaveSource | undefined;

// Keep only the original columns that can participate in a delta. Load
// the writer on its first actual request, never on the opening read.
async function firstSave(event: MessageEvent) {
  const prior = opened;
  opened = undefined;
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
    if (!pages) {
      const record = await database.read<Omit<OpenedSaveSource, "version">>("ownerStates", data);
      pages = ownerPages(record);
      next = pages.next();
      if (record && !next.done && next.value.kind === "start") {
        const { inventory, actionHistory, quarantinedInventory } = record.playState;
        const { ownedWorldAdditions } = next.value.value.playState as OpenedSaveSource["playState"];
        opened = { keyId: record.keyId, actorId: record.actorId, version: crypto.randomUUID(),
          playState: { inventory, actionHistory, quarantinedInventory, ownedWorldAdditions } };
      }
    }
    if (!next || next.done) throw Error("wildz_owner_read_finished");
    if (next.value.kind === "end" && opened) {
      self.onmessage = firstSave;
      pages = next = undefined;
      self.postMessage({kind: "end", version: opened.version});
      return;
    }
    self.postMessage(next.value);
    // Prepare at most one more page while the game consumes this one.
    next = pages.next();
  } catch {
    self.postMessage(null);
  }
};

import { createWildzContinuityDatabase } from "./wildz-indexed-db";
import { ownerPages } from "./wildz-owner-pages";

let pages: ReturnType<typeof ownerPages> | undefined;
let next: ReturnType<ReturnType<typeof ownerPages>["next"]> | undefined;
self.onmessage = async ({ data }: MessageEvent<string>) => {
  try {
    if (!pages) {
      const record = await createWildzContinuityDatabase().read("ownerStates", data);
      pages = ownerPages(record);
      next = pages.next();
    }
    if (!next || next.done) throw Error("wildz_owner_read_finished");
    self.postMessage(next.value);
    // Prepare at most one more page while the game consumes this one.
    next = pages.next();
  } catch {
    self.postMessage(null);
  }
};

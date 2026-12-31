import { prepareOpeningReader } from "../../lib/storage/wildz-opening-owner";
import { defaultContinuityDatabase } from "@/lib/receiz/wildz-active-identity";
import { observeReceizKai, prepareReceizKai } from "@receiz/sdk";

export function prepareWildzOpeningServices() {
  // Open the existing connection during module evaluation. Session selection
  // and all source reads still belong to the normal bootstrap operation.
  prepareOpeningReader();
  void defaultContinuityDatabase.prepare?.().catch(() => undefined);
  const kai = observeReceizKai();
  if (kai.status === "unavailable" && !kai.refreshing) void prepareReceizKai().catch(() => undefined);
}

import { LocalCreationPlannerError, proposeLocalCreation } from "@/lib/receiz/wilds-local-creation-planner";
import { compileCreation, type CreationCompileContext } from "@/features/play/creation/compiler";
import { measureDesign, renderDesignSheet } from "@/features/play/creation/measured-design";
import { reviewParts } from "@/features/play/creation/design-parts";

// This is a private, nonphysical draft on an empty site. No account, stored
// game, material lots, admission or action endpoints participate.
const context: CreationCompileContext = {
  worldId: "worldmakers-demo", spaceId: "surface", quality: "low",
  pose: { position: { x: 16, y: 0, z: 16 }, yaw: 0 },
  sourceHead: "sha256:" + "0".repeat(64), physical: [],
  techniques: ["assembly", "masonry", "cultivation"], budget: { timber: 10000, stone: 10000, hay: 10000 }
};

export type Sheet = { html: string; parts: number; contacts: number; complete: boolean } | { error: string };

function createSheet(message: string): Sheet {
  if (!message || message.length > 450 || /[{}]/.test(message)) return { error: "Use a short description in plain English." };
  const proposal = proposeLocalCreation({
    actorId: "worldmakers-demo", requestId: "preview", context, message, workers: [], selected: null
  }, new AbortController().signal);
  if (!("definition" in proposal)) return { error: "Describe the full design to start a new draft." };
  const { definition } = proposal;
  const built = compileCreation(definition, context);
  if (built.status === "blocked") return { error: built.blockers[0]?.message || "Try a smaller layout." };
  const data = { definition, plan: built.plan, message };
  const design = measureDesign(data);
  const review = reviewParts(design);
  return { html: renderDesignSheet(data, design, review), parts: review.components.length,
    contacts: review.contacts.length, complete: review.complete };
}

const worker = self as unknown as { onmessage: (event: MessageEvent<string>) => void; postMessage: (sheet: Sheet) => void };
worker.onmessage = ({ data }) => {
  try { worker.postMessage(createSheet(data.trim())); }
  catch (e) { worker.postMessage({ error: e instanceof LocalCreationPlannerError ? e.message : "Try another description or one of the examples." }); }
};

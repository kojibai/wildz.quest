import type { CreationCompileContext } from "./compiler";
import { projectCreationCompilePhysical } from "./compile-environment";
import { creationWorldSourceHead } from "./world-source";
import type { WildsWorldProjection } from "../wilds-world-state";

export type CreationContextSeed = Omit<CreationCompileContext, "sourceHead" | "physical">;

export function projectActiveCreationContext(input: {
  active: boolean;
  context: CreationContextSeed | null;
  world: () => WildsWorldProjection;
  physical: Omit<Parameters<typeof projectCreationCompilePhysical>[0], "worldId" | "spaceId" | "sourceHead">;
}): CreationCompileContext | null {
  if (!input.active || !input.context) return null;
  // A player opening the welcome panel or choosing manual pieces doesn't
  // need a compiler checkpoint. Resolve both together on first actual use.
  const context = input.context;
  let resolved: CreationCompileContext | undefined;
  function read() {
    if (!resolved) {
      const sourceHead = creationWorldSourceHead(input.world());
      resolved = { ...context, sourceHead, physical: projectCreationCompilePhysical({ ...context, ...input.physical, sourceHead }) };
    }
    return resolved;
  }
  return { ...context, get sourceHead(){ return read().sourceHead; }, get physical(){ return read().physical; } };
}

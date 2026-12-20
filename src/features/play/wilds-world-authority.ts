import { verifyAnyWildsCard, type PortableCardAsset } from "./portable-card";
import type { WildsWorldCommand } from "./wilds-world-service";
import { verifyKaiTemporalRoot, type KaiTemporalRoot } from "./kai-temporal-root";
import { isWildsCivicCommand } from "./wilds-civic-command";

export type KaiRootedWildsWorldCommand = WildsWorldCommand & { kai: KaiTemporalRoot };

export function withWildsWorldCommandKai<T extends WildsWorldCommand>(command: T, kai: KaiTemporalRoot): T & { kai: KaiTemporalRoot } {
  return { ...command, kai: verifyKaiTemporalRoot(kai) };
}

export function verifyWildsWorldCommandKai(command: WildsWorldCommand): KaiTemporalRoot {
  if (!command.kai) throw new Error("wilds_world_kai_root_required");
  return verifyKaiTemporalRoot(command.kai);
}

export function worldCommandRequiresCard(command: WildsWorldCommand) {
  return command.type === "construction.burrow.dig" || command.type === "raid.act"
    || command.type === "raid.contribute"
    || command.type === "ecology.contribute"
    || command.type === "story.trainer_battle"
    || command.type === "story.tournament_battle"
    || command.type === "story.tournament_enter"
    || ((command.type === "construction.site.work" || command.type.startsWith("structure.") || command.type === "tool.steward.craft") && "mandate" in command && Boolean(command.mandate))
    || (command.type === "story.contribute" && Boolean(command.cardProofDigest));
}

export function verifyWildsWorldCommandCard(input: {
  command: WildsWorldCommand;
  card: PortableCardAsset | undefined;
}) {
  if (!worldCommandRequiresCard(input.command)) return input.card;
  let verified = false;
  try {
    verified = Boolean(input.card && verifyAnyWildsCard(input.card).ok);
  } catch {
    verified = false;
  }
  if (!input.card || !verified) throw new Error("wilds_world_verified_card_required");
  if ("cardProofDigest" in input.command && input.command.cardProofDigest !== input.card.proof.digest) {
    throw new Error("wilds_world_card_proof_invalid");
  }
  return input.card;
}

export function isWildsEdgeImmediateConstructionCommand(command: Pick<WildsWorldCommand, "type">) {
  return command.type === "creation.construct" || command.type === "creation.evolve" || command.type === "creation.action" || command.type === "construction.burrow.dig" || command.type === "construction.project.create" || command.type.startsWith("construction.component.");
}

export function isWildsEdgeAdmittedCommand(command: Pick<WildsWorldCommand, "type">) {
  return command.type==="camp.torch.light" || isWildsCivicCommand(command) || isWildsEdgeImmediateConstructionCommand(command);
}

import { creatureForm } from "../../play/creature-catalog";
import { deriveCardVariant } from "../../play/card-variant";
import { deriveBirthGenome } from "../../play/heartbound-genome";
import { projectLivingGenomeCreatureVisualIdentity } from "../../play/creature-visual-identity";
import type { ArenaAffinity, MortalArenaState, MortalArenaFighter } from "./types";

export function mortalArenaCameraDistance(input: {
  separationX: number;
  separationZ: number;
  aspect: number;
  verticalFovDegrees: number;
}) {
  const aspect = Number.isFinite(input.aspect) && input.aspect > 0 ? Math.max(.35, input.aspect) : 1;
  const verticalFov = Math.max(20, Math.min(80, input.verticalFovDegrees)) * Math.PI / 180;
  const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * aspect);
  const halfCombatWidth = Math.abs(input.separationX) / 2 + 2.2;
  const horizontalFit = halfCombatWidth / Math.max(.12, Math.tan(horizontalFov / 2));
  const depthFit = 10.4 + Math.abs(input.separationZ) * .48;
  return Math.max(10.4, Math.min(32, Math.max(horizontalFit, depthFit)));
}

export function mortalArenaRivalCreature(affinity: ArenaAffinity, lead?: string) {
  const form = lead && creatureForm(lead);
  if (form) return {familyId:form.familyId, formId:form.id};
  if (affinity === "Grove") return { familyId: "mintcub", formId: "mintcub-3" } as const;
  if (affinity === "Spark" || affinity === "Ember") return { familyId: "voltray", formId: "voltray-3" } as const;
  if (affinity === "Tide") return { familyId: "ledgerfox", formId: "ledgerfox-3" } as const;
  return { familyId: "titanseal", formId: "titanseal-3" } as const;
}

export type ArenaImpact = {
  receiving: 0 | 1;
  attacker: MortalArenaFighter;
  defender: MortalArenaFighter;
  damage: number;
};

// A tag changes the active health bar without necessarily landing a blow.
// Compare the same fighters, including one knocked out just before a tag.
export function arenaImpacts(before: MortalArenaState, after: MortalArenaState) {
  if (before.matchId !== after.matchId || after.tick <= before.tick) return;
  let hits: ArenaImpact[] | undefined;
  for (let i = 0; i < 2; i++) {
    const receiving = i === 0 ? 0 : 1;
    const team = after.sides[receiving];
    const opposing = after.sides[receiving === 0 ? 1 : 0];
    for (let j = 0; j < team.fighters.length; j++) {
      const defender = team.fighters[j]!;
      const previous = before.sides[receiving].fighters[j];
      if (!previous || previous.creatureId !== defender.creatureId || previous.vitality <= defender.vitality) continue;
      (hits ??= []).push({ receiving, attacker:opposing.fighters[opposing.activeIndex]!, defender,
        damage:previous.vitality - defender.vitality });
    }
  }
  return hits;
}

// NPC art only. The selected trainer's actual roster supplies the form,
// and the campaign definition already carries its stable cosmetic seed.
export function arenaRivalAppearance(formId:string, seed?:string) {
  const form = creatureForm(formId);
  if (!form || !seed) return null;
  const variant = { ...deriveCardVariant(seed,1), palette:form.palette };
  const genome = deriveBirthGenome({ formId, proofDigest:seed, variant });
  const view = projectLivingGenomeCreatureVisualIdentity(genome, formId);
  return { ...view, anatomy:{ ...view.anatomy, appendages:view.appendages } };
}

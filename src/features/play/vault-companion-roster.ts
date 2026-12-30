import { indexCompanionCarousel } from "./companion-command-model";
import { emptyAdventureCondition, type AdventureCardCondition } from "./adventure/card-condition";
import { creatureForm } from "./creature-catalog";
import type { PlayState } from "./game-state";
import { currentCreatureHistoryProjection, currentRevision } from "./living-card-proof";
import { isLivingCardAsset } from "./living-card-types";
import type { PortableCardAsset } from "./portable-card";

export type VaultCompanionRosterEntry = Readonly<{
  asset: PortableCardAsset;
  name: string;
  level: number;
  xp: number;
  bond: number;
  fatigue: number;
  injuryCount: number;
  conditionLabel: "Ready" | "Tired" | "Recovering" | "Injured";
  element: string;
  species: string;
  active: boolean;
  newlyCaptured: boolean;
}>;

export type VaultCompanionRosterInput = Readonly<{
  inventory: readonly PortableCardAsset[];
  companionProgress: PlayState["companionProgress"];
  cardConditions: PlayState["adventureConditions"];
  activeAssetId: string | null;
  newAssetId: string | null;
}>;

function projectRosterConditionLabel(condition: AdventureCardCondition): VaultCompanionRosterEntry["conditionLabel"] {
  if (condition.recovery && condition.recovery.state !== "stable") return "Recovering";
  if (condition.injuries.length) return "Injured";
  if (condition.fatigue > 0) return "Tired";
  return "Ready";
}

function rosterSource(asset: PortableCardAsset, conditions: VaultCompanionRosterInput["cardConditions"]) {
  const history = isLivingCardAsset(asset) ? currentCreatureHistoryProjection(asset) : null;
  const condition = history?.condition ?? conditions[asset.id] ?? emptyAdventureCondition(asset.id);
  const retired = condition.life === "dead"
    || (isLivingCardAsset(asset) && Boolean(currentRevision(asset).growth.life?.retired));
  return { history, condition, retired };
}

// Both membership readers consult only the dead flag on transient
// conditions. Always run the existing readers against the actual inventory
// on card changes. Work, fatigue and XP still feed every displayed entry.
const allAlive: PlayState["adventureConditions"] = Object.freeze({});
export function rosterLifeConditions(conditions: PlayState["adventureConditions"]) {
  for (const id in conditions) {
    if (conditions[id]?.life === "dead") return conditions;
  }
  return allAlive;
}

// The command needs only order and membership until the drawer opens.
// Level, bond and the selected ID can change without invalidating this index.
export function indexVaultCompanions(inventory: VaultCompanionRosterInput["inventory"], conditions: VaultCompanionRosterInput["cardConditions"]) {
  const members: PortableCardAsset[] = [];
  const carousel = indexCompanionCarousel(inventory, asset => {
    // A legacy card without a condition has no retirement record. Its
    // default condition and arrays are only needed for a displayed entry.
    if ((isLivingCardAsset(asset) || conditions[asset.id] || !asset.id.trim()) &&
        rosterSource(asset, conditions).retired) return false;
    members.push(asset);
    return true;
  });
  return { members, carousel };
}

export function projectVaultCompanionRoster(input: VaultCompanionRosterInput): readonly VaultCompanionRosterEntry[] {
  return input.inventory.flatMap((asset) => {
    const { history, condition, retired } = rosterSource(asset, input.cardConditions);
    if (retired) return [];

    const progress = history
      ? { level: history.level, xp: history.xp, bond: history.bond }
      : input.companionProgress[asset.id]
        ?? input.companionProgress[asset.manifest.familyId]
        ?? { level: 1, xp: 0, bond: 0 };
    const form = creatureForm(asset.manifest.formId);
    return [{
      asset,
      name: asset.manifest.name,
      level: progress.level,
      xp: progress.xp,
      bond: progress.bond,
      fatigue: condition.fatigue,
      injuryCount: condition.injuries.length,
      conditionLabel: projectRosterConditionLabel(condition),
      element: form?.element ?? "Unknown",
      species: asset.manifest.species,
      active: asset.id === input.activeAssetId,
      newlyCaptured: asset.id === input.newAssetId
    }];
  });
}

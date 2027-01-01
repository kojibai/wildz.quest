import {creatureFamilies, creatureForm, creatureForms, type CreatureFamily} from "./creature-catalog";
import type {PortableCardAsset} from "./portable-card";

// Count the forms held in the current Vault, including memorials. Earlier
// revisions and look-alikes do not fill an absent catalog stage.
export function indexVaultCollection(cards: readonly PortableCardAsset[]) {
  const firstByForm = new Map<string, PortableCardAsset>();
  const inventoryIds: string[] = [];
  let allKnown = true;
  for (const card of cards) {
    inventoryIds.push(card.id);
    const id = card.manifest.formId;
    if (firstByForm.has(id)) continue;
    if (creatureForm(id)) firstByForm.set(id, card);
    else allKnown = false;
  }
  const oneAway: CreatureFamily[] = [], started: CreatureFamily[] = [], complete: CreatureFamily[] = [];
  for (const family of creatureFamilies) {
    let held = 0;
    for (const id of family.formIds) if (firstByForm.has(id)) held++;
    if (held === 3) complete.push(family);
    else if (held === 2) oneAway.push(family);
    else if (held === 1) started.push(family);
  }
  return {
    allKnown, inventoryIds, firstByForm, oneAway, complete, families: [...oneAway, ...started, ...complete],
    totalFamilies: creatureFamilies.length, totalForms: creatureForms.length
  };
}

export type VaultCollection = ReturnType<typeof indexVaultCollection>;

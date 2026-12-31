import { restoreActivityTail } from "../../features/play/wallet/wilds-activity-history";
import { pinTransferredPlayerFields, playerFieldBase, restorePlayerFields, type PlayerFields, type PlayerFieldReuse, captureArchive, reuseArchive, pinReceivedQuarantine, type HeldArchive } from "../../features/play/wilds-held-archive";
import { applyInventoryDelta, type InventoryDelta } from "./wildz-inventory-delta";
import { admitWorkerCards } from "./wildz-worker-inventory";
import { worldProofBase, retainReceivedWildsWorldProofs, restoreWorldProofs, type WorldProofKey } from "../../features/play/wilds-received-proof-immutability";
import { createWildsPlayerVault } from "../../features/play/wilds-player-vault";
import { mergeWildsExplorationAtlases, normalizeWildsExplorationAtlas, type WildsExplorationAtlas } from "../../features/play/wilds-exploration-atlas";
import type { WildzPlayerStateProjectionInput } from "./wildz-player-state-serializer";

export type WildzPlayerProjectionMessage = {
  id: string;
  keyFile?: import("@receiz/sdk").ReceizKeyFile;
  input: WildzPlayerStateProjectionInput;
  fieldReuse?: PlayerFieldReuse;
  offeredFields?:(keyof PlayerFields)[];
  actionBase?: string;
  actionCount?: number;
  reuseInventory?: boolean;
  atlasBaseId?: string;
  incremental?: boolean;
  resetRuns?: boolean;
  inventoryBaseId?: string;
  creationBaseId?: string;
  reuseProofs?: WorldProofKey[];
  inventoryDelta?: InventoryDelta;
};

/** Worker-local references reduce copying. The emitted player vault stays complete. */
export function createWildzPlayerProjection() {
  let previous: { fields:PlayerFields; id: string; owner: string; inventory: WildzPlayerStateProjectionInput["playState"]["inventory"];
    history: WildzPlayerStateProjectionInput["playState"]["actionHistory"]; archive: HeldArchive; held: ReturnType<typeof worldProofBase> } | undefined;
  let lastAtlas: { id: string; owner: string; value: WildsExplorationAtlas } | undefined;
  return (message: WildzPlayerProjectionMessage) => {
    const { input } = message;
    const base = previous?.owner === input.playerId ? previous : undefined;
    let inventory = input.playState.inventory;
    if (message.inventoryDelta || message.reuseInventory) {
      if (!base || base.id !== message.inventoryBaseId || inventory.length || (message.reuseInventory && message.inventoryDelta))
        throw Error("wildz_player_projection_inventory_missing");
      inventory = message.inventoryDelta
        ? applyInventoryDelta(base.inventory, message.inventoryDelta, "wildz_player_projection_delta_invalid")
        : base.inventory;
    } else {
      admitWorkerCards(inventory, "wildz_player_projection_card_invalid");
    }
    let world = input.playState.ownedWorldAdditions;
    if (message.creationBaseId !== undefined || message.reuseProofs !== undefined) {
      if (!base || base.id !== message.creationBaseId || !message.reuseProofs)
        throw Error("wildz_player_projection_creation_missing");
      world = restoreWorldProofs(world,base.held,message.reuseProofs);
    }
    let territory = input.playState.explorationAtlas;
    if (message.atlasBaseId) {
      if (lastAtlas?.id !== message.atlasBaseId || lastAtlas.owner !== input.playerId) throw new Error("wildz_player_projection_atlas_missing");
      territory = territory.rows.length || territory.siteKeys.length || territory.pages
        ? mergeWildsExplorationAtlases(lastAtlas.value, territory) : lastAtlas.value;
    }
    // Keep the supplied territory independent of the sight around this particular
    // movement. The vault normalizer adds sight for each individual snapshot.
    const atlas = normalizeWildsExplorationAtlas(territory, { x: 0, z: 0 });
    let actionHistory = input.playState.actionHistory;
    const count = message.actionCount ?? 0;
    if (message.actionBase !== undefined || count !== 0) {
      if (!base || base.id !== message.actionBase || !Number.isSafeInteger(count) || count <= 0 ||
        count > base.history.length || !Array.isArray(actionHistory)) throw Error("wildz_player_projection_history_missing");
      actionHistory = restoreActivityTail(base.history,count,actionHistory);
    }
    const state = restorePlayerFields(input.playState,message.fieldReuse,base?.id,base?.fields);
    const playState = reuseArchive({...state,actionHistory,inventory,ownedWorldAdditions:world,explorationAtlas:atlas},base?.archive);
    retainReceivedWildsWorldProofs(playState.ownedWorldAdditions);
    pinReceivedQuarantine(playState);
    const player = createWildsPlayerVault({...input,playState});
    if ((playState.quarantinedInventory?.length ?? 0) !== (player.playState.quarantinedInventory?.length ?? 0))
      throw Error("wildz_quarantined_card_invalid");
    // Cache only after normalization/verification succeeds.
    // Normalization can migrate or merge cards. Delta slots refer to
    // the input sequence, never to the resulting display order.
    // Preserve the dispatched tables, not a filtered projection. They
    // remain inputs to the normal vault projector for each later request.
    pinTransferredPlayerFields(playState,message.offeredFields ?? []);
    const fields = playerFieldBase(playState,true);
    previous = { fields, id: message.id, owner: input.playerId, history:player.playState.actionHistory, inventory: inventory.slice(), archive: captureArchive(player.playState), held: worldProofBase(playState.ownedWorldAdditions) };
    lastAtlas = { id: message.id, owner: input.playerId, value: atlas };
    return player;
  };
}

export function createWildzPlayerProjectionEncoder() {
  const project = createWildzPlayerProjection();
  return (message: WildzPlayerProjectionMessage) => JSON.stringify({player:project(message)});
}

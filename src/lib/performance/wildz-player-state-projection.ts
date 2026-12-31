import { normalizeWildsActivityHistory } from "../../features/play/wallet/wilds-activity-history";
import { captureArchive, reuseArchive, pinReceivedQuarantine, type HeldArchive } from "../../features/play/wilds-held-archive";
import { applyInventoryDelta, type InventoryDelta } from "./wildz-inventory-delta";
import { admitWorkerCards } from "./wildz-worker-inventory";
import { creationBase, retainReceivedWildsWorldProofs } from "../../features/play/wilds-received-proof-immutability";
import { createWildsPlayerVault } from "../../features/play/wilds-player-vault";
import { mergeWildsExplorationAtlases, normalizeWildsExplorationAtlas, type WildsExplorationAtlas } from "../../features/play/wilds-exploration-atlas";
import type { WildzPlayerStateProjectionInput } from "./wildz-player-state-serializer";

export type WildzPlayerProjectionMessage = {
  id: string;
  keyFile?: import("@receiz/sdk").ReceizKeyFile;
  input: WildzPlayerStateProjectionInput;
  actionBase?: string;
  actionCount?: number;
  reuseInventory?: boolean;
  atlasBaseId?: string;
  incremental?: boolean;
  resetRuns?: boolean;
  inventoryBaseId?: string;
  creationBaseId?: string;
  inventoryDelta?: InventoryDelta;
};

/** Worker-local references reduce copying. The emitted player vault stays complete. */
export function createWildzPlayerProjection() {
  let previous: { id: string; owner: string; inventory: WildzPlayerStateProjectionInput["playState"]["inventory"];
    history: WildzPlayerStateProjectionInput["playState"]["actionHistory"]; archive: HeldArchive; held: ReturnType<typeof creationBase> } | undefined;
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
    if (message.creationBaseId !== undefined) {
      if (!base?.held || message.creationBaseId !== base.id
        || !world?.creations || !world.creationEvents || Object.keys(world.creations).length || Object.keys(world.creationEvents).length)
        throw Error("wildz_player_projection_creation_missing");
      world = { ...world, creations: { ...base.held.creations }, creationEvents: { ...base.held.creationEvents } };
    } else if (world) {
      // Only the worker's private copy. Freezing saves a JSON round trip
      // through normalizeWildsRuntimePlayState, never proof validation.
      retainReceivedWildsWorldProofs({ creations: world.creations, creationEvents: world.creationEvents });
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
      actionHistory = count === base.history.length && !actionHistory.length ? base.history
        : normalizeWildsActivityHistory(base.history.slice(0,count).concat(actionHistory));
    }
    const playState = reuseArchive({...input.playState,actionHistory,inventory,ownedWorldAdditions:world,explorationAtlas:atlas},base?.archive);
    pinReceivedQuarantine(playState);
    const player = createWildsPlayerVault({...input,playState});
    if ((playState.quarantinedInventory?.length ?? 0) !== (player.playState.quarantinedInventory?.length ?? 0))
      throw Error("wildz_quarantined_card_invalid");
    // Cache only after normalization/verification succeeds.
    // Normalization can migrate or merge cards. Delta slots refer to
    // the input sequence, never to the resulting display order.
    previous = { id: message.id, owner: input.playerId, history:player.playState.actionHistory, inventory: inventory.slice(), archive: captureArchive(player.playState), held: creationBase(world) };
    lastAtlas = { id: message.id, owner: input.playerId, value: atlas };
    return player;
  };
}

export function createWildzPlayerProjectionEncoder() {
  const project = createWildzPlayerProjection();
  return (message: WildzPlayerProjectionMessage) => JSON.stringify({player:project(message)});
}

import { normalizeWildsActivityHistory, retainedHistory } from "../../features/play/wallet/wilds-activity-history";
import { exactHeldRow, captureArchive, reuseArchive, pinReceivedQuarantine, type HeldArchive } from "../../features/play/wilds-held-archive";
import { admitWorkerCards, restoreWorkerInventory } from "./wildz-worker-inventory";
import { creationBase, retainReceivedWildsWorldProofs, unchangedRows } from "../../features/play/wilds-received-proof-immutability";
import { applyInventoryDelta, type InventoryDelta } from "./wildz-inventory-delta";
import type { PlayState } from "../../features/play/game-state";
import { retainAdmittedWildsInventory } from "../../features/play/admitted-inventory";
import { saveWildzRestoredPlayState, type WildzPlayerContinuity } from "../../features/identity/wildz-restore";
import type { WildzCharacterGenesis } from "../../features/identity/wildz-genesis";
import type { WildzIdentitySession } from "../receiz/wildz-identity-repository";
import type { WildzContinuityDatabase } from "../storage/wildz-indexed-db";

export type WildzDurableSaveInput = {
  session: WildzIdentitySession;
  playState: PlayState;
  player?: WildzPlayerContinuity | null;
  character?: WildzCharacterGenesis | null;
};
export type WildzInventoryPin = { id: string; digest: string };
export type WildzDurableSaveMessage = {
  id: string;
  input: WildzDurableSaveInput;
  inventoryVersion: string;
  baseInventoryVersion?: string;
  reuseInventory?: boolean;
  actionBase?:string;
  actionCount?:number;
  retainActions?:boolean;
  creationBaseId?: string;
  retainCreations?: boolean;
  inventoryDelta?: InventoryDelta;
  returnInventory?: boolean;
};
export type WildzDurableSaveReply =
  | { id: string; ok: true; sameActions?:boolean; reusedActions?:number; retainedCreations?: boolean; playState: PlayState; inventoryPins: WildzInventoryPin[]; inventoryVersion: string | null; includesInventory: boolean }
  | { id: string; ok: false; error: string; fallbackSafe?: true };

export const wildzInventoryPins = (inventory: PlayState["inventory"]) => inventory.map(card => ({ id: card.id, digest: card.proof.digest }));
export function wildzInventoryPinsMatch(pins: readonly WildzInventoryPin[], inventory: PlayState["inventory"]) {
  return pins.length === inventory.length && pins.every((pin, index) => pin.id === inventory[index]?.id && pin.digest === inventory[index]?.proof.digest);
}

/** The worker verifies changed source bytes, then saves through the existing
 * owner-state transaction. Cache only a committed, admitted exact inventory. */
export function createWildzDurableSaveProcessor(database: WildzContinuityDatabase) {
  let cached: { scope: string; version: string; history:PlayState["actionHistory"]; archive: HeldArchive; held?: ReturnType<typeof creationBase>; inventory: PlayState["inventory"] } | null = null;
  let saving = false;
  return async (message: WildzDurableSaveMessage): Promise<Extract<WildzDurableSaveReply, { ok: true }>> => {
    if (saving) throw Error("wildz_durable_save_busy");
    saving = true;
    try {
      const input = message.input, scope = `${encodeURIComponent(input.session.keyId)}:${encodeURIComponent(input.session.actorId)}`;
      if (!message.id || !message.inventoryVersion || !Array.isArray(input.playState.inventory)) throw Error("wildz_durable_save_message_invalid");
      if (message.reuseInventory && message.inventoryDelta) throw Error("wildz_durable_save_inventory_invalid");
      let world = input.playState.ownedWorldAdditions;
      if (message.creationBaseId !== undefined) {
        if (!message.retainCreations || !cached?.held || cached.scope !== scope || cached.version !== message.creationBaseId ||
          !world?.creations || !world.creationEvents || Object.keys(world.creations).length || Object.keys(world.creationEvents).length)
          throw Error("wildz_durable_save_creation_version_invalid");
        world = { ...world, creations: { ...cached.held.creations }, creationEvents: { ...cached.held.creationEvents } };
      } else if (world) {
        retainReceivedWildsWorldProofs({creations: world.creations, creationEvents: world.creationEvents});
      }
      const held = message.retainCreations && creationBase(world);
      let inventory = input.playState.inventory;
      if (message.reuseInventory || message.inventoryDelta) {
        if (inventory.length || !cached || cached.scope !== scope || cached.version !== message.baseInventoryVersion) throw Error("wildz_durable_save_inventory_version_invalid");
        inventory = cached.inventory;
      }
      if (message.inventoryDelta) {
        inventory = applyInventoryDelta(inventory, message.inventoryDelta, "wildz_durable_save_inventory_delta_invalid");
        inventory = retainAdmittedWildsInventory(inventory);
      } else if (!message.reuseInventory) {
        await restoreWorkerInventory(input.session, inventory, database);
        admitWorkerCards(inventory, "wildz_durable_save_card_invalid");
        inventory = retainAdmittedWildsInventory(inventory);
      }
      const archive = cached?.scope === scope ? cached.archive : undefined;
      const count = message.actionCount ?? 0;
      if (!Number.isSafeInteger(count) || count<0 || ((count || message.actionBase!==undefined) &&
          (!count || !cached || cached.scope!==scope || cached.version!==message.actionBase ||
           count>cached.history.length || !Array.isArray(input.playState.actionHistory))))
        throw Error("wildz_durable_save_history_version_invalid");
      const actions = input.playState.actionHistory;
      const history = count && count === cached!.history.length && !actions.length
        ? cached!.history
        : normalizeWildsActivityHistory(count ? cached!.history.slice(0, count).concat(actions) : actions);
      const incoming = reuseArchive({...input.playState, actionHistory:history, ownedWorldAdditions:world, inventory},archive);
      pinReceivedQuarantine(incoming);
      const playState = await saveWildzRestoredPlayState(
        { database, ...input, playState: incoming },
        message.inventoryDelta ? cached?.inventory : undefined,archive
      );
      const pins = wildzInventoryPins(playState.inventory), matches = wildzInventoryPinsMatch(pins, inventory);
      // The transaction can select a stronger stored ledger or filter rows.
      // Echo references only if the actual commit kept every exact row.
      const savedWorld = playState.ownedWorldAdditions;
      const same = held && matches && unchangedRows(held.creations, savedWorld.creations)
        && unchangedRows(held.creationEvents, savedWorld.creationEvents);
      const savedActions = playState.actionHistory;
      const reusedActions = matches && count && savedActions.length>=count &&
        (cached!.history === savedActions || cached!.history.every((entry,i)=>i >= count || entry === savedActions[i])) ? count : 0;
      const sameActions = matches && message.retainActions && reusedActions===count && Array.isArray(actions)
        && actions.length+count===savedActions.length && actions.every((entry,i)=>exactHeldRow(savedActions[i+count],entry));
      cached = matches ? { scope, history:retainedHistory(savedActions) ? savedActions : savedActions.slice(), archive:captureArchive(playState), version: message.inventoryVersion, inventory: playState.inventory,
        ...(held && same ? { held } : {}) } : null;
      const includesInventory = Boolean(message.returnInventory || !matches);
      return { id: message.id, ok: true, playState: { ...playState,
        ...(includesInventory ? {} : {inventory: []}),
        ...(sameActions ? {actionHistory:[]} : reusedActions ? {actionHistory:savedActions.slice(reusedActions)} : {}),
        ...(same ? {ownedWorldAdditions: {...savedWorld, creations: {}, creationEvents: {}}} : {}) },
        ...(same ? {retainedCreations: true} : {}),
        ...(sameActions ? {sameActions:true} : reusedActions ? {reusedActions} : {}),
        inventoryPins: pins, inventoryVersion: cached?.version ?? null, includesInventory };
    } finally { saving = false; }
  };
}

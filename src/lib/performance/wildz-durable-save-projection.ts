import { normalizeWildsActivityHistory, retainedHistory, restoreActivityTail, sharedActivityCount } from "../../features/play/wallet/wilds-activity-history";
import { playerFieldBase, sharedPlayerFields, omitPlayerFields, restorePlayerFields, type PlayerFieldReuse, type PlayerFields, exactHeldRow, captureArchive, reuseArchive, pinReceivedQuarantine, type HeldArchive } from "../../features/play/wilds-held-archive";
import { restoreWildzInventoryMemory, restoreWildzCarriedCards } from "../../features/identity/wildz-inventory-memory";
import { admitWorkerCards, restoreWorkerInventory } from "./wildz-worker-inventory";
import { worldProofBase, retainReceivedWildsWorldProofs, restoreWorldProofs, type WorldProofKey, sharedWorldProofs, omitWorldProofs } from "../../features/play/wilds-received-proof-immutability";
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
  fieldReuse?: PlayerFieldReuse;
  offeredFields?: (keyof PlayerFields)[];
  baseInventoryVersion?: string;
  reuseInventory?: boolean;
  actionBase?:string;
  actionCount?:number;
  retainActions?:boolean;
  creationBaseId?: string;
  reuseProofs?: WorldProofKey[];
  retainProofs?: WorldProofKey[];
  inventoryDelta?: InventoryDelta;
  returnInventory?: boolean;
};
export type WildzDurableSaveReply =
  | { id: string; ok: true; reusedInventoryVersion?:string; retainedFields?:PlayerFieldReuse; sameActions?:boolean; reusedActions?:number; retainedProofs?: WorldProofKey[]; playState: PlayState; inventoryPins: WildzInventoryPin[]; inventoryVersion: string | null; includesInventory: boolean }
  | { id: string; ok: false; error: string; fallbackSafe?: true };

export const wildzInventoryPins = (inventory: PlayState["inventory"]) => inventory.map(card => ({ id: card.id, digest: card.proof.digest }));
export function wildzInventoryPinsMatch(pins: readonly WildzInventoryPin[], inventory: PlayState["inventory"]) {
  return pins.length === inventory.length && pins.every((pin, index) => pin.id === inventory[index]?.id && pin.digest === inventory[index]?.proof.digest);
}

export class OpeningUnavailable extends Error {}

// Never accepted from postMessage. This is the private result of the owner
// worker's own IndexedDB read, before sharing any pages with the window.
export type OpenedSaveSource = {
  keyId:string; actorId:string; version:string;
  playState:Pick<PlayState,"inventory"|"actionHistory"|"ownedWorldAdditions"|"quarantinedInventory">;
};

/** The worker verifies changed source bytes, then saves through the existing
 * owner-state transaction. Cache only a committed, admitted exact inventory. */
export function createWildzDurableSaveProcessor(database: WildzContinuityDatabase, opened?: OpenedSaveSource) {
  let cached: { fields:PlayerFields; scope: string; version: string; history:PlayState["actionHistory"]; archive: HeldArchive; held?: ReturnType<typeof worldProofBase>; inventory: PlayState["inventory"] } | null = null;
  let saving = false;
  return async (message: WildzDurableSaveMessage): Promise<Extract<WildzDurableSaveReply, { ok: true }>> => {
    if (saving) throw Error("wildz_durable_save_busy");
    saving = true;
    try {
      const input = message.input, scope = `${encodeURIComponent(input.session.keyId)}:${encodeURIComponent(input.session.actorId)}`;
      if (!message.id || !message.inventoryVersion || !Array.isArray(input.playState.inventory)) throw Error("wildz_durable_save_message_invalid");
      if (message.reuseInventory && message.inventoryDelta) throw Error("wildz_durable_save_inventory_invalid");
      if (opened) {
        const prior = opened;
        opened = undefined;
        if (message.baseInventoryVersion !== undefined) {
          if (prior.keyId !== input.session.keyId || prior.actorId !== input.session.actorId ||
              !prior.version || prior.version !== message.baseInventoryVersion)
            throw Error("wildz_durable_save_opening_invalid");
          const state = prior.playState;
          const inventory = await restoreWildzInventoryMemory(database,input.session,state.inventory);
          if (!inventory) throw new OpeningUnavailable("wildz_durable_save_opening_unavailable");
          await restoreWildzCarriedCards(database,input.session,state).catch(()=>false);
          retainReceivedWildsWorldProofs(state.ownedWorldAdditions);
          pinReceivedQuarantine(state);
          Object.freeze(inventory);
          cached = {scope, version:prior.version, inventory:retainAdmittedWildsInventory(inventory),
            history:normalizeWildsActivityHistory(state.actionHistory), held:worldProofBase(state.ownedWorldAdditions),
            fields:playerFieldBase({quarantinedInventory:state.quarantinedInventory}), archive:captureArchive(state)};
        }
      }
      let world = input.playState.ownedWorldAdditions;
      if (message.creationBaseId !== undefined || message.reuseProofs !== undefined) {
        if (!cached?.held || cached.scope !== scope || cached.version !== message.creationBaseId || !message.reuseProofs)
          throw Error("wildz_durable_save_creation_version_invalid");
        world = restoreWorldProofs(world,cached.held,message.reuseProofs);
      }
      let inventory = input.playState.inventory;
      if (message.reuseInventory || message.inventoryDelta) {
        if (inventory.length || !cached || cached.scope !== scope || cached.version !== message.baseInventoryVersion) throw Error("wildz_durable_save_inventory_version_invalid");
        inventory = cached.inventory;
      }
      if (message.inventoryDelta) {
        inventory = applyInventoryDelta(inventory, message.inventoryDelta, "wildz_durable_save_inventory_delta_invalid");
        Object.freeze(inventory);
        inventory = retainAdmittedWildsInventory(inventory);
      } else if (!message.reuseInventory) {
        await restoreWorkerInventory(input.session, inventory, database, input.playState);
        admitWorkerCards(inventory, "wildz_durable_save_card_invalid");
        // The message can be held by an in-process adapter. Keep our own
        // immutable order without freezing its array or copying any card.
        inventory = inventory.slice();
        Object.freeze(inventory);
        inventory = retainAdmittedWildsInventory(inventory);
      }
      const archive = cached?.scope === scope ? cached.archive : undefined;
      const count = message.actionCount ?? 0;
      if (!Number.isSafeInteger(count) || count<0 || ((count || message.actionBase!==undefined) &&
          (!count || !cached || cached.scope!==scope || cached.version!==message.actionBase ||
           count>cached.history.length || !Array.isArray(input.playState.actionHistory))))
        throw Error("wildz_durable_save_history_version_invalid");
      const actions = input.playState.actionHistory;
      const history = count ? restoreActivityTail(cached!.history,count,actions) : normalizeWildsActivityHistory(actions);
      const state = restorePlayerFields(input.playState,message.fieldReuse,cached?.scope===scope ? cached.version : undefined,cached?.fields);
      const incoming = reuseArchive({...state, actionHistory:history, ownedWorldAdditions:world, inventory},archive);
      retainReceivedWildsWorldProofs(incoming.ownedWorldAdditions);
      const held = worldProofBase(incoming.ownedWorldAdditions,message.retainProofs ?? []);
      pinReceivedQuarantine(incoming);
      const playState = await saveWildzRestoredPlayState(
        { database, ...input, playState: incoming },
        message.inventoryDelta ? cached?.inventory : undefined,archive
      );
      // Only the same admitted cards, in the same order, committed against
      // this exact previous version can use the short acknowledgement.
      const reuse = message.reuseInventory && !message.returnInventory
        && (playState.inventory===inventory || (playState.inventory.length===inventory.length && inventory.every((card,i)=>card===playState.inventory[i])));
      const pins = reuse ? [] : wildzInventoryPins(playState.inventory);
      const matches = reuse || wildzInventoryPinsMatch(pins, inventory);
      // The transaction can select a stronger stored ledger or filter rows.
      // Echo references only if the actual commit kept every exact row.
      const savedWorld = playState.ownedWorldAdditions;
      const committed = worldProofBase(savedWorld,message.retainProofs ?? []);
      const shared = matches ? sharedWorldProofs(held,committed) : [];
      const savedActions = playState.actionHistory;
      const reusedActions = matches && count && sharedActivityCount(cached!.history,savedActions) >= count ? count : 0;
      const sameActions = matches && message.retainActions && reusedActions===count && Array.isArray(actions)
        && actions.length+count===savedActions.length && actions.every((entry,i)=>exactHeldRow(savedActions[i+count],entry));
      const fields = playerFieldBase(playState);
      const offered:PlayerFields = {};
      for (const key of message.offeredFields ?? []) {
        if (Object.hasOwn(fields,key)) Object.assign(offered,{[key]:incoming[key]});
      }
      const retainedFields = matches ? sharedPlayerFields(fields,offered,message.inventoryVersion,true) : undefined;
      cached = matches ? { fields, scope, history:retainedHistory(savedActions) ? savedActions : savedActions.slice(), archive:captureArchive(playState), version: message.inventoryVersion, inventory: playState.inventory,
        held:committed } : null;
      const includesInventory = Boolean(message.returnInventory || !matches);
      return { id: message.id, ok: true, retainedFields, playState: { ...omitPlayerFields(playState,retainedFields),
        ...(includesInventory ? {} : {inventory: []}),
        ...(sameActions ? {actionHistory:[]} : reusedActions ? {actionHistory:savedActions.slice(reusedActions)} : {}),
        ownedWorldAdditions:omitWorldProofs(savedWorld,shared) },
        ...(shared.length ? {retainedProofs: shared} : {}),
        ...(sameActions ? {sameActions:true} : reusedActions ? {reusedActions} : {}),
        ...(reuse ? {reusedInventoryVersion:message.baseInventoryVersion} : {}),
        inventoryPins: pins, inventoryVersion: cached?.version ?? null, includesInventory };
    } finally { saving = false; }
  };
}

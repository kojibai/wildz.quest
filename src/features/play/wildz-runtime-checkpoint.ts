import { wildsPlayerLedgerPulse, hasLaterWildsPlayerLedger, retainClosedWildsCapture, retainWildsExploration } from "./wilds-play-state-source";
import { parseWildsCheckpoint, type PlayState } from "./game-state";
import {
  createAdmittedWildsInventory,
  retainAdmittedWildsInventory,
  verifyAndAdmitWildsCard
} from "./admitted-inventory";
import { portableShaPrefix } from "./portable-card";
import { reuseWildsTraversalConditionReferences } from "./wilds-traversal-capabilities";

const RUNTIME_SCHEMA = "receiz.wildz.runtime_checkpoint.v1" as const;
export const WILDZ_RUNTIME_MOVEMENT_SCHEMA = "receiz.wildz.runtime_movement.v2" as const;
export const WILDZ_HELD_MOVEMENT_SCHEMA = "receiz.wildz.runtime_movement.v4" as const;
export const WILDZ_HELD_CREATION_MOVEMENT_SCHEMA = "receiz.wildz.runtime_movement.v3" as const;
const RUNTIME_KEY_PREFIX = "receiz:wildz:runtime:v1";
const PENDING_INVENTORY_SCHEMA = "receiz.wildz.pending_inventory.v1" as const;
const PENDING_INVENTORY_JOURNAL_SCHEMA = "receiz.wildz.pending_inventory_journal.v2" as const;
const PENDING_INVENTORY_KEY_PREFIX = "receiz:wildz:pending-inventory:v1";
const vaultRoots = new WeakMap<readonly unknown[], string>();

type RuntimeStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export type WildzRuntimeCheckpoint = {
  schema: typeof RUNTIME_SCHEMA;
  keyId: string;
  actorId: string;
  vaultRoot: string;
  playState: Omit<PlayState, "inventory">;
};

type PendingInventoryCheckpoint = {
  schema: typeof PENDING_INVENTORY_SCHEMA;
  keyId: string;
  actorId: string;
  vaultRoot: string;
  inventory: PlayState["inventory"];
};

type PendingInventoryDelta = {
  fromVaultRoot: string;
  toVaultRoot: string;
  upserts: PlayState["inventory"];
  removedAssetIds: string[];
};

type PendingInventoryJournal = {
  schema: typeof PENDING_INVENTORY_JOURNAL_SCHEMA;
  keyId: string;
  actorId: string;
  baseVaultRoot: string;
  targetVaultRoot: string;
  deltas: PendingInventoryDelta[];
};

export function wildzRuntimeCheckpointKey(keyId: string, actorId: string) {
  return `${RUNTIME_KEY_PREFIX}:${keyId}:${actorId}`;
}

function pendingInventoryKey(keyId: string, actorId: string) {
  return `${PENDING_INVENTORY_KEY_PREFIX}:${keyId}:${actorId}`;
}

function vaultRoot(inventory: PlayState["inventory"]) {
  const cached = vaultRoots.get(inventory);
  if (cached) return cached;
  let prefix = portableShaPrefix("");
  let run = "";
  for (let i = 0; i < inventory.length; i++) {
    const card = inventory[i]!;
    run += (i ? "\n" : "") + card.id + ":" + card.proof.digest;
    if (run.length >= 32768) {
      prefix = prefix.append(run);
      run = "";
    }
  }
  const root = prefix.finish(run);
  vaultRoots.set(inventory, root);
  return root;
}

export function writeWildzRuntimeCheckpoint(storage: RuntimeStorage, input: {
  keyId: string;
  actorId: string;
  playState: PlayState;
}) {
  const prepared = prepareWildzRuntimeCheckpoint(input);
  storage.setItem(prepared.key, JSON.stringify(prepared.checkpoint));
}

export function prepareWildzRuntimeCheckpoint(input: {
  keyId: string;
  actorId: string;
  playState: PlayState;
}): { key: string; checkpoint: WildzRuntimeCheckpoint } {
  const { inventory, ...playState } = input.playState;
  const checkpoint: WildzRuntimeCheckpoint = {
    schema: RUNTIME_SCHEMA,
    keyId: input.keyId,
    actorId: input.actorId,
    vaultRoot: vaultRoot(inventory),
    playState
  };
  return { key: wildzRuntimeCheckpointKey(input.keyId, input.actorId), checkpoint };
}

export function writePreparedWildzRuntimeCheckpoint(
  storage: RuntimeStorage,
  prepared: { key: string; serialized: string }
) {
  storage.setItem(prepared.key, prepared.serialized);
}

export function clearWildzRuntimeCheckpoint(storage: RuntimeStorage, input: { keyId: string; actorId: string }) {
  storage.removeItem(wildzRuntimeCheckpointKey(input.keyId, input.actorId));
}

export function writeWildzPendingInventoryCheckpoint(storage: RuntimeStorage, input: {
  keyId: string;
  actorId: string;
  playState: PlayState;
  previousInventory?: PlayState["inventory"];
}) {
  if (input.previousInventory) {
    const fromVaultRoot = vaultRoot(input.previousInventory);
    const toVaultRoot = vaultRoot(input.playState.inventory);
    const previousById = new Map(input.previousInventory.map((asset) => [asset.id, asset]));
    const nextIds = new Set(input.playState.inventory.map((asset) => asset.id));
    const delta: PendingInventoryDelta = {
      fromVaultRoot,
      toVaultRoot,
      upserts: input.playState.inventory.filter((asset) => previousById.get(asset.id)?.proof.digest !== asset.proof.digest),
      removedAssetIds: input.previousInventory.filter((asset) => !nextIds.has(asset.id)).map((asset) => asset.id)
    };
    const key = pendingInventoryKey(input.keyId, input.actorId);
    let existing: PendingInventoryJournal | null = null;
    try {
      const parsed = JSON.parse(storage.getItem(key) ?? "null") as Partial<PendingInventoryJournal> | null;
      if (parsed?.schema === PENDING_INVENTORY_JOURNAL_SCHEMA
        && parsed.keyId === input.keyId
        && parsed.actorId === input.actorId
        && parsed.targetVaultRoot === fromVaultRoot
        && typeof parsed.baseVaultRoot === "string"
        && Array.isArray(parsed.deltas)) existing = parsed as PendingInventoryJournal;
    } catch {
      existing = null;
    }
    const journal: PendingInventoryJournal = {
      schema: PENDING_INVENTORY_JOURNAL_SCHEMA,
      keyId: input.keyId,
      actorId: input.actorId,
      baseVaultRoot: existing?.baseVaultRoot ?? fromVaultRoot,
      targetVaultRoot: toVaultRoot,
      deltas: [...(existing?.deltas ?? []), delta]
    };
    storage.setItem(key, JSON.stringify(journal));
    return;
  }
  const checkpoint: PendingInventoryCheckpoint = {
    schema: PENDING_INVENTORY_SCHEMA,
    keyId: input.keyId,
    actorId: input.actorId,
    vaultRoot: vaultRoot(input.playState.inventory),
    inventory: input.playState.inventory
  };
  storage.setItem(pendingInventoryKey(input.keyId, input.actorId), JSON.stringify(checkpoint));
}

export function clearWildzPendingInventoryCheckpoint(storage: RuntimeStorage, input: {
  keyId: string;
  actorId: string;
  expectedInventory?: PlayState["inventory"];
}) {
  const key = pendingInventoryKey(input.keyId, input.actorId);
  if (!input.expectedInventory) {
    storage.removeItem(key);
    return;
  }
  try {
    const pending = JSON.parse(storage.getItem(key) ?? "null") as (Partial<PendingInventoryCheckpoint> & Partial<PendingInventoryJournal>) | null;
    const pendingRoot = pending?.schema === PENDING_INVENTORY_JOURNAL_SCHEMA ? pending.targetVaultRoot : pending?.vaultRoot;
    if (pendingRoot !== vaultRoot(input.expectedInventory)) return;
    storage.removeItem(key);
  } catch {
    storage.removeItem(key);
  }
}

function pendingInventoryFor(storage: RuntimeStorage, input: {
  keyId: string;
  actorId: string;
  vaultRoot: string;
  baseInventory: PlayState["inventory"];
}): PlayState["inventory"] | null {
  const key = pendingInventoryKey(input.keyId, input.actorId);
  const serialized = storage.getItem(key);
  if (!serialized) return null;
  try {
    const pending = JSON.parse(serialized) as Partial<PendingInventoryCheckpoint> & Partial<PendingInventoryJournal>;
    if (pending.schema === PENDING_INVENTORY_JOURNAL_SCHEMA) {
      if (pending.keyId !== input.keyId
        || pending.actorId !== input.actorId
        || typeof pending.baseVaultRoot !== "string"
        || !Array.isArray(pending.deltas)) {
        storage.removeItem(key);
        return null;
      }
      // A stale movement record may be read before the matching capture
      // checkpoint. It cannot discard the latter's exact inventory journal.
      if (pending.targetVaultRoot !== input.vaultRoot) return null;
      let inventory = input.baseInventory;
      const heldRoot = vaultRoot(inventory);
      // An earlier batched Vault write may already have committed a prefix.
      // Resume only at its exact root and verify every remaining card and link.
      const start = pending.baseVaultRoot === heldRoot ? 0 :
        pending.deltas.findIndex(delta => delta?.fromVaultRoot === heldRoot);
      if (start < 0 || (start === 0 ? pending.baseVaultRoot : pending.deltas[start - 1]?.toVaultRoot) !== heldRoot) return null;
      for (let i = start; i < pending.deltas.length; i++) {
        const candidate: PendingInventoryDelta | undefined = pending.deltas[i];
        if (!candidate || typeof candidate !== "object"
          || candidate.fromVaultRoot !== vaultRoot(inventory)
          || typeof candidate.toVaultRoot !== "string"
          || !Array.isArray(candidate.upserts)
          || !Array.isArray(candidate.removedAssetIds)
          || candidate.removedAssetIds.some((assetId) => typeof assetId !== "string")
          || !candidate.upserts.every((asset) => verifyAndAdmitWildsCard(asset))) {
          storage.removeItem(key);
          return null;
        }
        const removed: Set<string> = new Set(candidate.removedAssetIds);
        const next: PlayState["inventory"] = inventory.filter((asset) => !removed.has(asset.id));
        const positions = new Map<string, number>();
        next.forEach((asset, index) => positions.set(asset.id, index));
        for (const asset of candidate.upserts) {
          const index = positions.get(asset.id);
          if (index !== undefined) next[index] = asset;
          else {
            positions.set(asset.id, next.length);
            next.push(asset);
          }
        }
        if (vaultRoot(next) !== candidate.toVaultRoot) {
          storage.removeItem(key);
          return null;
        }
        inventory = next;
      }
      if (vaultRoot(inventory) !== input.vaultRoot) {
        storage.removeItem(key);
        return null;
      }
      return retainAdmittedWildsInventory(inventory);
    }
    if (pending.schema === PENDING_INVENTORY_SCHEMA && pending.vaultRoot !== input.vaultRoot) return null;
    if (pending.schema !== PENDING_INVENTORY_SCHEMA
      || pending.keyId !== input.keyId
      || pending.actorId !== input.actorId
      || pending.vaultRoot !== input.vaultRoot
      || !Array.isArray(pending.inventory)
      || vaultRoot(pending.inventory) !== input.vaultRoot
      || !pending.inventory.every((asset) => verifyAndAdmitWildsCard(asset))) {
      storage.removeItem(key);
      return null;
    }
    return retainAdmittedWildsInventory(pending.inventory);
  } catch {
    storage.removeItem(key);
    return null;
  }
}

type CheckpointInput = {
  keyId: string;
  actorId: string;
  playState: PlayState;
};

export function readWildzRuntimeCheckpoint(storage: RuntimeStorage, input: CheckpointInput, movement = false) {
  const steps = wildzRuntimeReadSteps(storage, input, movement);
  let result = steps.next();
  while (!result.done) result = steps.next();
  return result.value;
}

// Keep parsed bytes private. A large IDB read can release the main thread
// between parsing and projection without changing the synchronous reader.
export function* wildzRuntimeReadSteps(storage: RuntimeStorage, input: CheckpointInput, movement: boolean,
  held?: {world:Partial<PlayState["ownedWorldAdditions"]>;fields:import("./wilds-held-archive").PlayerFields;history?:PlayState["actionHistory"]}): Generator<void, PlayState> {
  const key = wildzRuntimeCheckpointKey(input.keyId, input.actorId);
  const serialized = storage.getItem(key);
  const invalid = () => {
    storage.removeItem(key);
    return input.playState;
  };
  if (!serialized) return input.playState;
  let checkpoint: ReturnType<typeof parseWildsCheckpoint>;
  try {
    checkpoint = parseWildsCheckpoint(serialized);
  } catch { return invalid(); }
  const legacyWorld = held?.world;
  const legacy = movement && legacyWorld?.creations && legacyWorld.creationEvents && checkpoint?.schema===WILDZ_HELD_CREATION_MOVEMENT_SCHEMA
    ? {creations:legacyWorld.creations,creationEvents:legacyWorld.creationEvents} : undefined;
  const current = movement && held && checkpoint?.schema===WILDZ_HELD_MOVEMENT_SCHEMA ? held : undefined;
  // Reject stale travel before joining its tail. Otherwise the new owner
  // ledger could make an old position appear to be current.
  if (current && (!Number.isSafeInteger(checkpoint?.carryPulse) ||
      checkpoint!.carryPulse! < wildsPlayerLedgerPulse(input.playState))) return input.playState;
  const compact = legacy || current;
  if (!checkpoint || (!compact && checkpoint.schema !== (movement ? WILDZ_RUNTIME_MOVEMENT_SCHEMA : RUNTIME_SCHEMA))
    || checkpoint.keyId !== input.keyId || checkpoint.actorId !== input.actorId
    || typeof checkpoint.vaultRoot !== "string") return invalid();
  yield;
  try {
    const inventory = checkpoint.vaultRoot === vaultRoot(input.playState.inventory)
      ? input.playState.inventory
      : pendingInventoryFor(storage, {
          keyId: input.keyId,
          actorId: input.actorId,
          vaultRoot: checkpoint.vaultRoot,
          baseInventory: input.playState.inventory
        }) ?? input.playState.inventory;
    let admittedInventory = createAdmittedWildsInventory(inventory, input.actorId);
    if (!admittedInventory) return invalid();
    // A mutable list can change between batches even though each admitted
    // card is immutable. Keep the original handle check and pin the order.
    const captured = inventory.length >= 256 && !Object.isFrozen(inventory)
      ? retainAdmittedWildsInventory(inventory.slice()) : inventory;
    if (captured !== inventory) {
      admittedInventory = createAdmittedWildsInventory(captured, input.actorId);
      if (!admittedInventory) return invalid();
    }
    let restored = yield* checkpoint.steps(admittedInventory, legacy, current);
    if (captured !== inventory && (captured.length !== inventory.length ||
      captured.some((card, i) => inventory[i] !== card))) return input.playState;
    if (hasLaterWildsPlayerLedger(input.playState, restored)) return retainWildsExploration(input.playState, restored);
    restored = retainClosedWildsCapture(restored, input.playState);
    const traversalAssetIds = [restored.selectedAssetId, ...restored.supportAssetIds].filter((assetId): assetId is string => Boolean(assetId));
    return {
      ...retainWildsExploration(restored, input.playState),
      inventory,
      adventureConditions: reuseWildsTraversalConditionReferences(
        restored.adventureConditions,
        input.playState.adventureConditions,
        traversalAssetIds
      )
    };
  } catch { return invalid(); }
}

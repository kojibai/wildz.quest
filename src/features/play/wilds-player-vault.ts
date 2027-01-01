import { retainReceivedWildsWorldProofs } from "./wilds-received-proof-immutability";
import { prepareWildsInventoryCardConvergence } from "./wilds-inventory-convergence";
import { pinPlainProofData } from "./immutable-proof-data";
import { isAdmittedWildsCard, verifyAndAdmitWildsCard } from "./admitted-inventory";
import { mergeWildsJourneyJournal, sanitizeWildsJourneyJournal } from "./wilds-journey";
import { comparePortableFields, digestCarriedHistory, matchesPlayerVaultDigest, playerVaultDigestSteps } from "./portable-card";
import { normalizeWildsRuntimePlayState, normalizeWildsRuntimePlayStateSteps, type PlayState } from "./game-state";
import { mergeWildsExplorationAtlases } from "./wilds-exploration-atlas";
import { parseWildzCharacter, type WildzCharacterGenesis } from "../identity/wildz-genesis";
import { WILDS_WORLD_ID } from "./wilds-world-event";
import type { WildsWorldProjection } from "./wilds-world-state";
import { normalizeWildsVisualSettings, type WildsVisualSettings } from "./wilds-night-visibility";
import { mergeWildsOwnedAdditionSets } from "./wilds-player-world-additions";
import { hasLaterWildsPlayerLedger } from "./wilds-play-state-source";
import { adventureConditionToHearttree } from "./hearttree/card-capability";
import { mergeWildsActivityHistories } from "./wallet/wilds-activity-history";
import { mergeWildsImportedNourishment } from "./wilds-nourishment";

export type WildzCardOrder = "rarity" | "newest" | "oldest";

export type WildsPlayerVaultSettings = {
  avatarStyle: "female" | "male" | null;
  movementMode: "walk" | "run";
  audio: Record<string, boolean | number>;
  cardOrder: WildzCardOrder;
  /** Optional so previously sealed V3 Vaults retain their exact valid shape. */
  visual?: WildsVisualSettings;
};

export type WildsPlayerVaultPayload = {
  schema: "receiz.wilds_player_vault.v3";
  playerId: string;
  exportedAt: string;
  playState: PlayState;
  character: WildzCharacterGenesis | null;
  settings: WildsPlayerVaultSettings;
  personalEvents: { eventId: string; kind: string; occurredAt: string; receiptDigest?: string }[];
  canonicalCursor: { worldId: typeof WILDS_WORLD_ID; revision: number; eventId: string | null };
  receipts: { eventId: string; digest: string; ownershipClaim?: unknown }[];
  /** Private Identity Seal only. Absent on legacy files and ordinary sync. */
  appearance?: import("../wardrobe/appearance").WildzSavedAppearance;
  payloadDigest: string;
};

type PlayerVaultInput = Omit<WildsPlayerVaultPayload, "schema" | "payloadDigest" | "character" | "settings"> & {
  character?: WildzCharacterGenesis | null;
  settings: Omit<WildsPlayerVaultSettings, "cardOrder"> & { cardOrder?: WildzCardOrder };
};

type NormalizedPlayerVaultInput = Omit<WildsPlayerVaultPayload, "schema" | "payloadDigest">;

function identityValid(value: string) {
  return value.length >= 3 && value.length <= 180 && /^[a-z0-9][a-z0-9:._-]*$/i.test(value);
}

function normalizedCharacter(value: WildzCharacterGenesis | null | undefined) {
  if (value === null || value === undefined) return null;
  const parsed = parseWildzCharacter(JSON.stringify(value));
  if (!parsed) throw new Error("wilds_player_vault_character_invalid");
  return parsed;
}

export function normalizeWildsPlayerVaultInput(input: PlayerVaultInput): NormalizedPlayerVaultInput {
  const steps = normalizePlayerSteps(input);
  let result = steps.next();
  while (!result.done) result = steps.next();
  return result.value;
}

function* normalizePlayerSteps(input: PlayerVaultInput): Generator<void, NormalizedPlayerVaultInput> {
  if (!identityValid(input.playerId)) throw new Error("wilds_player_vault_owner_invalid");
  if (!Number.isFinite(Date.parse(input.exportedAt))) throw new Error("wilds_player_vault_time_invalid");
  if (input.settings.avatarStyle !== null && input.settings.avatarStyle !== "female" && input.settings.avatarStyle !== "male") {
    throw new Error("wilds_player_vault_avatar_invalid");
  }
  if (input.settings.movementMode !== "walk" && input.settings.movementMode !== "run") {
    throw new Error("wilds_player_vault_movement_invalid");
  }
  const cardOrder = input.settings.cardOrder ?? "rarity";
  if (cardOrder !== "rarity" && cardOrder !== "newest" && cardOrder !== "oldest") {
    throw new Error("wilds_player_vault_card_order_invalid");
  }
  if (!input.settings.audio || typeof input.settings.audio !== "object" || Array.isArray(input.settings.audio)
    || Object.values(input.settings.audio).some((value) => typeof value !== "boolean" && (typeof value !== "number" || !Number.isFinite(value)))) {
    throw new Error("wilds_player_vault_audio_invalid");
  }
  if (input.settings.visual !== undefined && (
    !input.settings.visual
    || typeof input.settings.visual !== "object"
    || Array.isArray(input.settings.visual)
    || typeof input.settings.visual.lanternEnabled !== "boolean"
    || !["cinematic", "balanced", "high"].includes(input.settings.visual.nightVisibility)
  )) throw new Error("wilds_player_vault_visual_invalid");
  const visual = input.settings.visual === undefined
    ? undefined
    : normalizeWildsVisualSettings(input.settings.visual);
  if (input.canonicalCursor.worldId !== WILDS_WORLD_ID
    || !Number.isSafeInteger(input.canonicalCursor.revision)
    || input.canonicalCursor.revision < 0) throw new Error("wilds_player_vault_cursor_invalid");
  const events = new Map<string, PlayerVaultInput["personalEvents"][number]>();
  for (const event of input.personalEvents) {
    if (!identityValid(event.eventId) || !event.kind || !Number.isFinite(Date.parse(event.occurredAt))) {
      throw new Error("wilds_player_vault_event_invalid");
    }
    events.set(event.eventId, event);
  }
  const receipts = new Map<string, PlayerVaultInput["receipts"][number]>();
  for (const receipt of input.receipts) {
    if (!identityValid(receipt.eventId) || !/^sha256:[a-f0-9]{64}$/.test(receipt.digest)) {
      throw new Error("wilds_player_vault_receipt_invalid");
    }
    receipts.set(receipt.eventId, receipt);
  }
  return {
    ...input,
    exportedAt: new Date(Date.parse(input.exportedAt)).toISOString(),
    playState: yield* normalizeWildsRuntimePlayStateSteps(input.playState, input.playerId),
    character: normalizedCharacter(input.character),
    settings: {
      avatarStyle: input.settings.avatarStyle,
      movementMode: input.settings.movementMode,
      audio: { ...input.settings.audio },
      cardOrder,
      ...(visual ? { visual } : {})
    },
    personalEvents: [...events.values()]
      .sort((left, right) => comparePortableFields(left.occurredAt,right.occurredAt) || comparePortableFields(left.eventId,right.eventId)),
    receipts: [...receipts.values()].sort((left, right) => comparePortableFields(left.eventId,right.eventId))
  };
}

function recordKey(value: unknown) {
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object") return JSON.stringify(value);
  const item = value as Record<string, unknown>;
  return String(item.eventId ?? item.id ?? item.digest ?? item.sourceEventId ?? JSON.stringify(value));
}

function mergeRecords<T>(local: readonly T[] | undefined, restored: readonly T[] | undefined) {
  const merged = new Map<string, T>();
  for (const value of local ?? []) merged.set(recordKey(value), value);
  for (const value of restored ?? []) merged.set(recordKey(value), value);
  return [...merged.values()];
}

function basis(input: NormalizedPlayerVaultInput) {
  return { schema: "receiz.wilds_player_vault.v3" as const, ...input };
}

export function createWildsPlayerVault(input: PlayerVaultInput): WildsPlayerVaultPayload {
  const normalized = normalizeWildsPlayerVaultInput(input);
  return { ...basis(normalized), payloadDigest: digestCarriedHistory(basis(normalized)) };
}

export function verifyWildsPlayerVault(value: WildsPlayerVaultPayload, options?: { admitImportedCards: true }) {
  const steps = verifyWildsPlayerVaultSteps(value, options);
  let result = steps.next();
  while (!result.done) result = steps.next();
  return result.value;
}

// The importer already normalized every gameplay field during verification.
// Hand that private result to restore once. A later read, detached copy or
// mutable payload always runs the normal parser again.
const importedStates = new WeakMap<WildsPlayerVaultPayload, PlayState>();
export function takeImportedWildsPlayState(player: WildsPlayerVaultPayload) {
  const state = importedStates.get(player);
  importedStates.delete(player);
  return state;
}

// The segmented PNG reader checks this exact player before deriving the
// base cards. Keep only an immutable-object result, never a claimed digest.
// Identity binding, card verification, retirement and migration still run.
const checkedPlayers = new WeakSet<WildsPlayerVaultPayload>();
export function* checkDecodedVaultPlayer(player: WildsPlayerVaultPayload) {
  retainReceivedWildsWorldProofs(player.playState.ownedWorldAdditions);
  if (!pinPlainProofData(player)) throw Error("wilds_player_vault_invalid");
  const {payloadDigest,...basis} = player;
  if (!(yield* playerVaultDigestSteps(basis,payloadDigest))) throw Error("wilds_player_vault_invalid");
  checkedPlayers.add(player);
}

// Only a pinned, importer-owned payload can span browser turns. Admission,
// normalization and error reporting stay identical for synchronous readers.
export function* verifyWildsPlayerVaultSteps(
  value: WildsPlayerVaultPayload, options?: { admitImportedCards: true; cooperative?: boolean }
) {
  const errors: string[] = [];
  try {
    const sliced = options?.cooperative && pinPlainProofData(value);
    // Verify the exact sealed payload before normalization. A later save parser
    // may add defaults, but that must not invalidate a correctly sealed V3 file.
    const { payloadDigest, schema, ...payload } = value;
    const source = { schema, ...payload };
    const matches = checkedPlayers.has(value) || (sliced ? yield* playerVaultDigestSteps(source,payloadDigest) : matchesPlayerVaultDigest(source,payloadDigest));
    if (!matches) {
      errors.push("wilds_player_vault_digest_invalid");
    } else if (options?.admitImportedCards) {
      // Only the importer owns these decoded objects. Pin and verify each
      // exact card after checking the enclosing payload. Do not admit the
      // array as a runtime checkpoint. It still needs owner migration and
      // causal merging, which can now reuse the same verified objects.
      if (sliced) yield;
      for (const card of value.playState.inventory) {
        if (!isAdmittedWildsCard(card) && !verifyAndAdmitWildsCard(card)) throw new Error("wilds_vault_cards_invalid");
        if (sliced) {
          // Only the exact verified card can carry its migration to the parser.
          // On failure, let normal parsing apply its existing recovery rules.
          try { prepareWildsInventoryCardConvergence(card); } catch { /* retry in parser */ }
          yield;
        }
      }
    }
    const input = {
      playerId: value.playerId,
      exportedAt: value.exportedAt,
      playState: value.playState,
      character: value.character,
      settings: value.settings,
      personalEvents: value.personalEvents,
      canonicalCursor: value.canonicalCursor,
      receipts: value.receipts
    };
    const normalized = sliced ? yield* normalizePlayerSteps(input) : normalizeWildsPlayerVaultInput(input);
    if (sliced && !errors.length) importedStates.set(value, normalized.playState);
  } catch (error) {
    errors.push(error instanceof Error ? error.message : "wilds_player_vault_invalid");
  }
  return { ok: errors.length === 0, errors };
}

export function reconcileWildsPlayerVault(input: {
  local: PlayState;
  restored: WildsPlayerVaultPayload;
  canonical: WildsWorldProjection;
  actorId: string;
  preferLocalState?: boolean;
  mergeExploration?: boolean;
}) {
  if (input.restored.playerId !== input.actorId) throw new Error("wilds_player_vault_owner_invalid");
  const verified = verifyWildsPlayerVault(input.restored);
  if (!verified.ok) throw new Error(verified.errors[0] ?? "wilds_player_vault_invalid");
  const restoredPlayState = input.restored.playState;
  const state = mergeWildsPlayerPlayStates({
    local: input.local,
    restored: restoredPlayState,
    actorId: input.actorId,
    preferLocalState: input.preferLocalState,
    mergeExploration: input.mergeExploration
  });
  const warnings: string[] = [];
  if (input.restored.canonicalCursor.revision < input.canonical.revision) warnings.push("wilds_player_vault_canonical_cursor_stale");
  if (input.restored.canonicalCursor.revision > input.canonical.revision) warnings.push("wilds_player_vault_canonical_sync_pending");
  return { state, warnings };
}

/**
 * Converges two valid states owned by the same Receiz ID. Additive proof
 * histories are unioned while the preferred source supplies ephemeral scalar
 * state. This is deliberately independent from any remote projection: callers
 * validate ownership before invoking it, and a projection can never delete a
 * locally admitted card, discovery, material lot, or world addition.
 */
export function mergeWildsPlayerPlayStates(input: {
  local: PlayState;
  restored: PlayState;
  actorId: string;
  preferLocalState?: boolean;
  mergeExploration?: boolean;
}) {
  const restoredPlayState = input.restored;
  const adventureConditions = { ...input.local.adventureConditions, ...restoredPlayState.adventureConditions };
  for (const [assetId, condition] of Object.entries(input.local.adventureConditions)) {
    if (condition.life === "dead") adventureConditions[assetId] = condition;
  }
  const mergedState: PlayState = {
    ...(input.preferLocalState ? restoredPlayState : input.local),
    ...(input.preferLocalState ? input.local : restoredPlayState),
    actionHistory: mergeWildsActivityHistories(input.local.actionHistory, restoredPlayState.actionHistory, input.preferLocalState),
    // Preserve competing card heads until restore admission can resolve them by
    // causal creature history and authoritative Kai uPulse. A generic map
    // overwrite here would silently turn array order into temporal authority.
    journeyJournal: input.local.journeyJournal || restoredPlayState.journeyJournal
      ? mergeWildsJourneyJournal(input.actorId, sanitizeWildsJourneyJournal(input.local.journeyJournal, input.actorId)?.memories ?? [], restoredPlayState.journeyJournal)
      : undefined,
    inventory: [...input.local.inventory, ...restoredPlayState.inventory],
    ...((input.local.quarantinedInventory?.length || restoredPlayState.quarantinedInventory?.length) ? {
      quarantinedInventory: [...new Map([...(input.local.quarantinedInventory ?? []), ...(restoredPlayState.quarantinedInventory ?? [])]
        .map(card => [card.proof.digest, card])).values()]
    } : {}),
    explorationAtlas: input.mergeExploration === false
      ? input.local.explorationAtlas
      : mergeWildsExplorationAtlases(
          input.local.explorationAtlas,
          restoredPlayState.explorationAtlas
        ),
    achievements: mergeRecords(input.local.achievements, restoredPlayState.achievements),
    completedMissionIds: mergeRecords(input.local.completedMissionIds, restoredPlayState.completedMissionIds),
    discoveredCardIds: mergeRecords(input.local.discoveredCardIds, restoredPlayState.discoveredCardIds),
    ...(input.local.transferredFamilyIds?.length || restoredPlayState.transferredFamilyIds?.length
      ? {transferredFamilyIds: mergeRecords(input.local.transferredFamilyIds, restoredPlayState.transferredFamilyIds)} : {}),
    capturedHotspotIds: mergeRecords(input.local.capturedHotspotIds, restoredPlayState.capturedHotspotIds),
    pendingSyncAssetIds: mergeRecords(input.local.pendingSyncAssetIds, restoredPlayState.pendingSyncAssetIds),
    civicEvents: mergeRecords(input.local.civicEvents, restoredPlayState.civicEvents),
    ecologyEvents: mergeRecords(input.local.ecologyEvents, restoredPlayState.ecologyEvents),
    raidEvents: mergeRecords(input.local.raidEvents, restoredPlayState.raidEvents),
    rewardCards: mergeRecords(input.local.rewardCards, restoredPlayState.rewardCards),
    raidAchievements: mergeRecords(input.local.raidAchievements, restoredPlayState.raidAchievements),
    ascensionCatalysts: mergeRecords(input.local.ascensionCatalysts, restoredPlayState.ascensionCatalysts),
    hearttreeReceipts: mergeRecords(input.local.hearttreeReceipts, restoredPlayState.hearttreeReceipts).slice(-512),
    ownedWorldAdditions: mergeWildsOwnedAdditionSets(input.local.ownedWorldAdditions, restoredPlayState.ownedWorldAdditions),
    playerNourishment: mergeWildsImportedNourishment(input.preferLocalState?input.local.playerNourishment:restoredPlayState.playerNourishment,input.preferLocalState?restoredPlayState.playerNourishment:input.local.playerNourishment),
    adventureConditions
  };
  return normalizeWildsRuntimePlayState(mergedState, input.actorId);
}

/** Remote card histories can advance independently of the player's travel clock. */
export function mergeWildsRemotePlayerPlayState(input: { local: PlayState; restored: PlayState; actorId: string }) {
  const preferLocalState = !hasLaterWildsPlayerLedger(input.restored, input.local);
  const merged = mergeWildsPlayerPlayStates({ ...input, preferLocalState });
  if (!preferLocalState) return merged;
  const localCards = new Map(input.local.inventory.map(card => [card.id, card]));
  let editing=false;
  for (const card of merged.inventory) {
    const condition = input.local.adventureConditions[card.id];
    // Local work/recovery can advance between sealed card revisions. Keep that
    // runtime projection only while its exact admitted card head is unchanged.
    // An advanced card head or an admitted death still supplies its condition.
    if (!condition || localCards.get(card.id)?.proof.digest !== card.proof.digest
      || (merged.adventureConditions[card.id]?.life === "dead" && condition.life !== "dead")) continue;
    if (!editing) {
      merged.adventureConditions={...merged.adventureConditions};
      merged.hearttreeConditions={...merged.hearttreeConditions};
      editing=true;
    }
    merged.adventureConditions[card.id] = condition;
    merged.hearttreeConditions[card.id] = adventureConditionToHearttree(condition);
  }
  return merged;
}

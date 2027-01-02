import { retainWildzOriginal } from "../../lib/receiz/wildz-sealed-document-store";
import { pinReceivedQuarantine, reuseArchive, type HeldArchive } from "../play/wilds-held-archive";
import { prepareOpeningCreations } from "../play/creation/world-source";
import { retainReceivedWorldSteps } from "../play/wilds-received-proof-immutability";
import { yieldOpeningPaint } from "../play/schedule-after-paint";
import { createAdmittedWildsInventory, isAdmittedWildsCard } from "../play/admitted-inventory";
import { prepareWildsIncomingInventory } from "../play/wilds-incoming-inventory";
import { retainWildzRestoredMemory, restoreWildzCarriedCards, retainWildzCarriedCards, wildzInventoryMemoryKey, restoreWildzInventoryMemory, retainWildzInventoryMemory } from "./wildz-inventory-memory";
import { projectWildzContinuityExplorer } from "../play/wildz-explorer-proof";
import { wardrobeHandle } from "../wardrobe/appearance";
import { hasLaterWildsPlayerLedger, retainWildsExploration, wildsPlayerLedgerPulse } from "../play/wilds-play-state-source";
import { normalizeWildsExplorationAtlas } from "../play/wilds-exploration-atlas";
import { isVerifiedWildzCardDescendant } from "../../lib/receiz/wildz-card-descendant";
import { verifiedWildzUploadAdditions } from "../../lib/receiz/wildz-upload-ownership";
import { admitWildzUploadClaimCrewCustody, readWildzArtifactCrewCustody, restoreWildzCrewCustodyMemory, transferredWildzCrewAssetIds, wildzCrewOwnershipWitnesses, mergeWildzCrewCustody, wildzCrewCustodySources, wildzAdmittedCrewMemory, type WildzCrewCustody } from "../../lib/receiz/wildz-artifact-codec";
import { normalizeWildzCrewCustodySources, wildzCrewCustodySourceKey } from "../../lib/receiz/wildz-crew-custody-source";
import {
  applyWildsInput,
  createOwnerBoundInitialPlayState,
  initialPlayState,
  normalizeWildsRuntimePlayState,
  finishWildsProjection,
  type PlayState
} from "../play/game-state";
import { parseWildzCharacter, type WildzCharacterGenesis } from "./wildz-genesis";
import { canonicalPortableCardJson, verifyAnyWildsCard, type PortableCardAsset } from "../play/portable-card";
import {
  createWildsPlayerVault,
  normalizeWildsPlayerVaultInputSteps,
  mergeWildsRemotePlayerPlayState,
  reconcileWildsPlayerVault,
  takeImportedWildsPlayState,
  type WildsPlayerVaultPayload
} from "../play/wilds-player-vault";
import { initialWildsWorldProjection } from "../play/wilds-world-state";
import {
  WildzRetirementQuarantineError,
  type WildzArtifactCodec,
  type WildzArtifactInspection
} from "../../lib/receiz/wildz-artifact-codec";
import type { ReceizCommerceVaultProjection } from "../../lib/receiz/receiz-commerce-vault";
import {
  wildzOwnerScope,
  type WildzIdentityRepository,
  type WildzIdentitySession
} from "../../lib/receiz/wildz-identity-repository";
import { sameWildzPlayerCoordinate } from "../../lib/receiz/wildz-player-coordinate";
import { extractVerifiedWildzCards } from "../../lib/receiz/wildz-cross-platform-cards";
import type { WildzContinuityDatabase, WildzContinuityTransaction } from "../../lib/storage/wildz-indexed-db";
import { followsTransfer, nativeTransferSteps, readTransferMemory, releasedWildzCardIds, reopenStandaloneCustody, standaloneSuccessorKey, transferredCardError } from "./wildz-transfer-memory";
import { removeWildzAssetsFromActiveVault } from "./wildz-ownership-reconciliation";
import { prepareCreationWorldCustody } from "../play/creation/world-worker-custody";

export type WildzRestoreCandidate =
  | {
      kind: "identity-seal";
      keyId: string;
      username: string | null;
      displayName: string | null;
      portableStateVerified: boolean;
    }
  | { kind: "vault"; cardCount: number; vaultDigest: string };

export function restoreSummary(candidate: WildzRestoreCandidate) {
  if (candidate.kind === "identity-seal") {
    return {
      kind: candidate.kind,
      keyId: candidate.keyId,
      username: candidate.username,
      displayName: candidate.displayName,
      portableStateVerified: candidate.portableStateVerified,
      authorityRestored: true,
      requiresOwnershipReconciliation: false,
      cardCount: 0
    } as const;
  }

  return {
    kind: candidate.kind,
    vaultDigest: candidate.vaultDigest,
    authorityRestored: false,
    requiresOwnershipReconciliation: true,
    cardCount: candidate.cardCount
  } as const;
}

export function friendlyWildzRestoreError(cause: unknown) {
  const code = cause instanceof Error ? cause.message : "wildz_restore_invalid";
  if (code === "receiz_key_identity_record_missing") {
    return "This image is identity artwork, not account authority. Download your owner-only Identity Record or Receiz Key from Receiz and choose that file.";
  }
  if (code === "receiz_key_file_too_large") return "This Receiz identity artifact is too large.";
  if (code === "receiz_key_invalid") return "This file is not a valid Receiz Identity Record or Receiz Key.";
  if (code === "wildz_restore_retirement_authority_untrusted") return "A creature retirement record needs verification. Restore this file through your profile Identity upload to recover the account and preserve that record separately.";
  if (code === "wildz_restore_quarantine_identity_activation_required") return "Use the profile Identity upload to restore this account. A creature retirement record will be preserved separately while its authority is checked.";
  if (code === "wildz_identity_seal_required") return "Choose the account’s verified Identity Record.";
  if (code === "wildz_restore_confirmation_required") return "Restore cancelled. Your Receiz ID and Card Vault were not changed.";
  if (code === "wildz_restore_owner_mismatch" || code === "wildz_restore_receiz_account_mismatch") return "This player Vault belongs to a different Receiz ID. Sign in with the Receiz account embedded in this Vault.";
  if (code === "wildz_restore_login_required") return "Sign in with Receiz to restore the player and every card sealed in this Vault.";
  if (code === "wildz_restore_resume_missing") return "This Vault login expired. Upload the Vault image again to continue.";
  if (code === "wildz_restore_v4_unavailable") return "Receiz proof verification is temporarily unavailable. Your Vault was not changed; please try again.";
  if (code === "wildz_restore_v4_invalid") return "This Vault did not pass its Receiz Signature V4 proof check, so nothing was restored.";
  if (code === "wildz_restore_duplicate_card_conflict") return "This Vault contains conflicting versions of the same card, so nothing was restored.";
  if (code === "wildz_restore_card_proof_invalid" || code === "wildz_restore_player_digest_invalid") return "This Vault did not pass its Wildz proof checks, so nothing was restored.";
  if (code === "wildz_restore_artifact_too_large") return "This restore artifact is larger than the 64 MiB safety limit.";
  if (code === "wildz_artifact_unsupported" || code === "wildz_restore_schema_unsupported") return "This file is not a supported Receiz Identity Record or verified Vault.";
  if (code === transferredCardError) return "This card has changed keepers. Ask the current keeper to send it to you.";
  if (code === "wildz_restore_ownership_changed") return "Your Vault changed during the restore. Please try again.";
  if (code === "wildz_restore_storage_failed") return "Wildz could not commit this restore. Nothing was changed; please try again.";
  return code;
}

export type WildzPlayerContinuity = Pick<
  WildsPlayerVaultPayload,
  "settings" | "personalEvents" | "canonicalCursor" | "receipts"
>;

export type StoredWildzOwnerState = WildzPlayerContinuity & {
  schema: "receiz.wildz.owner_state.v1";
  keyId: string;
  actorId: string;
  playState: PlayState;
  character: WildzCharacterGenesis | null;
  updatedAt: string;
};

export type StoredWildzPlayState = StoredWildzOwnerState;

export type WildzCommittedArtifactRestore = {
  crewCustody?: WildzCrewCustody | null;
  restoreStatus: "committed";
  surface: "genesis" | "card-vault";
  artifactKind: "identity-seal" | "card-vault" | "commerce-vault";
  session: WildzIdentitySession;
  playState: PlayState;
  character: WildzCharacterGenesis | null;
  playerContinuity: WildzPlayerContinuity;
  verifiedAssetIds: string[];
  quarantinedAssetIds?: string[];
  commerceProjection: ReceizCommerceVaultProjection | null;
};

export type WildzCardOnlyConfirmation = boolean | (() => boolean | Promise<boolean>);

const OWNER_STATE_SCHEMA = "receiz.wildz.owner_state.v1";
const LEGACY_OWNER_PLAY_STATE_SCHEMA = "receiz.wildz.owner_play_state.v1";

function inspectionAssets(inspection: WildzArtifactInspection): PortableCardAsset[] {
  if (inspection.kind === "identity-seal") return inspection.portableAssets;
  if (inspection.kind === "card-vault" || inspection.kind === "commerce-vault") return inspection.assets;
  return [];
}

function inspectionPlayer(inspection: WildzArtifactInspection): WildsPlayerVaultPayload | null {
  return inspection.kind === "identity-seal"
    || inspection.kind === "card-vault"
    || inspection.kind === "commerce-vault"
    ? inspection.player
    : null;
}

function identityFromInspection(inspection: WildzArtifactInspection) {
  if (inspection.kind === "identity-seal" || inspection.kind === "commerce-vault") return inspection.identity;
  return inspection.kind === "card-vault" ? inspection.identity ?? null : null;
}

export type WildzVaultUploadDisposition = "merge-owned" | "restore-portable" | "claim-bearer";

function sameVaultOwner(left: string, right: string) {
  return sameWildzPlayerCoordinate(left, right)
    || left.trim().replace(/^@+/, "").toLowerCase() === right.trim().replace(/^@+/, "").toLowerCase();
}

/**
 * A bearer claim is a transfer, not a generic restore primitive. Prefer the
 * verified artifact ownership witness, then the sealed player coordinate, and
 * finally the exact card owners for older portable Vaults that predate the
 * ownership witness envelope.
 */
export function wildzVaultUploadDisposition(
  inspection: WildzArtifactInspection,
  activeActorId: string
): WildzVaultUploadDisposition {
  if (inspection.kind !== "card-vault" && inspection.kind !== "commerce-vault") {
    throw new Error("wildz_vault_upload_artifact_required");
  }
  const witnessedOwner = inspection.proofObject?.ownerReceizId ?? null;
  if (witnessedOwner) {
    return sameVaultOwner(witnessedOwner, activeActorId) ? "merge-owned" : "claim-bearer";
  }
  // Older portable cards are already admitted by the local codec. They do not
  // carry a native bearer envelope, so sending them to claimBearerAsset cannot
  // succeed. Restore their verified bytes and history through the existing
  // active-Vault merge; do not manufacture a native ownership claim.
  if (!inspection.proofObject) {
    const savedOwner = inspection.player?.playerId;
    const sameOwner = savedOwner ? sameVaultOwner(savedOwner, activeActorId)
      : inspection.assets.every(asset => sameVaultOwner(asset.manifest.ownerReceizId, activeActorId));
    return sameOwner ? "merge-owned" : "restore-portable";
  }
  if (inspection.player?.playerId) {
    return sameVaultOwner(inspection.player.playerId, activeActorId) ? "merge-owned" : "claim-bearer";
  }
  const cardOwners = [...new Set(inspection.assets.map((asset) => asset.manifest.ownerReceizId))];
  return cardOwners.length > 0 && cardOwners.every((owner) => sameVaultOwner(owner, activeActorId))
    ? "merge-owned"
    : "claim-bearer";
}

function emptyVaultPlayState(): PlayState {
  return {
    ...structuredClone(initialPlayState),
    inventory: [],
    discoveredCardIds: [],
    pendingSyncAssetIds: [],
    companionProgress: {},
    livingProgress: {},
    selectedAssetId: "",
    selectedCardId: ""
  };
}

function importAssets(base: PlayState, assets: readonly PortableCardAsset[]) {
  const codecAdmittedProofs = new Set(assets.map((asset) => asset.proof.digest));
  const incomingIds = new Set(assets.map((asset) => asset.id));
  extractVerifiedWildzCards({
    pngBasis: null,
    // Only cards being added or updated participate in import reconciliation.
    // Existing dead cards remain intact without needing fresh retirement
    // authority for an unrelated upload. Same-ID updates still check authority.
    verifiedPortableSnapshot: [base.inventory.filter(asset => incomingIds.has(asset.id)), assets],
    restoredVaultFiles: [],
    // Only exact proofs admitted by the codec's origin verifier carry retirement
    // authority here; local self-hashed state never promotes itself.
    retirementAuthorityVerifier: {
      verifyRetirement: (evidence) => codecAdmittedProofs.has(evidence.cardProofDigest)
    }
  });
  return assets.reduce(
    (state, asset) => applyWildsInput(state, { type: "import-card", asset }),
    base
  );
}

type UploadRows = Awaited<ReturnType<typeof verifiedWildzUploadAdditions>>;

export function missingUploadReceipts(local: WildzPlayerContinuity | null | undefined, additions: UploadRows) {
  if (!additions.length || !local?.receipts.length) return additions;
  const known = new Set(local.receipts.map(row => row.eventId));
  return additions.filter(row => !known.has(row.eventId));
}

export function appendUploadReceipts(local: WildzPlayerContinuity | null | undefined, additions: UploadRows) {
  return local && additions.length ? {...local,receipts:[...local.receipts,...additions]} : local;
}

// A legacy player can lack a travel ledger while a companion still carries
// its entire signed history. Only follow an exact successor of a held card.
// Absent cards require a new upload receipt AND matching admitted custody.
export function advanceHeldWildzCompanions(local: PlayState, incoming: PlayState, actorId: string,
  additions: UploadRows = [], uploads?: WildzCrewCustody | null, baseline = local) {
  if (!incoming.inventory.length || (!local.inventory.length && !additions.length)) return local;
  const admitted = new Set(wildzCrewCustodySources(uploads).flatMap(row => row.assetIds));
  const added = new Set(additions.map(row => row.ownershipClaim.claim.assetId).filter(id => admitted.has(id)));
  if (added.size && baseline.inventory !== local.inventory) for (const card of baseline.inventory) added.delete(card.id);
  const held = new Map(local.inventory.map(card => [card.id, card]));
  const successors = incoming.inventory.filter(card => {
    const previous = held.get(card.id);
    if (!previous) return added.has(card.id) && !local.transferredFamilyIds?.includes(card.manifest.familyId);
    return previous.proof.digest !== card.proof.digest
      && isVerifiedWildzCardDescendant(previous, card);
  });
  if (!successors.length) return local;
  return mergeWildsRemotePlayerPlayState({
    local, restored: { ...local, inventory: successors }, actorId
  });
}

export function prepareWildzPlayerPlayState(player: WildsPlayerVaultPayload, assets: readonly PortableCardAsset[]) {
  const imported = takeImportedWildsPlayState(player);
  // The importer normalized this exact player once. The extracted cards
  // can arrive in a different order. Match each unique admitted object by
  // reference, keeping signed player order. A migration, clone, omission
  // or substitution must still go through independent normalization.
  if (imported && imported.inventory.length === assets.length && player.playState.inventory.length === assets.length) {
    const remaining = new Map<string, PortableCardAsset>();
    for (const [index, card] of imported.inventory.entries()) {
      if (player.playState.inventory[index] !== card || !isAdmittedWildsCard(card)) break;
      remaining.set(card.id, card);
    }
    if (remaining.size === assets.length) {
      for (const card of assets) {
        if (!card || remaining.get(card.id) !== card) break;
        remaining.delete(card.id);
      }
      if (!remaining.size) return imported;
    }
  }
  // A fresh array keeps migration and causal merge enabled. Only exact
  // admitted objects can skip the raw upload verifier inside normalization.
  const normalizedExpected = normalizeWildsRuntimePlayState({
    ...emptyVaultPlayState(),
    inventory: [...assets]
  }, player.playerId).inventory;
  const expected = new Map(normalizedExpected.map(asset => [asset.id, asset]));
  const restored = imported ?? normalizeWildsRuntimePlayState(player.playState, player.playerId);
  if (restored.inventory.length !== expected.size) throw new Error("wildz_restore_binding_invalid");
  for (const asset of restored.inventory) {
    const source = expected.get(asset.id);
    if (!source || !verifyAnyWildsCard(asset).ok
      || (source !== asset && canonicalPortableCardJson(source) !== canonicalPortableCardJson(asset))) {
      throw new Error("wildz_restore_binding_invalid");
    }
    // Consuming the entry rejects both duplicate and missing identities.
    expected.delete(asset.id);
  }
  return restored;
}

export function projectWildzQuarantinedInventory(state: PlayState, inventory: PortableCardAsset[],
  quarantinedAssets: PortableCardAsset[], importing = false): PlayState {
  const selected = inventory.find(card => card.id === state.selectedAssetId) ?? inventory[0];
  const evidence = [...(state.quarantinedInventory ?? []), ...quarantinedAssets];
  return { ...state, inventory, selectedAssetId: selected?.id ?? "", selectedCardId: selected?.manifest.familyId ?? "",
    quarantinedInventory: [...new Map(evidence.map(card => [card.proof.digest, card])).values()],
    lastEvent: `${quarantinedAssets.length} creature retirement record(s) preserved for verification. ${importing ? "Eligible verified cards were added to your Vault." : "Your account and remaining Vault were restored."}` };
}

function defaultPlayerContinuity(): WildzPlayerContinuity {
  return {
    settings: { avatarStyle: null, movementMode: "walk", audio: {}, cardOrder: "rarity" },
    personalEvents: [],
    canonicalCursor: { worldId: "wilds:global:v3", revision: 0, eventId: null },
    receipts: []
  };
}

function continuityFromOwner(state: StoredWildzOwnerState): WildzPlayerContinuity {
  return {
    settings: structuredClone(state.settings),
    personalEvents: structuredClone(state.personalEvents),
    canonicalCursor: structuredClone(state.canonicalCursor),
    receipts: structuredClone(state.receipts)
  };
}

export function mergePlayerContinuity(
  local: WildzPlayerContinuity | null | undefined,
  restored: WildsPlayerVaultPayload | null | undefined
): WildzPlayerContinuity | null {
  if (!local && !restored) return null;
  const recordKey = (value: { eventId: string; digest?: string }) => `${value.eventId}:${value.digest ?? ""}`;
  const merge = <T extends { eventId: string; digest?: string }>(left: readonly T[], right: readonly T[]) => {
    const values = new Map<string, T>();
    for (const value of left) values.set(recordKey(value), value);
    for (const value of right) values.set(recordKey(value), value);
    return [...values.values()];
  };
  const localCursor = local?.canonicalCursor;
  const restoredCursor = restored?.canonicalCursor;
  const canonicalCursor = (restoredCursor?.revision ?? -1) > (localCursor?.revision ?? -1)
    ? restoredCursor!
    : localCursor ?? restoredCursor!;
  return {
    settings: local?.settings ?? restored!.settings,
    personalEvents: merge(local?.personalEvents ?? [], restored?.personalEvents ?? []),
    canonicalCursor,
    receipts: merge(local?.receipts ?? [], restored?.receipts ?? [])
  };
}

function* normalizedPlayerContinuity(
  session: WildzIdentitySession,
  playState: PlayState,
  source: WildzPlayerContinuity | WildsPlayerVaultPayload | null | undefined,
  exportedAt: string
) {
  if (source && "playerId" in source && !sameWildzPlayerCoordinate(source.playerId, session.actorId)) {
    throw new Error("wildz_restore_owner_mismatch");
  }
  const continuity = source ?? defaultPlayerContinuity();
  const normalized = yield* normalizeWildsPlayerVaultInputSteps({
    playerId: session.actorId,
    exportedAt,
    playState,
    settings: continuity.settings,
    personalEvents: continuity.personalEvents,
    canonicalCursor: continuity.canonicalCursor,
    receipts: continuity.receipts
  });
  return {
    playState: normalized.playState,
    continuity: {
      settings: normalized.settings,
      personalEvents: normalized.personalEvents,
      canonicalCursor: normalized.canonicalCursor,
      receipts: normalized.receipts
    } satisfies WildzPlayerContinuity
  };
}

export function createStoredWildzPlayState(
  session: WildzIdentitySession,
  playState: PlayState,
  player: WildzPlayerContinuity | WildsPlayerVaultPayload | null = null,
  updatedAt = new Date().toISOString(),
  character?: WildzCharacterGenesis | null
): StoredWildzPlayState {
  return finishWildsProjection(storedPlaySteps(session, playState, player, updatedAt, character));
}

function* storedPlaySteps(
  session: WildzIdentitySession, playState: PlayState,
  player: WildzPlayerContinuity | WildsPlayerVaultPayload | null,
  updatedAt: string, character?: WildzCharacterGenesis | null
): Generator<void, StoredWildzPlayState> {
  const normalized = yield* normalizedPlayerContinuity(session, playState, player, updatedAt);
  const requestedCharacter = character === undefined && player && "playerId" in player ? player.character : character;
  const normalizedCharacter = requestedCharacter === null || requestedCharacter === undefined
    ? null
    : parseWildzCharacter(JSON.stringify(requestedCharacter));
  if (requestedCharacter && !normalizedCharacter) throw new Error("wildz_owner_character_invalid");
  return {
    schema: OWNER_STATE_SCHEMA,
    keyId: session.keyId,
    actorId: session.actorId,
    playState: normalized.playState,
    character: normalizedCharacter,
    ...normalized.continuity,
    updatedAt
  };
}

function storedOwnerState(value: unknown, session: WildzIdentitySession, runtimeInventory?: PlayState["inventory"], archive?: HeldArchive): StoredWildzOwnerState | null {
  return finishWildsProjection(storedOwnerSteps(value, session, runtimeInventory, archive));
}

function* storedOwnerSteps(value: unknown, session: WildzIdentitySession, runtimeInventory?: PlayState["inventory"], archive?: HeldArchive): Generator<void, StoredWildzOwnerState | null> {
  if (!value || typeof value !== "object") return null;
  const record = value as Partial<StoredWildzOwnerState> & { schema?: unknown };
  if (record.keyId !== session.keyId || record.actorId !== session.actorId || !record.playState) return null;
  // IndexedDB returns new objects, which have no runtime proof admission. When
  // this exact owner already holds the same proof pins, discard those copies
  // and validate the stored gameplay using the known immutable source cards.
  // Changed or externally supplied inventories retain the full verifier path.
  // These rows belong to the transaction's private clone. Pin before
  // normalization so the normal projector reads them without a JSON copy.
  const restored = reuseArchive(record.playState,archive);
  pinReceivedQuarantine(restored);
  const world = restored.ownedWorldAdditions;
  if (world) yield* retainReceivedWorldSteps(world);
  yield;
  const storedInventory = record.playState.inventory;
  const knownInventory = runtimeInventory && createAdmittedWildsInventory(runtimeInventory, session.actorId)
    && Array.isArray(storedInventory) && storedInventory.length === runtimeInventory.length
    && storedInventory.every((card, index) => card?.id === runtimeInventory[index]?.id
      && card?.proof?.digest === runtimeInventory[index]?.proof.digest) ? runtimeInventory : null;
  const playState = knownInventory ? { ...restored, inventory: knownInventory } : restored;
  try {
    if (record.schema === OWNER_STATE_SCHEMA) {
      if (!record.settings || !record.personalEvents || !record.canonicalCursor || !record.receipts) return null;
      return yield* storedPlaySteps(session, playState, {
        settings: record.settings,
        personalEvents: record.personalEvents,
        canonicalCursor: record.canonicalCursor,
        receipts: record.receipts
      }, typeof record.updatedAt === "string" ? record.updatedAt : new Date(0).toISOString(), record.character ?? null);
    }
    if (record.schema === LEGACY_OWNER_PLAY_STATE_SCHEMA) {
      return yield* storedPlaySteps(
        session,
        playState,
        null,
        typeof record.updatedAt === "string" ? record.updatedAt : new Date(0).toISOString(),
        null
      );
    }
  } catch {
    return null;
  }
  return null;
}

export async function withoutTransferredCards(database: WildzContinuityDatabase, actor: string, state: PlayState) {
  const {heads} = await readTransferMemory(database, state.inventory);
  const lost = await releasedWildzCardIds(database, actor, [...heads.keys()], heads);
  return lost.length ? removeWildzAssetsFromActiveVault(state, lost) : state;
}

export async function loadWildzRestoredOwnerState(input: {
  database: WildzContinuityDatabase;
  onOpened?: (state: PlayState) => void;
  openingRead?: (scope: string, fallback: () => Promise<unknown>) => Promise<unknown>;
  session: WildzIdentitySession;
}) {
  const scope = wildzOwnerScope(input.session.keyId, input.session.actorId);
  const read = () => input.database.read<unknown>("ownerStates", scope);
  const value = await (input.openingRead ? input.openingRead(scope, read) : read());
  if (value && typeof value === "object") {
    const record = value as Partial<StoredWildzOwnerState>;
    if (record.keyId === input.session.keyId && record.actorId === input.session.actorId
      && (record.schema === OWNER_STATE_SCHEMA || record.schema === LEGACY_OWNER_PLAY_STATE_SCHEMA)
      && Array.isArray(record.playState?.inventory)) {
      // Pin private crews before the carried-card reader touches their descendants.
      if (input.openingRead && record.playState.ownedWorldAdditions?.creations) {
        await prepareOpeningCreations(record.playState.ownedWorldAdditions, input.session.actorId);
      }
      const [remembered, carried] = await Promise.all([
        restoreWildzInventoryMemory(input.database, input.session, record.playState.inventory),
        restoreWildzCarriedCards(input.database, input.session, record.playState).catch(() => false),
        input.session.localAuthority === "verified"
          ? prepareCreationWorldCustody(record.playState.ownedWorldAdditions?.creations, { identity: input.session, database: input.database })
          : undefined
      ]);
      const inventory = remembered ?? await prepareWildsIncomingInventory(record.playState.inventory);
      // Older installs acquire the authenticated local head once. A storage or
      // crypto failure keeps the original complete proof path and durable source.
      if (!remembered && inventory.length === record.playState.inventory.length) {
        await retainWildzInventoryMemory(input.database, input.session, inventory).catch(() => undefined);
      }
      // On large cold starts, leave a frame between authenticating the
      // ordered inventory and rebuilding every condition and growth row.
      if (input.openingRead && inventory.length >= 2048) await yieldOpeningPaint();
      // Project the private clone once. Complete every step before publishing
      // the owner, with paint opportunities only on the cold browser path.
      const steps = storedOwnerSteps({ ...record, playState: { ...record.playState, inventory } }, input.session);
      let started = performance.now();
      let step = steps.next();
      while (!step.done) {
        if (input.openingRead && performance.now() - started >= 8) {
          await yieldOpeningPaint();
          started = performance.now();
        }
        step = steps.next();
      }
      const stored = step.value;
      if (!stored) return null;
      if (!carried) await retainWildzCarriedCards(input.database, input.session, stored.playState).catch(() => undefined);
      const state = await withoutTransferredCards(input.database, input.session.actorId, stored.playState);
      if (remembered && input.onOpened) input.onOpened({
        ...record.playState, inventory: remembered, actionHistory: stored.playState.actionHistory
      });
      return state === stored.playState ? stored : {...stored, playState: state};
    }
  }
  return storedOwnerState(value, input.session);
}

export async function loadWildzRestoredPlayState(input: {
  database: WildzContinuityDatabase;
  session: WildzIdentitySession;
}) {
  return (await loadWildzRestoredOwnerState(input))?.playState ?? null;
}

// Only this writer marks successful normalized writes. The identity lives
// in memory for a single committed generation and never crosses a worker,
// tab or reopen. No history, card or caller-owned state is retained here.
const normalizedWrites = new WeakSet<object>();

export async function saveWildzRestoredPlayState(input: {
  database: WildzContinuityDatabase;
  session: WildzIdentitySession;
  playState: PlayState;
  player?: WildzPlayerContinuity | WildsPlayerVaultPayload | null;
  character?: WildzCharacterGenesis | null;
}, committedInventory?: PlayState["inventory"], archive?: HeldArchive) {
  const scope = wildzOwnerScope(input.session.keyId, input.session.actorId);
  const saved = await input.database.transaction(["ownerStates", "meta"], "readwrite", async (tx) => {
    // A delta describes the next inventory. The database still contains its
    // predecessor. Reuse that admitted source only if the transaction reads
    // the exact same owner and ordered pins. A concurrent change still goes
    // through storedOwnerState's normal validation and ledger comparison.
    const previous = await (tx.ownerForSave ? tx.ownerForSave(scope) : tx.get<unknown>("ownerStates",scope));
    const prior = previous as StoredWildzOwnerState | null;
    const snapshot = tx.ownerSnapshot?.(scope);
    const held = snapshot && normalizedWrites.has(snapshot) && prior?.keyId === input.session.keyId
      && prior.actorId === input.session.actorId && prior.schema === OWNER_STATE_SCHEMA;
    // Reuse the prior projection only to compare the ledger, merge the
    // atlas and carry continuity. A winning predecessor must still pass
    // through the owner reader before any of its cards can be returned.
    const reuse = held && !hasLaterWildsPlayerLedger(prior.playState,input.playState);
    const current = reuse ? prior : storedOwnerState(previous, input.session, committedInventory ?? input.playState.inventory,archive);
    const atlas = normalizeWildsExplorationAtlas(input.playState.explorationAtlas, input.playState.player);
    const incoming = atlas === input.playState.explorationAtlas ? input.playState : { ...input.playState, explorationAtlas: atlas };
    if (!reuse && current && hasLaterWildsPlayerLedger(current.playState, incoming)) {
      const playState = retainWildsExploration(current.playState, incoming);
      if (playState !== current.playState) await tx.put("ownerStates", { ...current, playState }, scope);
      return playState;
    }
    const stored = createStoredWildzPlayState(
      input.session,
      current ? retainWildsExploration(incoming, current.playState) : incoming,
      input.player ?? (current ? continuityFromOwner(current) : null),
      new Date().toISOString(),
      input.character === undefined ? current?.character ?? null : input.character
    );
    // Never replace a held archive with a partial result after a failed
    // card check. This transaction has not yet touched the owner or custody.
    if ((stored.playState.quarantinedInventory?.length ?? 0) !== (incoming.quarantinedInventory?.length ?? 0))
      throw Error("wildz_quarantined_card_invalid");
    const sourceKey = wildzCrewCustodySourceKey(input.session.keyId, input.session.actorId);
    const sources = normalizeWildzCrewCustodySources(await tx.get("meta", sourceKey));
    if (sources.length) {
      const ids = new Set(stored.playState.inventory.map(card => card.id));
      const retained = sources.map(source => ({ ...source, assetIds: source.assetIds.filter(id => ids.has(id)) })).filter(source => source.assetIds.length);
      if (sources.length!==retained.length || retained.some((r,i)=>r.assetIds.length!==sources[i]!.assetIds.length))
        await tx.put("meta", retained, sourceKey);
    }
    await tx.put("ownerStates", stored, scope);
    const written = tx.ownerSnapshot?.(scope);
    if (written) normalizedWrites.add(written);
    return stored.playState;
  });
  await Promise.all([
    retainWildzInventoryMemory(input.database, input.session, saved.inventory).catch(() => undefined),
    retainWildzCarriedCards(input.database, input.session, saved).catch(() => undefined)
  ]);
  return saved;
}

export async function restoreWildzArtifactForSurface(input: {
  surface: "genesis" | "card-vault";
  bytes: Uint8Array;
  mimeType: string;
  name?: string;
  inspection?: WildzArtifactInspection;
  codec: WildzArtifactCodec;
  repository: Pick<WildzIdentityRepository, "active" | "writePrepared">;
  database: WildzContinuityDatabase;
  confirmCardOnly: WildzCardOnlyConfirmation;
  currentPlayState?: PlayState;
  currentPlayerContinuity?: WildzPlayerContinuity | null;
  currentCharacter?: WildzCharacterGenesis | null;
  preserveActiveIdentity?: boolean;
  carryCurrentVault?: boolean;
  proofSealedPlayer?: boolean;
  roamingCaptureCard?: PortableCardAsset;
  claimedPredecessor?: WildzCrewCustody | null;
}): Promise<WildzCommittedArtifactRestore> {
  const inspection = input.inspection ?? await input.codec.inspect({
    bytes: input.bytes,
    mimeType: input.mimeType,
    ...(input.name ? { name: input.name } : {})
  });
  if (inspection.kind === "invalid") throw new Error(inspection.code);
  if (inspection.kind === "unsupported") throw new Error(inspection.code);
  if (inspection.kind === "retirement-quarantine") throw new WildzRetirementQuarantineError(inspection);
  const quarantinedAssets = "quarantinedAssets" in inspection ? inspection.quarantinedAssets ?? [] : [];
  const importingWithQuarantine = input.surface === "card-vault" && Boolean(input.preserveActiveIdentity)
    && quarantinedAssets.length > 0;
  if (quarantinedAssets.length && !importingWithQuarantine && (!input.carryCurrentVault || input.preserveActiveIdentity))
    throw new Error("wildz_restore_quarantine_identity_activation_required");
  const verifiedIdentity = identityFromInspection(inspection);
  const cardOnlyConfirmed = verifiedIdentity
    ? true
    : typeof input.confirmCardOnly === "function"
      ? await input.confirmCardOnly()
      : input.confirmCardOnly;
  if (!cardOnlyConfirmed) throw new Error("wildz_restore_confirmation_required");
  const active = await input.repository.active();
  const player = inspectionPlayer(inspection);
  const activatesVerifiedIdentity = Boolean(input.carryCurrentVault && verifiedIdentity);
  const restoresEmbeddedIdentityContinuity = Boolean(activatesVerifiedIdentity && player);
  const shouldCarryCurrentVault = Boolean(input.carryCurrentVault && !restoresEmbeddedIdentityContinuity);
  const shouldMergeIntoActiveVault = Boolean(input.preserveActiveIdentity) || (!activatesVerifiedIdentity
    && input.surface === "card-vault"
    && Boolean(input.currentPlayState)
    && Boolean(active)
    && inspection.kind !== "identity-seal"
    && (!player || !sameWildzPlayerCoordinate(player.playerId, active!.actorId)));
  const session = shouldMergeIntoActiveVault ? active : verifiedIdentity?.session ?? active;
  if (!session) throw new Error("wildz_restore_identity_missing");
  if (player && !shouldMergeIntoActiveVault && !sameWildzPlayerCoordinate(player.playerId, session.actorId)) {
    throw new Error("wildz_restore_owner_mismatch");
  }
  if (player && !shouldMergeIntoActiveVault && inspection.playerBinding === "artifact-v4-required" && !input.proofSealedPlayer) {
    throw new Error("wildz_restore_binding_invalid");
  }
  let assets = inspectionAssets(inspection);
  if (input.roamingCaptureCard) {
    const sidecar = structuredClone(input.roamingCaptureCard);
    const base = assets[0];
    const admission = readWildzArtifactCrewCustody(inspection);
    if (inspection.kind !== "card-vault" || inspection.proofObject?.compatibility !== "current-native"
      || !sameWildzPlayerCoordinate(inspection.proofObject.ownerReceizId, session.actorId)
      || assets.length !== 1 || !base || !verifyAnyWildsCard(sidecar).ok
      || (!sameWildzPlayerCoordinate(base.manifest.ownerReceizId, session.actorId)
        && (!admission || !sameWildzPlayerCoordinate(admission.owner, session.actorId)))
      || (canonicalPortableCardJson(base) !== canonicalPortableCardJson(sidecar)
        && !isVerifiedWildzCardDescendant(base, sidecar))) throw new Error("wildz_roaming_sidecar_invalid");
    assets = [sidecar];
  }
  const playerForSession = importingWithQuarantine ? null : player && shouldMergeIntoActiveVault
    ? createWildsPlayerVault({
        playerId: session.actorId,
        exportedAt: player.exportedAt,
        playState: player.playState,
        character: player.character,
        settings: player.settings,
        personalEvents: player.personalEvents,
        canonicalCursor: player.canonicalCursor,
        receipts: player.receipts
      })
    : player;
  const inspectedCustody = readWildzArtifactCrewCustody(inspection);
  const incoming = nativeTransferSteps(inspectedCustody, assets);
  const memory = await readTransferMemory(input.database, assets);
  const standalone = shouldMergeIntoActiveVault && assets.length === 1 && !quarantinedAssets.length
    && inspectedCustody && sameWildzPlayerCoordinate(inspectedCustody.owner, session.actorId)
    && !memory.heads.has(assets[0]!.id) ? assets[0] : undefined;
  if (standalone) {
    const [source] = wildzCrewCustodySources(inspectedCustody);
    const digest = source && await input.database.read<string>("meta", standaloneSuccessorKey(source.artifactSha256));
    if (typeof digest === "string" && /^[a-f0-9]{64}$/.test(digest)) {
      const successor = await reopenStandaloneCustody(input.database, input.codec, digest);
      const step = nativeTransferSteps(successor, assets).get(standalone.id);
      if (step && transferredWildzCrewAssetIds(inspectedCustody, assets, successor).includes(standalone.id)) {
        await memory.remember(standalone, step);
        await input.database.transaction(["meta"], "readwrite", tx => memory.commit(tx));
        throw Error(transferredCardError);
      }
    }
  }
  const excluded = new Set<string>();
  for (const [id, held] of memory.heads) {
    const step = incoming.get(id);
    if (step && followsTransfer(held, step) && sameWildzPlayerCoordinate(step.to, session.actorId)) continue;
    // A sender-only recovery proves the departure but does not identify
    // another local account. Never use it to strip a different bound save.
    if (held.source === "subject" && !held.to && held.recipientActorId && !shouldMergeIntoActiveVault
      && !sameWildzPlayerCoordinate(held.from,session.actorId)) continue;
    if (!sameWildzPlayerCoordinate(held.to, session.actorId) || step && step.artifact !== held.artifact) excluded.add(id);
  }
  if (excluded.size && shouldMergeIntoActiveVault && assets.every(card => excluded.has(card.id))) throw Error(transferredCardError);
  if (shouldMergeIntoActiveVault && !inspectedCustody && assets.length) {
    const {assertFreshWildzUpload} = await import("../../lib/receiz/wildz-upload-ownership");
    await assertFreshWildzUpload(input.database, session.actorId, assets, input.bytes);
  }
  const released = new Set(await releasedWildzCardIds(input.database, session.actorId, [...excluded], memory.heads));
  const eligible = excluded.size ? assets.filter(card => !excluded.has(card.id)) : assets;
  // A signed standalone upload can arrive inside an Identity Record with
  // exactly the same travel pulse. Admit its source before the IDB transaction.
  const boundIdentity = activatesVerifiedIdentity && !shouldMergeIntoActiveVault && !quarantinedAssets.length
    && (inspection.playerBinding === "identity-v3-binding" || inspection.playerBinding === "identity-portable-state");
  const heldReceipts = active?.keyId === session.keyId && active.actorId === session.actorId
    ? input.currentPlayerContinuity?.receipts : undefined;
  const additions = boundIdentity && playerForSession
    ? await verifiedWildzUploadAdditions(session,heldReceipts ?? [],playerForSession.receipts) : [];
  const uploads = additions.length ? await admitWildzUploadClaimCrewCustody({
    session, cards: eligible, claims: additions.map(row => row.ownershipClaim)
  }) : null;
  // Only the opened artifact belongs in the native source index. A receipt
  // names an earlier file and cannot substitute these Identity Record bytes.
  const crewCustody = mergeWildzCrewCustody(session.actorId, [inspectedCustody], eligible);
  const quarantinedIds = new Set(quarantinedAssets.map(asset => asset.id));
  const verifiedAssetIds = [...new Set(eligible.filter(asset => !quarantinedIds.has(asset.id)).map((asset) => asset.id))].sort();
  const scope = wildzOwnerScope(session.keyId, session.actorId);
  let applyAppearance: ((tx: WildzContinuityTransaction, advance: boolean) => Promise<void>) | undefined;
  if (verifiedIdentity && !shouldMergeIntoActiveVault && player?.appearance
    && (inspection.playerBinding === "identity-v3-binding" || inspection.playerBinding === "identity-portable-state")) {
    const character = projectWildzContinuityExplorer({session, character:player.character, playerContinuity:player})?.character;
    if (!character) throw Error("wildz_restore_appearance_invalid");
    const { wardrobeStore } = await import("../wardrobe/custody");
    applyAppearance = await wardrobeStore(input.database).prepareAppearance(session.keyId+"/"+character.digest,
      wardrobeHandle(session.username ?? session.actorId), player.appearance);
  }
  // Only a locally opened native ownership append can affect another keeper.
  // Locate that keeper by key, then authenticate the predecessor outside the write transaction.
  const transfers = wildzCrewOwnershipWitnesses(crewCustody, assets).filter(({ witness }) =>
    witness.previousArtifactSha256 && witness.priorHeadReference
    && !sameWildzPlayerCoordinate(witness.previousOwnerReceizId, session.actorId));
  const previousOwners: { scope: string; previous: StoredWildzOwnerState; custodyHead: unknown; lost: readonly string[] }[] = [];
  let heldPreviousSource = false;
  if (transfers.length) {
    const keys = await input.database.transaction(["ownerStates"], "readonly", tx => tx.getAllKeys?.("ownerStates") ?? Promise.resolve([])).catch(() => []);
    for (const key of keys) {
      if (typeof key !== "string" || key === scope) continue;
      const parts = key.split(":");
      if (parts.length !== 3 || parts[0] !== "wildz") continue;
      try {
        const actor = decodeURIComponent(parts[2]!);
        if (!transfers.some(({witness}) => sameWildzPlayerCoordinate(actor, witness.previousOwnerReceizId))) continue;
        const previous = await input.database.read<StoredWildzOwnerState>("ownerStates", key);
        if (previous?.schema !== OWNER_STATE_SCHEMA || wildzOwnerScope(previous.keyId, previous.actorId) !== key) continue;
        const cards = await restoreWildzInventoryMemory(input.database, previous, previous.playState.inventory)
          ?? await prepareWildsIncomingInventory(previous.playState.inventory);
        const custodyHead = await input.database.read("meta", wildzInventoryMemoryKey(previous, "crew-custody"));
        const held = await restoreWildzCrewCustodyMemory(input.database, previous, cards);
        if (standalone && wildzCrewCustodySources(held).some(source => source.assetIds.includes(standalone.id))) heldPreviousSource = true;
        const lost = transferredWildzCrewAssetIds(held, cards, crewCustody);
        if (lost.length) previousOwners.push({scope: key, previous, custodyHead, lost});
      } catch {
        // Missing prior custodian evidence cannot delay admission of the verified successor.
      }
    }
  }
  const moved = new Set(previousOwners.flatMap(owner => owner.lost));
  for (const id of transferredWildzCrewAssetIds(input.claimedPredecessor, eligible, crewCustody)) moved.add(id);
  const append = standalone && incoming.get(standalone.id);
  if (standalone && append?.predecessor && !input.claimedPredecessor && !heldPreviousSource && !moved.has(standalone.id)) {
    const prior = await reopenStandaloneCustody(input.database, input.codec, append.predecessor);
    for (const id of transferredWildzCrewAssetIds(prior, eligible, crewCustody)) moved.add(id);
  }
  for (const card of eligible) {
    const step = incoming.get(card.id);
    if (!step || quarantinedIds.has(card.id) || !sameWildzPlayerCoordinate(step.to, session.actorId)) continue;
    if (moved.has(card.id) || memory.heads.has(card.id)) await memory.remember(card, step);
  }
  let committedOwnerState: StoredWildzOwnerState | null = null;
  try {
    await input.database.transaction(["identities", "ownerStates", "meta"], "readwrite", async (tx) => {
      await memory.commit(tx);
      if (append?.predecessor && !moved.size) await tx.put("meta", append.artifact, standaloneSuccessorKey(append.predecessor));
      const stored = await tx.get<unknown>("ownerStates", scope);
      const sameActiveOwner = active?.keyId === session.keyId && active.actorId === session.actorId;
      const sameActivePlayer = active
        ? sameActiveOwner || sameWildzPlayerCoordinate(active.actorId, session.actorId)
        : false;
      // The active keeper may already hold every durable card, including
      // when reopening an earlier signed game on the same installation.
      // Reuse the durable save reader's exact ordered pin check. A stale
      // roster, a different keeper or a cold activation still takes the
      // ordinary verification path. Incoming cards are checked separately.
      const previous = storedOwnerState(stored, session,
        sameActiveOwner && (shouldMergeIntoActiveVault || activatesVerifiedIdentity) ? input.currentPlayState?.inventory : undefined);
      // A plain Receiz login resumes this exact owner's durable world before
      // considering the existing first-login Vault carry-over.
      const resumeStored = Boolean(verifiedIdentity && previous && !shouldMergeIntoActiveVault
        && (!sameActiveOwner || !input.currentPlayState || hasLaterWildsPlayerLedger(previous.playState, input.currentPlayState)
          || (activatesVerifiedIdentity && playerForSession && wildsPlayerLedgerPulse(input.currentPlayState) < 0 && wildsPlayerLedgerPulse(playerForSession.playState) < 0)));
      const current = resumeStored ? previous!.playState
        : shouldCarryCurrentVault && input.currentPlayState
        ? normalizeWildsRuntimePlayState(input.currentPlayState, session.actorId)
        : sameActivePlayer && input.currentPlayState
        ? normalizeWildsRuntimePlayState(input.currentPlayState, session.actorId)
        : previous
          ? previous.playState
          : assets.length
            ? emptyVaultPlayState()
            : createOwnerBoundInitialPlayState(session.actorId, session.createdAt);
      const mergeBase = current;
      const importingSingleCard = input.surface === "card-vault"
        && inspection.kind === "card-vault"
        && shouldMergeIntoActiveVault
        && assets.length === 1;
      // Import only eligible cards. The source player still binds the original
      // complete inventory, so it must not be reconciled into gameplay here.
      const merged = importingWithQuarantine
        ? (() => {
            const imported = importAssets(mergeBase, eligible.filter(asset => !quarantinedIds.has(asset.id)));
            const selected = imported.inventory.find(asset => asset.id === mergeBase.selectedAssetId);
            return selected ? { ...imported, selectedAssetId: selected.id, selectedCardId: selected.manifest.familyId } : imported;
          })()
        : importingSingleCard
        ? (() => {
            const imported = importAssets(mergeBase, eligible);
            if (!playerForSession) return imported;
            const selected = imported.inventory.find((asset) => asset.id === mergeBase.selectedAssetId);
            return selected ? {
              ...imported,
              selectedAssetId: selected.id,
              selectedCardId: selected.manifest.familyId
            } : imported;
          })()
        : playerForSession
        ? !restoresEmbeddedIdentityContinuity
          && input.currentPlayState
          && sameWildzPlayerCoordinate(playerForSession.playerId, session.actorId)
          ? reconcileWildsPlayerVault({
              local: mergeBase,
              restored: playerForSession,
              canonical: initialWildsWorldProjection(),
              actorId: session.actorId,
              preferLocalState: shouldMergeIntoActiveVault,
              mergeExploration: Boolean(player && sameWildzPlayerCoordinate(player.playerId, session.actorId))
            }).state
          : prepareWildzPlayerPlayState(playerForSession, assets)
        : importAssets(
            mergeBase,
            eligible
          );
      const sameWorld = Boolean(activatesVerifiedIdentity && !shouldMergeIntoActiveVault && (previous || sameActiveOwner));
      const advance = sameWorld && Boolean(playerForSession) && hasLaterWildsPlayerLedger(merged, current);
      const keepLaterLocalLedger = Boolean(playerForSession && sameWildzPlayerCoordinate(playerForSession.playerId, session.actorId)
        && (previous || sameActiveOwner || shouldMergeIntoActiveVault)
        && (hasLaterWildsPlayerLedger(current, merged)
          || (sameWorld && (previous || wildsPlayerLedgerPulse(current) >= 0) && !hasLaterWildsPlayerLedger(merged, current))));
      // A later signed offline game advances the player without discarding
      // independent local discoveries or a stronger creature history.
      const localContinuity = (!resumeStored && (sameActiveOwner || shouldCarryCurrentVault || shouldMergeIntoActiveVault)
        ? input.currentPlayerContinuity : null) ?? (previous ? continuityFromOwner(previous) : null);
      const fresh = keepLaterLocalLedger && sameWorld && additions.length
        ? missingUploadReceipts(localContinuity,additions) : [];
      let next = merged;
      if (advance) {
        next = mergeWildsRemotePlayerPlayState({ local: current, restored: merged, actorId: session.actorId });
      } else if (keepLaterLocalLedger) {
        if (shouldMergeIntoActiveVault) next = { ...current, inventory: merged.inventory };
        else if (sameWorld && boundIdentity) {
          next = advanceHeldWildzCompanions(current, merged, session.actorId,
            !hasLaterWildsPlayerLedger(current,merged) ? fresh : [], uploads);
        } else next = current;
      }
      if (quarantinedAssets.length) {
        // An untrusted retirement must never remove an existing living card.
        const inventory = importingWithQuarantine ? next.inventory : next.inventory.filter(card => !quarantinedIds.has(card.id));
        next = projectWildzQuarantinedInventory(next, inventory, quarantinedAssets, importingWithQuarantine);
        // Exact source survives independently of the gameplay projection.
        await tx.put("meta", { ...retainWildzOriginal(inspection,input.bytes), mimeType: input.mimeType, name: input.name },
          `wildz:retirement-quarantine:v1:${scope}:${quarantinedAssets.map(card => card.proof.digest).join(":")}`);
      }
      // The signed player still binds the complete original inventory. Filter
      // only its active projection after validation, preserving every receipt.
      if (excluded.size) {
        const keep = new Set(current.inventory.filter(card => excluded.has(card.id)
          && !released.has(card.id)).map(card => card.id));
        next = removeWildzAssetsFromActiveVault(next, [...excluded].filter(id => !keep.has(id)));
      }

      const localCharacter = resumeStored ? previous!.character : input.currentCharacter ?? previous?.character ?? null;
      const carriedContinuity = advance && playerForSession
        ? {...mergePlayerContinuity(localContinuity,playerForSession)!, settings:playerForSession.settings}
        : keepLaterLocalLedger ? appendUploadReceipts(localContinuity,fresh) : shouldCarryCurrentVault
        ? localContinuity
        : shouldMergeIntoActiveVault
          ? mergePlayerContinuity(localContinuity, playerForSession)
          : null;
      const record = createStoredWildzPlayState(
        session,
        next,
        carriedContinuity ?? (playerForSession && !shouldMergeIntoActiveVault ? playerForSession : previous ? continuityFromOwner(previous) : null),
        new Date().toISOString(),
        shouldCarryCurrentVault || keepLaterLocalLedger
          ? localCharacter
          : playerForSession && !shouldMergeIntoActiveVault ? playerForSession.character : previous?.character ?? null
      );
      const verifiedIdentityMatchesActive = active && verifiedIdentity && sameWildzPlayerCoordinate(verifiedIdentity.session.actorId, active.actorId);
      if (verifiedIdentity && (!shouldMergeIntoActiveVault || verifiedIdentityMatchesActive)) {
        await input.repository.writePrepared(tx, verifiedIdentity.prepared, true);
      }
      for (const owner of previousOwners) {
        const held = await tx.get<StoredWildzOwnerState>("ownerStates", owner.scope);
        if (!held || held.updatedAt !== owner.previous.updatedAt
          || JSON.stringify(owner.custodyHead) !== JSON.stringify(await tx.get("meta", wildzInventoryMemoryKey(held, "crew-custody")))
          || canonicalPortableCardJson(held.playState.inventory) !== canonicalPortableCardJson(owner.previous.playState.inventory)) throw Error("wildz_restore_ownership_changed");
        const reconciled = removeWildzAssetsFromActiveVault(held.playState, owner.lost);
        if (reconciled !== held.playState) await tx.put("ownerStates", {...held, playState: reconciled, updatedAt: new Date().toISOString()}, owner.scope);
      }
      await applyAppearance?.(tx, advance);
      await tx.put("ownerStates", record, scope);
      const sourceKey = wildzCrewCustodySourceKey(session.keyId, session.actorId);
      const admittedSources = keepLaterLocalLedger && !shouldMergeIntoActiveVault ? [] : wildzCrewCustodySources(crewCustody);
      if (verifiedIdentity && admittedSources.length) {
        for (const source of admittedSources) await tx.put("meta", {
          ...retainWildzOriginal(inspection,input.bytes), mimeType: input.mimeType
        }, `wildz:crew-seal-source:v1:${source.artifactSha256}`);
      }
      const previousSources = normalizeWildzCrewCustodySources(await tx.get("meta", sourceKey));
      const admittedIds = new Set(admittedSources.flatMap(source => source.assetIds));
      const activeIds = new Set(record.playState.inventory.map(card => card.id));
      const retained = previousSources.map(source => ({ ...source,
        assetIds: source.assetIds.filter(id => activeIds.has(id) && !admittedIds.has(id)) })).filter(source => source.assetIds.length);
      if (admittedSources.length || JSON.stringify(previousSources) !== JSON.stringify(retained))
        await tx.put("meta", [...retained, ...admittedSources], sourceKey);
      committedOwnerState = record;
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("wildz_restore_")) throw error;
    throw new Error("wildz_restore_storage_failed");
  }
  if (!committedOwnerState) throw new Error("wildz_restore_storage_failed");
  const committed = committedOwnerState as StoredWildzOwnerState;
  const crew = wildzAdmittedCrewMemory(session, crewCustody, committed.playState.inventory);
  await retainWildzRestoredMemory(input.database, session, committed.playState, crew).catch(() => undefined);
  const playerContinuity = continuityFromOwner(committed);
  if (additions.length) {
    // Pass the immutable SDK-verified instances to the upload index. Restored
    // clones would otherwise require another signature check before display.
    const verified = new Map(additions.map(row => [row.eventId,row]));
    for (const row of playerContinuity.receipts) {
      const original = verified.get(row.eventId);
      if (original && original.digest === row.digest && row.ownershipClaim
        && canonicalPortableCardJson(original.ownershipClaim) === canonicalPortableCardJson(row.ownershipClaim)) {
        row.ownershipClaim = original.ownershipClaim;
      }
    }
  }
  return {
    restoreStatus: "committed",
    crewCustody: uploads ? mergeWildzCrewCustody(session.actorId,[crewCustody,uploads],committed.playState.inventory) : crewCustody,
    surface: input.surface,
    artifactKind: inspection.kind,
    session,
    playState: committed.playState,
    character: committed.character,
    playerContinuity,
    verifiedAssetIds,
    quarantinedAssetIds: [...quarantinedIds].sort(),
    commerceProjection: inspection.kind === "commerce-vault" ? inspection.projection : null
  };
}

import { yieldWildzForeground } from "../performance/wildz-foreground-yield";
import { isVerifiedWildzCardDescendant, sameLivingOrigin } from "./wildz-card-descendant";
import { admitLocallySealedWildsInventory } from "../../features/play/admitted-inventory";
import { playerVaultAppends, readPrivateRestoreSections, readWildzRestoreSections } from "../../features/play/portable-vault-png";
import {
  canonicalPortableCardJson, canonicalHistoryParts,
  portableCardBaseProofAsset,
  verifyAnyWildsCard,
  type PortableCardAsset
} from "../../features/play/portable-card";
import {
  compareLivingCardHistoryHeads,
  currentCreatureHistoryProjection,
  currentRevision,
  livingCardHasIrreversibleMortality,
  verifyLivingCardRetirementAuthority
} from "../../features/play/living-card-proof";
import { isLivingCardAsset, type LivingCardAsset } from "../../features/play/living-card-types";
import type { CreatureHistoryAuthorityVerifier, CreatureRetirementAuthorityVerifier } from "../../features/play/creature-history-types";
import {
  verifyWildsPlayerVaultSteps,
  type WildsPlayerVaultPayload
} from "../../features/play/wilds-player-vault";
import { isWildzPng, splitWildzPngEnvelope } from "./wildz-png-envelope";

export type RestoredReceizVaultFile = {
  fileId: string;
  path: string;
  name: string;
  mimeType: string;
  bytes: Uint8Array;
};

export type WildzCrossPlatformCardExtraction = {
  assets: PortableCardAsset[];
  sourceSchemas: string[];
  unrelatedDomainSchemas: string[];
  player: WildsPlayerVaultPayload | null;
  playerSource: "png" | "portable-snapshot" | "restored-file" | "proof-object" | null;
  /** Only the primary PNG's unique, verified player append can bind its identity. */
  primaryPlayerVaultDigest?: string;
};

export type WildzPortableProofObjectPayload = {
  bytes: Uint8Array;
  mimeType: string;
};

const MAX_PORTABLE_NODES = 10_000;
const MAX_PORTABLE_DEPTH = 12;
const MAX_RESTORED_FILES = 1_000;
const MAX_RESTORED_BYTES = 64 * 1024 * 1024;


function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function schemaOf(value: unknown) {
  const record = asRecord(value);
  return typeof record?.schema === "string" ? record.schema : null;
}

function isWildzSchema(schema: string) {
  return schema.startsWith("receiz.wilds") || schema.startsWith("wildz.");
}

function isCardLike(value: unknown): value is PortableCardAsset {
  const record = asRecord(value);
  const manifest = asRecord(record?.manifest);
  const proof = asRecord(record?.proof);
  const manifestSchema = typeof manifest?.schema === "string" ? manifest.schema : "";
  const proofKind = typeof proof?.kind === "string" ? proof.kind : "";
  return typeof record?.id === "string"
    && (manifestSchema === "receiz.wilds_card_manifest.v1"
      || manifestSchema === "receiz.wilds_living_card_manifest.v2"
      || proofKind === "receiz.wilds_local_seal.v1"
      || proofKind === "receiz.wilds_living_seal.v2");
}

type ExtractionInput = {
  onPlayerSectionsRead?: () => void;
  pngBasis: Uint8Array | null;
  verifiedPortableSnapshot: unknown | null;
  restoredVaultFiles: readonly RestoredReceizVaultFile[];
  proofObjectPayload?: WildzPortableProofObjectPayload | null;
  historyAuthorityVerifier?: CreatureHistoryAuthorityVerifier;
  retirementAuthorityVerifier?: CreatureRetirementAuthorityVerifier;
};

export function extractVerifiedWildzCards(input: ExtractionInput): WildzCrossPlatformCardExtraction {
  const steps = extractCardSteps(input, false);
  let result = steps.next();
  while (!result.done) result = steps.next();
  return result.value;
}

export async function extractVerifiedWildzCardsCooperatively(input: ExtractionInput): Promise<WildzCrossPlatformCardExtraction> {
  return readCardSteps(extractCardSteps(input, true));
}

// Recovery alone may carry untrusted mortality as evidence. Never substitute
// an approving verifier or parse the entire signed document again. If an
// untrusted head cannot be isolated exactly, refuse the whole recovery.
export async function extractWildzRecoveryCards(input: ExtractionInput) {
  return recoveryCards(input);
}

// Already decoded signed player delivery, not a generic file scan. Use the
// same incremental V3 reader for every size and preserve retirement isolation.
// The caller must still check the binding against this exact verified player.
export function readDeliveredPlayerCards(player: WildsPlayerVaultPayload) {
  if (player?.schema !== "receiz.wilds_player_vault.v3") throw Error("wildz_restore_binding_invalid");
  return recoveryCards({pngBasis:null,verifiedPortableSnapshot:null,restoredVaultFiles:[]},player);
}

async function recoveryCards(input:ExtractionInput, delivered?:WildsPlayerVaultPayload) {
  // The base, append and player can carry separate decoded instances of
  // the very same proof. Count distinct heads, never just the creature ID.
  const isolated = new Set<string>();
  const extraction = await readCardSteps(extractCardSteps(input, true, isolated, delivered));
  const quarantinedAssets = isolated.size ? extraction.assets.filter(card => isolated.has(retirementHead(card))) : [];
  if (quarantinedAssets.length !== isolated.size) throw Error("wildz_restore_retirement_authority_untrusted");
  return { extraction, quarantinedAssets };
}

function retirementHead(card: PortableCardAsset) {
  return JSON.stringify([card.id, card.proof.digest]);
}

async function readCardSteps(steps: ReturnType<typeof extractCardSteps>) {
  let start = performance.now();
  for (;;) {
    const result = steps.next();
    if (result.done) return result.value;
    if (performance.now() - start >= 4) {
      await yieldWildzForeground();
      start = performance.now();
    }
  }
}

function* extractCardSteps(input: ExtractionInput, cooperative: boolean, isolated?: Set<string>, delivered?: WildsPlayerVaultPayload): Generator<void, WildzCrossPlatformCardExtraction> {
  if (input.restoredVaultFiles.length > MAX_RESTORED_FILES) throw new Error("wildz_restore_schema_unsupported");
  const restoredBytes = input.restoredVaultFiles.reduce((total, file) => total + file.bytes.byteLength, 0);
  if (restoredBytes > MAX_RESTORED_BYTES) throw new Error("wildz_restore_artifact_too_large");

  const sourceSchemas = new Set<string>();
  const unrelatedDomainSchemas = new Set<string>();
  // Admitted assets are frozen. Compare only actual conflicts, one run of
  // canonical bytes at a time, instead of retaining a second encoded vault.
  function sameCard(left: PortableCardAsset, right: PortableCardAsset) {
    if (left === right) return true;
    const parts = canonicalHistoryParts(right);
    for (const part of canonicalHistoryParts(left)) if (part !== parts.next().value) return false;
    return !!parts.next().done;
  }
  const assetsById = new Map<string, PortableCardAsset>();
  const primaryPngAssetIds = new Set<string>();
  let player: WildsPlayerVaultPayload | null = null;
  let playerSource: WildzCrossPlatformCardExtraction["playerSource"] = null;
  let primaryPlayerVaultDigest: string | undefined;

  const rememberSchema = (schema: string | null) => {
    if (!schema) return;
    (isWildzSchema(schema) ? sourceSchemas : unrelatedDomainSchemas).add(schema);
  };

  const assertRetirementAuthority = (asset: PortableCardAsset) => {
    if (isLivingCardAsset(asset)
      && livingCardHasIrreversibleMortality(asset)
      && !verifyLivingCardRetirementAuthority(asset, input.retirementAuthorityVerifier)) {
      if (!isolated) throw new Error("wildz_restore_retirement_authority_untrusted");
      isolated.add(retirementHead(asset));
    }
  };



  const resolveConflict = (left: PortableCardAsset, right: PortableCardAsset) => {
    if (isVerifiedWildzCardDescendant(left, right, input.historyAuthorityVerifier)) return right;
    if (isVerifiedWildzCardDescendant(right, left, input.historyAuthorityVerifier)) return left;
    if (isLivingCardAsset(left) && isLivingCardAsset(right)
      && sameLivingOrigin(left, right)) {
      const leftRetired = Boolean(currentRevision(left).growth.life?.retired)
        || currentCreatureHistoryProjection(left).condition.life === "dead";
      const rightRetired = Boolean(currentRevision(right).growth.life?.retired)
        || currentCreatureHistoryProjection(right).condition.life === "dead";
      if (leftRetired !== rightRetired) return leftRetired ? left : right;
      if (!left.manifest.history || !right.manifest.history) {
        throw new Error("wildz_restore_duplicate_card_conflict");
      }
      try {
        const winner = compareLivingCardHistoryHeads(left, right, input.historyAuthorityVerifier);
        if (winner === "left") return left;
        if (winner === "right") return right;
        throw new Error("wildz_restore_duplicate_card_conflict");
      } catch {
        throw new Error("wildz_restore_duplicate_card_conflict");
      }
    }
    throw new Error("wildz_restore_duplicate_card_conflict");
  };

  const admit = (asset: PortableCardAsset) => {
    let verified: ReturnType<typeof verifyAnyWildsCard>;
    try {
      verified = verifyAnyWildsCard(asset);
    } catch {
      throw new Error("wildz_restore_card_proof_invalid");
    }
    if (!verified.ok) throw new Error("wildz_restore_card_proof_invalid");
    assertRetirementAuthority(asset);
    admitLocallySealedWildsInventory([asset]);
    const priorAsset = assetsById.get(asset.id);
    if (priorAsset && !sameCard(priorAsset,asset)) {
      const selected = resolveConflict(priorAsset, asset);
      assetsById.set(asset.id, selected);
    }
    if (!priorAsset) {
      assetsById.set(asset.id, asset);
    }
    rememberSchema(schemaOf(asset.manifest));
    rememberSchema(schemaOf(asset.proof));
  };

  const admitBoundAppend = (asset: PortableCardAsset, basesById: Map<string, string>, derived?: PortableCardAsset) => {
    let base: PortableCardAsset;
    try {
      base = derived ?? portableCardBaseProofAsset(asset);
    } catch {
      throw new Error("wildz_restore_card_proof_invalid");
    }
    assertRetirementAuthority(asset);
    if (basesById.get(base.id) !== base.proof.digest) throw new Error("wildz_restore_card_proof_invalid");
    admitLocallySealedWildsInventory([asset]);
    const priorAsset = assetsById.get(asset.id);
    if (priorAsset && !sameCard(priorAsset,asset)) {
      const priorIsVerifiedBase = priorAsset.proof.digest === base.proof.digest
        && sameCard(priorAsset,base);
      const selected = priorIsVerifiedBase ? asset : resolveConflict(priorAsset, asset);
      assetsById.set(asset.id, selected);
      rememberSchema(schemaOf(selected.manifest));
      rememberSchema(schemaOf(selected.proof));
      return;
    }
    assetsById.set(asset.id, asset);
    rememberSchema(schemaOf(asset.manifest));
    rememberSchema(schemaOf(asset.proof));
  };

  function* rememberPlayer(
    candidate: WildsPlayerVaultPayload | null,
    source: Exclude<WildzCrossPlatformCardExtraction["playerSource"], null>
  ) {
    if (!candidate) return;
    try {
      const verified = yield* verifyWildsPlayerVaultSteps(candidate, { admitImportedCards: true, cooperative });
      if (!verified.ok) throw new Error(verified.errors[0]);
      if (player && player !== candidate && canonicalPortableCardJson(player) !== canonicalPortableCardJson(candidate)) throw new Error("wildz_restore_player_digest_invalid");
      for (const asset of candidate.playState.inventory) {
        admit(asset);
        if (cooperative) yield;
      }
    } catch (error) {
      if (error instanceof Error && error.message === "wildz_restore_duplicate_card_conflict") throw error;
      throw new Error("wildz_restore_player_digest_invalid");
    }
    player = candidate;
    if (playerSource === null || (source === "portable-snapshot" && playerSource !== "portable-snapshot")) {
      playerSource = source;
    }
    rememberSchema(candidate.schema);
  };

  function* rememberPlayerAppend(
    candidate: WildsPlayerVaultPayload | null,
    basesById: Map<string, string>,
    bases?: WeakMap<PortableCardAsset, PortableCardAsset>
  ) {
    if (!candidate) return;
    try {
      const verified = yield* verifyWildsPlayerVaultSteps(candidate, { admitImportedCards: true, cooperative });
      if (!verified.ok) throw new Error(verified.errors[0]);
      if (player && player !== candidate && canonicalPortableCardJson(player) !== canonicalPortableCardJson(candidate)) throw new Error("wildz_restore_player_digest_invalid");
      for (const asset of candidate.playState.inventory) {
        const base = bases?.get(asset) ?? portableCardBaseProofAsset(asset);
        if (basesById.get(base.id) === base.proof.digest) {
          admitBoundAppend(asset, basesById, base);
        } else {
          admit(asset);
        }
        if (cooperative) yield;
      }
    } catch (error) {
      if (error instanceof Error && error.message === "wildz_restore_duplicate_card_conflict") throw error;
      throw new Error("wildz_restore_player_digest_invalid");
    }
    player = candidate;
    playerSource = "png";
    rememberSchema(candidate.schema);
  };

  function* inspectPng(bytes: Uint8Array, primary = false) {
    const basesById = new Map<string, string>();
    let sections: ReturnType<typeof readWildzRestoreSections>;
    try {
      sections = primary && input.onPlayerSectionsRead
        ? yield* readPrivateRestoreSections(bytes) : readWildzRestoreSections(bytes);
    } catch {
      throw new Error("wildz_restore_card_proof_invalid");
    }
    if (sections.card) {
      const verified = sections.card;
      rememberSchema(verified.schema);
      if (!verified.ok || !verified.asset) throw new Error("wildz_restore_card_proof_invalid");
      admitLocallySealedWildsInventory([verified.asset]);
      admit(verified.asset);
      basesById.set(verified.asset.id, verified.asset.proof.digest);
      if (primary) primaryPngAssetIds.add(verified.asset.id);
    }

    const verified = sections.vault;
    if (primary && verified.ok && verified.vaultDigest && playerVaultAppends(sections.appends).length === 1)
      input.onPlayerSectionsRead?.();
    const vaultDigest = verified.vaultDigest;
    // Standalone cards carry no vault section. Every other error is fatal.
    if (verified.ok || verified.errors[0] !== "wilds_vault_proof_missing") {
      if (!verified.ok) {
        if (verified.errors.some((error) => error.includes("duplicate_card_conflict"))) {
          throw new Error("wildz_restore_duplicate_card_conflict");
        }
        if (verified.errors.some((error) => error.includes("player:"))) {
          throw new Error("wildz_restore_player_digest_invalid");
        }
        throw new Error("wildz_restore_card_proof_invalid");
      }
      rememberSchema(verified.schema ?? null);
      admitLocallySealedWildsInventory(verified.assets);
      for (const asset of verified.assets) {
        admit(asset);
        basesById.set(asset.id, asset.proof.digest);
        if (primary) primaryPngAssetIds.add(asset.id);
        if (cooperative) yield;
      }
      yield* rememberPlayer(verified.player, "png");
    }

    try {
      // A signed game has one player append. Its separate creature
      // revisions are still checked below, and cannot count as players.
      const singlePlayer = primary && playerVaultAppends(sections.appends).length === 1;
      for (const append of sections.appends) {
        rememberSchema(append.schema);
        if (append.kind === "player-vault") {
          if (!vaultDigest || append.base.vaultDigest !== vaultDigest) {
            throw new Error("wildz_restore_card_proof_invalid");
          }
          yield* rememberPlayerAppend(append.player, basesById, sections.bases);
          if (singlePlayer) primaryPlayerVaultDigest = vaultDigest;
          continue;
        }
        if (basesById.get(append.base.assetId) !== append.base.proofDigest) {
          throw new Error("wildz_restore_card_proof_invalid");
        }
        admitBoundAppend(append.asset, basesById, sections.bases?.get(append.asset));
      }
    } catch (error) {
      if (error instanceof Error && (
        error.message === "wildz_restore_card_proof_invalid"
        || error.message === "wildz_restore_duplicate_card_conflict"
        || error.message === "wildz_restore_player_digest_invalid"
        || error.message === "wildz_restore_retirement_authority_untrusted"
      )) throw error;
      throw new Error("wildz_restore_card_proof_invalid");
    }
  };

  const seen = new WeakSet<object>();
  let visitedNodes = 0;
  function* traverse(
    value: unknown,
    depth: number,
    source: "portable-snapshot" | "restored-file" | "proof-object"
  ) {
    // A verified Receiz account carries every app's history, not just a Wildz
    // Vault. Its byte bound applies to the complete signed snapshot; unrelated
    // account history must not exhaust the smaller generic Vault scan budget.
    // Iterator frames keep both deep and wide account scans off the call stack.
    const frames: Array<{ values: Iterator<unknown>; depth: number }> = [{ values: [value].values(), depth }];
    while (frames.length) {
      const frame = frames[frames.length - 1]!;
      const next = frame.values.next();
      if (next.done) { frames.pop(); continue; }
      const candidate = next.value;
      if (!candidate || typeof candidate !== "object") continue;
      if (source !== "portable-snapshot") {
        visitedNodes += 1;
        if (visitedNodes > MAX_PORTABLE_NODES || frame.depth > MAX_PORTABLE_DEPTH) {
          throw new Error("wildz_restore_schema_unsupported");
        }
      }
      if (schemaOf(candidate) === "receiz.wilds_player_vault.v3") {
        yield* rememberPlayer(candidate as WildsPlayerVaultPayload, source);
        continue;
      }
      if (isCardLike(candidate)) {
        admit(candidate);
        continue;
      }
      if (seen.has(candidate)) throw new Error("wildz_restore_schema_unsupported");
      seen.add(candidate);
      rememberSchema(schemaOf(candidate));
      frames.push({ values: (Array.isArray(candidate) ? candidate : Object.values(candidate)).values(), depth: frame.depth + 1 });
    }
  };

  if (delivered) yield* rememberPlayer(delivered,"portable-snapshot");
  if (input.pngBasis) yield* inspectPng(input.pngBasis, true);
  if (input.verifiedPortableSnapshot !== null) {
    if (new TextEncoder().encode(JSON.stringify(input.verifiedPortableSnapshot)).byteLength > MAX_RESTORED_BYTES) {
      throw new Error("wildz_restore_artifact_too_large");
    }
    yield* traverse(input.verifiedPortableSnapshot, 0, "portable-snapshot");
  }
  if (input.proofObjectPayload) {
    if (isWildzPng(input.proofObjectPayload.bytes)) {
      yield* inspectPng(splitWildzPngEnvelope(input.proofObjectPayload.bytes).pngBasis);
    } else if (input.proofObjectPayload.mimeType === "application/json"
      || input.proofObjectPayload.mimeType.endsWith("+json")) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(input.proofObjectPayload.bytes)) as unknown;
      } catch {
        throw new Error("wildz_restore_schema_unsupported");
      }
      yield* traverse(parsed, 0, "proof-object");
    } else {
      throw new Error("wildz_restore_schema_unsupported");
    }
  }
  for (const file of input.restoredVaultFiles) {
    if (isWildzPng(file.bytes)) {
      yield* inspectPng(splitWildzPngEnvelope(file.bytes).pngBasis);
      continue;
    }
    if (file.mimeType === "application/json" || file.name.toLowerCase().endsWith(".json") || file.path.toLowerCase().endsWith(".json")) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(file.bytes)) as unknown;
      } catch {
        throw new Error("wildz_restore_schema_unsupported");
      }
      yield* traverse(parsed, 0, "restored-file");
    }
  }

  return {
    assets: [...assetsById.values()]
      .filter((asset) => !primaryPngAssetIds.size || primaryPngAssetIds.has(asset.id))
      .sort((left, right) => left.id.localeCompare(right.id)),
    sourceSchemas: [...sourceSchemas].sort(),
    unrelatedDomainSchemas: [...unrelatedDomainSchemas].sort(),
    player,
    playerSource,
    ...(primaryPlayerVaultDigest && { primaryPlayerVaultDigest })
  };
}

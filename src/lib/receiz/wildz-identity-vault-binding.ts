import { readReceizIdentityArtifact, serializeReceizIdentityArtifact, RECEIZ_IDENTITY_RECORD_KEY_CHUNK_KEY, type ReceizKeyFile } from "@receiz/sdk";
import {
  withPreparedPortableVaultPng,
  withWildzPngPayloadChunk,
  readWildzPngPayloadChunks,
  type PreparedPortableVaultPng,
  readVerifiedWildzPlayerVaultSections
} from "../../features/play/portable-vault-png";
import { appendWildzIdentityBindingTrailer, createWildzIdentityBinding, readWildzIdentityBindingFromEnvelope, requireWildzPlayerBinding } from "./wildz-identity-binding";
async function withIdentityNamespace(bytes: Uint8Array, keyFile: ReceizKeyFile) {
  const existing = readWildzPngPayloadChunks(bytes, RECEIZ_IDENTITY_RECORD_KEY_CHUNK_KEY);
  if (existing.length > 0) {
    if (existing.length !== 1 || serializeReceizIdentityArtifact(await readReceizIdentityArtifact(bytes)) !== serializeReceizIdentityArtifact(keyFile))
      throw new Error("wildz_card_identity_namespace_conflict");
    return bytes;
  }
  return withWildzPngPayloadChunk(bytes, RECEIZ_IDENTITY_RECORD_KEY_CHUNK_KEY, serializeReceizIdentityArtifact(keyFile));
}

export function wildzIdentityKeyNeedsPassphrase(keyFile: ReceizKeyFile) {
  return !keyFile.crypto.privateKeyPkcs8B64u
    && keyFile.crypto.privateKeyPkcs8CiphertextB64u.length > 0;
}

export async function createWildzIdentityBoundPlayerVault(input: {
  keyFile: ReceizKeyFile;
  passphrase?: string;
  vaultBytes: Uint8Array;
}) {
  let proof: ReturnType<typeof readVerifiedWildzPlayerVaultSections>;
  try {
    proof = readVerifiedWildzPlayerVaultSections(input.vaultBytes);
  } catch {
    throw new Error("wildz_vault_export_proof_invalid");
  }
  if (wildzIdentityKeyNeedsPassphrase(input.keyFile) && !input.passphrase) {
    throw new Error("wildz_identity_passphrase_required");
  }
  const withIdentity = await withIdentityNamespace(input.vaultBytes, input.keyFile);
  const binding = await createWildzIdentityBinding({
    keyFile: input.keyFile,
    playerId: proof.player.playerId,
    vaultDigest: proof.vaultDigest,
    playerPayloadDigest: proof.player.payloadDigest,
    ...(input.passphrase !== undefined ? { passphrase: input.passphrase } : {})
  });
  return appendWildzIdentityBindingTrailer(withIdentity, binding);
}

/** The writer already validated these inputs and retains exact-byte custody.
 * Imported/restored bytes must use createWildzIdentityBoundPlayerVault above. */
export function createWildzIdentityBoundPreparedVault(input: {
  keyFile: ReceizKeyFile; passphrase?: string; prepared: PreparedPortableVaultPng;
}) {
  return withPreparedPortableVaultPng(input.prepared, async contents => {
    if (wildzIdentityKeyNeedsPassphrase(input.keyFile) && !input.passphrase) throw new Error("wildz_identity_passphrase_required");
    const binding = await createWildzIdentityBinding({ keyFile: input.keyFile,
      playerId: contents.playerId, vaultDigest: contents.vaultDigest, playerPayloadDigest: contents.playerPayloadDigest,
      ...(input.passphrase !== undefined ? { passphrase: input.passphrase } : {}) });
    const bytes = appendWildzIdentityBindingTrailer(await withIdentityNamespace(contents.bytes, input.keyFile), binding);
    // Verify the serialized identity and signature while the single-use writer
    // still holds the exact verified sources. Never take these values from a
    // caller or use this path to open an imported record.
    await requireWildzPlayerBinding(await readReceizIdentityArtifact(bytes), {
      vaultDigest: contents.vaultDigest,
      player: { playerId: contents.playerId, payloadDigest: contents.playerPayloadDigest }
    }, readWildzIdentityBindingFromEnvelope(bytes));
    return bytes;
  });
}

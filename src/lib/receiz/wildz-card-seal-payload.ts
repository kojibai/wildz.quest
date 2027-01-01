import { wildzDocumentDigest } from "./wildz-document-digest";
import { receizBase64UrlDecode, receizBase64UrlEncode, sha256ReceizBytes, readReceizIdentityArtifact, serializeReceizIdentityArtifact, RECEIZ_IDENTITY_RECORD_KEY_CHUNK_KEY } from "@receiz/sdk";
import { readWildzPngPayloadChunks, readWildzPngPayloadGroups, withWildzPngPayloadChunks } from "../../features/play/portable-vault-png";
import { inspectWildzPngProof, splitWildzPngEnvelope } from "./wildz-png-envelope";

const KEY = "wildz.identity-envelope.v1";

export function hasWildzCardSealPayload(bytes: Uint8Array) {
  const { end } = inspectWildzPngProof(bytes);
  return readWildzPngPayloadChunks(bytes.subarray(0, end), KEY).length > 0;
}

/** Run before Record -> Seal: PNG canonicalization does not bind trailing bytes. */
export async function packWildzCardSealPayload(bytes: Uint8Array) {
  const { pngBasis, trailer } = splitWildzPngEnvelope(bytes);
  const groups = readWildzPngPayloadGroups(pngBasis, [KEY, RECEIZ_IDENTITY_RECORD_KEY_CHUNK_KEY]);
  if (groups[0]!.length) throw new Error("wildz_card_payload_already_packed");
  if (!trailer.length) return bytes;
  // Expose the same identity through the SDK's standard PNG namespace so other
  // Receiz applications can read the verified payload without Wildz decoding.
  const identity = await readReceizIdentityArtifact(bytes);
  const identityChunks = groups[1]!;
  if (identityChunks.length > 0 && (identityChunks.length !== 1
    || serializeReceizIdentityArtifact(await readReceizIdentityArtifact(pngBasis)) !== serializeReceizIdentityArtifact(identity)))
    throw new Error("wildz_card_identity_namespace_conflict");
  const addedIdentityChunk = identityChunks.length === 0;
  const changes: [string, string][] = [];
  if (addedIdentityChunk) changes.push([RECEIZ_IDENTITY_RECORD_KEY_CHUNK_KEY, serializeReceizIdentityArtifact(identity)]);
  changes.push([KEY, JSON.stringify({
    schema: KEY, sha256: await sha256ReceizBytes(bytes), trailer: receizBase64UrlEncode(trailer), addedIdentityChunk
  })]);
  return withWildzPngPayloadChunks(pngBasis, changes);
}

/** Domain decoding only; callers must verify the enclosing artifact first on import. */
export async function unpackWildzCardSealPayload(bytes: Uint8Array, consume?: (digest: string) => void) {
  // Borrow only for the synchronous parse. The result owns its bytes
  // before the binding check yields, even if the caller reuses the input.
  const { end } = inspectWildzPngProof(bytes);
  const rows = readWildzPngPayloadChunks(bytes.subarray(0, end), KEY);
  if (!rows.length) return bytes;
  if (end !== bytes.length) throw new Error("wildz_card_payload_unbound_trailer");
  if (rows.length !== 1) throw new Error("wildz_card_payload_ambiguous");
  const row = JSON.parse(rows[0]!) as Record<string, unknown>;
  if (!row || row.schema !== KEY || typeof row.trailer !== "string"
    || row.trailer.length > 64 * 1024 * 1024 || typeof row.sha256 !== "string"
    || !/^[a-f0-9]{64}$/.test(row.sha256)) throw new Error("wildz_card_payload_invalid");
  const remove: [string, null][] = [[KEY, null]];
  if (row.addedIdentityChunk === true) remove.push([RECEIZ_IDENTITY_RECORD_KEY_CHUNK_KEY, null]);
  const restored = withWildzPngPayloadChunks(bytes, remove, receizBase64UrlDecode(row.trailer), Boolean(consume));
  if (await wildzDocumentDigest(restored) !== row.sha256) throw new Error("wildz_card_payload_binding_invalid");
  consume?.(row.sha256);
  return restored;
}

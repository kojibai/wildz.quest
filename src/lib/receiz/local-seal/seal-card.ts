import type {WildzGameImageKind} from '../wildz-game-image-export';
import {readCreationImage,verifyCreationImageAssets} from '../../../features/play/creation/image';
import { sha256ReceizBytes, readReceizIdentityArtifact } from "@receiz/sdk";
import type { createReceizOfflineSealer } from "@receiz/sdk/offline";
import { requireWildzIdentityBindingFromEnvelope } from "../wildz-identity-binding";
import { readWildsMapFromPng } from "../../../features/play/wilds-map-image";
import { requireVerifiedWildzPng } from "../wildz-proof-object-export";
import { inspectWildzPngProof } from "../wildz-png-envelope";
import { sameWildzPlayerCoordinate } from "../wildz-player-coordinate";
import { packWildzCardSealPayload } from "../wildz-card-seal-payload";
import { openWildzSealedCard } from "../wildz-sealed-card";

type SdkSeal = ReturnType<typeof createReceizOfflineSealer>["seal"];
export type WildzCardSealResult = Pick<Awaited<ReturnType<SdkSeal>>, "artifactBytes" | "filename" | "mimeType">;

export async function openCanonicalWildzCard(bytes: Uint8Array, filename = "wildz-card.png") {
  const admitted = await openWildzSealedCard({ bytes, name: filename, mimeType: "image/png" });
  return { admitted, payload: admitted.payloadBytes };
}

/** The SDK seals the complete payload; game identity and proof validation stay
 * independent of the signing device. Existing enclosing proofs are never resealed. */
export async function sealWildzCardLocally(input: {
  payload: Uint8Array | Blob;
  filename: string;
  sealer: { seal(input: Parameters<SdkSeal>[0]): Promise<WildzCardSealResult> };
  kind?: WildzGameImageKind;
  mapOwner?: string | (() => Promise<string | undefined>);
}) {
  // Blob.arrayBuffer already returns a private snapshot. Copy caller-owned
  // views before any await and retain the original for the final byte check.
  const { kind, mapOwner, sealer, filename } = input;
  const payload = input.payload instanceof Blob
    ? new Uint8Array(await input.payload.arrayBuffer()) : input.payload.slice();
  const { hasProof, end } = inspectWildzPngProof(payload);
  if (hasProof) throw new Error("wildz_existing_proof_must_be_reused_or_transitioned");
  if (kind === "creation") {
    const owner = typeof mapOwner === "function" ? await mapOwner() : mapOwner;
    const creation = readCreationImage(payload.subarray(0, end));
    if (!owner || !sameWildzPlayerCoordinate(creation.checkpoint.instances[0]!.ownerId, owner))
      throw new Error("wildz_proof_object_owner_mismatch");
    if (!await verifyCreationImageAssets(creation)) throw new Error("wildz_proof_object_creation_assets_invalid");
    if (end < payload.length) {
      const binding = await requireWildzIdentityBindingFromEnvelope(payload);
      if (!sameWildzPlayerCoordinate(binding.playerId, owner)) throw new Error("wildz_proof_object_owner_mismatch");
    }
  } else if (kind === "journal") {
    const { readJournalPng } = await import("../../../features/play/wilds-journal-book");
    const book = readJournalPng(payload);
    const owner = typeof mapOwner === "function" ? await mapOwner() : mapOwner;
    if (!owner || !sameWildzPlayerCoordinate(book.author, owner)) throw Error("wildz_proof_object_owner_mismatch");
  } else if (kind === "map") {
    readWildsMapFromPng(payload);
  } else if (kind === "identity") {
    await readReceizIdentityArtifact(payload);
  } else if (end < payload.length) {
    await requireWildzIdentityBindingFromEnvelope(payload);
  } else {
    const owner = typeof mapOwner === "function" ? await mapOwner() : mapOwner;
    const playerId = requireVerifiedWildzPng(kind ?? "card", payload);
    if (!owner || !sameWildzPlayerCoordinate(playerId, owner))
      throw new Error("wildz_proof_object_owner_mismatch");
  }
  const packed = await packWildzCardSealPayload(payload);
  const expectedDigest = await sha256ReceizBytes(packed);
  const result = await sealer.seal({ bytes: packed, filename, mimeType: "image/png" });
  const opened = await openWildzSealedCard({ bytes: result.artifactBytes, mimeType: result.mimeType });
  if (opened.payloadSha256 !== expectedDigest || opened.payloadBytes.length !== payload.length
    || !opened.payloadBytes.every((byte, index) => byte === payload[index]))
    throw new Error("wildz_card_payload_binding_invalid");
  const bytes = result.artifactBytes.buffer instanceof ArrayBuffer
    ? new Uint8Array(result.artifactBytes.buffer, result.artifactBytes.byteOffset, result.artifactBytes.byteLength)
    : new Uint8Array(result.artifactBytes);
  return { bytes, filename: result.filename, mimeType: result.mimeType };
}

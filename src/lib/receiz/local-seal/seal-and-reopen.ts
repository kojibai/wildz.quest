import { sha256ReceizBytes } from "@receiz/sdk";
import type { createReceizOfflineSealer } from "@receiz/sdk/offline";
import { packWildzCardSealPayload } from "../wildz-card-seal-payload";
import { openWildzSealedCard } from "../wildz-sealed-card";

type SdkSeal = ReturnType<typeof createReceizOfflineSealer>["seal"];
export type WildzCardSealResult = Pick<Awaited<ReturnType<SdkSeal>>, "artifactBytes" | "filename" | "mimeType">;

export type CardSealer = { seal(input: Parameters<SdkSeal>[0]): Promise<WildzCardSealResult> };

export async function sealAndReopen(payload: Uint8Array, filename: string, sealer: CardSealer) {
  const packed = await packWildzCardSealPayload(payload);
  const expectedDigest = await sha256ReceizBytes(packed);
  const result = await sealer.seal({ bytes: packed, filename, mimeType: "image/png" });
  const opened = await openWildzSealedCard({ bytes: result.artifactBytes, mimeType: result.mimeType });
  if (opened.payloadSha256 !== expectedDigest || opened.payloadBytes.length !== payload.length)
    throw new Error("wildz_card_payload_binding_invalid");
  // Keep the exact comparison without invoking a callback per byte of a Vault.
  for (let i = 0; i < payload.length; i++) {
    if (opened.payloadBytes[i] !== payload[i]) throw new Error("wildz_card_payload_binding_invalid");
  }
  const bytes = result.artifactBytes.buffer instanceof ArrayBuffer
    ? new Uint8Array(result.artifactBytes.buffer, result.artifactBytes.byteOffset, result.artifactBytes.byteLength)
    : new Uint8Array(result.artifactBytes);
  return { bytes, filename: result.filename, mimeType: result.mimeType };
}

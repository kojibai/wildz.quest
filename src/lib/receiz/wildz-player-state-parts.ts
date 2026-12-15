import { sha256ReceizBytes, type JsonObject } from "@receiz/sdk";
import type { createReceizCommerceAdapter } from "./adapter";
import { openWildsRoamingTransport, sealWildsRoamingTransport } from "./wilds-roaming-transport-integrity";
import { parseSignedWildzPlayerStatePublication, type WildzPlayerStatePublication } from "./wildz-player-state-signing";

// The SDK signs the entire feed, including a second representation in the
// challenge. 300k base64url characters seal to ~400k and publish at ~1.74 MB.
export const PLAYER_STATE_PART_CHARS = 300_000;
// Keep the public inflation budget. Only authenticated proof sessions and
// the matching sealed reader need room for long, highly compressible histories.
export const PLAYER_STATE_PUBLIC_BYTES = 8 * 1024 * 1024;
export const PLAYER_STATE_MAX_BYTES = 32 * 1024 * 1024;
const MAX_PARTS = 40;
const purpose = (owner: string) => "wildz.player-state-part.v1:" + owner;
const digest = (text: string) => sha256ReceizBytes(new TextEncoder().encode(text));
type Adapter = ReturnType<typeof createReceizCommerceAdapter>;

export async function preparePlayerStateParts(compressed: string, sourceUrl: string, owner: string) {
  if (compressed.length > (MAX_PARTS + 1) * PLAYER_STATE_PART_CHARS) throw Error("wildz_player_state_too_large");
  const parts: WildzPlayerStatePublication[] = [];
  for (let offset = PLAYER_STATE_PART_CHARS; offset < compressed.length; offset += PLAYER_STATE_PART_CHARS) {
    const bytes = compressed.slice(offset, offset + PLAYER_STATE_PART_CHARS);
    const part = await digest(bytes);
    const envelope = sealWildsRoamingTransport({ bytes }, purpose(owner)) as JsonObject;
    parts.push({ sourceUrl: sourceUrl + "/parts/" + part, merchantReceizId: owner, part, envelope });
  }
  return parts;
}

async function openPart(value: unknown, owner: string, part: string) {
  const { bytes } = openWildsRoamingTransport<{bytes: string}>(value, purpose(owner));
  if (typeof bytes !== "string" || bytes.length > PLAYER_STATE_PART_CHARS || await digest(bytes) !== part)
    throw Error("wildz_player_state_part_invalid");
  return bytes;
}

export async function publishPlayerStatePart(adapter: Adapter, sourceUrl: string, owner: string, keyId: string, part: string, value: unknown) {
  if (!/^[a-f0-9]{64}$/.test(part)) throw Error("wildz_player_state_part_invalid");
  const signed = parseSignedWildzPlayerStatePublication(value, sourceUrl + "/parts/" + part, owner, keyId);
  await openPart(signed.storeStateRecord, owner, part);
  const result = await adapter.client.publicStore.publishSigned(signed, { idempotencyKey: "wildz:player-part:" + owner + ":" + part });
  if (!result?.ok) throw Error("wildz_player_state_sync_pending");
}

export async function readPlayerStateParts(adapter: Adapter, sourceUrl: string, owner: string, parts: string[]) {
  if (!Array.isArray(parts) || parts.length > MAX_PARTS || parts.some(part => typeof part !== "string" || !/^[a-f0-9]{64}$/.test(part)))
    throw Error("wildz_player_state_part_invalid");
  const result: string[] = [];
  for (let i = 0; i < parts.length; i += 3) {
    result.push(...await Promise.all(parts.slice(i, i + 3).map(async part => {
      const record = await adapter.readAppStateByUrl(sourceUrl + "/parts/" + part);
      if (!record?.record?.data) throw Error("wildz_player_state_part_unavailable");
      return openPart(record.record.data, owner, part);
    })));
  }
  return result.join("");
}

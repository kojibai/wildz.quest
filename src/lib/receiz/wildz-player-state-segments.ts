import { gunzipSync, gzipSync } from "node:zlib";
import { vaultSegmentMembership } from "../../features/play/vault-source-blocks";
import { digestReceizCompositeCanonical } from "@receiz/sdk";
import { PLAYER_SEGMENT_CHARS, playerStateRuns } from "../performance/wildz-player-state-transport";
import { preparePlayerStateParts, readPlayerStateParts } from "./wildz-player-state-parts";
import { openWildsRoamingTransport, sealWildsRoamingTransport } from "./wilds-roaming-transport-integrity";
import type { WildzPlayerStatePublication } from "./wildz-player-state-signing";

type Signer = { playerId: string; keyId: string };
type Adapter = Parameters<typeof readPlayerStateParts>[0];
const invalid = () => Error("wildz_player_state_segment_invalid");
const purpose = (signer: Signer, index: number) =>
  JSON.stringify(["wildz.player-state-segment.v1", signer.playerId, signer.keyId, index]);

// The client can return only the exact ordered transport references prepared
// for its own identity. These confer no admission or custody.
export async function prepareUploadRun(text: unknown, index: unknown, url: string, signer: Signer) {
  if (typeof text !== "string" || !text.length || text.length > PLAYER_SEGMENT_CHARS
    || typeof index !== "number" || !Number.isSafeInteger(index) || index < 0) throw invalid();
  const parts = await preparePlayerStateParts(gzipSync(text).toString("base64url"), url, signer.playerId, true);
  const ids = parts.map(p => p.part!);
  return { parts, segment: sealWildsRoamingTransport(ids, purpose(signer, index)) };
}

export function uploadGroups(segments: unknown, signer: Signer) {
  if (!Array.isArray(segments) || !segments.length) throw invalid();
  return segments.map((sealed, i) => openWildsRoamingTransport<string[]>(sealed, purpose(signer, i)));
}

// The same ordered child digests back both SDK projections. The enclosing
// signed publication still binds the exact player, membership and order.
export function playerGroupIndex(groups: string[][], kaiUPulse: number) {
  const {merkle,fibonacci} = vaultSegmentMembership(groups.map(ids => digestReceizCompositeCanonical(ids)));
  return { root: merkle.root, kaiUPulse, fibonacci };
}

export async function prepareMergedRuns(text: string, url: string, signer: Signer, held: string[][]) {
  const groups: string[][] = [];
  const pending = new Map<string, WildzPlayerStatePublication>();
  const present = new Set(held.flat());
  for (const run of playerStateRuns(text)) {
    const parts = await preparePlayerStateParts(gzipSync(run).toString("base64url"), url, signer.playerId, true);
    groups.push(parts.map(p => p.part!));
    for (const part of parts) if (!present.has(part.part!)) pending.set(part.part!, part);
  }
  return { groups, parts: [...pending.values()] };
}

export async function readPlayerRunPayload(adapter: Adapter, url: string, owner: string, groups: string[][]) {
  let json = "";
  let previous = "";
  let ids = "";
  for (const group of groups) {
    const key = JSON.stringify(group);
    if (key !== ids) {
      const packed = await readPlayerStateParts(adapter, url, owner, group);
      const bytes = gunzipSync(Buffer.from(packed, "base64url"), { maxOutputLength: PLAYER_SEGMENT_CHARS * 3 });
      previous = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
      if (!previous.length || previous.length > PLAYER_SEGMENT_CHARS) throw invalid();
      ids = key;
    }
    json += previous;
  }
  try { return JSON.parse(json); } catch { throw invalid(); }
}

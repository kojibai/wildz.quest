import type { StagePlayerRun } from "./wildz-player-runs";
import type { WildzPlayerStateRecord } from "../receiz/wildz-player-state-sync";

export type WildzPlayerStateReceipt = Pick<WildzPlayerStateRecord, "playerId" | "sourceDigest" | "revision">;
export type WildzPlayerStateResponseBody = { ok: true; record: WildzPlayerStateRecord | null } | { ok: true; receipt: WildzPlayerStateReceipt };

export function projectWildzPlayerStateResponse(record: WildzPlayerStateRecord | null, options: {
  compact?: boolean;
  receiptOnly?: boolean;
  incomingDigest?: string;
  ifNoneMatch?: string | null;
} = {}): { status: 200 | 304; etag?: string; body: WildzPlayerStateResponseBody | null } {
  const etag = record ? `"${record.sourceDigest}"` : undefined;
  if (etag && options.ifNoneMatch === etag) return { status: 304, etag, body: null };
  if (record && (options.receiptOnly || (options.compact && options.incomingDigest === record.sourceDigest))) {
    const { playerId, sourceDigest, revision } = record;
    return { status: 200, etag, body: { ok: true, receipt: { playerId, sourceDigest, revision } } };
  }
  return { status: 200, etag, body: { ok: true, record } };
}

// This is a transport encoding of the complete worker output. The SDK sees
// the same JSON and signs the same feed, regardless of the upload encoding.
export async function playerStateUpload(payload: string) {
  if (payload.length < 256 * 1024) return { body: payload, contentType: "application/json" };
  const blob = new Blob([payload]);
  if (typeof CompressionStream !== "undefined") {
    const stream = blob.stream().pipeThrough(new CompressionStream("gzip"));
    return { body: await new Response(stream).blob(), contentType: "application/gzip" };
  }
  const { gzipSync } = await import("fflate");
  return { body: new Blob([gzipSync(new Uint8Array(await blob.arrayBuffer())).slice()]), contentType: "application/gzip" };
}

// UTF-16 runs keep the JSON wrapper below the request budget even for
// uncompressible data. Never split a Unicode pair across encoding calls.
export const PLAYER_SEGMENT_CHARS = 1024 * 1024;
export function* playerStateRuns(text: string) {
  for (let start = 0; start < text.length;) {
    let end = Math.min(text.length, start + PLAYER_SEGMENT_CHARS);
    if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1]!)) end--;
    yield text.slice(start, end);
    start = end;
  }
}

type Publication = import("../receiz/wildz-player-state-signing").WildzPlayerStatePublication;

// Retain only identifiers between requests. No part response can acknowledge
// the player save, and changing owner cancels every remaining submission.
export async function submitWildzPlayerState(source: string | ((stage: StagePlayerRun) => Promise<string | null>), submit: (payload: string) => Promise<Response | null>,
  sign: (entry: Publication) => Promise<string | null>, current: () => boolean) {
  const sent = new Set<string>();
  const sendSigned = async (publication: Publication) => {
    if (!current()) return null;
    const signed = await sign(publication);
    return signed && current() ? submit(signed) : null;
  };
  const publish = async (parts: Publication[]) => {
    const unique = new Map<string, Publication>();
    for (const part of parts) {
      if (!part.part) return false;
      if (!sent.has(part.part)) unique.set(part.part, part);
    }
    const pending = [...unique.values()];
    for (let i = 0; i < pending.length; i += 2) {
      const results = await Promise.all(pending.slice(i, i + 2).map(async part => {
        const response = await sendSigned(part);
        if (!response?.ok || (await response.json()).part !== part.part) return false;
        sent.add(part.part!);
        return true;
      }));
      if (!results.every(Boolean)) return false;
    }
    return true;
  };
  let interrupted: Response | null = null;
  const stage: StagePlayerRun = async (run,index) => {
    if (!current()) return null;
    const prepared = await submit(JSON.stringify({run,index}));
    if (prepared?.status !== 202) {
      interrupted = prepared && !prepared.ok ? prepared : null;
      return null;
    }
    const {parts,segment} = await prepared.json();
    if (!segment || !Array.isArray(parts) || !parts.length || !await publish(parts) || !current()) return null;
    return segment;
  };
  let body: string | null;
  try { body = typeof source === "string" ? source : await source(stage); }
  catch (error) {
    if (interrupted) return interrupted;
    throw error;
  }
  if (!body || !current()) return null;
  // Keep highly compressible saves on the fast single request path.
  const segmented = body.length > 32 * PLAYER_SEGMENT_CHARS
    || (body.length > 8 * PLAYER_SEGMENT_CHARS && new Blob([body]).size > 32 * PLAYER_SEGMENT_CHARS);
  let response = segmented ? null : await submit(body);
  if (segmented || response?.status === 413) {
    const segments: unknown[] = [];
    for (const run of playerStateRuns(body)) {
      const segment = await stage(run,segments.length);
      if (!segment) return interrupted;
      segments.push(segment);
    }
    if (!current()) return null;
    response = await submit(JSON.stringify({ segments }));
  }
  if (response?.status !== 202) return response;
  const { publication, parts = [] } = await response.json();
  if (!publication || !await publish(parts)) return null;
  return sendSigned(publication);
}

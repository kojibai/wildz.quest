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

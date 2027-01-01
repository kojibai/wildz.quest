import { pngCrc32 as crc32 } from "../png-crc32";
const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

function uint32(bytes: Uint8Array, offset: number) {
  return (((bytes[offset]! << 24) | (bytes[offset + 1]! << 16) | (bytes[offset + 2]! << 8) | bytes[offset + 3]!) >>> 0);
}

export function isWildzPng(bytes: Uint8Array) {
  return bytes.byteLength >= PNG_SIGNATURE.byteLength
    && PNG_SIGNATURE.every((byte, index) => bytes[index] === byte);
}

type PngChunkLocation = { type: string; start: number; end: number; keyword: string | null };
const chunkTypeDecoder = new TextDecoder("ascii", { fatal: true });
const keywordDecoder = new TextDecoder();

function inspectEnvelope(bytes: Uint8Array, visit?: (chunk: PngChunkLocation) => void) {
  if (!isWildzPng(bytes)) throw new Error("png_signature_invalid");
  let offset = PNG_SIGNATURE.byteLength;
  let sawHeader = false;
  let sawImageData = false;
  let endedAt = -1;
  while (offset < bytes.byteLength) {
    if (offset + 12 > bytes.byteLength) throw new Error("png_chunk_truncated");
    const length = uint32(bytes, offset);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    const chunkEnd = dataEnd + 4;
    if (dataEnd < dataStart || chunkEnd > bytes.byteLength) throw new Error("png_chunk_truncated");
    const typeBytes = bytes.subarray(offset + 4, offset + 8);
    const type = chunkTypeDecoder.decode(typeBytes);
    if (!/^[A-Za-z]{4}$/.test(type)) throw new Error("png_chunk_type_invalid");
    const data = bytes.subarray(dataStart, dataEnd);
    if (crc32(typeBytes, data) !== uint32(bytes, dataEnd)) {
      throw new Error(`png_crc_invalid:${type}`);
    }
    if (type === "IHDR") sawHeader = true;
    if (type === "IDAT") sawImageData = true;
    if (visit) {
      const zero = type === "tEXt" || type === "iTXt" || type === "zTXt" ? data.indexOf(0) : -1;
      visit({ type, start: offset, end: chunkEnd, keyword: zero < 0 ? null : keywordDecoder.decode(data.subarray(0, zero)) });
    }
    offset = chunkEnd;
    if (type === "IEND") {
      if (length !== 0) throw new Error("png_end_invalid");
      endedAt = chunkEnd;
      break;
    }
  }
  if (endedAt < 0) throw new Error("png_end_invalid");
  if (!sawHeader || !sawImageData) throw new Error("png_critical_chunks_missing");
  return endedAt;
}

// Binding reads need only the trailer. Validate every chunk with the same
// parser without copying the entire inventory into a discarded PNG basis.
export function readWildzPngTrailer(bytes: Uint8Array) {
  return bytes.slice(inspectEnvelope(bytes));
}

export function splitWildzPngEnvelope(bytes: Uint8Array): { pngBasis: Uint8Array; trailer: Uint8Array } {
  const endedAt = inspectEnvelope(bytes);
  return { pngBasis: bytes.slice(0, endedAt), trailer: bytes.slice(endedAt) };
}

/** Lossless transport inspection. This never establishes proof authority. */
export function wildzPngTextChunks(bytes: Uint8Array) {
  const chunks: PngChunkLocation[] = [];
  const end = inspectEnvelope(bytes, chunk => chunks.push(chunk));
  return { pngBasis: bytes.slice(0, end), trailer: bytes.slice(end), chunks };
}

export const WILDZ_IDENTITY_ENVELOPE = "wildz.identity-envelope.v1";
export const WILDZ_EMBEDDED_PROOF = "rzPo";

// Routing metadata only. Complete CRC and framing validation precede any
// use of these offsets. The SDK still receives the actual artifact.
export function inspectWildzPngProof(bytes: Uint8Array) {
  let hasProof = false, packed = false, duplicate = false;
  let embedded: { start: number; end: number } | undefined;
  const end = inspectEnvelope(bytes, chunk => {
    if (chunk.keyword === "receiz.proof_bundle") hasProof = true;
    if (chunk.type === "tEXt" && chunk.keyword === WILDZ_IDENTITY_ENVELOPE) packed = true;
    if (chunk.type === WILDZ_EMBEDDED_PROOF) {
      if (embedded) duplicate = true;
      else embedded = { start: chunk.start + 8, end: chunk.end - 4 };
    }
  });
  return { hasProof, end, packed, embedded, duplicate };
}

export function hasWildzCanonicalPngProof(bytes: Uint8Array) {
  return inspectWildzPngProof(bytes).hasProof;
}

// The caller owns the snapshot for the whole verification. Save only
// the spans around removed metadata, and defer copying until the SDK
// confirms a plain document and the pinned reader needs the fallback.
export function prepareWildzPngBasis(bytes: Uint8Array) {
  const parts: Uint8Array[] = [];
  let start = 0;
  const end = inspectEnvelope(bytes, chunk => {
    if (chunk.keyword === "receiz.proof_bundle" || chunk.keyword === "receiz.ownership_provenance") {
      parts.push(bytes.subarray(start, chunk.start));
      start = chunk.end;
    }
  });
  if (end !== bytes.byteLength) throw new Error("wildz_card_payload_unbound_trailer");
  parts.push(bytes.subarray(start));
  return () => {
    const result = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
    let offset = 0;
    for (const part of parts) { result.set(part, offset); offset += part.length; }
    return result;
  };
}

/** Only use after canonical admission; compare the result with its payload digest. */
export function extractWildzSealedPngBasis(bytes: Uint8Array) {
  return prepareWildzPngBasis(bytes)();
}

// Gather only text locations for the transport reader. The untouched
// chunks remain in order and can be moved together after validation.
export function inspectWildzTransportText(bytes: Uint8Array, keyword: string, identityKey: string) {
  const removals: PngChunkLocation[] = [];
  const rows: string[] = [];
  const end = inspectEnvelope(bytes, chunk => {
    if (chunk.type !== "tEXt" || (chunk.keyword !== keyword && chunk.keyword !== identityKey)) return;
    removals.push(chunk);
    if (chunk.keyword === keyword) {
      const data = bytes.subarray(chunk.start + 8, chunk.end - 4);
      rows.push(keywordDecoder.decode(data).slice(keyword.length + 1));
    }
  });
  return { end, rows, removals };
}

// Size preflight only. Separate the bounded PNG envelope from independently
// framed Vault blocks. All CRCs, ordered membership, source proofs and identity
// binding still pass the ordinary readers before anything is restored.
export const VAULT_SOURCE_CHUNK = "rzVs";
export const VAULT_BLOCK_BYTES = 512 * 1024;
function* vaultFrames(size: number): Generator<number, boolean, Uint8Array> {
  if (!isWildzPng(yield 0)) return false;
  let blocks = 0, headers = 0, sourceBytes = 0;
  for (let offset = 8; offset + 12 <= size;) {
    const frame = yield offset;
    if (frame.length !== 8) return false;
    const length = uint32(frame, 0);
    const type = chunkTypeDecoder.decode(frame.subarray(4));
    offset += 12 + length;
    if (offset > size) return false;
    if (type === VAULT_SOURCE_CHUNK) {
      if (length <= 5 || length > VAULT_BLOCK_BYTES + 65536) return false;
      sourceBytes += length + 12;
      blocks++;
    } else if (type === "rzVt") headers++;
    else if (type === "IEND") return length === 0 && headers === 1 && blocks > 0 && size - sourceBytes <= 64 * 1024 * 1024;
  }
  return false;
}

export function isSegmentedWildzVault(bytes: Uint8Array) {
  const frames = vaultFrames(bytes.length);
  let step = frames.next();
  while (!step.done) step = frames.next(bytes.subarray(step.value, step.value + 8));
  return step.value;
}

export async function isSegmentedWildzVaultFile(file: File) {
  if (!(file instanceof Blob)) return false;
  const frames = vaultFrames(file.size);
  let step = frames.next();
  while (!step.done) step = frames.next(new Uint8Array(await file.slice(step.value, step.value + 8).arrayBuffer()));
  return step.value;
}

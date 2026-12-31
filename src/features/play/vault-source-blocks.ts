import { appendReceizCompositeMerkleLeaf, createEmptyReceizCompositeMerkleState,
  createReceizCompositeFibonacciState, digestReceizCompositeCanonical } from "@receiz/sdk";
import { deflateSync, Inflate } from "fflate";
import { canonicalHistoryParts, canonicalPortableCardJson, portableShaPrefix, sha256PortableBytes, type PortableCardAsset } from "./portable-card";
import { VAULT_BLOCK_BYTES as BLOCK_BYTES, VAULT_SOURCE_CHUNK } from "../../lib/receiz/wildz-png-envelope";
import type { PngChunk } from "./portable-card-png-proof";

// Physical encoding only. These are the exact carried cards, still subject to
// the existing player digest, base proof, history, custody and enclosing seal.
export { VAULT_SOURCE_CHUNK } from "../../lib/receiz/wildz-png-envelope";
export const VAULT_RUN = 128;
const encoder = new TextEncoder();
const invalid = (): never => { throw Error("wilds_vault_proof_invalid"); };

export function vaultSegmentMembership(digests: string[]) {
  let merkle = createEmptyReceizCompositeMerkleState();
  for (const digest of digests) merkle = appendReceizCompositeMerkleLeaf(merkle, digest);
  const fibonacci = createReceizCompositeFibonacciState({
    operationCount: digests.length, resolveArtifactDigest: i => digests[i]!
  });
  return { merkle, fibonacci };
}

// Hash exactly the v2 array (or legacy v3 object) without retaining a
// second inventory or a single giant JSON string for its digest.
export function vaultBaseDigest<T>(items: readonly T[], assetOf: (item: T) => PortableCardAsset, playerDigest?: string) {
  let prefix = portableShaPrefix(playerDigest === undefined ? "[" : '{"assets":[');
  for (let i = 0; i < items.length; i += VAULT_RUN) {
    const basis = items.slice(i, i + VAULT_RUN).map(item => {
      const asset = assetOf(item);
      return { id: asset.id, proof: asset.proof.digest };
    });
    prefix = prefix.append((i ? "," : "") + canonicalPortableCardJson(basis).slice(1, -1));
  }
  return prefix.finish(playerDigest === undefined ? "]" : '],"playerDigest":' + JSON.stringify(playerDigest) + "}");
}

// Fill blocks incrementally, including when a single card carries years of turns.
export function encodeVaultRun(cards: readonly PortableCardAsset[]) {
  const blocks: { data: Uint8Array; digest: string }[] = [];
  const buffer = new Uint8Array(BLOCK_BYTES);
  let used = 0;
  function emit(last: boolean) {
    const packed = deflateSync(buffer.subarray(0, used), { level: 4 });
    const data = new Uint8Array(5 + packed.length);
    data[0] = last ? 1 : 0;
    new DataView(data.buffer).setUint32(1, used);
    data.set(packed, 5);
    blocks.push({ data, digest: sha256PortableBytes(data).slice(7) });
    used = 0;
  }
  function write(text: string) {
    const bytes = encoder.encode(text);
    for (let start = 0; start < bytes.length;) {
      if (used === BLOCK_BYTES) emit(false);
      const n = Math.min(BLOCK_BYTES - used, bytes.length - start);
      buffer.set(bytes.subarray(start, start + n), used);
      start += n;
      used += n;
    }
  }
  let pending = "";
  for (const part of canonicalHistoryParts(cards)) {
    pending += part;
    if (pending.length >= 32768) {
      write(pending);
      pending = "";
    }
  }
  if (pending) write(pending);
  emit(true);
  return blocks;
}

export function vaultSourceIndex(count: number, digests: string[]) {
  return { encoding: "deflate", count, ...vaultSegmentMembership(digests) };
}

export function decodeVaultSources(chunks: readonly PngChunk[], index: unknown): PortableCardAsset[] {
  const blocks = chunks.filter(chunk => chunk.type === VAULT_SOURCE_CHUNK);
  if (!blocks.length || !index || typeof index !== "object") return invalid();
  const count = (index as { count: number }).count;
  if (!Number.isSafeInteger(count) || count < 1 || count > blocks.length * VAULT_RUN) return invalid();
  const expected = vaultSourceIndex(count, blocks.map(block => sha256PortableBytes(block.data).slice(7)));
  if (digestReceizCompositeCanonical(expected) !== digestReceizCompositeCanonical(index)) return invalid();
  const cards: PortableCardAsset[] = [];
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let run = "";
  for (const { data } of blocks) {
    if (data.length <= 5 || data[0]! > 1) return invalid();
    const size = new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(1);
    if (!size || size > BLOCK_BYTES || (!data[0] && size !== BLOCK_BYTES)) return invalid();
    let written = 0;
    const inflate = new Inflate(bytes => {
      written += bytes.length;
      if (written > size) invalid();
      run += decoder.decode(bytes, { stream: true });
    });
    for (let i = 5; i < data.length; i += 1024) inflate.push(data.subarray(i, i + 1024), i + 1024 >= data.length);
    if (written !== size) return invalid();
    if (data[0]) {
      const batch: unknown = JSON.parse(run + decoder.decode());
      if (!Array.isArray(batch) || batch.length !== Math.min(VAULT_RUN, count - cards.length) || !batch.length) return invalid();
      cards.push(...batch);
      run = "";
    }
  }
  if (run || cards.length !== count) return invalid();
  return cards;
}

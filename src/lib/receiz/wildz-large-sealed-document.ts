import { wildzDocumentDigest } from "./wildz-document-digest";
import type { verifyReceizOfflineSealedFile } from "@receiz/sdk/offline";
import {
  isSegmentedWildzVault,
  prepareWildzPngBasis,
  extractWildzSealedPngBasis,
  isWildzPng,
} from "./wildz-png-envelope";

/** The public offline-file verifier is also used by the SDK sealer itself.
 * Its PNG document rail does not use the generic artifact wrapper's 16 MiB
 * materialization ceiling. This opens documents only; it grants no custody. */
export async function openWildzLargeSealedPngDocument(
  input: { bytes: Uint8Array; name?: string },
  verify?: typeof verifyReceizOfflineSealedFile,
) {
  if (
    !isWildzPng(input.bytes) ||
    (input.bytes.byteLength > 64 * 1024 * 1024 && !isSegmentedWildzVault(input.bytes))
  )
    throw new Error("wildz_restore_artifact_too_large");
  const bytes = new Uint8Array(input.bytes);
  const opened = await openPng(bytes, input.name, verify);
  return {
    ...opened,
    sealedArtifactSha256: await wildzDocumentDigest(bytes),
    exactSealedArtifactBytes: bytes as Uint8Array,
  };
}

// File.arrayBuffer returns a fresh exclusive snapshot. Borrow it exactly
// once when entering the default importer. Public byte-array callers keep
// independent ownership and can mutate their input at any time.
const fileSnapshots = new WeakSet<Uint8Array>();
export async function inspectWildzFileBytes<T>(file: File, inspect: (bytes: Uint8Array) => Promise<T>) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  fileSnapshots.add(bytes);
  try {
    return await inspect(bytes);
  } finally {
    fileSnapshots.delete(bytes);
  }
}

const importScratch = new WeakSet<Uint8Array>();
export function takeWildzImportScratch(bytes: Uint8Array) {
  return importScratch.delete(bytes);
}

// Keep the sealed original distinct from the unpacking scratch. Only the
// private snapshot can back both the SDK verification and later retention.
export async function openPackedWildzPng(input: { bytes: Uint8Array; filename: string }) {
  const owned = fileSnapshots.delete(input.bytes);
  const bytes = owned && input.bytes.buffer instanceof ArrayBuffer ? input.bytes : new Uint8Array(input.bytes);
  if (bytes.length > 64 * 1024 * 1024 && !isSegmentedWildzVault(bytes))
    throw new Error("wildz_restore_artifact_too_large");
  const extract = prepareWildzPngBasis(bytes);
  const opened = await openPng(bytes, input.filename, undefined, extract);
  const sealedArtifactSha256 = await wildzDocumentDigest(bytes);
  const snapshot = { bytes: await packOriginal(bytes as Uint8Array<ArrayBuffer>), originalSize: bytes.length };
  importScratch.add(opened.payloadBytes);
  return { ...opened, sealedArtifactSha256, snapshot };
}

async function openPng(bytes: Uint8Array, name: string | undefined, verify?: typeof verifyReceizOfflineSealedFile, extract?: () => Uint8Array) {
  const verifier = verify ?? (await import("@receiz/sdk/offline")).verifyReceizOfflineSealedFile;
  // The shared source verifier can transfer its exact, already hashed
  // plain PNG basis. Published v132 readers ignore the optional handoff.
  // An injected reader never supplies a payload through this shortcut.
  let handedOff: Uint8Array | undefined;
  const request = {
    bytes,
    filename: name ?? "wildz.png",
    mimeType: "image/png",
    ...(verify ? {} : {onVerifiedPngBasis: (payload: Uint8Array) => { handedOff = payload; }}),
  };
  const result = await verifier(request);
  if (!result.ok || !result.integrity.ok || result.errors.length || result.integrity.errors.length || result.denial)
    throw new Error(
      `wildz_artifact_verification_failed:${result.denial ? "denied" : "invalid"}:${result.denial?.code ?? "ARTIFACT_VERIFICATION_FAILED"}:bytes=${bytes.byteLength}`,
    );
  if (
    result.kind !== "png" ||
    result.assetContinuity?.state !== "not_applicable" ||
    result.bundle?.nativeRecordSeal != null
  )
    throw new Error("wildz_document_native_custody_required");
  const payloadSha256 = result.bundle?.artifactSha256Basis;
  if (typeof payloadSha256 !== "string" || !/^[a-f0-9]{64}$/.test(payloadSha256))
    throw new Error("wildz_restore_binding_invalid");
  if (handedOff) {
    return { payloadBytes: handedOff, payloadFilename: name ?? "wildz.png", payloadMimeType: "image/png", payloadSha256 };
  }
  const payloadBytes = extract ? extract() : extractWildzSealedPngBasis(bytes);
  if ((await wildzDocumentDigest(payloadBytes)) !== payloadSha256) throw new Error("wildz_restore_binding_invalid");
  return { payloadBytes, payloadFilename: name ?? "wildz.png", payloadMimeType: "image/png", payloadSha256 };
}

// Preserve the entire signed byte stream, including unknown chunks. Stream
// directly from the private snapshot so storage never clones a second PNG.
async function packOriginal(bytes: Uint8Array<ArrayBuffer>) {
  let offset = 0;
  const stream = new ReadableStream({
    pull(controller) {
      if (offset >= bytes.length) return controller.close();
      const next = bytes.subarray(offset, offset + 65536);
      controller.enqueue(next);
      offset += next.length;
    },
  });
  return new Response(stream.pipeThrough(new CompressionStream("gzip"))).blob();
}

export async function unpackOriginal(blob: Blob, size: number) {
  if (!Number.isSafeInteger(size) || size < 1) throw Error("wildz_restore_binding_invalid");
  const reader = blob.stream().pipeThrough(new DecompressionStream("gzip")).getReader();
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    if (offset + value.length > size) {
      await reader.cancel();
      throw Error("wildz_restore_binding_invalid");
    }
    bytes.set(value, offset);
    offset += value.length;
  }
  if (offset !== size) throw Error("wildz_restore_binding_invalid");
  return bytes;
}

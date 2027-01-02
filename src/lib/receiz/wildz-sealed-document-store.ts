import { openPackedWildzPng, unpackOriginal } from "./wildz-large-sealed-document";
import { isWildzPng } from "./wildz-png-envelope";
import type { WildzContinuityDatabase, WildzContinuityTransaction } from "../storage/wildz-indexed-db";
import { openWildzSealedDocument } from "./wildz-sealed-document";

type PackedDocument = Awaited<ReturnType<typeof openPackedWildzPng>>["snapshot"];
export type WildzStoredOriginal = { bytes: Uint8Array } | PackedDocument | { bytes: Blob; originalSize: number };

// A large import already has a private, lossless storage body. Its
// quarantine and crew recovery records share the compressed bytes. No reference
// to a mutable upload, and no dependency on an external source, survives.
const packedOriginals = new WeakMap<object, WeakMap<Uint8Array, PackedDocument>>();

export function retainWildzOriginal(inspection: object, bytes: Uint8Array): WildzStoredOriginal {
  return packedOriginals.get(inspection)?.get(bytes) ?? { bytes: bytes.slice() };
}

export async function readWildzOriginal(file: WildzStoredOriginal) {
  if ("originalSize" in file) {
    const packed = file.bytes instanceof Uint8Array ? new Blob([file.bytes]) : file.bytes;
    if (packed instanceof Blob) return unpackOriginal(packed, file.originalSize);
  } else if (file.bytes instanceof Uint8Array) return file.bytes;
  throw Error("wildz_restore_binding_invalid");
}

type StoredFile = { bytes: Uint8Array; filename: string; mimeType: string };
type Opened = Awaited<ReturnType<typeof openWildzSealedDocument>>;
type DocumentIndex = (opened: Opened) => (tx: WildzContinuityTransaction) => Promise<void>;

/** Exact document retention, separate from native source-family custody.
 * Uses the same bounded document verifier as import, including large PNGs. */
export function createWildzSealedDocumentStore(database: WildzContinuityDatabase) {
  async function store(
    opened: Opened | Awaited<ReturnType<typeof openPackedWildzPng>>,
    input: Pick<StoredFile, "filename" | "mimeType">,
    index?: DocumentIndex,
  ) {
    const key = `wildz:sealed-document:v1:${opened.sealedArtifactSha256}`;
    // Decode the admitted payload before writing. Store the optional browser
    // index alongside its exact source in one transaction.
    const writeIndex = "snapshot" in opened ? undefined : index?.(opened);
    await database.transaction(writeIndex ? ["artifacts", "meta"] : ["artifacts"], "readwrite", async (tx) => {
      await tx.put(
        "artifacts",
        {
          schema: "wildz.sealed-document.v1",
          ...("snapshot" in opened ? opened.snapshot : { bytes: opened.exactSealedArtifactBytes }),
          filename: input.filename,
          mimeType: input.mimeType,
          artifactSha256: opened.sealedArtifactSha256,
          payloadSha256: opened.payloadSha256,
        },
        key,
      );
      await writeIndex?.(tx);
    });
    return { artifactSha256: opened.sealedArtifactSha256 };
  }

  return {
    async reopen(digest: string) {
      const file = await database.read<WildzStoredOriginal & { filename: string; mimeType: string }>(
        "artifacts",
        `wildz:sealed-document:v1:${digest}`,
      );
      if (!file) throw Error("wildz_document_missing");
      const bytes = await readWildzOriginal(file);
      const opened = await openWildzSealedDocument({ ...file, bytes, name: file.filename });
      if (opened.sealedArtifactSha256 !== digest) throw Error("wildz_restore_binding_invalid");
      return { ...opened, filename: file.filename, mimeType: file.mimeType };
    },
    async retain(input: StoredFile, index?: DocumentIndex) {
      const opened = await openWildzSealedDocument({ ...input, name: input.filename });
      return store(opened, input, index);
    },
    // The verifier owns a private snapshot. Only the decoded payload leaves
    // this operation. Retention cannot accept a caller-supplied admission or
    // accidentally persist a mutated input after inner verification.
    async openForImport(input: StoredFile) {
      const { filename, mimeType } = input;
      const opened =
        input.bytes.byteLength > 16 * 1024 * 1024 &&
        isWildzPng(input.bytes) &&
        typeof CompressionStream !== "undefined" &&
        typeof DecompressionStream !== "undefined"
          ? await openPackedWildzPng(input)
          : await openWildzSealedDocument({ bytes: input.bytes, name: filename, mimeType });
      return {
        payloadBytes: opened.payloadBytes,
        payloadMimeType: opened.payloadMimeType,
        payloadFilename: opened.payloadFilename,
        retain: async (inspection?: object) => {
          const result = await store(opened, { filename, mimeType });
          if (inspection && "snapshot" in opened)
            packedOriginals.set(inspection, new WeakMap([[input.bytes, opened.snapshot]]));
          return result;
        },
      };
    },
  };
}

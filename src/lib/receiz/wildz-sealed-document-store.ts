import type { WildzContinuityDatabase, WildzContinuityTransaction } from "../storage/wildz-indexed-db";
import { openWildzSealedDocument } from "./wildz-sealed-document";

type StoredFile = { bytes: Uint8Array; filename: string; mimeType: string };
type Opened = Awaited<ReturnType<typeof openWildzSealedDocument>>;
type DocumentIndex = (opened: Opened) => (tx: WildzContinuityTransaction) => Promise<void>;

/** Exact document retention, separate from native source-family custody.
 * Uses the same bounded document verifier as import, including large PNGs. */
export function createWildzSealedDocumentStore(database: WildzContinuityDatabase) {
  async function store(opened: Opened, input: Pick<StoredFile, "filename" | "mimeType">, index?: DocumentIndex) {
    const key = `wildz:sealed-document:v1:${opened.sealedArtifactSha256}`;
    // Decode the admitted payload before writing. Store the optional browser
    // index alongside its exact source in one transaction.
    const writeIndex = index?.(opened);
    await database.transaction(writeIndex ? ["artifacts","meta"] : ["artifacts"], "readwrite", async tx => {
      await tx.put("artifacts", {
        schema: "wildz.sealed-document.v1", bytes: opened.exactSealedArtifactBytes,
        filename: input.filename, mimeType: input.mimeType,
        artifactSha256: opened.sealedArtifactSha256, payloadSha256: opened.payloadSha256
      }, key);
      await writeIndex?.(tx);
    });
    return { artifactSha256: opened.sealedArtifactSha256 };
  }

  return {
    async reopen(digest: string) {
      const file = await database.read<{bytes:Uint8Array; filename:string; mimeType:string}>("artifacts", `wildz:sealed-document:v1:${digest}`);
      if (!file) throw Error("wildz_document_missing");
      const opened = await openWildzSealedDocument({ ...file, name:file.filename });
      if (opened.sealedArtifactSha256 !== digest) throw Error("wildz_restore_binding_invalid");
      return {...opened, filename:file.filename, mimeType:file.mimeType};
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
      const opened = await openWildzSealedDocument({ bytes: input.bytes, name: filename, mimeType });
      return {
        payloadBytes: opened.payloadBytes,
        payloadMimeType: opened.payloadMimeType,
        payloadFilename: opened.payloadFilename,
        retain: () => store(opened, { filename, mimeType })
      };
    }
  };
}

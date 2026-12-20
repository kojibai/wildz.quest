import type { WildzContinuityDatabase, WildzContinuityTransaction } from "../storage/wildz-indexed-db";
import { openWildzSealedDocument } from "./wildz-sealed-document";

/** Exact document retention, separate from native source-family custody.
 * Uses the same bounded document verifier as import, including large PNGs. */
export function createWildzSealedDocumentStore(database: WildzContinuityDatabase) {
  return {
    async reopen(digest: string) {
      const file = await database.read<{bytes:Uint8Array; filename:string; mimeType:string}>("artifacts", `wildz:sealed-document:v1:${digest}`);
      if (!file) throw Error("wildz_document_missing");
      const opened = await openWildzSealedDocument({ ...file, name:file.filename });
      if (opened.sealedArtifactSha256 !== digest) throw Error("wildz_restore_binding_invalid");
      return {...opened, filename:file.filename, mimeType:file.mimeType};
    },
    async retain(input: { bytes: Uint8Array; filename: string; mimeType: string },
      index?: (opened: Awaited<ReturnType<typeof openWildzSealedDocument>>) => (tx: WildzContinuityTransaction) => Promise<void>) {
      const opened = await openWildzSealedDocument({ ...input, name: input.filename });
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
  };
}

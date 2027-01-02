import { createSHA256 } from "hash-wasm";

// Same incremental SHA-256 used by the Receiz canonical trailer reader.
// Only pass private snapshots. WebCrypto copies the entire input per call.
export async function wildzDocumentDigest(bytes: Uint8Array) {
  const hash = await createSHA256();
  return hash.init().update(bytes).digest("hex");
}

// One private UTF-8 page for the import transaction. The v1 inventory hash
// covers JSON.stringify in wire order, including all multibyte characters.
// Finish each synchronous digest before the next card can reuse the page.
export async function createWildzImportTextDigest() {
  const hash = await createSHA256();
  const encoder = new TextEncoder();
  const page = new Uint8Array(32768);
  return async (text: string) => {
    hash.init();
    for (let offset = 0; offset < text.length;) {
      const { read, written } = encoder.encodeInto(text.slice(offset), page);
      hash.update(page.subarray(0, written));
      offset += read;
    }
    return hash.digest("hex");
  };
}

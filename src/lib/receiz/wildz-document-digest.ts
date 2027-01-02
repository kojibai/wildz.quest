import { createSHA256 } from "hash-wasm";

// Same incremental SHA-256 used by the Receiz canonical trailer reader.
// Only pass private snapshots. WebCrypto copies the entire input per call.
export async function wildzDocumentDigest(bytes: Uint8Array) {
  const hash = await createSHA256();
  return hash.init().update(bytes).digest("hex");
}

// Encode each ordered card once, as in the original inventory reader.
// WebKit converts the whole input to a USVString even for a partial write.
export async function createWildzImportTextDigest() {
  const hash = await createSHA256();
  const encoder = new TextEncoder();
  return async (text: string) => hash.init().update(encoder.encode(text)).digest("hex");
}

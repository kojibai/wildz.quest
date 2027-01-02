import { createSHA256 } from "hash-wasm";

// Same incremental SHA-256 used by the Receiz canonical trailer reader.
// Only pass private snapshots. WebCrypto copies the entire input per call.
export async function wildzDocumentDigest(bytes: Uint8Array) {
  const hash = await createSHA256();
  return hash.init().update(bytes).digest("hex");
}

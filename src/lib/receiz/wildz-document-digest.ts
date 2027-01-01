import { createSHA256 } from "hash-wasm";

// Same incremental SHA-256 used by the Receiz canonical trailer reader.
// Only pass private snapshots. WebCrypto copies the entire input per call.
export async function wildzDocumentDigest(bytes: Uint8Array) {
  const hash = await createSHA256();
  return hash.init().update(bytes).digest("hex");
}

// Preserve JSON.stringify's exact UTF-8 field order for device memory.
// encodeInto consumes complete code points even at a page boundary.
export async function wildzDocumentTextDigest(text: string) {
  const hash = await createSHA256();
  const page = new Uint8Array(32768);
  const encoder = new TextEncoder();
  hash.init();
  for (let offset = 0; offset < text.length;) {
    const { read, written } = encoder.encodeInto(text.slice(offset), page);
    hash.update(page.subarray(0, written));
    offset += read;
  }
  return hash.digest("hex");
}

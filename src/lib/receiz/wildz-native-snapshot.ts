// Web Crypto and Blob snapshot their input on call, including view bounds.
// Pass directly to those APIs. Never transfer or retain the caller's buffer.
export function nativeSnapshotBytes(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  if (bytes.buffer instanceof ArrayBuffer && !("resizable" in bytes.buffer && bytes.buffer.resizable)) {
    return bytes as Uint8Array<ArrayBuffer>;
  }
  return new Uint8Array(bytes);
}

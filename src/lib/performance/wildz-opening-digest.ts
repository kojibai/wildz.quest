// WebCrypto takes its own snapshot before returning the Promise. Keep one
// encoding buffer per opening operation, never a process-wide copy of a save.
// The scope carries no data or authority and cannot supply bytes to the hash.
const scratch = new WeakMap<object, Uint8Array<ArrayBuffer>>();
const encoder = new TextEncoder();

export function digestOpeningText(text: string, scope: object): Promise<ArrayBuffer> {
  let buffer = scratch.get(scope);
  if (!buffer || buffer.length < text.length) {
    buffer = new Uint8Array(Math.max(text.length, (buffer?.length ?? 0) * 2));
    scratch.set(scope, buffer);
  }
  let { read, written } = encoder.encodeInto(text, buffer);
  if (read < text.length) {
    // An incomplete code point is never consumed by encodeInto. A UTF-16
    // code unit needs at most three bytes, including isolated surrogates.
    const expanded = new Uint8Array(written + (text.length - read) * 3);
    expanded.set(buffer.subarray(0, written));
    written += encoder.encodeInto(text.slice(read), expanded.subarray(written)).written;
    buffer = expanded;
    scratch.set(scope, buffer);
  }
  return crypto.subtle.digest("SHA-256", buffer.subarray(0, written));
}

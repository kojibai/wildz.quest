// Keep the original single-pass inventory reader. WebKit converts the entire
// source to a USVString before encoding, even when the destination is short.
const encoder = new TextEncoder();

export function digestOpeningText(text: string, _scope: object): Promise<ArrayBuffer> {
  return crypto.subtle.digest("SHA-256", encoder.encode(text).buffer);
}

/** Preserve the exact UTF-8 JSON. Large strings make browser fetch copy
 * the whole request synchronously on the thread drawing the world. */
export function wildzJsonUploadBody(json: string) {
  return json.length < 256 * 1024 ? json : new Blob([json], { type: "application/json" });
}

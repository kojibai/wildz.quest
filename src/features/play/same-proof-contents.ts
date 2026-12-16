/** Compare every transported field against the immutable admitted object. A head
 * match alone is insufficient; this avoids replaying its already admitted history. */
export function sameProofContents(actual: unknown, expected: unknown): boolean {
  if (actual === expected) return true;
  if (!actual || !expected || typeof actual !== "object" || typeof expected !== "object") return false;
  if (Array.isArray(expected)) {
    return Array.isArray(actual) && actual.length === expected.length
      && Object.keys(actual).length === expected.length
      && expected.every((value, index) => sameProofContents(actual[index], value));
  }
  if (Array.isArray(actual)) return false;
  const keys = Object.keys(expected);
  return Object.keys(actual).length === keys.length && keys.every(key => Object.hasOwn(actual, key)
    && sameProofContents((actual as Record<string, unknown>)[key], (expected as Record<string, unknown>)[key]));
}

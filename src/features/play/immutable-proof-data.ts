// Immutability is an eligibility check, never verification or admission.
// Weak membership only avoids walking descendants already proved immutable.
const immutablePlainObjects = new WeakSet<object>();

export function isDeeplyFrozenPlainProofData(value: unknown, seen = new WeakSet<object>()): boolean {
  return checkPlainData(value, seen, false);
}

// IndexedDB returns private mutable clones. Pin and check the exact same
// descriptors in one walk before hashing a card. This grants no admission.
export function pinPlainProofData(value: unknown): boolean {
  return checkPlainData(value, new WeakSet<object>(), true);
}

function checkPlainData(value: unknown, seen: WeakSet<object>, pin: boolean): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value !== "object") return typeof value === "string" || typeof value === "number" || typeof value === "boolean";
  if (immutablePlainObjects.has(value)) return true;
  if (pin) Object.freeze(value);
  else if (!Object.isFrozen(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  if (Array.isArray(value) ? prototype !== Array.prototype : prototype !== Object.prototype && prototype !== null) return false;
  if (seen.has(value)) return false;
  seen.add(value);
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== "string") return false;
    const descriptor = Object.getOwnPropertyDescriptor(value, key)!;
    if (!("value" in descriptor) || !checkPlainData(descriptor.value, seen, pin)) return false;
  }
  seen.delete(value);
  immutablePlainObjects.add(value);
  return true;
}

/** Freeze data descriptors without reading getters. Accessors/non-plain data
 * remain ineligible for result reuse even when their containing object freezes. */
export function freezeProofData(value: unknown, seen = new WeakSet<object>()) {
  if (!value || typeof value !== "object" || seen.has(value) || immutablePlainObjects.has(value)) return;
  seen.add(value);
  // Avoid materializing a descriptor table and values array at every node.
  // Include non-enumerable and symbol keys, without evaluating getters.
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key)!;
    if ("value" in descriptor) freezeProofData(descriptor.value, seen);
  }
  Object.freeze(value);
}

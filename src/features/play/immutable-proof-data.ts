// Immutability is an eligibility check, never verification or admission.
// Weak membership only avoids walking descendants already proved immutable.
const immutablePlainObjects = new WeakSet<object>();

export function isDeeplyFrozenPlainProofData(value: unknown, seen?: WeakSet<object>): boolean {
  return checkPlainData(value, seen ?? [], false);
}

// IndexedDB returns private mutable clones. Pin and check the exact same
// descriptors in one walk before hashing a card. This grants no admission.
export function pinPlainProofData(value: unknown): boolean {
  return checkPlainData(value, [], true);
}

// Only ancestors can be cycles. Most cards are shallow, so use a bounded
// stack without allocating a hash table or deleting entries for every node.
// Carry the complete path into a WeakSet for unusually deep evidence.
function checkPlainData(value: unknown, seen: object[] | WeakSet<object>, pin: boolean): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value !== "object") return typeof value === "string" || typeof value === "number" || typeof value === "boolean";
  if (immutablePlainObjects.has(value)) return true;
  if (pin) Object.freeze(value);
  else if (!Object.isFrozen(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  if (Array.isArray(value) ? prototype !== Array.prototype : prototype !== Object.prototype && prototype !== null) return false;
  if (Array.isArray(seen)) {
    if (seen.includes(value)) return false;
    seen.push(value);
  } else {
    if (seen.has(value)) return false;
    seen.add(value);
  }
  const path = Array.isArray(seen) && seen.length === 32 ? new WeakSet(seen) : seen;
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== "string") return false;
    const descriptor = Object.getOwnPropertyDescriptor(value, key)!;
    if (!("value" in descriptor) || !checkPlainData(descriptor.value, path, pin)) return false;
  }
  if (Array.isArray(seen)) seen.pop();
  else seen.delete(value);
  immutablePlainObjects.add(value);
  return true;
}

/** Freeze data descriptors without reading getters. Accessors/non-plain data
 * remain ineligible for result reuse even when their containing object freezes. */
export function freezeProofData(value: unknown, seen?: WeakSet<object>) {
  if (!value || typeof value !== "object" || immutablePlainObjects.has(value) || seen?.has(value)) return;
  seen ??= new WeakSet<object>();
  seen.add(value);
  // Avoid materializing a descriptor table and values array at every node.
  // Include non-enumerable and symbol keys, without evaluating getters.
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key)!;
    if ("value" in descriptor) freezeProofData(descriptor.value, seen);
  }
  Object.freeze(value);
}

// Only a freshly parsed, frozen card can consume its own wire bytes. Neither
// the worker nor a caller can pair a different card with those bytes.
const openingText = new WeakMap<object, string>();
export function takeOpeningCardText(card: object) {
  const text = openingText.get(card);
  if (text !== undefined) openingText.delete(card);
  return text;
}

// JSON.parse without a reviver constructs only plain data properties and
// dense arrays. Freeze that private tree before any reference escapes.
// No caller-owned object can opt out of the descriptor and cycle checks.
export function parsePinnedProofPage(serialized: string[]): unknown[] {
  function pin(node: unknown) {
    if (node === null || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) pin(item);
    } else {
      for (const key of Object.keys(node)) pin((node as Record<string, unknown>)[key]);
    }
    Object.freeze(node);
  }
  // Index the roots only. Every descendant is already frozen.
  if (!Array.isArray(serialized)) throw Error("wildz_owner_card_text_invalid");
  return serialized.map(text => {
    if (typeof text !== "string") throw Error("wildz_owner_card_text_invalid");
    const card: unknown = JSON.parse(text);
    if (card && typeof card === "object") {
      pin(card);
      immutablePlainObjects.add(card);
      openingText.set(card, text);
    }
    return card;
  });
}

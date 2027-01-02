import { isPinnedVaultJson } from "./vault-json";
// Immutability is an eligibility check, never verification or admission.
// Weak membership only avoids walking descendants already proved immutable.
const immutablePlainObjects = new WeakSet<object>();
const retainedProofs = new WeakSet<object>();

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
  if (immutablePlainObjects.has(value) || retainedProofs.has(value) || isPinnedVaultJson(value)) return true;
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
  // The usual plain candidate can be pinned and inspected together. Keep
  // the descriptor-only fallback for cycles, accessors and exotic objects.
  if (!seen && pinPlainProofData(value)) return;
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
  // Only the card and its carried history need root lookups. Both are
  // frozen by the same walk. No descendants can come from a prototype.
  if (!Array.isArray(serialized)) throw Error("wildz_owner_card_text_invalid");
  return serialized.map(text => {
    if (typeof text !== "string") throw Error("wildz_owner_card_text_invalid");
    const card: unknown = JSON.parse(text);
    if (card && typeof card === "object") {
      pin(card);
      immutablePlainObjects.add(card);
      const manifest = Object.getOwnPropertyDescriptor(card, "manifest")?.value;
      if (manifest && typeof manifest === "object") {
        const history = Object.getOwnPropertyDescriptor(manifest, "history")?.value;
        if (history && typeof history === "object") immutablePlainObjects.add(history);
      }
      openingText.set(card, text);
    }
    return card;
  });
}


// World rows require the stricter wire shape before any part is frozen.
// Register that same traversal for general immutability checks as well.
export const isRetainedWorldProof = (value:unknown) =>
  !!value && typeof value === "object" && retainedProofs.has(value);

export function freezePlainProof(value: unknown) {
  if (value && typeof value === "object" && retainedProofs.has(value)) return;
  if (value && typeof value === "object" && isPinnedVaultJson(value)) {
    // Dense, acyclic data properties are guaranteed by the private parser.
    // Preserve the stricter world checks without indexing every descendant.
    function valid(node: unknown, depth: number): boolean {
      if (!node || typeof node !== "object") return typeof node !== "number" || Number.isFinite(node);
      if (depth > 64) return false;
      if (Array.isArray(node)) {
        for (const child of node) if (!valid(child, depth + 1)) return false;
      } else {
        for (const key of Object.keys(node))
          if (key === "toJSON" || !valid((node as Record<string,unknown>)[key], depth + 1)) return false;
      }
      return true;
    }
    if (valid(value, 0)) retainedProofs.add(value);
    return;
  }
  const objects = new Set<object>(), active = new Set<object>();
  const inspect = (item: unknown, depth: number): boolean => {
    if (item === null || typeof item === "string" || typeof item === "boolean") return true;
    if (typeof item === "number") return Number.isFinite(item);
    if (typeof item !== "object" || depth > 64 || active.has(item)) return false;
    if (objects.has(item)) return true;
    const array = Array.isArray(item), prototype = Object.getPrototypeOf(item);
    if (array ? prototype !== Array.prototype : prototype !== Object.prototype && prototype !== null) return false;
    const keys = Reflect.ownKeys(item);
    active.add(item);
    // Dense arrays enumerate their indices first and length last. Inspect
    // descriptors individually so no second descriptor table is allocated.
    for (let index = 0; index < keys.length; index++) {
      const key = keys[index]!;
      if (typeof key !== "string" || key === "toJSON") return false;
      const descriptor = Object.getOwnPropertyDescriptor(item, key);
      if (!descriptor || !("value" in descriptor)) return false;
      if (array && index === keys.length - 1) {
        if (key !== "length" || descriptor.value !== index) return false;
      } else if (!descriptor.enumerable || (array && key !== String(index))) return false;
      if (!inspect(descriptor.value, depth + 1)) return false;
    }
    active.delete(item);
    objects.add(item);
    return true;
  };
  // Inspect the entire row before changing any part of malformed input.
  try {
    if (!inspect(value,0)) return;
    for (const object of objects) {
      Object.freeze(object);
      retainedProofs.add(object);
    }
  } catch { /* Malformed data still reaches its ordinary verifier. */ }
}

import { isRetainedWorldProof } from "./immutable-proof-data";

/** Exact plain-data verification memo. A head alone is never a cache key. */
export function createWildsExactProofCache(options: { maxEntries?: number; maxBytes?: number; frozenIdentityOnly?: boolean } = {}) {
  const maxEntries = options.maxEntries ?? 4096;
  const maxBytes = options.maxBytes ?? 4 * 1024 * 1024;
  type Entry = { result: boolean; bytes: number; key: string | symbol | null };
  const entries = new Map<string | symbol, Entry>();
  // A transfer clone can churn the byte budget while all its immutable
  // source tokens still fit. Only a serialized key can free serialized bytes.
  const serialized = options.frozenIdentityOnly ? new Set<string>() : null;
  const immutableEntries = new WeakMap<object, WeakMap<Function, Entry>>();
  const validators = new WeakMap<Function, number>();
  let nextValidator = 0;
  let bytes = 0;

  function inspectDataKey(value: unknown): { key: string; immutable: boolean } | null {
    let length = 0;
    let immutable = true;
    const active = new Set<object>();
    const part = (text: string) => {
      length += text.length * 2;
      if (length > maxBytes) throw new Error("uncacheable");
      return text;
    };
    const visit = (item: unknown, depth: number): string => {
      if (depth > 64) throw new Error("uncacheable");
      if (item === null) return part("null");
      if (typeof item === "string" || typeof item === "boolean") return part(JSON.stringify(item));
      if (typeof item === "number" && Number.isFinite(item)) return part(Object.is(item, -0) ? "-0" : String(item));
      if (typeof item !== "object" || active.has(item)) throw new Error("uncacheable");
      const array = Array.isArray(item);
      const prototype = Object.getPrototypeOf(item);
      if (array ? prototype !== Array.prototype : prototype !== Object.prototype && prototype !== null) throw new Error("uncacheable");
      // Snapshot all own data values before descending. A transferred
      // creation has many small objects. Avoid materializing and walking
      // a second tree of descriptors, without reading via property access.
      const keys = Reflect.ownKeys(item);
      const fields: Record<string, unknown> = Object.create(null);
      for (const key of keys) {
        if (typeof key !== "string" || key === "toJSON") throw new Error("uncacheable");
        const descriptor = Object.getOwnPropertyDescriptor(item, key);
        if (!descriptor || !("value" in descriptor) || (!descriptor.enumerable && !(array && key === "length"))) throw new Error("uncacheable");
        if (descriptor.configurable !== false || descriptor.writable !== false) immutable = false;
        fields[key] = descriptor.value;
      }
      if (Object.isExtensible(item)) immutable = false;
      active.add(item);
      let result: string;
      if (array) {
        const size = fields.length;
        if (typeof size !== "number" || !Number.isSafeInteger(size) || size < 0 || keys.length !== size + 1) throw new Error("uncacheable");
        const children: string[] = [];
        for (let index = 0; index < size; index++) {
          if (!Object.hasOwn(fields,index)) throw new Error("uncacheable");
          children.push(visit(fields[index], depth + 1));
        }
        result = part("[") + children.join(part(",")) + part("]");
      } else {
        result = part("{") + (keys as string[]).sort().map(key => part(JSON.stringify(key)) + part(":") + visit(fields[key], depth + 1)).join(part(",")) + part("}");
      }
      active.delete(item);
      return result;
    };
    try { return { key: visit(value, 0), immutable }; } catch { return null; }
  }
  function exactDataKey(value: unknown): string | null { return inspectDataKey(value)?.key ?? null; }

  const cache = {
    /** Returns null for accessor-bearing, non-plain, cyclic, or oversized data. */
    exactKey: exactDataKey,
    guard<T>(validator: (value: unknown) => value is T): (value: unknown) => value is T {
      return (value: unknown): value is T => cache.verify(value, validator);
    },
    verify<T>(value: T, validator: (value: T) => boolean): boolean {
      const object = value !== null && typeof value === "object" ? value : null;
      const immutableHit = object ? immutableEntries.get(object)?.get(validator) : undefined;
      if (immutableHit?.key !== null && immutableHit?.key !== undefined) {
        entries.delete(immutableHit.key); entries.set(immutableHit.key, immutableHit);
        return immutableHit.result;
      }
      // The strict world reader already inspected every data descriptor and
      // froze the entire row. A private token needs no serialized key. The
      // validator still runs on first use, including for an identical clone.
      const retained = options.frozenIdentityOnly && object && isRetainedWorldProof(object);
      const inspected = retained ? { immutable: true, key: "" } : inspectDataKey(value);
      if (inspected === null) return validator(value);
      const data = inspected.key;
      let validatorId = validators.get(validator);
      if (validatorId === undefined) { validatorId = ++nextValidator; validators.set(validator, validatorId); }
      // Large, deeply frozen construction rows can use a private LRU token.
      // Only the weak lookup for this object and validator can hit it. Neither
      // the proof nor its serialized bytes are held by the token. Even an
      // identical clone has to pass full validation on first use.
      const exact = `${validatorId}:${data}`;
      const key = retained || (options.frozenIdentityOnly && object && inspected.immutable && exact.length * 2 <= maxBytes)
        ? Symbol() : exact;
      const found = entries.get(key);
      const result = found ? found.result : validator(value);
      const size = typeof key === "symbol" ? 0 : key.length * 2;
      let entry = found;
      if (found) {
        entries.delete(key); entries.set(key, found);
        if (serialized && typeof key === "string") { serialized.delete(key); serialized.add(key); }
      }
      if (size <= maxBytes && maxEntries > 0) {
        if (!found) {
          while (entries.size >= maxEntries || bytes + size > maxBytes) {
            const oldest = serialized && entries.size < maxEntries
              ? serialized.values().next().value : entries.keys().next().value;
            if (oldest === undefined) break;
            const expired = entries.get(oldest)!;
            bytes -= expired.bytes; expired.key = null;
            entries.delete(oldest);
            if (typeof oldest === "string") serialized?.delete(oldest);
          }
          entry = { result, bytes: size, key };
          entries.set(key, entry); bytes += size;
          if (typeof key === "string") serialized?.add(key);
        }
        if (object && inspected.immutable && entry) {
          let proofs = immutableEntries.get(object);
          if (!proofs) { proofs = new WeakMap(); immutableEntries.set(object, proofs); }
          proofs.set(validator, entry);
        }
      }
      return result;
    },
    stats: () => ({ entries: entries.size, bytes })
  };
  return cache;
}

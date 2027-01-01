import { exactHeldRow } from "./wilds-held-archive";

// JSON framing only. A worker history can dwarf the rest of the PNG. Feed
// the native parser complete values, never the concatenation of all blocks.
// The importer still checks the full decoded player and every proof.
const invalid = (): never => {
  throw Error("wilds_vault_proof_invalid");
};
const whitespace = (c: string) => c === " " || c === "\t" || c === "\r" || c === "\n";
const pageBytes = 128 * 1024;

// A complete container on the current page can go directly to JSON.parse.
// The native parser is responsible for matching brackets and escape syntax.
function endOfContainer(text: string, start: number) {
  let level = 0,
    quoted = false;
  for (let i = start; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (quoted) {
      if (c === 92) i++;
      else if (c === 34) quoted = false;
    } else if (c === 34) quoted = true;
    else if (c === 91 || c === 123) level++;
    else if ((c === 93 || c === 125) && --level === 0) return i + 1;
  }
  return -1;
}

export const compareVaultFields = new Intl.Collator("en-US").compare;
const unordered = new WeakSet<object>();
const pinned = new WeakSet<object>();
export const isPinnedVaultJson = (object: object) => pinned.has(object);

// Only reuse canonical encoding when the original tree is already in
// portable order at every level. The full digest is always computed.
export const isOrderedVaultJson = (node: object) => pinned.has(node) && !unordered.has(node);

export function vaultJsonReader() {
  // A construction and its events may each carry the very same signed worker.
  // Share only complete, equal cards within this read. Commands and events
  // keep their own identity and positions even when they carry equal data.
  const cards = new Map<string, object>();
  const ids = new Map<string, string>();
  function share(value: unknown, depth = 0): unknown {
    if (typeof value === "string" && value.length >= 8) {
      const prior = ids.get(value);
      if (prior !== undefined) return prior;
      ids.set(value, value);
    }
    if (!value || typeof value !== "object") return value;
    if (Object.isFrozen(value)) return value;
    let sorted = true;
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) {
        const child = (value[i] = share(value[i], depth + 1));
        if (child && typeof child === "object" && unordered.has(child)) sorted = false;
      }
    } else {
      const row = value as Record<string, unknown>;
      let previous: string | undefined;
      for (const key of Object.keys(row)) {
        if (previous !== undefined && compareVaultFields(previous, key) > 0) sorted = false;
        previous = key;
        const child = (row[key] = share(row[key], depth + 1));
        if (child && typeof child === "object" && unordered.has(child)) sorted = false;
      }
    }
    Object.freeze(value);
    if (!sorted) unordered.add(value);
    if (depth < 3 || "schema" in value) pinned.add(value);
    if ("manifest" in value && "proof" in value && value.proof && typeof value.proof === "object"
      && "digest" in value.proof && typeof value.proof.digest === "string") {
      const key = value.proof.digest;
      const prior = cards.get(key);
      if (prior && exactHeldRow(prior, value)) return prior;
      cards.set(key, value);
    }
    return value;
  }
  function* steps(input: Iterable<Uint8Array>): Generator<void, unknown> {
    let pageChanged = false;
    const decoder = new TextDecoder("utf-8", { fatal: true });
    function* pages() {
      for (const bytes of input)
        for (let i = 0; i < bytes.length; i += pageBytes) {
          const page = decoder.decode(bytes.subarray(i, i + pageBytes), { stream: true });
          if (page) yield page;
        }
      const tail = decoder.decode();
      if (tail) yield tail;
    }
    const source = pages();
    let text = "",
      i = 0;
    function peek(): string {
      if (i === text.length) {
        const page = source.next();
        if (page.done) return "";
        pageChanged = true;
        text = page.value;
        i = 0;
      }
      return text[i]!;
    }
    function token() {
      while (whitespace(peek())) i++;
      return peek();
    }
    function scalar() {
      const quoted = peek() === '"';
      let prefix = "",
        escaped = false;
      if (quoted) {
        i++;
        prefix = '"';
      }
      for (;;) {
        const start = i;
        while (i < text.length) {
          const c = text[i]!;
          if (!quoted && (c === "," || c === "]" || c === "}" || whitespace(c)))
            return JSON.parse(prefix + text.slice(start, i));
          i++;
          if (quoted && !escaped && c === '"') return JSON.parse(prefix + text.slice(start, i));
          escaped = !escaped && c === "\\";
        }
        prefix += text.slice(start);
        if (!peek()) return JSON.parse(prefix);
      }
    }
    function* value(): Generator<void, unknown> {
      const c = token();
      // Yield only at complete value boundaries. Keep the decoder, inflater
      // and parser position, including partial UTF-8 and escape sequences.
      if (pageChanged) {
        pageChanged = false;
        yield;
      }
      if (c !== "{" && c !== "[") {
        if (!c || !'"-0123456789ntf'.includes(c)) return invalid();
        return scalar();
      }
      const end = endOfContainer(text, i);
      if (end !== -1) {
        const item: unknown = JSON.parse(text.slice(i, end));
        i = end;

        return share(item);
      }
      i++;
      const array = c === "[",
        endToken = array ? "]" : "}";
      const result: unknown[] = [],
        fields: Record<string, unknown> = {};
      if (token() !== endToken)
        for (;;) {
          if (array) result.push(yield* value());
          else {
            if (token() !== '"') return invalid();
            const field = scalar();
            if (token() !== ":") return invalid();
            i++;
            Object.defineProperty(fields, field, {
              value: yield* value(),
              writable: true,
              enumerable: true,
              configurable: true,
            });
          }
          if (token() === endToken) break;
          if (peek() !== ",") return invalid();
          i++;
        }
      i++;

      return share(array ? result : fields);
    }
    const result = yield* value();
    if (token()) return invalid();
    return share(result);
  }
  function read(input: Iterable<Uint8Array>) {
    const reader = steps(input);
    let step = reader.next();
    while (!step.done) step = reader.next();
    return step.value;
  }
  return Object.assign(read, {steps});
}

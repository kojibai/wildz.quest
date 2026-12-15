import { pinPlainProofData } from "./immutable-proof-data";
import { canonicalHistoryParts } from "./portable-card";

const invalid = (): never => { throw Error("wildz_png_proof_append_invalid"); };
const decoder = new TextDecoder("utf-8", {fatal: true, ignoreBOM: true});
const encoder = new TextEncoder();
const marker = encoder.encode('"turns":[');
const runLimit = 1024 * 1024;

function equal(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

// A canonical v1 checkpoint and its projection can each exceed a JS string.
// Keep the ordinary JSON representation and the ordinary proof verifier.
// This is for in-memory imports. It still materializes one array of turns.
export function decodeCarriedAppend(bytes: Uint8Array): Record<string, unknown> {
  if (bytes.length < 4 * runLimit) return JSON.parse(new TextDecoder().decode(bytes));
  let offset = 0;
  const shell: string[] = [];
  const arrays: unknown[][] = [];
  let prior: Uint8Array | undefined;
  for (let i = bytes.indexOf(34); i >= 0; i = bytes.indexOf(34, i + 1)) {
    if (bytes[i+1] !== 116 || !equal(bytes.subarray(i,i+marker.length),marker)) continue;
    // An escaped quote inside a JSON string cannot match the closing quote
    // of the marker. Only split complete array entries outside quoted text.
    const start = i + marker.length;
    shell.push(decoder.decode(bytes.subarray(offset,start)));
    const cuts = [start];
    let quoted = false, depth = 0;
    for (i = start; i < bytes.length; i++) {
      const b = bytes[i];
      if (quoted) {
        if (b === 92) i++;
        else if (b === 34) quoted = false;
      } else if (b === 34) quoted = true;
      else if (b === 91 || b === 123) depth++;
      else if (b === 93 && !depth) break;
      else if (b === 93 || b === 125) { if (--depth < 0) invalid(); }
      else if (b === 44 && !depth && i - cuts.at(-1)! >= runLimit) cuts.push(i + 1);
    }
    if (i >= bytes.length) invalid();
    offset = i;
    const body = bytes.subarray(start,i);
    if (prior && equal(body,prior)) {
      arrays.push(arrays.at(-1)!);
      continue;
    }
    prior = body;
    const turns: unknown[] = [];
    for (let n = 0; n < cuts.length; n++) {
      const end = n+1 < cuts.length ? cuts[n+1]! - 1 : i;
      const page: unknown[] = JSON.parse("[" + decoder.decode(bytes.subarray(cuts[n],end)) + "]");
      for (const turn of page) turns.push(turn);
    }
    if (!pinPlainProofData(turns)) invalid();
    arrays.push(turns);
  }
  if (!arrays.length) return JSON.parse(new TextDecoder().decode(bytes));
  shell.push(decoder.decode(bytes.subarray(offset)));
  let index = 0;
  const result = JSON.parse(shell.join(""), (key, value) =>
    key === "turns" && Array.isArray(value) && !value.length ? arrays[index++] : value);
  // No replacement, lost field, altered escaping or delimiter may change the
  // original canonical payload. Noncanonical JSON still uses the v1 reader.
  offset = 0;
  for (const part of canonicalHistoryParts(result)) {
    const run = encoder.encode(part);
    if (!equal(run,bytes.subarray(offset,offset+run.length))) return JSON.parse(new TextDecoder().decode(bytes));
    offset += run.length;
  }
  if (index !== arrays.length || offset !== bytes.length) return JSON.parse(new TextDecoder().decode(bytes));
  if (!pinPlainProofData(result)) invalid();
  return result;
}

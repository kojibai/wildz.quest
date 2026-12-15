import {
  appendReceizCompositeMerkleLeaf, createEmptyReceizCompositeMerkleState,
  createReceizCompositeFibonacciState, receizCompositeFibonacciDistancesUpTo,
  buildReceizCompositeBoundedTree, recoverReceizCompositeMerkleRoot
} from "@receiz/sdk";
import { validateCreatureObserverTurn } from "./creature-history";
import type { CreatureObserverMemoryTurn as Turn } from "./creature-history-types";
import { dialoguePageSize, dialogueQuery, dialogueWordFilter } from "./creature-dialogue-recall";
import { isAdmittedWildsCard } from "./admitted-inventory";
import { isLivingCardAsset } from "./living-card-types";
import { canonicalPortableCardJson, type PortableCardAsset } from "./portable-card";

// A slice of the held card's canonical observerMemory value. The expected
// head must come from the admitted card, never a directory or an API.
// This reader grants no card admission and stores no alternate transcript.
type Binding = Readonly<{assetId: string; headDigest: string | null; count: number}>;
type Page = {start: number; end: number; before: string | null; head: string; bits: Uint32Array};
const invalid = (): never => { throw Error("creature_observer_memory_invalid"); };
const decode = (bytes: ArrayBuffer) => new TextDecoder("utf-8", {fatal:true}).decode(bytes);
const chunkBytes = 128 * 1024;

async function* ranges(blob: Blob, from: number, until: number, signal?: AbortSignal, embedded = false) {
  // The producer writes ordinary canonical v1 JSON. Split only between
  // objects, never on a delimiter embedded in a quote or a split UTF-8 rune.
  // Decode the very bytes the scanner has read. Do not fetch each page
  // again during indexing or retain its text in the recall directory.
  const decoder = new TextDecoder("utf-8", {fatal:true,ignoreBOM:true});
  let text = "";
  let level = 0, quoted = false, escaped = false, start = from, records = 0;
  for (let pos = from; pos < until; pos += chunkBytes) {
    signal?.throwIfAborted();
    const bytes = new Uint8Array(await blob.slice(pos, Math.min(pos + chunkBytes, until)).arrayBuffer());
    let part = 0;
    for (let i = 0; i < bytes.length; i++) {
      const b = bytes[i]!;
      if (quoted) {
        if (escaped) escaped = false;
        else if (b === 92) escaped = true;
        else if (b === 34) quoted = false;
      } else if (b === 34) quoted = true;
      else if (embedded && b === 93 && level === 0) {
        if (decode(await blob.slice(pos+i,pos+i+2).arrayBuffer()) !== "]}" || (start === pos+i && start !== from)) invalid();
        if (start < pos+i) yield {start, end:pos+i, text:text + decoder.decode(bytes.subarray(part,i))};
        return;
      }
      else if (b === 123) level++;
      else if (b === 125) {
        if (--level < 0) invalid();
        if (!level) records++;
      } else if (b === 44 && !level && records === dialoguePageSize) {
        if (pos + i - start > dialoguePageSize * 24576) invalid();
        yield {start, end: pos + i, text:text + decoder.decode(bytes.subarray(part,i))};
        part = i + 1;
        text = "";
        start = pos + i + 1;
        records = 0;
      }
    }
    // A malformed object cannot force an unbounded slice or JSON.parse.
    if (pos + bytes.length - start > dialoguePageSize * 24576) invalid();
    text += decoder.decode(bytes.subarray(part),{stream:true});
  }
  if (embedded || quoted || level || (start === until && start !== from)) invalid();
  if (start < until) yield {start, end: until, text:text + decoder.decode()};
}

async function readPage(blob: Blob, range: Pick<Page,"start"|"end"|"before">, assetId: string) {
  if (range.end - range.start > dialoguePageSize * 24576) invalid();
  const text = decode(await blob.slice(range.start,range.end).arrayBuffer());
  return parsePage(text,range.before,assetId);
}

function parsePage(text:string, before:string | null, assetId:string) {
  const turns = JSON.parse("[" + text + "]") as Turn[];
  if (!turns.length || turns.length > dialoguePageSize) invalid();
  let previous = before;
  for (const turn of turns) {
    validateCreatureObserverTurn(turn, previous, assetId);
    previous = turn.digest;
  }
  return turns;
}

// Two small integer columns for duplicate detection during cold verification.
// Hash collisions always compare the actual ids. Neither a hash nor a filter
// can accept or reject a conversation. Discard the table before answering.
function uniqueIds(count: number) {
  const size = 2 ** Math.ceil(Math.log2(Math.max(2, count * 1.5)));
  const hashes = new Uint32Array(size), positions = new Uint32Array(size);
  return (value: string, position: number, resolve: (n:number) => Promise<string>) => {
    let hash = 2166136261;
    for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
    hash >>>= 0;
    function insert(slot: number): void | Promise<void> {
      while (positions[slot]) {
        if (hashes[slot] === hash) return resolve(positions[slot]! - 1).then(prior => {
          if (prior === value) invalid();
          return insert((slot + 1) % size);
        });
        slot = (slot + 1) % size;
      }
      hashes[slot] = hash;
      positions[slot] = position + 1;
    }
    return insert(hash % size);
  };
}

// Locate an exact canonical memory value inside a held carrier. The locator
// conveys no authority. Only an already admitted card can supply the head,
// and every turn from the byte range must lead back to that exact head.
export async function openAdmittedCardDialogue(blob: Blob, card: PortableCardAsset, signal?: AbortSignal) {
  if (!isAdmittedWildsCard(card) || !isLivingCardAsset(card)) throw Error("creature_observer_card_invalid");
  const memory = card.manifest.history?.projection.observerMemory;
  if (!memory) return;
  const binding = {assetId:card.id,headDigest:memory.headDigest,count:memory.turns.length};
  const marker = new TextEncoder().encode('"observerMemory":' + memoryPrefix(binding.headDigest));
  for (let pos = 0; pos < blob.size; pos += chunkBytes) {
    signal?.throwIfAborted();
    const bytes = new Uint8Array(await blob.slice(pos,pos+chunkBytes+marker.length-1).arrayBuffer());
    for (let i = bytes.indexOf(34); i >= 0 && i+marker.length <= bytes.length; i = bytes.indexOf(34,i+1)) {
      if (bytes[i+1] === 111 && marker.every((b,j) => bytes[i+j] === b)) {
        return readDialogue(blob,binding,pos+i+marker.length,true,signal);
      }
    }
  }
  invalid();
}

function memoryPrefix(headDigest: string | null) {
  return canonicalPortableCardJson({schema:"receiz.wildz.creature_observer_memory.v1",headDigest,turns:[]}).slice(0,-2);
}

export async function openCarriedDialogue(blob: Blob, binding: Binding, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const {headDigest, count} = binding;
  if (!Number.isSafeInteger(count) || count < 0 || count > blob.size / 256
    || (count === 0 ? headDigest !== null : !/^sha256:[a-f0-9]{64}$/.test(headDigest ?? ""))) invalid();
  const prefix = memoryPrefix(headDigest);
  if (decode(await blob.slice(0,prefix.length).arrayBuffer()) !== prefix ||
    decode(await blob.slice(-2).arrayBuffer()) !== "]}") invalid();
  return readDialogue(blob,binding,prefix.length,false,signal);
}

async function readDialogue(blob: Blob, {assetId, headDigest, count}: Binding, start: number, embedded: boolean, signal?: AbortSignal) {
  const pages: Page[] = [];
  const load = async (index: number) => {
    const page = pages[index]!;
    const turns = await readPage(blob,page,assetId);
    if (turns.at(-1)!.digest !== page.head) invalid();
    return turns;
  };
  let previous: string | null = null, length = 0;
  let checkId: ReturnType<typeof uniqueIds> | undefined = uniqueIds(count);
  let merkle = createEmptyReceizCompositeMerkleState();
  const checkpoints = new Map<number,string>([[0,merkle.root]]);
  const ordinals = receizCompositeFibonacciDistancesUpTo(count).map(distance=>count-distance);
  for await (const {start:pageStart,end,text} of ranges(blob, start, embedded ? blob.size : blob.size - 2, signal, embedded)) {
    signal?.throwIfAborted();
    if (end-pageStart > dialoguePageSize * 24576) invalid();
    const turns = parsePage(text,previous,assetId);
    if (length + turns.length > count || (length + turns.length < count && turns.length !== dialoguePageSize)) invalid();
    const resolve = async (n: number) => n >= length ? turns[n-length]!.turnId
      : (await load(Math.floor(n/dialoguePageSize)))[n % dialoguePageSize]!.turnId;
    for (let i = 0; i < turns.length; i++) {
      const collision = checkId(turns[i]!.turnId, length+i, resolve);
      if (collision) await collision;
    }
    const head = turns.at(-1)!.digest;
    pages.push({start:pageStart,end,before:previous,head,bits:dialogueWordFilter(turns)});
    // Match Showcase's bounded trees. Witnesses never outlive this page.
    const leaves = turns.map(turn=>turn.digest.slice(7));
    const tree = buildReceizCompositeBoundedTree(leaves);
    for (const n of ordinals) {
      const at = n-length-1;
      if (at < 0 || at >= leaves.length) continue;
      const leaf = leaves[at]!;
      if (recoverReceizCompositeMerkleRoot(leaf,tree.witnesses[at]!) !== tree.root) invalid();
      checkpoints.set(n,leaf);
    }
    merkle = appendReceizCompositeMerkleLeaf(merkle,tree.root);
    length += turns.length;
    previous = head;
  }
  checkId = undefined;
  if (previous !== headDigest || length !== count) invalid();
  signal?.throwIfAborted();
  const fibonacci = createReceizCompositeFibonacciState({
    operationCount:count,
    resolveArtifactDigest: n => checkpoints.get(n) ?? invalid()
  });
  return {
    count, merkle, fibonacci,
    async recall(owner: string, message: string, cancel?: AbortSignal) {
      const query = dialogueQuery(assetId,owner,message);
      if (!query) return;
      for (let i = pages.length - 1; i >= 0; i--) {
        cancel?.throwIfAborted();
        if (!query.possible(pages[i]!.bits)) continue;
        const match = query.find(await load(i));
        cancel?.throwIfAborted();
        if (match) return match;
      }
    }
  };
}

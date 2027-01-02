import { digestOpeningText } from "../../lib/performance/wildz-opening-digest";
import { createWildzImportTextDigest } from "../../lib/receiz/wildz-document-digest";
import {
  appendReceizCompositeMerkleLeaf, createEmptyReceizCompositeMerkleState,
  createReceizCompositeFibonacciState, digestReceizCompositeCanonical
} from "@receiz/sdk";
import { isLivingCardAsset } from "../play/living-card-types";
import { verifyCreatureHistoryCooperatively, resumeCreatureHistoryVerification } from "../play/creature-history";
import type { CreatureHistoryChain } from "../play/creature-history-types";
import { admitLocallySealedWildsInventory, isAdmittedWildsCard, isPinnedWildsInventory } from "../play/admitted-inventory";
import { pinPlainProofData, isDeeplyFrozenPlainProofData, takeOpeningCardText } from "../play/immutable-proof-data";
import { yieldOpeningPaint } from "../play/schedule-after-paint";
import { yieldWildzForeground } from "../../lib/performance/wildz-foreground-yield";
import type { PlayState } from "../play/game-state";
import { hasVerifiedWildsCard, rememberAdmittedWildsCardVerification, portableShaPrefix, type PortableCardAsset } from "../play/portable-card";
import type { WildzContinuityDatabase, WildzContinuityTransaction } from "../../lib/storage/wildz-indexed-db";

const SCHEMA = "receiz.wildz.inventory_memory.v1";
// Bump when canonical card admission rules change. Old memories then take the full verifier path once.
const VERIFIER = "wildz.card-admission.v1";
const KEY = "receiz.wildz.inventory_memory_key.v1";
// A crew can retain its native source beside the latest upload source. Each
// bounded coordinate also carries the original native ownership witness.
const MAX_COORDINATE_CHARS = 2048;
type Owner = { keyId: string; actorId: string };
type Memory = Owner & { order?: readonly string[]; schema: typeof SCHEMA; verifier: typeof VERIFIER; kind: string; coordinates: readonly string[]; digest: string; signature: Uint8Array };
const cardDigests = new WeakMap<PortableCardAsset, Promise<string>>();
const authenticatedHeads = new WeakSet<Memory>();

export function wildzInventoryMemoryKey(owner: Owner, kind = "inventory") {
  return `${SCHEMA}:${kind}:${encodeURIComponent(owner.keyId)}:${encodeURIComponent(owner.actorId)}`;
}

const encoder = new TextEncoder();
function bytes(value: string) { return encoder.encode(value).buffer; }
function head(memory: Omit<Memory, "signature">) {
  return bytes(JSON.stringify([memory.schema, memory.verifier, memory.kind, memory.coordinates, memory.keyId, memory.actorId, memory.digest]));
}
function isKey(value: unknown): value is CryptoKey {
  const key = value as Partial<CryptoKey> | null;
  const algorithm = key?.algorithm as Partial<HmacKeyAlgorithm> | undefined;
  return key?.type === "secret" && key.extractable === false && algorithm?.name === "HMAC"
    && algorithm.hash?.name === "SHA-256" && algorithm.length === 256
    && key.usages?.length === 2 && key.usages.includes("sign") && key.usages.includes("verify");
}
const hex = Array.from({ length: 256 }, (_, byte) => byte.toString(16).padStart(2, "0"));
async function digest(value: string, opening?: object) {
  const hash = new Uint8Array(await (opening
    ? digestOpeningText(value, opening)
    : crypto.subtle.digest("SHA-256", bytes(value))));
  if ("toHex" in hash && typeof hash.toHex === "function") return hash.toHex() as string;
  let result = "";
  for (let i = 0; i < hash.length; i++) result += hex[hash[i]];
  return result;
}
function cardDigest(card: PortableCardAsset, pinForRestore: boolean, hashText = digest) {
  let pending = cardDigests.get(card);
  if (!pending) {
    // A restore owns a fixed sequence of references. Pin each entire
    // card immediately before reading its bytes, within this batch.
    // Ordinary comparisons of mutable upload copies must stay uncached.
    const immutable = pinForRestore ? pinPlainProofData(card) : isDeeplyFrozenPlainProofData(card);
    if (pinForRestore && !immutable) throw Error("wildz_inventory_memory_not_plain");
    pending = hashText((pinForRestore && immutable ? takeOpeningCardText(card) : undefined) ?? JSON.stringify(card));
    if (immutable) {
      cardDigests.set(card, pending);
      const captured = pending;
      void pending.catch(() => { if (cardDigests.get(card) === captured) cardDigests.delete(card); });
    }
  }
  return pending;
}

// Overlap the same immutable pin and per-card work with delivery of the
// next private clone. Only the complete authenticated sequence can admit it.
export function prepareOpeningCards(rows: unknown[], opening?: object) {
  const hashText = opening ? (value: string) => digest(value, opening) : digest;
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    try { void cardDigest(row as PortableCardAsset, true, hashText); }
    catch { /* The ordinary reader handles unsupported data and canonical fallback. */ }
  }
}

async function inventoryDigest(inventory: readonly PortableCardAsset[], pinForRestore = false, coordinates?: string[], hashText = digest) {
  // Storage clones retain JSON field order. Reordered or changed bytes simply
  // miss this local memory and return to canonical admission, never gain authority.
  // Hash the same JSON sequence as v1, without retaining a second roster.
  let prefix = portableShaPrefix("[");
  let count = 0;
  const batch: Promise<string>[] = [];
  let started = performance.now();
  let paintAt = started + 12;
  let paint: Promise<void> | undefined;
  for (const card of inventory) {
    const pending = cardDigest(card, pinForRestore, hashText);
    batch.push(pending);
    if (batch.length >= 128 || count + batch.length === inventory.length || performance.now() - started >= 4) {
      const roots = await Promise.all(batch);
      coordinates?.push(...roots);
      prefix = prefix.append((count ? "," : "") + JSON.stringify(roots).slice(1, -1));
      count += batch.length;
      batch.length = 0;
      if (count < inventory.length && performance.now() - started >= 4) {
        // Request a paint at the first cooperative boundary. A paint while
        // awaiting the next batches already satisfies this slice. Waiting for
        // another one at its deadline adds a full frame on a large restore.
        const visible = pinForRestore && typeof document !== "undefined" && document.visibilityState === "visible";
        if (visible) paint ??= yieldOpeningPaint();
        else paint = undefined;
        if (paint && performance.now() >= paintAt) {
          await paint;
          paint = undefined;
          paintAt = performance.now() + 12;
        } else await yieldWildzForeground();
        started = performance.now();
      }
    }
  }
  return prefix.finish("]").slice(7);
}

// Commit verified child heads inside the existing device-authenticated
// inventory. The SDK frontier covers the eligible histories in card order.
// The card bytes still carry every event, including the intermediate ones.
const checkpointLeaves = new WeakMap<CreatureHistoryChain, string>();
function historyCheckpoint(inventory: readonly PortableCardAsset[]) {
  let frontier: ReturnType<typeof createEmptyReceizCompositeMerkleState> | undefined;
  const chains: CreatureHistoryChain[] = [];
  for (const card of inventory) {
    const chain = isLivingCardAsset(card) && card.manifest.history;
    if (!chain || chain.events.length <= 64) continue;
    let leaf = checkpointLeaves.get(chain);
    if (!leaf) {
      const fibonacci = createReceizCompositeFibonacciState({
        operationCount: chain.events.length,
        resolveArtifactDigest: n => (n === 0 ? chain.rootDigest : chain.events[n - 1]!.digest).slice(7)
      });
      leaf = digestReceizCompositeCanonical({
        assetId: card.id, root: chain.rootDigest, head: chain.headDigest, projection: chain.projectionDigest, fibonacci
      });
      if (isDeeplyFrozenPlainProofData(chain)) checkpointLeaves.set(chain, leaf);
    }
    frontier = appendReceizCompositeMerkleLeaf(frontier ?? createEmptyReceizCompositeMerkleState(), leaf);
    chains.push(chain);
  }
  return { chains, coordinates: frontier ? [frontier.algorithm, String(frontier.leafCount), frontier.root] : [] };
}

// This reader is the only path from a persisted inventory to reusable history
// verification. Neither a declared head nor a valid sibling authorizes reuse.
export async function authenticatedInventoryHistories(memory: Memory, inventory: readonly PortableCardAsset[]) {
  if (!authenticatedHeads.has(memory) || memory.kind !== "inventory" || !memory.coordinates.length) return null;
  const captured = Object.freeze([...inventory]);
  if (!await matchesWildzInventoryMemoryHead(memory, captured, true)) return null;
  const { chains, coordinates } = historyCheckpoint(captured);
  return coordinates.length === memory.coordinates.length && coordinates.every((value, i) => memory.coordinates[i] === value)
    ? chains : null;
}

// One previous successful write per kind and database. References are weak
// so retiring a crew or changing owner cannot pin an entire Vault in memory.
// This only elides identical writes. It never issues an admission or a key.
type LastWrite = { roster?: WeakRef<readonly PortableCardAsset[]>; cards: WeakRef<PortableCardAsset>[]; memory: Memory };
const writes = new WeakMap<WildzContinuityDatabase, Map<string, LastWrite>>();

function sameCoordinates(left: readonly string[], right: readonly string[]) {
  return left.length === right.length && left.every((item,i) => item === right[i]);
}

function sameStoredMemory(current: Memory | null, prior: Memory) {
  return current?.schema === prior.schema && current.verifier === prior.verifier && current.kind === prior.kind
    && current.keyId === prior.keyId && current.actorId === prior.actorId && current.digest === prior.digest
    && Array.isArray(current.coordinates) && sameCoordinates(prior.coordinates,current.coordinates)
    && current.signature instanceof Uint8Array && current.signature.length === prior.signature.length
    && prior.signature.every((byte,i) => byte === current.signature[i]);
}

/** Retain only an inventory already admitted by the actual card verifier.
 * This device-held authenticated head is an optimization, never portable authority.
 * Its bytes and key remain durable, independently of service-worker caches. */
export async function retainWildzInventoryMemory(database: WildzContinuityDatabase, owner: Owner,
  inventory: readonly PortableCardAsset[], options: { kind: "crew-custody"; coordinates: readonly string[] } | undefined = undefined) {
  const kind = options?.kind ?? "inventory";
  const last = writes.get(database)?.get(kind);
  const key = wildzInventoryMemoryKey(owner,kind);
  const cards = isPinnedWildsInventory(inventory) ? inventory : [...inventory];
  const custody = options && {kind:options.kind,coordinates:[...options.coordinates]};
  if (last && last.memory.keyId === owner.keyId && last.memory.actorId === owner.actorId &&
      (!custody || sameCoordinates(last.memory.coordinates,custody.coordinates)) &&
      (last.roster?.deref() === cards || (last.cards.length === cards.length &&
        last.cards.every((ref,i) => ref.deref() === cards[i] && isAdmittedWildsCard(cards[i]!))))) {
    // A different tab, restore or storage eviction can change the saved head.
    const current = await database.read<Memory>("meta",key);
    if (sameStoredMemory(current,last.memory)) return;
  }
  const memory = await prepareWildzInventoryMemory(database, owner, cards, custody);
  await database.transaction(["meta"], "readwrite", tx => tx.put("meta", memory, key));
  rememberWrite(database, memory, cards);
}

/** Prepare outside IndexedDB so a transfer and its authenticated custody checkpoint commit together. */
export async function prepareWildzInventoryMemory(database: WildzContinuityDatabase, owner: Owner,
  inventory: readonly PortableCardAsset[], options?: { kind: "crew-custody" | "crew-transfer"; coordinates: readonly string[] }) {
  return prepareMemory(database, owner, inventory, options);
}

// A carried card may be a historical revision, or in quarantine. Retain the
// verifier result only. Never give it an inventory handle or a custody role.
const carriedKind = "carried-cards";
type CarriedState = Partial<Pick<PlayState, "ownedWorldAdditions" | "quarantinedInventory">>;
function carriedCards(state: CarriedState) {
  const result: PortableCardAsset[] = [];
  const world = state.ownedWorldAdditions;
  for (const source of Object.values(world?.creations ?? {})) {
    for (const row of [...(Array.isArray(source?.history) ? source.history : []), source]) {
      const workers = row?.command?.workerSources;
      if (Array.isArray(workers)) for (const worker of workers) if (worker?.card) result.push(worker.card);
    }
  }
  for (const row of Object.values(world?.burrows ?? {})) if (row?.creature) result.push(row.creature);
  if (Array.isArray(state.quarantinedInventory)) for (const card of state.quarantinedInventory) result.push(card);
  return result;
}

export async function retainWildzCarriedCards(database: WildzContinuityDatabase, owner: Owner, state: CarriedState) {
  const cards = carriedCards(state);
  if (!cards.length) return;
  const last = writes.get(database)?.get(carriedKind);
  if (last && last.memory.keyId === owner.keyId && last.memory.actorId === owner.actorId &&
      last.cards.length === cards.length && last.cards.every((ref,i) => ref.deref() === cards[i])) return;
  const memory = await prepareMemory(database, owner, cards, { kind: carriedKind });
  await database.transaction(["meta"], "readwrite", tx => tx.put("meta", memory, wildzInventoryMemoryKey(owner, carriedKind)));
  rememberWrite(database, memory, cards);
}

function rememberWrite(database: WildzContinuityDatabase, memory: Memory, cards: readonly PortableCardAsset[]) {
  if (typeof WeakRef === "undefined") return;
  const byKind = writes.get(database) ?? new Map<string, LastWrite>();
  byKind.set(memory.kind, {memory, roster:isPinnedWildsInventory(cards) ? new WeakRef(cards) : undefined, cards:cards.map(card => new WeakRef(card))});
  writes.set(database, byKind);
}

// Only on the private storage/worker clone. Authenticated coordinates cover
// full card bytes, never just a claimed proof digest. A changed row cannot
// authorize itself or invalidate an unchanged sibling. World placement,
// custody, retirement and the quarantine filter still run normally.
export async function restoreWildzCarriedCards(database: WildzContinuityDatabase, owner: Owner, state: CarriedState) {
  const cards = carriedCards(state);
  if (!cards.length || cards.every(hasVerifiedWildsCard)) return true;
  const memory = await readWildzInventoryMemoryHead(database, owner, carriedKind);
  if (!memory) return false;
  const roots: string[] = [];
  const complete = await inventoryDigest(cards, true, roots) === memory.digest;
  const previous = complete ? undefined : new Set(memory.coordinates);
  for (const [i,card] of cards.entries()) {
    if (complete || previous?.has(roots[i]!)) rememberAdmittedWildsCardVerification(card);
  }
  if (complete) rememberWrite(database, memory, cards);
  return complete;
}

// One activation has three independently authenticated heads. Prepare the
// exact same v1 records outside IDB, then save the successful heads and
// the first local key together. A failed optional memory never rolls back
// the already committed player or grants admission to another group.
export async function retainWildzRestoredMemory(database: WildzContinuityDatabase, owner: Owner, state: PlayState,
  crew?: { cards: PortableCardAsset[]; coordinates: string[] }) {
  const existing = await database.read<unknown>("wrappingKeys", KEY);
  const key = existing === null ? await crypto.subtle.generateKey(
    { name:"HMAC",hash:"SHA-256",length:256 },false,["sign","verify"]) : existing;
  if (!isKey(key)) throw Error("wildz_inventory_memory_key_invalid");
  const groups: { cards: readonly PortableCardAsset[]; options?: Parameters<typeof prepareMemory>[3] }[] = [
    { cards:state.inventory }
  ];
  const carried = carriedCards(state);
  if (carried.length) groups.push({cards:carried,options:{kind:carriedKind}});
  if (crew) groups.push({cards:crew.cards,options:{kind:"crew-custody",coordinates:crew.coordinates}});
  const hashText = await createWildzImportTextDigest().catch(() => digest);
  const writes: { memory: Memory; cards: readonly PortableCardAsset[] }[] = [];
  for (const {cards,options} of groups) {
    const memory = await prepareMemory(database,owner,cards,options,key,hashText).catch(() => null);
    if (memory) writes.push({memory,cards});
  }
  if (!writes.length) return;
  const saved = await database.transaction(["meta","wrappingKeys"],"readwrite",async tx => {
    if (existing === null) {
      // Another tab may have won first enrollment. Never overwrite its key.
      if (await tx.get("wrappingKeys", KEY) !== null) return false;
      await tx.put("wrappingKeys",key,KEY);
    }
    for (const {memory} of writes) await tx.put("meta",memory,wildzInventoryMemoryKey(owner,memory.kind));
    return true;
  });
  if (saved) for (const {memory,cards} of writes) rememberWrite(database,memory,cards);
}

async function memoryKey(database: WildzContinuityDatabase, create: boolean) {
  let key = await database.read<unknown>("wrappingKeys", KEY);
  if (key === null && create) {
    const generated = await crypto.subtle.generateKey({ name: "HMAC", hash: "SHA-256", length: 256 }, false, ["sign", "verify"]);
    key = await database.transaction(["wrappingKeys"], "readwrite", async tx => {
      const current = await tx.get<unknown>("wrappingKeys", KEY);
      if (current !== null) return current;
      await tx.put("wrappingKeys", generated, KEY);
      return generated;
    });
  }
  if (!isKey(key)) throw Error("wildz_inventory_memory_key_invalid");
  return key;
}

// Studio has no inventory admission to issue. Bind each display recipe to
// its own exact original using the existing device key and head encoding.
// An order shares one key read, even when it contains many editions.
export async function prepareStudioReceiptMemories(database: WildzContinuityDatabase, owner: Owner,
  entries: readonly (readonly string[])[], createKey: boolean) {
  if (!entries.length) return [];
  const key = await memoryKey(database, createKey);
  const digest = await inventoryDigest([]);
  return Promise.all(entries.map(coordinates => signMemory(key, {
    schema: SCHEMA, verifier: VERIFIER, kind: "studio-receipt", coordinates,
    keyId: owner.keyId, actorId: owner.actorId, digest
  })));
}

async function signMemory<T extends Omit<Memory, "signature">>(key: CryptoKey, basis: T) {
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, head(basis)));
  return { ...basis, signature };
}

async function prepareMemory(database: WildzContinuityDatabase, owner: Owner,
  inventory: readonly PortableCardAsset[], options?: { kind: "crew-custody" | "crew-transfer"; coordinates: readonly string[] } | { kind: typeof carriedKind }, localKey?: CryptoKey, hashText = digest) {
  const carried = options?.kind === carriedKind;
  if (!Array.isArray(inventory) || !inventory.every(carried ? hasVerifiedWildsCard : isAdmittedWildsCard)) throw Error("wildz_inventory_memory_unadmitted");
  const captured = Object.freeze([...inventory]);
  const key = localKey ?? await memoryKey(database, true);
  const coordinates: string[] = [];
  const checkpoint = carried ? { coordinates } : options ?? historyCheckpoint(captured);
  // Only an exact, independently verified frozen chain may be remembered.
  // Newly appended chains already passed the incremental verifier.
  for (const history of "chains" in checkpoint ? checkpoint.chains : []) {
    const result = await verifyCreatureHistoryCooperatively(history, { now: () => performance.now(), yield: yieldWildzForeground });
    if (!result.ok) throw Error("wildz_inventory_history_invalid");
  }
  const contentDigest = await inventoryDigest(captured, false, carried ? coordinates : undefined, hashText);
  const basis = { schema: SCHEMA, verifier: VERIFIER, kind: options?.kind ?? "inventory", coordinates: [...checkpoint.coordinates],
    keyId: owner.keyId, actorId: owner.actorId, digest: contentDigest } as const;
  const signed = await signMemory(key, basis);
  // The order is only a lookup hint for assembling a complete predecessor
  // after an insertion. It cannot authenticate a card or modify the v1 head.
  return { ...signed, ...(options ? {} : { order: captured.map(card => card.id) }) };
}

export async function readWildzInventoryMemoryHead(database: WildzContinuityDatabase, owner: Owner, kind = "inventory",
  storageKey = wildzInventoryMemoryKey(owner, kind)) {
  try {
    const [source, key] = await database.transaction(["meta", "wrappingKeys"], "readonly", tx =>
      Promise.all([tx.get<Memory>("meta", storageKey), tx.get<unknown>("wrappingKeys", KEY)]));
    return authenticateHead(source, key, owner, kind);
  } catch { return null; }
}

export async function studioReceiptReader(database: WildzContinuityDatabase, owner: Owner, tx?: WildzContinuityTransaction) {
  const key = await (tx ? tx.get<unknown>("wrappingKeys", KEY) : database.read<unknown>("wrappingKeys", KEY)).catch(() => null);
  return (source: unknown) => authenticateHead(source as Memory | null, key, owner, "studio-receipt");
}

async function authenticateHead(source: Memory | null, key: unknown, owner: Owner, kind: string) {
  try {
    if (!source || source.schema !== SCHEMA || source.verifier !== VERIFIER || source.kind !== kind || source.keyId !== owner.keyId
      || source.actorId !== owner.actorId || !/^[a-f0-9]{64}$/.test(source.digest) || !Array.isArray(source.coordinates)
      || source.coordinates.some(value => typeof value !== "string" || value.length > MAX_COORDINATE_CHARS)
      || !(source.signature instanceof Uint8Array) || source.signature.length !== 32) return null;
    const memory = Object.freeze({ ...source, coordinates: Object.freeze([...source.coordinates]) });
    if (!isKey(key) || !await crypto.subtle.verify("HMAC", key, new Uint8Array(memory.signature).buffer, head(memory))) return null;
    authenticatedHeads.add(memory);
    return memory;
  } catch { return null; }
}

export async function matchesWildzInventoryMemoryHead(memory: Memory, inventory: readonly PortableCardAsset[], pinForRestore = false) {
  if (!authenticatedHeads.has(memory)) return false;
  return await inventoryDigest(inventory, pinForRestore) === memory.digest;
}

// A new worker can receive the first capture together with all previously
// held cards. Recover only the complete prior sequence. Even a forged order
// has to match every frozen byte and the original authenticated checkpoint.
// All remaining entries go through the normal card verifier.
export async function restoreWildzWorkerPredecessor(database: WildzContinuityDatabase, owner: Owner,
  inventory: PortableCardAsset[]) {
  const memory = await readWildzInventoryMemoryHead(database, owner);
  if (!memory) return;
  const order = memory.order;
  if (Array.isArray(order) && order.length && order.length <= inventory.length &&
      (order.length !== inventory.length || order.some((id,i)=>inventory[i]?.id !== id))) {
    const byId = new Map(inventory.map(card=>[card?.id,card]));
    const prior: PortableCardAsset[] = [];
    for (const id of order) {
      const card = byId.get(id);
      if (!card) break;
      prior.push(card);
      byId.delete(id);
    }
    if (prior.length === order.length && await restoreExactInventory(memory,prior)) return;
  }
  await restoreExactInventory(memory,inventory);
}

/** Authenticate the small previously admitted head and match the actual bytes.
 * A claimed digest/verified flag cannot replace either check. Nothing is cleared on a miss. */
export async function restoreWildzInventoryMemory(database: WildzContinuityDatabase, owner: Owner,
  inventory: PortableCardAsset[]): Promise<PortableCardAsset[] | null> {
  const memory = await readWildzInventoryMemoryHead(database, owner);
  return memory ? restoreExactInventory(memory,inventory) : null;
}

async function restoreExactInventory(memory: Memory, inventory: PortableCardAsset[]) {
  try {
    // Snapshot order before yielding. No card is admitted until every frozen
    // card matches the authenticated head, including the final batch.
    const captured = Object.freeze([...inventory]);
    // Prior saves and small inventories have no history checkpoint.
    const matched = memory.coordinates.length
      ? await resumeCreatureHistoryVerification(memory, captured)
      : await matchesWildzInventoryMemoryHead(memory, captured, true);
    if (!matched) return null;
    // Brand the cards, not the source array: normal legacy migration, causal
    // convergence and discovered-family recovery must still run below.
    admitLocallySealedWildsInventory([...captured]);
    return [...captured];
  } catch { return null; }
}

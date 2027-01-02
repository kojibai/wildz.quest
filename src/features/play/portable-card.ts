import { digestOpeningText } from "../../lib/performance/wildz-opening-digest";
import { isOrderedVaultJson, compareVaultFields } from "./vault-json";
import { isDeeplyFrozenPlainProofData } from "./immutable-proof-data";
import type { ReceizedAsset } from "@/types/domain";
import {
  CREATURE_CATALOG_VERSION,
  creatureForm,
  type CreatureFoil,
  type CreatureRarity,
  type CreatureStage,
  type CreatureStats
} from "./creature-catalog";
import { deriveCardVariant, deriveCardVariantV2, deriveCardVariantV3, displayCreatureName, variantSeedFor, type CardVariantTraits, type CardVariantTraitsV2, type CardVariantTraitsV3 } from "./card-variant";
import { deriveKaiCreatureBirth } from "./kai-creature-birth";
import { deriveKaiKlokMoment } from "./kai-klok-moment";
import { admitLegacyCard, appendLivingCardRevision, currentLivingGenome, currentRevision, verifyLivingCard } from "./living-card-proof";
import { isLivingCardAsset, type LivingCardAsset } from "./living-card-types";
import { deriveHeartboundPresentation } from "./heartbound-anime-genome";
import { validateLivingCreatureIdentity, type LivingCreatureIdentityV3 } from "./living-taxonomy";

export type PortableCardStatus = "sealed_local" | "verified" | "listed" | "suspended" | "revoked";

export function portableCardStatusLabel(status: PortableCardStatus) {
  return status === "sealed_local" || status === "verified"
    ? "verified"
    : status.replace("_", " ");
}

export type PortableCardVariant = {
  generatorVersion: 1;
  seed: string;
  traitsDigest: string;
  kaiPulse: string;
  battleTranscriptDigest: string;
  traits: CardVariantTraits;
} | {
  generatorVersion: 2;
  seed: string;
  traitsDigest: string;
  kaiPulse: string;
  battleTranscriptDigest: string;
  traits: CardVariantTraitsV2;
} | {
  generatorVersion: 3;
  seed: string;
  traitsDigest: string;
  kaiPulse: string;
  battleTranscriptDigest: string;
  traits: CardVariantTraitsV3;
};

export type PortableCardManifest = {
  schema: "receiz.wilds_card_manifest.v1";
  catalogVersion: typeof CREATURE_CATALOG_VERSION;
  assetId: string;
  formId: string;
  familyId: string;
  stage: CreatureStage;
  cardNumber: string;
  name: string;
  species: string;
  rarity: CreatureRarity;
  foil: CreatureFoil;
  stats: CreatureStats;
  abilityNames: readonly [string, string];
  ownerReceizId: string;
  encounterId: string;
  capturedAt: string;
  variant: PortableCardVariant;
  lineage: {
    rootAssetId: string;
    rootDigest: string;
    previousAssetId: string | null;
    previousDigest: string | null;
    evolvedAt: string | null;
    parentAssetIds?: [string, string];
    parentDigests?: [string, string];
    fusionSparkId?: string;
  };
};

export type LegacyPortableCardAsset = {
  id: string;
  status: PortableCardStatus;
  synchronizedAt: string | null;
  manifest: PortableCardManifest;
  proof: {
    kind: "receiz.wilds_local_seal.v1";
    digest: string;
    canonicalization: "receiz.sorted-json.v1";
    sealedAt: string;
  };
};

export type PortableCardAsset = LegacyPortableCardAsset | LivingCardAsset;

export type PortableCardVerification = {
  ok: boolean;
  errors: string[];
};

const admittedCardVerificationCache = new WeakSet<PortableCardAsset>();
const admittedVerification = Object.freeze({
  ok: true,
  errors: Object.freeze([]) as unknown as string[]
}) satisfies PortableCardVerification;
let cardVerificationExecutions = 0;
let admittedCardVerificationCacheHits = 0;
// Restore parsers can decode the same carried card in the Vault, player state
// and identity snapshot. Reuse successful verification only for identical full
// canonical content, never for an id or claimed digest alone. Bound retained
// text; immutable admitted objects keep the constant-time WeakSet path above.
const verifiedCardContent = new Map<string, true>();
const MAX_VERIFIED_CARD_CONTENT_CHARS = 8 * 1024 * 1024;
let verifiedCardContentChars = 0;
let verifiedCardContentHits = 0;

/** Records an exact immutable card object after an authoritative admission boundary verified it. */
export function rememberAdmittedWildsCardVerification(asset: PortableCardAsset) {
  admittedCardVerificationCache.add(asset);
}

/** Verification of the exact object only. This does not establish ownership or playability. */
export function hasVerifiedWildsCard(asset: PortableCardAsset) {
  return admittedCardVerificationCache.has(asset) && isDeeplyFrozenPlainProofData(asset);
}

export function wildsCardVerificationDiagnostics() {
  return Object.freeze({
    executions: cardVerificationExecutions,
    admittedCacheHits: admittedCardVerificationCacheHits,
    contentCacheHits: verifiedCardContentHits
  });
}

// Wildz v1 portable JSON predates the SDK's v122 encoding. Keep the
// original US-English field order and JSON's integer-index ordering on
// every host. Never use a device's default language for proof bytes.
export const comparePortableFields = compareVaultFields;

// Replaying each growing projection repeatedly sorts the same immutable
// turns. Only reuse the private sorted value, never a digest or admission.
// The final JSON encoding and every digest comparison still run in full.
const sortedHistoryValues = new WeakMap<object, unknown>();
// Placement repeatedly encodes the same coordinate, lot and command layouts.
// Keep only small field permutations. Never retain a value or trust the first
// field as a match. Object.entries snapshots getters in the original order.
type FieldOrder = {keys:string[]; indices:number[]};
const fieldOrders = new Map<string,FieldOrder>();
function portableFieldOrder(entries:[string,unknown][]) {
  if (entries.length < 2 || entries.length > 40) return;
  const first = entries[0][0];
  const saved = fieldOrders.get(first);
  if (saved && saved.keys.length === entries.length) {
    let i = 0;
    while (i < entries.length && saved.keys[i] === entries[i][0]) i++;
    if (i === entries.length) return saved.indices;
  }
  // Unusual fields use Object.fromEntries, including the __proto__ data key.
  if (entries.some(([key]) => key.length > 64 || key in Object.prototype)) return;
  const keys = entries.map(pair => pair[0]);
  const indices = keys.map((_, i) => i).sort((a,b) => comparePortableFields(keys[a],keys[b]));
  if (fieldOrders.size >= 192) fieldOrders.clear();
  fieldOrders.set(first,{keys,indices});
  return indices;
}

function canonicalValue(value: unknown, retain = true, compare = comparePortableFields): unknown {
  if (compare === comparePortableFields && value && typeof value === "object" && isOrderedVaultJson(value)) return value;
  // Construction plans carry thousands of mesh coordinates. Copy scalar
  // values directly while preserving sparse array and JSON number semantics.
  if (Array.isArray(value)) return value.map(child =>
    child !== null && typeof child === "object" ? canonicalValue(child, retain, compare) : child);
  if (value && typeof value === "object") {
    const prior = compare === comparePortableFields && sortedHistoryValues.get(value);
    if (prior) return prior;
    // Object.entries owns these pairs. Reuse them in canonical order without
    // allocating a second tree of pairs or touching the caller's proof.
    const entries = Object.entries(value as Record<string, unknown>);
    const order = compare === comparePortableFields ? portableFieldOrder(entries) : undefined;
    let sorted: Record<string,unknown>;
    if (order) {
      sorted = {};
      for (const index of order) {
        const [name,child] = entries[index];
        sorted[name] = child !== null && typeof child === "object" ? canonicalValue(child,retain,compare) : child;
      }
    } else {
      entries.sort((left, right) => compare(left[0], right[0]));
      for (let i = 0; i < entries.length; i++) {
        const child = entries[i][1];
        if (child !== null && typeof child === "object") entries[i][1] = canonicalValue(child, retain, compare);
      }
      sorted = Object.fromEntries(entries);
    }
    if (retain && compare === comparePortableFields && (sorted.schema === "receiz.wildz.creature_observer_turn.v1"
      || sorted.schema === "receiz.wildz.creature_history_event.v1")
      && isDeeplyFrozenPlainProofData(value)) sortedHistoryValues.set(value,sorted);
    return sorted;
  }
  return value;
}

export function canonicalPortableCardJson(value: unknown) {
  return JSON.stringify(canonicalValue(value));
}

// The same v1 canonical bytes, including integer-key order, optional fields
// and nested legacy checkpoints. Keep only one small run of turns encoded.
// Do not retain a second sorted object graph for the lifetime of the card.
export const dialogueStreamingThreshold = 4096;
// Stream individual world rows as well. A single combined canonical copy
// of every build and event can be larger than the rest of the Vault.
const historyBranches = new Set(["player", "playState", "ownedWorldAdditions", "creations", "creationEvents", "inventory", "personalEvents", "receipts", "asset","manifest","history","projection","observerMemory","memory",
  "events","eventLedger","effects","turns","observedTurns"]);

export function canonicalHistoryParts(value: unknown, key = "") {
  return historyParts(value, key, comparePortableFields);
}

// Capture the exact payload bytes emitted by the same portable encoder for
// the construction receipt. Neither the sorted tree nor the bytes escape
// the current verification.
export function canonicalEventWithReceipt(value:object, receipt:{payload?:string}) {
  return [...historyParts(value,"",comparePortableFields,receipt)].join("");
}

function* historyParts(value: unknown, key: string, compare: typeof comparePortableFields, receipt?:{payload?:string}): Generator<string> {
  if (Array.isArray(value)) {
    yield "[";
    if (key === "turns" || key === "observedTurns") {
      for (let i = 0; i < value.length; i += 64) {
        const run = JSON.stringify(canonicalValue(value.slice(i,i+64),false,compare));
        yield (i ? "," : "") + run.slice(1,-1);
      }
    } else {
      for (let i = 0; i < value.length; i++) {
        if (i) yield ",";
        yield* historyParts(value[i] ?? null,"",compare);
      }
    }
    yield "]";
  } else if (value && typeof value === "object") {
    const fields = Object.fromEntries(Object.entries(value).sort(([a],[b]) => compare(a,b)));
    yield "{";
    let comma = "";
    for (const [field, child] of Object.entries(fields)) {
      if (child === undefined || typeof child === "function" || typeof child === "symbol") continue;
      yield comma + JSON.stringify(field) + ":";
      if (historyBranches.has(field) || key === "creations" || key === "creationEvents"
        || field === "record" || field === "command" || field === "constitutionalCommand"
        || field === "workerSources" || field === "card" || (field === "payload" && !receipt))
        yield* historyParts(child,field,compare);
      else {
        const encoded = JSON.stringify(canonicalValue(child,true,compare));
        if (receipt && field==="payload") receipt.payload=encoded;
        yield encoded;
      }
      comma = ",";
    }
    yield "}";
  } else yield canonicalPortableCardJson(value);
}

export function carriedHistoryDigestSteps(value: unknown) {
  return digestSteps(historyParts(value, "", comparePortableFields));
}

function* digestSteps(parts: Iterable<string>): Generator<undefined,string> {
  const hash = initialSha();
  const encoder = new TextEncoder();
  let buffer: Uint8Array | undefined;
  let total = 0, used = 0, pending = "";
  for (const part of parts) {
    pending += part;
    if (pending.length < 8192) continue;
    buffer ??= new Uint8Array(32768);
    while (pending) {
      const {read, written} = encoder.encodeInto(pending, buffer.subarray(used));
      used += written;
      pending = pending.slice(read);
      if (buffer.length - used < 4) {
        const complete = used - used % 64;
        sha256Blocks(buffer.subarray(0,complete), hash, total, false);
        buffer.copyWithin(0,complete,used);
        total += complete;
        used -= complete;
        yield;
      }
    }
  }
  if (!buffer) return sha256PortableBasis(pending);
  if (pending) {
    const tail = encoder.encode(pending);
    if (used + tail.length > buffer.length) {
      const complete = used - used % 64;
      sha256Blocks(buffer.subarray(0,complete), hash, total, false);
      buffer.copyWithin(0,complete,used);
      used -= complete;
      total += complete;
    }
    buffer.set(tail, used);
    used += tail.length;
  }
  sha256Blocks(buffer.subarray(0, used), hash, total, true);
  return hexSha(hash);
}

export function digestCarriedHistory(value: unknown) {
  return finishDigest(carriedHistoryDigestSteps(value));
}

// Some v3 players were written with the POSIX host order. Only read this
// historical format on mismatch. Preserve the original bytes and digest,
// and never mix a legacy traversal with the immutable English cache.
export function matchesPlayerVaultDigest(value: {schema: string}, digest: string) {
  const check = playerVaultDigestSteps(value,digest);
  let step = check.next();
  while (!step.done) step = check.next();
  return step.value;
}

export function* playerVaultDigestSteps(value: {schema:string},digest:string): Generator<undefined,boolean> {
  if (value.schema !== "receiz.wilds_player_vault.v3" || !/^sha256:[a-f0-9]{64}$/.test(digest)) return false;
  if ((yield* carriedHistoryDigestSteps(value)) === digest) return true;
  const posix = new Intl.Collator("en-US-u-va-posix");
  return posix.resolvedOptions().locale.includes("posix")
    && (yield* digestSteps(historyParts(value, "", posix.compare))) === digest;
}

function finishDigest(steps: Generator<undefined,string>) {
  let next = steps.next();
  while (!next.done) next = steps.next();
  return next.value;
}

function rotateRight(value: number, amount: number) {
  return (value >>> amount) | (value << (32 - amount));
}

// Small synchronous SHA-256 implementation keeps offline capture available in browsers and tests.
// The native operation is available offline. Keep only one digest in flight,
// with the same portable algorithm if Web Crypto is unavailable or rejected.
export async function backgroundDigest(json: string, opening?: object) {
  try {
    const hash = await (opening
      ? digestOpeningText(json, opening)
      : globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(json)));
    return "sha256:" + Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2,"0")).join("");
  } catch {
    return sha256PortableBasis(json);
  }
}

// The sync hash consumes the view before returning. Never retain the
// encoded text or allocate a fresh byte array per projection.
const portableEncoder = new TextEncoder();
const portableUtf8 = new Uint8Array(32768);
export function sha256PortableBasis(input: string) {
  if (typeof input !== "string") return sha256PortableBytes(portableEncoder.encode(input));
  if (input.length < portableUtf8.length) {
    const { read, written } = portableEncoder.encodeInto(input, portableUtf8);
    if (read === input.length) {
      const digest = sha256PortableBytes(portableUtf8.subarray(0, written));
      portableUtf8.fill(0, 0, written);
      return digest;
    }
    portableUtf8.fill(0, 0, written);
  }
  return finishDigest(digestSteps([input]));
}

const sha256Constants = new Int32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
]);

function sha256Blocks(bytes: Uint8Array, hash: number[], previousBytes: number, final: boolean) {
  const bitLength = (previousBytes + bytes.length) * 8;
  const remainder = bytes.length % 64;
  const completeLength = bytes.length - remainder;
  const tail = new Uint8Array(final ? (remainder < 56 ? 64 : 128) : 0);
  const padding = new DataView(tail.buffer);
  if (final) {
    tail.set(bytes.subarray(completeLength));
    tail[remainder] = 0x80;
    padding.setUint32(tail.length - 8, Math.floor(bitLength / 0x1_0000_0000));
    padding.setUint32(tail.length - 4, bitLength >>> 0);
  }
  const source = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  const words = new Int32Array(64);
  for (let offset = 0; offset < completeLength + tail.length; offset += 64) {
    const block = offset < completeLength ? source : padding;
    const start = offset < completeLength ? offset : offset - completeLength;
    for (let index = 0; index < 16; index += 1) {
      words[index] = block.getInt32(start + index * 4);
    }
    for (let index = 16; index < 64; index += 1) {
      const s0 = rotateRight(words[index - 15]!, 7) ^ rotateRight(words[index - 15]!, 18) ^ (words[index - 15]! >>> 3);
      const s1 = rotateRight(words[index - 2]!, 17) ^ rotateRight(words[index - 2]!, 19) ^ (words[index - 2]! >>> 10);
      words[index] = (words[index - 16]! + s0 + words[index - 7]! + s1) >>> 0;
    }
    // All working words wrap modulo 2^32. Keep the inner rounds in
    // signed integer lanes and convert only the final state to unsigned.
    let a = hash[0]! | 0, b = hash[1]! | 0, c = hash[2]! | 0, d = hash[3]! | 0;
    let e = hash[4]! | 0, f = hash[5]! | 0, g = hash[6]! | 0, h = hash[7]! | 0;
    for (let index = 0; index < 64; index += 1) {
      const sum1 = (rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25)) | 0;
      const choice = ((e & f) ^ (~e & g)) | 0;
      const temp1 = (h + sum1 + choice + sha256Constants[index]! + words[index]!) | 0;
      const sum0 = (rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22)) | 0;
      const majority = ((a & b) ^ (a & c) ^ (b & c)) | 0;
      const temp2 = (sum0 + majority) | 0;
      h = g; g = f; f = e; e = (d + temp1) | 0; d = c; c = b; b = a; a = (temp1 + temp2) | 0;
    }
    // Avoid a temporary array for each 64 bytes of a carried history.
    hash[0] = (hash[0]! + a!) >>> 0;
    hash[1] = (hash[1]! + b!) >>> 0;
    hash[2] = (hash[2]! + c!) >>> 0;
    hash[3] = (hash[3]! + d!) >>> 0;
    hash[4] = (hash[4]! + e!) >>> 0;
    hash[5] = (hash[5]! + f!) >>> 0;
    hash[6] = (hash[6]! + g!) >>> 0;
    hash[7] = (hash[7]! + h!) >>> 0;
  }
}

const initialSha = () => [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
export function sha256PortableBytes(bytes: Uint8Array) {
  const hash = initialSha();
  sha256Blocks(bytes, hash, 0, true);
  return hexSha(hash);
}

// Carry only complete SHA-256 blocks and at most 63 unpadded bytes. Callers
// can branch an immutable prefix. No digest or verification result is reused.
type PortableShaPrefix = { append(next:string):PortableShaPrefix; finish(next:string):string };
export function portableShaPrefix(text: string): PortableShaPrefix {
  return prefix(initialSha(), 0, new TextEncoder().encode(text));
}
function prefix(hash:number[], previousBytes:number, bytes:Uint8Array) {
  sha256Blocks(bytes, hash, previousBytes, false);
  const complete=bytes.length-bytes.length%64;
  const remainder=bytes.slice(complete);
  const length=previousBytes+complete;
  function join(next:string) {
    const chunk=new TextEncoder().encode(next);
    if (!remainder.length) return chunk;
    const combined=new Uint8Array(remainder.length+chunk.length);
    combined.set(remainder);
    combined.set(chunk,remainder.length);
    return combined;
  }
  return {
    append(next:string): PortableShaPrefix { return prefix(hash.slice(),length,join(next)); },
    finish(next:string) {
      const out=hash.slice();
      sha256Blocks(join(next),out,length,true);
      return hexSha(out);
    }
  };
}

function hexSha(hash:number[]) {
  return `sha256:${hash.map((value) => value.toString(16).padStart(8, "0")).join("")}`;
}

function assetIdFor(input: { ownerReceizId: string; formId: string; encounterId: string }) {
  return `wilds:${sha256PortableBasis(canonicalPortableCardJson(input)).slice(7, 31)}`;
}

function manifestDigest(manifest: unknown) {
  return sha256PortableBasis(canonicalPortableCardJson(manifest));
}

export function sealCollectedCard(input: {
  formId: string;
  ownerReceizId: string;
  encounterId: string;
  capturedAt: string;
  kaiPulse?: string;
  battleTranscriptDigest?: string;
  generatorVersion?: 1 | 2;
  lineage?: { parentAssetIds: readonly [string, string]; inheritedSignals: readonly string[] };
}): LegacyPortableCardAsset {
  const form = creatureForm(input.formId);
  if (!form || form.stage !== 1) throw new Error("wilds_capture_base_form_required");
  const ownerReceizId = input.ownerReceizId.trim();
  if (!ownerReceizId) throw new Error("wilds_card_owner_required");
  if (!input.encounterId.trim()) throw new Error("wilds_card_encounter_required");
  if (!Number.isFinite(Date.parse(input.capturedAt))) throw new Error("wilds_card_capture_time_invalid");
  const assetId = assetIdFor({ ownerReceizId, formId: form.id, encounterId: input.encounterId });
  const generatorVersion = input.generatorVersion ?? 1;
  const kaiMoment = generatorVersion === 2 ? deriveKaiKlokMoment({ occurredAt: input.capturedAt, authority: "admitted" }) : null;
  const kaiPulse = kaiMoment ? String(kaiMoment.pulse) : input.kaiPulse ?? String(Date.parse(input.capturedAt));
  const battleTranscriptDigest = input.battleTranscriptDigest ?? "sha256:none";
  const variantBasis = {
    formId: form.id,
    encounterId: input.encounterId,
    ownerReceizId,
    capturedAt: input.capturedAt,
    kaiPulse,
    battleTranscriptDigest
  };
  const variantSeed = variantSeedFor(variantBasis, generatorVersion);
  const birthProfile = kaiMoment ? deriveKaiCreatureBirth({
    form,
    moment: kaiMoment,
    seed: variantSeed,
    ...(input.lineage ? { lineage: { parentIds: input.lineage.parentAssetIds, inheritedSignals: input.lineage.inheritedSignals } } : {})
  }) : null;
  const variantTraits = birthProfile ? deriveCardVariantV2(variantSeed, birthProfile) : deriveCardVariant(variantSeed, 1);
  const manifest: PortableCardManifest = {
    schema: "receiz.wilds_card_manifest.v1",
    catalogVersion: CREATURE_CATALOG_VERSION,
    assetId,
    formId: form.id,
    familyId: form.familyId,
    stage: form.stage,
    cardNumber: form.cardNumber,
    name: birthProfile?.name.display ?? displayCreatureName(form.id, form.name),
    species: birthProfile?.species.display ?? form.species,
    rarity: form.rarity,
    foil: form.foil,
    stats: { ...(birthProfile?.adjustedStats ?? form.stats) },
    abilityNames: [form.abilities[0].name, form.abilities[1].name],
    ownerReceizId,
    encounterId: input.encounterId,
    capturedAt: input.capturedAt,
    variant: generatorVersion === 2
      ? {
          generatorVersion: 2,
          seed: variantSeed,
          traitsDigest: sha256PortableBasis(canonicalPortableCardJson(variantTraits)),
          kaiPulse,
          battleTranscriptDigest,
          traits: variantTraits as CardVariantTraitsV2
        }
      : {
          generatorVersion: 1,
          seed: variantSeed,
          traitsDigest: sha256PortableBasis(canonicalPortableCardJson(variantTraits)),
          kaiPulse,
          battleTranscriptDigest,
          traits: variantTraits
        },
    lineage: {
      rootAssetId: assetId,
      rootDigest: "self",
      previousAssetId: null,
      previousDigest: null,
      evolvedAt: null,
      ...(input.lineage ? { parentAssetIds: [...input.lineage.parentAssetIds].sort() as [string, string] } : {})
    }
  };
  const digest = manifestDigest(manifest);
  manifest.lineage.rootDigest = digest;
  const finalDigest = manifestDigest(manifest);
  manifest.lineage.rootDigest = finalDigest;
  const proofDigest = manifestDigest(manifest);
  return {
    id: assetId,
    status: "sealed_local",
    synchronizedAt: null,
    manifest,
    proof: {
      kind: "receiz.wilds_local_seal.v1",
      digest: proofDigest,
      canonicalization: "receiz.sorted-json.v1",
      sealedAt: input.capturedAt
    }
  };
}

export function sealDiscoveredCard(input: {
  identity: LivingCreatureIdentityV3;
  formId: string;
  ownerReceizId: string;
  capturedAt: string;
  battleTranscriptDigest?: string;
  lineage?: { parentAssetIds: readonly [string, string] };
}): LegacyPortableCardAsset {
  const form = creatureForm(input.formId);
  const ownerReceizId = input.ownerReceizId.trim();
  const identity = structuredClone(input.identity);
  if (!form || form.stage !== 1) throw new Error("wilds_capture_base_form_required");
  if (!ownerReceizId || ownerReceizId !== identity.discovery.ownerScope) throw new Error("wilds_discovery_owner_mismatch");
  if (!validateLivingCreatureIdentity(identity).ok) throw new Error("wilds_discovery_identity_invalid");
  if (identity.family.id !== form.familyId || identity.anatomy.body !== form.anatomy.body || identity.anatomy.detail !== form.anatomy.detail) throw new Error("wilds_discovery_form_mismatch");
  const capturedAtMs = Date.parse(input.capturedAt);
  if (!Number.isFinite(capturedAtMs) || capturedAtMs < Date.parse(identity.discoveredAt)) throw new Error("wilds_card_capture_time_invalid");
  const battleTranscriptDigest = input.battleTranscriptDigest ?? "sha256:none";
  const kaiPulse = String(identity.discovery.kaiPulse);
  const variantBasis = {
    formId: form.id,
    encounterId: identity.encounterId,
    ownerReceizId,
    capturedAt: input.capturedAt,
    kaiPulse,
    battleTranscriptDigest
  };
  const seed = variantSeedFor(variantBasis, 3);
  const traits = deriveCardVariantV3(seed, identity);
  const assetId = assetIdFor({ ownerReceizId, formId: form.id, encounterId: identity.encounterId });
  const manifest: PortableCardManifest = {
    schema: "receiz.wilds_card_manifest.v1",
    catalogVersion: CREATURE_CATALOG_VERSION,
    assetId,
    formId: form.id,
    familyId: form.familyId,
    stage: form.stage,
    cardNumber: form.cardNumber,
    name: identity.name.display,
    species: identity.species.name,
    rarity: form.rarity,
    foil: form.foil,
    stats: { ...form.stats },
    abilityNames: [form.abilities[0].name, form.abilities[1].name],
    ownerReceizId,
    encounterId: identity.encounterId,
    capturedAt: input.capturedAt,
    variant: {
      generatorVersion: 3,
      seed,
      traitsDigest: sha256PortableBasis(canonicalPortableCardJson(traits)),
      kaiPulse,
      battleTranscriptDigest,
      traits
    },
    lineage: {
      rootAssetId: assetId,
      rootDigest: "self",
      previousAssetId: null,
      previousDigest: null,
      evolvedAt: null,
      ...(input.lineage ? { parentAssetIds: [...input.lineage.parentAssetIds].sort() as [string, string] } : {})
    }
  };
  manifest.lineage.rootDigest = manifestDigest(manifest);
  manifest.lineage.rootDigest = manifestDigest(manifest);
  return {
    id: assetId,
    status: "sealed_local",
    synchronizedAt: null,
    manifest,
    proof: {
      kind: "receiz.wilds_local_seal.v1",
      digest: manifestDigest(manifest),
      canonicalization: "receiz.sorted-json.v1",
      sealedAt: input.capturedAt
    }
  };
}

export function verifyPortableCard(asset: PortableCardAsset): PortableCardVerification {
  const errors: string[] = [];
  const manifest = asset.manifest;
  const form = creatureForm(manifest.formId);
  if (manifest.schema !== "receiz.wilds_card_manifest.v1") errors.push("schema_invalid");
  if (manifest.catalogVersion !== CREATURE_CATALOG_VERSION) errors.push("catalog_version_invalid");
  if (!form) errors.push("form_unknown");
  if (!manifest.ownerReceizId.trim()) errors.push("owner_required");
  if (manifest.assetId !== asset.id) errors.push("asset_id_mismatch");
  if (form) {
    if (manifest.familyId !== form.familyId || manifest.stage !== form.stage || manifest.cardNumber !== form.cardNumber) errors.push("catalog_identity_mismatch");
    if (canonicalPortableCardJson(manifest.abilityNames) !== canonicalPortableCardJson(form.abilities.map((ability) => ability.name))) errors.push("abilities_mismatch");
  }
  if (form && manifest.variant) {
    const version = manifest.variant.generatorVersion;
    if (version !== 1 && version !== 2 && version !== 3) {
      errors.push("variant_version_invalid");
      return { ok: false, errors };
    }
    const expectedSeed = variantSeedFor({
      formId: manifest.formId,
      encounterId: manifest.encounterId,
      ownerReceizId: manifest.ownerReceizId,
      capturedAt: manifest.capturedAt,
      kaiPulse: manifest.variant.kaiPulse,
      battleTranscriptDigest: manifest.variant.battleTranscriptDigest
    }, version);
    let expectedTraits: CardVariantTraits | CardVariantTraitsV2 | CardVariantTraitsV3;
    if (version === 2) {
      try {
        const moment = deriveKaiKlokMoment({ occurredAt: manifest.capturedAt, authority: "admitted" });
        const storedProfile = manifest.variant.traits.birthProfile;
        const profile = deriveKaiCreatureBirth({
          form,
          moment,
          seed: expectedSeed,
          ...(manifest.lineage.parentAssetIds && storedProfile.lineage ? {
            lineage: {
              parentIds: manifest.lineage.parentAssetIds,
              inheritedSignals: storedProfile.lineage.inheritedSignals
            }
          } : {})
        });
        expectedTraits = deriveCardVariantV2(expectedSeed, profile);
        if (manifest.variant.kaiPulse !== String(moment.pulse)) errors.push("kai_pulse_mismatch");
        if (canonicalPortableCardJson(manifest.stats) !== canonicalPortableCardJson(profile.adjustedStats)) errors.push("stats_mismatch");
        if (manifest.name !== profile.name.display) errors.push("name_mismatch");
        if (manifest.species !== profile.species.display) errors.push("species_mismatch");
        const catalogTotal = Object.values(form.stats).reduce((sum, value) => sum + value, 0);
        const manifestTotal = Object.values(manifest.stats).reduce((sum, value) => sum + value, 0);
        if (catalogTotal !== manifestTotal) errors.push("stats_total_mismatch");
      } catch {
        expectedTraits = manifest.variant.traits;
        errors.push("kai_birth_invalid");
      }
    } else if (version === 3) {
      const identity = manifest.variant.traits.identity;
      try {
        if (!validateLivingCreatureIdentity(identity).ok) errors.push("discovery_identity_invalid");
        if (identity.encounterId !== manifest.encounterId || identity.discovery.ownerScope !== manifest.ownerReceizId) errors.push("discovery_identity_mismatch");
        if (identity.family.id !== form.familyId || identity.anatomy.body !== form.anatomy.body || identity.anatomy.detail !== form.anatomy.detail) errors.push("discovery_form_mismatch");
        if (manifest.name !== identity.name.display || manifest.species !== identity.species.name) errors.push("discovery_name_mismatch");
        if (manifest.variant.kaiPulse !== String(identity.discovery.kaiPulse)) errors.push("kai_pulse_mismatch");
        if (Date.parse(manifest.capturedAt) < Date.parse(identity.discoveredAt)) errors.push("capture_before_discovery");
        if (canonicalPortableCardJson(manifest.stats) !== canonicalPortableCardJson(form.stats)) errors.push("stats_mismatch");
        expectedTraits = deriveCardVariantV3(expectedSeed, identity);
      } catch {
        expectedTraits = manifest.variant.traits;
        errors.push("discovery_identity_invalid");
      }
    } else {
      expectedTraits = deriveCardVariant(expectedSeed, 1);
      if (canonicalPortableCardJson(manifest.stats) !== canonicalPortableCardJson(form.stats)) errors.push("stats_mismatch");
    }
    if (manifest.variant.seed !== expectedSeed) errors.push("variant_seed_mismatch");
    if (canonicalPortableCardJson(manifest.variant.traits) !== canonicalPortableCardJson(expectedTraits)) errors.push("variant_traits_mismatch");
    if (manifest.variant.traitsDigest !== sha256PortableBasis(canonicalPortableCardJson(expectedTraits))) errors.push("variant_digest_mismatch");
  } else {
    errors.push("variant_required");
  }
  if (asset.proof.digest !== manifestDigest(manifest)) errors.push("digest_mismatch");
  return { ok: errors.length === 0, errors };
}

export function verifyAnyWildsCard(
  asset: PortableCardAsset,
  options: { useContentCache?: boolean } = {}
): PortableCardVerification {
  if (admittedCardVerificationCache.has(asset)) {
    admittedCardVerificationCacheHits += 1;
    return admittedVerification;
  }
  // Direct admission retains the exact frozen object. Its required manifest
  // digest is still checked below; a second full-card encoding adds no reuse.
  const large = isLivingCardAsset(asset) && (asset.manifest.history?.projection?.observerMemory?.turns?.length ?? 0) >= dialogueStreamingThreshold;
  const content = options.useContentCache === false || large ? null : canonicalPortableCardJson(asset);
  if (content !== null && verifiedCardContent.has(content)) {
    if (isDeeplyFrozenPlainProofData(asset)) admittedCardVerificationCache.add(asset);
    verifiedCardContentHits += 1;
    return admittedVerification;
  }
  cardVerificationExecutions += 1;
  const result = isLivingCardAsset(asset) ? verifyLivingCard(asset) : verifyPortableCard(asset);
  if (result.ok && isDeeplyFrozenPlainProofData(asset)) admittedCardVerificationCache.add(asset);
  if (result.ok && content !== null && content.length <= MAX_VERIFIED_CARD_CONTENT_CHARS) {
    while (verifiedCardContentChars + content.length > MAX_VERIFIED_CARD_CONTENT_CHARS) {
      const oldest = verifiedCardContent.keys().next().value!;
      verifiedCardContent.delete(oldest);
      verifiedCardContentChars -= oldest.length;
    }
    verifiedCardContent.set(content, true);
    verifiedCardContentChars += content.length;
  }
  return result;
}

export type VerifiedPortableCardPin = {
  assetId: string;
  proofDigest: string;
  ownerReceizId: string;
  formId: string;
};

/** Pins the exact proof admitted to an authoritative activity without retaining mutable card data. */
export function verifiedPortableCardPin(asset: PortableCardAsset): VerifiedPortableCardPin {
  if (!verifyAnyWildsCard(asset).ok) throw new Error("wilds_activity_card_verification_failed");
  return {
    assetId: asset.id,
    proofDigest: asset.proof.digest,
    ownerReceizId: asset.manifest.ownerReceizId,
    formId: asset.manifest.formId
  };
}

export function requiresPortableCardProofAppend(asset: PortableCardAsset) {
  return isLivingCardAsset(asset) || asset.manifest.variant.generatorVersion !== 1;
}

export function portableCardBaseProofAsset(asset: PortableCardAsset): LegacyPortableCardAsset {
  const verified = verifyAnyWildsCard(asset);
  if (!verified.ok) throw new Error("wilds_card_proof_invalid");
  if (!requiresPortableCardProofAppend(asset)) return asset as LegacyPortableCardAsset;
  const manifest = asset.manifest;
  return sealCollectedCard({
    formId: isLivingCardAsset(asset) ? asset.manifest.birth.formId : manifest.formId,
    ownerReceizId: manifest.ownerReceizId,
    encounterId: manifest.encounterId,
    capturedAt: manifest.capturedAt,
    kaiPulse: manifest.variant.kaiPulse,
    battleTranscriptDigest: manifest.variant.battleTranscriptDigest
  });
}

export function evolvePortableCard(input: {
  previous: PortableCardAsset;
  nextFormId: string;
  evolvedAt: string;
  kaiUPulse?: number;
  growth?: LivingCardAsset["manifest"]["revisions"][number]["growth"];
}): LivingCardAsset {
  const verified = verifyAnyWildsCard(input.previous);
  if (!verified.ok) throw new Error("wilds_previous_card_invalid");
  const living = isLivingCardAsset(input.previous) ? input.previous : admitLegacyCard(input.previous, input.evolvedAt);
  const next = creatureForm(input.nextFormId);
  if (!next || next.evolvesFromId !== living.manifest.formId) throw new Error("wilds_evolution_lineage_invalid");
  if (!Number.isFinite(Date.parse(input.evolvedAt))) throw new Error("wilds_evolution_time_invalid");
  const prior = currentRevision(living);
  const kai = deriveKaiKlokMoment({ occurredAt: input.evolvedAt, authority: "local" });
  const currentGenome = currentLivingGenome(living);
  const nextAnatomy = { ...next.anatomy };
  const nextPresentation = currentGenome.generatorVersion === 3
    ? deriveHeartboundPresentation({ genome: { ...currentGenome, anatomy: nextAnatomy, presentation: undefined }, stage: next.stage, ascensionRank: prior.ascensionRank })
    : undefined;
  const birthProfile = living.manifest.variant.generatorVersion === 2 ? living.manifest.variant.traits.birthProfile : null;
  const nextStats = birthProfile
    ? Object.fromEntries(Object.entries(next.stats).map(([key, value]) => [key, value + birthProfile.statShift[key as keyof CreatureStats]])) as CreatureStats
    : { ...next.stats };
  const nextTitle = living.manifest.variant.generatorVersion === 3
    ? living.manifest.variant.traits.identity.name.display
    : birthProfile ? `${next.name.replace(/[^a-z0-9]/gi, "")} ${birthProfile.name.epithet}` : displayCreatureName(next.id, next.name);
  return appendLivingCardRevision({
    asset: living,
    historyKaiUPulse: input.kaiUPulse,
    revision: {
      sealedAt: input.evolvedAt,
      kaiPulse: String(input.kaiUPulse ?? kai.uPulse),
      reason: { kind: "stage", label: `Earned evolution into ${next.name}` },
      stage: next.stage,
      ascensionRank: prior.ascensionRank,
      formId: next.id,
      growth: input.growth ?? prior.growth,
      qualifyingAchievementIds: [],
      consumedCatalystId: `catalog-stage:${next.id}`,
      genomeDelta: {
        anatomy: nextAnatomy,
        ...(nextPresentation ? { presentation: nextPresentation } : {}),
        provenance: {
          ...living.manifest.birthGenome.provenance,
          skeleton: "ascension",
          appendages: "ascension",
          surface: "ascension",
          aura: "ascension"
        }
      },
      stats: nextStats,
      abilityNames: [next.abilities[0].name, next.abilities[1].name],
      title: nextTitle,
      childEventIds: []
    }
  });
}

export function portableCardExchangeAsset(asset: PortableCardAsset, priceCents: number, custodyOwnerReceizId = asset.manifest.ownerReceizId): ReceizedAsset {
  const verification = verifyAnyWildsCard(asset);
  if (!verification.ok) throw new Error("wilds_card_verification_failed");
  if (!Number.isInteger(priceCents) || priceCents <= 0 || priceCents > 100_000_000) throw new Error("exchange_listing_price_invalid");
  const listingOwner = custodyOwnerReceizId.trim();
  if (!listingOwner) throw new Error("exchange_listing_owner_required");
  const form = creatureForm(asset.manifest.formId)!;
  const claimId = asset.proof.digest.slice(7, 39);
  const pulse = String(Date.parse(asset.proof.sealedAt));
  const verifyPath = `/verify?claim=${encodeURIComponent(claimId)}&pulse=${encodeURIComponent(pulse)}`;
  return {
    id: asset.id,
    name: asset.manifest.name,
    type: "limited_drop",
    ownerId: listingOwner,
    status: asset.status === "listed" ? "listed" : "owned",
    priceLabel: `$${(priceCents / 100).toFixed(2)}`,
    proofSource: claimId,
    manifest: {
      schema: "receiz.asset_manifest.v1",
      assetId: asset.id,
      assetType: "sports_card",
      proof: {
        kind: "receiz.proof_bundle",
        verifyUrl: verifyPath,
        kaiPulseEternal: pulse,
        kaiKlok: `kai:${pulse}`,
        receizClaimId: claimId,
        artifactSha256Basis: asset.proof.digest
      },
      owner: {
        receizSubject: listingOwner,
        displayName: listingOwner,
        custody: asset.status === "listed" ? "fractionalized" : "current"
      },
      links: { verify: verifyPath }
    },
    verifiedArtifact: {
      filename: `${form.id}.receiz-card.json`,
      kind: asset.proof.kind,
      verifiedAt: asset.synchronizedAt ?? asset.proof.sealedAt,
      warnings: [],
      sha256Basis: asset.proof.digest
    }
  };
}

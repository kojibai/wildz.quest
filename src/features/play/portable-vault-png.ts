// Pure PNG readers and writers shared by the export worker and the browser.
// Keep browser downloads and signer worker creation out of this dependency graph.
import { WILDZ_EMBEDDED_PROOF as PROOF_OBJECT_CHUNK_TYPE } from "../../lib/receiz/wildz-png-envelope";
import { readVaultSourceSteps, vaultBaseDigest, encodeVaultRun, VAULT_RUN, VAULT_SOURCE_CHUNK, vaultSourceIndex } from "./vault-source-blocks";
import { decodeCarriedAppend } from "./carried-append-json";
import { isLivingCardAsset } from "./living-card-types";
import { PNG_SIGNATURE, PROOF_CHUNK_TYPE, parsePng, verifyPortableCardChunks, uint32Bytes, concatBytes, imageDigest, type PortableCardPngProof } from "./portable-card-png-proof";
import { admitLocallySealedWildsInventory, isAdmittedWildsCard, verifyAndAdmitWildsCard, retainAdmittedWildsInventory } from "./admitted-inventory";
import { createRetainedProofJson, freezeProofValue, encodeProofJson } from "./retained-proof-json";
import { pngCrc32 as crc32, extendPngCrc32 } from "../../lib/png-crc32";
export { readPortableCardFromPng, verifyPortableCardPng } from "./portable-card-png-proof";
import {
  canonicalPortableCardJson, canonicalHistoryParts, dialogueStreamingThreshold, digestCarriedHistory,
  portableCardBaseProofAsset,
  requiresPortableCardProofAppend,
  sha256PortableBasis,
  verifyAnyWildsCard,
  type PortableCardAsset
} from "./portable-card";
import { checkDecodedVaultPlayer, normalizeWildsPlayerVaultInput, verifyWildsPlayerVault, type createWildsPlayerVault, type WildsPlayerVaultPayload } from "./wilds-player-vault";

export type PortableVaultPngProof = {
  schema: "receiz.wilds_vault_png_proof.v1" | "receiz.wilds_vault_png_proof.v2" | "receiz.wilds_vault_png_proof.v3";
  imageDigest: string;
  vaultDigest: string;
  assets: PortableCardAsset[];
  player?: WildsPlayerVaultPayload;
};

const VAULT_CHUNK_TYPE = "rzVt";
const WILDZ_PROOF_APPEND_CHUNK_TYPE = "rzWx";

export type WildzProofAppendV1 = {
  schema: "receiz.wildz_proof_append.v1";
  kind?: "card";
  base: {
    assetId: string;
    proofDigest: string;
  };
  asset: PortableCardAsset;
} | {
  schema: "receiz.wildz_proof_append.v1";
  kind: "player-vault";
  base: {
    vaultDigest: string;
  };
  player: WildsPlayerVaultPayload;
};

function makeChunk(type: string, data: Uint8Array) {
  const typeBytes = new TextEncoder().encode(type);
  return concatBytes([uint32Bytes(data.length), typeBytes, data, uint32Bytes(crc32(typeBytes, data))]);
}

/** Lossless application payload chunk; never use this to modify a sealed artifact. */
export function withWildzPngPayloadChunk(source: Uint8Array, keyword: string, value: string | null) {
  return withWildzPngPayloadChunks(source, [[keyword, value]]);
}

/** Rewrite only the requested transport metadata in one CRC-checked pass.
 * Preserve the ordered bytes of every other chunk, including source blocks. */
export function withWildzPngPayloadChunks(source: Uint8Array,
  changes: readonly (readonly [string, string | null])[], trailer?: Uint8Array, consume = false) {
  const decoder = new TextDecoder();
  // Keep one stable source through validation and copying. The parser checks
  // every CRC, so untouched chunks can go straight into the independent result.
  const bytes = source.buffer instanceof ArrayBuffer ? source : new Uint8Array(source);
  const chunks = parsePng(bytes, true);
  const output: Uint8Array[] = [];
  let start = 0;
  let offset = PNG_SIGNATURE.length;
  for (const { type, data } of chunks) {
    const end = offset + 12 + data.length;
    const zero = type === "tEXt" ? data.indexOf(0) : -1;
    const keyword = zero < 0 ? null : decoder.decode(data.subarray(0, zero));
    if (keyword !== null && changes.some(([key]) => keyword === key)) {
      output.push(bytes.subarray(start, offset));
      start = end;
    } else if (type === "IEND") {
      output.push(bytes.subarray(start, offset));
      for (const [key, value] of changes) {
        if (value !== null) output.push(makeChunk("tEXt", new TextEncoder().encode(key + "\0" + value)));
      }
      start = offset;
    }
    offset = end;
  }
  output.push(bytes.subarray(start));
  if (trailer) output.push(trailer);
  return joinWildzPngParts(bytes, output, consume && changes.every(([, value]) => value === null));
}

export function joinWildzPngParts(bytes: Uint8Array, output: Uint8Array[], consume: boolean) {
  // Removal can only shift surviving bytes left. Reuse the private unpack
  // scratch after all CRCs have passed. Never write to the sealed original.
  if (consume && output.reduce((size, part) => size + part.length, 0) <= bytes.length) {
    let offset = 0;
    for (const part of output) {
      bytes.set(part, offset);
      offset += part.length;
    }
    return bytes.subarray(0, offset);
  }
  return concatBytes(output);
}

// Keep the existing parser and CRC checks. Several namespaces can share
// one synchronous read without materializing unrelated payload strings.
export function readWildzPngPayloadGroups(source: Uint8Array, keywords: readonly string[]) {
  const decoder = new TextDecoder();
  const groups = keywords.map((): string[] => []);
  for (const chunk of parsePng(source, true)) {
    if (chunk.type !== "tEXt") continue;
    const zero = chunk.data.indexOf(0);
    if (zero < 0) continue;
    const key = decoder.decode(chunk.data.subarray(0,zero));
    const index = keywords.indexOf(key);
    if (index !== -1) groups[index]!.push(decoder.decode(chunk.data).slice(key.length+1));
  }
  return groups;
}

export function readWildzPngPayloadChunks(source: Uint8Array, keyword: string) {
  return readWildzPngPayloadGroups(source,[keyword])[0]!;
}

export type EmbeddedReceizProofObject = {
  artifactBytes: Uint8Array;
};

/** Extracts the opaque legacy carrier. Only the v120 SDK may open these bytes. */
export function readReceizProofObjectFromPng(source: Uint8Array): EmbeddedReceizProofObject {
  // The opaque proof below is the only chunk that escapes this synchronous read.
  const chunks = parsePng(source, true);
  const proofChunks = chunks.filter((chunk) => chunk.type === PROOF_OBJECT_CHUNK_TYPE);
  if (proofChunks.length !== 1) {
    throw new Error(proofChunks.length ? "wildz_png_proof_object_duplicate" : "wildz_png_proof_object_missing");
  }
  const artifactBytes = new Uint8Array(proofChunks[0]!.data);
  return { artifactBytes };
}

/** @deprecated Test-only carrier helper. Native v120 artifacts must never be wrapped. */
export function embedReceizProofObjectInPng(source: Uint8Array, artifactBytes: Uint8Array) {
  const chunks = parsePng(source);
  if (chunks.some((chunk) => chunk.type === PROOF_OBJECT_CHUNK_TYPE)) {
    throw new Error("wildz_png_proof_object_duplicate");
  }
  const output: Uint8Array[] = [PNG_SIGNATURE];
  for (const chunk of chunks) {
    if (chunk.type === "IEND") output.push(makeChunk(PROOF_OBJECT_CHUNK_TYPE, artifactBytes));
    output.push(makeChunk(chunk.type, chunk.data));
  }
  return concatBytes(output);
}

function wildzProofAppendFor(asset: PortableCardAsset, base: PortableCardAsset): WildzProofAppendV1 | null {
  if (!requiresPortableCardProofAppend(asset)) return null;
  return {
    schema: "receiz.wildz_proof_append.v1",
    kind: "card",
    base: {
      assetId: base.id,
      proofDigest: base.proof.digest
    },
    asset
  };
}

export function readWildzProofAppendsFromPng(source: Uint8Array): WildzProofAppendV1[] {
  return readAppendChunks(parsePng(source,true));
}

function readAppendChunks(chunks: ReturnType<typeof parsePng>): WildzProofAppendV1[] {
  if (chunks.some(chunk => chunk.type === VAULT_SOURCE_CHUNK)) return expandVault(chunks).appends;
  return chunks
    .filter((chunk) => chunk.type === WILDZ_PROOF_APPEND_CHUNK_TYPE)
    .map((chunk) => {
      const decoded = decodeCarriedAppend(chunk.data);
      const base = decoded.base && typeof decoded.base === "object" && !Array.isArray(decoded.base)
        ? decoded.base as Record<string, unknown>
        : null;
      if (decoded.schema !== "receiz.wildz_proof_append.v1"
        || !base
        || (decoded.kind === "player-vault"
          ? (typeof base.vaultDigest !== "string"
            || !decoded.player
            || typeof decoded.player !== "object")
          : (typeof base.assetId !== "string"
            || typeof base.proofDigest !== "string"
            || !decoded.asset
            || typeof decoded.asset !== "object"))) {
        throw new Error("wildz_png_proof_append_invalid");
      }
      return decoded as WildzProofAppendV1;
    });
}

export function readWildzPlayerVaultAppendFromPng(source: Uint8Array): {
  base: { vaultDigest: string };
  player: WildsPlayerVaultPayload;
} {
  return playerVaultAppend(readWildzProofAppendsFromPng(source));
}

export function playerVaultAppends(all: WildzProofAppendV1[]) {
  return all.filter(append => append.kind === "player-vault");
}

function playerVaultAppend(all: WildzProofAppendV1[]) {
  const appends = playerVaultAppends(all);
  if (appends.length !== 1) throw new Error(appends.length ? "wildz_player_vault_append_duplicate" : "wildz_player_vault_append_missing");
  const append = appends[0]!;
  if (append.kind !== "player-vault") throw new Error("wildz_player_vault_append_missing");
  return { base: append.base, player: append.player };
}

// The app already holds and verifies the complete card. Build large rzWx
// chunks incrementally so no equally large string, UTF-8 buffer and PNG
// concatenation coexist. Preserve every original byte of the v1 append.
export async function embedPortableCardBlob(source: Uint8Array, asset: PortableCardAsset) {
  if (!isLivingCardAsset(asset) || (asset.manifest.history?.projection.observerMemory?.turns.length ?? 0) < dialogueStreamingThreshold) {
    return new Blob([embedPortableCardInPng(source,asset).buffer], {type:"image/png"});
  }
  // This encoder yields. Keep the exact verified snapshot immutable across yields.
  if (!isAdmittedWildsCard(asset) && !verifyAndAdmitWildsCard(asset)) throw new Error("wilds_card_proof_invalid");
  const base = portableCardBaseProofAsset(asset);
  const append = wildzProofAppendFor(asset,base);
  if (!append) throw new Error("wilds_card_append_missing");
  const {yieldWildzForeground} = await import("../../lib/performance/wildz-foreground-yield");
  const encoder = new TextEncoder();
  const type = encoder.encode(WILDZ_PROOF_APPEND_CHUNK_TYPE);
  let crc = crc32(type), size = 0, pending = "", started = performance.now();
  const segments: Blob[] = [];
  function flush() {
    const bytes = encoder.encode(pending);
    pending = "";
    size += bytes.length;
    if (size > 0x7fffffff) throw new Error("png_chunk_too_large");
    crc = extendPngCrc32(crc,bytes);
    segments.push(new Blob([bytes]));
  }
  for (const part of canonicalHistoryParts(append)) {
    pending += part;
    if (pending.length < 65536) continue;
    flush();
    if (performance.now() - started > 4) {
      await yieldWildzForeground();
      started = performance.now();
    }
  }
  if (pending) flush();
  const chunks = parsePng(source).filter(chunk => chunk.type !== PROOF_CHUNK_TYPE && chunk.type !== WILDZ_PROOF_APPEND_CHUNK_TYPE);
  const proof: PortableCardPngProof = {
    schema:"receiz.wilds_png_proof.v2", imageDigest:imageDigest(chunks), asset:base
  };
  const parts: BlobPart[] = [PNG_SIGNATURE];
  for (const chunk of chunks) {
    if (chunk.type === "IEND") {
      parts.push(uint32Bytes(size),type);
      for (const segment of segments) parts.push(segment);
      parts.push(uint32Bytes(crc),makeChunk(PROOF_CHUNK_TYPE,encoder.encode(canonicalPortableCardJson(proof))));
    }
    parts.push(makeChunk(chunk.type,chunk.data));
  }
  return new Blob(parts,{type:"image/png"});
}

export function embedPortableCardInPng(source: Uint8Array, asset: PortableCardAsset) {
  if (!verifyAnyWildsCard(asset).ok) throw new Error("wilds_card_proof_invalid");
  const baseAsset = portableCardBaseProofAsset(asset);
  const append = wildzProofAppendFor(asset, baseAsset);
  const sourceChunks = parsePng(source).filter((chunk) => chunk.type !== PROOF_CHUNK_TYPE && chunk.type !== WILDZ_PROOF_APPEND_CHUNK_TYPE);
  const proof: PortableCardPngProof = {
    schema: "receiz.wilds_png_proof.v2",
    imageDigest: imageDigest(sourceChunks),
    asset: baseAsset
  };
  const proofData = new TextEncoder().encode(canonicalPortableCardJson(proof));
  const appendData = append ? new TextEncoder().encode(canonicalPortableCardJson(append)) : null;
  const output = [PNG_SIGNATURE];
  for (const chunk of sourceChunks) {
    if (chunk.type === "IEND") {
      if (appendData) output.push(makeChunk(WILDZ_PROOF_APPEND_CHUNK_TYPE, appendData));
      output.push(makeChunk(PROOF_CHUNK_TYPE, proofData));
    }
    output.push(makeChunk(chunk.type, chunk.data));
  }
  return concatBytes(output);
}

/** Build a new public roaming image, without device metadata or private Vault
 * append data. This is only for freshly rendered pixels, never retained seals. */
export function embedRoamingCardInPng(rendered: Uint8Array, asset: PortableCardAsset) {
  const publicImageChunks = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "sRGB", "gAMA", "cHRM", "pHYs"]);
  const pixels = concatBytes([PNG_SIGNATURE, ...parsePng(rendered)
    .filter(chunk => publicImageChunks.has(chunk.type))
    .map(chunk => makeChunk(chunk.type, chunk.data))]);
  return embedPortableCardInPng(pixels, asset);
}

// Compact only when the exact ordered sources can reconstruct the complete
// player append. Subset exports and different revisions keep their v2 encoding.
function sameInventory(assets: PortableCardAsset[], player: WildsPlayerVaultPayload) {
  const inventory = player.playState.inventory;
  return assets.length === inventory.length && assets.every((asset, i) => asset === inventory[i]
    || (asset.id === inventory[i]?.id && canonicalPortableCardJson(asset) === canonicalPortableCardJson(inventory[i])));
}

// The reader already supports a partially filled run. Avoid duplicating
// full family histories in both the cards and player well before 128 cards.
const COMPACT_VAULT_MIN_CARDS = 32;
function createVaultBlockWriter() {
  let held: { cards: PortableCardAsset[]; blocks: { chunk: ReturnType<typeof makeChunk>; digest: string }[] }[] = [];
  return (chunks: ReturnType<typeof parsePng>, assets: PortableCardAsset[], vaultDigest: string, player: WildsPlayerVaultPayload) => {
    const next: typeof held = [];
    const output = [PNG_SIGNATURE];
    const digests: string[] = [];
    for (const chunk of chunks) {
      if (chunk.type === "IEND") {
        for (let start = 0; start < assets.length; start += VAULT_RUN) {
          const cards = assets.slice(start, start + VAULT_RUN);
          const previous = held[next.length];
          const run = previous && cards.length === previous.cards.length && cards.every((card, i) =>
            card === previous.cards[i] && isAdmittedWildsCard(card))
            ? previous : { cards, blocks: encodeVaultRun(cards).map(({ data, digest }) =>
              ({ chunk: makeChunk(VAULT_SOURCE_CHUNK, data), digest })) };
          next.push(run);
          for (const block of run.blocks) {
            output.push(block.chunk);
            digests.push(block.digest);
          }
        }
        const playState = { ...player.playState, inventory: undefined };
        const header = { schema: "receiz.wilds_vault_png_proof.v2", imageDigest: imageDigest(chunks), vaultDigest,
          sourceBlocks: vaultSourceIndex(assets.length, digests), player: { ...player, playState } };
        output.push(makeChunk(VAULT_CHUNK_TYPE, encodeProofJson(canonicalPortableCardJson(header))));
      }
      output.push(makeChunk(chunk.type, chunk.data));
    }
    held = next;
    return concatBytes(output);
  };
}

// Only the card reader admits decoded sources. Expanding a container never admits the player.
const expanded = new WeakMap<ReturnType<typeof parsePng>, { proof: PortableVaultPngProof; appends: WildzProofAppendV1[]; bases: WeakMap<PortableCardAsset, PortableCardAsset> }>();
function expandVault(chunks: ReturnType<typeof parsePng>) {
  const reader = expandVaultSteps(chunks);
  let step = reader.next();
  while (!step.done) step = reader.next();
  return step.value;
}

function* expandVaultSteps(chunks: ReturnType<typeof parsePng>) {
  const held = expanded.get(chunks);
  if (held) return held;
  const headers = chunks.filter(chunk => chunk.type === VAULT_CHUNK_TYPE);
  if (headers.length !== 1 || chunks.some(chunk => chunk.type === WILDZ_PROOF_APPEND_CHUNK_TYPE || chunk.type === PROOF_CHUNK_TYPE))
    throw Error("wilds_vault_proof_invalid");
  const { header, inventory } = yield* readVaultSourceSteps(chunks, headers[0]!.data);
  // All input views have now been decoded into immutable JSON.
  yield;
  const player = { ...header.player, playState: { ...header.player.playState, inventory } };
  yield* checkDecodedVaultPlayer(player);
  const appends: WildzProofAppendV1[] = [];
  const bases = new WeakMap<PortableCardAsset, PortableCardAsset>();
  const assets: PortableCardAsset[] = [];
  for (const asset of inventory) {
    if (!verifyAndAdmitWildsCard(asset)) throw Error("wilds_vault_cards_invalid");
    const base = portableCardBaseProofAsset(asset);
    bases.set(asset, base);
    const append = wildzProofAppendFor(asset, base);
    if (append) appends.push(append);
    assets.push(base);
    yield;
  }
  const { schema, imageDigest, vaultDigest } = header;
  appends.push({ schema: "receiz.wildz_proof_append.v1", kind: "player-vault", base: { vaultDigest }, player });
  // Each base is the original admitted source or the deterministic local
  // seal derived above. Raw PNG assets never take this path. The container
  // digests, append bindings and retirement authority are checked separately.
  admitLocallySealedWildsInventory(assets);
  const result = { proof: { schema, imageDigest, vaultDigest, assets }, appends, bases };
  expanded.set(chunks, result);
  return result;
}

export function embedPortableVaultInPng(source: Uint8Array, assets: PortableCardAsset[], player?: WildsPlayerVaultPayload) {
  if (!assets.length || assets.some((asset) => !verifyAnyWildsCard(asset).ok)) throw new Error("wilds_vault_cards_invalid");
  if (new Set(assets.map((asset) => asset.id)).size !== assets.length) throw new Error("wilds_vault_duplicate_card");
  const baseAssets = assets.map(portableCardBaseProofAsset);
  const sourceChunks = parsePng(source).filter((chunk) => chunk.type !== VAULT_SOURCE_CHUNK && chunk.type !== VAULT_CHUNK_TYPE && chunk.type !== PROOF_CHUNK_TYPE && chunk.type !== WILDZ_PROOF_APPEND_CHUNK_TYPE);
  if (player && !verifyWildsPlayerVault(player).ok) throw new Error("wilds_player_vault_invalid");
  const vaultDigest = vaultBaseDigest(baseAssets, asset => asset);
  if (player && assets.length >= COMPACT_VAULT_MIN_CARDS && sameInventory(assets, player))
    return createVaultBlockWriter()(sourceChunks, assets, vaultDigest, player);
  const proof: PortableVaultPngProof = {
    schema: "receiz.wilds_vault_png_proof.v2",
    imageDigest: imageDigest(sourceChunks),
    vaultDigest,
    assets: baseAssets
  };
  const proofData = new TextEncoder().encode(canonicalPortableCardJson(proof));
  const appends = assets
    .map((asset, index) => wildzProofAppendFor(asset, baseAssets[index]!))
    .filter((append): append is WildzProofAppendV1 => append !== null);
  const appendData = [
    ...appends,
    ...(player ? [{
      schema: "receiz.wildz_proof_append.v1" as const,
      kind: "player-vault" as const,
      base: { vaultDigest },
      player
    }] : [])
  ].map((append) => new TextEncoder().encode(canonicalPortableCardJson(append)));
  const output = [PNG_SIGNATURE];
  for (const chunk of sourceChunks) {
    if (chunk.type === "IEND") {
      appendData.forEach((data) => output.push(makeChunk(WILDZ_PROOF_APPEND_CHUNK_TYPE, data)));
      output.push(makeChunk(VAULT_CHUNK_TYPE, proofData));
    }
    output.push(makeChunk(chunk.type, chunk.data));
  }
  return concatBytes(output);
}

/** Opaque same-runtime custody of an export built from validated proof inputs.
 * Parsed uploads cannot manufacture this handle or substitute its exact bytes. */
export type PreparedPortableVaultPng = Readonly<{ kind: "wildz.prepared-vault-png" }>;
const preparedVaultContents = new WeakMap<PreparedPortableVaultPng, {
  bytes: Uint8Array; vaultDigest: string; playerId: string; playerPayloadDigest: string;
}>();
export function withPreparedPortableVaultPng<T>(prepared: PreparedPortableVaultPng,
  consume: (contents: { bytes: Uint8Array; vaultDigest: string; playerId: string; playerPayloadDigest: string }) => T): T {
  const contents = preparedVaultContents.get(prepared);
  if (!contents) throw new Error("wildz_prepared_vault_custody_missing");
  // Consume custody before exposing bytes; mutated bytes cannot be signed again.
  preparedVaultContents.delete(prepared);
  return consume(contents);
}

/** Retain immutable carried proof sections. A new player append never rebuilds
 * existing card proofs. New card revisions acquire their own retained sections. */
export function createRetainedPortableVaultWriter() {
  const json = createRetainedProofJson();
  const writeBlocks = createVaultBlockWriter();
  const sections = new WeakMap<PortableCardAsset, { base: PortableCardAsset; append: Uint8Array | null }>();
  let cardSectionsPrepared = 0;
  let previousAssets: readonly PortableCardAsset[] = [];
  let cardSections: { base: PortableCardAsset; append: Uint8Array | null }[] = [];
  let vaultDigest = "";
  let previousImageDigest = "";
  let vaultChunk: Uint8Array | null = null;
  return {
    diagnostics: () => ({ cardSectionsPrepared }),
    prepare(source: Uint8Array, assets: PortableCardAsset[], input: WildsPlayerVaultPayload | Parameters<typeof createWildsPlayerVault>[0]) {
      if (!assets.length) throw new Error("wilds_vault_cards_invalid");
      const changed = previousAssets.length !== assets.length || assets.some((asset, index) => asset !== previousAssets[index]);
      if (changed) {
        if (new Set(assets.map(asset => asset.id)).size !== assets.length) throw new Error("wilds_vault_duplicate_card");
        cardSections = assets.map(asset => {
          const held = sections.get(asset);
          if (held) return held;
          if (!isAdmittedWildsCard(asset) && !verifyAndAdmitWildsCard(asset)) throw new Error("wilds_vault_cards_invalid");
          freezeProofValue(asset);
          const base = freezeProofValue(portableCardBaseProofAsset(asset));
          const append = assets.length >= COMPACT_VAULT_MIN_CARDS ? null : wildzProofAppendFor(asset, base);
          const section = { base, append: append ? makeChunk(WILDZ_PROOF_APPEND_CHUNK_TYPE, encodeProofJson(json(freezeProofValue(append)))) : null };
          sections.set(asset, section);
          cardSectionsPrepared++;
          return section;
        });
        previousAssets = assets.slice();
        vaultDigest = vaultBaseDigest(cardSections, section => section.base);
        vaultChunk = null;
      }
      retainAdmittedWildsInventory(input.playState.inventory);
      let player: WildsPlayerVaultPayload;
      if ("payloadDigest" in input) {
        // Externally supplied payloads still enter through the complete verifier.
        if (!verifyWildsPlayerVault(input).ok) throw new Error("wilds_player_vault_invalid");
        player = freezeProofValue(structuredClone(input));
      } else {
        const basis = freezeProofValue({ schema: "receiz.wilds_player_vault.v3" as const, ...normalizeWildsPlayerVaultInput(input) });
        player = freezeProofValue({ ...basis, payloadDigest: assets.length >= VAULT_RUN ? digestCarriedHistory(basis) : sha256PortableBasis(json(basis, basis.playState.inventory)) });
      }
      const sourceChunks = parsePng(source).filter(chunk => chunk.type !== VAULT_SOURCE_CHUNK && chunk.type !== VAULT_CHUNK_TYPE && chunk.type !== PROOF_CHUNK_TYPE && chunk.type !== WILDZ_PROOF_APPEND_CHUNK_TYPE);
      if (assets.length >= COMPACT_VAULT_MIN_CARDS && sameInventory(assets, player)) {
        const prepared: PreparedPortableVaultPng = Object.freeze({ kind: "wildz.prepared-vault-png" });
        preparedVaultContents.set(prepared, { bytes: writeBlocks(sourceChunks, assets, vaultDigest, player),
          vaultDigest, playerId: player.playerId, playerPayloadDigest: player.payloadDigest });
        return { prepared, playerPayloadDigest: player.payloadDigest };
      }
      const currentImageDigest = imageDigest(sourceChunks);
      if (!vaultChunk || previousImageDigest !== currentImageDigest) {
        vaultChunk = makeChunk(VAULT_CHUNK_TYPE, encodeProofJson(json({ schema: "receiz.wilds_vault_png_proof.v2", imageDigest: currentImageDigest, vaultDigest, assets: cardSections.map(section => section.base) })));
        previousImageDigest = currentImageDigest;
      }
      const playerChunk = makeChunk(WILDZ_PROOF_APPEND_CHUNK_TYPE, encodeProofJson(json({ schema: "receiz.wildz_proof_append.v1", kind: "player-vault", base: { vaultDigest }, player })));
      const output: Uint8Array[] = [PNG_SIGNATURE];
      for (const chunk of sourceChunks) {
        if (chunk.type === "IEND") {
          for (const [i, section] of cardSections.entries()) {
            if (section.append) output.push(section.append);
            else if (requiresPortableCardProofAppend(assets[i]!)) {
              const append = wildzProofAppendFor(assets[i]!, section.base);
              output.push(makeChunk(WILDZ_PROOF_APPEND_CHUNK_TYPE, encodeProofJson(json(append))));
            }
          }
          output.push(playerChunk, vaultChunk);
        }
        output.push(makeChunk(chunk.type, chunk.data));
      }
      const prepared: PreparedPortableVaultPng = Object.freeze({ kind: "wildz.prepared-vault-png" });
      preparedVaultContents.set(prepared, { bytes: concatBytes(output), vaultDigest, playerId: player.playerId, playerPayloadDigest: player.payloadDigest });
      return { prepared, playerPayloadDigest: player.payloadDigest };
    }
  };
}

export function readPortableVaultFromPng(source: Uint8Array): PortableVaultPngProof {
  return readVaultChunks(parsePng(source, true));
}

function readVaultChunks(chunks: ReturnType<typeof parsePng>): PortableVaultPngProof {
  if (chunks.some(chunk => chunk.type === VAULT_SOURCE_CHUNK)) return expandVault(chunks).proof;
  const proofs = chunks.filter((chunk) => chunk.type === VAULT_CHUNK_TYPE);
  if (proofs.length !== 1) throw new Error(proofs.length ? "wilds_vault_proof_duplicate" : "wilds_vault_proof_missing");
  const decoded = JSON.parse(new TextDecoder().decode(proofs[0]!.data)) as Partial<PortableVaultPngProof>;
  if ((decoded.schema !== "receiz.wilds_vault_png_proof.v1"
    && decoded.schema !== "receiz.wilds_vault_png_proof.v2"
    && decoded.schema !== "receiz.wilds_vault_png_proof.v3")
    || typeof decoded.imageDigest !== "string"
    || typeof decoded.vaultDigest !== "string"
    || !Array.isArray(decoded.assets)) {
    throw new Error("wilds_vault_proof_invalid");
  }
  return decoded as PortableVaultPngProof;
}

// Parse all CRCs once. The borrowed chunk views stay inside this synchronous
// operation. The caller still checks append bindings and history authority.
export function readWildzRestoreSections(source: Uint8Array) {
  return restoreSections(parsePng(source,true));
}

// Cooperative recovery owns this scratch buffer. Do not yield while
// borrowing caller-owned PNGs or before all CRCs have been checked.
export function* readPrivateRestoreSections(source: Uint8Array) {
  const chunks = parsePng(source,true);
  if (chunks.some(chunk => chunk.type === VAULT_SOURCE_CHUNK)) yield* expandVaultSteps(chunks);
  return restoreSections(chunks);
}

function restoreSections(chunks: ReturnType<typeof parsePng>) {
  const card = chunks.some(chunk=>chunk.type === PROOF_CHUNK_TYPE) ? verifyPortableCardChunks(chunks) : null;
  const vault = verifyVaultSource(()=>chunks);
  const appends = readAppendChunks(chunks);
  return {card,vault,appends, bases: expanded.get(chunks)?.bases};
}

/** One CRC pass and one expansion for both parts of a signed player Vault. */
export function readVerifiedWildzPlayerVaultSections(source: Uint8Array) {
  const chunks = parsePng(source, true);
  const verified = verifyVaultSource(() => chunks);
  if (!verified.ok || !verified.vaultDigest) throw Error("wilds_vault_proof_invalid");
  const append = playerVaultAppend(readAppendChunks(chunks));
  if (append.base.vaultDigest !== verified.vaultDigest) throw Error("wilds_vault_digest_mismatch");
  return { vaultDigest: verified.vaultDigest, assets: verified.assets, player: append.player };
}

export function verifyPortableVaultPng(source: Uint8Array) {
  return verifyVaultSource(()=>parsePng(source,true));
}

function verifyVaultSource(getChunks:()=>ReturnType<typeof parsePng>): {
  ok: boolean;
  vaultDigest?: string;
  schema?: PortableVaultPngProof["schema"];
  errors: string[];
  assets: PortableCardAsset[];
  player: WildsPlayerVaultPayload | null;
} {
  try {
    const chunks = getChunks();
    const proof = readVaultChunks(chunks);
    const errors: string[] = [];
    if (!proof.assets.length) errors.push("wilds_vault_empty");
    const seen = new Map<string, PortableCardAsset>();
    proof.assets.forEach((asset, index) => {
      verifyAnyWildsCard(asset).errors.forEach((error) => errors.push(`card_${index}:${error}`));
      const prior = seen.get(asset.id);
      if (prior && canonicalPortableCardJson(prior) !== canonicalPortableCardJson(asset)) errors.push("wilds_vault_duplicate_card_conflict");
      seen.set(asset.id, asset);
    });
    const expectedVaultDigest = vaultBaseDigest(proof.assets, asset => asset,
      proof.schema === "receiz.wilds_vault_png_proof.v3" ? proof.player?.payloadDigest : undefined);
    if (proof.vaultDigest !== expectedVaultDigest) errors.push("wilds_vault_digest_mismatch");
    if (proof.imageDigest !== imageDigest(chunks)) errors.push("png_image_digest_mismatch");
    return {
      ok: errors.length === 0,
      ...(errors.length ? {} : { vaultDigest: proof.vaultDigest, schema: proof.schema }),
      errors,
      assets: errors.length ? [] : proof.assets,
      player: errors.length ? null : proof.player ?? null
    };
  } catch (error) {
    return {
      ok: false,
      errors: [error instanceof Error ? error.message : "wilds_vault_proof_invalid"],
      assets: [],
      player: null
    };
  }
}

/** Saving and explicitly sharing are separate intents on desktop. */

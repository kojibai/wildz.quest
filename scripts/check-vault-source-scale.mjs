// After compiling the test tree, run with node --max-old-space-size=384.
// Exercises physical PNG packing and offline verification of every child.
// Deliberately excludes outer identity signing and gameplay materialization.
import { readFileSync, openSync, closeSync, writeSync, readSync, unlinkSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { canonicalPortableCardJson as json, sealCollectedCard, sha256PortableBytes, verifyAnyWildsCard } from "../.test-build/src/features/play/portable-card.js";
import { initialPlayState } from "../.test-build/src/features/play/game-state.js";
import { createWildsPlayerVault } from "../.test-build/src/features/play/wilds-player-vault.js";
import { parsePng, imageDigest, uint32Bytes } from "../.test-build/src/features/play/portable-card-png-proof.js";
import { pngCrc32 } from "../.test-build/src/lib/png-crc32.js";
import { VAULT_RUN, VAULT_SOURCE_CHUNK, encodeVaultRun, vaultSourceIndex, decodeVaultSources } from "../.test-build/src/features/play/vault-source-blocks.js";

const count = Number(process.argv[2] || 50001);
assert.ok(Number.isSafeInteger(count) && count >= VAULT_RUN);
const input = process.argv[3];
const file = input || join(tmpdir(), "wildz-vault-" + crypto.randomUUID() + ".png");
const artwork = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
const at = "2026-09-15T00:00:00.000Z";
const player = createWildsPlayerVault({ playerId: "keeper", exportedAt: at, playState: { ...initialPlayState, inventory: [] },
  settings: { avatarStyle: null, movementMode: "walk", audio: {} }, personalEvents: [],
  canonicalCursor: { worldId: "wilds:global:v3", revision: 0, eventId: null }, receipts: [] });
const shell = { ...player, playState: { ...player.playState, inventory: [], selectedAssetId: null }, payloadDigest: undefined };
const [before, after] = json(shell).split('"inventory":[]');
assert.ok(after);
const playerHash = createHash("sha256").update(before + '"inventory":[');
const baseHash = createHash("sha256").update("[");
const digests = [];
const fd = openSync(file, input ? "r" : "wx", 0o600);
let size = 0;
function transfer(bytes) {
  if (input) assert.equal(readSync(fd, bytes), bytes.length);
  else assert.equal(writeSync(fd, bytes), bytes.length);
  size += bytes.length;
  return bytes;
}
function chunk(name, data) {
  const type = Buffer.from(name);
  const length = transfer(data ? uint32Bytes(data.length) : Buffer.alloc(4));
  assert.deepEqual(transfer(Buffer.from(name)), type);
  const n = new DataView(length.buffer, length.byteOffset).getUint32(0);
  assert.ok(n <= 1024 * 1024);
  const bytes = transfer(data || Buffer.alloc(n));
  const crc = uint32Bytes(pngCrc32(type, bytes));
  assert.deepEqual(transfer(crc.slice()), crc);
  return bytes;
}
const start = performance.now();
try {
  assert.deepEqual(transfer(Buffer.from(artwork.subarray(0, -12))), artwork.subarray(0, -12));
  for (let i = 0; i < count; i += VAULT_RUN) {
    let cards;
    if (!input) {
      cards = Array.from({ length: Math.min(VAULT_RUN, count - i) }, (_, j) => sealCollectedCard({
        formId: "mintcub-1", ownerReceizId: "keeper", encounterId: "held-" + (i + j), capturedAt: at }));
      for (const block of encodeVaultRun(cards)) {
        chunk(VAULT_SOURCE_CHUNK, block.data);
        digests.push(block.digest);
      }
    } else {
      const blocks = [], hashes = [];
      do {
        const data = chunk(VAULT_SOURCE_CHUNK);
        hashes.push(sha256PortableBytes(data).slice(7));
        blocks.push({ type: VAULT_SOURCE_CHUNK, data });
      } while (!blocks.at(-1).data[0]);
      digests.push(...hashes);
      cards = decodeVaultSources(blocks, vaultSourceIndex(Math.min(VAULT_RUN, count - i), hashes));
      for (const [j, card] of cards.entries()) {
        assert.equal(card.manifest.encounterId, "held-" + (i + j));
        assert.equal(card.manifest.variant.generatorVersion, 1);
        assert.ok(verifyAnyWildsCard(card, { useContentCache: false }).ok);
      }
    }
    playerHash.update((i ? "," : "") + json(cards).slice(1, -1));
    baseHash.update((i ? "," : "") + json(cards.map(card => ({ id: card.id, proof: card.proof.digest }))).slice(1, -1));
    if (i && i % 128000 === 0) console.log(input ? "checked" : "packed", i);
  }
  const payloadDigest = "sha256:" + playerHash.update("]" + after).digest("hex");
  const header = { schema: "receiz.wilds_vault_png_proof.v2", imageDigest: imageDigest(parsePng(artwork)),
    vaultDigest: "sha256:" + baseHash.update("]").digest("hex"), sourceBlocks: vaultSourceIndex(count, digests),
    player: { ...shell, payloadDigest, playState: { ...shell.playState, inventory: undefined } } };
  const expected = Buffer.from(json(header));
  assert.deepEqual(chunk("rzVt", input ? undefined : expected), expected);
  assert.deepEqual(transfer(Buffer.from(artwork.subarray(-12))), artwork.subarray(-12));
  if (input) assert.equal(readSync(fd, Buffer.alloc(1)), 0);
  if (input && count <= 512) {
    const { extractVerifiedWildzCards } = await import("../.test-build/src/lib/receiz/wildz-cross-platform-cards.js");
    const result = extractVerifiedWildzCards({ pngBasis: readFileSync(file), verifiedPortableSnapshot: null, restoredVaultFiles: [] });
    assert.equal(result.player?.payloadDigest, payloadDigest);
    assert.equal(result.player?.playState.inventory.length, count);
  }
  console.log({ phase: input ? "verified" : "packed", count, blocks: digests.length, size, payloadDigest,
    ms: Math.round(performance.now() - start), maxRSSKiB: process.resourceUsage().maxRSS });
} finally { closeSync(fd); }
if (!input) {
  try {
    const run = spawnSync(process.execPath, [...process.execArgv, process.argv[1], String(count), file], { stdio: "inherit" });
    assert.equal(run.status, 0);
  } finally { unlinkSync(file); }
}

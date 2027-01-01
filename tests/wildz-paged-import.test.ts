import { wildzDocumentTextDigest } from "../src/lib/receiz/wildz-document-digest";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { deflateSync } from "fflate";
import { vaultJsonReader } from "../src/features/play/vault-json";
import {
  canonicalPortableCardJson,
  digestCarriedHistory,
  sha256PortableBasis,
  sha256PortableBytes,
} from "../src/features/play/portable-card";
import { decodeVaultSources, vaultSourceIndex, VAULT_SOURCE_CHUNK } from "../src/features/play/vault-source-blocks";
import { unpackOriginal } from "../src/lib/receiz/wildz-large-sealed-document";
import { projectImportIdentity, readImportIdentity } from "../src/lib/receiz/wildz-import-identity";
import { createReceizIdentityKeyFile, serializeReceizIdentityArtifact } from "@receiz/sdk";

const utf8 = new TextEncoder();
const bytes = (text: string) => Array.from(utf8.encode(text), (byte) => Uint8Array.of(byte));

test("page boundaries preserve JSON values, native data properties and every repeated event", () => {
  const read = vaultJsonReader();
  const text = String.raw`{"__proto__":"own","n":-0,"n":-1.2e+9,"text":"🌞\\\"\u2764","items":[true,false,null,{},[]],"eventIds":["one","one","two"]}`;
  assert.deepEqual(read(bytes(text)), JSON.parse(text));
  const source = JSON.stringify({ body: "🌊".repeat(128 * 1024), nested: [{ z: 1, a: "é" }] });
  const decoded = read([utf8.encode(source)]);
  assert.deepEqual(decoded, JSON.parse(source));
  assert.equal(canonicalPortableCardJson(decoded), canonicalPortableCardJson(JSON.parse(source)));
  const [first, second, altered] = read(
    bytes('[{"digest":"same","value":0},{"digest":"same","value":0},{"digest":"same","value":-0}]'),
  ) as object[];
  assert.ok(Object.isFrozen(first));
  assert.deepEqual(first, second);
  assert.notEqual(first, second);
  assert.notEqual(first, altered);
});

test("a large history can pause between pages and resume without dropping repeated events", () => {
  const events = Array.from({ length: 80 }, (_, index) => ({ index, notes: "🌱".repeat(2048) }));
  const reader = vaultJsonReader().steps([utf8.encode(JSON.stringify(events))]);
  let step = reader.next();
  let pauses = 0;
  while (!step.done) {
    pauses++;
    step = reader.next();
  }
  assert.ok(pauses > 2);
  assert.deepEqual(step.value, events);
});

test("a partial UTF-8 sequence, an invalid escape or malformed page cannot end a valid read", () => {
  for (const text of [
    "[1,]",
    '{"x":}',
    '{"x":false,}',
    '["a" "b"]',
    "[01]",
    '["\\q"]',
    "[]{}",
    "1 2",
    "[1",
    "true,",
    "",
  ]) {
    assert.throws(() => vaultJsonReader()(bytes(text)));
  }
  assert.throws(() => vaultJsonReader()([utf8.encode("[]"), Uint8Array.of(0xc3)]));
});

test("inflation verifies exact size even when the claimed prefix is complete JSON", () => {
  function open(text: string, size: number) {
    const packed = deflateSync(utf8.encode(text));
    const data = new Uint8Array(5 + packed.length);
    data[0] = 1;
    new DataView(data.buffer).setUint32(1, size);
    data.set(packed, 5);
    return decodeVaultSources(
      [{ type: VAULT_SOURCE_CHUNK, data }],
      vaultSourceIndex(1, [sha256PortableBytes(data).slice(7)]),
    );
  }
  assert.deepEqual(open("[{}]", 4), [{}]);
  assert.throws(() => open("[{}] ", 4));
  assert.throws(() => open("[{}]", 5));
});

test("segmented and one-shot SHA-256 agree at UTF-8, padding and scratch boundaries", async () => {
  for (const n of [0, 55, 56, 63, 64, 8191, 8192, 16384, 32765, 32768, 65535, 200000]) {
    const text = "a".repeat(n) + "🌱é".repeat(3);
    const digest = (s: string) => "sha256:" + createHash("sha256").update(s).digest("hex");
    assert.equal(sha256PortableBasis(text), digest(text));
    assert.equal(await wildzDocumentTextDigest(text), digest(text).slice(7));
    const value = {
      creations: {
        a: { command: { workerSources: [{ card: { manifest: { history: { events: [{ text }] } } } }] } },
      },
      items: [text, text],
    };
    assert.equal(digestCarriedHistory(value), digest(canonicalPortableCardJson(value)));
  }
});

test("compressed originals restore byte for byte and fail closed on size mismatch or corruption", async () => {
  const source = utf8.encode("🌷".repeat(131072));
  const blob = await new Response(new Blob([source]).stream().pipeThrough(new CompressionStream("gzip"))).blob();
  assert.deepEqual(await unpackOriginal(blob, source.length), source);
  for (const size of [0, source.length - 1, source.length + 1]) await assert.rejects(unpackOriginal(blob, size));
  await assert.rejects(unpackOriginal(blob.slice(0, -1), source.length));
});

test("only the exact imported identity can reuse its SDK projection", async () => {
  const { keyFile } = await createReceizIdentityKeyFile({
    owner: { uid: "projection-test", username: "projection_test", displayName: "Test" },
    portableState: null,
  });
  const opened = await readImportIdentity(utf8.encode(serializeReceizIdentityArtifact(keyFile)));
  assert.ok(Object.isFrozen(opened.keyFile.owner));
  assert.equal(await projectImportIdentity(opened.keyFile), opened.projection);
  assert.notEqual(await projectImportIdentity(structuredClone(opened.keyFile)), opened.projection);
});

test("a construction worker can share its exact card without sharing an event or trusting a digest", () => {
  const read = vaultJsonReader();
  const card = {manifest: {history: {events: [{eventId: "e1", value: 1}]}}, proof: {digest: "same"}};
  const altered = structuredClone(card);
  altered.manifest.history.events[0]!.value = 2;
  const load = (body: typeof card) =>
    read(bytes(JSON.stringify({eventId: "repeat", worker: body}))) as {worker: typeof card};
  const event = load(card);
  const copy = load(card);
  assert.notEqual(event, copy);
  assert.equal(event.worker, copy.worker);
  assert.ok(Object.isFrozen(copy.worker.manifest.history.events));
  const changed = load(altered);
  assert.notEqual(changed.worker, event.worker);
  assert.deepEqual(changed.worker, altered);
  assert.notEqual(vaultJsonReader()(bytes(JSON.stringify(card))), event.worker);
});

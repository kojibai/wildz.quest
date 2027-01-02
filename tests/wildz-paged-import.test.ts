import { wildzDocumentDigest } from "../src/lib/receiz/wildz-document-digest";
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
import { readWildzOriginal } from "../src/lib/receiz/wildz-sealed-document-store";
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
    assert.equal(await wildzDocumentDigest(utf8.encode(text)), digest(text).slice(7));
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
  const packed = new Uint8Array(await blob.arrayBuffer());
  assert.deepEqual(await readWildzOriginal(structuredClone({ bytes: packed, originalSize: source.length })), source);
  assert.deepEqual(await readWildzOriginal({ bytes: blob, originalSize: source.length }), source);
  assert.equal(await readWildzOriginal({ bytes: source }), source);
  await assert.rejects(readWildzOriginal({ bytes: packed.slice(1), originalSize: source.length }));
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

test("one import encoder produces the original ordered inventory digest across UTF-8 page boundaries", async () => {
  const { createWildzImportTextDigest } = await import("../src/lib/receiz/wildz-document-digest");
  const digest = await createWildzImportTextDigest();
  const texts = ["x".repeat(32767) + "🐾", "", "é".repeat(48000), "a".repeat(32768), "🐾", "\ud800"];
  const actual = await Promise.all(texts.map(digest));
  assert.deepEqual(actual, texts.map(text => createHash("sha256").update(text).digest("hex")));
});

test("vault pages share only identical building and event aliases without erasing history", () => {
  const source = { id: "house", workers: [{ revision: 2, evidence: ["one", "one"] }] };
  const event = { eventId: "created", payload: { record: source } };
  const world = { creations: { house: source }, creationEvents: { house: event, created: event } };
  const text = JSON.stringify({ ownedWorldAdditions: world });
  for (const blocks of [bytes(text), [utf8.encode(text)]]) {
    const parsed = vaultJsonReader()(blocks) as { ownedWorldAdditions: typeof world };
    const { creations, creationEvents } = parsed.ownedWorldAdditions;
    assert.equal(JSON.stringify(parsed), text);
    assert.equal(creations.house, creationEvents.house.payload.record);
    assert.equal(creationEvents.created, creationEvents.house);
    assert.ok(Object.isFrozen(creations.house.workers[0]!.evidence));
  }
  const changed = text.replace('"revision":2', '"revision":3').replace('"eventId":"created"', '"eventId":"other"');
  const parsed = vaultJsonReader()(bytes(changed)) as { ownedWorldAdditions: typeof world };
  assert.equal(JSON.stringify(parsed), changed);
  assert.notEqual(parsed.ownedWorldAdditions.creations.house, parsed.ownedWorldAdditions.creationEvents.house.payload.record);
  assert.notEqual(parsed.ownedWorldAdditions.creationEvents.created, parsed.ownedWorldAdditions.creationEvents.house);
});

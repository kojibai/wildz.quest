import { assertWildzRemoteSealPayloadSafe } from "../src/lib/receiz/wildz-remote-seal-guard";
import { sealCollectedCard } from "../src/features/play/portable-card";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createReceizIdentityKeyFile, verifyReceizArtifact, readReceizIdentityArtifact } from "@receiz/sdk";
import { packWildzCardSealPayload, unpackWildzCardSealPayload } from "../src/lib/receiz/wildz-card-seal-payload";
import { withWildzPngPayloadChunk, readWildzPngPayloadChunks, embedPortableVaultInPng, createReceizProofObjectArtifact } from "../src/features/play/card-export";
import { createWildzIdentityBoundPlayerVault } from "../src/lib/receiz/wildz-identity-vault-binding";
import { createWildsPlayerVault } from "../src/features/play/wilds-player-vault";
import { initialPlayState } from "../src/features/play/game-state";
import { embedReceizProofObjectInPng, readReceizProofObjectFromPng } from "../src/features/play/portable-vault-png";
import { openWildzSealedCard } from "../src/lib/receiz/wildz-sealed-card";
import { inspectWildzPngProof, hasWildzCanonicalPngProof, extractWildzSealedPngBasis } from "../src/lib/receiz/wildz-png-envelope";

const png = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64"));

test("looking up proof metadata and extracting the basis do not copy the full PNG as scratch space", () => {
  const sealed = withWildzPngPayloadChunk(png, "receiz.proof_bundle", "transport marker");
  let copied = 0;
  const original = sealed.slice.bind(sealed);
  sealed.slice = (start, end) => { const copy = original(start, end); copied += copy.length; return copy; };
  assert.equal(hasWildzCanonicalPngProof(sealed), true);
  assert.deepEqual(extractWildzSealedPngBasis(sealed), png);
  assert.equal(copied, 0);
  sealed[sealed.length - 1]! ^= 1;
  assert.throws(() => hasWildzCanonicalPngProof(sealed), /png_crc_invalid:IEND/);
  assert.throws(() => extractWildzSealedPngBasis(sealed), /png_crc_invalid:IEND/);
});

test("a routing scan detects competing embedded proofs and checks every trailing CRC", () => {
  const packed = withWildzPngPayloadChunk(png, "wildz.identity-envelope.v1", "{}");
  const source = embedReceizProofObjectInPng(packed, Uint8Array.of(1, 2, 3));
  const { embedded, packed: marker } = inspectWildzPngProof(source);
  assert.ok(marker && embedded);
  const first = source.subarray(embedded.start - 8, embedded.end + 4);
  const doubled = Buffer.concat([source.subarray(0, embedded.start - 8), first, source.subarray(embedded.start - 8)]);
  assert.equal(inspectWildzPngProof(doubled).duplicate, true);
  doubled[doubled.length - 1]! ^= 1;
  assert.throws(() => inspectWildzPngProof(doubled), /png_crc_invalid:IEND/);
});

test("legacy proof reads skip unrelated chunk copies and detach only the returned proof", () => {
  const proof = Uint8Array.of(9, 8, 7);
  const large = withWildzPngPayloadChunk(png, "wildz.payload", "x".repeat(1_000_000));
  const source = embedReceizProofObjectInPng(large, proof);
  const slice = source.slice.bind(source);
  source.slice = (start, end) => {
    const copy = slice(start, end);
    assert.ok(copy.length <= 4);
    return copy;
  };
  const buffer = Buffer.from(source);
  const fromArray = readReceizProofObjectFromPng(source);
  const fromBuffer = readReceizProofObjectFromPng(buffer);
  source.fill(0);
  buffer.fill(0);
  assert.deepEqual(fromArray.artifactBytes, proof);
  assert.deepEqual(fromBuffer.artifactBytes, proof);
});

test("seal payload preserves the complete signed envelope and unknown PNG namespaces byte-for-byte", async () => {
  const identity = await createReceizIdentityKeyFile({ owner: { uid: "seal-payload-test", username: "keeper" } });
  const card = sealCollectedCard({ formId: "mintcub-1", ownerReceizId: "keeper", encounterId: "payload-test", capturedAt: "2026-09-23T21:00:00.000Z" });
  const player = createWildsPlayerVault({ playerId: "keeper", exportedAt: "2026-09-23T21:00:00.000Z", playState: { ...initialPlayState, inventory: [card] }, settings: { avatarStyle: null, movementMode: "walk", audio: {} }, personalEvents: [], canonicalCursor: { worldId: "wilds:global:v3", revision: 0, eventId: null }, receipts: [] });
  const source = withWildzPngPayloadChunk(png, "other.application", "preserve exactly");
  const signed = await createWildzIdentityBoundPlayerVault({ keyFile: identity.keyFile, vaultBytes: embedPortableVaultInPng(source, [card], player) });
  await assert.rejects(assertWildzRemoteSealPayloadSafe(signed), /private_identity_requires_local_sealing/);
  const originalFetch = globalThis.fetch;
  let uploads = 0;
  globalThis.fetch = async () => { uploads++; throw new Error("unexpected upload"); };
  try {
    await assert.rejects(createReceizProofObjectArtifact(new Blob([signed.slice().buffer], { type: "image/png" }),
      "private-vault.png", "vault"), /wildz_local_signer_storage_unavailable/);
    assert.equal(uploads, 0);
  } finally { globalThis.fetch = originalFetch; }
  await assertWildzRemoteSealPayloadSafe(png);
  const packed = await packWildzCardSealPayload(signed);
  await assert.rejects(assertWildzRemoteSealPayloadSafe(packed), /private_identity_requires_local_sealing/);
  assert.deepEqual(await unpackWildzCardSealPayload(packed), signed);
  assert.equal((await readReceizIdentityArtifact(packed)).keyId, identity.keyFile.keyId, "standard SDK readers can find the carried identity");
  await assert.rejects(packWildzCardSealPayload(packed), /already_packed/);
  const tampered = withWildzPngPayloadChunk(packed, "other.application", "changed");
  await assert.rejects(unpackWildzCardSealPayload(tampered), /binding_invalid/);
  assert.notEqual((await verifyReceizArtifact(packed)).status, "verified-artifact", "packing cannot create a canonical seal");
  await assert.rejects(openWildzSealedCard({ bytes: packed, mimeType: "image/png" }), /verification_failed/);
});

test("metadata replacement preserves neighboring chunks and checks every original CRC", () => {
  const before = withWildzPngPayloadChunk(png, "first", "lumière");
  const middle = withWildzPngPayloadChunk(before, "change", "old");
  const source = withWildzPngPayloadChunk(middle, "last", "🌿");
  const expected = withWildzPngPayloadChunk(before, "last", "🌿");
  const framed = new Uint8Array(source.length + 9);
  framed.set(source, 5);
  const view = framed.subarray(5, 5 + source.length);
  assert.deepEqual(withWildzPngPayloadChunk(view, "change", null), expected);
  assert.deepEqual(withWildzPngPayloadChunk(view, "change", "new"), withWildzPngPayloadChunk(expected, "change", "new"));
  view[view.length - 13]! ^= 1;
  assert.throws(() => withWildzPngPayloadChunk(view, "change", "new"), /png_crc_invalid:tEXt/);
});

test("synchronous save metadata reads borrow the PNG body and return independent output", () => {
  const source = withWildzPngPayloadChunk(png, "other.application", "x".repeat(1024 * 1024));
  const original = source.slice.bind(source);
  let copied = 0;
  source.slice = (start, end) => { const copy = original(start, end); copied += copy.length; return copy; };
  const written = withWildzPngPayloadChunk(source, "fixture", "one");
  assert.deepEqual(readWildzPngPayloadChunks(source, "fixture"), []);
  assert.ok(copied < 1024, "no full image copy for metadata reads");
  source.fill(0);
  assert.deepEqual(readWildzPngPayloadChunks(written, "fixture"), ["one"]);
  assert.equal(readWildzPngPayloadChunks(written, "other.application")[0]?.length, 1024 * 1024);
});

test("a packed save opens once, validates its inner identity, then retains the admitted file", async () => {
  const { createMemoryWildzContinuityDatabase } = await import("./support/memory-wildz-continuity-database");
  const { createWildzIdentityRepository } = await import("../src/lib/receiz/wildz-identity-repository");
  const { createWildzArtifactCodec } = await import("../src/lib/receiz/wildz-artifact-codec");
  const { signedLocalCardFixture } = await import("./support/local-seal-fixture");
  const signed = await signedLocalCardFixture();
  const payload = await packWildzCardSealPayload(signed);
  const bytes = withWildzPngPayloadChunk(payload, "receiz.proof_bundle", "transport marker");
  const events: string[] = [];
  let rejectDocument = false;
  let inner = payload;
  // Exercise routing separately from SDK verification. The real store's
  // verifier must reject this marker, as checked below.
  const database = createMemoryWildzContinuityDatabase();
  const repository = createWildzIdentityRepository({ database });
  const codec = createWildzArtifactCodec({
    identityRepository: { prepare: file => { events.push("identity"); return repository.prepare(file); } },
    commerceVaultReader: { inspect: async () => null },
    artifactOpener: { open: async () => { events.push("native"); throw Error("no native custody"); } },
    sealedDocumentStore: {
      retain: async () => assert.fail("unexpected second verification"),
      openForImport: async input => {
        events.push("open");
        assert.deepEqual(input.bytes, bytes);
        if (rejectDocument) throw Error("wildz_document_native_custody_required");
        return { payloadBytes: inner, payloadFilename: input.filename, payloadMimeType: input.mimeType,
          retain: async () => { events.push("retain"); return { artifactSha256: "a".repeat(64) }; } };
      }
    }
  });
  const inspect = () => codec.inspect({ bytes, mimeType: "image/png", name: "keeper.png" });
  assert.equal((await inspect()).kind, "card-vault");
  assert.deepEqual(events.splice(0), ["open", "identity", "retain"]);
  const { appendWildzIdentityBindingTrailer, readWildzIdentityBindingFromEnvelope } = await import("../src/lib/receiz/wildz-identity-binding");
  const { splitWildzPngEnvelope } = await import("../src/lib/receiz/wildz-png-envelope");
  const binding = readWildzIdentityBindingFromEnvelope(signed);
  const { pngBasis } = splitWildzPngEnvelope(signed);
  for (const change of [
    { signatureB64Url: (binding.signatureB64Url[0] === "A" ? "B" : "A") + binding.signatureB64Url.slice(1) },
    { vaultDigest: "sha256:" + "0".repeat(64) },
    { playerPayloadDigest: "sha256:" + "0".repeat(64) }
  ]) {
    inner = await packWildzCardSealPayload(appendWildzIdentityBindingTrailer(pngBasis, { ...binding, ...change }));
    assert.equal((await inspect()).kind, "invalid");
    assert.deepEqual(events.splice(0), ["open", "identity"]);
  }
  inner = withWildzPngPayloadChunk(payload, "other.application", "modified");
  assert.equal((await inspect()).kind, "invalid");
  assert.deepEqual(events.splice(0), ["open"]);
  rejectDocument = true;
  assert.equal((await inspect()).kind, "invalid");
  assert.deepEqual(events, ["open", "native"]);
  const { createWildzSealedDocumentStore } = await import("../src/lib/receiz/wildz-sealed-document-store");
  await assert.rejects(createWildzSealedDocumentStore(database).openForImport({
    bytes, filename: "keeper.png", mimeType: "image/png"
  }));
  assert.deepEqual(database.dump().artifacts, []);
});

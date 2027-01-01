import { admittedInventoryDiagnostics } from "../src/features/play/admitted-inventory";
import assert from "node:assert/strict";
import { test } from "node:test";
import { canonicalPortableCardJson, canonicalHistoryParts, sealCollectedCard, sha256PortableBasis } from "../src/features/play/portable-card";
import { initialPlayState } from "../src/features/play/game-state";
import { createWildsPlayerVault, verifyWildsPlayerVault } from "../src/features/play/wilds-player-vault";
import { createRetainedProofJson, freezeProofValue, encodeProofJson } from "../src/features/play/retained-proof-json";
import { createRetainedPortableVaultWriter, embedPortableVaultInPng, withPreparedPortableVaultPng, readWildzPlayerVaultAppendFromPng } from "../src/features/play/card-export";
import { createWildzIdentityBoundPreparedVault } from "../src/lib/receiz/wildz-identity-vault-binding";
import { createReceizIdentityKeyFile } from "@receiz/sdk";
import { requireWildzIdentityBindingFromEnvelope } from "../src/lib/receiz/wildz-identity-binding";

const png = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64"));
const card = (id: string) => sealCollectedCard({ formId: "mintcub-1", ownerReceizId: "keeper", encounterId: id, capturedAt: "2026-09-15T00:00:00.000Z" });
const inputFor = (inventory: ReturnType<typeof card>[]) => ({ playerId: "keeper", exportedAt: "2026-09-15T00:00:00.000Z", playState: { ...initialPlayState, inventory }, settings: { avatarStyle: null, movementMode: "walk" as const, audio: {} }, personalEvents: [], canonicalCursor: { worldId: "wilds:global:v3" as const, revision: 0, eventId: null }, receipts: [] });

test("construction mesh and evidence canonical bytes stay identical after scalar and pair allocation changes", () => {
  const compare = new Intl.Collator("en-US").compare;
  const original = (value: unknown): unknown => Array.isArray(value) ? value.map(original)
    : value && typeof value === "object" ? Object.fromEntries(Object.entries(value)
      .sort(([a], [b]) => compare(a,b)).map(([k,v]) => [k,original(v)])) : value;
  const mesh = Array.from(new Float32Array(Array.from({length:8190},(_,i)=>Math.sin(i)*10000)));
  const basis = { positions:mesh, keys:JSON.parse('{"é":1,"é":2,"2":3,"10":4,"__proto__":5}'),
    values:[false,null,undefined,,-0,NaN,Infinity,{},[{y:2,x:1}]], asset:card("geometry") };
  for (const value of [1,2]) {
    mesh[31]=value;
    const bytes = JSON.stringify(original(basis));
    assert.equal(canonicalPortableCardJson(basis),bytes);
    assert.equal(canonicalPortableCardJson(JSON.parse(bytes)),bytes);
  }
});

test("portable field order survives a POSIX reopen and preserves historical player bytes", () => {
  const input = inputFor([card("locale")]);
  const player = createWildsPlayerVault(input);
  const { payloadDigest, ...basis } = player;
  const posix = new Intl.Collator("en-US-u-va-posix").compare;
  // Reproduce the old writer independently, including JSON integer keys.
  const legacy = JSON.stringify(basis, (_key, value) => value && typeof value === "object" && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort(posix).map(key => [key, value[key]])) : value);
  const historical = { ...basis, payloadDigest: sha256PortableBasis(legacy) };
  assert.notEqual(historical.payloadDigest, payloadDigest);
  assert.equal(verifyWildsPlayerVault(historical).ok, true);
  const bytes = canonicalPortableCardJson(basis);
  assert.equal(sha256PortableBasis(bytes), payloadDigest);
  const original = String.prototype.localeCompare;
  try {
    String.prototype.localeCompare = function(other: string) { return posix(String(this),other); };
    const reopened = JSON.parse(JSON.stringify(player));
    assert.equal(verifyWildsPlayerVault(reopened, {admitImportedCards:true}).ok, true);
    assert.equal(createWildsPlayerVault(input).payloadDigest,payloadDigest);
    assert.equal([...canonicalHistoryParts(basis)].join(""),bytes);
    assert.equal(createRetainedProofJson()(basis),bytes);
    assert.equal(verifyWildsPlayerVault({...historical, playerId:"other"}).ok,false);
    assert.equal(verifyWildsPlayerVault({...player, playerId:"other"}).ok,false);
  } finally { String.prototype.localeCompare = original; }
});

test("retained canonical proof representation is byte-identical and never retains mutable caller data", () => {
  const serialize = createRetainedProofJson();
  const mutable = { value: { count: 1 }, omitted: undefined, entries: [undefined, null, -0], 12: "b", 2: "a", "a!": true, A: 7 };
  assert.equal(serialize(mutable), canonicalPortableCardJson(mutable));
  Object.freeze(mutable);
  mutable.value.count = 2;
  assert.equal(serialize(mutable), canonicalPortableCardJson(mutable));
  freezeProofValue(mutable);
  assert.throws(() => { mutable.value.count = 3; }, TypeError);
  assert.equal(serialize(mutable), canonicalPortableCardJson(mutable));
});

test("unchanged proof sections survive new history; only additions acquire new sections", () => {
  const writer = createRetainedPortableVaultWriter();
  const first = card("first"), second = card("second");
  const initial = inputFor([first, second]);
  const capture = (input: Parameters<typeof writer.prepare>[2]) => {
    const { prepared } = writer.prepare(png, input.playState.inventory, input);
    return withPreparedPortableVaultPng(prepared, contents => contents.bytes);
  };
  assert.deepEqual(capture(initial), embedPortableVaultInPng(png, initial.playState.inventory, createWildsPlayerVault(initial)));
  assert.equal(writer.diagnostics().cardSectionsPrepared, 2);
  const history = { ...initial, playState: { ...initial.playState, player: { x: 17, z: -2 } }, personalEvents: [{ eventId: "event-one", kind: "harvest", occurredAt: "2026-09-15T00:00:01.000Z" }] };
  const admissionsBeforeHistory = admittedInventoryDiagnostics().verifierCalls;
  const updated = capture(history);
  assert.equal(admittedInventoryDiagnostics().verifierCalls, admissionsBeforeHistory);
  assert.deepEqual(updated, embedPortableVaultInPng(png, history.playState.inventory, createWildsPlayerVault(history)));
  assert.deepEqual(readWildzPlayerVaultAppendFromPng(updated).player.personalEvents, history.personalEvents);
  assert.equal(writer.diagnostics().cardSectionsPrepared, 2);
  const third = card("third");
  capture({ ...history, playState: { ...history.playState, inventory: [first, second, third] } });
  assert.equal(writer.diagnostics().cardSectionsPrepared, 3);
  capture({ ...history, playState: { ...history.playState, inventory: [third, first] } });
  assert.equal(writer.diagnostics().cardSectionsPrepared, 3);
  const invalid = structuredClone(first); invalid.manifest.name = "tampered";
  assert.throws(() => capture(inputFor([invalid])), /cards_invalid/);
});

test("only writer-owned exact bytes can use prepared signing and custody is single-use", async () => {
  const { keyFile } = await createReceizIdentityKeyFile({ owner: { uid: "retained-vault", username: "keeper" } });
  const writer = createRetainedPortableVaultWriter(), input = inputFor([card("sign")]);
  const { prepared } = writer.prepare(png, input.playState.inventory, input);
  const bytes = await createWildzIdentityBoundPreparedVault({ keyFile, prepared });
  assert.equal((await requireWildzIdentityBindingFromEnvelope(bytes)).keyId, keyFile.keyId);
  assert.throws(() => createWildzIdentityBoundPreparedVault({ keyFile, prepared }), /custody_missing/);
  assert.throws(() => createWildzIdentityBoundPreparedVault({ keyFile, prepared: { kind: "wildz.prepared-vault-png" } }), /custody_missing/);
});

test("large retained player history preserves the verified player and exact canonical PNG", () => {
  const input = inputFor([card("large-atlas")]);
  input.playState.explorationAtlas = { version: 1, rows: Array.from({ length: 6000 }, (_, z) => ({ z, ranges: [{ minX: -11, maxX: 35 }] })), siteKeys: [] };
  const player = createWildsPlayerVault(input);
  const canonical = embedPortableVaultInPng(png, player.playState.inventory, player);
  const { prepared } = createRetainedPortableVaultWriter().prepare(png, player.playState.inventory, player);
  const written = withPreparedPortableVaultPng(prepared, contents => contents.bytes);
  assert.deepEqual(written, canonical);
  assert.deepEqual(readWildzPlayerVaultAppendFromPng(written).player, JSON.parse(canonicalPortableCardJson(player)));
});

test("bounded UTF-8 encoding preserves Unicode across batch boundaries", () => {
  const text = "x".repeat(65535) + "😀" + "é漢字".repeat(30000) + "\ud800";
  assert.deepEqual(encodeProofJson(text), new TextEncoder().encode(text));
});

test("complete player event and receipt histories survive export beyond 2048 entries", () => {
  const input = inputFor([card("history")]);
  const events = Array.from({ length: 4096 }, (_, index) => ({ eventId: `history-${index}`, kind: "harvest", occurredAt: new Date(1700000000000 + index * 1000).toISOString() }));
  const receipts = events.map(event => ({ eventId: event.eventId, digest: `sha256:${"a".repeat(64)}` }));
  const player = createWildsPlayerVault({ ...input, personalEvents: events, receipts });
  const bytes = embedPortableVaultInPng(png, player.playState.inventory, player);
  const restored = readWildzPlayerVaultAppendFromPng(bytes).player;
  assert.equal(restored.personalEvents.length, events.length);
  assert.equal(restored.receipts.length, receipts.length);
  assert.deepEqual(new Set(restored.personalEvents.map(event => event.eventId)), new Set(events.map(event => event.eventId)));
});

test("a player import migrates each decoded legacy card once and never accepts an altered inner proof", async () => {
  const {extractVerifiedWildzCards} = await import("../src/lib/receiz/wildz-cross-platform-cards");
  const {prepareWildzPlayerPlayState} = await import("../src/features/identity/wildz-restore");
  const {wildsInventoryConvergenceDiagnostics} = await import("../src/features/play/wilds-inventory-convergence");
  const {sha256PortableBasis} = await import("../src/features/play/portable-card");
  const {verifyWildsPlayerVault} = await import("../src/features/play/wilds-player-vault");
  const inventory = [card("import-one"), card("import-two")];
  const writer = createRetainedPortableVaultWriter();
  const {prepared} = writer.prepare(png, inventory, inputFor(inventory));
  const bytes = withPreparedPortableVaultPng(prepared, contents => contents.bytes);
  const before = wildsInventoryConvergenceDiagnostics().legacyMigrations;
  const {assets,player} = extractVerifiedWildzCards({pngBasis:bytes, verifiedPortableSnapshot:null, restoredVaultFiles:[]});
  assert.ok(player);
  const restored = prepareWildzPlayerPlayState(player,assets);
  assert.deepEqual(restored.inventory.map(entry => entry.id),inventory.map(entry => entry.id));
  assert.equal(wildsInventoryConvergenceDiagnostics().legacyMigrations - before,inventory.length);
  const {payloadDigest,...tampered} = structuredClone(player);
  tampered.playState.inventory[0]!.manifest.name += " altered";
  const alteredDigest = sha256PortableBasis(canonicalPortableCardJson(tampered));
  assert.notEqual(alteredDigest,payloadDigest);
  assert.equal(verifyWildsPlayerVault({...tampered,payloadDigest:alteredDigest},{admitImportedCards:true}).ok,false);
});

test("a segmented single PNG reopens offline with exact ordered cards, media and player history", async () => {
  const { extractVerifiedWildzCards } = await import("../src/lib/receiz/wildz-cross-platform-cards");
  const { verifyPortableVaultPng } = await import("../src/features/play/card-export");
  const { parsePng } = await import("../src/features/play/portable-card-png-proof");
  const { decodeVaultSources, VAULT_SOURCE_CHUNK } = await import("../src/features/play/vault-source-blocks");
  const { sha256PortableBasis } = await import("../src/features/play/portable-card");
  const input = inputFor(Array.from({ length: 259 }, (_, i) => card("segment-" + i)));
  const player = createWildsPlayerVault({ ...input, receipts: [{ eventId: "media:original", digest: "sha256:" + "e".repeat(64),
    ownershipClaim: { caption: "💚", bytes: "original-media" } }] });
  const { payloadDigest, ...basis } = player;
  assert.equal(payloadDigest, sha256PortableBasis(canonicalPortableCardJson(basis)));
  const assets = player.playState.inventory;
  const writer = createRetainedPortableVaultWriter();
  const bytes = withPreparedPortableVaultPng(writer.prepare(png, assets, player).prepared, held => held.bytes);
  assert.deepEqual(bytes, embedPortableVaultInPng(png, assets, player));
  const { isSegmentedWildzVault, isSegmentedWildzVaultFile } = await import("../src/lib/receiz/wildz-png-envelope");
  const { keyFile } = await createReceizIdentityKeyFile({ owner: { uid: "retained-vault", username: "keeper" } });
  const signed = await createWildzIdentityBoundPreparedVault({ keyFile, prepared: writer.prepare(png, assets, player).prepared });
  assert.equal((await requireWildzIdentityBindingFromEnvelope(signed)).keyId, keyFile.keyId);
  for (const [sample, expected] of [[signed, true], [png, false], [bytes.slice(0, -12), false]] as const) {
    assert.equal(isSegmentedWildzVault(sample), expected);
    assert.equal(await isSegmentedWildzVaultFile(new File([sample.slice()], "vault.png")), expected);
  }
  const chunks = parsePng(bytes);
  const blocks = chunks.filter(chunk => chunk.type === VAULT_SOURCE_CHUNK);
  assert.ok(blocks.length >= 3);
  const header = JSON.parse(new TextDecoder().decode(chunks.find(chunk => chunk.type === "rzVt")!.data));
  assert.equal(header.player.playState.inventory, undefined);
  assert.ok(verifyPortableVaultPng(bytes).ok);
  const restored = extractVerifiedWildzCards({ pngBasis: bytes.slice(), verifiedPortableSnapshot: null, restoredVaultFiles: [] });
  assert.deepEqual(restored.player, JSON.parse(JSON.stringify(player)));
  assert.equal(restored.assets.length, assets.length);
  for (const changed of [blocks.slice(1), blocks.slice().reverse(), [...blocks, blocks[0]!]]) {
    assert.throws(() => decodeVaultSources(changed, header.sourceBlocks), /invalid/);
  }
  blocks.at(-1)!.data[8]! ^= 1;
  assert.throws(() => decodeVaultSources(blocks, header.sourceBlocks), /invalid/);
});

test("101 cards after three births reopen from the compact signed record with both parent revisions", async () => {
  const { applyWildsInput, createOwnerBoundInitialPlayState } = await import("../src/features/play/game-state");
  const { admitLegacyCard } = await import("../src/features/play/living-card-proof");
  const { readVerifiedWildzPlayerVaultSections } = await import("../src/features/play/card-export");
  const { isSegmentedWildzVault, splitWildzPngEnvelope } = await import("../src/lib/receiz/wildz-png-envelope");
  const at = "2026-09-15T00:00:00.000Z";
  const inventory = Array.from({ length: 98 }, (_, i) => admitLegacyCard(card("family-" + i), at));
  let state: typeof initialPlayState = { ...createOwnerBoundInitialPlayState("keeper", at), inventory,
    selectedAssetId: inventory[0]!.id, fusionSparks: 3 };
  const writer = createRetainedPortableVaultWriter();
  const { keyFile } = await createReceizIdentityKeyFile({ owner: { uid: "family-save", username: "keeper" } });
  for (let i = 0; i < 3; i++) {
    const fusedAt = `2026-09-15T01:00:0${i}.000Z`;
    state = applyWildsInput(state, { type: "fuse-cards", parentAId: inventory[i*2]!.id,
      parentBId: inventory[i*2+1]!.id, inheritance: "balanced", ownerReceizId: "keeper", fusedAt });
    assert.equal(state.inventory.length, 99 + i);
    state = applyWildsInput(state, { type: "finish-lineage-reveal" });
    const input = { ...inputFor([]), playState: state, exportedAt: fusedAt };
    const { prepared, playerPayloadDigest } = writer.prepare(png, state.inventory, input);
    const expected = createWildsPlayerVault(input);
    assert.equal(playerPayloadDigest, expected.payloadDigest);
    const signed = await createWildzIdentityBoundPreparedVault({ keyFile, prepared });
    assert.ok(isSegmentedWildzVault(signed));
    assert.equal((await requireWildzIdentityBindingFromEnvelope(signed)).keyId, keyFile.keyId);
    const { pngBasis } = splitWildzPngEnvelope(signed);
    const { wildsCardVerificationDiagnostics } = await import("../src/features/play/portable-card");
    const previous = wildsCardVerificationDiagnostics().executions;
    const { player, vaultDigest } = readVerifiedWildzPlayerVaultSections(pngBasis);
    assert.equal(wildsCardVerificationDiagnostics().executions - previous, state.inventory.length,
      "verify each external source once, without verifying its regenerated base again");
    const { extractVerifiedWildzCardsCooperatively } = await import("../src/lib/receiz/wildz-cross-platform-cards");
    const extracted = await extractVerifiedWildzCardsCooperatively({pngBasis,verifiedPortableSnapshot:null,restoredVaultFiles:[]});
    assert.equal(extracted.primaryPlayerVaultDigest, vaultDigest);
    assert.equal(extracted.player?.payloadDigest, player.payloadDigest);
    const { takeImportedWildsPlayState } = await import("../src/features/play/wilds-player-vault");
    assert.ok(extracted.player);
    assert.equal(takeImportedWildsPlayState(player), undefined, "a different decode has no retained projection");
    const projection = takeImportedWildsPlayState(extracted.player);
    const { normalizeWildsRuntimePlayState } = await import("../src/features/play/game-state");
    assert.deepEqual(projection, normalizeWildsRuntimePlayState(player.playState, player.playerId));
    assert.deepEqual(extracted.player.playState.inventory.map(c => c.proof.digest), state.inventory.map(c => c.proof.digest));
    assert.equal(takeImportedWildsPlayState(extracted.player), undefined, "the writable projection is handed off once");
    assert.equal(canonicalPortableCardJson(player), canonicalPortableCardJson(expected));
    assert.equal(writer.diagnostics().cardSectionsPrepared, 99 + 3 * i);
  }
});

test("a fresh vault checks the exact owner, consumes custody on denial and still rejects changed imports", async () => {
  const writer = createRetainedPortableVaultWriter();
  const inventory = Array.from({length:32}, (_,i) => card("fresh-"+i));
  const { keyFile } = await createReceizIdentityKeyFile({ owner: { uid:"fresh", username:"keeper" } });
  const other = await createReceizIdentityKeyFile({ owner: { uid:"other", username:"other" } });
  const first = writer.prepare(png, inventory, inputFor(inventory));
  await assert.rejects(createWildzIdentityBoundPreparedVault({prepared:first.prepared, keyFile:other.keyFile}), /owner_mismatch/);
  assert.throws(() => createWildzIdentityBoundPreparedVault({prepared:first.prepared, keyFile}), /custody_missing/);
  const next = writer.prepare(png, inventory, inputFor(inventory));
  const bytes = await createWildzIdentityBoundPreparedVault({prepared:next.prepared, keyFile});
  assert.equal((await requireWildzIdentityBindingFromEnvelope(bytes)).playerPayloadDigest, next.playerPayloadDigest);
  const changed = bytes.slice();
  changed[40]! ^= 1;
  await assert.rejects(requireWildzIdentityBindingFromEnvelope(changed));
});

test("streamed login retains exact admitted cards, verifies just the insertion and rejects altered bodies",async()=>{
  const {loginStream,readLoginStream} = await import("../src/lib/performance/wildz-login-rows");
  const {verifyAndAdmitWildsCard} = await import("../src/features/play/admitted-inventory");
  const first = createWildsPlayerVault(inputFor([card("first"),card("last")]));
  const held = JSON.parse(JSON.stringify(first.playState)) as typeof first.playState;
  for (const asset of held.inventory) assert.ok(verifyAndAdmitWildsCard(asset));
  const player = createWildsPlayerVault(inputFor([card("last"),card("added"),card("first")]));
  const source = {playerId:player.playerId,player,binding:{} as NonNullable<Parameters<typeof loginStream>[0]["binding"]>};
  const received = await readLoginStream(loginStream(source),held);
  assert.deepEqual(received,JSON.parse(JSON.stringify(source)));
  assert.equal(received.player.playState.inventory[0],held.inventory[1]);
  assert.equal(received.player.playState.inventory[2],held.inventory[0]);
  const before = admittedInventoryDiagnostics().verifierCalls;
  assert.ok(verifyWildsPlayerVault(received.player,{admitImportedCards:true}).ok);
  assert.equal(admittedInventoryDiagnostics().verifierCalls-before,1);
  const altered = JSON.parse(JSON.stringify(source));
  altered.player.playState.inventory[0].manifest.extra = "🪶";
  const changed = await readLoginStream(loginStream(altered),held);
  assert.notEqual(changed.player.playState.inventory[0],held.inventory[1]);
  assert.equal(verifyWildsPlayerVault(changed.player,{admitImportedCards:true}).ok,false);
  altered.player.playState.ownedWorldAdditions.creations = JSON.parse('{"__proto__":{"label":"🪶"},"key":{}}');
  altered.player.playState.ownedWorldAdditions.creationEvents = { event: { value: "é" } };
  const bytes = new Uint8Array(await new Response(loginStream(altered)).arrayBuffer());
  const split = bytes.indexOf(0xf0)+1;
  const decoded = await readLoginStream(new ReadableStream({start(c){c.enqueue(bytes.slice(0,split));c.enqueue(bytes.slice(split));c.close();}}));
  assert.deepEqual(decoded,altered);
  await assert.rejects(readLoginStream(new Response(bytes.slice(0,-5)).body!),/rows_invalid/);
  await assert.rejects(readLoginStream(new Response(new Blob([bytes,bytes])).body!),/rows_invalid/);
});

test("signed login crosses 64 and 96 MiB offline without a whole-player copy or replaying a held card",async()=>{
  const {loginStream,readLoginStream} = await import("../src/lib/performance/wildz-login-rows");
  const {bindWildzPlayer,openBoundPlayer} = await import("../src/lib/receiz/wildz-bound-player");
  const {verifyAndAdmitWildsCard} = await import("../src/features/play/admitted-inventory");
  const {wildsCardVerificationDiagnostics} = await import("../src/features/play/portable-card");
  const {keyFile} = await createReceizIdentityKeyFile({owner:{uid:"offline-large",username:"keeper"}});
  const input = inputFor([card("offline-large")]);
  const data = "v".repeat(256*1024);
  const personalEvents = Array.from({length:400},(_,i)=>({
    eventId:"event-"+i,kind:data+i,occurredAt:input.exportedAt
  }));
  const player = createWildsPlayerVault({...input,personalEvents});
  const held = JSON.parse(JSON.stringify(player.playState)) as typeof player.playState;
  assert.ok(verifyAndAdmitWildsCard(held.inventory[0]!));
  const bound = await bindWildzPlayer(player,keyFile);
  const calls = admittedInventoryDiagnostics().verifierCalls;
  const proofs = wildsCardVerificationDiagnostics().executions;
  let total=0;
  const wire = loginStream({...bound,playerId:player.playerId}).pipeThrough(new TransformStream<Uint8Array,Uint8Array>({
    transform(chunk,c) {
      total+=chunk.length;
      assert.ok(chunk.length<=1024*1024);
      c.enqueue(chunk);
    }
  }));
  const received = await readLoginStream(wire,held);
  const opened = await openBoundPlayer(received.player,received.binding,keyFile);
  assert.ok(total>96*1024*1024);
  assert.equal(opened.player.payloadDigest,player.payloadDigest);
  assert.equal(opened.player.personalEvents.length,personalEvents.length);
  // The sealer sorts equal-time events by id. Compare with the signed
  // order and every original event body independently.
  const original = new Map(personalEvents.map(event=>[event.eventId,event.kind]));
  for (const [i,event] of opened.player.personalEvents.entries()) {
    assert.equal(event.eventId,player.personalEvents[i]!.eventId);
    assert.ok(event.kind===original.get(event.eventId));
    original.delete(event.eventId);
  }
  assert.equal(original.size,0);
  assert.equal(opened.player.playState.inventory[0],held.inventory[0]);
  assert.equal(admittedInventoryDiagnostics().verifierCalls,calls);
  assert.equal(wildsCardVerificationDiagnostics().executions,proofs);
});

test("cooperative import consumes the exact roster once in signed order and refuses substituted cards", async () => {
  const { verifyWildsPlayerVaultSteps } = await import("../src/features/play/wilds-player-vault");
  const { prepareWildzPlayerPlayState } = await import("../src/features/identity/wildz-restore");
  const { wildsCardVerificationDiagnostics } = await import("../src/features/play/portable-card");
  const player = createWildsPlayerVault(inputFor([card("signed-A"),card("signed-B")]));
  const roster = player.playState.inventory;
  const prepare = () => {
    const steps = verifyWildsPlayerVaultSteps(player, { admitImportedCards: true, cooperative: true });
    let step = steps.next();
    while (!step.done) step = steps.next();
    assert.ok(step.value.ok);
  };
  prepare();
  const before = wildsCardVerificationDiagnostics();
  const accepted = prepareWildzPlayerPlayState(player, [...roster].reverse());
  assert.deepEqual(wildsCardVerificationDiagnostics(), before);
  assert.deepEqual(accepted.inventory, roster);
  prepare();
  assert.throws(() => prepareWildzPlayerPlayState(player, [roster[0]!,roster[0]!]), /binding_invalid/);
  prepare();
  const edited = structuredClone(roster);
  edited[1]!.manifest.name += " changed";
  assert.throws(() => prepareWildzPlayerPlayState(player, edited), /binding_invalid/);
});

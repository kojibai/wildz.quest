import ts from 'typescript';
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { applyWildsInput, initialPlayState } from "../src/features/play/game-state";
import * as portableCardModule from "../src/features/play/portable-card";
import { sealCollectedCard, verifyAnyWildsCard } from "../src/features/play/portable-card";
import { wildsHotspotProjectionDiagnostics } from "../src/features/play/hidden-hotspots";
import { wildsTraversalProjectionDiagnostics } from "../src/features/play/wilds-traversal-capabilities";

test("ten thousand post-upload movement steps reuse exploration and perform no background hotspot or traversal projection work", () => {
  const uploaded = sealCollectedCard({
    formId: "ledgerfox-1",
    ownerReceizId: "atlas-performance-player",
    encounterId: "atlas-performance-upload",
    capturedAt: "2026-08-21T14:00:00.000Z"
  });
  let state = applyWildsInput({ ...structuredClone(initialPlayState), player: { x: 1, z: 1 } }, {
    type: "import-card",
    asset: uploaded
  });
  state = applyWildsInput(state, { type: "move-vector", x: 1, z: 0 });
  const exploration = state.explorationAtlas;
  const hotspots = wildsHotspotProjectionDiagnostics();
  const traversal = wildsTraversalProjectionDiagnostics();

  for (let index = 0; index < 10_000; index += 1) {
    state = applyWildsInput(state, { type: "move-vector", x: index % 2 === 0 ? -1 : 1, z: 0 });
  }

  assert.equal(state.explorationAtlas, exploration);
  assert.deepEqual(wildsHotspotProjectionDiagnostics(), hotspots);
  assert.deepEqual(wildsTraversalProjectionDiagnostics(), traversal);
});

test("a legacy upload and its canonical living admission are verified once each, then reused in gameplay", () => {
  const diagnostics = (portableCardModule as unknown as {
    wildsCardVerificationDiagnostics?: () => { executions: number; admittedCacheHits: number };
  }).wildsCardVerificationDiagnostics;
  assert.equal(typeof diagnostics, "function");
  const uploaded = sealCollectedCard({
    formId: "voltray-1",
    ownerReceizId: "verified-upload-player",
    encounterId: "verified-upload-no-gameplay-recheck",
    capturedAt: "2026-08-26T12:00:00.000Z"
  });
  const before = diagnostics!();
  const admitted = applyWildsInput(initialPlayState, { type: "import-card", asset: uploaded });
  const afterAdmission = diagnostics!();
  assert.equal(afterAdmission.executions, before.executions + 2);

  const exactUploadedCard = admitted.inventory.find((asset) => asset.id === uploaded.id);
  assert.ok(exactUploadedCard);
  for (let index = 0; index < 1_000; index += 1) {
    assert.equal(verifyAnyWildsCard(exactUploadedCard).ok, true);
  }
  const afterGameplay = diagnostics!();
  assert.equal(afterGameplay.executions, afterAdmission.executions);
  assert.equal(afterGameplay.admittedCacheHits - afterAdmission.admittedCacheHits, 1_000);

  const tampered = structuredClone(exactUploadedCard);
  tampered.manifest.name = "Tampered after admission";
  assert.equal(verifyAnyWildsCard(tampered).ok, false);
  assert.equal(diagnostics!().executions, afterGameplay.executions + 1);
});

test("exploration, movement, and atlas rendering contain no verification or repeated background work", async () => {
  const exploration = await readFile("src/features/play/wilds-exploration-atlas.ts", "utf8");
  const canvas = await readFile("src/features/play/WildsAtlasCanvas.tsx", "utf8");
  const campaign = await readFile("src/features/play/PlayCampaign.tsx", "utf8");
  const gameState = await readFile("src/features/play/game-state.ts", "utf8");
  for (const source of [exploration, canvas]) {
    assert.doesNotMatch(source, /verifyAnyWildsCard|verifyPortableCard|setInterval|setTimeout|requestIdleCallback|fetch\(/);
  }
  assert.doesNotMatch(exploration, /nearbyHiddenHotspots|hotspotsForRegion|sampleWildsTerrain/);
  const parsed = ts.createSourceFile("game-state.ts", gameState, ts.ScriptTarget.Latest, true);
  let movement = "", dispatch = "";
  const visit = (node: ts.Node): void => {
    if (ts.isIfStatement(node) && /^input\.type\s*===\s*"move"\s*\|\|\s*input\.type\s*===\s*"move-vector"$/.test(node.expression.getText(parsed))) {
      dispatch = node.thenStatement.getText(parsed);
    }
    if (ts.isFunctionDeclaration(node) && node.name?.text === "reduceWildsMovement") {
      movement = node.body?.getText(parsed) ?? "";
    }
    ts.forEachChild(node, visit);
  };
  visit(parsed);
  assert.match(dispatch, /return reduceWildsMovement\(state, input\)/);
  assert.ok(movement.length > 1_000);
  assert.doesNotMatch(dispatch + movement, /verifyAnyWildsCard|verifyPortableCard|nearbyHiddenHotspots|hotspotsForRegion|serializePlayState|fetch\(/);
  assert.match(campaign, /<WildsWorldMap[\s\S]*open=\{exclusiveOwner === "map" && mapOpen\}/);
  assert.match(canvas, /frameloop=\{!active \|\| graphicsLost \|\| !prepared \? "never" : reducedMotion \? "demand" : "always"\}/);
});

test("post-restore saves retain exact admitted cards without repeated proof verification", async () => {
  const { createStoredWildzPlayState } = await import("../src/features/identity/wildz-restore");
  const { normalizeWildsRuntimePlayState, createOwnerBoundInitialPlayState } = await import("../src/features/play/game-state");
  const session = {
    schema: "receiz.wildz.identity_session.v1" as const,
    keyId: "restore-perf-key", actorId: "restore-perf", username: "restore-perf", displayName: "Explorer",
    portableStateStatus: "verified" as const, localAuthority: "verified" as const, remoteStatus: "offline" as const
  };
  const state = applyWildsInput(createOwnerBoundInitialPlayState(session.actorId), {
    type: "import-card", asset: sealCollectedCard({
      formId: "ledgerfox-1", ownerReceizId: session.actorId, encounterId: "restore-save-perf",
      capturedAt: "2026-08-21T14:00:00.000Z"
    })
  });
  const before = portableCardModule.wildsCardVerificationDiagnostics();
  for (let i = 0; i < 20; i++) {
    const saved = createStoredWildzPlayState(session, state);
    assert.equal(saved.playState.explorationAtlas, state.explorationAtlas);
    assert.equal(saved.playState.inventory, state.inventory);
    assert.equal(saved.playState.inventory.at(-1), state.inventory.at(-1));
  }
  assert.equal(portableCardModule.wildsCardVerificationDiagnostics().executions, before.executions);
  const untrusted = structuredClone(state);
  const last = untrusted.inventory.at(-1)!;
  last.manifest.name = "Tampered stored proof";
  const restored = normalizeWildsRuntimePlayState(untrusted, session.actorId);
  assert.equal(restored.inventory.some((asset) => asset.id === last.id), false);
  assert.ok(portableCardModule.wildsCardVerificationDiagnostics().executions > before.executions);
});

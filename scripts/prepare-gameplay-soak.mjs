// Run after pnpm test. This creates only a disposable local identity.
import { mkdir, writeFile } from "node:fs/promises";
import { createReceizIdentityKeyFile } from "@receiz/sdk";
import { admitLegacyCard } from "../.test-build/src/features/play/living-card-proof.js";
import { applyWildsInput, createOwnerBoundInitialPlayState } from "../.test-build/src/features/play/game-state.js";
import { createObservedCreatureTurn, projectCreatureBrain } from "../.test-build/src/features/play/creature-consciousness.js";
import { sealCollectedCard } from "../.test-build/src/features/play/portable-card.js";
import { createRetainedPortableVaultWriter } from "../.test-build/src/features/play/card-export.js";
import { createWildzIdentityBoundPreparedVault } from "../.test-build/src/lib/receiz/wildz-identity-vault-binding.js";

// A separate local Identity Record and card history for each seat.
const seatArg = process.argv.find(arg => arg.startsWith("--seat="));
const seat = seatArg ? Number(seatArg.slice(7)) : 0;
if (seatArg && (!Number.isInteger(seat) || seat < 1 || seat > 8)) throw Error("Use --seat=1 through --seat=8");
const owner = seat ? "keeper" + seat : "keeper";
const { keyFile } = await createReceizIdentityKeyFile({ owner: { uid: seat ? "pressure-test-" + seat : "pressure-test", username: owner } });
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
const exportedAt = "2026-09-15T00:00:00.000Z";
const initial = createOwnerBoundInitialPlayState(owner, exportedAt);
await mkdir("tmp", { recursive: true });
// Optional crossing fixture uses the same held material and work records
// as the component tests. It never publishes the synthetic world.
async function prepareEdge() {
  const {constructionFixture} = await import("../.test-build/tests/support/construction-fixture.js");
  const {FRAME_EDGE, readWorldCoordinates} = await import("../.test-build/src/features/play/wilds-world-frame.js");
  const {projectWildsOwnedWorldAdditions} = await import("../.test-build/src/features/play/wilds-player-world-additions.js");
  const {projectWildsStructureSupports} = await import("../.test-build/src/features/play/wilds-structure-support.js");
  const site = readWorldCoordinates(String(FRAME_EDGE - 1), "0");
  const {finish, request} = constructionFixture(owner);
  const {world} = finish("foundation", {...request, pointer:{...site,y:0}, snapVersion:2, landscapeRule:"wildz.build-ground.v2"});
  const ownedWorldAdditions = projectWildsOwnedWorldAdditions(world,owner);
  const {deckY} = projectWildsStructureSupports(world)[0];
  return {site, deckY, ownedWorldAdditions};
}
const edge = process.argv.includes("--edge") ? await prepareEdge() : null;
const dense = process.argv.includes("--dense") ? (await import("./benchmark-construction-plans.mjs")).denseAdditions : null;
const transcript = process.argv.includes("--transcript");
const gathering = process.argv.includes("--gather");
const large = process.argv.includes("--large") && process.argv.includes("--startup") && !gathering;
const startup = gathering || process.argv.includes("--startup");
for (const [mode, formId, player] of seat ? [
  ["seat-" + seat, "voltray-1", { x: 6176 + (seat - 1) % 4 * 3, z: -34860 + Math.floor((seat - 1) / 4) * 3 }]
] : gathering ? [
  // Land beside real source rings. Admission, inventory and progression use the game.
  ["qawood", "voltray-1", { x: 6178, z: -34907 }],
  ["qastone", "titanseal-1", { x: 6180, z: -34864 }],
  ["qahay", "voltray-1", { x: 6236, z: -34866 }]
] : startup ? [
  [large ? "startup-5000" : "startup", "voltray-1", { x: 6176, z: -34860 }]
] : dense ? [
  ["dense", "voltray-1", { x: 6176, z: -34860 }]
] : edge ? [
  ["edge", "voltray-1", edge.site]
] : transcript ? [
  ["transcript", "ledgerfox-1", { x:4996, z:4932 }]
] : [
  ["flight", "voltray-1", { x: 6176, z: -34860 }],
  ["swim", "ledgerfox-1", { x: 4996, z: 4932 }]
]) {
  const inventory = Array.from({ length: large ? 5000 : startup ? 1000 : 256 }, (_, i) => sealCollectedCard({
    formId, ownerReceizId: owner, encounterId: (seat ? "seat:" + seat + ":" : "pressure:") + i, capturedAt: exportedAt
  }));
  inventory[0] = admitLegacyCard(inventory[0], exportedAt);
  inventory[1] = initial.inventory[0];
  if (transcript) {
    let state = {...initial, inventory:[inventory[0]], selectedAssetId:inventory[0].id,
      selectedCardId:inventory[0].manifest.familyId};
    for (let i=1;i<=80;i++) {
      const turn = createObservedCreatureTurn({
        brain:projectCreatureBrain(state.inventory[0]),ownerActorId:owner,observer:"receiz-twin-local",
        observedAt:new Date(Date.parse(exportedAt)+i*1000).toISOString(),
        message:"Trail "+i+" · Which way now?",
        reply:i%3 ? "Let's follow the river." : "The river bends past those trees. We can follow the water back if we get lost."
      });
      state=applyWildsInput(state,{type:"record-creature-observation",turn});
    }
    if (state.inventory[0].manifest.history.projection.observerMemory?.turns.length!==80) throw Error("Transcript setup failed");
    inventory[0]=state.inventory[0];
  }
  const { prepared } = createRetainedPortableVaultWriter().prepare(new Uint8Array(png), inventory, {
    playerId: owner, exportedAt,
    playState: {
      ...initial, inventory, player, ...(edge || dense ? {ownedWorldAdditions:dense ?? edge.ownedWorldAdditions} : {}),
      siteSpace: { ...initial.siteSpace, position: { ...player, y: edge?.deckY ?? .8 } },
      selectedCardId: inventory[0].manifest.familyId, selectedAssetId: inventory[0].id
    },
    settings: { avatarStyle: null, movementMode: "walk", audio: {} }, personalEvents: [],
    canonicalCursor: { worldId: "wilds:global:v3", revision: 0, eventId: null }, receipts: []
  });
  const bytes = await createWildzIdentityBoundPreparedVault({ prepared, keyFile });
  await writeFile("tmp/gameplay-soak-" + mode + ".png", bytes, { mode: 0o600 });
}

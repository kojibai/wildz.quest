// Run after pnpm test on a development machine. Transfer one observerMemory
// JSON object over stdin. This isolates the actual million-turn projection
// from the outer PNG and its additional gameplay history.
import assert from "node:assert/strict";
import { constants } from "node:buffer";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import {
  appendReceizCompositeMerkleLeaf, buildReceizCompositeBoundedTree,
  createEmptyReceizCompositeMerkleState, createReceizCompositeFibonacciState,
  recoverReceizCompositeMerkleRoot
} from "@receiz/sdk";
import { createCreatureObserverMemoryTurn, validateCreatureObserverMemory } from "../.test-build/src/features/play/creature-history.js";
import { dialogueRecall, indexVerifiedDialogue } from "../.test-build/src/features/play/creature-dialogue-recall.js";
import { pinPlainProofData } from "../.test-build/src/features/play/immutable-proof-data.js";
import { initialPlayState } from "../.test-build/src/features/play/game-state.js";

globalThis.fetch = async () => { throw Error("offline"); };
const asset = initialPlayState.inventory[0];
const owner = asset.manifest.ownerReceizId;
const count = 1_000_000;
const header = '{"schema":"receiz.wildz.creature_observer_memory.v1","turns":[';
const began = performance.now();

if (process.argv[2] === "--emit") {
  const start = Date.parse(asset.proof.sealedAt);
  let headDigest = null;
  process.stdout.write(header + "\n");
  let page = [];
  for (let i = 0; i < count; i++) {
    const turn = createCreatureObserverMemoryTurn({
      assetId: asset.id, turnId: "turn:" + i, observedAt: new Date(start + i * 120000).toISOString(),
      ownerActorId: i === 4 ? "other.player" : owner,
      userText: i === 0 ? "We named our hidden garden Moonfern." : i === 4 ? "My camp is called Starfern." : "Do you remember our trail " + i + "?",
      creatureText: "I remember the wind in the trees.", contextDigest: asset.proof.digest,
      previousTurnDigest: headDigest
    });
    page.push(turn);
    headDigest = turn.digest;
    if (page.length === 1024 || i + 1 === count) {
      const line = JSON.stringify(page).slice(1, -1) + (i + 1 === count ? "" : ",") + "\n";
      if (!process.stdout.write(line)) await once(process.stdout, "drain");
      page = [];
    }
  }
  process.stdout.write('],"headDigest":' + JSON.stringify(headDigest) + '}\n');
} else {
  await reopen();
}

async function reopen() {
  const writer = spawn(process.execPath, [process.argv[1], "--emit"], {stdio: ["ignore", "pipe", "inherit"]});
  const exit = once(writer, "close");
  const lines = createInterface({input: writer.stdout});
  let bytes = 0, footer;
  const turns = [];
  for await (const line of lines) {
    if (!bytes) assert.equal(line, header);
    else if (line.startsWith("]")) footer = line;
    else {
      assert.equal(footer, undefined);
      assert.equal(line.endsWith(","), turns.length + 1024 < count);
      turns.push(...JSON.parse("[" + line.replace(/,$/, "") + "]"));
    }
    bytes += Buffer.byteLength(line) + 1;
  }
  assert.equal((await exit)[0], 0);
  assert.equal(turns.length, count);
  const memory = {...JSON.parse(header + footer), turns};
  assert.ok(pinPlainProofData(memory));
  const before = performance.now();
  validateCreatureObserverMemory(memory, asset.id);
  const verified = performance.now();
  indexVerifiedDialogue(turns);
  console.log({bytes, maximumString: constants.MAX_STRING_LENGTH, loadAndGenerateMs: before - began,
    validationMs: verified - before, indexMs: performance.now() - verified});

  const brain = {identity: {assetId: asset.id}, memory: {observedTurns: turns}};
  for (const [topic, index] of [["Moonfern", 0], ["Moonfern", 0], ["trail 499999", 499999], ["trail 999999", 999999], ["Starfern", -1]]) {
    const t = performance.now();
    const hit = dialogueRecall(brain, owner, "What did I tell you about " + topic + "?");
    assert.equal(hit, turns[index]);
    console.log({topic, index, ms: performance.now() - t});
  }
  // Measure the SDK kernel on the recovered turn digests. These witnesses
  // never issue a card or authorize any history.
  let merkle = createEmptyReceizCompositeMerkleState();
  for (let i = 0; i < count; i += 1024) {
    const leaves = turns.slice(i, i + 1024).map(t => t.digest.slice(7));
    const tree = buildReceizCompositeBoundedTree(leaves);
    assert.equal(recoverReceizCompositeMerkleRoot(leaves[0], tree.witnesses[0]), tree.root);
    merkle = appendReceizCompositeMerkleLeaf(merkle, tree.root);
  }
  const fibonacci = createReceizCompositeFibonacciState({operationCount: count,
    resolveArtifactDigest: n => turns[n - 1].digest.slice(7)});
  assert.equal(merkle.leafCount, Math.ceil(count / 1024));
  console.log({segments: merkle.leafCount, frontier: merkle.frontier.length,
    checkpoints: fibonacci.checkpoints.length, peakRSSKiB: process.resourceUsage().maxRSS});
}

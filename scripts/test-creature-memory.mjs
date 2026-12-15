// Run after pnpm test. No account, server, secondary journal or recognition required.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { openAdmittedCardDialogue } from "../.test-build/src/features/play/creature-dialogue-source.js";
import { embedPortableCardBlob, embedPortableCardInPng } from "../.test-build/src/features/play/card-export.js";
import { extractVerifiedWildzCards } from "../.test-build/src/lib/receiz/wildz-cross-platform-cards.js";
import { verifyAndAdmitWildsCard } from "../.test-build/src/features/play/admitted-inventory.js";
import assert from "node:assert/strict";
import { createCreatureObserverMemoryTurn } from "../.test-build/src/features/play/creature-history.js";
import { createObservedCreatureTurn, projectCreatureBrain, recalledCreatureSpeech } from "../.test-build/src/features/play/creature-consciousness.js";
import { createCreatureMind } from "../.test-build/src/features/play/creature-local-mind.js";
import { initialPlayState, applyWildsInput, serializePlayState, restorePlayState } from "../.test-build/src/features/play/game-state.js";
import { admitLegacyCard, appendLivingCardHistory } from "../.test-build/src/features/play/living-card-proof.js";
import { canonicalPortableCardJson, sha256PortableBasis, verifyAnyWildsCard } from "../.test-build/src/features/play/portable-card.js";
import { pinPlainProofData } from "../.test-build/src/features/play/immutable-proof-data.js";

globalThis.fetch=async()=>{throw Error("offline");};
const historical="We named our hidden garden Moonfern.";
const previous="A different explorer called it Starfern.";

// A separate process gets just the exported PNG on stdin. No save,
// account, dialogue index or parent process memory is available to it.
if (process.argv[2]==="--open-png") {
  const pngBasis=readFileSync(0);
  const start=performance.now();
  const {assets}=extractVerifiedWildzCards({pngBasis,verifiedPortableSnapshot:null,restoredVaultFiles:[]});
  assert.equal(assets.length,1);
  const [asset]=assets;
  assert.ok(verifyAndAdmitWildsCard(asset));
  const brain=projectCreatureBrain(asset);
  assert.equal(brain.memory.observedTurns.length,4097);
  console.log({pngBytes:pngBasis.length,importMs:Math.round(performance.now()-start)});
  const {contextDigest, ...original}=brain;
  assert.equal(contextDigest,sha256PortableBasis(canonicalPortableCardJson(original)));
  const pages=await openAdmittedCardDialogue(new Blob([pngBasis]),asset);
  assert.equal(pages.count,4097);
  assert.equal((await pages.recall(asset.manifest.ownerReceizId,"What did I say about Moonfern?")).userText,historical);
  assert.equal(await pages.recall(asset.manifest.ownerReceizId,"What did I say about Starfern?"),undefined);
  await checkRecall(asset,brain,asset.manifest.ownerReceizId);
} else {
  await run();
}

async function run() {
  const starter=initialPlayState.inventory[0];
  const card=starter.manifest.history ? starter : admitLegacyCard(starter,starter.proof.sealedAt);
  const owner=card.manifest.ownerReceizId;
  const time=n=>new Date(Date.parse(card.proof.sealedAt)+n*60000).toISOString();
  const turns=[];
  // Seed an admitted checkpoint, then take the real gameplay append path
  // across the old boundary. This isn't a simulation of 4096 microphone calls.
  for(let i=0;i<4096;i++) {
    turns.push(createCreatureObserverMemoryTurn({
      assetId:card.id,turnId:"turn:"+i,observedAt:time(i),ownerActorId:i===1?"different.receiz.id":owner,
      userText:i===0?historical:i===1?previous:"How are the clouds today?",
      creatureText:"Look at the sky with me.",contextDigest:card.proof.digest,
      previousTurnDigest:turns.at(-1)?.digest??null
    }));
  }
  const checkpoint=appendLivingCardHistory({asset:card,event:{
    eventId:"checkpoint:long-call",rulesetVersion:"wildz.creature-history.v1",occurredAt:time(turns.length),
    source:{mode:"migration",activityId:"migration:memory",actorId:owner,authority:"legacy-migration"},
    evidence:{},effects:[{kind:"legacy-checkpoint",projection:{...card.manifest.history.projection,
      observerMemory:{schema:"receiz.wildz.creature_observer_memory.v1",turns,headDigest:turns.at(-1).digest}}}]
  }});
  pinPlainProofData(checkpoint);
  assert.ok(verifyAnyWildsCard(checkpoint).ok);
  let state={...initialPlayState,inventory:[checkpoint,...initialPlayState.inventory.slice(1)]};
  const next=createObservedCreatureTurn({brain:projectCreatureBrain(checkpoint),ownerActorId:owner,message:"Is it raining?",
    reply:"The sky is clear today.",observedAt:time(4097)});
  state=applyWildsInput(state,{type:"record-creature-observation",turn:next});
  assert.equal(state.inventory[0].manifest.history.projection.observerMemory.headDigest,next.digest,state.lastEvent);
  const saved=serializePlayState(state);
  const restored=restorePlayState(saved,owner).inventory[0];
  pinPlainProofData(restored);
  const brain=projectCreatureBrain(restored);
  assert.deepEqual(brain.memory.observedTurns.map(t=>t.digest),[...turns,next].map(t=>t.digest));
  console.log({restored:brain.memory.observedTurns.length,bytes:saved.length});

  const base=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=","base64");
  const png=new Uint8Array(await (await embedPortableCardBlob(base,restored)).arrayBuffer());
  assert.deepEqual(png,embedPortableCardInPng(base,restored));
  assert.equal(restored.proof.digest,sha256PortableBasis(canonicalPortableCardJson(restored.manifest)));
  const child=spawnSync(process.execPath,[process.argv[1],"--open-png"],{input:png,stdio:["pipe","inherit","inherit"]});
  if(child.error)throw child.error;
  assert.equal(child.status,0);
}

async function checkRecall(restored,brain,owner) {
  for (const mode of ["cold","warm"]) {
    const start=performance.now();
    const response=recalledCreatureSpeech(brain,"What did I tell you about Moonfern?",owner);
    assert.ok(response?.includes(historical),response);
    console.log({mode,cardRecallMs:performance.now()-start});
  }
  assert.equal(recalledCreatureSpeech(brain,"What did I tell you about Starfern?",owner),undefined);
  const mind=createCreatureMind();
  async function ask(asset,message,expected){
    let seen;
    const start=performance.now();
    const result=await mind({asset,owner,message,scene:{},kai:{uPulse:120000,authority:"local",playerPosition:{x:1,z:2}}},async messages=>{
      seen=JSON.parse(messages[1].content).self;
      return "The light is lovely today.";
    });
    assert.ok(result.speech);
    assert.equal(seen.turns.length,3);
    assert.equal(seen.earlierDialogue?.[0]?.[0],expected);
    assert.ok(!JSON.stringify(seen).includes(previous));
    console.log({message,ms:Math.round(performance.now()-start),matches:seen.earlierDialogue?.length??0});
  }
  await ask(restored,"Moonfern?",historical);
  await ask(restored,"Remember Moonfern?",historical);
  await ask(restored,"Starfern?",undefined);
  const corrupt=structuredClone(restored);
  corrupt.manifest.history.projection.observerMemory.turns[0].userText="changed";
  await assert.rejects(ask(corrupt,"Moonfern?",historical),/card_invalid/);
  console.log("Offline save, reopen, recall, owner isolation and tamper rejection passed.");
}

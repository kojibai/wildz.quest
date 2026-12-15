// Synthetic fixture only. Run after pnpm test on a development machine.
// node --max-old-space-size=4096 scripts/prepare-long-card.mjs 1000000 tmp/device/card.png
import assert from "node:assert/strict";
import { createWriteStream, openAsBlob, readFileSync } from "node:fs";
import { pipeline } from "node:stream/promises";
import { initialPlayState } from "../.test-build/src/features/play/game-state.js";
import { admitLegacyCard, appendLivingCardHistory } from "../.test-build/src/features/play/living-card-proof.js";
import { createCreatureObserverMemoryTurn } from "../.test-build/src/features/play/creature-history.js";
import { pinPlainProofData } from "../.test-build/src/features/play/immutable-proof-data.js";
import { isAdmittedWildsCard, verifyAndAdmitWildsCard } from "../.test-build/src/features/play/admitted-inventory.js";
import { extractVerifiedWildzCards } from "../.test-build/src/lib/receiz/wildz-cross-platform-cards.js";
import { openAdmittedCardDialogue } from "../.test-build/src/features/play/creature-dialogue-source.js";
import { embedPortableCardBlob } from "../.test-build/src/features/play/card-export.js";

globalThis.fetch=async()=>{throw Error("offline");};
const count=Number(process.argv[2]);
assert.ok(Number.isSafeInteger(count) && count>2 && process.argv[3]);
// In a new process pass the exported proof digest as the last argument.
// Do not give the reader a live asset, verification cache or sidecar.
if (process.argv[4]) {
  const start=performance.now();
  const pngBasis=readFileSync(process.argv[3]);
  const {assets}=extractVerifiedWildzCards({pngBasis,verifiedPortableSnapshot:null,restoredVaultFiles:[]});
  assert.equal(assets.length,1);
  const [asset]=assets;
  assert.ok(isAdmittedWildsCard(asset));
  assert.equal(asset.proof.digest,process.argv[4]);
  const memory=asset.manifest.history.projection.observerMemory;
  assert.equal(memory.turns.length,count);
  assert.equal(memory.turns[0].userText,"We called it Moonfern.");
  assert.equal(memory.turns[1].ownerActorId,"another.keeper");
  assert.equal(memory.turns.at(-1).digest,memory.headDigest);
  const admissionMs=performance.now()-start;
  const pages=await openAdmittedCardDialogue(await openAsBlob(process.argv[3]),asset);
  assert.equal(pages.count,count);
  const openMs=performance.now()-start-admissionMs;
  const middle=Math.max(2,Math.floor((count-1)/2));
  for (const [topic,expected] of [["Moonfern",0],["trail "+middle,middle],["trail "+(count-1),count-1],["Starfern",-1]]) {
    const began=performance.now();
    const match=await pages.recall(asset.manifest.ownerReceizId,"What did I tell you about "+topic+"?");
    assert.equal(match?.turnId,expected<0 ? undefined : "turn:"+expected);
    console.log({topic,match:match?.turnId,ms:performance.now()-began});
  }
  console.log({validated:count,proof:asset.proof.digest,head:memory.headDigest,admissionMs,openMs,peakRSS:process.resourceUsage().maxRSS});
} else {
  await generate();
}

async function generate() {
  const starter=initialPlayState.inventory[0];
  const card=starter.manifest.history ? starter : admitLegacyCard(starter,starter.proof.sealedAt);
  assert.ok(verifyAndAdmitWildsCard(card));
  const owner=card.manifest.ownerReceizId;
  const start=Date.parse(card.proof.sealedAt);
  const time=n=>new Date(start+n*120000).toISOString();
  const turns=[];
  for(let i=0;i<count;i++) {
    const turn=createCreatureObserverMemoryTurn({
      assetId:card.id,turnId:"turn:"+i,observedAt:time(i),ownerActorId:i===1?"another.keeper":owner,
      userText:i===0?"We called it Moonfern.":i===1?"I planted Starfern.":"Trail "+i+"?",
      creatureText:"I remember the garden.",contextDigest:card.proof.digest,previousTurnDigest:turns.at(-1)?.digest??null
    });
    assert.ok(pinPlainProofData(turn));
    turns.push(turn);
  }
  const effects=[{kind:"legacy-checkpoint",projection:{...card.manifest.history.projection,
    observerMemory:{schema:"receiz.wildz.creature_observer_memory.v1",turns,headDigest:turns.at(-1).digest}}}];
  assert.ok(pinPlainProofData(effects));
  console.log({turns:turns.length,peakRSS:process.resourceUsage().maxRSS});
  const held=appendLivingCardHistory({asset:card,event:{
    eventId:"checkpoint:long-call",rulesetVersion:"wildz.creature-history.v1",occurredAt:time(count),
    source:{mode:"migration",activityId:"migration:memory",actorId:owner,authority:"legacy-migration"},evidence:{},effects
  }});
  assert.ok(verifyAndAdmitWildsCard(held));
  console.log({proof:held.proof.digest,peakRSS:process.resourceUsage().maxRSS});
  const base=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=","base64");
  const blob=await embedPortableCardBlob(base,held);
  await pipeline(blob.stream(),createWriteStream(process.argv[3],{flags:"wx",mode:0o600}));
  console.log({bytes:blob.size,peakRSS:process.resourceUsage().maxRSS});
}

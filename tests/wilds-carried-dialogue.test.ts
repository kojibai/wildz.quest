import { test } from "node:test";
import assert from "node:assert/strict";
import { createCreatureObserverMemoryTurn } from "../src/features/play/creature-history";
import { openCarriedDialogue } from "../src/features/play/creature-dialogue-source";
import { canonicalPortableCardJson } from "../src/features/play/portable-card";

const owner = "garden.keeper", assetId = "wilds:garden";
const phrase = 'We called the garden “Café Moonfern”. Braces }{, "quotes", 🌿 and a backslash \\.';
function fixture(count: number, duplicate = false) {
  const turns: ReturnType<typeof createCreatureObserverMemoryTurn>[] = [];
  for (let n = 0; n < count; n++) turns.push(createCreatureObserverMemoryTurn({
    assetId, turnId: "day:" + (duplicate && n === count-1 ? 0 : n),
    userText: n === 0 ? phrase : n === 1024 ? "Starfern" : "Our trail " + n,
    ownerActorId:n === 1024 ? "someone.else" : owner, creatureText:"Our garden is lovely.",
    observedAt:new Date(1_700_000_000_000 + n * 120_000).toISOString(),
    contextDigest:"sha256:" + "a".repeat(64), previousTurnDigest:turns.at(-1)?.digest ?? null
  }));
  const headDigest = turns.at(-1)?.digest ?? null;
  const json = canonicalPortableCardJson({schema:"receiz.wildz.creature_observer_memory.v1", turns, headDigest});
  return {json, binding:{assetId,headDigest,count}};
}

test("opens the canonical memory value in bounded slices and resolves only the original explorer's words", async () => {
  const {json,binding} = fixture(2051);
  let reads = 0, bytesRead = 0;
  class Held extends Blob {
    override slice(start?:number,end?:number) {
      reads++;
      const value = super.slice(start,end);
      bytesRead += value.size;
      assert.ok(value.size < 700000);
      return value;
    }
    override async arrayBuffer():Promise<ArrayBuffer> { throw Error("whole-file read"); }
  }
  const dialogue = await openCarriedDialogue(new Held([json]),binding);
  assert.equal(dialogue.merkle.leafCount,3);
  assert.equal(bytesRead,new TextEncoder().encode(json).byteLength);
  reads = 0;
  assert.equal((await dialogue.recall(owner,"What did I say about Cafe\u0301 Moonfern?"))?.userText,phrase);
  assert.equal(reads,1);
  assert.equal(await dialogue.recall(owner,"What did I say about Starfern?"),undefined);
  assert.equal((await dialogue.recall(owner,"What did I say about trail 2050?"))?.turnId,"day:2050");
  assert.equal((await dialogue.recall(owner,"What did I say about trail 1023?"))?.turnId,"day:1023");
  await assert.rejects(dialogue.recall(owner,"What did I say about trail 2?",AbortSignal.abort()));
});

test("rejects changed, missing, duplicate, foreign and interrupted ranges without partial answers",async()=>{
  const {json,binding} = fixture(1025);
  const repeated = fixture(1025,true);
  await assert.rejects(openCarriedDialogue(new Blob([repeated.json]),repeated.binding));
  await assert.rejects(openCarriedDialogue(new Blob([json]),binding,AbortSignal.abort()));
  await assert.rejects(openCarriedDialogue(new Blob([json]),{...binding,assetId:"wilds:other"}));
  await assert.rejects(openCarriedDialogue(new Blob([json]),{...binding,count:1024}));
  await assert.rejects(openCarriedDialogue(new Blob([json.replace("Moonfern","Lionfern")]),binding));
  await assert.rejects(openCarriedDialogue(new Blob([json.slice(0,-3)]),binding));
  const empty = fixture(0);
  assert.equal((await openCarriedDialogue(new Blob([empty.json]),empty.binding)).count,0);
});

test("paged canonical hashing preserves nested checkpoints, integer keys, Unicode and every turn",async()=>{
  const {canonicalHistoryParts,digestCarriedHistory,sha256PortableBasis} = await import("../src/features/play/portable-card");
  const memory = JSON.parse(fixture(130).json);
  const projection = {observerMemory:memory, unknown:undefined, "12":false, "2":"🌿"};
  const history = {events:[{effects:[{kind:"legacy-checkpoint",projection}]}],projection};
  for (const value of [projection,{manifest:{history}},{memory:{eventLedger:history.events,observedTurns:memory.turns}}]) {
    const expected = canonicalPortableCardJson(value);
    assert.equal([...canonicalHistoryParts(value)].join(""),expected);
    assert.equal(digestCarriedHistory(value),sha256PortableBasis(expected));
  }
});

test("large append decoding retains the exact checkpoint with escaped punctuation and distinct successors", async()=>{
  const {decodeCarriedAppend}=await import("../src/features/play/carried-append-json");
  const body={userText:phrase+' "turns":[] '+ "x".repeat(2048)};
  const turns=Array.from({length:1100},(_,i)=>({...body,id:i}));
  const projection={observerMemory:{turns}};
  const history={events:[{effects:[{projection}]}],projection};
  const encode=(data:unknown)=>new TextEncoder().encode(canonicalPortableCardJson(data));
  const bytes=encode({asset:{manifest:{history}}});
  assert.ok(bytes.length>4*1024*1024);
  const read=(input:Uint8Array)=>(decodeCarriedAppend(input) as {asset:{manifest:{history:typeof history}}}).asset.manifest.history;
  const decoded=read(bytes);
  assert.deepEqual(decoded,history);
  assert.equal(decoded.events[0]!.effects[0]!.projection.observerMemory.turns,decoded.projection.observerMemory.turns);
  assert.ok(Object.isFrozen(decoded.projection.observerMemory.turns));
  const successor={...history,projection:{observerMemory:{turns:[...turns,{...body,id:1100}]}}};
  assert.deepEqual(read(encode({asset:{manifest:{history:successor}}})),successor);
  assert.throws(()=>read(bytes.subarray(0,bytes.length-1)));
});

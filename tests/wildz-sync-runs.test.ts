import assert from "node:assert/strict";
import test from "node:test";
import { createPlayerRunWriter } from "../src/lib/performance/wildz-player-runs";
import { PLAYER_SEGMENT_CHARS } from "../src/lib/performance/wildz-player-state-transport";
import { retainReceivedWildsWorldProofs } from "../src/features/play/wilds-received-proof-immutability";

test("delivery reuses confirmed runs only for the same bytes, position and owner", async () => {
  const write = createPlayerRunWriter();
  const data = "a".repeat(PLAYER_SEGMENT_CHARS-1)+"🎲";
  const world = retainReceivedWildsWorldProofs({creations:{a:{data:[data,data,data]}},creationEvents:{a:{event:1}}});
  const input = {player:{playState:{ownedWorldAdditions:world,inventory:[],player:{x:1},food:[{count:1}]},
    receipts:[{id:"original"}]},binding:{revision:1}};
  const runs = new Map<number,string>();
  let calls = 0;
  const stage = async (run:string,index:number) => {
    assert.ok(run.length <= PLAYER_SEGMENT_CHARS);
    assert.equal(Buffer.from(run).toString(),run);
    calls++;
    runs.set(index,run);
    return {index,calls};
  };
  async function check(owner:string) {
    calls=0;
    const result = await write(input,owner,stage);
    const segments = JSON.parse(result).segments;
    assert.ok(segments.length>3);
    assert.deepEqual(JSON.parse(segments.map(({index}: {index:number})=>runs.get(index)).join("")),input);
    return segments.length;
  }
  const total = await check("owner");
  assert.equal(calls,total);
  await check("owner");
  assert.equal(calls,0);
  input.player.playState.food[0]!.count++;
  input.player.playState.player.x++;
  input.binding.revision++;
  await check("owner");
  assert.equal(calls,1);
  world.creations.a = {data:[data,data,"x".repeat(data.length)]};
  await check("owner");
  assert.ok(calls>0);
  assert.equal(await check("other"),calls);
  write.clear();
  assert.equal(await check("other"),calls);
});

test("small saves take one request, failed parts cannot acknowledge a complete save",async()=>{
  const write = createPlayerRunWriter();
  const value = {player:{playState:{inventory:[],player:{x:0}},receipts:["😀"]},binding:{}};
  assert.deepEqual(JSON.parse(await write(value,"x",async()=>assert.fail())),value);
  value.player.receipts.push("z".repeat(3*PLAYER_SEGMENT_CHARS));
  await assert.rejects(write(value,"x",async()=>null),/interrupted/);
  let uploads=0;
  const result=JSON.parse(await write(value,"x",async()=>({id:++uploads})));
  assert.equal(result.segments.length,uploads);
});

test("the SDK commits every player segment in order and indexes the exact Kai ledger", async () => {
  const {playerGroupIndex} = await import("../src/lib/receiz/wildz-player-state-segments");
  const sdk = await import("@receiz/sdk");
  const groups = Array.from({length:377},(_,i)=>["player-state-"+i]);
  const index = playerGroupIndex(groups, 5400000000);
  let merkle = sdk.createEmptyReceizCompositeMerkleState();
  for (const group of groups) merkle = sdk.appendReceizCompositeMerkleLeaf(merkle,sdk.digestReceizCompositeCanonical(group));
  assert.equal(index.root,merkle.root);
  assert.equal(index.kaiUPulse,5400000000);
  assert.deepEqual(index.fibonacci.checkpoints.map(c=>c.distance),sdk.receizCompositeFibonacciDistancesUpTo(groups.length));
  for (const c of index.fibonacci.checkpoints) assert.equal(c.artifactDigest,sdk.digestReceizCompositeCanonical(groups[c.operationCount]));
  assert.notEqual(playerGroupIndex(groups.reverse(),5400000000).root,index.root);
});

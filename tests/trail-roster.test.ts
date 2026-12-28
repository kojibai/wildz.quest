import { test } from "node:test";
import assert from "node:assert/strict";
import { initialPlayState } from "../src/features/play/game-state";
import { trailCard, trailRoster } from "../src/features/play/trail-roster";

test("50,000 display rows support exact, favorite and reserve selection without copying an unfiltered list",()=>{
  const template=initialPlayState.inventory[0]!;
  const cards=Array.from({length:50000},(_,id)=>({...template,id:String(id)}));
  const last=cards.at(-1)!;
  const search=trailRoster(cards,{});
  const stars=new Set([last.id,"not held"]);
  assert.equal(search("","All",stars),cards);
  assert.equal(trailCard(cards,last.id),last);
  assert.deepEqual(search(last.manifest.name,"Favorites",stars),[last]);
  assert.deepEqual(search("","Favorites",stars,last.id),[]);
  assert.equal(trailCard(cards.slice(0,-1),last.id),undefined);
});

test("travel retains last-row semantics and shares the selection index only for this exact collection",async()=>{
  const {trailTravelCard,trailPartyPositions} = await import("../src/features/play/trail-card-index");
  const template=initialPlayState.inventory[0]!;
  for(const size of [1,98,99,100,125,126,20000]){
    let reads=0;
    const cards=Array.from({length:size},(_,i)=>({...template,get id(){reads++;return String(i)}}));
    const last={...template,id:"0"};
    cards.push(last);
    assert.equal(trailCard(cards,"0"),cards[0]);
    assert.equal(trailCard(cards,String(size-1)),cards[size-1]);
    reads=0;
    assert.equal(trailTravelCard(cards,"0"),last);
    assert.equal(trailTravelCard(cards,"missing"),undefined);
    if (cards.length>=100) assert.ok(reads<=1);
    assert.deepEqual(trailPartyPositions(cards,["0"]),[0,size]);
    const restored=cards.slice(0,-1);
    assert.equal(trailTravelCard(restored,"0"),cards[0]);
    assert.equal(trailTravelCard(restored.slice(1),"0"),undefined);
  }
});

test("arrival badges skip unchanged cards and distinguish captures from trades and reorders", async () => {
  const { newestTrailAddition } = await import("../src/features/play/trail-card-index");
  const template = initialPlayState.inventory[0]!;
  let reads = 0;
  const held = Array.from({length: 1000}, (_, i) => ({...template, get id() { reads++; return String(i); }}));
  assert.equal(trailCard(held, "999"), held[999]);
  reads = 0;
  const caught = {...template, id:"caught"};
  assert.equal(newestTrailAddition(held, [...held, caught]), caught);
  assert.equal(reads, 0);
  assert.equal(newestTrailAddition(held, [...held].reverse()), undefined);
  assert.equal(newestTrailAddition(held, [...held, {...template, id:"0"}]), undefined);
  const traded = {...structuredClone(template), id:"traded"};
  traded.manifest.capturedAt = "2099-01-01T00:00:00Z";
  assert.equal(newestTrailAddition(held, [caught, ...held, traded]), traded);
});

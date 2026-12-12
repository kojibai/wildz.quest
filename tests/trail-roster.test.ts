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

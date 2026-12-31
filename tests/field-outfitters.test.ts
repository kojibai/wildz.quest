import { test } from "node:test";
import assert from "node:assert/strict";
import { hallStaff, toolReview } from "../src/features/play/field-outfitters";
import { WILDS_BUILDING_SHOWCASES } from "../src/features/play/wilds-building-showcases";
import { atFieldTable, showcaseTable } from "../src/features/play/wilds-field-games";

test("dealer and outfitter stand at different counters in each hall", () => {
  const names = new Set<string>();
  for (const hall of WILDS_BUILDING_SHOWCASES) {
    const {dealer, shop, floor} = hallStaff(hall)!;
    const table=showcaseTable(hall);
    names.add(dealer);
    names.add(shop.name);
    assert.ok(shop.x-table.x>2);
    const point={x:shop.x,y:floor,z:shop.z+1.15};
    assert.ok(atFieldTable(shop,point));
    assert.ok(!atFieldTable(table,point));
    assert.ok(!atFieldTable(shop,{...point,y:floor+2}));
  }
  assert.equal(names.size,WILDS_BUILDING_SHOWCASES.length*2);
});

test("a review pins the exact required lots and workstation, without consuming either", () => {
  const station={structureId:"bench",head:"v1"};
  const lots=["timber","stone","stone"].map((kind,i)=>({kind,lotId:String(i),head:"h"+i}));
  const pick=toolReview("quarry-pick",lots,station);
  assert.ok(pick.key);
  assert.deepEqual(pick.ids,["0","1","2"]);
  assert.deepEqual(toolReview("steward-axe",lots,station).ids,["0","1"]);
  assert.equal(toolReview("quarry-pick",lots).key,null);
  assert.equal(toolReview("quarry-pick",lots.slice(0,2),station).key,null);
  assert.equal(toolReview("quarry-pick",[lots[0]!,lots[1]!,lots[1]!],station).key,null);
  assert.notEqual(toolReview("quarry-pick",lots,{...station,head:"v2"}).key,pick.key);
  assert.notEqual(toolReview("quarry-pick",lots.map(l=>({...l,head:"replaced"})),station).key,pick.key);
  assert.equal(toolReview("quarry-pick",lots,station).key,pick.key);
});

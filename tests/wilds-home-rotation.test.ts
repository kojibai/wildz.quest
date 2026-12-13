import test from "node:test";
import assert from "node:assert/strict";
import { createWildsHomeRotation } from "../src/features/play/wilds-home-rotation";
import { wildsHomePlan, wildsHomeSite } from "../src/features/play/wilds-home-life";

test("shared rotation agrees with filtering before sorting, including wrap, repeated IDs and crew changes", () => {
  const cards = ["c","a","f","b","d","e","c"].map((id,i) => ({ id, name:String(i) }));
  const rotation = createWildsHomeRotation(cards);
  for (let mask=0; mask<64; mask++) {
    const away = cards.filter((_,i) => mask & (1 << i)).map(card => card.id);
    away.push("foreign",...away);
    const expected = [...new Map(cards.filter(c => !away.includes(c.id)).map(c => [c.id,c])).values()]
      .sort((a,b) => a.id.localeCompare(b.id));
    for (const day of [0,1,2,3,4,5,6,20365]) {
      const selected = rotation.guests(day, away);
      assert.equal(selected.length, Math.min(2,expected.length));
      selected.forEach((card,i) => assert.equal(card,expected[(day+i)%expected.length]));
    }
  }
  assert.equal(rotation.companion(2),cards.at(-1));
  assert.equal(rotation.companion(2,"a")?.id,"d");
  assert.equal(createWildsHomeRotation([]).companion(5),undefined);
  const replacement = {...cards[0]!,name:"restored"};
  assert.equal(createWildsHomeRotation([replacement]).companion(3,replacement.id),replacement);
});

test("large collections stay cold away from home and reuse the same playable snapshot for a mission and porch", () => {
  let reads = 0;
  const cards = Array.from({length:20000},(_,i) => ({get id(){ reads++; return String(20000-i); }}));
  const rotation = createWildsHomeRotation(cards);
  assert.equal(reads,0);
  const first = rotation.guests(20370,["1","2"]);
  assert.ok(reads >= cards.length);
  reads=0;
  for (let i=0;i<100;i++) {
    rotation.guests(i,["1","2",String(i)]);
    rotation.companion(i,"1");
  }
  assert.equal(reads,0);
  assert.equal(first[0],rotation.guests(20370,["1","2"])[0]);
});

test("a selected shelter uses the first eligible facilities and keeps solo rest without self-invites", () => {
  const shelter = {blueprint:"trail-shelter", structureId:"s",position:{x:50,z:50}};
  const bench = {...shelter,blueprint:"steward-workbench",structureId:"24m",position:{x:74,z:50}};
  const site = wildsHomeSite(shelter,[{...bench,position:{x:74,z:51}},bench,
    {...bench,structureId:"later"},{...bench,blueprint:"trail-cache",structureId:"cache"}]);
  assert.equal(site.bench,bench);
  const solo = {id:"only",name:"Moon"};
  const guest = createWildsHomeRotation([solo]).companion(4,solo.id);
  const plan = wildsHomePlan(site,4,guest,solo.id);
  assert.equal(plan.companion,solo);
  assert.deepEqual(plan.activities.map(a=>a.structureId),["s","24m","cache"]);
});

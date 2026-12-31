import test from "node:test";
import assert from "node:assert/strict";
import { LANTERN_BACK, lanternFace, lanternPrintPosition, lanternTableLayout } from "../src/features/play/lantern-deck";
import type { LanternHand } from "../src/features/play/wilds-field-games";

const hand: LanternHand = {deck:[], player:[3,16], dealer:[46,28], result:null};

test("all 52 prints and the back occupy separate atlas cells on paper and on screen", () => {
  const cells = new Set<string>();
  const faces = Array.from({length:52},(_,i)=>i);
  const {positions, uvs, indices} = lanternTableLayout(undefined, faces);
  for (const [index,face] of [LANTERN_BACK,...faces].entries()) {
    const slot = lanternFace(face);
    cells.add(lanternPrintPosition(slot));
    for (let i=0; i<8; i++) {
      const offset = (index * 8 + i) * 2;
      assert.equal(Math.floor(uvs[offset]! * 8), slot % 8);
      assert.equal(Math.floor((1 - uvs[offset+1]!) * 7), Math.floor(slot / 8));
    }
  }
  assert.equal(cells.size,53);
  for (let i=0; i<indices.length; i+=3) {
    const a=3*indices[i]!, b=3*indices[i+1]!, c=3*indices[i+2]!;
    const normal=(positions[b+2]!-positions[a+2]!)*(positions[c]!-positions[a]!)
      -(positions[b]!-positions[a]!)*(positions[c+2]!-positions[a+2]!);
    assert.ok(normal>0,"the face must be visible from above");
  }
});

test("the hole card contributes no face information until the hand settles", () => {
  const swapped = {...hand, dealer:[46,11]};
  assert.deepEqual(lanternTableLayout(hand,[9,4]), lanternTableLayout(swapped,[9,4]));
  assert.notDeepEqual(lanternTableLayout({...hand,result:"push"}),lanternTableLayout({...swapped,result:"push"}));
  assert.equal(lanternFace(11,true), LANTERN_BACK);
  assert.equal(lanternFace(-1), LANTERN_BACK);
});

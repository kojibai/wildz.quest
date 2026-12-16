import assert from "node:assert/strict";
import test from "node:test";
import { initialPlayState } from "../src/features/play/game-state";
import { creationCrew, projectCreationWorkers } from "../src/features/play/creation/capabilities";
import { emptyAdventureCondition } from "../src/features/play/adventure/card-condition";

test("opening a large roster inspects only the first ready builder and verifies a later choice on demand",()=>{
  const card=initialPlayState.inventory[0]!;
  const conditions={[card.id]:emptyAdventureCondition(card.id)};
  let reads=0;
  const other={...card,id:"later",get proof(){reads++;return card.proof;}};
  const crew=creationCrew([card,...Array(10000).fill(other)],conditions);
  assert.deepEqual(crew.ready(1),projectCreationWorkers([card],conditions));
  assert.deepEqual(crew.pick([card.id]),crew.ready(1));
  assert.equal(reads,0);
  assert.equal(crew.page(9990,12)[0]?.ready,false);
  assert.ok(reads>0);
  assert.equal(crew.pick(["missing"]).length,0);
  assert.deepEqual(creationCrew([card],{}).ready(1),[]);
});

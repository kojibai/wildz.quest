import assert from "node:assert/strict";
import test from "node:test";
import { createWildsResidentSelector } from "../src/features/play/wilds-resident-livestock";
import { createWildsAnimalView, projectWildsWildAnimals, type WildsAnimalState } from "../src/features/play/wilds-livestock";
import { projectWildsFaunaMotion } from "../src/features/play/wilds-fauna-motion";
import { writeWildsResidentGreeting, writeWildsFaunaAttention } from "../src/features/play/wilds-presence-motion";

test("dense farm selection preserves ties, references, limits and prior results", () => {
  const animals = Array.from({length:10000}, (_,i) => ({
    animalId: String(10000-i), spaceId: i%7 ? "outer" : "room", position: {x:i%17,z:i%31}
  }));
  const select = createWildsResidentSelector(animals);
  const original = select({x:1,z:1},"outer",6);
  const retained = [...original];
  for (const [x,space,limit] of [[2,"outer",6],[2,"room",4],[2,"room",0],[2,"room",3],[88,"outer",4],[89,"outer",6]] as const) {
    const distance = (animal: typeof animals[number]) => Math.hypot(animal.position.x-x,animal.position.z);
    const expected = animals.filter(a => a.spaceId === space && distance(a) <= 72)
      .sort((a,b) => distance(a)-distance(b) || a.animalId.localeCompare(b.animalId)).slice(0,limit);
    const result = select({x,z:0},space,limit);
    assert.equal(result.length, expected.length);
    result.forEach((animal,i) => assert.equal(animal,expected[i]));
    assert.equal(select({x,z:0},space,limit), result);
  }
  assert.deepEqual(original,retained);
});

test("a display pulse shares routes while reach, source, space and pulse changes remain immediate", () => {
  const project = createWildsAnimalView();
  const input = {player:{x:0,z:0},radius:28,kaiUPulse:12345678};
  const initial = project(input)[0]!;
  assert.ok(initial);
  const close = {...input,player:{...initial.position}};
  const find = (view: typeof input) => {
    const rows = project(view);
    assert.deepEqual(rows,projectWildsWildAnimals(view));
    return rows.find(row => row.animalId === initial.animalId);
  };
  const near = find(close)!;
  assert.equal(near.pose,initial.pose);
  assert.ok(near.canInteract);
  const above = {...close,player:{...close.player,y:close.player.y+3}};
  assert.equal(find(above)?.canInteract,false);
  const captured: WildsAnimalState = {schema:"wildz.animal-state.v1",animalId:initial.animalId,
    status:"captured",ownerReceizId:"test",settledKaiUPulse:1,capturedKaiUPulse:1,shelterId:"farm",shelterHead:"head",lastProductDay:null};
  const changed = {...close,sourceStates:{[initial.animalId]:captured}};
  assert.equal(find(changed)?.canInteract,false);
  assert.equal(find(changed)?.status,"captured");
  const inside = {...close,spaceId:"room"};
  assert.equal(find(inside),undefined);
  assert.notEqual(find({...close,kaiUPulse:12345679})?.pose,initial.pose);
  assert.deepEqual(find(close),near);
});

test("residents greet once, soften their gaze when crouched, then resume the original pose", () => {
  const animal = {x:0,y:0,z:0};
  const visit = {startedAt:0,seenAt:650,x:1,z:2};
  const source = projectWildsFaunaMotion("resident","ground-bird",0,.35).pose;
  const original = {...source,forage:1,blink:0,locomotion:0};
  const observe = (species:"meadow-goat"|"ground-bird", now:number,crouched=false) => {
    const pose = {...original};
    writeWildsResidentGreeting(pose,visit,animal,0,species,now,crouched);
    return pose;
  };
  const bird = observe("ground-bird",700), goat = observe("meadow-goat",700);
  assert.notEqual(bird.headYaw,goat.headYaw);
  assert.ok(goat.forage < .1 && goat.ear > original.ear);
  assert.equal(goat.stride,original.stride);
  assert.ok(observe("meadow-goat",(1750+400*source.variant)*.48,true).blink > .95);
  assert.deepEqual(observe("ground-bird",1650),original);
  visit.seenAt=2500;
  assert.deepEqual(observe("meadow-goat",2500),original);
});

test("wild animals begin feeding again when a visitor stays quiet, then attend to a fresh cue", () => {
  const start = {...projectWildsFaunaMotion("watchful","hare",0,.9).pose,forage:1,chew:.6};
  const sample = (quietMs:number) => {
    const pose = {...start};
    writeWildsFaunaAttention(pose,{x:1,y:0,z:1},{x:0,y:0,z:0},0,1800,1400,false,quietMs);
    return pose;
  };
  assert.equal(sample(500).forage,0);
  assert.ok(sample(1500).forage>.7 && sample(1500).chew>.4);
  assert.equal(sample(0).forage,0);
});

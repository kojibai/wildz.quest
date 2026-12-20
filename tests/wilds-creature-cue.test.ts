import {test} from "node:test";
import assert from "node:assert/strict";
import {marketFixtureCards} from "../src/features/market/market-fixture-cards";
import {projectCardKaiAppearance} from "../src/features/play/card-kai-appearance";
import {creatureCue,gestureForCue,sampleCreatureCue} from "../src/features/play/wilds-creature-cue";

test("field reactions use the actual creature and the initiating Kai sample exactly once",()=>{
  for(const card of marketFixtureCards){
    const {anatomy:{expression},cadenceMs}=projectCardKaiAppearance(card);
    assert.ok(expression);
    const bond=creatureCue("bond","soft",19312831230,100)!;
    assert.equal(gestureForCue(bond,expression),expression.greeting);
    assert.equal(gestureForCue(creatureCue("wildlife","wonder",19312831230,100)!,expression),expression.gesture);
    const sample=(ms:number)=>sampleCreatureCue(bond,ms,expression,cadenceMs);
    assert.equal(sample(100),0);
    assert.ok(sample(260)>0 && sample(260)<=1);
    assert.equal(sample(1500),0);
    assert.equal(sample(5200),0);
    assert.notEqual(sample(260),sampleCreatureCue({...bond,uPulse:bond.uPulse+250000},260,expression,cadenceMs));
  }
  for(const key of ["won","growth:2","ascended:4","level:9"])assert.equal(creatureCue(key,"joy",300,0)?.kind,"celebration");
  for(const key of ["join","return","rendezvous"])assert.equal(creatureCue(key,"soft",300,0)?.kind,"greeting");
  assert.equal(creatureCue("hurt","soft",300,0),undefined);
  assert.equal(creatureCue("guide:wall","alert",300,0),undefined);
  assert.equal(creatureCue("bond","joy",NaN,0),undefined);
});

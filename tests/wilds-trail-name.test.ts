import assert from "node:assert/strict";
import {test} from "node:test";
import {createTrailName,trailAddress,nameQuestion} from "../src/features/play/trail-name";
import {mayLearnTrailName,readWildzProfileDisplayName,saveWildzProfileDisplayName} from "../src/features/profile/profile-display-name";
import {initialPlayState} from "../src/features/play/game-state";
import {projectCreatureBrain,proofGroundedCreatureReply} from "../src/features/play/creature-consciousness";
import {projectWildzHud} from "../src/features/play/wildz-gameplay-hud";

function fixture(){
  const items=new Map<string,string>();
  const storage={getItem:(key:string)=>items.get(key)??null,setItem:(key:string,value:string)=>{items.set(key,value);}};
  const open=(key="a")=>createTrailName(key,()=>storage,()=>{});
  return {storage,items,open};
}

test("an invitation is optional, local to the speaker and cannot replace a saved profile name",()=>{
  const {open,storage}=fixture();
  const brain=projectCreatureBrain(initialPlayState.inventory[0]!);
  const intro=(mayAskName:boolean)=>proofGroundedCreatureReply(brain,"What's your name?",1000,{mayAskName});
  const trail=open();
  assert.ok(intro(trail.canAsk).endsWith(nameQuestion));
  trail.invited("first");
  assert.equal(trail.answer("other","Ari"),undefined);
  assert.equal(trail.answer("first","Ari"),undefined);
  assert.equal(open().canAsk,false);
  assert.equal(intro(false).includes(nameQuestion),false);
  for(const saved of ["BJ Klock","Kai","李","@MyAlias","🌊","Ari 5"]) {
    saveWildzProfileDisplayName(storage,"a",saved);
    assert.equal(mayLearnTrailName(readWildzProfileDisplayName(storage,"a")),false);
  }
  assert.equal(mayLearnTrailName("Wildz Explorer"),true);
  assert.equal(mayLearnTrailName(undefined),true);
});

test("a spoken answer survives cold reopen for this player only and leaves identity and profile alone",()=>{
  const {open,items,storage}=fixture();
  const trail=open();
  assert.equal(trailAddress(trail,"friend","","Do you remember my name?",false)?.words,nameQuestion);
  assert.ok(trail.preview("friend","Anne")?.includes("Anne"));
  assert.equal(open().name,"");
  assert.equal(trail.name,"");
  assert.ok(trailAddress(trail,"friend","","Ana-María.",false)?.words.includes("Ana-María"));
  const reopened=open();
  assert.equal(reopened.name,"Ana-María");
  assert.equal(reopened.canAsk,false);
  assert.equal(open("b").name,"");
  assert.ok(trailAddress(reopened,"other",reopened.name,"What is my name?",true)?.words.includes("Ana-María"));
  assert.equal(readWildzProfileDisplayName(storage,"a"),null);
  assert.equal(items.size,1);
  const hud=projectWildzHud(initialPlayState,{username:"chosen",displayName:reopened.name});
  assert.equal(hud.player.username,"chosen");
  assert.equal(hud.player.displayName,"Ana-María");
});

test("declining or changing the topic never assigns a name or forces another question",()=>{
  for (const reply of ["No thanks","Not now","yes","Thanks!","weather","Let's go","what is that?","I'm tired","@account","Call me later","hello",""]) {
    const {open}=fixture(),trail=open();
    trail.invited("friend");
    trail.answer("friend",reply);
    assert.equal(trail.name,"",reply);
    assert.equal(open().canAsk,false);
    assert.equal(trail.answer("friend","Ari"),undefined);
  }
  const blocked=createTrailName("a",()=>{throw Error("unavailable");},()=>{});
  assert.equal(blocked.answer("friend","Ari"),undefined);
  assert.ok(blocked.answer("friend","Call me Jo Lee.")?.includes("Jo Lee"));
  assert.equal(blocked.name,"Jo Lee");
});

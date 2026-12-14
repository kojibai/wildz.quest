import assert from "node:assert/strict";
import test from "node:test";
import { admitWildsDiscoveryPhysicalNeighborhood } from "../src/features/play/wilds-discovery-sites";
import { prepareWildsSiteRuntime, wildsSummitAt } from "../src/features/play/wilds-site-runtime";
import { createSummitVisit, mergeWildsJourneyJournal, parseWildsJourney, recallWildsJourney, rememberWildsJourney, type WildsJourneyMemory } from "../src/features/play/wilds-journey";
import { projectWildsCompanionChapter } from "../src/features/play/wilds-companion-chapter";
import { createFieldAttention, noticeField, type FieldObservation } from "../src/features/play/wilds-field-reaction";

const physical = admitWildsDiscoveryPhysicalNeighborhood(3,2);
const ridge = physical.climbingLandmarks!.find(l => l.id==="wildz.climbing-landmark.v1:3:2")!.ridge;
const peak = ridge.nodes.reduce((a,b) => a.topY > b.topY ? a : b);
const runtime = prepareWildsSiteRuntime(physical);
const feet = { layer:"ground" as const, worldY:peak.topY };
const follower = {x:1,y:-.3,z:0};

test("a real regional peak uses the movement surface, excluding flight, jumps, falls, walls and the foot of the mountain", () => {
  assert.equal(wildsSummitAt(runtime,ridge.spaceId,peak,feet),ridge.id);
  for (const other of [{...feet,layer:"air" as const},{...feet,layer:"water" as const},{...feet,jumpVelocity:0},
    {...feet,passiveFall:true},{...feet,worldY:peak.baseY}]) assert.equal(wildsSummitAt(runtime,ridge.spaceId,peak,other),undefined);
  assert.equal(wildsSummitAt(runtime,"interior",peak,feet),undefined);
  assert.equal(wildsSummitAt(runtime,ridge.spaceId,ridge.nodes[0]!,feet),undefined);
});

test("one shared peak and nap survive offline reopen, with no cross-owner, cross-leader or valley recognition", () => {
  let shared: readonly WildsJourneyMemory[] = [];
  const visit = createSummitVisit();
  let writes=0;
  const record = (kind:"summit"|"summit-rest",subjectId:string) => {
    shared=rememberWildsJourney(shared,{kind,subjectId,position:peak,companionId:"fern",label:"ignore imported prose"},++writes);
  };
  for(const absent of [undefined,{...follower,x:4},{...follower,y:-3}])
    assert.equal(visit(ridge.id,absent,true,shared,record),undefined);
  assert.equal(writes,0);
  const summit = visit(ridge.id,follower,false,shared,record);
  assert.ok(summit?.first);
  const view:FieldObservation = {summit,player:peak,seed:2,firstName:"",quiet:true,fatigue:0,injuries:0,stage:1,weather:"dry",
    travel:"ground",nearby:[],trails:[],visited:new Set(),capabilities:[],shared,returning:true};
  const react=(o:FieldObservation)=>{
    const memory=createFieldAttention();
    noticeField(memory,o,0);
    return noticeField(memory,o,2000);
  };
  assert.equal(react(view)?.tone,"joy");
  for(let i=0;i<1000;i++) visit(ridge.id,follower,i>=500,shared,record);
  assert.equal(writes,2);
  const notes=parseWildsJourney(JSON.stringify(shared));
  const carried={version:1,ownerId:"owner",memories:notes};
  assert.deepEqual(mergeWildsJourneyJournal("other",[],carried).memories,[]);
  assert.deepEqual(mergeWildsJourneyJournal("owner",notes,carried).memories,shared);
  assert.doesNotMatch(recallWildsJourney(notes,"another","remember the peak?")!,/asleep/);
  assert.match(recallWildsJourney(notes,"fern","remember the peak?",peak)!,/asleep/);
  assert.doesNotMatch(recallWildsJourney(notes,"fern","remember the peak?",peak)!,/back near|ignore imported/);
  const chapter={position:peak,inOuterWorld:true,memories:notes,companion:{id:"fern",name:"Fern"},capabilities:[]};
  assert.equal(projectWildsCompanionChapter(chapter)?.revisit,undefined);
  assert.equal(projectWildsCompanionChapter({...chapter,summitId:ridge.id})?.sharedPlaces,1);
  assert.match(projectWildsCompanionChapter({...chapter,summitId:ridge.id})!.revisit!.text,/asleep/);
  const returned=createSummitVisit()(ridge.id,follower,false,notes,record);
  assert.equal(writes,2);
  assert.equal(returned?.first,false);
  const reopened={...view,summit:returned,shared:notes};
  assert.match(react(reopened)!.text,/asleep/);
  assert.equal(react(reopened)?.tone,"soft");
  for (const other of [{...reopened,summit:undefined},{...reopened,travel:"air" as const},
    {...reopened,summit:{...returned!,id:"another"}},{...reopened,shared:[]}])
    assert.ok(!react(other)?.key.startsWith("place:"));
});

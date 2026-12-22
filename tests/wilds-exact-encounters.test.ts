import test from "node:test";
import { projectWildsCompanionChapter } from "../src/features/play/wilds-companion-chapter";
import { rememberWildsJourney } from "../src/features/play/wilds-journey";
import assert from "node:assert/strict";
import { applyWildsInput, createOwnerBoundInitialPlayState, restorePlayState, serializePlayState } from "../src/features/play/game-state";
import { hotspotsForRegion, nearbyHiddenHotspots, searchHiddenHotspots } from "../src/features/play/hidden-hotspots";
import { FRAME_EDGE, readWorldCoordinates, worldCoordinate, worldDistance } from "../src/features/play/wilds-world-frame";
import { migrateWildsInventoryCard } from "../src/features/play/wilds-inventory-convergence";
import { isLivingCardAsset } from "../src/features/play/living-card-types";
import { verifyAnyWildsCard, verifyPortableCard } from "../src/features/play/portable-card";
import { distantShelter, familiarResidents, indexOwnedHomes, wildsHomeSite } from "../src/features/play/wilds-home-life";
import { advanceHomeRoutine, createHomeRoutine } from "../src/features/play/wilds-home-residents";
import { emptyCamp, findFireSite, trailStatus } from "../src/features/play/wilds-trail-light";

const here = readWorldCoordinates("123456789012345678901234567890","-11111111111111111111")!;
const elsewhere = readWorldCoordinates("123456789012345678901234617042","-11111111111111111111")!;
const local = {x:here.x,z:here.z};
const at = "2026-07-17T12:00:00.000Z";

test("one physical slot has one address from either side, no aliases in other frames", () => {
  assert.equal(elsewhere.x, here.x);
  assert.equal(elsewhere.z, here.z);
  const originals = nearbyHiddenHotspots(local);
  const distant = nearbyHiddenHotspots(here);
  const other = nearbyHiddenHotspots(elsewhere);
  assert.equal(new Set([...originals,...distant,...other].map(h=>h.id)).size,72);
  assert.equal(new Set([...originals,...distant,...other].map(h=>h.identity)).size,72);
  const target = distant[0]!;
  const ids = [...originals,...other].map(h=>h.id);
  assert.equal(searchHiddenHotspots(distant,target.position,ids).kind,"hit");
  assert.equal(searchHiddenHotspots(distant,target.position,[...ids,target.id]).kind,"captured");
  for (const edge of [FRAME_EDGE,-FRAME_EDGE]) {
    const low = readWorldCoordinates(String(edge-1),"1")!;
    const high = readWorldCoordinates(String(edge+1),"1")!;
    const cell = hotspotsForRegion(Math.floor(low.x/24)+1,0,low.origin);
    assert.equal(cell,hotspotsForRegion(Math.floor(high.x/24),0,high.origin));
    assert.ok(cell[0]!.id.startsWith("hotspot:"+edge/24+":0:"));
    const closest = cell.reduce((a,b)=>a.x<b.x?a:b);
    const from = {...low,x:low.x+.9,z:closest.z};
    const hint = searchHiddenHotspots(cell,from,[]);
    assert.ok(hint.kind==="near_miss");
    assert.ok(Math.abs(hint.direction.x-1)<1e-6);
  }
});

test("same moment and habitat keep separate individuals, same creature survives local seal and cold reopen", () => {
  const target = nearbyHiddenHotspots(here).find(h=>!h.requiredCapability)!;
  assert.ok(target);
  const discoveries = new Set<string>(), cards = new Set<string>();
  for (const owner of ["fern.receiz.id","alder.receiz.id"]) {
    const state = createOwnerBoundInitialPlayState(owner,at);
    const player = {...state.player,...target.position};
    const scan = {type:"search-point" as const, x:player.x,z:player.z, searchedAt:at,ownerReceizId:owner,verticalWorldY:target.worldY};
    const found = applyWildsInput({...state,player},scan);
    assert.ok(found.encounter.phase==="battle_intro",found.lastEvent);
    const identity = found.encounter.discoveryIdentity!;
    assert.equal(worldDistance(identity.discovery.location,player),0);
    assert.equal(identity.discovery.ownerScope,owner);
    discoveries.add(identity.identityDigest);
    const switched = applyWildsInput(found,{...scan,ownerReceizId:"grove.receiz.id"});
    assert.ok(switched.encounter.phase==="battle_intro");
    assert.equal(switched.encounter.discoveryIdentity!.discovery.ownerScope,"grove.receiz.id");
    assert.notEqual(switched.encounter.discoveryIdentity!.identityDigest,identity.identityDigest);
    const replay = restorePlayState(serializePlayState(found),owner);
    assert.ok(replay.encounter.phase!=="idle");
    assert.deepEqual(replay.encounter.placement,target.placement);
    assert.deepEqual(replay.encounter.discoveryIdentity,identity);
    assert.equal(worldDistance(replay.lastSearchPoint!,player),0);
    const sealed = applyWildsInput({...found,encounter:{...found.encounter,phase:"capsule"}},{type:"advance-encounter", at:"2026-07-17T12:00:08.000Z"});
    assert.equal(sealed.encounter.phase,"sealed",sealed.lastEvent);
    const asset = sealed.inventory.at(-1)!;
    assert.equal(asset.manifest.encounterId,target.id);
    assert.ok(verifyPortableCard(asset).ok);
    cards.add(asset.id);
    const restored = restorePlayState(serializePlayState(sealed),owner);
    const saved = restored.inventory.find(card=>card.id===asset.id)!;
    const expected = migrateWildsInventoryCard(asset);
    assert.ok(isLivingCardAsset(saved));
    assert.deepEqual(saved.manifest,expected.manifest);
    assert.equal(saved.manifest.birth.legacyDigest,asset.proof.digest);
    assert.deepEqual(saved.manifest.variant,asset.manifest.variant);
    assert.ok(verifyAnyWildsCard(saved).ok);
    const again = restorePlayState(serializePlayState(restored),owner).inventory.filter(card=>card.id===asset.id);
    assert.equal(again.length,1);
    assert.deepEqual(again[0]!.manifest,saved.manifest);
    assert.deepEqual(again[0]!.proof,saved.proof);
    assert.equal(searchHiddenHotspots([target],player,restored.capturedHotspotIds).kind,"captured");
  }
  assert.equal(discoveries.size,2);
  assert.equal(cards.size,2);
});

test("homes and fires follow exact places, even on the other side of a seam", () => {
  const home = {structureId:"s", blueprint:"trail-shelter",position:here};
  const far = {...home,structureId:"t",position:elsewhere};
  assert.equal(indexOwnedHomes([far,home],here.origin)(here.x,here.z)?.source,home);
  assert.equal(distantShelter([far,home],local),home);
  assert.equal(wildsHomeSite(home,[{...far,blueprint:"steward-workbench"}]).bench,undefined);
  const note = {id:"rest",timestamp:1,kind:"home" as const,subjectId:"s",companionId:"one",label:"Rested",position:here};
  assert.deepEqual([...familiarResidents(home,[note,{...note,companionId:"two",position:elsewhere}])],["one"]);
  const memories = rememberWildsJourney([], {...note,kind:"met"},1);
  const chapter = projectWildsCompanionChapter({companion:{id:"one",name:"Fern"}, memories,position:elsewhere,
    inOuterWorld:true,capabilities:["flight"],discovery:{key:"ridge",entrance:local,routes:[{safe:true,requirements:["flight"]}]}})!;
  assert.equal(chapter.revisit,undefined);
  assert.match(chapter.firstMeeting!.text,/123456789012345678901234567890/);
  assert.equal(worldDistance(chapter.opportunity!.position,elsewhere),0);
  const start = {...readWorldCoordinates(String(FRAME_EDGE-1),"0")!,y:0};
  const fire = findFireSite(start,{x:1,z:0},()=>0,()=>true)!;
  assert.equal(worldCoordinate(fire,"x",true),String(FRAME_EDGE)+".45");
  const kit = {...emptyCamp, fire:{...fire,until:100}};
  const c = {position:start,now:10,outdoors:true,grounded:true,wet:false,handsFree:true,earned:true};
  assert.ok(trailStatus(kit,c).near);
  assert.ok(!trailStatus(kit,{...c,position:{x:fire.x,y:0,z:fire.z}}).near);
});

test("after a greeting, familiar residents settle on their admitted path and take cover in rain", () => {
  const routine = createHomeRoutine();
  const lane = {start:{x:0,y:0,z:0},end:{x:0,y:0,z:1},length:1};
  for(let i=0;i<600;i++) {
    advanceHomeRoutine(routine,lane,{x:0,z:5},0,i/60,1/60,false,false,i>=480,false,false,false,.37);
    if(i===479) { assert.equal(routine.phase,.37); assert.ok(routine.resting); }
  }
  assert.equal(routine.phase,0);
});

import { twilightLights } from "../src/features/play/wilds-snow";
import { createWildsKaiWeatherSample } from "../src/features/play/wilds-kai-wind";
import { KAI_N_DAY_MICRO } from "../src/features/play/kai-klok-moment";

test("dusk lights use the live season, hour and weather", () => {
  const dusk = Number(KAI_N_DAY_MICRO)*.84;
  const calm = {...createWildsKaiWeatherSample(),temperature:.65};
  assert.equal(twilightLights(dusk,calm,1.08),1);
  assert.equal(twilightLights(0,calm,1.08),0);
  assert.equal(twilightLights(dusk,calm,.28),0);
  for (const changed of [{temperature:.24},{snow:true},{windSpeed:4},{precipitation:.4},{storm:true}]) {
    assert.equal(twilightLights(dusk,{...calm,...changed},1.08),0);
  }
});

test("a familiar spot stays quiet while the next reachable trail stays discoverable", () => {
  const base = nearbyHiddenHotspots(local)[0]!;
  const known = { ...base, id: "hotspot:-11:5:2:known", position: {x:2,z:0} };
  const fresh = { ...base, id: "hotspot:-11:5:20:fresh", position: {x:0,z:3} };
  const ids = ["hotspot:-11:5:2:older"];
  const point = {x:0,z:0};
  assert.equal(searchHiddenHotspots([known],point,ids).kind,"empty");
  const trail = searchHiddenHotspots([fresh,known],point,ids);
  assert.equal(trail.kind, "near_miss");
  assert.ok(trail.kind === "near_miss" && trail.hotspot.id === fresh.id);
  assert.deepEqual(trail.direction,{x:0,z:1});
  assert.equal(searchHiddenHotspots([fresh,known],known.position,ids).kind,"captured");
});

test("revisiting the exact catch after a cold reopen recalls the held companion without a false hunt", () => {
  const owner = "fern.receiz.id";
  const target = nearbyHiddenHotspots(here).find(h=>!h.requiredCapability)!;
  const state = createOwnerBoundInitialPlayState(owner,at);
  const player = {...state.player,...target.position};
  const scan = {type:"search-point" as const, x:player.x,z:player.z, searchedAt:at,ownerReceizId:owner,verticalWorldY:target.worldY};
  const found = applyWildsInput({...state,player},scan);
  assert.ok(found.encounter.phase==="battle_intro");
  const sealed = applyWildsInput({...found,encounter:{...found.encounter,phase:"capsule"}},{type:"advance-encounter", at:"2026-07-17T12:00:08.000Z"});
  const restored = restorePlayState(serializePlayState(sealed),owner);
  const back = applyWildsInput({...restored,encounter:{phase:"idle"}},scan);
  assert.equal(back.encounter.phase,"searching");
  assert.ok(back.lastEvent.includes(restored.inventory.at(-1)!.manifest.name),back.lastEvent);
  assert.equal(back.inventory.length,restored.inventory.length);
  const gone = applyWildsInput({...back,inventory:state.inventory},scan);
  assert.equal(gone.encounter.phase,"searching");
  assert.ok(!gone.lastEvent.includes("inventory"));
});

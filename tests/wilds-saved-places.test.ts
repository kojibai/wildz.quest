import assert from "node:assert/strict";
import { test } from "node:test";
import { createOwnerBoundInitialPlayState, restorePlayState, serializePlayState } from "../src/features/play/game-state";
import { retainWildsExploration, retainWildsLocalPosition } from "../src/features/play/wilds-play-state-source";
import { readWildzRuntimeCheckpoint, writeWildzRuntimeCheckpoint } from "../src/features/play/wildz-runtime-checkpoint";
import { homeVisit, editPlaces, restorePlaces, localPlaces } from "../src/features/play/wilds-saved-places";

test("Home and named stops survive offline restart independently of the route and shared atlas", () => {
  const state = createOwnerBoundInitialPlayState("keeper","2026-09-15T00:00:00.000Z");
  const camp = {position:{x:15.25,z:-4},label:"Orchard",home:true};
  const hill = {position:{x:3,z:2},label:"Hill house",home:true};
  const first = editPlaces(undefined,"keeper",camp);
  const second = editPlaces(first,"keeper",hill);
  const opened = restorePlayState(serializePlayState({...state,savedPlaces:second}),"keeper");
  assert.deepEqual(opened.savedPlaces,second);
  assert.equal(first.places[0].home,true);
  assert.deepEqual(second.places,[hill,{position:camp.position,label:camp.label}]);
  assert.equal(JSON.stringify(opened.explorationAtlas).includes("Orchard"),false);
  const renamed = editPlaces(second,"keeper",{...hill,label:"Sunrise"});
  assert.equal(renamed.places.length,2);
  assert.deepEqual(editPlaces(renamed,"keeper",hill,true).places,[second.places[1]]);
  assert.equal(localPlaces(renamed,"visitor",undefined).length,0);
  assert.equal(restorePlaces(renamed,"visitor"),undefined);
  assert.deepEqual(restorePlaces({...second,places:[hill,hill,{...camp,position:{x:NaN,z:0}}]},"keeper")?.places,[hill]);
});

test("Older saves and a background profile echo cannot erase local places or revive a removed mark", () => {
  const state = createOwnerBoundInitialPlayState("keeper", "2026-09-15T00:00:00.000Z");
  const mark = {position: state.player, label: "Pond"};
  const held = {...state, savedPlaces: editPlaces(undefined, "keeper", mark)};
  const removed = {...held, savedPlaces: editPlaces(held.savedPlaces, "keeper", mark, true)};
  assert.equal(retainWildsExploration(state, held).savedPlaces, held.savedPlaces);
  assert.equal(retainWildsExploration(removed, held).savedPlaces, removed.savedPlaces);
  assert.equal(retainWildsLocalPosition(held, removed).savedPlaces, removed.savedPlaces);
  const stranger = createOwnerBoundInitialPlayState("visitor", "2026-09-15T00:00:00.000Z");
  assert.equal(retainWildsExploration(stranger, held).savedPlaces, undefined);
  assert.equal(restorePlayState(serializePlayState(held), "visitor").savedPlaces, undefined);
  const data = new Map<string,string>();
  const storage = {getItem:(k:string)=>data.get(k)??null, setItem:(k:string,v:string)=>{data.set(k,v);}, removeItem:(k:string)=>{data.delete(k);}};
  const id = {keyId:"fixture", actorId:"keeper"};
  writeWildzRuntimeCheckpoint(storage, {...id, playState:held});
  assert.deepEqual(readWildzRuntimeCheckpoint(storage, {...id, playState:state}).savedPlaces, held.savedPlaces);
  writeWildzRuntimeCheckpoint(storage, {...id, playState:removed});
  assert.deepEqual(readWildzRuntimeCheckpoint(storage, {...id, playState:held}).savedPlaces, removed.savedPlaces);
});

test("Home offers only local, ripe food and available farm produce, with directions until in reach", () => {
  const player = {x:2, y:4, z:3};
  const saved = editPlaces(undefined, "keeper", {position:{x:2,z:3},label:"The hollow",home:true});
  const milk = {animalId:"one", label:"Cow", spaceId:"wildz.space.outer.v1", position:player, product:"wild-milk",canProduce:true};
  const plant = {sourceId:"a", label:"Pear", position:{x:12,z:5}, remaining:2, canGather:false};
  const places = [ {...plant, remaining:0}, {...plant,position:{x:40,z:0}}, plant];
  const stock = [{...milk, spaceId:"cave"}, {...milk,canProduce:false},milk];
  const visit = homeVisit(saved,"keeper",player,places,stock)!;
  assert.deepEqual(visit.tasks.map(row=>[row.label,row.inReach]),[["Milk",true],["Pear",false]]);
  assert.equal(homeVisit(saved,"visitor",player,places,stock),null);
  assert.equal(homeVisit(saved,"keeper",{...player,x:50},places,stock)?.tasks.length,0);
  assert.equal(homeVisit(saved,"keeper",player,places.slice(0,2),stock.slice(0,2))?.tasks.length,0);
});

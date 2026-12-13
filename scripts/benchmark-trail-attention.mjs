// Run after pnpm test. Synthetic IDs isolate roster and trail queries.
// These rows are never admitted, saved or submitted as creature proofs.
import assert from "node:assert/strict";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";

const root = resolve(process.argv[2] ?? ".test-build", "src/features/play");
const load = name => import(pathToFileURL(resolve(root, name + ".js")).href);
const {initialPlayState, selectedAsset} = await load("game-state");
const {indexWildsCrewCards, selectWildsCrewCards} = await load("wilds-crew-browser");
const {settleWildsCrewPendingGrowth} = await load("wilds-crew-passive-settlement");
const {createFieldTrails, createFieldAttention, noticeField} = await load("wilds-field-reaction");

function measure(label, read, check, runs = 20, repeats = 120) {
  const samples = [];
  for (let i = 0; i < runs + 2; i++) {
    let value;
    const start = performance.now();
    for (let j = 0; j < repeats; j++) value = read();
    const duration = (performance.now() - start) / repeats;
    check(value);
    if (i >= 2) samples.push(duration);
  }
  console.log(label, samples.sort((a,b) => a - b)[Math.floor(runs / 2)].toFixed(6), "ms");
}

const roster = n => Array.from({length:n}, (_,i) => ({...initialPlayState.inventory[0], id:"test-"+i}));
const trips = new Map();
for (const n of [10000,50000]) {
  const state = {...initialPlayState,inventory:roster(n),pendingTravelGrowthEvents:[]};
  measure("empty queue "+n, () => settleWildsCrewPendingGrowth(state,"owner",trips,1),
    value => assert.equal(value,state));
}

const inventory = roster(25000);
const state = {...initialPlayState,inventory,selectedAssetId:inventory.at(-1).id};
const input = {entries:indexWildsCrewCards(inventory),query:"",filter:"with-you",sort:"collection",modes:{},
  accompanyingAssetIds:["test-24999","test-13450","test-456"]};
const checkLeader = card => assert.equal(card, inventory.at(-1));
measure("fresh array leader including array copy", () => selectedAsset({...state,inventory:inventory.slice()}), checkLeader,12,1);
measure("repeat leader", () => selectedAsset(state), checkLeader,12,50);
measure("repeat party", () => selectWildsCrewCards(input).map(card => card.id).join(","),
  ids => assert.equal(ids,"test-456,test-13450,test-24999"),12,50);

const memory = createFieldAttention();
const sites = Array.from({length:600},(_,i) => ({key:"test-"+i,entrance:{x:48,z:4}}));
const view = {seed:404,firstName:"",quiet:false,fatigue:0,injuries:0,stage:1,player:{x:0,z:0},
  weather:"dry",travel:"ground",nearby:[],trails:createFieldTrails ? createFieldTrails(sites) : sites,
  visited:new Set(),capabilities:[],shared:[],returning:false};
let t = 0;
measure("stationary field observation", () => noticeField(memory,view,t+=300), line => assert.equal(line,null));

// Compare the old full sort to the same first-nearest query with ties.
const {closestWorldSite} = await load("wilds-living-world-status");
if (closestWorldSite) {
  const events = Array.from({length:10000},(_,i) => ({position:{x:(i*37)%809,z:(i*17)%503}}));
  const previous = () => events.map(site=>({site,distance:Math.hypot(site.position.x-50,site.position.z-150)}))
    .sort((a,b)=>a.distance-b.distance)[0];
  const winner=previous();
  const verify = value => {assert.equal(value.site,winner.site);assert.equal(value.distance,winner.distance);};
  measure("10k HUD nearest via full sort", previous,verify,12,5);
  measure("10k HUD nearest via scan", ()=>closestWorldSite(events,50,150),verify,12,5);
}

// Time the same walking route against a retained snapshot. Include the first
// index build and boundary crossings in each traversal. No renderer or I/O.
const {createClosestWorldSite} = await load("wilds-living-world-status");
const {wildsEcologyView} = await load("wilds-nearby-ecology");
const {projectWildsAuthoredDarkness} = await load("wilds-night-readability");
const markers = Array.from({length:10000},(_,i) => ({
  id:"world-"+i, position:{x:(i*37)%2003-1000,z:(i*17)%2039-1000}, radius:12,
  phase:i%3===0?"historical":"active", familyId:i%11===0?"stormfront":"echo-ruin"
}));
const route = Array.from({length:200},(_,i)=>({x:i*.48,z:i*.11}));
const encounter = {phase:"idle"};
function traverse(indexed) {
  const times = [];
  const results = [];
  for (let pass=0;pass<6;pass++) {
    const snapshot = Object.fromEntries(markers.map(m=>[m.id,m]));
    const start = performance.now();
    const active = indexed ? wildsEcologyView(snapshot).active : Object.values(snapshot).filter(s=>s.phase!=="historical");
    const nearest = indexed ? createClosestWorldSite(active) : (x,z)=>closestWorldSite(active,x,z);
    for (const player of route) {
      const target = nearest(player.x,player.z);
      const ecologySites = indexed ? wildsEcologyView(snapshot).stormCandidates(player) : Object.values(snapshot);
      const darkness = projectWildsAuthoredDarkness({player, encounter, ecologySites});
      if (!pass) results.push([target.site.id,target.distance,darkness.amount]);
    }
    if (pass) times.push((performance.now()-start)/route.length);
  }
  console.log("10k ecology walk, HUD + lighting",indexed?"indexed":"full scan",times.sort((a,b)=>a-b)[2].toFixed(4),"ms/step");
  return results;
}
assert.deepEqual(traverse(true),traverse(false));

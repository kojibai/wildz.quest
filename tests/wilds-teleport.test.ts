import assert from "node:assert/strict";
import test from "node:test";
import {creatureForms} from "../src/features/play/creature-catalog";
import {teleportLanding,canTeleport,containsTeleportPoint,teleportMapRange} from "../src/features/play/wilds-teleport";
import {createInitialWildsExplorationAtlas,revealWildsExplorationAt,wildsExplorationBounds} from "../src/features/play/wilds-exploration-atlas";
import {mergeWildsMapDiscovery,embedWildsMapInPng,readWildsMapFromPng} from "../src/features/play/wilds-map-image";
import {initialPlayState,restorePlayState,serializePlayState} from "../src/features/play/game-state";
import {createMapGround} from "../src/features/play/wilds-map-ground";
import {walkingBearing,walkingSteps} from "../src/features/play/wilds-walking";
import {admitWildsDiscoveryPhysicalNeighborhood,wildsDiscoverySiteRegionForPosition} from "../src/features/play/wilds-discovery-sites";
import {prepareWildsSiteRuntime,wildsSiteRuntimeGroundY} from "../src/features/play/wilds-site-runtime";
import {sampleWildsTerrainAtGroundElevation} from "../src/features/play/wilds-terrain-authority";
import {buildWildsObstacleIndex} from "../src/features/play/wilds-terrain-obstacles";

test("teleportation belongs to rare Prism leads independently of wings",()=>{
  const enabled=creatureForms.filter(f=>canTeleport(f.id));
  assert.ok(enabled.some(f=>f.anatomy.body!=="winged"));
  assert.ok(enabled.some(f=>f.anatomy.body==="winged"));
  assert.ok(enabled.every(f=>f.element==="Prism"&&["rare","mythic","eternal"].includes(f.rarity)));
  assert.ok(!canTeleport("voltray-1")&&!canTeleport("unknown"));
});
test("each separate PNG expands teleport territory and the union survives a cold reopen",()=>{
  const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=","base64");
  let atlas=createInitialWildsExplorationAtlas();
  const points=[];
  for(let i=1;i<=32;i++){
    const p={x:400*i,z:-640*i};
    assert.equal(teleportMapRange(atlas,p),undefined);
    const incoming=readWildsMapFromPng(embedWildsMapInPng(png,revealWildsExplorationAt(createInitialWildsExplorationAtlas(),p)));
    atlas=mergeWildsMapDiscovery(atlas,incoming);
    points.push(p);
    for(const known of points) assert.ok(containsTeleportPoint(teleportMapRange(atlas,known),known));
    assert.equal(wildsExplorationBounds(atlas).count,81+i*9);
    assert.deepEqual(mergeWildsMapDiscovery(atlas,incoming),atlas);
  }
  const restored=restorePlayState(serializePlayState({...initialPlayState,explorationAtlas:atlas}));
  for(const p of points)assert.ok(containsTeleportPoint(teleportMapRange(restored.explorationAtlas,p),p));
  assert.ok(!containsTeleportPoint(teleportMapRange(atlas,points[0]!),points[1]!));
});
test("scrolling minimap samples only exposed strips with no terrain drift",()=>{
  const grid=createMapGround(22);
  assert.equal(grid.update(5944,-38576),48**2);
  assert.equal(grid.update(5944.5,-38575.6),0);
  assert.equal(grid.update(5945,-38576),48);
  for(const [x,z] of [[5946,-38574],[5940,-38580],[-25,48],[-30,52],[-29,49]]){
    grid.update(x,z);
    const fresh=createMapGround(22);fresh.update(x,z);
    assert.deepEqual(grid.pixels,fresh.pixels);
    const at=(24*48+24)*4;
    const region=wildsDiscoverySiteRegionForPosition({x,z});
    const runtime=prepareWildsSiteRuntime(admitWildsDiscoveryPhysicalNeighborhood(region.x,region.z));
    const y=wildsSiteRuntimeGroundY(runtime,"wildz.space.outer.v1",x,z,NaN);
    assert.equal(grid.pixels[at+2]>grid.pixels[at+1],sampleWildsTerrainAtGroundElevation(x,z,y).surface.endsWith("water"));
  }
});
test("walking preview points north, bends around a solid and stops at deep water",()=>{
  const p={x:0,z:0},target={x:0,z:-60};
  assert.equal(walkingBearing(p,target).bearing,0);
  assert.equal(walkingBearing(p,{x:6,z:0}).bearing,Math.PI/2);
  assert.ok(walkingBearing(p,p).arrived);
  const block=buildWildsObstacleIndex([{id:"stone",kind:"rock",material:"solid",position:{x:0,y:0,z:-3},shape:{kind:"cylinder",radius:.5,height:2},radius:.5,visualScale:1}]);
  const route=walkingSteps(p,target,()=>0,block,false);
  assert.ok(route.some(point=>Math.abs(point.x)>.5));
  assert.ok(route.every(point=>Math.hypot(point.x,point.z+3)>.89));
  assert.ok(walkingSteps(p,target,()=>-4,block,false).length===0);
});

test("teleport can wade, but deep water needs the same companion to swim",()=>{
  assert.equal(teleportLanding({x:-100,z:-40},false),null);
  assert.equal(teleportLanding({x:-100,z:-40},true)?.surface,"deep-water");
  assert.equal(teleportLanding({x:-98,z:-40},false)?.surface,"shallow-water");
  assert.equal(teleportLanding({x:-99,z:-40},false)?.surface,"rock");
  assert.equal(teleportLanding({x:-44,z:-40},false)?.surface,"grass");
});

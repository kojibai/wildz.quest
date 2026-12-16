import assert from "node:assert/strict";
import {test} from "node:test";
import {readWorldCoordinates,worldDistance,worldGridKey,gridPoint,type WorldPoint} from "../src/features/play/wilds-world-frame";
import {frameShape} from "../src/features/play/wilds-addressed-terrain";
import {wildsTerrainObstaclesForTile} from "../src/features/play/wilds-terrain-obstacles";
import {wildsNourishmentPlantsForTile,wildsNourishmentPlantById} from "../src/features/play/wilds-nourishment";
import {wildsWildAnimalsForTile,wildsWildAnimalById} from "../src/features/play/wilds-animal-ecology";
import {projectWildsResourceRegion,projectWildsResourceSourceForObstacle,isCanonicalWildsResourceSource} from "../src/features/play/wilds-resource-authority";
import {initialWildsHarvestedSourceState,createWildsMaterialHarvest,verifyWildsMaterialLot,createWildsStewardStructureOperation} from "../src/features/play/wilds-steward-construction";
import {wildsDiscoverySitesForRegion,admitWildsDiscoveryPhysicalNeighborhood} from "../src/features/play/wilds-discovery-sites";
import {normalizeWildsExplorationAtlas,discoverWildsExplorationSite} from "../src/features/play/wilds-exploration-atlas";
import {completeWildsConstructionSite} from "../src/features/play/wilds-construction-site";
import {WildsWorldService} from "../src/features/play/wilds-world-service";
import {checkpointWildsWorld,initialWildsWorldProjection} from "../src/features/play/wilds-world-state";
import {settleWildsBuild} from "../src/features/play/wilds-steward-build-settlement";
import {wildsWorldSourceEmission} from "../src/features/play/wilds-world-genesis";
import {sha256PortableBasis} from "../src/features/play/portable-card";

import { previewWildsContinuousBuild } from "../src/features/play/wilds-continuous-builder";
import { nearbyWildsConstruction } from "../src/features/play/wilds-construction-neighborhood";

const actorId="player:field";
const authority={actorId,canonical:true,pulse:"2026-09-07T00:00:00.000Z",occurredAt:"2026-09-07T00:00:00.000Z",uPulse:100};
const base=49152n*(10n**300n+16384n)+12n;
const [a,b]=[0n,49152n].map(d=>readWorldCoordinates(String(base+d),"0")!) as [WorldPoint,WorldPoint];

test("grid keys round trip signed distant cells without narrowing and reject malformed keys",()=>{
  for(const sign of [1n,-1n]) for(const size of [12,48,64,128]){
    const p=readWorldCoordinates(String(base*sign),String(-base*sign))!;
    const x=Math.floor(p.x/size),z=Math.floor(p.z/size);
    const [gx,gz]=worldGridKey(x,z,size,p.origin).split(":");
    assert.deepEqual(gridPoint(gx!,gz!,size),{x,z,origin:p.origin});
  }
  for(const value of ["-0","01","1e9","9".repeat(8193)]) assert.equal(gridPoint(value,"0",128),null);
});

test("discovery, animal and crop records survive cold lookup without aliasing local coordinates",()=>{
  const sites=[a,b].map(p=>wildsDiscoverySitesForRegion(384,0,p.origin)[0]!);
  assert.notEqual(sites[0]!.key,sites[1]!.key);
  let atlas=normalizeWildsExplorationAtlas(null,a);
  for(const site of sites){
    const physical=admitWildsDiscoveryPhysicalNeighborhood(384,0,site.origin);
    assert.ok(physical.sites.some(s=>s.key===site.key));
    atlas=discoverWildsExplorationSite(atlas,site.key);
  }
  const reopened=normalizeWildsExplorationAtlas(JSON.parse(JSON.stringify(atlas)),b);
  assert.deepEqual(reopened.siteKeys,sites.map(s=>s.key).sort());
  for(const p of [a,b]){
    const cells=Array.from({length:120},(_,i)=>i);
    const plant=cells.flatMap(z=>wildsNourishmentPlantsForTile(4097,z,p.origin))[0]!;
    const animal=cells.flatMap(z=>wildsWildAnimalsForTile(4097,z,p.origin))[0]!;
    assert.ok(plant && animal);
    assert.deepEqual(wildsNourishmentPlantById(plant.sourceId),plant);
    assert.deepEqual(wildsWildAnimalById(animal.animalId),animal);
    assert.deepEqual(plant.position.origin,p.origin);
    assert.deepEqual(animal.anchor.origin,p.origin);
  }
});

test("harvested materials fund separate shelters 49152 m apart, with real placement, work, and checkpoint replay",()=>{
  const plants=[a,b].map(p=>{
    const tiles=Array.from({length:120},(_,z)=>wildsTerrainObstaclesForTile(4097,z,p.origin)).flat();
    const sources=tiles.map(projectWildsResourceSourceForObstacle);
    const hay=Array.from({length:12},(_,z)=>projectWildsResourceRegion(384,z,p.origin)).flat().find(s=>s.kind==="hay")!;
    return [sources.find(s=>s.kind==="timber")!,sources.find(s=>s.kind==="stone")!,hay];
  });
  const lots=[],harvestedSources:ReturnType<typeof initialWildsWorldProjection>["harvestedSources"]={};
  for(const sources of plants) for(const source of sources){
    assert.ok(source && isCanonicalWildsResourceSource(JSON.parse(JSON.stringify(source))));
    const other=source.position.origin===a.origin?b:a;
    const input={source,ownerReceizId:actorId,actorPosition:source.position,kaiUPulse:10,
      current:initialWildsHarvestedSourceState(source),creature:{subjectId:"creature:field",head:sha256PortableBasis("field"),workFamilies:[source.requirements.creature],willing:true}};
    assert.throws(()=>createWildsMaterialHarvest({...input,actorPosition:{...source.position,origin:other.origin}}),/unreachable/);
    assert.equal(isCanonicalWildsResourceSource({...source,position:{...source.position,origin:other.origin}}),false);
    for(let i=0;i<(source.kind==="timber"?2:1);i++){
      const harvest=createWildsMaterialHarvest({...input,kaiUPulse:10+i});
      input.current=harvest.source;
      assert.ok(verifyWildsMaterialLot(harvest.lot));
      harvestedSources[source.sourceId]=harvest.source;
      if(source.kind!=="hay")lots.push(harvest.lot);
    }
  }
  assert.equal(Object.keys(harvestedSources).length,6);
  const state=initialWildsWorldProjection();
  const checkpoint=checkpointWildsWorld({...state,harvestedSources,materialLots:Object.fromEntries(lots.map(l=>[l.lotId,l]))});
  const service=new WildsWorldService({checkpoint});
  const z=Array.from({length:120},(_,i)=>i*12+2).find(z=>[a,b].every(p=>!frameShape(p.x+2,z,p.origin).surface.includes("water")))!;
  assert.ok(Number.isFinite(z));
  for(const [i,p] of [a,b].entries()){
    const position={...p,x:p.x+2,z};
    const batch=lots.slice(i*3,i*3+3);
    const command={type:"construction.site.place" as const,blueprint:"trail-shelter" as const,position,actorPosition:position,
      rotationQuarterTurns:0,lotIds:batch.map(l=>l.lotId),commandId:"site:place:"+i};
    if(i===1)assert.throws(()=>service.execute({...command,position:{...position,origin:a.origin},actorPosition:{...position,origin:a.origin},commandId:"site:overlap"},authority),/overlap/);
    service.execute(command,{...authority,uPulse:100+i*2});
    const site=Object.values(service.snapshot().constructionSites).find(site=>site.stage!=="complete")!;
    const kaiUPulse=101+i*2;
    const completed=completeWildsConstructionSite({site,lots:batch,workerReceizId:actorId,existingStructures:Object.values(service.snapshot().structures),kaiUPulse});
    const operation=createWildsStewardStructureOperation({structure:completed.structure,lots:batch,ownerReceizId:actorId,playerHead:sha256PortableBasis(actorId)});
    service.execute({type:"construction.site.work",siteId:site.siteId,siteHead:site.head,actorPosition:position,
      ...settleWildsBuild({operation,currentEmission:wildsWorldSourceEmission(service.snapshot()),actorId}),commandId:"site:finish:"+i},{...authority,uPulse:kaiUPulse});
  }
  const restored=new WildsWorldService(JSON.parse(JSON.stringify({checkpoint,events:service.events()}))).snapshot();
  assert.deepEqual(restored.structures,service.snapshot().structures);
  const structures=Object.values(restored.structures);
  assert.equal(structures.length,2);
  assert.equal(worldDistance(structures[0]!.position,structures[1]!.position),49152);
  assert.equal(Object.keys(restored.consumedMaterialLots).length,6);
});

test("continuous building uses independent projects, components and spatial views after reopen", () => {
  const service = new WildsWorldService();
  const checkpoint = checkpointWildsWorld(service.snapshot());
  for (const [i, frame] of [a,b].entries()) {
    const pointer = { ...frame, x: 49172, y: 0, z: 20 };
    const request = { pointer, rotationQuarterTurns: 0, heightStep: 0, surfaceSnap: true, snapVersion: 2 as const, landscapeRule: "wildz.build-ground.v2" as const };
    const draft = previewWildsContinuousBuild(service.snapshot(), actorId, "foundation", request);
    assert.equal(draft.project, null);
    assert.deepEqual(draft.region.origin, frame.origin);
    service.execute({ type:"construction.project.create", name:"Home", region:draft.region, commandId:"project:"+i }, authority);
    const preview = previewWildsContinuousBuild(service.snapshot(), actorId, "foundation", request);
    assert.ok(preview.project);
    assert.ok(preview.placement.valid, preview.placement.cues.join(", "));
    service.execute({ type:"construction.component.place", projectId:preview.project.projectId, placement:preview.placement, request, actorPosition:pointer, commandId:"place:"+i }, authority);
  }
  const restored = new WildsWorldService(JSON.parse(JSON.stringify({checkpoint,events:service.events()}))).snapshot();
  assert.equal(Object.keys(restored.constructionComponents).length, 2);
  for (const frame of [a,b,a]) {
    const pieces = nearbyWildsConstruction(restored.constructionComponents, {...frame,x:49172,z:20}, 10);
    assert.equal(pieces.length, 1);
    assert.deepEqual(pieces[0]!.transform.position.origin, frame.origin);
  }
});

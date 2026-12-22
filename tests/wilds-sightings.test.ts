import {test} from "node:test";
import assert from "node:assert/strict";
import {wildsDiscoverySitesForRegion} from "../src/features/play/wilds-discovery-sites";
import {createGathering,createVisitor,maxVisitors,sightingHabitat,sightingRange,writeGathering,writeVisitor} from "../src/features/play/wilds-sightings";
import {WILDS_TERRAIN_WATER_SURFACE_ELEVATION as water} from "../src/features/play/wilds-terrain-authority";

test("migrations return at the same place and Kai moment and vary on the next visit",()=>{
  const seeds=new Set<number>(),patterns=new Set<string>();
  const g=createGathering();
  for(let z=-4;z<4;z++)for(const site of wildsDiscoverySitesForRegion(-3,z)){
    const h=sightingHabitat(site,site.entrance.y);
    seeds.add(h.seed);
    const now=(5100000+.4-h.seed/4294967296)*h.period;
    const first=writeGathering(createGathering(),h,now,3,0);
    assert.equal(first.open,1);
    assert.deepEqual(writeGathering(g,sightingHabitat(site,site.entrance.y),now,3,0),first);
    patterns.add(first.turn+":"+first.count);
    assert.equal(writeGathering(g,h,now,3,1).open,0);
    assert.equal(g.scatter,1);
    assert.equal(writeGathering(g,h,now,sightingRange,0).opacity,0);
    assert.equal(writeGathering(g,h,now+h.period*.5,3,0).opacity,0);
    assert.notDeepEqual(writeGathering(g,h,now+h.period,3,0),first);
  }
  assert.equal(seeds.size,32);
  assert.ok(patterns.size>26);
});

test("a long watch has quiet gaps and rare leaders, reusing storage and keeping rays submerged",()=>{
  const site=wildsDiscoverySitesForRegion(0,0)[2]!;
  const h=sightingHabitat(site,water-1.46),g=createGathering(),v=createVisitor();
  assert(h.underwater);
  let quiet=0,rare=0;
  for(let i=0;i<7200;i++){
    assert.equal(writeGathering(g,h,10000000+i,3,i%2),g);
    assert(g.count<=maxVisitors);
    if(!g.opacity){quiet++;continue;}
    if(g.rare)rare++;
    for(let n=0;n<g.count;n++){
      assert.equal(writeVisitor(v,h,g,n,4,3),v);
      assert(v.y<water && v.y>water-1.46);
      assert(Number.isFinite(v.x+v.z+v.yaw+v.flap) && v.size>0);
    }
  }
  assert(quiet>0 && rare>0 && quiet+rare<7200);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { admitWildsDiscoveryPhysicalNeighborhood, priorWildsConstructionNeighborhood, normalizeWildsSiteSpaceState,
  wildsMountainFieldValue, wildsSpillwaySite } from '../src/features/play/wilds-discovery-sites';
import { prepareWildsSiteRuntime, wildsSiteRuntimeGroundY, writeWildsSiteRuntimeLanding, writeWildsSiteRuntimeMovement } from '../src/features/play/wilds-site-runtime';
import { projectWildsWaterfallCrossing } from '../src/features/play/wilds-waterfall-crossing';
import { wildsTerrainElevation } from '../src/features/play/wilds-terrain-authority';
import { previewWildsContinuousBuild } from '../src/features/play/wilds-continuous-builder';
import { initialWildsWorldProjection } from '../src/features/play/wilds-world-state';
import { appendWildsDiscoveryVisualSolids, projectWildsWaterfallChute } from '../src/features/play/wilds-discovery-monuments';
import { createWildsWaterfallBatches } from '../src/features/play/wilds-monument-geometry';
import { projectWildsDiscoverySiteVisuals } from '../src/features/play/wilds-discovery-site-visuals';
import { highlandHabitat, knowsHighlandTrails } from '../src/features/play/wilds-highland-guide';
import { nearbyHiddenHotspots, searchHiddenHotspots } from '../src/features/play/hidden-hotspots';
import { discoverLivingCreature } from '../src/features/play/living-taxonomy';
import { sealDiscoveredCard } from '../src/features/play/portable-card';
import { creatureForms } from '../src/features/play/creature-catalog';
import { deriveKaiKlokMoment } from '../src/features/play/kai-klok-moment';

const outer = 'wildz.space.outer.v1';
const landing = () => ({ x: 0, z: 0, found: false, floorY: 0 });
const motion = () => ({ x: 0, z: 0, floorY: 0, ceilingY: Infinity, surfaceId: null as string | null, blocked: false, blockedByClimb: false, flooded: false });

test('the dry path continues above Fernveil, returns on foot and accepts a direct landing from base height', () => {
  const physical = admitWildsDiscoveryPhysicalNeighborhood(0, 0);
  const site = physical.sites.find(s => s.crossing)!;
  const crossing = projectWildsWaterfallCrossing(site);
  const runtime = prepareWildsSiteRuntime(physical);
  const { spring, lookout } = crossing;
  let feet = lookout;
  const turn = site.entrance.x - 2.7;
  for (const [x,z] of [[turn,lookout.z],[turn,spring.z],[spring.x,spring.z],[turn,spring.z],[turn,lookout.z],[lookout.x,lookout.z]] as const) {
    for (let i = 0; i < 40 && Math.hypot(x-feet.x,z-feet.z) > .001; i++) {
      const toward = (delta: number) => Math.max(-.35, Math.min(.35, delta));
      const tx = feet.x + toward(x-feet.x), tz = feet.z + toward(z-feet.z);
      const step = writeWildsSiteRuntimeMovement(motion(), runtime, outer, feet.x, feet.y, feet.z, tx, tz, .38,
        wildsSiteRuntimeGroundY(runtime,outer,tx,tz,-8),false,undefined,1.55);
      assert.ok(!step.blocked && !step.flooded && Math.abs(step.floorY-feet.y) <= .54);
      feet = { x: step.x, y: step.floorY, z: step.z };
    }
    assert.ok(Math.hypot(x-feet.x,z-feet.z) < .001);
    if (x === spring.x) assert.equal(feet.y, spring.y);
  }
  const result = writeWildsSiteRuntimeLanding(landing(), runtime, outer, spring.x, wildsTerrainElevation(spring.x,spring.z), spring.z);
  assert.deepEqual(result, { found:true, x:spring.x, z:spring.z, floorY:spring.y });
});

test('generated falls start at the rock, clear the slope and reach the basin with bounded geometry', () => {
  const silhouettes = new Set<string>();
  for (let i = -12; i <= 12; i++) {
    const area = admitWildsDiscoveryPhysicalNeighborhood(i, 0);
    const site = area.sites.find(s => s.slot === 0 && s.regionX === i && !s.regionZ)!;
    if (site.crossing || !site.waterfall) continue;
    const active = wildsSpillwaySite(site,area);
    const chute = projectWildsWaterfallChute(active)!;
    const runtime = prepareWildsSiteRuntime(appendWildsDiscoveryVisualSolids(area));
    assert.equal(chute.pool, site.waterfall.pool);
    const {x,y,z} = chute.source;
    const floor = wildsSiteRuntimeGroundY(runtime,outer,x,z,NaN);
    assert.ok(Math.abs(y-floor-.09)<.00001);
    assert.deepEqual(writeWildsSiteRuntimeLanding(landing(),runtime,outer,x,wildsTerrainElevation(x,z),z),
      {found:true,x,z,floorY:floor});
    const pool = projectWildsDiscoverySiteVisuals(site,[],area.waterVolumes.filter(w=>w.siteKey===site.key && w.kind==='pool')).waterSurfaces[0]!;
    for(let j=1;j<chute.flowPath.length;j++){
      const a=chute.flowPath[j-1]!, b=chute.flowPath[j]!;
      assert.ok(a.y>b.y);
      for(let k=0;k<20;k++){
        const t=k/20, h=a.y+(b.y-a.y)*t;
        if(h>pool.y+.001)assert.ok(h>=wildsSiteRuntimeGroundY(runtime,outer,a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t,-8));
      }
    }
    const batches = createWildsWaterfallBatches(chute,site.entrance,'low',pool);
    assert.equal(batches.length,2);
    assert.ok(batches.reduce((n,b)=>n+b.geometry.getAttribute('position').count/3,0)<=80);
    for(const batch of batches) batch.geometry.dispose();
    silhouettes.add([x-chute.pool.x,y-chute.pool.y,chute.width].join('/'));
  }
  assert.ok(silhouettes.size>=7);
});

test('continuous foundations use the high plateau while historical placements keep their exact floor', () => {
  const area = admitWildsDiscoveryPhysicalNeighborhood(9,-7);
  const field = area.mountainFields.find(f=>f.id.startsWith('mountain-field:wildz.site.v1:9:-7:0:')&&f.id.endsWith(':west'))!;
  const old = priorWildsConstructionNeighborhood(9,-7).mountainFields.find(f=>f.id===field.id)!;
  const world = initialWildsWorldProjection();
  let count = 0;
  for(let i=0;i<field.nodes.length-12;i++){
    const node=field.nodes[i]!;
    if(i%11===10 || node.topY-node.baseY<2.2 || ![1,11,12].every(d=>field.nodes[i+d]!.topY===node.topY))continue;
    const pointer={x:node.x+3.75,y:node.topY,z:node.z+3.75};
    const request={pointer, surfaceSnap:true, snapVersion:2 as const, landscapeRule:'wildz.build-ground.v2' as const, rotationQuarterTurns:0,heightStep:0};
    const preview=previewWildsContinuousBuild(world,'owner','foundation',{...request,reliefVersion:2}).placement;
    if(!preview.valid)continue;
    const historical=previewWildsContinuousBuild(world,'owner','foundation',request).placement;
    const priorY=wildsMountainFieldValue(old,pointer.x,pointer.z,'topY');
    if(Math.abs(priorY-node.topY)<1)continue;
    assert.ok(Math.abs(preview.transform.position.y-preview.geometry.halfExtents.y-node.topY)<.001);
    assert.ok(Math.abs(historical.transform.position.y-historical.geometry.halfExtents.y-priorY)<.001);
    const restored=normalizeWildsSiteSpaceState({version:'wildz.site-space-state.v1',spaceId:outer,position:pointer,surfaceId:field.id},pointer);
    assert.equal(restored.position.y,node.topY);
    count++;
  }
  assert.ok(count>=3, String(count));
});

test('a highland companion retains its trail sense on a carried card, without extending capture or crossing layers', () => {
  const hotspot = nearbyHiddenHotspots({x:1133,z:-855}).find(h=>h.layer==='ground' && highlandHabitat(h.position))!;
  assert.ok(hotspot);
  const form=creatureForms.find(f=>f.id===hotspot.formId)!;
  const capturedAt='2026-12-18T14:09:31.822Z';
  const identity=discoverLivingCreature({encounterId:hotspot.id,form,discoveredAt:capturedAt,location:hotspot.position,
    ownerScope:'guide',moment:deriveKaiKlokMoment({occurredAt:capturedAt,authority:'local'})});
  const asset=sealDiscoveredCard({identity,capturedAt,ownerReceizId:'guide',formId:form.id});
  const carried=structuredClone(asset);
  assert.ok(knowsHighlandTrails(carried));
  const point={x:hotspot.x+6,z:hotspot.z};
  const context={layer:'ground' as const,worldY:hotspot.worldY,capabilities:['climb' as const]};
  assert.equal(searchHiddenHotspots([hotspot],point,[],context).kind,'empty');
  assert.equal(searchHiddenHotspots([hotspot],point,[],context,()=>knowsHighlandTrails(carried)).kind,'near_miss');
  assert.equal(searchHiddenHotspots([hotspot],point,[hotspot.id],context,()=>true).kind,'empty');
  assert.equal(searchHiddenHotspots([hotspot],point,[],{...context,worldY:context.worldY-15},()=>true).kind,'empty');
});

test('Fernveil limestone follows the wet bed under both banks up to the free fall', async () => {
  const {createWildsWaterfallCrossingGeometry} = await import('../src/features/play/wilds-waterfall-crossing-geometry');
  const {spillwayProfile} = await import('../src/features/play/wilds-spillway-profile');
  const site = admitWildsDiscoveryPhysicalNeighborhood(0,0).sites.find(s=>s.crossing)!;
  const crossing = projectWildsWaterfallCrossing(site);
  const chute = projectWildsWaterfallChute(site)!;
  const wet = crossing.solids.filter(r=>r.id.includes(':wet-'));
  const geometry = createWildsWaterfallCrossingGeometry(wet,[],site.entrance,'waterfall',undefined,chute);
  const pos = geometry.getAttribute('position');
  const toe = chute.flowPath.at(-2)!;
  const points = Array.from({length:pos.count},(_,i)=>({
    x:pos.getX(i)+site.entrance.x,y:pos.getY(i)+site.entrance.y,z:pos.getZ(i)+site.entrance.z
  }));
  for(const {center:p} of spillwayProfile(chute,crossing.poolTop)) {
    if (p.x>toe.x) break;
    const row = points.filter(v=>Math.abs(v.x-p.x)<.32);
    assert.ok(row.some(v=>Math.hypot(v.x-p.x,v.z-p.z)<.001 && v.y<p.y && v.y>p.y-.2));
    for(const dir of [-1,1]) assert.ok(row.some(v=>dir*(v.z-p.z)>.6 && v.y>p.y));
  }
  assert.ok(points.every(v=>v.x<toe.x+.55));
  geometry.dispose();
});

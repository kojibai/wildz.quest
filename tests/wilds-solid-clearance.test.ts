import assert from 'node:assert/strict';
import test from 'node:test';
import { DEALER_OFFSET, OUTFITTER_OFFSET, WILDS_BUILDING_SHOWCASES } from '../src/features/play/wilds-building-showcases';
import { createCreatureTraffic } from '../src/features/play/wilds-creature-traffic';
import { admitWildsDiscoveryPhysicalNeighborhood, wildsDiscoverySiteRegionForPosition } from '../src/features/play/wilds-discovery-sites';
import { prepareWildsSiteRuntime, writeWildsSiteRuntimeMovement, type WildsSiteRuntimeProjection } from '../src/features/play/wilds-site-runtime';
import { WILDS_PLAYER_BODY_RADIUS as radius } from '../src/features/play/wilds-player-body';
import { showcaseTable } from '../src/features/play/wilds-field-games';
import { hallStaff } from '../src/features/play/field-outfitters';

// Movement is quantized to integer micrometres by the runtime.
const coordinate = (actual:number, expected:number) => assert.equal(actual,Math.round(expected*1e6)/1e6);
const space = 'wildz.space.outer.v1';
function move(runtime: WildsSiteRuntimeProjection, x:number, y:number, z:number, tx:number, tz:number) {
  const output = { x, z, floorY:y, ceilingY:0, surfaceId:null, flooded:false, blocked:false, blockedByClimb:false };
  return writeWildsSiteRuntimeMovement(output, runtime, space, x, y, z, tx, tz, radius);
}

test('leading shoulder stops across grid seams and a long step cannot skip a thin wall', () => {
  const physical = admitWildsDiscoveryPhysicalNeighborhood(0,0);
  for (const sign of [-1,1]) {
    const center = {x:16*sign+.12, y:101, z:0};
    const wall = {id:'wall', siteKey:'wall', spaceId:space, center, halfExtents:{x:.04,y:1,z:3}};
    const runtime = prepareWildsSiteRuntime({...physical, surfaces:[], solids:[wall], mountainFields:[], ceilings:[]});
    const x = center.x-.6;
    coordinate(move(runtime,x,100,0,center.x-.25,0).x,x);
    coordinate(move(runtime,x,100,0,center.x+1,0).x,x);
    coordinate(move(runtime,x,100,0,center.x+1,.22).z,.22);
    coordinate(move(runtime,x,100,0,center.x+1,.22).x,x);
    coordinate(move(runtime,x,103,0,center.x+1,0).x,center.x+1);
  }
});

test('all hall staff, counters, porch posts and terrace rails share movement clearance', () => {
  for (const hall of WILDS_BUILDING_SHOWCASES) {
    const region = wildsDiscoverySiteRegionForPosition(hall.origin);
    const runtime = prepareWildsSiteRuntime(admitWildsDiscoveryPhysicalNeighborhood(region.x,region.z));
    const y = hall.origin.y;
    const {shop} = hallStaff(hall)!;
    const fixtures = hall.solids.filter(s=>s.kind==='fixture');
    assert.equal(new Set(fixtures.map(s=>s.id)).size,fixtures.length);
    assert.equal(fixtures.filter(s=>s.id.includes(':post-')).length,4);
    for (const [station,offset,name] of [[showcaseTable(hall),DEALER_OFFSET,'dealer'],[shop,OUTFITTER_OFFSET,'outfitter']] as const) {
      const {x,z} = station;
      const at = z-offset;
      const person=fixtures.find(s=>s.id.endsWith(':'+name))!;
      assert.equal(person.center.x,x);
      assert.ok(Math.abs(person.center.z-at)<.00001);
      coordinate(move(runtime,x,y,z+1,x,z+.55).z,z+1);
      coordinate(move(runtime,x+.8,y,at,x+.55,at).x,x+.8);
      coordinate(move(runtime,x,y,at,x+.12,at).x,x+.12);
      const goal={x,y,z};
      const body=createCreatureTraffic().move('friend',goal,.28,.7,0,runtime,space,undefined,{...goal,z:z+1.5});
      assert.ok(body);
      assert.ok(Math.hypot(body.x-x,body.z-z)>.55);
    }
    const rail=fixtures.find(s=>s.id.endsWith(':terrace-rail'))!;
    const {x,z}=rail.center;
    coordinate(move(runtime,x-.6,y+1.52,z,x-.25,z).x,x-.6);
  }
});

import { sealCollectedCard } from '../src/features/play/portable-card';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyWildsInput, initialPlayState, worldBounds, type PlayState } from '../src/features/play/game-state';
import { admitWildsDiscoveryPhysicalNeighborhood, admitWildsOriginalDiscoveryPhysicalNeighborhood, normalizeWildsSiteSpaceState } from '../src/features/play/wilds-discovery-sites';
import { findWildsJumpLedge, wildsLedgeLanding } from '../src/features/play/wilds-ledge-traversal';
import { prepareWildsSiteRuntime, wildsSiteRuntimeGroundY, writeWildsSiteRuntimeMovement } from '../src/features/play/wilds-site-runtime';
import { wildsTerrainElevation } from '../src/features/play/wilds-terrain-authority';

const OUTER = 'wildz.space.outer.v1';

test('regional ridges, ruins and coastal stacks are repeatable, traversable, and clear of existing mountain fields', () => {
  const kinds = new Set<string>();
  for (const [rx, rz] of [[3, 2], [5, 2], [43, -262]] as const) {
    const key = `wildz.climbing-landmark.v1:${rx}:${rz}`;
    const physical = admitWildsDiscoveryPhysicalNeighborhood(rx, rz);
    const landmark = physical.climbingLandmarks?.find(value => value.id === key);
    assert.ok(landmark);
    kinds.add(landmark.kind);
    const original = admitWildsOriginalDiscoveryPhysicalNeighborhood(rx, rz);
    assert.equal(original.climbingLandmarks, undefined);
    assert.deepEqual(admitWildsDiscoveryPhysicalNeighborhood(rx + 1, rz).climbingLandmarks?.find(value => value.id === key), landmark);
    assert.ok(!physical.mountainFields.some(field => Math.abs(field.center.x - landmark.scenery.center.x) <= field.halfExtents.x + landmark.scenery.halfExtents.x
      && Math.abs(field.center.z - landmark.scenery.center.z) <= field.halfExtents.z + landmark.scenery.halfExtents.z));
    const runtime = prepareWildsSiteRuntime(physical);
    let summit: PlayState | undefined;
    for (const edge of landmark.ledges) {
      const x = edge.x + Math.sin(edge.heading) * .56, z = edge.z + Math.cos(edge.heading) * .56;
      const y = wildsSiteRuntimeGroundY(runtime, OUTER, x, z, wildsTerrainElevation(x, z));
      const candidate = findWildsJumpLedge([edge], OUTER, {x, z, y: y + .19}, edge.heading);
      assert.ok(candidate, `Missing contact on ${edge.id}`);
      const state = {...initialPlayState, player: {x, z}, siteSpace: {...initialPlayState.siteSpace, position: {x, y, z}}};
      summit = applyWildsInput(state, {type: 'climb-ledge', ledgeId: edge.id, along: 0, siteRuntime: runtime});
      assert.deepEqual(summit.siteSpace.position, wildsLedgeLanding(edge, 0), edge.id);
      assert.equal(summit.siteSpace.flooded, false);
    }
    assert.ok(summit);
    const held = summit.siteSpace;
    assert.deepEqual(normalizeWildsSiteSpaceState(JSON.parse(JSON.stringify(held)), {...held.position, y: -99}), held);
    const descent = landmark.surfaces.filter(surface => /:return-(\d+|foot)$/.test(surface.id))
      .sort((a, b) => b.center.y - a.center.y);
    let from = descent[0]!.center;
    for (const surface of descent.slice(1)) {
      const target = surface.center;
      const result = writeWildsSiteRuntimeMovement({x: target.x, z: target.z, floorY: target.y, ceilingY: Infinity, flooded: false,
        surfaceId: null, blocked: false, blockedByClimb: false}, runtime, OUTER, from.x, from.y, from.z, target.x, target.z, .35, target.y);
      assert.equal(result.blocked, false, surface.id);
      assert.ok(from.y - result.floorY <= .44);
      from = {x: result.x, y: result.floorY, z: result.z};
    }
  }
  assert.deepEqual(kinds, new Set(['ridge', 'ruin', 'coastal']));
});

test('dry regional routes are distributed without replacing published paths', () => {
  let admitted = 0;
  for (let z = 2; z <= 6; z++) for (let x = 2; x <= 6; x++) {
    const current = admitWildsDiscoveryPhysicalNeighborhood(x, z);
    if (current.climbingLandmarks?.some(site => site.id === `wildz.climbing-landmark.v1:${x}:${z}`)) admitted++;
    assert.deepEqual(current.sites, admitWildsOriginalDiscoveryPhysicalNeighborhood(x, z).sites);
  }
  assert.ok(admitted >= 15, `Only ${admitted} of 25 regions in the inland sample have formations`);
});

test('coastal summit at 5193, -31508 permits short outward steps, jumps and descent through the climbing route', () => {
  const runtime = prepareWildsSiteRuntime(admitWildsDiscoveryPhysicalNeighborhood(40, -247));
  function start(x: number, z: number): PlayState {
    const y = wildsSiteRuntimeGroundY(runtime, OUTER, x, z, wildsTerrainElevation(x, z));
    return { ...initialPlayState, player: { x, z }, siteSpace: { ...initialPlayState.siteSpace, position: { x, y, z } } };
  }
  function move(state: PlayState, x: number, z: number, clearance = 0) {
    return applyWildsInput(state, { type: 'move-vector', mode: 'walk', x, z, siteRuntime: runtime, crouched: false,
      verticalWorldY: state.siteSpace.position.y + clearance, verticalClearance: clearance });
  }
  for (const clearance of [0, 1]) {
    const corner = start(5193.1, -31508.46);
    assert.equal(corner.siteSpace.position.y, 8.234228);
    for (const [x, z] of [[0, 1], [-1, 0], [-1, 1]] as const) {
      const first = move(corner, x, z, clearance);
      assert.ok(first.siteSpace.position.y < 0);
      const second = move(first, x, z, clearance);
      assert.ok(Math.hypot(second.player.x - first.player.x, second.player.z - first.player.z) > .1);
      assert.deepEqual(move(first, -x, -z).player, first.player, "the underside cannot become a way up");
    }
  }
  let state = start(5195.6, -31510.81);
  const visited = new Set<number>([state.siteSpace.position.y]);
  for (let i = 0; i < 24; i++) {
    const next = move(state, 1, 0);
    assert.ok(next.player.x > state.player.x, 'no invisible wall on the way down');
    assert.ok(next.siteSpace.position.y <= state.siteSpace.position.y);
    visited.add(next.siteSpace.position.y);
    state = next;
  }
  assert.equal(visited.size, 6, 'summit, three lower tiers, vault and foot');
});

test('region-specific mountain spines join both routes without covering the playable shelves', async () => {
  const {createWildsWaterfallCrossingGeometry}=await import('../src/features/play/wilds-waterfall-crossing-geometry');
  const {wildsMountainFieldValue}=await import('../src/features/play/wilds-discovery-sites');
  const silhouettes=new Set<string>(), visited=new Set<string>();
  let highPeaks=0;
  for(const [rx,rz] of [[40,-247],[3,2],[5,2],[43,-262],[4,4],[6,3]] as const){
    const physical=admitWildsDiscoveryPhysicalNeighborhood(rx,rz);
    const runtime=prepareWildsSiteRuntime(physical);
    for(const site of physical.climbingLandmarks??[]){
      if(visited.has(site.id)) continue;
      visited.add(site.id);
      const {ridge,origin,solids,ledges,kind}=site;
      const skyline=ridge.nodes.map(n=>Math.round((n.topY-origin.y)*20)).join(',');
      assert.ok(!silhouettes.has(skyline),site.id);
      silhouettes.add(skyline);
      for(const shelf of site.surfaces){
        for (const x of [-1,0,1]) for(const z of [-1,0,1]){
          const y=wildsMountainFieldValue(ridge,shelf.center.x+x*shelf.halfExtents.x,shelf.center.z+z*shelf.halfExtents.z,'topY');
          assert.ok(!Number.isFinite(y)||y<shelf.center.y, shelf.id);
        }
      }
      const peak=ridge.nodes.reduce((max,n)=>n.topY>max.topY?n:max);
      assert.ok(peak.topY>site.overlook.y,site.id);
      assert.equal(wildsSiteRuntimeGroundY(runtime,OUTER,peak.x,peak.z,-99),peak.topY);
      if (peak.topY - origin.y > 24) highPeaks++;
      // Walk the actual collision surface above the original last ledge with
      // a climbing companion. Each step must arrive without sliding sideways.
      const start=site.overlook;
      const steps=Math.ceil(Math.hypot(peak.x-start.x,peak.z-start.z)/.15);
      let foot=start;
      for(let j=1;j<=steps;j++){
        const x=start.x+(peak.x-start.x)*j/steps, z=start.z+(peak.z-start.z)*j/steps;
        const y=wildsSiteRuntimeGroundY(runtime,OUTER,x,z,wildsTerrainElevation(x,z));
        const move=writeWildsSiteRuntimeMovement({x,z,floorY:y,ceilingY:Infinity,surfaceId:null,
          flooded:false,blocked:false,blockedByClimb:false},runtime,OUTER,foot.x,foot.y,foot.z,x,z,.35,y,true,undefined,1.5);
        assert.ok(!move.blocked && Math.hypot(move.x-x,move.z-z)<.00001,site.id);
        foot={x:move.x,y:move.floorY,z:move.z};
      }
      assert.ok(Math.abs(foot.y-peak.topY)<.00001,site.id);
      const held={...initialPlayState.siteSpace,position:{x:peak.x,y:peak.topY,z:peak.z},surfaceId:ridge.id};
      assert.deepEqual(normalizeWildsSiteSpaceState(JSON.parse(JSON.stringify(held)),held.position).position,held.position);
      const geometry=createWildsWaterfallCrossingGeometry(solids,ledges,origin,kind,ridge);
      const positions=geometry.getAttribute('position');
      for(let i=0;i<(ridge.rows-1)*(ridge.columns-1)*6;i+=3){
        const mean=(k:number)=>(positions.getComponent(i,k)+positions.getComponent(i+1,k)+positions.getComponent(i+2,k))/3;
        const height=wildsMountainFieldValue(ridge,origin.x+mean(0),origin.z+mean(2),'topY');
        assert.ok(Math.abs(height-origin.y-mean(1))<.00002,site.id);
      }
      assert.ok(positions.count/3<solids.length*72+ledges.length*14);
      geometry.dispose();
    }
  }
  assert.ok(silhouettes.size>=25);
  assert.ok(highPeaks>=3,'open regions have climbable peaks over 24 metres tall');
});

test('a climbing lead can walk from the overlook to the peak and back above buried obstacles', () => {
  const climber = sealCollectedCard({
    formId: 'coralbeak-1', ownerReceizId: 'keeper', encounterId: 'climber', capturedAt: '2026-10-07T12:00:00.000Z'
  });
  for (const [x, z] of [[6,3], [6,4], [2,5], [40,-247], [5,1], [5,9], [15,3], [8,3], [2,4], [15,15]] as const) {
    const physical = admitWildsDiscoveryPhysicalNeighborhood(x, z);
    const site = physical.climbingLandmarks?.find(l => l.id.endsWith(':' + x + ':' + z));
    assert.ok(site);
    const peak = site.ridge.nodes.reduce((a,b) => a.topY > b.topY ? a : b);
    const siteRuntime = prepareWildsSiteRuntime(physical);
    const start = site.overlook;
    let state: PlayState = {
      ...initialPlayState, inventory: [climber], selectedAssetId: climber.id, selectedCardId: climber.manifest.familyId,
      player: {x: start.x, z: start.z}, siteSpace: {...initialPlayState.siteSpace, position: start}
    };
    for (const target of [{x: peak.x, y: peak.topY, z: peak.z}, start]) {
      for (let i = 0; i < 120; i++) {
        const dx = target.x - state.player.x, dz = target.z - state.player.z;
        const distance = Math.hypot(dx, dz);
        if (distance < .035) break;
        const scale = Math.max(worldBounds.analogStep, distance);
        state = applyWildsInput(state, {
          type: 'move-vector', x: dx / scale, z: dz / scale, crouched: false, mode: 'walk', siteRuntime
        });
      }
      assert.ok(Math.hypot(state.player.x - target.x, state.player.z - target.z) < .035, site.id);
      assert.ok(Math.abs(state.siteSpace.position.y - target.y) < .2, site.id);
    }
  }
});

test("a walker can leave narrow ridge seams after reopening without a climbing companion", () => {
  for (const [rx,rz,x,z,dx,dz] of [
    [40,-247,5194.97,-31514.85,1,0],
    [40,-247,5184.97,-31508.6,0,1],
    [41,-263,5303.75,-33560.5,0,-1],
    [41,-263,5303.75,-33446.5,0,-1],
  ] as const) {
    const siteRuntime = prepareWildsSiteRuntime(admitWildsDiscoveryPhysicalNeighborhood(rx,rz));
    const y = wildsSiteRuntimeGroundY(siteRuntime,OUTER,x,z,wildsTerrainElevation(x,z));
    const held = {...initialPlayState.siteSpace,position:{x,y,z}};
    const siteSpace = normalizeWildsSiteSpaceState(JSON.parse(JSON.stringify(held)), held.position);
    const result = applyWildsInput({...initialPlayState,player:{x,z},siteSpace}, {
      type:"move-vector", x:dx, z:dz, crouched:false, mode:"walk", siteRuntime
    });
    assert.ok(Math.abs(result.player.x - x - dx * worldBounds.analogStep)<1e-6, String(x));
    assert.ok(Math.abs(result.player.z - z - dz * worldBounds.analogStep)<1e-6, String(z));
  }
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyWildsInput, initialPlayState, type PlayState } from '../src/features/play/game-state';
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

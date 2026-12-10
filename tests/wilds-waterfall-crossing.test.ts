import assert from 'node:assert/strict';
import { test } from 'node:test';
import { admitWildsDiscoveryPhysicalNeighborhood, normalizeWildsSiteSpaceState, wildsDiscoverySitesForRegion } from '../src/features/play/wilds-discovery-sites';
import { projectWildsWaterfallCrossing } from '../src/features/play/wilds-waterfall-crossing';
import { wildsTerrainElevation } from '../src/features/play/wilds-terrain-authority';
import { enterWildsSiteRuntime, exitWildsSiteRuntime, forceExitWildsSiteRuntime, prepareWildsSiteRuntime, wildsSiteRuntimeGroundY,
  wildsSiteRuntimeRequiresSwimming, writeWildsSiteRuntimeMovement } from '../src/features/play/wilds-site-runtime';

const OUTER = 'wildz.space.outer.v1';
const site = wildsDiscoverySitesForRegion(0, 0)[0]!;
const physical = admitWildsDiscoveryPhysicalNeighborhood(0, 0);
const runtime = prepareWildsSiteRuntime(physical);
const crossing = projectWildsWaterfallCrossing(site);
const portal = physical.portals.find(value => value.siteKey === site.key)!;
const move = (point: { x: number; y: number; z: number }, x: number, z: number, space = OUTER) => {
  const floor = space === OUTER ? wildsSiteRuntimeGroundY(runtime, space, x, z, wildsTerrainElevation(x, z)) : point.y;
  return writeWildsSiteRuntimeMovement({ x, z, floorY: floor, ceilingY: Infinity, surfaceId: null,
    flooded: false, blocked: false, blockedByClimb: false }, runtime, space, point.x, point.y, point.z, x, z, .38, floor, false, undefined, 1.55);
};

test('Fernveil offers a dry stair approach and retains its physical overlook on cold reopen', () => {
  const start = crossing.approach;
  let feet = { ...start, y: wildsSiteRuntimeGroundY(runtime, OUTER, start.x, start.z, start.y) };
  let surfaceId: string | null = null;
  for (let step = 0; step < 46; step++) {
    const next = feet.x > crossing.lookout.x + .000001
      ? move(feet, Math.max(crossing.lookout.x, feet.x - .42), feet.z)
      : move(feet, feet.x, Math.min(crossing.lookout.z, feet.z + .35));
    assert.ok(!next.blocked, `scramble blocked at ${JSON.stringify(feet)}, target ${next.x}`);
    assert.ok(!next.flooded);
    assert.ok(next.floorY - feet.y <= .54001);
    feet = { x: next.x, y: next.floorY, z: next.z };
    surfaceId = next.surfaceId;
  }
  assert.equal(surfaceId, crossing.lookoutSurfaceId);
  assert.ok(feet.y > start.y + 6);
  const held = { version: 'wildz.site-space-state.v1', spaceId: OUTER, siteKey: null, surfaceId, position: feet, flooded: false };
  const restored = normalizeWildsSiteSpaceState(JSON.parse(JSON.stringify(held)), { x: feet.x, y: wildsTerrainElevation(feet.x, feet.z), z: feet.z });
  assert.deepEqual(restored, held);
});

test('the three rising lips block plain walking and each exact mantle point has a clear physical top', () => {
  const authoredLips = new Set(crossing.ledges.filter(ledge => !ledge.vault).map(ledge => ledge.id));
  const lips = physical.climbLedges!.filter(ledge => authoredLips.has(ledge.id));
  assert.equal(lips.length, 3);
  for (const edge of lips) {
    const footX = edge.x + .45;
    const below = wildsSiteRuntimeGroundY(runtime, OUTER, footX, edge.z, -99);
    const ledgeHeight = edge.y - below;
    assert.ok(ledgeHeight > 1.5 && ledgeHeight < 1.9, `invalid approach height ${ledgeHeight}`);
    const blocked = move({ x: footX, y: below, z: edge.z }, edge.x - .16, edge.z);
    assert.equal(blocked.blocked, true);
    const top = { x: edge.x - .80, y: edge.y, z: edge.z };
    const landing = move(top, top.x, top.z);
    assert.ok(!landing.blocked);
    assert.ok(Math.abs(landing.floorY - edge.y) < .000001);
    assert.ok(landing.surfaceId?.includes(':crossing:ledge-'));
  }
});

test('only the submerged pool mouth enters the flooded passage, which exits on dry cliff rock', () => {
  const p = portal.position;
  assert.equal(wildsSiteRuntimeRequiresSwimming(runtime, OUTER, p.x, p.z, wildsTerrainElevation(p.x, p.z)), true);
  assert.equal(wildsSiteRuntimeRequiresSwimming(runtime, OUTER, crossing.emergencyLanding.x, crossing.emergencyLanding.z, crossing.emergencyLanding.y), false);
  assert.equal(enterWildsSiteRuntime(runtime, site.key, { ...p, y: crossing.poolTop - .1 }), null);
  assert.equal(enterWildsSiteRuntime(runtime, site.key, { ...p, x: crossing.emergencyLanding.x }), null);
  const entered = enterWildsSiteRuntime(runtime, site.key, p);
  assert.ok(entered?.flooded);
  const held = normalizeWildsSiteSpaceState(JSON.parse(JSON.stringify(entered)), p);
  assert.deepEqual(held, entered);
  let surface = entered;
  for (let step = 0; step < 45; step++) {
    const next = move(surface.position, Math.max(crossing.caveExit.x, surface.position.x - .35), surface.position.z, surface.spaceId);
    assert.ok(!next.blocked, `cave tread blocked near ${JSON.stringify(surface.position)}`);
    surface = { ...surface, surfaceId: next.surfaceId, flooded: next.flooded, position: { x: next.x, y: next.floorY, z: next.z } };
  }
  assert.equal(surface.flooded, false);
  const exit = exitWildsSiteRuntime(runtime, surface, site.key);
  assert.ok(exit);
  assert.deepEqual(exit.position, crossing.halfShelf);
  assert.equal(exit.surfaceId, crossing.halfwaySurfaceId);
  assert.deepEqual(forceExitWildsSiteRuntime(runtime, entered, site.key)?.position, crossing.emergencyLanding);
});

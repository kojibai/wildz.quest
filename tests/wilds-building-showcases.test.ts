import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyWildsInput, initialPlayState } from '../src/features/play/game-state';
import { WILDS_BUILDING_SHOWCASES } from '../src/features/play/wilds-building-showcases';
import { admitWildsDiscoveryPhysicalNeighborhood, admitWildsOriginalDiscoveryPhysicalNeighborhood, normalizeWildsSiteSpaceState, wildsDiscoverySiteRegionForPosition } from '../src/features/play/wilds-discovery-sites';
import { wildsLedgeLanding } from '../src/features/play/wilds-ledge-traversal';
import { prepareWildsSiteRuntime, wildsSiteRuntimeGroundY } from '../src/features/play/wilds-site-runtime';
import { wildsTerrainElevation } from '../src/features/play/wilds-terrain-authority';

const OUTER = 'wildz.space.outer.v1';

test('the three world buildings have stable placements, real doors and climbable terraces', () => {
  assert.equal(WILDS_BUILDING_SHOWCASES.length, 3);
  assert.equal(new Set(WILDS_BUILDING_SHOWCASES.map(site => site.id)).size, 3);
  assert.equal(new Set(WILDS_BUILDING_SHOWCASES.map(site => site.buildPrompt)).size, 3);
  for (const building of WILDS_BUILDING_SHOWCASES) {
    const region = wildsDiscoverySiteRegionForPosition(building.origin);
    const physical = admitWildsDiscoveryPhysicalNeighborhood(region.x, region.z);
    const siteRuntime = prepareWildsSiteRuntime(physical);
    assert.equal(physical.buildingShowcases?.find(site => site.id === building.id), building);
    assert.equal(admitWildsDiscoveryPhysicalNeighborhood(region.x + 1, region.z).buildingShowcases?.find(site => site.id === building.id), building);
    const original = admitWildsOriginalDiscoveryPhysicalNeighborhood(region.x, region.z);
    assert.ok(original.solids.every(solid => solid.siteKey !== building.id));
    const { x } = building.entrance, z = building.entrance.z + 2.78;
    const y = wildsSiteRuntimeGroundY(siteRuntime, OUTER, x, z, wildsTerrainElevation(x, z));
    let player = { ...initialPlayState, player: { x, z }, siteSpace: { ...initialPlayState.siteSpace, position: { x, y, z } } };
    for (let i = 0; i < 24 && player.player.z > building.origin.z; i++) {
      const moved = applyWildsInput(player, { type: 'move-vector', mode: 'walk', x: 0, z: -1, siteRuntime });
      assert.ok(moved.player.z < player.player.z, `Doorway blocked at ${building.name}`);
      player = moved;
    }
    assert.ok(player.siteSpace.surfaceId?.startsWith(`surface:${building.id}`));
    assert.ok(player.siteSpace.surfaceId?.endsWith('hall-floor'));
    const held = player.siteSpace;
    assert.deepEqual(normalizeWildsSiteSpaceState(JSON.parse(JSON.stringify(held)), { ...held.position, y: 0 }), held);

    const lip = building.ledges[0]!;
    const approach = { x: lip.x, y: building.origin.y, z: lip.z + .56 };
    const from = {...player, player: { x: approach.x, z: approach.z }, siteSpace: { ...player.siteSpace, position: approach }};
    const climbed = applyWildsInput(from, { type: 'climb-ledge', ledgeId: lip.id, along: 0, siteRuntime });
    assert.deepEqual(climbed.siteSpace.position, wildsLedgeLanding(lip, 0));
  }
});

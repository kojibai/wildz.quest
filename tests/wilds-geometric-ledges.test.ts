import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { admitWildsDiscoveryPhysicalNeighborhood, type WildsDiscoveryPhysicalNeighborhood, type WildsMountainField, type WildsSiteSurface } from '../src/features/play/wilds-discovery-sites';
import { projectWildsGeometricLedges } from '../src/features/play/wilds-geometric-ledges';
import { resolveWildsLedgeLanding } from '../src/features/play/wilds-ledge-landing';
import { findWildsJumpLedge, wildsLedgeLanding } from '../src/features/play/wilds-ledge-traversal';
import { createWildsVaultBoulderGeometry } from '../src/features/play/wilds-organic-geometry';
import { createWildsResourcePlacementProjector } from '../src/features/play/wilds-resource-placements';
import { prepareWildsSiteRuntime, wildsSiteRuntimeGroundY } from '../src/features/play/wilds-site-runtime';
import { wildsTerrainElevation } from '../src/features/play/wilds-terrain-authority';
import { wildsObstacleVerticalBounds, wildsTerrainObstaclesForTile } from '../src/features/play/wilds-terrain-obstacles';

const OUTER = 'wildz.space.outer.v1';
const INTERIOR = 'test.cavern';

function physicalWith(parts: Partial<WildsDiscoveryPhysicalNeighborhood> = {}): WildsDiscoveryPhysicalNeighborhood {
  return { version: 'wildz.site-physical-neighborhood.v1', regionX: 0, regionZ: 0,
    sites: [], surfaces: [], solids: [], mountainFields: [], ceilings: [], portals: [],
    waterVolumes: [], encounterVolumes: [], ...parts };
}

function fieldWith(heights: readonly number[]): WildsMountainField {
  const xs = [-1, -.6, -.2, .2, .6, 1, 1.4, 1.8];
  return { id: 'mountain-cliff', siteKey: 'test-mountain', spaceId: OUTER,
    center: { x: .4, y: 5, z: 0 }, halfExtents: { x: 1.4, y: 1, z: 2 },
    columns: xs.length, rows: 3,
    nodes: [-2, 0, 2].flatMap(z => xs.map((x, index) => ({ x, z, baseY: 4, topY: heights[index]! }))) };
}

test('a nearby dry mountain crest provides a repeatable catch from the physical slope', () => {
  const runtime = prepareWildsSiteRuntime(physicalWith({ mountainFields: [fieldWith([4, 4, 4, 6, 6, 6, 6, 6])] }));
  const from = { x: -.44, y: 4, z: 0 };
  const heading = -Math.PI / 2;
  const contacts = projectWildsGeometricLedges(runtime, OUTER, from, heading);
  const catchAt = findWildsJumpLedge(contacts, OUTER, { ...from, y: 4.55 }, heading);
  assert.ok(catchAt);
  assert.ok(catchAt.edge.id.startsWith('geometry-crest:'));
  assert.equal(catchAt.edge.y, 6);
  const landing = wildsLedgeLanding(catchAt.edge, catchAt.along);
  assert.equal(wildsSiteRuntimeGroundY(runtime, OUTER, landing.x, landing.z, -99), landing.y);
  assert.deepEqual(resolveWildsLedgeLanding({ ledgeId: catchAt.edge.id, along: catchAt.along, siteRuntime: runtime, approachHeading: heading }, OUTER, from)?.position, landing);
  assert.equal(projectWildsGeometricLedges(runtime, OUTER, from, heading), contacts);
  assert.equal(projectWildsGeometricLedges(runtime, OUTER, from, -heading).length, 0);
  const shallow = prepareWildsSiteRuntime(physicalWith({ mountainFields: [fieldWith([4, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7])] }));
  assert.equal(projectWildsGeometricLedges(shallow, OUTER, { ...from, y: 4.14 }, heading).length, 0);
});

test('a cave platform needs a corresponding solid wall, dry landing, and standing headroom', () => {
  const shelf: WildsSiteSurface = { id: 'platform', siteKey: 'test-cave', spaceId: INTERIOR, kind: 'interior-floor',
    center: { x: 0, y: 6, z: 0 }, halfExtents: { x: 1, y: .1, z: 1 }, flooded: false };
  const solid = { ...shelf, id: 'platform-solid', kind: undefined, center: { x: 0, y: 5, z: 0 },
    halfExtents: { x: 1, y: 1, z: 1 } };
  const from = { x: 0, y: 4.35, z: 1.45 };
  const query = (parts: Partial<WildsDiscoveryPhysicalNeighborhood>) =>
    projectWildsGeometricLedges(prepareWildsSiteRuntime(physicalWith(parts)), INTERIOR, from, 0);
  assert.ok(query({ surfaces: [shelf], solids: [solid] })[0]?.id.startsWith('geometry-lip:'));
  assert.equal(query({ surfaces: [shelf] }).length, 0);
  assert.equal(query({ surfaces: [{ ...shelf, flooded: true }], solids: [solid] }).length, 0);
  const ceiling = { ...solid, id: 'low-ceiling', center: { x: 0, y: 7, z: 0 }, halfExtents: { x: 1, y: .2, z: 1 } };
  assert.equal(query({ surfaces: [shelf], solids: [solid], ceilings: [ceiling] }).length, 0);
});

test('a procedural rock away from Fernveil supports a dry vault over its actual collision body', () => {
  const rock = wildsTerrainObstaclesForTile(15, 17).find(obstacle => obstacle.id === 'wildz.terrain.v1:15:17:rock:1');
  assert.ok(rock && rock.shape.kind === 'cylinder');
  const physical = admitWildsDiscoveryPhysicalNeighborhood(1, 1);
  const runtime = prepareWildsSiteRuntime(physical);
  const x = rock.position.x, z = rock.position.z + rock.shape.radius + .45;
  const y = wildsSiteRuntimeGroundY(runtime, OUTER, x, z, wildsTerrainElevation(x, z));
  const from = { x, y, z };
  const heading = 0;
  const edge = projectWildsGeometricLedges(runtime, OUTER, from, heading).find(candidate => candidate.id === `geometry-vault:${rock.id}`);
  assert.ok(edge?.vault && edge.vaultOver);
  assert.equal(edge.y, wildsObstacleVerticalBounds(rock).maximum);
  const placement = createWildsResourcePlacementProjector()([rock], undefined, 0, null).rocks[0]?.solidRock;
  assert.ok(placement);
  const mesh = new Mesh(createWildsVaultBoulderGeometry(), new MeshBasicMaterial());
  mesh.position.set(rock.position.x, placement.baseY, rock.position.z);
  mesh.scale.set(placement.radius, placement.height, placement.radius);
  const ray = new Raycaster();
  const down = new Vector3(0, -1, 0);
  for (let turn = 0; turn < 72; turn++) {
    mesh.rotation.y = turn * Math.PI / 36;
    mesh.updateMatrixWorld(true);
    for (const palm of [-.25, .25]) {
      ray.set(new Vector3(edge.x + palm, edge.y + .5, edge.z), down);
      const hit = ray.intersectObject(mesh, false)[0];
      assert.ok(hit && Math.abs(hit.point.y - edge.y) < .000001, 'both palms land on the visible stone crown');
    }
  }
  mesh.geometry.dispose();
  mesh.material.dispose();
  const landing = wildsLedgeLanding(edge, 0);
  assert.ok(landing.y < edge.y && landing.z < rock.position.z - rock.shape.radius);
  assert.deepEqual(resolveWildsLedgeLanding({ ledgeId: edge.id, along: 0, siteRuntime: runtime, approachHeading: heading }, OUTER, from)?.position, landing);
  const cleared = prepareWildsSiteRuntime({ ...physical, sceneryClearance: [
    { center: rock.position, halfExtents: { x: 1, z: 1 }, yaw: 0 }
  ] });
  assert.ok(!projectWildsGeometricLedges(cleared, OUTER, from, heading).some(candidate => candidate.id === edge.id));
});

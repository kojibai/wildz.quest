import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyWildsInput, initialPlayState } from '../src/features/play/game-state';
import { compileCreation } from '../src/features/play/creation/compiler';
import { createCreationInstance, sealCreationInstance } from '../src/features/play/creation/instance';
import { prepareCreationNavigation } from '../src/features/play/creation/navigation';
import { projectCreationPhysical } from '../src/features/play/creation/projection';
import { projectWildsConstructionLedges } from '../src/features/play/wilds-construction-ledges';
import { admitWildsDiscoveryPhysicalNeighborhood } from '../src/features/play/wilds-discovery-sites';
import { prepareWildsSiteRuntime } from '../src/features/play/wilds-site-runtime';
import { beginWildsMantle, findWildsJumpLedge, startWildsLedgeTraversal, steerWildsLedge, wildsLedgeLanding, writeWildsLedgePose, type WildsClimbLedge } from '../src/features/play/wilds-ledge-traversal';
import { wildsTerrainElevation } from '../src/features/play/wilds-terrain-authority';
import { createWildsVerticalTraversalState, wildsLedgeReleaseBlend, writeWildsVerticalTraversalStep } from '../src/features/play/wilds-vertical-traversal';
import { creationContextFixture, creationDefinitionFixture } from './support/creation-fixtures';

const spaceId = 'wildz.space.outer.v1';
const edge: WildsClimbLedge = { id: 'test-ledge', x: 10, y: 3, z: 10, heading: 0, halfWidth: 1, spaceId };

test('a jump catches a reachable front face and skips back faces and high lips', () => {
  const feet = { x: 10.18, y: 1.62, z: 10.64 };
  assert.equal(findWildsJumpLedge([edge], spaceId, feet, 0)?.edge, edge);
  assert.equal(findWildsJumpLedge([edge], spaceId, feet, Math.PI), null);
  assert.equal(findWildsJumpLedge([edge], spaceId, { ...feet, y: 1.1 }, 0), null);
  assert.equal(findWildsJumpLedge([edge], spaceId, { ...feet, z: 9.4 }, 0), null);
});

test('hands settle before a bounded shimmy and a pull-up resolves to the exact top', () => {
  const grip = startWildsLedgeTraversal(edge, 0, { x: 10, y: 1.55, z: 10.68 });
  for (let frame = 0; frame < 14; frame++) writeWildsLedgePose(grip, 1 / 60);
  assert.ok(Math.abs(grip.actorZ - 10.4) < 1e-6);
  assert.equal(grip.y, 3);
  assert.equal(steerWildsLedge(grip, 0, 1), 'drop');
  for (let tick = 0; tick < 60; tick++) { steerWildsLedge(grip, 1, 0); writeWildsLedgePose(grip, .045); }
  assert.ok(grip.along > .7 && grip.along < .761, 'two wrists stay inside the rock lip');
  assert.equal(steerWildsLedge(grip, 0, -1), 'mantle');
  beginWildsMantle(grip);
  for (let frame = 0; frame < 20; frame++) writeWildsLedgePose(grip, 1 / 60);
  assert.ok(grip.worldY > 2.6 && grip.actorZ > 10.37, 'pull weight up before stepping inward');
  for (let frame = 0; frame < 40; frame++) writeWildsLedgePose(grip, 1 / 60);
  assert.deepEqual({ x: grip.actorX, y: grip.worldY, z: grip.actorZ }, wildsLedgeLanding(edge, grip.along));
});

test('jump physics holds an active grip and resumes a fall on release', () => {
  const runtime = createWildsVerticalTraversalState();
  runtime.ledge = startWildsLedgeTraversal(edge, 0, { x: 10, y: 1.57, z: 10.4 });
  const input = { layer: 'ground' as const, deltaSeconds: 1 / 60, intent: 0 as const, terrainElevation: 1, stamina: 90 };
  for (let i = 0; i < 30; i++) writeWildsVerticalTraversalStep(runtime, input);
  assert.equal(runtime.layer, 'air');
  assert.equal(runtime.worldY, 1.57);
  delete runtime.ledge; runtime.jumpVelocity = -.5;
  runtime.ledgeRelease = { x: .17, z: 1.25, startY: 1.57 };
  assert.equal(wildsLedgeReleaseBlend(runtime), 1);
  writeWildsVerticalTraversalStep(runtime, { ...input, deltaSeconds: .10 });
  assert.ok(wildsLedgeReleaseBlend(runtime) < 1 && wildsLedgeReleaseBlend(runtime) > .75);
  for (let i = 0; i < 45; i++) writeWildsVerticalTraversalStep(runtime, input);
  assert.equal(runtime.layer, 'ground');
  assert.equal(runtime.worldY, 1);
  assert.equal(runtime.ledgeRelease, undefined);
});

test('a round obstacle centers both palms and lifts the boots before crossing', () => {
  const boulder = { ...edge, y: 2, halfWidth: .46, vault: true, vaultOver: { inset: 2.05, landingY: 1.13 } };
  const feet = { x: 10.26, y: 1.18, z: 10.62 };
  const candidate = findWildsJumpLedge([boulder], spaceId, feet, 0);
  assert.equal(candidate?.along, 0);
  const grip = startWildsLedgeTraversal(boulder, 0, feet);
  writeWildsLedgePose(grip, .08);
  writeWildsLedgePose(grip, .071);
  assert.ok(grip.worldY > 2.12 && grip.actorZ > 10.60);
  for (let i = 0; i < 20; i++) writeWildsLedgePose(grip, 1 / 60);
  assert.deepEqual({ x: grip.actorX, y: grip.worldY, z: grip.actorZ }, wildsLedgeLanding(boulder, 0));
});

test('the normal local action reducer advances the waterfall position only onto admitted standing room', () => {
  const physical = admitWildsDiscoveryPhysicalNeighborhood(0, 0);
  const lip = physical.climbLedges?.find(ledge => !ledge.vault);
  assert.ok(lip);
  const player = { x: lip.x + Math.sin(lip.heading) * .57, z: lip.z + Math.cos(lip.heading) * .57 };
  const state = { ...initialPlayState, player, siteSpace: { ...initialPlayState.siteSpace, position: { ...player, y: lip.y - 1.7 } } };
  const input = { type: 'climb-ledge' as const, ledgeId: lip.id, along: 0, siteRuntime: prepareWildsSiteRuntime(physical) };
  const moved = applyWildsInput(state, input);
  const top = wildsLedgeLanding(lip, 0);
  assert.deepEqual(moved.siteSpace.position, top);
  assert.equal(applyWildsInput(moved, input), moved, 'replaying the same move from the top is inert');
  assert.equal(applyWildsInput(state, { ...input, along: 3 * lip.halfWidth }), state);
  const blocked = prepareWildsSiteRuntime({ ...physical, ceilings: [...physical.ceilings, { id: 'blocked-test-ceiling',
    siteKey: 'test', spaceId, center: { ...top, y: top.y + 1 }, halfExtents: { x: .6, y: .15, z: .6 } }] });
  assert.equal(applyWildsInput(state, { ...input, siteRuntime: blocked }), state);
});

test('an admitted rotated creation supplies exact grips and loses them when its source support breaks', () => {
  const x = 5000, z = 5000, y = wildsTerrainElevation(x, z), yaw = .47;
  const template = creationDefinitionFixture();
  const node = { ...template.nodes[0]!, id: 'climb-deck', shape: { kind: 'box' as const, width: 2.6, height: 1.84, depth: 2.6 },
    pose: { position: { x: 0, y: 0, z: 0 }, yaw: 0 }, behaviors: [], supports: [] };
  const definition = creationDefinitionFixture({ nodes: [node] });
  const context = creationContextFixture({ spaceId, pose: { position: { x, y, z }, yaw }, budget: { timber: 100 } });
  const compiled = compileCreation(definition, context);
  assert.equal(compiled.status, 'ready');
  if (compiled.status !== 'ready') throw Error('climb deck did not compile');
  const original = createCreationInstance({ instanceId: 'verified-climb-deck', definition, ownerId: 'owner', worldId: context.worldId, spaceId, pose: compiled.plan.pose, kaiUPulse: 1 });
  const {head, ...basis} = original;
  const instance = sealCreationInstance({ ...basis, stage: 'functional' });
  const creationNavigation = prepareCreationNavigation([projectCreationPhysical(instance, definition, compiled.plan)]);
  const from = { x: x + Math.sin(yaw) * 1.91, z: z + Math.cos(yaw) * 1.91, y };
  const ledges = projectWildsConstructionLedges({ creationNavigation }, spaceId, from, yaw);
  const lip = ledges[0];
  assert.ok(lip && Math.abs(lip.heading - yaw) < .000001);
  assert.deepEqual(projectWildsConstructionLedges({ creationNavigation }, 'wrong-space', from, yaw), []);
  const player = { x: from.x, z: from.z };
  const state = { ...initialPlayState, player, siteSpace: { ...initialPlayState.siteSpace, position: from } };
  const siteRuntime = prepareWildsSiteRuntime(admitWildsDiscoveryPhysicalNeighborhood(39, 39));
  const input = { type: 'climb-ledge' as const, ledgeId: lip.id, along: 0, approachHeading: yaw, siteRuntime, creationNavigation };
  const moved = applyWildsInput(state, input);
  assert.deepEqual(moved.siteSpace.position, wildsLedgeLanding(lip, 0));
  assert.equal(moved.lastEvent, 'Pulled up onto the deck.');
  const damaged = sealCreationInstance({ ...basis, stage: 'functional', revision: 1, parentHead: head,
    nodeStates: { ...basis.nodeStates, [node.id]: { ...basis.nodeStates[node.id]!, condition: 0 } } });
  const revised = prepareCreationNavigation([projectCreationPhysical(damaged, definition, compiled.plan)]);
  assert.equal(applyWildsInput(state, { ...input, creationNavigation: revised }), state);
});

test('Grove vines shorten a pull-up without moving the grip or granting extra reach', () => {
  const climb = (vine:boolean) => {
    const grip = startWildsLedgeTraversal(edge, 0, {x:10,y:1.55,z:10.68});
    for(let i=0;i<12;i++) writeWildsLedgePose(grip,1/60);
    beginWildsMantle(grip,vine);
    for(let i=0;i<36;i++) writeWildsLedgePose(grip,1/60);
    return grip;
  };
  const vine=climb(true),ordinary=climb(false);
  assert.equal(vine.progress,1);
  assert.ok(ordinary.progress<1);
  assert.deepEqual(vine.landing,ordinary.landing);
  assert.deepEqual(vine.contact,ordinary.contact);
});

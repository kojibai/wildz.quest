import { WILDS_FOOT_PACE } from "../src/features/play/wilds-movement";
import { projectWildsExplorerHair } from "../src/features/play/wilds-explorer-hair";
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createCombatPose, writeCombatPose } from '../src/features/play/wilds-combat-pose';
import { stepWeight } from '../src/features/play/timed-footwork';
import { mountFrameComponent } from './support/frame-component-harness';
import { createWildsFlightCameraControlState, writeWildsFlightCameraControlState } from '../src/features/play/wilds-flight-camera';
import { writeUnderwaterCameraTarget, isUnderwaterCameraSubmerged } from '../src/features/play/wilds-underwater-camera';
import { writeWildsEquipmentCameraOffset } from '../src/features/play/wilds-equipment-camera';
import { projectWildsExplorerAnatomy } from '../src/features/play/wilds-explorer-anatomy';
import { createWildsExplorerChestMark, createWildsExplorerFace, createWildsExplorerTorso } from '../src/features/play/wilds-explorer-face';
import { createWildsExplorerFin } from '../src/features/play/wilds-explorer-fin';
import { createWildsExplorerSwimPose, writeWildsExplorerSwimPose } from '../src/features/play/wilds-explorer-swim-pose';
import { createWildsExplorerLedgePose } from '../src/features/play/wilds-explorer-ledge-pose';
import { createWildsExplorerTrousers, writeWildsExplorerTrousers } from '../src/features/play/wilds-explorer-trousers';
import { createWildsAppleGeometry } from '../src/features/play/wilds-nourishment-materials';
import { writeExplorerFruitGrip } from '../src/features/play/WildsExplorer';
import { textile } from '../src/features/wardrobe/textiles';
import { dress, piece } from '../src/features/wardrobe/styles';
import { firstPattern } from '../src/features/wardrobe/atelier';
import { createWildsExplorerHand } from '../src/features/play/wilds-explorer-hands';
import { createWildsCreatureFace, fallbackWildsCreatureFace } from '../src/features/play/wilds-creature-face';
import { createWildsFaceMaterial } from '../src/features/play/wilds-face-geometry';
import { projectWildsBlinkProfile, sampleWildsBlink } from '../src/features/play/wilds-face-motion';
import { writeWildsExplorerOrientation, writeWildsExplorerWingFlightPose } from '../src/features/play/wilds-explorer-flight-pose';
import { wildsStrideResponse, createWildsExplorerGait, recordWildsExplorerStep, wildsWalkingFootLift, writeWildsExplorerGait, writeWildsWalkingShoulder } from '../src/features/play/wilds-explorer-gait';
import { createWildsStance, WILDS_EXPLORER_HIP_Y, WILDS_EXPLORER_BOOT_SOLE, writeWildsExplorerFoot, writeWildsStopPose } from '../src/features/play/wilds-explorer-footing';
import { playerBodyBreathExpansion } from '../src/features/play/player-breath-energy';
import { createWildsExplorerJumpArms, sampleWildsHandPose, writeWildsExplorerJumpArms } from '../src/features/play/wilds-player-actions';
import { createWildsSleepingRigPlacement } from '../src/features/play/wilds-sleep-contact';
import * as aerial from '../src/features/play/wilds-aerial-traversal';
import * as vertical from '../src/features/play/wilds-vertical-traversal';
import * as ground from '../src/features/play/wilds-grounded-movement';
import { arenaFloorY } from '../src/features/play/wilds-arena-floor';
import * as sites from '../src/features/play/wilds-site-runtime';
import * as weather from '../src/features/play/wilds-kai-wind';

test('the swinging knee flexes most as the boot passes the planted leg', () => {
  const clearance = .119;
  const standingDrop = .732 + WILDS_EXPLORER_HIP_Y - WILDS_EXPLORER_BOOT_SOLE;
  const kneeAt = (sway: number, side: -1 | 1) => {
    const knee = new THREE.Euler();
    writeWildsExplorerFoot(new THREE.Euler(), knee, new THREE.Euler(), standingDrop - wildsWalkingFootLift(sway, side, clearance), 0);
    return knee.x;
  };
  assert.equal(wildsWalkingFootLift(-1, -1, clearance), clearance);
  assert.equal(wildsWalkingFootLift(-1, 1, clearance), 0);
  assert.equal(wildsWalkingFootLift(1, 1, clearance), clearance);
  assert.equal(wildsWalkingFootLift(0, -1, clearance), 0);
  assert.ok(kneeAt(-1, -1) < kneeAt(-1, 1) - .6);
  assert.ok(kneeAt(1, 1) < kneeAt(1, -1) - .6);
});

test('walking shoulder sockets counter-swing and settle exactly at the reach anchors', () => {
  const left = new THREE.Vector3(), right = new THREE.Vector3();
  writeWildsWalkingShoulder(left, -1, .52, .34, 1);
  writeWildsWalkingShoulder(right, 1, .52, .34, 1);
  assert.ok(left.z < -.03 && right.z > .03);
  assert.ok(left.y > right.y);
  writeWildsWalkingShoulder(left, -1, -.52, -.34, 1);
  writeWildsWalkingShoulder(right, 1, -.52, -.34, 1);
  assert.ok(left.z > .03 && right.z < -.03 && left.y < right.y);
  writeWildsWalkingShoulder(left, -1, .52, .34, 0);
  writeWildsWalkingShoulder(right, 1, .52, .34, 0);
  assert.deepEqual([left.x, left.y, Math.abs(left.z)], [-.25, .43, 0]);
  assert.deepEqual([right.x, right.y, Math.abs(right.z)], [.25, .43, 0]);
});
import * as exposure from '../src/features/play/wilds-weather-exposure';
import * as body from '../src/features/play/wilds-player-body';
import { admitWildsDiscoveryPhysicalNeighborhood } from '../src/features/play/wilds-discovery-sites';
import { creatureForm } from '../src/features/play/creature-catalog';
import { createWildsCreatureBody } from '../src/features/play/wilds-creature-coat';
import * as creatureMotion from '../src/features/play/WildsCreatureActor';
import { writeWildsActorTravel, companionFootRows, companionFootStep, writeWildsCompanionAnimation } from '../src/features/play/wilds-companion-gait';
import { threeCreatureColor } from '../src/features/play/card-kai-appearance';
import { readFileSync } from 'node:fs';

function mountCreatureActor() {
  return mountFrameComponent('src/features/play/WildsCreatureActor.tsx', ['WildsCreatureActor'], {
    ...creatureMotion, createCombatPose, writeCombatPose, createWildsCreatureBody, creatureForm, companionFootRows, companionFootStep, writeWildsCompanionAnimation, threeCreatureColor,
    createWildsCreatureFace, fallbackWildsCreatureFace, createWildsFaceMaterial, projectWildsBlinkProfile, sampleWildsBlink,
    useWildsReadability: () => ({ motionScale: 1, actorEmissive: .1 }),
    useWildsCharacterTexture: () => null, useWildsNaturalTexture: () => null,
    CreatureIdentityDetail: 'identity-detail',
    identityNumber: () => .5, performance: { now: () => 1000 }
  });
}

test("leader surfaces reuse recent appearances, evict older ones and release on exit", () => {
  const actor = mountCreatureActor();
  const render = (leaderId: string, primary = "#44aa66") => {
    const tree = actor.render({ leaderId, identityToken: leaderId, familyId: "mintcub", formId: "mintcub-1",
      primary, secondary: "#ffffff", accent: "#ffee22", glow: "#44aa66" });
    actor.flushEffects();
    const face = tree.props.children.find((node: {props: {name: string}}) => node.props.name === "wilds-creature-face");
    return face.props.children[1].props.geometry as THREE.BufferGeometry;
  };
  const first = render("a"), second = render("b");
  let disposed = 0;
  second.addEventListener("dispose", () => disposed++);
  for (let i = 0; i < 100; i++) {
    assert.equal(render("a"), first);
    assert.equal(render("b"), second);
  }
  render("c");
  assert.equal(render("a"), first);
  assert.equal(disposed, 0);
  render("d");
  assert.equal(disposed, 1);
  const changed = render("a", "#ba452a");
  assert.notEqual(changed, first);
  changed.addEventListener("dispose", () => disposed++);
  actor.unmount();
  assert.equal(disposed, 2);
});

test('battle pose changes reach the accepted pose on the first frame while ongoing animation keeps its cadence', () => {
  const actor = mountCreatureActor();
  const root = new THREE.Group();
  const props = { formId: 'mintcub-1', familyId: 'mintcub', primary: '#44aa66', secondary: '#ffffff', accent: '#ffee22', glow: '#44aa66', pose: 'idle' };
  const render = () => { const tree = actor.render(props); tree.props.ref.current = root; actor.flushEffects(); };
  render(); actor.frame();
  props.pose = 'weakened'; render(); actor.frame();
  assert.equal(root.position.y, .38, 'accepted weakened state has no remaining idle height');
  assert.equal(root.rotation.z, -.08);
  props.pose = 'impact'; render(); actor.frame();
  const impact = creatureMotion.projectWildsCreatureLocomotionFrame({ locomotion: 'ground', timeSeconds: 1, marking: .5, motionScale: 1, pose: 'impact' });
  assert.equal(root.rotation.z, impact.rootRoll);
  root.rotation.z = .1;
  actor.frame();
  assert.ok(Math.abs(root.rotation.z - (.1 + (impact.rootRoll - .1) * (1 - Math.exp(-18 / 60)))) < 1e-12, 'continuing impact animation retains its original blend');
  const swimmer = actor.render({ ...props, pose: 'idle', locomotion: 'swim' });
  swimmer.props.ref.current = root;
  actor.flushEffects();
  for (let frame = 0; frame < 40; frame++) actor.frame();
  assert.ok(root.rotation.x > .44, 'a round creature trims forward into a swim pose');
  props.pose = 'idle'; render(); actor.frame();
  assert.equal(root.rotation.x, 0, 'leaving water restores the grounded pose on the first frame');
});

test('state meters and the movement knob never animate behind their accepted values', () => {
  const css = readFileSync('app/globals.css', 'utf8');
  for (const selector of ['.wilds-battle-world-stat-meter > b', '.wilds-pvp-fighters [role="progressbar"] i', '.mortal-arena-life > div i', '.wilds-construction-site-progress i', '.wilds-raid-health i::after', '.hearttree-vitals i', '.wildz-dpad-knob']) {
    const start = css.indexOf(`${selector} {`);
    assert.ok(start >= 0);
    const rule = css.slice(start, css.indexOf('}', start));
    assert.doesNotMatch(rule, /transition:\s*(?:width|transform)\s/);
  }
  const roaming = readFileSync('src/features/play/WildsRoamingBattle.module.css', 'utf8');
  assert.doesNotMatch(roaming.match(/\.health i \{[^}]*\}/)?.[0] ?? '', /transition:\s*width\s/);
});

function aerialPlayer() {
  const physical = admitWildsDiscoveryPhysicalNeighborhood(0, 0);
  const siteRuntime = sites.prepareWildsSiteRuntime({ ...physical, sites: [], solids: [], surfaces: [], ceilings: [], mountainFields: [], portals: [], waterVolumes: [], encounterVolumes: [] });
  const runtime = { current: aerial.createGroundedWildsAerialState({ x: 0, z: 0 }, 10) };
  const verticalTraversalRef = { current: vertical.createWildsVerticalTraversalState() };
  const props = {
    kaiUPulse: 1_000_000, capabilities: ['flight', 'swim'], runtime, verticalTraversalRef,
    aquaticPresentation: { mode: 'land', terrainElevation: 10, waterSurfaceY: 20, actorLocalY: 0 },
    flightEndurancePotential: 1, wingBonusPercent: 0, liftPotential: 1, pressurePotential: 1, swimStamina: 100,
    horizontalAllowedRef: { current: true }, verticalIntentRef: { current: 0 },
    terrainObstacleNeighborhood: { tileX: 0, tileZ: 0, obstacles: [] }, livingPhysicalObstacles: [],
    siteRuntime, siteSpace: { spaceId: 'wildz.space.outer.v1' }, player: { x: 0, z: 0 },
    onEnergyChange() {}, onModeChange() {}, onLandingRequired() {}, onVerticalReadoutChange() {}
  };
  const actor = mountFrameComponent('src/features/play/WildsWorldCanvas.tsx', ['AerialPlayerFrame'], {
    ...aerial, ...vertical, ...ground, ...sites, ...weather, ...exposure, ...body, arenaFloorY
  });
  const group = new THREE.Group();
  const render = () => { const tree = actor.render(props); tree.props.ref.current = group; actor.flushEffects(); };
  render();
  return { actor, group, props, render };
}

test('equipping and removing wings adjusts only future drain in the active flight frame',()=>{
  const {actor,props,render}=aerialPlayer();
  const state=props.runtime.current=aerial.beginWildsAerialTraversal(props.runtime.current,{kind:'flight',capabilities:['flight']}).state;
  state.stamina=60;
  const drain=(bonus:number)=>{
    const before=state.stamina;
    props.wingBonusPercent=bonus;
    render();
    assert.equal(state.stamina,before);
    actor.frame({},.05);
    return before-state.stamina;
  };
  const base=drain(0);
  assert.ok(base>0);
  assert.ok(Math.abs(drain(50)*1.5-base)<.000002);
  assert.ok(Math.abs(drain(0)-base)<.000002);
  actor.unmount();
});

test('rendered flight and swim height equal the physical traversal height every frame', () => {
  const { actor, group, props, render } = aerialPlayer();
  props.runtime.current = aerial.beginWildsAerialTraversal(props.runtime.current, { kind: 'flight', capabilities: ['flight'] }).state;
  render(); actor.frame();
  assert.ok(props.verticalTraversalRef.current.offset >= .35, 'the original physical takeoff still applies');
  assert.equal(group.position.y, props.verticalTraversalRef.current.offset);
  props.runtime.current = aerial.createGroundedWildsAerialState(props.player, 10);
  props.aquaticPresentation = { ...props.aquaticPresentation, mode: 'swim', actorLocalY: 4 };
  render(); actor.frame();
  assert.equal(props.verticalTraversalRef.current.layer, 'water');
  assert.equal(group.position.y, props.verticalTraversalRef.current.offset);
});

test('returning to ground clears a previous underwater display offset before drawing', () => {
  const { actor, group, props, render } = aerialPlayer();
  props.verticalTraversalRef.current.layer = 'water';
  props.verticalTraversalRef.current.offset = -3;
  group.position.y = -3;
  props.capabilities = []; render(); actor.frame();
  assert.equal(props.verticalTraversalRef.current.layer, 'ground');
  assert.equal(group.position.y, 0, 'an actor cannot display underneath the accepted ground');
  group.position.y = 4; actor.frame();
  assert.equal(group.position.y, 0, 'landing must not retain an old flight display offset');
});

test('stationary vertical frames reuse collision until position or admitted geometry changes', () => {
  const { actor, props, render } = aerialPlayer();
  const baseline = sites.wildsSiteRuntimeDiagnostics().aerialWrites;
  actor.frame(); actor.frame(); actor.frame();
  assert.equal(sites.wildsSiteRuntimeDiagnostics().aerialWrites - baseline, 1);
  props.player = { x: .25, z: 0 };
  render(); actor.frame();
  assert.equal(sites.wildsSiteRuntimeDiagnostics().aerialWrites - baseline, 2);
  props.siteRuntime = sites.prepareWildsSiteRuntime({ ...props.siteRuntime.physical });
  render(); actor.frame();
  assert.equal(sites.wildsSiteRuntimeDiagnostics().aerialWrites - baseline, 3);
});

test('accepted world movement has no residual translation on its first display frame', () => {
  const world = mountFrameComponent('src/features/play/WildsWorldCanvas.tsx', ['WorldFrame', 'SmoothWorldFrame']);
  const group = new THREE.Group();
  const mount = (player: { x: number; z: number }, terrainElevation: number) => {
    const tree = world.render({ player, terrainElevation, children: 'world' });
    if (tree.props.ref) tree.props.ref.current = group;
    world.flushEffects();
    world.frame();
  };
  mount({ x: 2, z: -1 }, 10);
  mount({ x: 2.25, z: -1.5 }, 10.3);
  assert.deepEqual(group.position.toArray(), [0, 0, 0], 'the world must show the accepted position without easing behind it');
  mount({ x: -400, z: 900 }, -2);
  assert.deepEqual(group.position.toArray(), [0, 0, 0], 'portal/restore rebases must also be immediate');
});

function cameraRig() {
  const camera = new THREE.PerspectiveCamera(45, 1, .1, 60);
  camera.position.set(0, 5, 8);
  const headings: number[] = [];
  const controls = { target: new THREE.Vector3(0, .9, 0), update() {} };
  const vertical = { layer: 'air', offset: 3 };
  const equipment = { aiming: false, drawingAt: null, aimDirection: new THREE.Vector3(), viewOrigin: new THREE.Vector3() };
  const props = {
    equipmentControlsRef: { current: equipment },
    terrainElevation: 10, actualCameraSubmergedRef: { current: false }, verticalTraversalRef: { current: vertical },
    aquaticPresentation: { mode: 'land', terrainElevation: 10, waterSurfaceY: 10, waterDepth: 0, actorLocalY: 0, actorWorldY: 10, cameraSubmersionAllowed: false },
    onCameraHeadingChange: (heading: number) => headings.push(heading), vistaHeading: null,
    siteRuntime: sites.prepareWildsSiteRuntime({ ...admitWildsDiscoveryPhysicalNeighborhood(0, 0), mountainFields: [] }), siteSpace: { spaceId: 'wildz.space.outer.v1' }, player: { x: 2, z: -1 }
  };
  const rig = mountFrameComponent('src/features/play/WildsWorldCanvas.tsx', ['CameraRig'], {
    useThree: () => ({ camera }), OrbitControls: 'orbit', createWildsFlightCameraControlState, writeWildsFlightCameraControlState,
    writeUnderwaterCameraTarget, isUnderwaterCameraSubmerged, writeWildsEquipmentCameraOffset,
    writeWildsSiteRuntimeCamera: () => ({ floorY: 10, ceilingY: Infinity, flooded: false }),
    wildsSiteRuntimeCameraIsFlooded: () => false, writeWildsInteriorCameraPosition: () => {},
    writeWildsMountainCameraPosition: sites.writeWildsMountainCameraPosition
  });
  const tree = rig.render(props);
  tree.props.ref.current = controls;
  rig.flushEffects();
  return { rig, tree, camera, controls, headings, props, vertical, equipment };
}

test('flight camera follows the current physical height on the first frame and preserves orbit offset', () => {
  const { rig, tree, camera, controls } = cameraRig();
  const offset = tree.props.camera.position.y - controls.target.y;
  rig.frame();
  assert.equal(controls.target.y, 3.9);
  assert.ok(Math.abs(camera.position.y - (3.9 + offset)) < 1e-12);
  assert.equal(camera.position.x, 0);
  assert.equal(camera.position.z, 8);
});

test('world orbit uses the entire gesture immediately without residual damping', () => {
  const { tree } = cameraRig();
  assert.equal(tree.props.enableDamping, false);
  assert.equal(tree.props.enablePan, false);
  assert.equal(tree.props.rotateSpeed, .62);
  assert.equal(tree.props.zoomSpeed, .82);
  assert.equal(tree.props.minDistance, .45);
  assert.equal(tree.props.maxDistance, 12.5);
});

test('explorer gait advances with traveled distance and plants during the next step window', () => {
  const walking = createWildsExplorerGait(), running = createWildsExplorerGait();
  const pose = { stride: 0, footPlant: 1, moving: false, weight: 0, sway: 0 };
  recordWildsExplorerStep(walking, WILDS_FOOT_PACE.walk.step, 100);
  recordWildsExplorerStep(running, WILDS_FOOT_PACE.run.step, 100);
  writeWildsExplorerGait(pose, walking, 145);
  const walkStride = pose.stride;
  writeWildsExplorerGait(pose, running, 145);
  assert.ok(pose.stride > walkStride);
  assert.ok(pose.weight > 0 && pose.sway !== 0);
  writeWildsExplorerGait(pose, running, 162);
  assert.deepEqual(pose, { stride: 0, footPlant: 1, moving: false, weight: 0, sway: 0 });
  recordWildsExplorerStep(running, 12, 163);
  writeWildsExplorerGait(pose, running, 163);
  assert.equal(pose.moving, false, 'a portal should not produce a footstep');
});

test('held walking keeps the legs active across alternating 30 Hz step gaps', () => {
  const walking = createWildsExplorerGait();
  const pose = { stride: 0, footPlant: 1, moving: false, weight: 0, sway: 0 };
  recordWildsExplorerStep(walking, WILDS_FOOT_PACE.walk.step, 0);
  recordWildsExplorerStep(walking, WILDS_FOOT_PACE.walk.step, 33);
  writeWildsExplorerGait(pose, walking, 98);
  assert.equal(pose.moving, true);
  recordWildsExplorerStep(walking, WILDS_FOOT_PACE.walk.step, 99);
  writeWildsExplorerGait(pose, walking, 164);
  assert.equal(pose.moving, true);
  writeWildsExplorerGait(pose, walking, 220);
  assert.deepEqual(pose, { stride: 0, footPlant: 1, moving: false, weight: 0, sway: 0 });
});

test('orbit changes publish camera-relative movement heading before another frame', () => {
  const { tree, camera, headings } = cameraRig();
  tree.props.camera.position.set(8, 5, 0);
  tree.props.onChange?.();
  assert.equal(headings.at(-1), Math.PI / 2);
  assert.equal(camera.position.x, 8);
  assert.equal(camera.position.z, 0);
});

test('walking stays aligned to the rendered view as the shoulder camera turns', () => {
  const { camera, equipment, headings, rig, tree } = cameraRig();
  equipment.aiming = true;
  rig.frame();
  const view = new THREE.Vector3();
  for (const x of [2, -4, 7]) {
    tree.props.camera.position.set(x, 4, 3);
    tree.props.onChange?.();
    camera.getWorldDirection(view);
    assert.ok(Math.abs(headings.at(-1)! - Math.atan2(-view.x, -view.z)) < 1e-12);
  }
});

test('underwater height and ceiling clearance apply on the same display frame', () => {
  const { rig, props, controls, camera } = cameraRig();
  props.verticalTraversalRef.current = { layer: 'water', offset: -2 };
  props.aquaticPresentation = { mode: 'swim', terrainElevation: 10, waterSurfaceY: 12, waterDepth: 2, actorLocalY: -2, actorWorldY: 8, cameraSubmersionAllowed: true };
  rig.render(props);
  rig.frame();
  assert.ok(camera.position.y <= 1.4 + 1e-12);
  assert.equal(props.actualCameraSubmergedRef.current, true);
  assert.ok(controls.target.y < -2);
});

test('arena fighters display their accepted combat positions on the first frame', () => {
  const actor = mountFrameComponent('src/features/games/mortal-arena/MortalArenaScene.tsx', ['ArenaFighter'], {
    stepWeight, writeWildsActorTravel,
    projectCardKaiAppearance: () => ({ palette: { primary: '#000', accent: '#fff', secondary: '#888', glow: '#fff' } }),
    WildsCreatureActor: 'creature', Sparkles: 'sparkles'
  });
  const fighter = { position: { x: 3000, y: 1000, z: -2000 }, facing: -1, vitality: 100, maxVitality: 100, recoveryTicks: 0 };
  const props = { card: { id: 'card', manifest: { familyId: 'mintcub', formId: 'mintcub-1', variant: { traits: { palette: { primary: '#000', accent: '#fff' } } } } }, fighter, side: 'player' };
  const tree = actor.render(props);
  const group = new THREE.Group(); tree.props.ref.current = group;
  actor.frame();
  assert.deepEqual(group.position.toArray(), [3, 1.46, -2]);
  fighter.position = { x: -4000, y: 0, z: 2000 }; actor.frame();
  assert.deepEqual(group.position.toArray(), [-4, .46, 2]);
  const stepped = actor.render({ ...props, fighter: { ...fighter, footwork: { direction: "back", held: "back", tick: 1 } }, tick: 5 });
  stepped.props.ref.current = group;
  actor.frame();
  assert.ok(group.rotation.x < 0 && group.position.y < .46);
  assert.equal(group.position.x, -4);
  assert.equal(group.position.z, 2);
});

test('Hearttree camera follows the active actor without an extra easing queue', () => {
  const camera = new THREE.PerspectiveCamera();
  const follow = mountFrameComponent('src/features/play/hearttree/HearttreeScene.tsx', ['CameraFollow'], {
    useThree: () => ({ camera, size: { width: 800, height: 600 } })
  });
  follow.render({ position: { x: 3, z: -2 }, reducedMotion: false }); follow.frame();
  assert.deepEqual(camera.position.toArray(), [3, 5.6, 5.8]);
});

test('local explorer faces the accepted movement on the first frame and keeps the flight pitch', () => {
  let now = 2 * Math.PI / 4.4 * 1000;
  const limb = new THREE.BufferGeometry();
  const explorer = mountFrameComponent('src/features/play/WildsExplorer.tsx', ['WildsExplorer'], {
    useTextile:textile, explorerLimbGeometry:()=>limb, wildsExplorerBootGeometry:()=>limb,
    dress, FlightWings:'flight-wings',
    useWildsReadability: () => ({ motionScale: 1 }),
    palette: { skin: '#b97856', hair: '#241a17' },
    projectWildsExplorerAnatomy, projectWildsExplorerHair, createWildsExplorerFace, createWildsExplorerTorso, createWildsExplorerHand, createWildsExplorerChestMark,
    createWildsExplorerFin, createWildsExplorerSwimPose, writeWildsExplorerSwimPose, createWildsAppleGeometry, writeExplorerFruitGrip,
    createWildsExplorerLedgePose, createWildsExplorerJumpArms, writeWildsExplorerJumpArms, WILDS_JUMP_SPEED: vertical.WILDS_JUMP_SPEED,
    createWildsExplorerTrousers, writeWildsExplorerTrousers,
    createWildsFaceMaterial, projectWildsBlinkProfile, sampleWildsBlink,
    useWildsCharacterTexture: () => null, useWildsNaturalTexture: () => null,
    writeWildsExplorerOrientation, writeWildsExplorerWingFlightPose, playerBodyBreathExpansion, sampleWildsHandPose,
    createWildsStance, wildsStrideResponse, createWildsExplorerGait, recordWildsExplorerStep, wildsWalkingFootLift, writeWildsExplorerGait, writeWildsWalkingShoulder, writeWildsStopPose, createWildsSleepingRigPlacement,
    Leg: 'leg', Arm: 'arm', ExplorerBackpack: 'backpack', ExplorerHair: 'hair', ExplorerScubaKit: 'scuba', performance: { now: () => now }
  }, ['defaultAerialPalette']);
  const props = { presenceMotion: { steeringRef: { current: true }, flightStickStep: true }, style: 'male', worldPosition: { x: 0, z: 0 }, bodyReadiness: 100, aerialStateRef: { current: { mode: 'flight', verticalVelocity: 1 } },
    eyePoseRef: { current: { x: 0, y: 1.38, z: 0 } } };
  const root = new THREE.Group();
  const render = () => { const tree = explorer.render(props); tree.props.ref.current = root; explorer.flushEffects(); };
  render();
  props.worldPosition = { x: 1, z: 0 }; render(); explorer.frame();
  assert.ok(Math.abs(root.rotation.y + Math.PI / 2) < 1e-12, 'turning must not wait for yaw easing');
  assert.equal(root.rotation.x, -1.12, 'flight pose must match the current traversal state');
  assert.equal(root.rotation.order, 'YXZ');
  const wings=piece("a".repeat(64),"wings",firstPattern);
  const dressed=explorer.render({...props,look:{wings}});
  const spine=dressed.props.children.find((node:{props?:{name:string}})=>node?.props?.name==="spine");
  const accessory=(type:string)=>spine.props.children.find((node:{type:string})=>node?.type===type)?.props;
  assert.equal(accessory("backpack").customWings,true);
  assert.equal(accessory("flight-wings").piece,wings);
  assert.equal(accessory("flight-wings").left,accessory("backpack").leftWingRef);
  assert.equal(accessory("flight-wings").right,accessory("backpack").rightWingRef);
  // A long browser frame must not jump half a wingbeat or snap back to
  // the start of the cycle. Use the mounted explorer and real pose writer.
  const wingMaterial = new THREE.MeshStandardMaterial();
  const left = new THREE.Mesh(limb, wingMaterial), right = new THREE.Mesh(limb, wingMaterial);
  left.scale.x = -1;
  accessory("flight-wings").left.current = left;
  accessory("flight-wings").right.current = right;
  const step = (seconds: number) => {
    now += seconds * 1000;
    explorer.frame({}, seconds);
    assert.equal(left.rotation.z, -right.rotation.z);
    assert.equal(left.rotation.y, -right.rotation.y);
    assert.equal(left.scale.x, -right.scale.x);
  };
  for (let i = 0; i < 24; i++) step(1 / 60);
  const crest = right.rotation.z;
  assert.ok(Math.abs(crest) > .2);
  step(Math.PI / 4.4);
  assert.ok(Math.abs(right.rotation.z - crest) < .08, "resume within one bounded frame of the last stroke");
  const resumed = [right.rotation.z, right.rotation.y, right.scale.x];
  step(0);
  assert.deepEqual([right.rotation.z, right.rotation.y, right.scale.x], resumed);
  for (let i = 0; i < 40; i++) step(1 / 60);
  assert.ok(crest * right.rotation.z < 0, "the original beat continues through the other half of the stroke");
  assert.equal(root.rotation.x, -1.12, 'a long frame during a held flight cannot return the rig to hover');
  for (const delay of [45, 83, 110, 150, 240]) {
    props.worldPosition = { x: props.worldPosition.x + .4, z: 0 };
    render();
    explorer.frame();
    now += delay;
    explorer.frame({}, delay / 1000);
    assert.equal(root.rotation.x, -1.12, 'flight must stay forward between accepted positions');
  }
  props.presenceMotion.steeringRef.current = false;
  explorer.frame();
  assert.ok(root.rotation.x > -1.12 && root.rotation.x < -.8, 'release settles without snapping upright');
  // The last accepted stick step can arrive one render after release.
  props.worldPosition = { x: props.worldPosition.x + .4, z: 0 };
  render();
  for (let i = 0; i < 35; i++) {
    const pitch = root.rotation.x;
    now += 1000 / 60;
    explorer.frame();
    assert.ok(root.rotation.x >= pitch && root.rotation.x <= 0);
  }
  assert.ok(Math.abs(root.rotation.x) < .002);
  props.presenceMotion.flightStickStep = false;
  props.worldPosition = { x: props.worldPosition.x, z: -1 };
  render();
  explorer.frame();
  assert.equal(root.rotation.x, -1.12, 'non-touch travel also starts on the first accepted frame');
  now += 90;
  explorer.frame();
  assert.equal(root.rotation.x, -1.12);
  props.aerialStateRef.current.mode = 'ground';
  explorer.frame();
  assert.equal(root.rotation.x, 0, 'landing clears the lean immediately');
  props.aerialStateRef.current.mode = 'flight';
  explorer.frame();
  assert.equal(root.rotation.x, 0, 'stationary relaunch cannot inherit an earlier flight');
  wingMaterial.dispose();
  limb.dispose();
  const firstPersonCamera = cameraRig();
  assert.ok(explorer.priorities()[0]! < firstPersonCamera.rig.priorities().at(-1)!, 'the eye pose is written before the final camera on the same frame');
  firstPersonCamera.rig.unmount();
  explorer.unmount();
});

test('arena camera frames the accepted fighter positions without follow lag', () => {
  const camera = new THREE.PerspectiveCamera(43, 1, .1, 60);
  const rig = mountFrameComponent('src/features/games/mortal-arena/MortalArenaScene.tsx', ['ArenaCamera'], {
    useThree: () => ({ camera, size: { width: 600, height: 600 } }), mortalArenaCameraDistance: () => 10
  });
  const state = { sides: [{ activeIndex: 0, fighters: [{ position: { x: 1000, z: 3000 } }] }, { activeIndex: 0, fighters: [{ position: { x: 5000, z: -1000 } }] }] };
  rig.render({ state, impactTick: 0 }); rig.flushEffects(); rig.frame();
  assert.deepEqual(camera.position.toArray(), [3, 7.7, 11]);
});

test('removing arena follow delay preserves the original impact-shake envelope', () => {
  const camera = new THREE.PerspectiveCamera(43);
  camera.position.set(0, 7.7, 10);
  const rig = mountFrameComponent('src/features/games/mortal-arena/MortalArenaScene.tsx', ['ArenaCamera'], {
    useThree: () => ({ camera, size: { width: 600, height: 600 } }), mortalArenaCameraDistance: () => 10
  });
  const fighter = { position: { x: 0, z: 0 } };
  rig.render({ state: { sides: [{ activeIndex: 0, fighters: [fighter] }, { activeIndex: 0, fighters: [fighter] }] }, impactTick: 1 });
  rig.flushEffects();
  // Captured from the original stationary-camera response at c1ad1bc.
  for (const [x, y] of [[.014805667055353014, 7.702080370548864], [.027206457691828348, 7.703822827644941], [.037509423286798266, 7.705270515622091]]) {
    rig.frame();
    assert.ok(Math.abs(camera.position.x - x) < 1e-12);
    assert.ok(Math.abs(camera.position.y - y) < 1e-12);
  }
});

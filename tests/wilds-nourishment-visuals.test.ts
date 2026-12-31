import * as THREE from "three";
import test from 'node:test';
import assert from 'node:assert/strict';
import { wildsNourishmentPlantsForTile } from '../src/features/play/wilds-nourishment';
import { projectWildsObstaclePlacement, wildsTerrainObstaclesForTile } from '../src/features/play/wilds-terrain-obstacles';
import { projectWildsTreePart } from '../src/features/play/wilds-tree-structure';
import { initialWildsHarvestedSourceState } from '../src/features/play/wilds-steward-construction';
import { projectWildsFruitAttachments } from '../src/features/play/wilds-nourishment-visuals';
import { createWildsResourcePlacementProjector } from '../src/features/play/wilds-resource-placements';
import { projectWildsResourceSourceForObstacle } from '../src/features/play/wilds-resource-authority';
import * as visuals from '../src/features/play/wilds-nourishment-visuals';
import { writeWildsPartMatrix } from '../src/features/play/wilds-fauna-model';
import { createWildsFoodLeafGeometry } from '../src/features/play/wilds-nourishment-materials';

test('each berry stem reaches the pickup cluster and carries three leaves by their bases', () => {
  const bush = Array.from({length: 100}, (_,i) => wildsNourishmentPlantsForTile(i%10-5, Math.floor(i/10)-5))
    .flat().find(plant => plant.kind === 'berry-bush')!;
  assert.ok(bush);
  const leaf = createWildsFoodLeafGeometry(), buffer = new Float32Array(16);
  const zero = new THREE.Vector3(), matrix = new THREE.Matrix4();
  const ground = bush.position.y + 8;
  assert.equal(visuals.WILDS_BERRY_BRANCHES.length,5);
  for (const [i,b] of visuals.WILDS_BERRY_BRANCHES.entries()) {
    writeWildsPartMatrix(buffer,0,b.x/2,b.y/2,b.z/2,.012,b.length,.012,b.tilt,0,Math.sin(b.yaw),Math.cos(b.yaw));
    matrix.fromArray(buffer);
    const start = new THREE.Vector3(0,-.5,0).applyMatrix4(matrix);
    const end = new THREE.Vector3(0,.5,0).applyMatrix4(matrix);
    assert.ok(start.distanceTo(zero) < 1e-6);
    const point = visuals.wildsBerryPosition(bush,ground,i,1);
    assert.ok(end.distanceTo(new THREE.Vector3(point.x-bush.position.x,point.y-ground,point.z-bush.position.z)) < 1e-6);
    const stem = new THREE.Line3(start,end);
    assert.equal(b.leaves.length,3);
    for (const l of b.leaves) {
      writeWildsPartMatrix(buffer,0,l.x,l.y,l.z,l.width,l.half,.07,l.tilt,0,Math.sin(l.heading),Math.cos(l.heading));
      const base = new THREE.Vector3().fromBufferAttribute(leaf.getAttribute('position'),0).applyMatrix4(matrix.fromArray(buffer));
      assert.ok(stem.closestPointToPoint(base,true,new THREE.Vector3()).distanceTo(base) < 1e-6);
      for (let j = 0; j < leaf.getAttribute('position').count; ++j) {
        assert.ok(new THREE.Vector3().fromBufferAttribute(leaf.getAttribute('position'),j).applyMatrix4(matrix).y > 0);
      }
    }
  }
  leaf.dispose();
});

test('unchanged plants retain their render data while movement updates picking reach', () => {
  type Row = { plant: ReturnType<typeof import('../src/features/play/wilds-nourishment').projectWildsNourishmentPlants>[number]; groundY: number; tree?: ReturnType<typeof projectWildsObstaclePlacement> };
  const create = (visuals as unknown as { createWildsNourishmentPlantRenderCache?: () => (rows: readonly Row[]) => readonly Row[] }).createWildsNourishmentPlantRenderCache;
  assert.equal(typeof create, 'function');
  const retain = create!();
  const plant = wildsNourishmentPlantsForTile(3, 3)[0]!;
  const row: Row = { plant: { ...plant, valid: true, cropDay: 0, harvested: 0, remaining: plant.capacity, head: 'crop:0', nextRegrowthKaiUPulse: 1, distance: 5, canGather: false }, groundY: plant.position.y };
  const first = retain([row]);
  for (let index = 0; index < 1_000; index++) {
    assert.equal(retain([{ ...row, plant: { ...row.plant, distance: index / 100, canGather: index < 260, head: `crop:${index}` } }]), first);
  }
  assert.notEqual(retain([{ ...row, plant: { ...row.plant, remaining: row.plant.remaining - 1 } }]), first);
  const restored = retain([row]);
  assert.notEqual(retain([{ ...row, groundY: row.groundY + .5 }]), restored);
  assert.equal(retain([]).length, 0);
});

test('plant rendering follows the actual harvested tree and visible source selection', () => {
  type Row = { plant: ReturnType<typeof import('../src/features/play/wilds-nourishment').projectWildsNourishmentPlants>[number]; groundY: number; tree?: ReturnType<typeof projectWildsObstaclePlacement> };
  const create = (visuals as unknown as { createWildsNourishmentPlantRenderCache?: () => (rows: readonly Row[]) => readonly Row[] }).createWildsNourishmentPlantRenderCache;
  assert.equal(typeof create, 'function');
  const retain = create!(), project = createWildsResourcePlacementProjector();
  const plant = wildsNourishmentPlantsForTile(3, 3).find(p => p.kind === 'fruit-tree')!;
  const obstacle = wildsTerrainObstaclesForTile(3, 3).find(o => o.id === plant.terrainTreeId)!;
  const source = projectWildsResourceSourceForObstacle(obstacle);
  const projected = { ...plant, valid: true, cropDay: 0, harvested: 0, remaining: plant.capacity, head: 'crop:0', nextRegrowthKaiUPulse: 1, distance: 5, canGather: false };
  const first = retain([{ plant: projected, groundY: plant.position.y, tree: project([obstacle], {}, 0, null).trees[0] }]);
  assert.equal(retain([{ plant: projected, groundY: plant.position.y, tree: project([obstacle], {}, 1_000_000, null).trees[0] }]), first);
  assert.notEqual(retain([{ plant: projected, groundY: plant.position.y, tree: project([obstacle], { [source.sourceId]: { ...initialWildsHarvestedSourceState(source), harvestedCapacity: source.capacity, lastHarvestKaiPulse: '1000000' } }, 1_000_000, null).trees[0] }]), first);
  assert.notEqual(retain([{ ...first[0]!, plant: { ...projected, sourceId: 'another-visible-plant' } }]), first);
});

test('fruit hangs within the actual rendered canopy, rather than the nominal obstacle height', () => {
  let checked = 0;
  for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) {
    for (const plant of wildsNourishmentPlantsForTile(x, z).filter(p => p.kind === 'fruit-tree')) {
      const obstacle = wildsTerrainObstaclesForTile(x, z).find(o => o.id === plant.terrainTreeId)!;
      const placement = projectWildsObstaclePlacement(obstacle);
      const fruit = projectWildsFruitAttachments(plant, placement, plant.capacity);
      if (Math.hypot(plant.position.x, plant.position.z) < 13.6) { assert.equal(fruit.length, 0); continue; }
      assert.equal(fruit.length, plant.capacity);
      for (const item of fruit) {
        const crown = projectWildsTreePart(placement, item.canopyPart);
        assert.ok(item.position.y < plant.position.y + crown.y + crown.scale[1] * .72);
        assert.ok(item.position.y > plant.position.y + crown.y - crown.scale[1] * .72);
        assert.ok(Math.hypot(item.localX / crown.scale[0], item.localZ / crown.scale[2]) <= .5);
        assert.ok(item.radius <= .09);
      }
      checked++;
    }
  }
  assert.ok(checked > 20);
});

test('depleted trees leave fallen fruit on the ground, and gathered fruit disappears', () => {
  const plant = wildsNourishmentPlantsForTile(3, 3).find(p => p.kind === 'fruit-tree')!;
  assert.ok(plant);
  const obstacle = wildsTerrainObstaclesForTile(3, 3).find(o => o.id === plant.terrainTreeId)!;
  const source = projectWildsResourceSourceForObstacle(obstacle);
  const placement = createWildsResourcePlacementProjector()([obstacle], { [source.sourceId]: {
    ...initialWildsHarvestedSourceState(source), harvestedCapacity: source.capacity, lastHarvestKaiPulse: '1000000'
  } }, 1_000_000, null).trees[0]!;
  const fruit = projectWildsFruitAttachments(plant, placement, 1);
  assert.equal(fruit.length, 1);
  assert.equal(fruit[0]!.fallen, true);
  assert.ok(fruit[0]!.position.y - plant.position.y <= .1);
  assert.equal(projectWildsFruitAttachments(plant, placement, 0).length, 0);
});

test('a retained plant location still observes picking reach, tree harvest and pulse rewind', () => {
  const place = visuals.createWildsNourishmentPlantPlacement();
  const plant = wildsNourishmentPlantsForTile(3, 3).find(p => p.kind === 'fruit-tree')!;
  const obstacle = wildsTerrainObstaclesForTile(3, 3).find(o => o.id === plant.terrainTreeId)!;
  const source = projectWildsResourceSourceForObstacle(obstacle);
  const projected = { ...plant, valid: true, cropDay: 0, harvested: 0, remaining: plant.capacity, head: 'crop:0', nextRegrowthKaiUPulse: 1, distance: 5, canGather: false };
  const initial = place(projected,0,undefined);
  const next = {...projected,distance:1,canGather:true};
  const close = place(next,0,undefined);
  assert.equal(close.plant,next);
  assert.equal(close.tree,initial.tree);
  const depleted = place(next,1_000_000,{[source.sourceId]:{...initialWildsHarvestedSourceState(source),
    harvestedCapacity:source.capacity,lastHarvestKaiPulse:'1000000'}});
  assert.notEqual(depleted.tree,initial.tree);
  assert.deepEqual(place(projected,0,undefined),initial);
  const moved = {...projected,position:{...plant.position}};
  const before = place(moved,0,undefined).groundY;
  moved.position.y++;
  assert.equal(place(moved,0,undefined).groundY,before+1);
});

test("walks that reorder the same crops keep GPU slots without hiding a harvest or changed membership", () => {
  const retain = visuals.createWildsNourishmentPlantRenderCache();
  const rows = wildsNourishmentPlantsForTile(3, 3).slice(0, 3).map((plant) => ({
    plant: {...plant, valid: true, cropDay: 0, harvested: 0, remaining: plant.capacity, head: 'crop:0', nextRegrowthKaiUPulse: 1, distance: 5, canGather: false},
    groundY: plant.position.y
  }));
  assert.ok(rows.length >= 2);
  const unchanged = new Set<string>();
  const first = retain(rows, unchanged);
  assert.equal(unchanged.size, 0);
  const reverse = [...rows].reverse();
  assert.equal(retain(reverse, unchanged), first);
  assert.equal(unchanged.size, rows.length);
  const last = reverse[0]!;
  const picked = {...last, plant: {...last.plant, remaining: last.plant.remaining - 1}};
  const next = retain([picked, ...reverse.slice(1)], unchanged);
  assert.notEqual(next, first);
  assert.deepEqual(unchanged, new Set(reverse.slice(1).map(row => row.plant.sourceId)));
  assert.notEqual(retain([picked, picked, ...reverse.slice(2)], unchanged), next);
  assert.equal(unchanged.size, 0);
  retain(rows, unchanged);
  assert.equal(unchanged.size, 0);
});

test('a changing plant neighborhood moves only departing slots and keeps fruit picking aligned', () => {
  const mesh = new THREE.InstancedMesh(undefined, undefined, 6);
  const ids = ['removed','b','removed','d','e','gone'];
  const radii = ids.map((_, i) => (i+1)/10);
  const batch = { mesh, count: 6, picks: ids.map(sourceId => ({kind:'plant', plant:{sourceId}})),
    tones: ids.map((_, i) => String(i)), colorsChanged:false };
  for (let i=0; i<6; i++) {
    mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i,0,0));
    mesh.setColorAt(i, new THREE.Color(i,1,1));
  }
  const keep = new Set(['b','d','e']);
  assert.equal(visuals.compactWildsPlantBatch(batch, keep, radii),3);
  assert.deepEqual(radii,[.5,.2,.4]);
  assert.deepEqual(batch.picks.slice(0,3).map(p=>p.plant.sourceId),['e','b','d']);
  assert.deepEqual(batch.tones.slice(0,3),['4','1','3']);
  assert.deepEqual(mesh.instanceMatrix.updateRanges,[{start:0,count:16},{start:32,count:16}]);
  for (const [i,source] of [4,1,3].entries()) {
    assert.equal(mesh.instanceMatrix.array[i*16+12], source);
    assert.equal(mesh.instanceColor!.array[i*3], source);
  }
  const version = mesh.instanceMatrix.version;
  visuals.compactWildsPlantBatch(batch, keep, radii);
  assert.equal(mesh.instanceMatrix.version, version);
  assert.equal(batch.colorsChanged,false);
  for(let i=0;i<200;i++) visuals.markWildsPlantRange(mesh.instanceMatrix,16*(i%6),16);
  assert.ok(mesh.instanceMatrix.updateRanges.length<=8);
  for(let i=0;i<96;i++) assert.ok(mesh.instanceMatrix.updateRanges.some(r=>r.start<=i && i<r.start+r.count));
  mesh.dispose();
});

test("the cleared tree at the climbing summit has no fruit, pick or timber marker", async () => {
  const { admitWildsDiscoveryPhysicalNeighborhood } = await import('../src/features/play/wilds-discovery-sites');
  const { prepareWildsSiteRuntime } = await import('../src/features/play/wilds-site-runtime');
  const { projectWildsNourishmentPlants } = await import('../src/features/play/wilds-nourishment');
  const { wildsResourceCleared } = await import('../src/features/play/wilds-resource-placements');
  const { filterWildsBuildScenery, wildsBuildSceneryClearedAt } = await import('../src/features/play/wilds-build-scenery');
  const physical = admitWildsDiscoveryPhysicalNeighborhood(54,-361);
  const site = prepareWildsSiteRuntime(physical);
  const player = {x:6952,z:-46124};
  const kaiUPulse = 10000001;
  const plants = projectWildsNourishmentPlants({player,radius:28,kaiUPulse});
  const placement = visuals.createWildsNourishmentPlantPlacement();
  const clear = physical.sceneryClearance!;
  let hidden = 0, visible = 0;
  for (const plant of plants) {
    if (plant.kind !== "fruit-tree") continue;
    const {x,z} = plant.position;
    const tx=Math.floor(x/12), tz=Math.floor(z/12);
    const parent = wildsTerrainObstaclesForTile(tx,tz).find(tree => tree.id===plant.terrainTreeId)!;
    const removed = filterWildsBuildScenery([parent],clear).length===0;
    const row = placement(plant,kaiUPulse,undefined,site);
    assert.equal(visuals.wildsPlantCleared(plant,clear),removed);
    assert.equal(wildsResourceCleared(projectWildsResourceSourceForObstacle(parent),clear),removed);
    assert.equal(Boolean(row.tree),!removed);
    if (removed) {
      hidden++;
      assert.equal(visuals.projectWildsNourishmentPick(row,player),null);
    } else {
      visible++;
      assert.equal(projectWildsFruitAttachments(plant,row.tree!,plant.remaining).length,plant.remaining);
      assert.equal(placement(plant,kaiUPulse,undefined,site,{x:tx+3,z:tz}).tree,undefined);
      assert.equal(placement(plant,kaiUPulse,undefined,site,{x:tx+2,z:tz}).tree,row.tree);
    }
    if (plant.distance < 1) {
      assert.equal(plant.remaining,3);
      assert.equal(wildsBuildSceneryClearedAt(clear,x,z,.7),false);
      assert.ok(removed);
      const intact = prepareWildsSiteRuntime({...physical,sceneryClearance:[]});
      assert.ok(placement(plant,kaiUPulse,undefined,intact).tree);
      assert.equal(placement(plant,kaiUPulse,undefined,site).tree,undefined);
    }
  }
  assert.ok(plants.some(p=>p.kind==='fruit-tree'&&p.distance<1));
  assert.ok(hidden>0 && visible>0);
});

test("apple touch padding grows around the fruit and leaves the center of the trunk for timber", () => {
  let expanded = 0;
  for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) {
    for (const plant of wildsNourishmentPlantsForTile(x,z).filter(p=>p.kind==="fruit-tree")) {
      const tree = projectWildsObstaclePlacement(wildsTerrainObstaclesForTile(x,z).find(o=>o.id===plant.terrainTreeId)!);
      for (const fruit of projectWildsFruitAttachments(plant,tree,plant.capacity)) {
        const distance = Math.hypot(fruit.localX,fruit.localZ);
        const before = Math.min(.24,Math.max(fruit.radius,distance-tree.scale*.3));
        assert.ok(fruit.touchRadius>=before && fruit.touchRadius<=.32);
        assert.ok(fruit.touchRadius < distance);
        if (fruit.touchRadius > before) expanded++;
      }
    }
  }
  assert.ok(expanded>10);
});

import assert from "node:assert/strict";
import {test} from "node:test";
import {createWildsCaveBatch,createWildsCaveMouth,naturalWildsCaveWalls} from "../src/features/play/wilds-cave-geometry";
test("cave batch preserves exact physical bounds with one geometry and finite texture coordinates",()=>{
  const boxes=Array.from({length:90},(_,i)=>({center:{x:i*.5,y:-4,z:20},halfExtents:{x:.25,y:.08,z:1.5}}));
  const {geometry,origin}=createWildsCaveBatch(boxes,"floor");
  geometry.computeBoundingBox();
  assert.equal(geometry.groups.length,0,"no separate material draw groups");
  assert.equal(geometry.boundingBox!.min.x+origin.x,-.25);
  assert.equal(geometry.boundingBox!.max.x+origin.x,44.75);
  assert.ok([...geometry.getAttribute("uv").array].every(Number.isFinite));
  geometry.dispose();
});
test("natural cave walls leave overlapping chamber connections open",()=>{
  const floors=[{center:{x:0,y:0,z:0},halfExtents:{x:3,y:.1,z:3}},{center:{x:5,y:0,z:0},halfExtents:{x:3,y:.1,z:3}}];
  const walls=naturalWildsCaveWalls(floors,[]);
  assert.ok(walls.length>0);
  assert.ok(!walls.some(w=>w.center.x>1.5&&w.center.x<3.5&&Math.abs(w.center.z)<2.5),"connection remains clear");
});

test("natural mouths have a recessed dark center, irregular grounded rim and stable silhouette",async()=>{
  const {Mesh,MeshBasicMaterial,Raycaster,Vector3}=await import("three");
  const a=createWildsCaveMouth("site:123abc"),b=createWildsCaveMouth("site:123abc"),c=createWildsCaveMouth("site:808aff");
  const points=a.getAttribute("position").array;
  assert.deepEqual(points,b.getAttribute("position").array);
  assert.notDeepEqual(points,c.getAttribute("position").array);
  a.computeBoundingBox();
  assert.ok(a.boundingBox!.min.y< -1.5);
  const mesh=new Mesh(a,new MeshBasicMaterial());
  for(const x of [-.4,.05,.4]){
    const ray=new Raycaster(new Vector3(x,0,3),new Vector3(0,0,-1));
    const [hit]=ray.intersectObject(mesh);
    assert.ok(hit && hit.point.z<-.2);
    assert.ok(a.getAttribute("color").getX(hit.face!.a)<.01);
  }
  mesh.material.dispose();a.dispose();b.dispose();c.dispose();
});

test("overlapping chamber and passage floors form one walkable skin at the camera and feet", async () => {
  const { Mesh, MeshBasicMaterial, Raycaster, Vector3 } = await import("three");
  const { caveFloor, isCaveGround } = await import("../src/features/play/wilds-cave-floor");
  const { createCaveGroundGeometry } = await import("../src/features/play/wilds-cave-geometry");
  const { admitWildsDiscoveryPhysicalNeighborhood, writeWildsSitePhysicalSample } = await import("../src/features/play/wilds-discovery-sites");
  const { prepareWildsSiteRuntime, writeWildsSiteRuntimeCamera, writeWildsSiteRuntimeMovement } = await import("../src/features/play/wilds-site-runtime");
  const physical = admitWildsDiscoveryPhysicalNeighborhood(3, 2);
  const runtime = prepareWildsSiteRuntime(physical);
  const space = physical.surfaces.find(s => s.id.endsWith(":interior-floor:3"))!.spaceId;
  const floor = caveFloor(physical, space)!;
  assert.equal(caveFloor(physical, space), floor);
  const { geometry, origin } = createCaveGroundGeometry(floor);
  const mesh = new Mesh(geometry, new MeshBasicMaterial());
  const ray = new Raycaster();
  const down = new Vector3(0, -1, 0);
  const camera = { floorY: 0, ceilingY: 0, flooded: false, waterSurfaceY: NaN };
  const move = { x: 0, z: 0, floorY: 0, ceilingY: 0, surfaceId: null, flooded: false, blocked: false, blockedByClimb: false };
  const surfaces = physical.surfaces.filter(s => s.spaceId === space && isCaveGround(s));
  let samples = 0;
  for (const a of surfaces) for (const b of surfaces) {
    if (Math.abs(a.center.y - b.center.y) < .2) continue;
    const loX = Math.max(a.center.x-a.halfExtents.x, b.center.x-b.halfExtents.x);
    const hiX = Math.min(a.center.x+a.halfExtents.x, b.center.x+b.halfExtents.x);
    const loZ = Math.max(a.center.z-a.halfExtents.z, b.center.z-b.halfExtents.z);
    const hiZ = Math.min(a.center.z+a.halfExtents.z, b.center.z+b.halfExtents.z);
    if (hiX-loX < .1 || hiZ-loZ < .1) continue;
    const x = loX + (hiX-loX)*.38, z = loZ + (hiZ-loZ)*.62;
    writeWildsSiteRuntimeMovement(move, runtime, space, x, a.center.y, z, x, z, .38);
    writeWildsSiteRuntimeCamera(camera, runtime, space, move.x, b.center.y, move.z);
    ray.set(new Vector3(move.x-origin.x, 10, move.z-origin.z), down);
    const hits = ray.intersectObject(mesh);
    assert.ok(hits.length);
    for (const hit of hits) assert.ok(Math.abs(hit.point.y + origin.y - move.floorY) < .001);
    assert.ok(Math.abs(camera.floorY - move.floorY) < .001);
    const sample = writeWildsSitePhysicalSample({ ...camera, surfaceId: null }, physical, space, move.x, move.floorY, move.z);
    assert.ok(sample.surfaceId);
    assert.ok(Math.abs(sample.floorY - move.floorY) < .001);
    samples++;
  }
  assert.ok(samples > 3);
  mesh.material.dispose();
  geometry.dispose();
});

test("a cave corner leaves room for the camera and lets a restored player back out", async () => {
  const { admitWildsDiscoveryPhysicalNeighborhood } = await import("../src/features/play/wilds-discovery-sites");
  const { prepareWildsSiteRuntime, writeWildsInteriorCameraPosition, writeWildsSiteRuntimeMovement } = await import("../src/features/play/wilds-site-runtime");
  const physical = admitWildsDiscoveryPhysicalNeighborhood(3, 2);
  const runtime = prepareWildsSiteRuntime(physical);
  const space = physical.surfaces.find(s => s.id.endsWith(":interior-floor:3"))!.spaceId;
  const room = physical.surfaces.find(s => s.spaceId === space && s.id.endsWith(":interior-floor:0"))!;
  const edgeX = room.center.x + room.halfExtents.x, edgeZ = room.center.z + room.halfExtents.z;
  const move = { x: 0, z: 0, floorY: 0, ceilingY: 0, surfaceId: null, flooded: false, blocked: false, blockedByClimb: false };
  const x = 362.218674, z = 169.293814, y = -3.057651;
  writeWildsSiteRuntimeMovement(move, runtime, space, x-.42, y, z-.42, x, z, .38);
  assert.ok(edgeX - move.x >= .38 && edgeZ - move.z >= .38);
  const eye = writeWildsInteriorCameraPosition({ x:-2, y:1.8, z:-2 }, runtime, space,
    { x:move.x, y:move.floorY, z:move.z }, 1);
  assert.ok(Math.hypot(eye.x, eye.z) > 1);
  writeWildsSiteRuntimeMovement(move, runtime, space, x, y, z, x-.1, z-.1, .38);
  assert.ok(move.x < x && move.z < z);
});

test("in a tight corner only the walking camera lifts below the roof", async () => {
  const { admitWildsDiscoveryPhysicalNeighborhood } = await import("../src/features/play/wilds-discovery-sites");
  const { prepareWildsSiteRuntime, writeWildsInteriorCameraPosition } = await import("../src/features/play/wilds-site-runtime");
  const physical = admitWildsDiscoveryPhysicalNeighborhood(3, 2);
  const runtime = prepareWildsSiteRuntime(physical);
  const space = physical.surfaces.find(s => s.id.endsWith(":interior-floor:3"))!.spaceId;
  const player = { x:370.61268, y:-3.671971, z:169.303467 };
  const desired = { x:-2.864495, y:2.35, z:3.273709 };
  const aim = writeWildsInteriorCameraPosition({ ...desired }, runtime, space, player, .9);
  const eye = writeWildsInteriorCameraPosition({ ...desired }, runtime, space, player, .9, true);
  assert.ok(aim.y < 1.1 && eye.y > 2.8);
  assert.equal(eye.x, aim.x);
  assert.equal(eye.z, aim.z);
  const lowRoof = { ...physical, ceilings: physical.ceilings.map(c => ({
    ...c, center: { ...c.center, y: player.y + 2.4 + c.halfExtents.y }
  })) };
  const low = writeWildsInteriorCameraPosition({ ...desired }, prepareWildsSiteRuntime(lowRoof), space, player, .9, true);
  assert.ok(low.y > 2 && low.y < 2.4);
});

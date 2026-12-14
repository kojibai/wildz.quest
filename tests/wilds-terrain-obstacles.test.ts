import assert from "node:assert/strict";
import { test } from "node:test";
import { WILDS_FLAGSHIP_LANDMARKS } from "../src/features/play/wilds-landmarks";
import { distanceToWildsMajorRoute, WILDS_TERRAIN_TILE_SIZE } from "../src/features/play/wilds-terrain-authority";
import { WILDS_MAJOR_ROUTES } from "../src/features/play/wilds-world-geography";
import {
  buildWildsObstacleIndex,
  clearWildsTerrainObstacleCache,
  projectWildsObstaclePlacement,
  queryWildsObstacles,
  wildsTerrainObstacleCacheDiagnostics,
  wildsTerrainObstaclesForTile,
  type WildsTerrainObstacle
} from "../src/features/play/wilds-terrain-obstacles";

test("canonical obstacle tiles reuse immutable records and evict at a fixed bound", () => {
  clearWildsTerrainObstacleCache();
  const first = wildsTerrainObstaclesForTile(-20, -20);
  assert.ok(first.length > 0);
  assert.equal(wildsTerrainObstaclesForTile(-20.8, -20.2), first);
  assert.ok(Object.isFrozen(first));
  assert.ok(Object.isFrozen(first[0]));
  assert.ok(Object.isFrozen(first[0]!.position));
  assert.ok(Object.isFrozen(first[0]!.shape));
  assert.throws(() => { first[0]!.position.x = 999; }, TypeError);
  assert.equal(wildsTerrainObstaclesForTile(-20, -20)[0]!.position.x, first[0]!.position.x);

  const limit = wildsTerrainObstacleCacheDiagnostics().maxEntries;
  for (let index = 1; index <= limit; index += 1) wildsTerrainObstaclesForTile(-20 + index, -20);
  const before = wildsTerrainObstacleCacheDiagnostics();
  assert.equal(before.entries, limit);
  assert.ok(before.hits >= 2);
  const replay = wildsTerrainObstaclesForTile(-20, -20);
  assert.notEqual(replay, first);
  assert.deepEqual(replay, first);
  assert.equal(wildsTerrainObstacleCacheDiagnostics().misses, before.misses + 1);
});

function obstacle(id: string, x: number, z: number, radius: number): WildsTerrainObstacle {
  return {
    id,
    kind: "tree",
    material: "solid",
    position: { x, y: 0, z },
    radius,
    shape: { kind: "cylinder", radius, height: 3 },
    visualScale: 1
  };
}

test("physical obstacles are deterministic stable records", () => {
  const first = [
    ...wildsTerrainObstaclesForTile(20, 20),
    ...wildsTerrainObstaclesForTile(21, 20),
    ...wildsTerrainObstaclesForTile(20, 21)
  ];
  const replay = [
    ...wildsTerrainObstaclesForTile(20, 20),
    ...wildsTerrainObstaclesForTile(21, 20),
    ...wildsTerrainObstaclesForTile(20, 21)
  ];

  assert.ok(first.length > 0);
  assert.deepEqual(first, replay);
  assert.equal(new Set(first.map((candidate) => candidate.id)).size, first.length);
  assert.ok(first.every((candidate) => candidate.material === "solid" || candidate.material === "stepable"));
  assert.ok(first.every((candidate) => candidate.kind === "tree" || candidate.kind === "rock"));
  assert.ok(first.every((candidate) => candidate.id.includes(`:${candidate.kind}:`)));
  assert.ok(first.every((candidate) => Number.isFinite(candidate.visualScale) && candidate.visualScale > 0));
});

test("physical render placements preserve exact obstacle authority", () => {
  const records = wildsTerrainObstaclesForTile(-20, -20);
  assert.ok(records.length > 0);

  for (const record of records) {
    const placement = projectWildsObstaclePlacement(record);
    assert.equal(placement.id, record.id);
    assert.equal(placement.kind, record.kind);
    assert.equal(placement.x, record.position.x);
    assert.equal(placement.z, record.position.z);
    assert.equal(placement.scale, record.visualScale);
  }
});

test("arrival, routes, and landmark aprons contain no generated solid obstacle", () => {
  const routePoints: Array<{ x: number; z: number }> = WILDS_MAJOR_ROUTES.flatMap((route) => route.points.map((point) => ({ ...point })));
  const anchors: Array<{ x: number; z: number }> = [
    { x: 0, z: 0 },
    ...WILDS_FLAGSHIP_LANDMARKS.map((landmark) => landmark.position),
    ...routePoints
  ];
  const tileKeys = new Set<string>();
  for (const anchor of anchors) {
    const centerX = Math.floor(anchor.x / WILDS_TERRAIN_TILE_SIZE);
    const centerZ = Math.floor(anchor.z / WILDS_TERRAIN_TILE_SIZE);
    for (let dz = -1; dz <= 1; dz += 1) for (let dx = -1; dx <= 1; dx += 1) tileKeys.add(`${centerX + dx}:${centerZ + dz}`);
  }
  const obstacles = [...tileKeys].flatMap((key) => {
    const [tileX, tileZ] = key.split(":").map(Number) as [number, number];
    return wildsTerrainObstaclesForTile(tileX, tileZ);
  });

  assert.equal(obstacles.some((candidate) => Math.hypot(candidate.position.x, candidate.position.z) < 15), false);
  assert.equal(obstacles.some((candidate) => distanceToWildsMajorRoute(candidate.position.x, candidate.position.z) < 1.4), false);
  assert.equal(obstacles.some((candidate) => WILDS_FLAGSHIP_LANDMARKS.some((landmark) => (
    Math.hypot(candidate.position.x - landmark.position.x, candidate.position.z - landmark.position.z) < landmark.radius + 4
  ))), false);
});

test("spatial queries return only intersecting records in stable id order", () => {
  const index = buildWildsObstacleIndex([
    obstacle("tree:b", 4, 4, 0.8),
    obstacle("tree:a", 2, 2, 0.5),
    obstacle("tree:outside", 20, 20, 1)
  ]);
  const result = queryWildsObstacles(index, { minX: 1, maxX: 5, minZ: 1, maxZ: 5 });

  assert.deepEqual(result.map((candidate) => candidate.id), ["tree:a", "tree:b"]);
});

test("single-cell movement checks preserve boundary contact, order and last matching duplicate",()=>{
  const rock=(id:string,x:number): WildsTerrainObstacle=>({
    id,kind:"rock",material:"solid",position:{x,y:0,z:4},radius:1,visualScale:1,
    shape:{kind:"cylinder",radius:1,height:2}
  });
  const a=rock("a",2), b=rock("b",6), c=rock("c",7.01);
  const bounds={minX:6,minZ:5,maxX:3,maxZ:3};
  assert.deepEqual(queryWildsObstacles(buildWildsObstacleIndex([c,b,a],8),bounds),[a,b]);
  const last=rock("a",5);
  for(const size of [4,8]){
    assert.deepEqual(queryWildsObstacles(buildWildsObstacleIndex([c,b,a,last],size),bounds),[last,b]);
  }
  assert.deepEqual(queryWildsObstacles({cellSize:8,cells:new Map([["0:0",[b,a]]])},bounds),[a,b]);
});

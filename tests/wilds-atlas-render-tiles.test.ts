import assert from "node:assert/strict";
import { test } from "node:test";
import {
  atlasLocalCoordinate,
  atlasWorldCoordinate,
  buildWildsAtlasRenderTiles,
  clipWildsAtlasRouteSegments,
  wildsAtlasProjectedBounds,
  wildsAtlasProjectedSpan,
  wildsAtlasTileContainsRegion,
  type WildsAtlasRenderTile
} from "../src/features/play/wilds-atlas-render-tiles.js";

function squareNodes(minX: number, maxX: number, minZ: number, maxZ: number) {
  const nodes: Array<{ regionX: number; regionZ: number }> = [];
  for (let z = minZ; z <= maxZ; z += 1) {
    for (let x = minX; x <= maxX; x += 1) nodes.push({ regionX: x, regionZ: z });
  }
  return nodes;
}

function tileContainsRegion(tile: WildsAtlasRenderTile, x: number, z: number) {
  return wildsAtlasTileContainsRegion(tile, x, z);
}

test("render tiles preserve an undiscovered gap between distant atlas extensions", () => {
  const nodes = [
    ...squareNodes(-4, 4, -4, 4),
    ...squareNodes(4, 6, -31, -29)
  ];
  const tiles = buildWildsAtlasRenderTiles(nodes, { maxVertices: 16_384 });
  assert.equal(tiles.some((tile) => tileContainsRegion(tile, 0, -15)), false);
  assert.ok(tiles.reduce((sum, tile) => sum + tile.vertexBudget, 0) <= 16_384);
  assert.deepEqual(tiles.map((tile) => [tile.minRegionX, tile.maxRegionX, tile.minRegionZ, tile.maxRegionZ]), [
    [4, 6, -31, -29],
    [-4, 4, -4, 4]
  ]);
});

test("tiling walks sparse rows instead of the enormous empty bounding rectangle", () => {
  const tiles = buildWildsAtlasRenderTiles([
    { regionX: -10_000_000, regionZ: -10_000_000 },
    { regionX: 10_000_000, regionZ: 10_000_000 }
  ], { maxVertices: 64 });
  assert.equal(tiles.length, 2);
  assert.deepEqual(tiles.map((tile) => [tile.minRegionX, tile.minRegionZ]), [
    [-10_000_000, -10_000_000],
    [10_000_000, 10_000_000]
  ]);
});

test("projected bounds reduce huge sparse node sets without argument spreading", () => {
  const nodes = Array.from({ length: 200_000 }, (_, index) => ({
    regionX: index - 100_000,
    regionZ: index % 2 === 0 ? -20_000_000 : 20_000_000
  }));
  assert.deepEqual(wildsAtlasProjectedBounds(nodes), {
    minX: -100_000,
    maxX: 99_999,
    minZ: -20_000_000,
    maxZ: 20_000_000,
    count: 200_000
  });
});

test("draw and vertex caps batch every discovered cell without ever filling hidden cells", () => {
  const nodes = Array.from({ length: 140 }, (_, index) => ({ regionX: index * 2, regionZ: index * 2 }));
  const tiles = buildWildsAtlasRenderTiles(nodes, { maxTiles: 3, maxVertices: 12 });
  assert.ok(tiles.length <= 3);
  assert.equal(tiles.every((tile) => tile.fallback === "instanced-cells"), true);
  assert.equal(tiles.reduce((sum, tile) => sum + tile.vertexBudget, 0), 12);
  assert.equal(nodes.every((node) => tiles.some((tile) => tileContainsRegion(tile, node.regionX, node.regionZ))), true);
  assert.equal(tiles.some((tile) => tileContainsRegion(tile, 1, 1)), false);
});

test("local and world coordinates round-trip exact region cell edges", () => {
  const centerRegion = 0.5;
  const regionUnit = 1.2;
  assert.equal(atlasLocalCoordinate(0, centerRegion, regionUnit), -0.6);
  assert.equal(atlasLocalCoordinate(48, centerRegion, regionUnit), 0.6);
  assert.equal(atlasWorldCoordinate(-0.6, centerRegion, regionUnit), 0);
  assert.equal(atlasWorldCoordinate(0.6, centerRegion, regionUnit), 48);
});

test("Region and Landmark framing depends on projected view nodes, not distant discovery bounds", () => {
  const distantRegionWindow = squareNodes(10_000, 10_004, -20_000, -19_996);
  const distantLandmarkWindow = squareNodes(10_001, 10_003, -19_999, -19_997);
  assert.equal(wildsAtlasProjectedSpan(distantRegionWindow, 27 / 20), 27 / 4);
  assert.ok(Math.abs(wildsAtlasProjectedSpan(distantLandmarkWindow, 27 / 20) - 81 / 20) < 1e-12);
});

test("DDA route clipping cannot bridge even a one-cell unknown gap", () => {
  const segments = clipWildsAtlasRouteSegments(
    [{ x: -24, z: 24 }, { x: 72, z: 24 }],
    [{ regionX: -1, regionZ: 0 }, { regionX: 1, regionZ: 0 }]
  );
  assert.deepEqual(segments, [
    [{ x: -24, z: 24 }, { x: 0, z: 24 }],
    [{ x: 48, z: 24 }, { x: 72, z: 24 }]
  ]);
  assert.equal(segments.some((segment) => segment[0]!.x < 0 && segment.at(-1)!.x > 48), false);
});

test("DDA clipping stays bounded and fails closed for extreme route spans", () => {
  const segments = clipWildsAtlasRouteSegments(
    [{ x: 24, z: 24 }, { x: 48 * 20_000 + 24, z: 24 }],
    [{ regionX: 0, regionZ: 0 }, { regionX: 20_000, regionZ: 0 }]
  );
  assert.deepEqual(segments, [[{ x: 24, z: 24 }, { x: 48, z: 24 }]]);
});

test("compact range tiles cover billions of cells without expanding them or filling gaps", () => {
  const atlas = { version: 1 as const, rows: [
    { z: 0, ranges: [{ minX: -2_000_000_000, maxX: -2 }, { minX: 2, maxX: 2_000_000_000 }] },
    { z: 1, ranges: [{ minX: -2_000_000_000, maxX: -2 }, { minX: 2, maxX: 2_000_000_000 }] }
  ], siteKeys: [] };
  for (const options of [{ maxVertices: 64, maxTiles: 10 }, { maxVertices: 4, maxTiles: 1 }]) {
    const tiles = buildWildsAtlasRenderTiles(atlas, options);
    assert.ok(tiles.reduce((sum, tile) => sum + tile.vertexBudget, 0) <= options.maxVertices);
    assert.ok(tiles.length <= options.maxTiles);
    for (const x of [-2_000_000_000, -2000, -2, 2, 2000, 2_000_000_000]) for (const z of [0, 1]) {
      assert.ok(tiles.some(tile => tileContainsRegion(tile, x, z)), `missing ${x}:${z}`);
    }
    assert.ok(!tiles.some(tile => tileContainsRegion(tile, 0, 0)));
    assert.ok(!tiles.some(tile => tileContainsRegion(tile, 2, 2)));
  }
});

import { atlasSurface, atlasSurfaceSteps } from "../src/features/play/wilds-atlas-surface";
import { wildsTerrainElevation } from "../src/features/play/wilds-terrain-authority";

test("unequal Moonwater strips share edge vertices and keep undiscovered notches", () => {
  const rows = Array.from({length:120}, (_,i)=>({z:-741+i,ranges:[{minX:130-i%4,maxX:136+i%3}]}));
  const tiles=buildWildsAtlasRenderTiles({version:1,siteKeys:[],rows},{maxVertices:16384,maxTiles:96});
  const mesh=atlasSurface(tiles,135,-740,16384);
  assert.ok(mesh.distant.length);
  assert.ok(mesh.vertices.length+4<=16384);
  const edges=new Map<number,number>();
  for(const index of mesh.indices) edges.set(index,(edges.get(index)??0)+1);
  const seam=mesh.vertices.filter(v=>v.z+mesh.top===-740 && v.x+mesh.left>130 && v.x+mesh.left<137);
  assert.equal(seam.length,mesh.steps*7-1);
  for(const v of seam){
    assert.equal(edges.get(mesh.vertices.indexOf(v)),6);
    assert.equal(v.height,wildsTerrainElevation((v.x+mesh.left)*48,-740*48));
  }
  assert.equal(mesh.ground(129.5*48,-740.5*48),null);
  const at=mesh.ground(6488,-35518)!;
  assert.ok(Number.isFinite(at.height));
  assert.equal(at.height,at.elevation);
});

test("a huge continuous run joins its overview without filling the unvisited world",()=>{
 const tiles=buildWildsAtlasRenderTiles({version:1,siteKeys:[],rows:[{z:0,ranges:[{minX:-10000000,maxX:10000000}]}]},{maxVertices:16384});
 const mesh=atlasSurface(tiles,0,0,16384);
 assert.equal(mesh.distant.length,2);
 assert.ok(mesh.vertices.length<16380);
 assert.ok(mesh.vertices.filter(v=>v.x===0||v.x===25).every(v=>v.height===0));
 assert.equal(mesh.ground(0,49),null);
});

import { atlasOverviewHeights } from "../src/features/play/wilds-atlas-surface";

test("overview shading follows terrain continuously across unequal strips and the Moonwater detail rim",()=>{
  const rows=Array.from({length:750},(_,i)=>({z:i-744,ranges:[{minX:128,maxX:142}]}));
  const grid=atlasSurface(buildWildsAtlasRenderTiles({version:1,siteKeys:[],rows},{maxVertices:16384}),135,-740,16384);
  const overview=atlasOverviewHeights(grid);
  const split=atlasOverviewHeights({...grid,distant:grid.distant.flatMap(c => c.spanX===1 ? [c] :
    [{...c,spanX:1},{...c,regionX:c.regionX+1,spanX:c.spanX-1}])});
  assert.deepEqual(overview.data,split.data);
  assert.equal(overview.data.byteLength,65*65*7);
  for (let dx=-6;dx<=6;dx+=.5) {
    const z=grid.focusZ+12.5;
    const y=wildsTerrainElevation((grid.focusX+dx)*48,z*48);
    assert.ok(Math.abs(overview.rimElevation(dx,12.5,0)-y)<.071);
  }
  assert.equal(overview.rimElevation(1,2,3),3);
});

test("a long northbound route samples the same ground interval east and north at every distance",()=>{
  const rows=[{z:0,ranges:[{minX:-5,maxX:5}]}];
  const grid=atlasSurface(buildWildsAtlasRenderTiles({version:1,siteKeys:[],rows},{maxVertices:16384}),135,-740,16384);
  const {data,width,levels,growth}=atlasOverviewHeights({...grid,distant:[{regionX:120,regionZ:-1500,spanX:31,spanZ:755}]});
  for(let level=0;level<levels;level++){
    const step=.5*growth**level;
    for(const [dx,dz] of [[0,-26],[1,-26],[0,-27]]){
      const i=(level*width+32+dz)*width+32+dx;
      if (dz*step < -760 || dx*step > 15) continue;
      const elevation=wildsTerrainElevation((grid.focusX+dx*step)*48,(grid.focusZ+dz*step)*48);
      assert.ok(Math.abs(data[i]*36/255-8-elevation)<.071);
    }
  }
});

test("interleaved chart openings keep complete ridges, coastline holes and lighting in their own frame", () => {
  const rows = Array.from({length: 22}, (_,z) => ({z, ranges: z === 6
    ? [{minX: 0, maxX: 5}, {minX: 7, maxX: 20}]
    : [{minX: 0, maxX: 20}]}));
  const tiles = buildWildsAtlasRenderTiles({version: 1, siteKeys: [], rows}, {maxVertices: 16384});
  const hills = new Set<import("../src/features/play/wilds-map-terrain").MapMountainCell>();
  const interrupted = atlasSurfaceSteps(tiles, 0, 0, 16384, undefined, new Set());
  const live = atlasSurfaceSteps(tiles, 10, 10, 16384, undefined, hills);
  let result = live.next();
  for (let i = 0; i < 10; i++) {
    assert.equal(interrupted.next().done, false);
    assert.equal(result.done, false);
    result = live.next();
  }
  while (!result.done) result = live.next();
  const {ground, ...mesh} = result.value;
  const expectedHills = new Set<import("../src/features/play/wilds-map-terrain").MapMountainCell>();
  const {ground: sample, ...reference} = atlasSurface(tiles, 10, 10, 16384, undefined, expectedHills);
  assert.deepEqual(mesh, reference);
  assert.ok(hills.size > 0);
  assert.deepEqual([...hills], [...expectedHills]);
  assert.equal(ground(6.5 * 48, 6.5 * 48), null);
  assert.deepEqual(ground(4.5 * 48, 4.5 * 48), sample(4.5 * 48, 4.5 * 48));
  assert.ok(mesh.vertices.some(v => v.edge === 1 && v.slope > 0));
  assert.ok(mesh.vertices.some(v => v.edge < 1));
});

test("a superseded opening cannot publish a partial surface or overwrite a newer camera", async () => {
  const { mountFrameComponent } = await import("./support/frame-component-harness");
  const resume: (() => void)[] = [];
  const finished: number[] = [];
  let clock = 0;
  const sampler = mountFrameComponent("src/features/play/WildsAtlasCanvas.tsx", ["useAtlasSurface"], {
    ATLAS_MAX_TERRAIN_VERTICES: 16384,
    performance: {now: () => clock += 3},
    yieldWildzForeground: () => new Promise<void>(resolve => resume.push(resolve)),
    *atlasSurfaceSteps(_tiles: unknown, x: number) {
      yield;
      finished.push(x);
      return {focusX: x};
    },
    atlasSurface: () => assert.fail("a cold request must yield")
  });
  const tiles: WildsAtlasRenderTile[] = [];
  assert.equal(sampler.render(tiles, 1, 0), undefined);
  sampler.flushEffects();
  assert.equal(sampler.render(tiles, 2, 0), undefined);
  sampler.flushEffects();
  assert.equal(resume.length, 2);
  resume[1]!();
  await new Promise(resolve => setImmediate(resolve));
  const grid = sampler.render(tiles, 2, 0);
  assert.equal(grid.focusX, 2);
  sampler.flushEffects();
  resume[0]!();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(sampler.render(tiles, 2, 0), grid);
  assert.deepEqual(finished, [2]);
  sampler.unmount();
});

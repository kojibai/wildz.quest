import assert from "node:assert/strict";
import test from "node:test";
import { buildWildsAtlasRenderTiles } from "../src/features/play/wilds-atlas-render-tiles";
import { atlasSurface } from "../src/features/play/wilds-atlas-surface";
import { atlasScenery } from "../src/features/play/wilds-atlas-scenery";
import { wildsTerrainObstaclesForTile } from "../src/features/play/wilds-terrain-obstacles";
import { WILDS_TERRAIN_TILE_SIZE as TILE } from "../src/features/play/wilds-terrain-authority";
import { wildsExplorationContainsWorld } from "../src/features/play/wilds-exploration-atlas";

test("atlas trees and rocks are the same physical objects as the field and respect cleared ground",()=>{
  const atlas = {version:1 as const,siteKeys:[],rows:[{z:-803,ranges:[{minX:124,maxX:125}]}]};
  const tiles=buildWildsAtlasRenderTiles(atlas,{maxVertices:16384});
  const surface=atlasSurface(tiles,124,-803,16384);
  const objects=atlasScenery(surface,5981,-38515,384);
  assert.ok(objects.some(o=>o.kind==="tree"));
  assert.ok(objects.some(o=>o.kind==="rock"));
  assert.equal(new Set(objects.map(o=>o.id)).size,objects.length);
  for(const object of objects) {
    const {x,z}=object.position;
    assert.ok(wildsExplorationContainsWorld(atlas,{x,z}));
    assert.ok(wildsTerrainObstaclesForTile(Math.floor(x/TILE),Math.floor(z/TILE)).includes(object));
  }
  assert.deepEqual(atlasScenery(surface,5981,-38515,3),objects.slice(0,3));
  const first=objects[0]!;
  const cleared=atlasScenery(surface,5981,-38515,384,[{center:first.position,halfExtents:{x:1,z:1},yaw:0}]);
  assert.ok(!cleared.some(o=>o.id===first.id));
  assert.ok(cleared.length>0);
  assert.deepEqual(atlasScenery(surface,0,0,128),[]);
  const detail=atlasScenery(surface,5981,-38515,384,[],[{regionX:124,regionZ:-803}]);
  assert.deepEqual(detail,objects.filter(o=>Math.floor(o.position.x/48)===124));
  assert.deepEqual(atlasScenery(surface,5981,-38515,384,[],[]),[]);
});

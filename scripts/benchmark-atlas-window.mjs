// Run after pnpm test. CPU mesh construction only, without GPU or browser time.
import assert from "node:assert/strict";
import { atlasSurface, atlasOverview } from "../.test-build/src/features/play/wilds-atlas-surface.js";
import { buildWildsAtlasRenderTiles } from "../.test-build/src/features/play/wilds-atlas-render-tiles.js";

for (const span of [12, 20_000_000]) {
  const rows = Array.from({length:25}, (_,i) => ({z:i-12,ranges:[{minX:-span,maxX:span}]}));
  const tiles = buildWildsAtlasRenderTiles({version:1,siteKeys:[],rows},
    {maxVertices:16384,maxTiles:96,maxSegmentsPerAxis:1});
  const samples = [];
  let vertices, overview;
  for (let i=0; i<42; i++) {
    const start = performance.now();
    const grid = atlasSurface(tiles,0,0,16384);
    const bands = atlasOverview(grid.distant,0,0);
    samples.push(performance.now()-start);
    vertices = grid.vertices.length;
    overview = bands.length;
    assert.ok(vertices + (overview ? 4 : 0) <= 16384);
    assert.ok(overview <= grid.distant.length + 384);
    assert.equal(bands.reduce((sum, cell) => sum + cell.spanX*cell.spanZ, 0), (span-12)*2*25);
  }
  const sorted = samples.slice(2).sort((a,b)=>a-b);
  console.log({representedCells: (2*span+1)*25, vertices, overview,
    firstMs:samples[0], medianMs:(sorted[19]+sorted[20])/2, p95Ms:sorted[37]});
}

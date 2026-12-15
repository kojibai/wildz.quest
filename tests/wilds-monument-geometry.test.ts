import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { projectWildsDiscoverySiteVisuals } from "../src/features/play/wilds-discovery-site-visuals";
import { wildsTerrainElevation } from "../src/features/play/wilds-terrain-authority";
import { admitWildsDiscoveryPhysicalNeighborhood, wildsDiscoverySitesForRegion } from "../src/features/play/wilds-discovery-sites";
import { projectWildsMonuments, projectWildsWaterfallChute, type WildsMonumentSite } from "../src/features/play/wilds-discovery-monuments";
import { createWildsMonumentBatches, createWildsWaterfallBatches } from "../src/features/play/wilds-monument-geometry";

const ruins: WildsMonumentSite[] = Array.from({ length: 64 }, (_, index) => ({ key: `wildz.site.v1:${index % 8}:${Math.floor(index / 8)}:3:0123456789abcdef`, regionX: index % 8, regionZ: Math.floor(index / 8), slot: 3, family: "ruin", entrance: { x: index % 8 * 128 + 96, y: 2, z: Math.floor(index / 8) * 128 + 96, radius: 2.2, layer: "ground" } }));
function triangles(batches: ReturnType<typeof createWildsMonumentBatches>) { return batches.reduce((sum, batch) => sum + batch.geometry.getAttribute("position").count / 3, 0); }
function dispose(batches: ReturnType<typeof createWildsMonumentBatches>) { for (const batch of batches) batch.geometry.dispose(); }

describe("Batched discovery graphics", () => {
  it("keeps each seeded monument within three draws and a bounded triangle budget", () => {
    for (const monument of projectWildsMonuments(ruins)) {
      const batches = createWildsMonumentBatches(monument, "medium");
      assert.ok(batches.length <= 3);
      assert.ok(triangles(batches) <= 700);
      for (const batch of batches) {
        assert.ok(batch.geometry.getAttribute("color"));
        assert.ok(batch.geometry.boundingSphere);
        assert.ok([...batch.geometry.getAttribute("position").array].every(Number.isFinite));
      }
      const low = createWildsMonumentBatches(monument, "low");
      assert.ok(triangles(low) <= triangles(batches));
      dispose(batches); dispose(low);
    }
  });
  it("builds falling sheets, pool froth and rock strata in two draws on every quality tier", () => {
    const site = Array.from({ length: 30 }, (_, index) => wildsDiscoverySitesForRegion(index, -index)).flat().find(site => site.waterfall && site.mountain?.scaleClass === "massif")!;
    const chute = projectWildsWaterfallChute(site)!;
    const physical = admitWildsDiscoveryPhysicalNeighborhood(site.regionX,site.regionZ);
    const pool = projectWildsDiscoverySiteVisuals(site,[],physical.waterVolumes.filter(w=>w.siteKey===site.key && w.kind==="pool")).waterSurfaces[0]!;
    for (const tier of ["low", "medium", "high"] as const) {
      const batches = createWildsWaterfallBatches(chute, site.entrance, tier, pool);
      assert.equal(batches.length, 2);
      assert.ok(triangles(batches) <= 80, "waterfall kit must fit the former two-cylinder triangle count");
      const water = batches.find(batch => batch.material === "water")!;
      const modes = [...water.geometry.getAttribute("flowKind").array];
      assert.ok(modes.includes(0) && modes.includes(1));
      water.geometry.computeBoundingBox();
      assert.ok(Math.abs(water.geometry.boundingBox!.max.y - (chute.source.y - site.entrance.y)) < .01);
      assert.ok(water.geometry.boundingBox!.min.y <= chute.pool.y - site.entrance.y + 1);
      dispose(batches);
    }
  });
  it("lands on the physical pool and joins a unique grounded stream across quality tiers", () => {
    const outlines = new Set<string>();
    let count = 0;
    for (let region = -12; region <= 12; region++) {
      const physical = admitWildsDiscoveryPhysicalNeighborhood(region, 0);
      const site = physical.sites.find(s => s.regionX===region && s.regionZ===0 && s.waterfall);
      if (!site) continue;
      count++;
      const chute = projectWildsWaterfallChute(site)!;
      const waters = physical.waterVolumes.filter(w=>w.siteKey===site.key && w.kind==="pool");
      const pool = projectWildsDiscoverySiteVisuals(site,[],waters).waterSurfaces[0]!;
      const batches = createWildsWaterfallBatches(chute,site.entrance,"low",pool);
      const high = createWildsWaterfallBatches(chute,site.entrance,"high",pool);
      assert.ok(triangles(high)<=80);
      const mesh = batches.find(b=>b.material==="water")!.geometry;
      const pos = mesh.getAttribute("position"), mode = mesh.getAttribute("flowKind"), uv = mesh.getAttribute("uv");
      assert.deepEqual(pos.array,high.find(b=>b.material==="water")!.geometry.getAttribute("position").array);
      const points = (kind:number) => Array.from({length:pos.count},(_,i)=>i).filter(i=>mode.getX(i)===kind)
        .map(i=>({x:pos.getX(i)+site.entrance.x,y:pos.getY(i)+site.entrance.y,z:pos.getZ(i)+site.entrance.z,v:uv.getY(i)}));
      const sheet = points(0), foam = points(1), basin = points(2), stream = points(3);
      assert.ok(Math.abs(Math.min(...sheet.map(p=>p.y))-pool.y)<.001);
      assert.equal(foam.length,6);
      assert.ok(foam.every(p=>Math.abs(p.y-pool.y-.018)<.001));
      assert.ok(basin.length && basin.every(p=>Math.abs(p.y-pool.y)<.001));
      const outline = JSON.stringify(basin.map(p=>[+(p.x-pool.x).toFixed(3),+(p.z-pool.z).toFixed(3)]));
      assert.ok(!outlines.has(outline));
      outlines.add(outline);
      const stone = batches.find(b=>b.material==="stone")!.geometry.getAttribute("position");
      for(let i=stone.count-42;i<stone.count;i++){
        const x=stone.getX(i)+site.entrance.x, y=stone.getY(i)+site.entrance.y, z=stone.getZ(i)+site.entrance.z;
        if (Math.abs(y-pool.y)<.001) assert.ok(basin.some(p=>p.x===x && p.z===z));
        else assert.ok(y<=wildsTerrainElevation(x,z)+.04);
      }
      assert.ok(stream.length && stream.filter(p=>p.v===0).every(p=>basin.some(b=>b.x===p.x && b.y===p.y && b.z===p.z)));
      assert.ok(stream.filter(p=>p.v>0).every(p=>p.y<pool.y && p.y<=wildsTerrainElevation(p.x,p.z)+.04));
      assert.ok(stream.at(-2)!.y < wildsTerrainElevation(stream.at(-2)!.x,stream.at(-2)!.z));
      dispose(batches); dispose(high);
    }
    assert.ok(count>=6);
  });
  it("changes only prism illumination geometry colors for local puzzle state", () => {
    const monument = projectWildsMonuments(ruins).find(monument => monument.type === "prism")!;
    const initial = createWildsMonumentBatches(monument, "medium");
    const aligned = createWildsMonumentBatches(monument, "medium", { id: monument.id, lights: [0, 1, 2], aligned: true });
    const initialLight = initial.find(batch => batch.material === "light")!.geometry;
    const alignedLight = aligned.find(batch => batch.material === "light")!.geometry;
    assert.deepEqual(initialLight.getAttribute("position").array, alignedLight.getAttribute("position").array);
    assert.notDeepEqual(initialLight.getAttribute("color").array, alignedLight.getAttribute("color").array);
    dispose(initial); dispose(aligned);
  });
});

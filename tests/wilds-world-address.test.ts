import assert from "node:assert/strict";
import test from "node:test";
import { compareWorldAddresses, readWorldAddress, shiftWorldAddress, worldAddress, worldOffset, numericAxis } from "../src/features/play/wilds-world-address";
import { roomKeyForPosition, validatePresenceMove } from "../src/features/play/multiplayer-core";
import { applyWildsInput, initialPlayState, restorePlayState, serializePlayState } from "../src/features/play/game-state";
import { wildsExplorationContainsWorld } from "../src/features/play/wilds-exploration-atlas";
import { addressedTerrainWindow } from "../src/features/play/wilds-addressed-terrain";
import { sampleWildsTerrainShape } from "../src/features/play/wilds-terrain-authority";
import { NUMERIC_SPAN } from "../src/features/play/wilds-world-address";
import { atlasOverview, atlasSurface } from "../src/features/play/wilds-atlas-surface";
import { buildWildsAtlasRenderTiles } from "../src/features/play/wilds-atlas-render-tiles";

test("signed cell carry is reversible, even beyond numeric and 64-bit coordinates", () => {
  const delta = 24_000_000n * 10n ** 300n;
  const start = shiftWorldAddress(worldAddress(0,0), delta, -delta);
  const next = shiftWorldAddress(start, -1n, 24_000_001n);
  assert.equal(next.regionX, "9".repeat(300));
  assert.equal(next.localX, 23_999_999);
  assert.equal(next.localZ, 1);
  assert.equal(compareWorldAddresses(start,next), 1);
  assert.deepEqual(readWorldAddress(JSON.parse(JSON.stringify(next))),next);
  assert.deepEqual(shiftWorldAddress(next,1n,-24_000_001n),start);
  assert.equal(worldOffset(start,worldAddress(0,0),96),null);
  assert.deepEqual(worldOffset(next,start,96),{x:-.000001,z:24.000001});
  for (const regionZ of ["-0","01","1e4"," 1","+2","1.2",1,"1".repeat(8193)]) {
    assert.equal(readWorldAddress({...start,regionZ}),null);
  }
  for (const localX of [-1,-0,1.2,24_000_000,Infinity]) assert.equal(readWorldAddress({...start,localX}),null);
});

test("far field crossing survives cold restore with held cards and sparse exploration", () => {
  const at = "2026-12-15T00:00:00Z";
  for (const x of [1_000_001, -1_000_001, 500_000_048, -500_000_048, 1_500_000_000]) {
    const state = {...initialPlayState,player:{x,z:-x}};
    const moved = applyWildsInput(state,{type:"move-vector",x:1,z:-1});
    const restored = restorePlayState(serializePlayState(moved));
    assert.deepEqual(restored.player,moved.player);
    assert.ok(wildsExplorationContainsWorld(restored.explorationAtlas,restored.player));
    assert.ok(restored.explorationAtlas.rows.length < 20);
    assert.deepEqual(restored.inventory.map(c=>c.id),state.inventory.map(c=>c.id));
    assert.ok(validatePresenceMove({...state.player,at},{...restored.player,at}).ok);
    assert.equal(validatePresenceMove({...state.player,at},{x:x+500,z:-x,at}).ok,false);
  }
  for(const n of [NaN,Infinity,-Infinity,1e30,"7",null]) assert.equal(numericAxis(n),false);
});


test("terrain keeps known places and joins across distant exact address windows", () => {
  for (const x of [0, 6488, NUMERIC_SPAN - 240, -NUMERIC_SPAN + 240]) {
    const at = worldAddress(x, -35518);
    assert.deepEqual(addressedTerrainWindow(at).shape(12, -5), sampleWildsTerrainShape(x + 12, -35523));
  }
  const delta = 10n ** 300n * 24_000_000n;
  const start = shiftWorldAddress(worldAddress(0,0), delta, -delta);
  const first = addressedTerrainWindow(start);
  const next = addressedTerrainWindow(shiftWorldAddress(start, 48_000_000n, -48_000_000n));
  const remote = addressedTerrainWindow(shiftWorldAddress(start, 24_000_000n << 64n, 0n));
  const elevations = [], other = [];
  for (let i = -96; i < 96; i += 3) {
    const here = first.shape(48, i);
    assert.deepEqual(here, next.shape(0, i + 48));
    assert.ok(Number.isFinite(here.elevation));
    elevations.push(here.elevation);
    other.push(remote.shape(48, i).elevation);
  }
  assert.notDeepEqual(elevations, other);
  const tiles = buildWildsAtlasRenderTiles([{regionX:0, regionZ:0}], {maxVertices:16384});
  const grid = atlasSurface(tiles,0,0,16384,start);
  assert.equal(grid.ground(0,0)?.height, first.shape(0,0).elevation);
  assert.throws(() => first.shape(2049,0));
});

test("integer spatial bands agree with Receiz and retain exact steps past numeric precision", async () => {
  const { receizCompositeFibonacciDistancesUpTo } = await import("@receiz/sdk");
  const { worldDistanceBands } = await import("../src/features/play/wilds-world-address");
  const end = 10n ** 300n;
  const safe = [], expected = receizCompositeFibonacciDistancesUpTo(Number.MAX_SAFE_INTEGER);
  let last = 0n, count = 0;
  for (const band of worldDistanceBands(end)) {
    assert.equal(band.start, last);
    if (band.end <= BigInt(Number.MAX_SAFE_INTEGER)) safe.push(Number(band.end));
    last = band.end;
    count++;
  }
  assert.deepEqual(safe, expected);
  assert.equal(last, end);
  assert.ok(count < 1500);
  for (const x of [-48.000001,-48,-24,-.000001,0,47.999999,48]) {
    assert.equal(roomKeyForPosition("platform", worldAddress(x,0)), roomKeyForPosition("platform",{x,z:0}));
  }
  assert.throws(() => worldAddress(.0000001,0), /precision/);
  const at = shiftWorldAddress(worldAddress(47.8,-.01), end*48_000_000n, -end*48_000_000n);
  const step = shiftWorldAddress(at,420_000n,0n);
  assert.equal(roomKeyForPosition("platform",step), `wilds:platform:${end+1n}:${-end-1n}`);
  assert.deepEqual(worldOffset(step,at,1), {x:.42,z:0});
  assert.deepEqual(shiftWorldAddress(step,-420_000n,0n), at);
});

test("overview refinement is bounded and partitions both signs without gaps or overlaps", () => {
  const cells = Array.from({length:200}, (_,i) => ({regionX:-40_000_000,regionZ:i,spanX:40_000_000,spanZ:1}));
  const parts = atlasOverview(cells,0,0);
  assert.ok(parts.length > cells.length && parts.length <= cells.length+384);
  for (const cell of cells) {
    const row = parts.filter(p=>p.regionZ === cell.regionZ).sort((a,b)=>a.regionX-b.regionX);
    let x = cell.regionX;
    for (const p of row) {
      assert.equal(p.regionX,x);
      x += p.spanX;
    }
    assert.equal(x,0);
  }
  const vertical = atlasOverview([{regionX:0,regionZ:1,spanX:1,spanZ:144}],0,0);
  assert.deepEqual(vertical.slice(0,5).map(c=>c.spanZ),[1,1,1,2,3]);
  assert.equal(vertical.at(-1)!.regionZ + vertical.at(-1)!.spanZ,145);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { caveBounds,caveFrame,cavePointAt,moveCaveView,surveyed } from "../src/features/play/wilds-cave-view";
import { caveSurvey, inspectCave } from "../src/features/play/wilds-cave-survey";
import { chartWildsCave,readCaveCharts } from "../src/features/play/wilds-exploration-atlas";
import { admitWildsDiscoveryPhysicalNeighborhood } from "../src/features/play/wilds-discovery-sites";
import { prepareWildsSiteRuntime,writeWildsSiteRuntimeCamera } from "../src/features/play/wilds-site-runtime";

test("pinch keeps the same floor point under moving fingers and fit restores the survey",()=>{
  const bounds=caveBounds([0,90].map(z=>({z,ranges:[{minX:-20,maxX:60}]})));
  const fit={x:bounds.x,z:bounds.z,zoom:1};
  const frame=caveFrame(bounds,340,480,fit);
  const anchor=cavePointAt(frame,106,320);
  const zoom=moveCaveView(bounds,frame,3,anchor,120,330);
  const close=caveFrame(bounds,340,480,zoom);
  const after=cavePointAt(close,120,330);
  assert.ok(Math.hypot(after.x-anchor.x,after.z-anchor.z)<1e-8);
  assert.equal(moveCaveView(bounds,close,100,anchor,120,330).zoom,16);
  assert.deepEqual(moveCaveView(bounds,close,.1,anchor,5,400),fit);
});

test("restored cave tracks reveal local pool depth and ceiling only inside the charted walk",()=>{
  const key="wildz.site.v1:2:2:2:8e801dd2b3778568";
  const survey=caveSurvey(key);
  assert.ok(survey);
  const pool=survey.pools[0]!;
  const {x,z}=pool.center,y=pool.source.y;
  const cave=chartWildsCave({version:1,rows:[],siteKeys:[]},key,{x,z});
  const rows=readCaveCharts(JSON.parse(JSON.stringify(cave.caves)))![key]!;
  const camera=writeWildsSiteRuntimeCamera({floorY:0,ceilingY:Infinity,flooded:false,waterSurfaceY:NaN},
    prepareWildsSiteRuntime(admitWildsDiscoveryPhysicalNeighborhood(2,2)),pool.spaceId,x,y,z);
  assert.ok(camera.flooded);
  const detail=inspectCave(survey,rows,{x,z});
  assert.ok(detail);
  assert.equal(detail.floor,camera.floorY);
  assert.equal(detail.headroom,camera.ceilingY-camera.floorY);
  assert.equal(detail.depth,camera.waterSurfaceY-camera.floorY);
  assert.ok(detail.depth>1.35);
  assert.equal(surveyed(rows,{x:x+4,z}),false);
  assert.equal(inspectCave(survey,rows,{x:x+4,z}),undefined);
  assert.equal(inspectCave(undefined,rows,{x,z}),undefined);
});

import assert from "node:assert/strict";
import test from "node:test";
import { deriveKaiKlokMoment } from "../src/features/play/kai-klok-moment";
import { wildsSagaFramework } from "../src/features/play/wilds-saga-content";
import { projectWildsSaga } from "../src/features/play/wilds-saga-director";
import { projectResidentTrainers } from "../src/features/play/wilds-saga-trainers";
import { createTrainerCover, trainerStations, trainerFooting } from "../src/features/play/wilds-trainer-contact";
import { prepareWildsSiteRuntime, wildsSiteRuntimeGroundY } from "../src/features/play/wilds-site-runtime";
import { admitWildsDiscoveryPhysicalNeighborhood } from "../src/features/play/wilds-discovery-sites";
import { resolveWildsGroundMovement } from "../src/features/play/wilds-grounded-movement";
import { WILDS_PLAYER_BODY_RADIUS } from "../src/features/play/wilds-player-body";
import { worldAddress } from "../src/features/play/wilds-world-address";

test("resident stations have one grounded contact body each, outside only, retained across rematches", () => {
  const saga = projectWildsSaga({
    moment: deriveKaiKlokMoment({ occurredAt: "2026-07-16T22:00:00.000Z", authority:"world" }),
    framework: wildsSagaFramework(), memories:[]
  });
  const stations = projectResidentTrainers(saga,7);
  const runtime = prepareWildsSiteRuntime(admitWildsDiscoveryPhysicalNeighborhood(0,0));
  const project = createTrainerCover();
  const base: readonly []=[];
  const outside="wildz.space.outer.v1";
  const cover = project(runtime,base,trainerStations(stations,outside));
  assert.equal(cover.length, Math.min(10,stations.length));
  assert.equal(project(runtime,base,trainerStations(projectResidentTrainers(saga,12),outside)),cover);
  assert.equal(project(runtime,base,trainerStations(stations,"cave")),base);
  for (const [i,body] of cover.entries()) {
    const [x,,z] = stations[i]!.position;
    assert.deepEqual(body.position,{x,z,y:trainerFooting(x,z,wildsSiteRuntimeGroundY(runtime,outside,x,z,Number.NaN))});
  }
  const rebased=trainerStations(stations,outside,worldAddress(150,60));
  assert.ok(Math.abs(rebased[0]!.position[0] - stations[0]!.position[0]+150)<.000001);
  const visitors=trainerStations([{...stations[0]!,position:[0,0,0]}],outside);
  const obstacles=project(runtime,base,visitors);
  const foot=obstacles[0]!.position.y;
  const walk=(height:number)=>resolveWildsGroundMovement({x:-1,z:0},{x:-.4,z:0},{
    capsuleRadius:WILDS_PLAYER_BODY_RADIUS, obstacles, groundElevationAt:()=>height
  });
  assert.ok(walk(foot).position.x <= -2*WILDS_PLAYER_BODY_RADIUS+.00001);
  assert.ok(walk(foot+3).position.x > -2*WILDS_PLAYER_BODY_RADIUS);
});

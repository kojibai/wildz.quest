import assert from "node:assert/strict";
import test from "node:test";
import { createClosestWorldSite, closestWorldSite } from "../src/features/play/wilds-living-world-status";
import { wildsEcologyView, nearbyWildsEcologySites } from "../src/features/play/wilds-nearby-ecology";
import { projectWildsAuthoredDarkness } from "../src/features/play/wilds-night-readability";
import type { WildsWorldEcologyProjection } from "../src/features/play/wilds-world-state";
import { createWildsPresenceMotion, noticeWildsAnimal } from "../src/features/play/wilds-presence-motion";
import { trailWildlifeGaze } from "../src/features/play/companion-presence";
import { createTrailWeather, writeTrailWeather } from "../src/features/play/wilds-fauna-weather";
import { createWildsKaiWeatherSample } from "../src/features/play/wilds-kai-wind";
import { buildWildsObstacleIndex } from "../src/features/play/wilds-terrain-obstacles";

test("moving HUD stays exact at the reuse boundary, on ties and after distant relocation", () => {
  const sites = Array.from({length:10000}, (_,i) => ({position:{x:i%137-68,z:i%53-26}}));
  const nearest = createClosestWorldSite(sites);
  for (const x of [0, .5, 12, 12.0001, 24, 35, 64, 1e6, 1e6+11, -340, 0, -12]) {
    for (const z of [0, .5, .8]) {
      const expected = closestWorldSite(sites,x,z)!;
      const result = nearest(x,z)!;
      assert.equal(result.site, expected.site);
      assert.equal(result.distance, expected.distance);
    }
  }
  assert.equal(createClosestWorldSite([])(4,0),null);
});

test("ecology retains each tie rule and every storm's falloff across phase changes", () => {
  const site = (id:string,x:number,radius=5,familyId="echo-ruin",phase="active") =>
    ({id,position:{x,z:0},radius,familyId,phase} as WildsWorldEcologyProjection);
  const sites = { b:site("b",1), a:site("a",-1), storm:site("storm",-95,90,"stormfront"),
    old:site("old",0,5,"stormfront","historical"),
    ...Object.fromEntries(Array.from({length:300},(_,i)=>["far"+i,site("far"+i,800+i)])) };
  const player = {x:0,z:0};
  const view = wildsEcologyView(sites)!;
  assert.equal(wildsEcologyView(sites),view);
  assert.equal(createClosestWorldSite(view.active)(0,0)?.site,sites.b);
  assert.deepEqual(nearbyWildsEcologySites(sites,player).map(item => item.site.id),["a","b"]);
  assert.ok(view.stormCandidates(player).length < 10);
  const darkness = (ecologySites:readonly WildsWorldEcologyProjection[]) =>
    projectWildsAuthoredDarkness({encounter:{phase:"idle"},player,ecologySites});
  assert.equal(darkness(view.stormCandidates(player)).amount,.34);
  for (const x of [-127,-2,0,5,63,750]) {
    player.x = x;
    assert.deepEqual(darkness(view.stormCandidates(player)), darkness(Object.values(sites)));
  }
  player.x = 0;
  const next = wildsEcologyView({...sites,storm:site("storm",-95,90,"stormfront","expired")})!;
  assert.equal(darkness(next.stormCandidates(player)).amount,0);
  assert.equal(darkness(view.stormCandidates(player)).amount,.34);
});

test("one footfall picks a stable subject and repeated sightings keep the original glance", () => {
  const origin = {x:0,y:0,z:0};
  for (const order of [[3,1,2],[2,1,3]]) {
    const { attention } = createWildsPresenceMotion();
    const see = (x:number,now:number,space="meadow") =>
      noticeWildsAnimal(attention,String(x),"hare",{...origin,x},origin,space,now);
    for (const x of order) see(x,100);
    assert.equal(attention.animalId,"1");
    see(2,200);
    assert.equal(attention.animalId,"1");
    see(1,500);
    assert.equal(attention.startedAt,100);
    assert.equal(attention.atMs,500);
    // A second group alert midway through the original look must not
    // restart it, regardless of which animal the renderer sees first.
    for (const x of order) see(x,1200);
    assert.equal(attention.animalId,"1");
    assert.equal(attention.startedAt,100);
    see(1,2651);
    assert.equal(attention.startedAt,2651);
    see(2,2660,"other");
    assert.equal(attention.animalId,"2");
  }
});

test("a careful companion looks back sooner and a continuous stimulus loses novelty", () => {
  const friend = {curious:true,quiet:false,healing:false,tired:false,confidence:.9};
  const look = (elapsed:number,age:number,quiet=false) => trailWildlifeGaze({...friend,quiet},elapsed,age,2,-2);
  assert.equal(look(0,0),0);
  assert.equal(look(900,30),.85);
  assert.ok(look(900,30,true)<0);
  assert.ok(look(1310,30)<0);
  assert.equal(look(1850,10),0);
  assert.equal(look(1450,1450),0);
});

test("the leader enters shelter on its own step, reuses solids and sheds rain once", () => {
  const cover = buildWildsObstacleIndex([{id:"hut",kind:"structure",material:"solid",position:{x:0,y:3,z:0},
    radius:4,visualScale:1,shape:{kind:"box",halfX:3,halfY:.2,halfZ:3},airbornePolicy:"clearable"}]);
  for (const precipitation of [1,0]) {
    const trail = createTrailWeather();
    const weather = {...createWildsKaiWeatherSample(), precipitation, windX:8, windSpeed:8};
    const step = (x:number,t:number,attention=false) =>
      writeTrailWeather(trail,{x,y:0,z:0},0,weather,cover,t,true,false,attention);
    step(3.4,0);
    const solids = trail.exposure.solids;
    assert.ok(trail.pitch>0 && trail.lean>0);
    assert.equal(trail.exposure.exposure.sheltered,false);
    step(2.5,80);
    assert.equal(trail.exposure.solids,solids);
    assert.equal(trail.exposure.exposure.sheltered,true);
    step(2.5,180,true);
    assert.equal(trail.shake,0);
    step(2.5,410);
    assert.equal(trail.shake!==0,!!precipitation);
    step(2.5,1100);
    assert.equal(trail.shake,0);
    writeTrailWeather(trail,{x:2.5,y:0,z:0},0,weather,undefined,1110,true,false,false);
    assert.equal(trail.exposure.exposure.sheltered,false);
  }
});

test("curiosity lifts the head in gentle snow while fatigue and storms take priority", () => {
  const trail = createTrailWeather();
  const weather = {...createWildsKaiWeatherSample(),snow:true,precipitation:.8};
  const point = Object.freeze({x:0,y:1,z:0});
  writeTrailWeather(trail,point,0,weather,undefined,0,true,false,false);
  assert.ok(trail.pitch<0);
  writeTrailWeather(trail,point,0,weather,undefined,50,true,true,false);
  assert.ok(trail.pitch>0);
  writeTrailWeather(trail,point,0,{...weather,storm:true},undefined,100,true,false,false);
  assert.ok(trail.pitch>0);
});

test("a companion studies the drop, then shares it according to bond and settles",async()=>{
  const {trailOutlook}=await import("../src/features/play/companion-presence");
  const friend={curious:true,quiet:false,healing:false,tired:false,bond:88};
  assert.equal(trailOutlook(friend,400,0,.8),undefined);
  assert.equal(trailOutlook({...friend,tired:true},400,-.7,.8),undefined);
  assert.ok(trailOutlook(friend,950,-.7,.8)!<0);
  assert.ok(trailOutlook(friend,1850,-.7,.8)!>trailOutlook({...friend,bond:10},1850,-.7,.8)!);
  assert.equal(trailOutlook(friend,2650,-.7,.8),undefined);
});

test("a shower draws one glance toward actual shelter and yields immediately to speech", async () => {
  const {shelterGlance}=await import("../src/features/play/wilds-fauna-weather");
  const cover=buildWildsObstacleIndex([{id:"roof",kind:"structure",material:"solid",position:{x:4,y:3,z:0},
    radius:4,visualScale:1,shape:{kind:"box",halfX:2,halfY:.2,halfZ:2},airbornePolicy:"clearable"}]);
  const pose=createTrailWeather(), weather={...createWildsKaiWeatherSample(),windSpeed:4};
  const step=(t:number,speaking=false)=>writeTrailWeather(pose,{x:0,y:0,z:0},0,weather,cover,t,true,false,speaking);
  step(0);
  weather.precipitation=1;
  step(300); step(620); step(980);
  assert.ok(shelterGlance(pose,0,980,90)>shelterGlance(pose,0,980,10));
  step(990,true);
  assert.equal(shelterGlance(pose,0,990,90),0);
  step(1300);
  assert.equal(shelterGlance(pose,0,1500,90),0);
});

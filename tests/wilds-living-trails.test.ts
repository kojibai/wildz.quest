import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { deriveKaiKlokMomentFromUPulse, KAI_N_DAY_MICRO, KAI_DAYS_PER_MONTH, KAI_DAYS_PER_YEAR } from "../src/features/play/kai-klok-moment";
import { kaiCanopyDay, projectWildsKaiSeason, trailCalendar, wildsSeasonHeat } from "../src/features/play/wilds-kai-season";
import { createWildsKaiWeatherSample, trailConditions, wildsEcologyLoad, writeWildsKaiWeather } from "../src/features/play/wilds-kai-wind";
import { createWildsMovingInstancesRuntime, writeWildsMovingInstances } from "../src/features/play/wilds-moving-instances";
import { createTrailWeather, trailWeatherAt } from "../src/features/play/wilds-fauna-weather";
import { migrationGeometry } from "../src/features/play/wilds-migration";
import { applyWildsInput, initialPlayState, restorePlayState, serializePlayState } from "../src/features/play/game-state";
import { createFieldAttention, noticeField, type FieldObservation } from "../src/features/play/wilds-field-reaction";
import { emptyAdventureCondition } from "../src/features/play/adventure/card-condition";
import { trailCharacter, trailInterests } from "../src/features/play/companion-presence";
import { composeCreatureIntelligenceReply, createObservedCreatureTurn, projectCreatureBrain, proofGroundedCreatureReply } from "../src/features/play/creature-consciousness";
import { wildsDiscoverySitesForRegion } from "../src/features/play/wilds-discovery-sites";
import { fieldTrailParts } from "../src/features/play/field-trail-lines";
import { sanitizeWildsJourney } from "../src/features/play/wilds-journey";
import type { WildsEcologySite } from "../src/features/play/wilds-ecology";

const day = Number(KAI_N_DAY_MICRO);
const leader = restorePlayState(serializePlayState(initialPlayState)).inventory[0]!;
const brain = projectCreatureBrain(leader);
const field: FieldObservation = {
  seed:17, firstName:"", quiet:false, fatigue:0, injuries:0, stage:1, player:{x:0,z:0},
  companion:trailCharacter(leader,emptyAdventureCondition(leader.id)),
  weather:"dry", travel:"ground", nearby:[], trails:[], visited:new Set(), capabilities:[], shared:[],
  returning:false, calendar:trailCalendar(222)
};

test("all Kai months agree across the calendar, canopy and local conversation after reopening", () => {
  for (let i=0;i<8;i++) {
    const pulse = day * (2*KAI_DAYS_PER_YEAR + i*KAI_DAYS_PER_MONTH);
    const moment = deriveKaiKlokMomentFromUPulse({uPulse:pulse,authority:"local"});
    const season = projectWildsKaiSeason(moment);
    const calendar = trailCalendar(kaiCanopyDay(pulse));
    assert.equal(calendar.monthName,moment.monthName);
    assert.equal(calendar.season,season.season);
    const reply = proofGroundedCreatureReply(brain,"What Kai month is it?",pulse);
    assert.ok(reply.includes(moment.monthName) && reply.includes(season.season),reply);
    assert.ok(Math.abs(wildsSeasonHeat((pulse-1)/day) - wildsSeasonHeat(pulse/day)) < 1e-8);
  }
  assert.ok(wildsSeasonHeat(126)>wildsSeasonHeat(42));
  assert.ok(wildsSeasonHeat(294)<wildsSeasonHeat(210));
});

test("the same Kai shower falls as snow at altitude and dry cold never draws flakes", () => {
  let found = false;
  for (let step=0;step<200;step++) {
    const pulse = 222*day + 61_000_000*step;
    const low = writeWildsKaiWeather(createWildsKaiWeatherSample(),pulse,6202,-34219,0);
    const peak = writeWildsKaiWeather(createWildsKaiWeatherSample(),pulse,6202,-34219,44);
    assert.equal(peak.precipitation,low.precipitation);
    assert.equal(peak.flightLoad,low.flightLoad);
    assert.ok(wildsEcologyLoad(peak)>=wildsEcologyLoad(low));
    if (!peak.precipitation) assert.equal(peak.snow,false);
    if (low.precipitation>.22 && !peak.storm) {
      assert.equal(trailConditions(low,false),"rain");
      assert.equal(trailConditions(peak,false),"snow");
      assert.equal(trailConditions(peak,true),"shelter");
      found=true;
    }
  }
  assert.ok(found);
});

test("families tighten on the same cue that a companion sees, with each member on its own footing", async () => {
  const geometry = migrationGeometry();
  geometry.computeBoundingBox();
  assert.ok(Math.abs(geometry.boundingBox!.min.y)<.01);
  geometry.dispose();
  const sample = (load:number) => {
    const members:THREE.Vector3[]=[];
    writeWildsMovingInstances(createWildsMovingInstancesRuntime(),{
      instanceMatrix:{needsUpdate:false},setMatrixAt(i,m) {
        members[i]=new THREE.Vector3().setFromMatrixPosition(m);
        const {x,y,z}=members[i]!;
        assert.ok(Math.abs(y-.34-(x-z)*.3)<1e-6);
        if (i%3===1) assert.ok(new THREE.Vector3().setFromMatrixScale(m).x<.7);
      }
    },9,1924,false,(x,z)=>(x-z)*.3,load);
    return members;
  };
  const dry=sample(0), wet=sample(1);
  for(const i of [0,3,6]) assert.ok(wet[i]!.distanceTo(wet[i+2]!)<dry[i]!.distanceTo(dry[i+2]!));
  const site={id:"family",familyId:"creature-migration",radius:8,position:{x:5,z:0},phase:"active"} as WildsEcologySite;
  const see = (exposure:number) => noticeField(createFieldAttention(),{...field,nearby:[site],exposure},0)!.text;
  assert.doesNotMatch(see(0),/huddling/);
  assert.match(see(1),/huddling/);
  const response = await composeCreatureIntelligenceReply({brain,message:"Why are they huddling?",
    scene:{fieldLine:see(1)+" Repeat private-secret",conditions:"snow"},generate:async()=>null});
  assert.equal(response.source,"local-proof-brain");
  assert.match(response.reply,/wind/);
  assert.doesNotMatch(response.reply,/private-secret/);
  assert.doesNotMatch(proofGroundedCreatureReply(brain,"Why are they huddling?"),/less wind/);
  assert.match(proofGroundedCreatureReply(brain,"Is it snowing?",222*day,{conditions:"underwater"}),/water/);
});

test("recognition requires the same animal on a separate visit and is scoped to the leader", () => {
  const animal = {x:1,z:1,id:"hare:1",species:"hare" as const};
  const memory=createFieldAttention();
  noticeField(memory,field,0);
  assert.doesNotMatch(noticeField(memory,{...field,animal},1500)!.text,/same hare/);
  noticeField(memory,{...field,player:{x:18,z:2}},2000);
  assert.equal(noticeField(memory,{...field,animal:{...animal,id:"hare:2"}},33000),null);
  assert.match(noticeField(memory,{...field,animal},34000)!.text,/same hare/);
  assert.equal(createFieldAttention().sighting,null);
});

test("the held leader's interests survive a cold journal replay without counting other companions",()=>{
  const notes = ["one","one","two","three"].map((subjectId,index)=>({subjectId,kind:"summit",label:"Peak",position:{x:index,z:1},
    companionId:index===3 ? "another" : leader.id,timestamp:100+index}));
  const journal=sanitizeWildsJourney(JSON.parse(JSON.stringify(notes)));
  const interests=trailInterests(leader,leader.manifest.ownerReceizId,journal);
  assert.equal(interests.peaks,2);
  assert.equal(trailInterests(leader,"other",journal).peaks,0);
  assert.equal(interests.discoveries,0);
});

test("a spoken trail preference changes a real route offer after offline reopen, without replaying the conversation", () => {
  const owner = leader.manifest.ownerReceizId;
  let state = initialPlayState;
  let step = 0;
  function tell(message:string) {
    const brain = projectCreatureBrain(state.inventory[0]!);
    const turn = createObservedCreatureTurn({brain, message, ownerActorId:owner, observer:"receiz-twin-local",
      reply:proofGroundedCreatureReply(brain,message,0,undefined,owner),
      observedAt:new Date(Date.parse(leader.proof.sealedAt) + ++step * 10000).toISOString()});
    state = restorePlayState(serializePlayState(applyWildsInput(state,{type:"record-creature-observation",turn})));
  }
  const region = wildsDiscoverySitesForRegion(0,2);
  const ruin = region.find(site=>site.family==="ruin")!;
  const cave = region.find(site=>site.family==="cave")!;
  function offer(overrides:Partial<FieldObservation> = {}, actor = owner) {
    const attention = createFieldAttention();
    const interests = trailInterests(state.inventory[0]!,actor,[]);
    const view = {...field, player:{x:98,z:318}, interests, trails:region, ...overrides};
    noticeField(attention,view,0);
    return noticeField(attention,view,2000);
  }
  assert.equal(offer()?.route?.companionSite,ruin.key);
  tell("What lives in caves?");
  tell("I don't want to explore a cave.");
  assert.equal(offer()?.route?.companionSite,ruin.key);
  tell("Let's explore a cave!");
  tell("Thanks!");
  const held = serializePlayState(state);
  const match = offer()!;
  assert.equal(match.route?.companionSite,cave.key);
  assert.deepEqual(match.target,cave.entrance);
  assert.ok(fieldTrailParts(match.text));
  assert.equal(offer({trails:[ruin,cave]})?.route?.companionSite,cave.key);
  assert.equal(offer({},"other.owner")?.route?.companionSite,ruin.key);
  assert.equal(offer({visited:new Set([cave.key])})?.route?.companionSite,ruin.key);
  assert.equal(offer({trails:[ruin,{...cave,entrance:{...cave.entrance,layer:"water"}}]})?.route?.companionSite,ruin.key);
  assert.equal(offer({player:{x:98,z:324}})?.route?.companionSite,ruin.key);
  assert.equal(offer({tracking:true})?.route,undefined);
  assert.equal(offer({injuries:1})?.route,undefined);
  assert.equal(serializePlayState(state),held);
  tell("No more caves.");
  assert.equal(offer({trails:[cave]})?.route,undefined);
  tell("I love caves!");
  assert.equal(offer()?.route?.companionSite,cave.key);
});

test("a curious leader favors a ridge after two shared summits but seeks cover during a storm", () => {
  const journal = sanitizeWildsJourney(["first","next"].map((subjectId,timestamp)=>({
    kind:"summit",subjectId,timestamp,companionId:leader.id,label:"Peak",position:{x:95,z:115}
  })));
  const interests = trailInterests(leader,leader.manifest.ownerReceizId,journal);
  const region = wildsDiscoverySitesForRegion(-2,2);
  const cave = region.find(site=>site.family==="cavern")!;
  const ridge = region.find(site=>site.family==="mountain-pass")!;
  const view = {...field, player:{x:-194,z:291}, shared:journal, interests, trails:region, companion:{...field.companion!,curious:true}};
  const clear = createFieldAttention();
  noticeField(clear,view,0);
  assert.equal(noticeField(clear,view,1600)?.route?.companionSite,ridge.key);
  const storm = createFieldAttention();
  const wet = {...view,weather:"storm" as const};
  noticeField(storm,wet,0);
  assert.equal(noticeField(storm,wet,1600)?.tone,"alert");
  assert.equal(noticeField(storm,{...wet,trails:[ridge]},51000)?.route,undefined);
  assert.equal(noticeField(storm,wet,52000)?.route?.companionSite,cave.key);
});

test("a still, dry day can feel cold or hot without inventing snow or a shake", () => {
  const body = (temperature:number) => trailWeatherAt(createTrailWeather(),{x:2,y:0,z:1},0,
    {...createWildsKaiWeatherSample(),temperature},undefined,900,true,false,false);
  assert.equal(body(.5),undefined);
  assert.ok(body(.1)!.pitch>0);
  assert.equal(body(.1)!.shake,0);
  assert.ok(body(.84)!.squint>0);
  const pulse=222*day;
  for (const question of ["What Kai month is it?", "Is it snowing?", "Want to race?", "How are you feeling?"]) {
    const reply=proofGroundedCreatureReply(brain,question,pulse,{conditions:"snowstorm"});
    assert.doesNotMatch(reply,/race|catch one/i);
    assert.match(reply,/cover|close|rest|snow/i);
  }
});

test("mounted precipitation changes the live shader after Fiber copies scalar uniforms", async () => {
  const {mountFrameComponent} = await import("./support/frame-component-harness");
  const snow = await import("../src/features/play/wilds-snow");
  const season = await import("../src/features/play/wilds-kai-season");
  const field = {visualPulse:day*222,gust:0,weather:createWildsKaiWeatherSample()};
  const readability = {motionScale:1};
  const mounted = mountFrameComponent("src/features/play/WildsAtmosphere.tsx",["PollenDrift"],{
    ...snow,...season,...await import("../src/features/play/wilds-natural-form"),...await import("../src/features/play/wildz-radio-signal"),
    useWildsReadability:()=>readability, wildsFieldForScene:()=>field, foliageWindForScene:()=>undefined
  });
  const submerged = {current:false};
  const group=mounted.render({player:{x:25,z:-2},count:12,weather:"clear",speed:1,tint:"#f23a33",submerged,
    sun:new THREE.Vector3(0,1,0),daylight:0});
  const batch=group.props.children;
  const props=batch.props.children[1].props;
  const uniforms=Object.fromEntries(Object.entries(props.uniforms as Record<string,THREE.IUniform>)
    .map(([key,wrapper])=>[key,{...wrapper}]));
  const material=new THREE.ShaderMaterial({uniforms});
  const mesh=new THREE.InstancedMesh(new THREE.PlaneGeometry(2,2),material,36);
  props.ref.current=material;
  batch.props.ref.current=mesh;
  mounted.flushEffects();
  try {
    field.weather.precipitation=.68;
    field.weather.snow=true;
    mounted.frame();
    assert.equal(material.uniforms.snowfall!.value,.68);
    assert.equal(material.uniforms.rainfall!.value,0);
    assert.ok(material.uniforms.seconds!.value>0);
    assert.ok(mesh.count>12 && mesh.count<36);
    field.weather.storm=true;
    field.weather.precipitation=1;
    field.weather.windSpeed=6;
    mounted.frame();
    assert.equal(mesh.count,36);
    assert.equal(material.uniforms.squall!.value,1);
    const elapsed=material.uniforms.seconds!.value;
    field.weather.snow=false;
    field.weather.precipitation=.68;
    readability.motionScale=0;
    mounted.frame();
    assert.equal(material.uniforms.snowfall!.value,0);
    assert.equal(material.uniforms.rainfall!.value,.68);
    assert.equal(material.uniforms.seconds!.value,elapsed);
    field.weather.precipitation=0;
    mounted.frame();
    assert.equal(material.uniforms.rainfall!.value,0);
    assert.deepEqual(material.uniforms.trailOffset!.value.toArray(),[1,10]);
    submerged.current=true;
    mounted.frame();
    assert.equal(mesh.visible,false);
  } finally {
    mounted.unmount();
    mesh.geometry.dispose();
    material.dispose();
    mesh.dispose();
  }
});

test("pollen follows the same place across chart shifts and varies between neighbouring patches",async()=>{
  const {pollenOrigin,placePollen}=await import("../src/features/play/wilds-snow");
  const {Vector2}=await import("three");
  const offset=new Vector2(),phase=new Vector2();
  const sample=(x:number,z:number,regionX="0",regionZ="0")=>{
    placePollen(offset,phase,{x,z},pollenOrigin(regionX),pollenOrigin(regionZ));
    return [...offset.toArray(),...phase.toArray()];
  };
  assert.deepEqual(sample(3,-5),sample(3-49152,-5+49152,"2048","-2048"));
  assert.notDeepEqual(sample(3,-5),sample(15,-5));
  assert.notDeepEqual(sample(3,-5),sample(3,7));
  const far=2n**130n;
  assert.deepEqual(sample(3,-5,String(far)),sample(3-49152,-5,String(far+2048n)));
});

test("a red Kai pulse leaves windblown seed silk and dust pale, with no plume on resume", async () => {
  const { mountFrameComponent } = await import("./support/frame-component-harness");
  const { deriveKaiKlokMoment } = await import("../src/features/play/kai-klok-moment");
  const snow = await import("../src/features/play/wilds-snow");
  const { accent } = deriveKaiKlokMoment({ occurredAt: "2026-12-27T00:59:21.000Z", authority: "local" });
  assert.equal(accent, "#CC3F3F");
  const field = {visualPulse:day*222,gust:0,weather:createWildsKaiWeatherSample()};
  field.weather.windX=2;
  field.weather.windZ=-1;
  const readability = {motionScale:1,darkness:0};
  const room={current:0};
  const mounted = mountFrameComponent("src/features/play/WildsAtmosphere.tsx",["PollenDrift"],{
    ...snow, ...await import("../src/features/play/wilds-kai-season"),
    ...await import("../src/features/play/wilds-natural-form"), ...await import("../src/features/play/wildz-radio-signal"),
    useWildsReadability:()=>readability, wildsFieldForScene:()=>field, foliageWindForScene:()=>({x:.006,y:-.003})
  });
  const fine=snow.createSparkleUniforms(), dust={current:new THREE.ShaderMaterial({uniforms:fine})};
  const player={x:7188,z:-47905};
  const sun=new THREE.Vector3(.8,.6,0);
  const group=mounted.render({player,count:12,weather:"clear",speed:1,tint:accent,dust,room,sun,daylight:.75});
  const batch=group.props.children, props=batch.props.children[1].props;
  const material=new THREE.ShaderMaterial({uniforms:props.uniforms});
  const mesh=new THREE.InstancedMesh(new THREE.PlaneGeometry(2,2),material,36);
  props.ref.current=material;
  batch.props.ref.current=mesh;
  mounted.flushEffects();
  const state={viewport:{dpr:1.25}};
  try {
    const tint=material.uniforms.tint!.value as THREE.Color;
    assert.ok(tint.g > .8*tint.r && tint.b > .5*tint.r);
    assert.ok(tint.equals(snow.seedLight(new THREE.Color(),accent)));
    assert.ok(!tint.equals(snow.seedLight(new THREE.Color(),"#65c8ff")));
    const version=mesh.instanceMatrix.version;
    mounted.frame(state,15);
    assert.equal(fine.pixelRatio.value,1.25);
    assert.equal(fine.visibility.value,1);
    assert.deepEqual(fine.seedSun.value.toArray(),[.8,.6,0,.75]);
    assert.deepEqual(fine.seedSun.value,material.uniforms.seedSun!.value);
    assert.deepEqual(fine.air.value,material.uniforms.air!.value);
    assert.deepEqual(fine.meadowPhase.value,material.uniforms.meadowPhase!.value);
    assert.deepEqual(fine.trailOffset.value,material.uniforms.trailOffset!.value);
    assert.ok(Math.abs(fine.trailOffset.value.x - (12-.05*.19*2))<1e-8);
    assert.ok(Math.abs(fine.trailOffset.value.y - (11+.05*.19))<1e-8);
    const offset=fine.trailOffset.value.clone();
    const gust=fine.air.value.clone();
    assert.ok(gust.z > 0);
    mounted.frame(state,0);
    assert.ok(fine.air.value.equals(gust));
    assert.ok(fine.trailOffset.value.equals(offset));
    readability.motionScale=0;
    sun.set(0,.6,-.8);
    mounted.frame(state,1);
    assert.deepEqual(fine.seedSun.value.toArray(),[0,.6,-.8,.75]);
    assert.ok(fine.trailOffset.value.equals(offset));
    assert.equal(fine.air.value.length(),0);
    assert.equal(mesh.instanceMatrix.version,version);
    room.current=1;
    mounted.frame(state);
    assert.equal(fine.visibility.value,0);
    assert.equal(material.uniforms.opacity!.value,0);
  } finally {
    mounted.unmount();
    mesh.geometry.dispose(); mesh.dispose(); material.dispose(); dust.current.dispose();
  }
});

test("the first encounter uses the dust program with its own bright signal and clock", async () => {
  const { mountFrameComponent } = await import("./support/frame-component-harness");
  const snow = await import("../src/features/play/wilds-snow");
  const mounted = mountFrameComponent("src/features/play/WildsWorldCanvas.tsx", ["ClueLight"], { ...snow });
  const { props } = mounted.render();
  const dust = snow.createSparkleUniforms();
  const live = new THREE.ShaderMaterial({ uniforms: THREE.UniformsUtils.clone(props.uniforms) });
  props.ref.current = live;
  try {
    assert.equal(props.vertexShader, snow.sparkleVertex);
    assert.equal(props.fragmentShader, snow.sparkleFragment);
    assert.equal(props.transparent, true);
    assert.equal(props.depthWrite, false);
    mounted.frame({ clock: { elapsedTime: 32.5 }, viewport: { dpr: 1.25 } });
    assert.equal(live.uniforms.clue!.value, true);
    assert.equal(live.uniforms.signalTime!.value, 32.5);
    assert.equal(live.uniforms.pixelRatio!.value, 1.25);
    assert.equal(dust.clue.value, false);
    assert.equal(dust.signalTime.value, 0);
  } finally {
    mounted.unmount();
    live.dispose();
  }
});

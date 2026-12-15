// Run after pnpm test with node --expose-gc scripts/benchmark-mixed-frames.mjs.
// Accelerated 60 Hz CPU simulation. WebGL, real microphones, network and phone
// thermals are separate qualifications. No external reads or account writes.
import assert from "node:assert/strict";
import * as THREE from "three";
import { mountFrameComponent } from "../.test-build/tests/support/frame-component-harness.js";
import { createWildsFlightCameraControlState, writeWildsFlightCameraControlState } from "../.test-build/src/features/play/wilds-flight-camera.js";
import { writeUnderwaterCameraTarget, isUnderwaterCameraSubmerged } from "../.test-build/src/features/play/wilds-underwater-camera.js";
import { writeWildsEquipmentCameraOffset } from "../.test-build/src/features/play/wilds-equipment-camera.js";
import { admitWildsDiscoveryPhysicalNeighborhood } from "../.test-build/src/features/play/wilds-discovery-sites.js";
import { prepareWildsSiteRuntime, writeWildsMountainCameraPosition } from "../.test-build/src/features/play/wilds-site-runtime.js";
import { createWildsAerialCollisionSample, createWildsAerialCollisionSampler } from "../.test-build/src/features/play/wilds-grounded-movement.js";
import { createGroundWeather } from "../.test-build/src/features/play/wilds-ground-weather.js";
import { createWildsKaiWeatherSample, writeWildsKaiWeather } from "../.test-build/src/features/play/wilds-kai-wind.js";
import { createWildsExplorerSwimPose, writeWildsExplorerSwimPose } from "../.test-build/src/features/play/wilds-explorer-swim-pose.js";
import { createOwnerBoundInitialPlayState, applyWildsInput, restorePlayState, serializePlayState } from "../.test-build/src/features/play/game-state.js";
import { createObservedCreatureTurn, projectCreatureBrain, proofGroundedCreatureReply } from "../.test-build/src/features/play/creature-consciousness.js";
import { kaiUPulseFromISOString, KAI_PULSE_DURATION_MS } from "../.test-build/src/features/play/kai-klok-moment.js";
import { projectWildsStewardPlacement } from "../.test-build/src/features/play/wilds-steward-craft.js";
import { initialMarketDiscovery, discoverWildzMarketListings } from "../.test-build/src/features/market/wildz-market-discovery.js";

const frames=100000, owner="frame_keeper", start="2026-12-14T12:00:00.000Z";
let state=createOwnerBoundInitialPlayState(owner,start);
const obstacles=Array.from({length:10000},(_,i)=>({id:String(i),kind:"structure",material:"solid",
  position:{x:i%100*12,y:1,z:Math.floor(i/100)*12},radius:9,shape:{kind:"box",halfX:6,halfY:1,halfZ:6},visualScale:1}));
const listings=Array.from({length:5000},(_,i)=>({listingId:String(i),kind:"package",asset:{kind:"package",packageId:String(i)},
  sellerHandle:"@seller",title:"Supply "+i,priceUsdCents:String(100+i*7919%10000),status:"active"}));
const camera=new THREE.PerspectiveCamera();
camera.position.set(0,5,8);
const controls={target:new THREE.Vector3(0,.9,0),update(){}};
const rig=mountFrameComponent("src/features/play/WildsWorldCanvas.tsx",["CameraRig"],{
  useThree:()=>({camera}),OrbitControls:"orbit",createWildsFlightCameraControlState,writeWildsFlightCameraControlState,
  writeUnderwaterCameraTarget,isUnderwaterCameraSubmerged,writeWildsEquipmentCameraOffset,writeWildsMountainCameraPosition,
  writeWildsSiteRuntimeCamera:()=>({floorY:0,ceilingY:Infinity,flooded:false}),
  wildsSiteRuntimeCameraIsFlooded:()=>false,writeWildsInteriorCameraPosition:()=>{}
});
const vertical={current:{layer:"ground",offset:0}},player={x:0,z:0},aquatic={mode:"land",terrainElevation:0,
  waterSurfaceY:0,waterDepth:0,actorLocalY:0,actorWorldY:0,cameraSubmersionAllowed:false};
const tree=rig.render({terrainElevation:0,actualCameraSubmergedRef:{current:false},verticalTraversalRef:vertical,
  aquaticPresentation:aquatic,onCameraHeadingChange(){},vistaHeading:null,siteRuntime:prepareWildsSiteRuntime(admitWildsDiscoveryPhysicalNeighborhood(2,2)),
  siteSpace:{spaceId:"wildz.space.outer.v1"},player});
tree.props.ref.current=controls;
rig.flushEffects();
const collision=createWildsAerialCollisionSampler(),out=createWildsAerialCollisionSample(),ground=createGroundWeather();
const weather=createWildsKaiWeatherSample(),pose=createWildsExplorerSwimPose(),pulse=kaiUPulseFromISOString(start);
const times={walk:[],flight:[],swim:[],build:[],market:[],talk:[]},digests=[],heap=[];
const topics=[["What should we build here?","need-stone"],["Where should we go?","hint-water"],
  ["How can we climb this?","climber-in-pack"],["Have we been here before?"],["Do you remember our first day?"],
  ["What happened while I was away?"],["How are you feeling?"],["Can you hear me?"]];
for(let i=0;i<frames;i++){
  const startMs=performance.now();
  const at=pulse+Math.floor(i*1000/60*1e6/KAI_PULSE_DURATION_MS);
  const n=i%5000,air=n>=1600&&n<3000,swim=n>=3000&&n<4400;
  let phase=air?"flight":swim?"swim":"walk";
  player.x=400+Math.cos(i*.002)*40;
  player.z=400+Math.sin(i*.002)*40;
  vertical.current.layer=air?"air":"ground";
  vertical.current.offset=air?3+2*Math.sin(i*.04):0;
  aquatic.mode=swim?"swim":"land";
  aquatic.cameraSubmersionAllowed=swim;
  aquatic.waterDepth=swim?4:0;
  aquatic.actorLocalY=swim?-1:0;
  if(air)collision(player,vertical.current.offset,obstacles,out);
  if(swim)writeWildsExplorerSwimPose(pose,-.7,.14,0,0,1,1/60);
  writeWildsKaiWeather(weather,at,player.x,player.z,vertical.current.offset);
  ground.update(at,Math.floor(player.x/8)*8,Math.floor(player.z/8)*8);
  rig.frame({},1/60);
  assert.ok(Number.isFinite(camera.position.lengthSq()+controls.target.lengthSq()));
  if(n>=4400&&n<4700){
    phase="build";
    const plan=projectWildsStewardPlacement({actorPosition:player,point:{x:player.x+1,z:player.z+1},
      blueprintId:n%4?"trail-shelter":"trail-bridge"});
    assert.equal(typeof plan.valid,"boolean");
  }
  if(n===4700||n===4720){
    phase="market";
    const results=discoverWildzMarketListings(listings,{...initialMarketDiscovery,sort:n===4700?"featured":"price-low"});
    assert.equal(results.length,listings.length);
    if(n===4720)assert.equal(results[0].priceUsdCents,"100");
  }
  if(n===4800){
    phase="talk";
    const [message,fact]=topics[digests.length%topics.length];
    const brain=projectCreatureBrain(state.inventory[0]);
    const reply=proofGroundedCreatureReply(brain,message,at,{observations:fact?[fact]:[]});
    assert.ok(reply.trim());
    const turn=createObservedCreatureTurn({brain,message,reply,ownerActorId:owner,observer:"receiz-twin-local",
      observedAt:new Date(Date.parse(start)+Math.floor(i*1000/60)).toISOString()});
    state=applyWildsInput(state,{type:"record-creature-observation",turn});
    digests.push(turn.digest);
  }
  times[phase].push(performance.now()-startMs);
  if((i+1)%25000===0){global.gc?.();heap.push(process.memoryUsage().heapUsed);}
}
rig.unmount();
const reopened=restorePlayState(serializePlayState(state),owner);
assert.deepEqual(projectCreatureBrain(reopened.inventory[0]).memory.observedTurns.map(t=>t.digest),digests);
assert.equal(Object.values(times).reduce((sum,group)=>sum+group.length,0),frames);
console.log({frames,restored:digests.length,heap,forcedGC:Boolean(global.gc)});
for(const [phase,group] of Object.entries(times)){
  group.sort((a,b)=>a-b);
  console.log(phase,{count:group.length,p95Ms:group[Math.ceil(group.length*.95)-1],maxMs:group.at(-1),over16ms:group.filter(v=>v>1000/60).length});
}

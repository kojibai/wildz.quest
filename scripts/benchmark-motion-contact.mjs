// Compile each revision with tsconfig.test.json and patch-test-imports.mjs.
// Run with the saved baseline directory and candidate directory, in that order.
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { Matrix4, Vector3, MathUtils } from 'three';
import assert from 'node:assert/strict';

async function prepare(directory, x, z) {
  const load = name => import(pathToFileURL(resolve(directory, 'src/features/play', name + '.js')));
  const sites = await load('wilds-site-runtime');
  const { admitWildsDiscoveryPhysicalNeighborhood } = await load('wilds-discovery-sites');
  const { createWildsTerrainPatchStream } = await load('wilds-terrain-stream');
  const { wildsSoleGap } = await load('wilds-explorer-footing');
  const { arenaFloorY } = await load('wilds-arena-floor');
  const { frameHeight } = await load('wilds-addressed-terrain');
  const { wildsStrideResponse, createWildsExplorerGait, recordWildsExplorerStep, writeWildsExplorerGait } = await load('wilds-explorer-gait');
  const { createWildsExplorerSwimPose, writeWildsExplorerSwimPose } = await load('wilds-explorer-swim-pose');
  const { writeWildsCrewFollowPresentation } = await load('wilds-crew-follow-motion');
  const { writeWildsCompanionAnimation } = await load('wilds-companion-gait');
  // Compare one full running input in each build, preserving its actual distance.
  const runStep = (await load('wilds-movement')).WILDS_FOOT_PACE?.run.step ?? .525;
  const { visibleLoam } = createWildsTerrainPatchStream()(Math.floor(x/12),Math.floor(z/12),2,8,[]);
  const site = sites.prepareWildsSiteRuntime(admitWildsDiscoveryPhysicalNeighborhood(Math.floor(x/128),Math.floor(z/128)));
  const space = 'wildz.space.outer.v1', floor = frameHeight(x,z);
  const sample = sites.createWildsFootSupport?.(site,space) ??
    ((a,b,y,h) => sites.wildsVisibleFootSupport(site,space,a,b,y,h));
  const surface = (a,b,loam,h) => arenaFloorY(space,a,b,sample(a,b,loam(a,b),h));
  const transforms = Array.from({length:512}, (_,i) => new Matrix4()
    .makeRotationX(.15*Math.sin(i*.09)).scale(new Vector3(.82,.82,.82))
    .setPosition(i%2 ? .097 : -.097,.054,.22*Math.cos(i*.09)).elements);
  const gaps = transforms.map(m => wildsSoleGap(m,x,z,floor,surface,visibleLoam));
  assert.ok(gaps.every(Number.isFinite));
  const pose = {}, state = createWildsExplorerGait();
  recordWildsExplorerStep(state,runStep,0,true);
  writeWildsExplorerGait(pose,state,1000/60);
  const mate = {distance:0,sourceDistance:0,weight:0};
  writeWildsCompanionAnimation(mate,{distance:.02,speed:1.2},1/60);
  const response = [30,60,120].map(hz=>{
    const swimming = createWildsExplorerSwimPose();
    const step = createWildsExplorerGait();
    const walk = {distance:0,sourceDistance:0,weight:0};
    const follow = {x:0,y:0,z:0,distance:0,speed:0,travelled:0};
    const frames={hz};
    const out={};
    let leg=0;
    recordWildsExplorerStep(step,runStep,0,true);
    for(let n=1;n<=hz;n++){
      writeWildsExplorerGait(out,step,n*1000/hz);
      leg=MathUtils.damp(leg,out.stride,wildsStrideResponse?.(out.moving) ?? (out.moving?54:24),1/hz);
      writeWildsExplorerSwimPose(swimming,-2,.22,0,0,1,1/hz);
      writeWildsCompanionAnimation(walk,{distance:n/hz,speed:1},1/hz);
      writeWildsCrewFollowPresentation(follow,{x:.12,y:0,z:0},0,1/hz);
      if(leg>=.15) frames.stride15 ??= n;
      if(swimming.thrust>=.5) frames.swim50 ??= n;
      if(walk.weight>=.5) frames.paw50 ??= n;
      if(follow.x>=.06) frames.shoulder50 ??= n;
    }
    return frames;
  });
  return { gaps, response, strideAt60Hz:MathUtils.damp(0,pose.stride,wildsStrideResponse?.(true) ?? 54,1/60),
    companionWeightAt60Hz:mate.weight, run() {
      let sum = 0;
      const start=performance.now();
      for(let j=0;j<8192;j++) sum += wildsSoleGap(transforms[j%512],x,z,floor,surface,visibleLoam);
      assert.ok(Number.isFinite(sum));
      return (performance.now()-start)*1000/4096;
    }};
}
for(const [x,z] of [[3,5],[5814.25,-34218.5]]) {
  const runs=[];
  for(const dir of process.argv.slice(2)) runs.push(await prepare(dir,x,z));
  assert.ok(runs.length);
  const durations=runs.map(()=>[]);
  for(let i=0;i<20;i++) for(let j=0;j<runs.length;j++) {
    const k=i%2 ? runs.length-1-j : j;
    assert.deepEqual(runs[k].gaps,runs[0].gaps);
    const us=runs[k].run();
    if(i>=5)durations[k].push(us);
  }
  console.log(JSON.stringify({x,z,results:runs.map(({strideAt60Hz,companionWeightAt60Hz,response},i)=>({
    dir:process.argv[i+2],response,strideAt60Hz,companionWeightAt60Hz,medianUsPerPair:durations[i].sort((a,b)=>a-b)[7]}))}));
}

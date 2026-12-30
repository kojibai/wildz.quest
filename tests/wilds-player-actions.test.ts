import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createWildsVerticalTraversalState, requestWildsJump, resetWildsVerticalTraversalState, writeWildsVerticalTraversalStep} from '../src/features/play/wilds-vertical-traversal';
import {createWildsExplorerJumpArms, beginWildsHandAction, createWildsHandActionState, sampleWildsHandPose, selectWildsHandTarget, wildsHandReachAngles, writeWildsExplorerJumpArms, WILDS_UPPER_ARM_LENGTH, WILDS_FOREARM_LENGTH} from '../src/features/play/wilds-player-actions';
import {writeWildsExplorerFoot, WILDS_EXPLORER_SHIN, WILDS_EXPLORER_THIGH} from '../src/features/play/wilds-explorer-footing';

test('each foot can reach its own floor height with the boot level', () => {
 const thigh = {x: 0}, shin = {x: 0}, boot = {x: 0};
 for (const [drop, forward] of [[.52, .17], [.61, -.09], [.29, 0]]) {
  writeWildsExplorerFoot(thigh, shin, boot, drop, forward);
  const ankleDrop = Math.cos(thigh.x) * WILDS_EXPLORER_THIGH + Math.cos(thigh.x + shin.x) * WILDS_EXPLORER_SHIN;
  const ankleForward = Math.sin(thigh.x) * WILDS_EXPLORER_THIGH + Math.sin(thigh.x + shin.x) * WILDS_EXPLORER_SHIN;
  assert.ok(Math.abs(ankleDrop - drop) < 1e-9);
  assert.ok(Math.abs(ankleForward - forward) < 1e-9);
  assert.ok(Math.abs(thigh.x + shin.x + boot.x) < 1e-9);
 }
});

test('a targeted wrist reaches a nearby point and extends toward distant points', () => {
 for (const [x, y, z] of [[-.17, -.27, -.31], [.14, -.17, -.32], [.6, -.4, -1.4]]) {
  const {yaw, pitch, elbow} = wildsHandReachAngles(x, y, z);
  assert.ok(elbow > 0, 'forearm folds toward the chest');
  const horizontal = Math.sin(pitch) * WILDS_UPPER_ARM_LENGTH + Math.sin(pitch + elbow) * WILDS_FOREARM_LENGTH;
  const actualY = -Math.cos(pitch) * WILDS_UPPER_ARM_LENGTH - Math.cos(pitch + elbow) * WILDS_FOREARM_LENGTH;
  const scale = Math.min(1, (WILDS_UPPER_ARM_LENGTH + WILDS_FOREARM_LENGTH - .001) / Math.hypot(x, y, z));
  assert.ok(Math.hypot(-Math.sin(yaw) * horizontal - x * scale, actualY - y * scale,
    -Math.cos(yaw) * horizontal - z * scale) < 1e-9);
 }
});

test('jump elbows flex forward, lengthen through the reach, and open to absorb the landing', () => {
 const scratch = createWildsExplorerJumpArms();
 const sample = (progress: number) => ({ ...writeWildsExplorerJumpArms(scratch, progress, .6, 1) });
 const push = sample(.22), reach = sample(.48), landing = sample(.94);
 assert.ok(push.leftElbow > .65 && reach.leftElbow < push.leftElbow * .55);
 assert.ok(reach.leftShoulder > sample(0).leftShoulder + .8);
 assert.ok(landing.spread > reach.spread && landing.leftShoulder < reach.leftShoulder);
 for (let i = 0; i <= 60; i++) {
  const arms = sample(i / 60);
  assert.ok(arms.leftElbow > 0 && arms.rightElbow > 0);
 }
});
import {WILDS_PLAYER_BODY_HEIGHT} from '../src/features/play/wilds-player-body';
import {createWildsLandingContact, recordWildsLandingContact, wildsLandingCompression} from '../src/features/play/wilds-contact-motion';

const step = {layer: 'ground' as const, intent: 0 as const, terrainElevation: 2, stamina: 100, deltaSeconds: 1/60};
test('jump rises, rejects double jump, and lands on the accepted floor', () => {
 const state=createWildsVerticalTraversalState();writeWildsVerticalTraversalStep(state,step);
 assert.equal(requestWildsJump(state,100).ok,true);
 assert.equal(requestWildsJump(state,100).ok,false);
 let apex=state.worldY;
 for(let i=0;i<90;i++){writeWildsVerticalTraversalStep(state,step);apex=Math.max(apex,state.worldY);}
 assert.ok(apex>3&&apex<3.5);assert.equal(state.worldY,2);assert.equal(state.offset,0);assert.equal(state.jumpVelocity,undefined);
});
test('jump bounds frame spikes, stops at ceilings and clears on water or reset', () => {
 const state=createWildsVerticalTraversalState();writeWildsVerticalTraversalStep(state,step);requestWildsJump(state,100);
 writeWildsVerticalTraversalStep(state,{...step,deltaSeconds:10,ceilingY:3.9});
 assert.ok(state.worldY+WILDS_PLAYER_BODY_HEIGHT<=3.9);assert.ok((state.jumpVelocity??0)<=0);
 resetWildsVerticalTraversalState(state);assert.equal(state.jumpVelocity,undefined);
 assert.equal(requestWildsJump(state,0).ok,false);
 writeWildsVerticalTraversalStep(state,step);requestWildsJump(state,100);
 writeWildsVerticalTraversalStep(state,{...step,layer:'water',waterSurfaceY:6});assert.equal(state.jumpVelocity,undefined);
});
test('landing feedback follows the resolved floor and anchors shallow water effects at the surface', () => {
 const contact=createWildsLandingContact(),point={x:2,z:3};
 recordWildsLandingContact(contact,100,'outdoor',point,5,'ground',2,NaN);
 recordWildsLandingContact(contact,100,'outdoor',point,-5,'air',2,NaN);
 assert.equal(contact.atMs,-Infinity);
 recordWildsLandingContact(contact,200,'outdoor',point,-6,'ground',2,NaN);
 assert.deepEqual(contact,{atMs:200,spaceId:'outdoor',x:2,y:2,z:3,speed:6,surface:'ground'});
 assert.equal(wildsLandingCompression(contact,200),1);
 assert.equal(wildsLandingCompression(contact,330),.25);
 assert.equal(wildsLandingCompression(contact,460),0);
 recordWildsLandingContact(contact,500,'outdoor',point,-4,'ground',2,2.4);
 assert.equal(contact.surface,'water');
 assert.equal(contact.y,2.4);
});
test('hands animate independently, reject repeat windups and return to idle',()=>{
 const state=createWildsHandActionState();assert.equal(beginWildsHandAction(state,'left','strike',100),true);
 assert.equal(beginWildsHandAction(state,'left','strike',100),false);
 assert.equal(beginWildsHandAction(state,'left','strike',120),false);
 assert.equal(beginWildsHandAction(state,'right','grab',120),true);
 const left=sampleWildsHandPose(state.left,250),right=sampleWildsHandPose(state.right,250);
 assert.notEqual(left.shoulderX,right.shoulderX);assert.ok(left.weight>0&&right.weight>0);
 assert.equal(sampleWildsHandPose(state.left,900).weight,0);
});
test('hand targets respect actual qualification, space, height and forward reach',()=>{
 const actor={x:0,y:0,z:0,spaceId:'outside',heading:0};
 const candidates=[{id:'behind',x:0,y:0,z:1,spaceId:'outside',qualified:true},{id:'locked',x:0,y:0,z:-.2,spaceId:'outside',qualified:false},{id:'above',x:0,y:4,z:-1,spaceId:'outside',qualified:true},{id:'inside',x:0,y:0,z:-1,spaceId:'inside',qualified:true},{id:'food',x:0,y:0,z:-2,spaceId:'outside',qualified:true}];
 assert.equal(selectWildsHandTarget(actor,candidates,3)?.id,'food');
 assert.equal(selectWildsHandTarget(actor,candidates,1),null);
});

import { classifyHandStroke, guideWildsHand, writeWildsJumpKick } from '../src/features/play/wilds-player-actions';

test('a slow reach relaxes without a strike and fast flicks mirror across the body', () => {
 for (const side of [-1,1] as const) {
  const hand = side===-1?'left':'right';
  const state=createWildsHandActionState();
  const guide={side,x:-side*59,y:0,started:100,released:500};
  guideWildsHand(state,hand,guide);
  assert.equal(sampleWildsHandPose(state[hand],400).weight,1);
  assert.equal(sampleWildsHandPose(state[hand],650).weight,0);
  assert.equal(classifyHandStroke(guide,400),undefined);
  assert.equal(classifyHandStroke({...guide,x:18},50),undefined);
  assert.equal(classifyHandStroke(guide,110),'hook');
  assert.equal(classifyHandStroke({...guide,x:side*59},110),'backhand');
  assert.equal(classifyHandStroke({...guide,y:-70},110),'uppercut');
  assert.equal(classifyHandStroke({...guide,y:70},110),'downstroke');
  guideWildsHand(state,hand,{...guide,stroke:'hook'});
  assert.ok(beginWildsHandAction(state,hand,'strike',501));
  assert.ok(sampleWildsHandPose(state[hand],660).yaw*side>0,'hook travels inward');
  assert.ok(beginWildsHandAction(state,side===1?'left':'right','strike',715));
  assert.equal(state[side===1?'left':'right']?.cross,true);
  assert.equal(beginWildsHandAction(state,hand,'strike',750),false);
 }
});

test('a jump kick folds then extends and yields to the landing pose', () => {
 const pose = (time:number,phase:number) => {
  const lead={x:.1}, shin={x:-.2}, boot={x:0}, other={x:.1}, tuck={x:-.2};
  writeWildsJumpKick(lead,shin,boot,other,tuck,time,phase,1);
  return [lead.x,shin.x,boot.x,other.x,tuck.x];
 };
 const folded=pose(76,.3), extended=pose(152,.44);
 assert.ok(folded[1]<-1.4 && extended[1]>-.25 && extended[0]>1.5 && extended[4]<-1);
 assert.deepEqual(pose(152,.97),pose(0,0));
 assert.deepEqual(pose(390,.7),pose(0,0));
});

test("ordered right strokes and simultaneous left steering compose bounded, recoverable poses", async () => {
 const {composePadMotion}=await import("../src/features/play/wilds-player-actions");
 type Sweep=ReturnType<typeof composePadMotion>;
 const compass=[[0,-1],[1,0],[0,1],[-1,0],[1,-1],[1,1],[-1,1],[-1,-1],[0,0]] as const;
 const step=(prior:Sweep|undefined, direction:number, steer:number) => {
   const [x,y]=compass[direction]!, [sx,sz]=compass[steer]!;
   return composePadMotion(prior,(prior?.at??0)+150,x,y,{x:sx,z:sz});
 };
 const finish=(path:number[], steer=8) => path.reduce<Sweep|undefined>((m,d)=>step(m,d,steer),undefined)!;
 const cross=finish([0,2,3,1]),rise=finish([0,0,2,3]);
 assert.ok(cross.across>.8 && rise.lift>.4);
 assert.notDeepEqual(finish([0,2,3,1]),finish([2,0,3,1]));
 assert.deepEqual(composePadMotion(cross,1500,1,0),composePadMotion(undefined,1500,1,0));
 const pose=(motion:Sweep, t=154) => sampleWildsHandPose({intent:"strike", startedAt:0, guide:{
   started:0,released:0, x:motion.x*40,y:motion.y*40,side:motion.x<0?-1:1,stroke:"backhand",motion
 }},t);
 assert.notDeepEqual(pose(finish([1],0)),pose(finish([1],2)));
 assert.notDeepEqual(pose(finish([1],1)),pose(finish([1],3)));
 assert.equal(pose(cross,440).weight,0);
 const push=(duration:number,pressure=0,x=34)=>composePadMotion(undefined,0,x,-5,undefined,duration,pressure);
 assert.ok(push(40).strength>push(104).strength);
 assert.ok(push(40,.9).strength>push(40,.2).strength);
 assert.deepEqual(push(90,.5),push(90));
 assert.ok(push(40,0,55).strength>push(40).strength);
 assert.notDeepEqual(pose(push(40)),pose(push(104)));
 assert.notEqual(composePadMotion(push(40),130,15,37).strength,composePadMotion(push(40),350,15,37).strength);
 let count=0;
 function check(m:Sweep) {
   for (const v of [m.turn,m.across,m.lift,m.lean,m.drive,m.carryX,m.carryY]) assert.ok(Math.abs(v)<=1);
   for (const v of Object.values(pose(m))) assert.ok(Number.isFinite(v));
   count++;
 }
 // Exhaust all four-step right compass sequences under nine steady steering
 // inputs, then change both sticks on every step using the four cardinal axes.
 for(let path=0;path<4096;path++) for(let steer=0;steer<9;steer++) {
   let prior:Sweep|undefined;
   for(let i=0;i<4;i++) prior=step(prior,(path>>>(3*i))&7,steer);
   check(prior!);
 }
 for(let path=0;path<65536;path++) {
   let prior:Sweep|undefined;
   for(let i=0;i<4;i++) prior=step(prior,(path>>>(4*i))&3,(path>>>(4*i+2))&3);
   check(prior!);
 }
 assert.equal(count,102400);
});

test("only unclaimed contact with the posed limb can cause a single local trainer reaction",async()=>{
 const {touchingTrainer,receiveTrainerContact}=await import("../src/features/play/wilds-player-actions");
 const player=createWildsHandActionState(), trainer=createWildsHandActionState();
 beginWildsHandAction(player,"left","strike",100);
 const swing=player.left!;
 swing.tip={x:-.13,y:.95,z:-.55};
 const hit=(at:number)=>touchingTrainer(swing,at,0,0,-.74);
 assert.equal(hit(240),false);
 swing.spar=true;
 assert.equal(hit(130),false);
 assert.equal(hit(340),false);
 assert.equal(touchingTrainer(swing,240,0,0,.74),false);
 assert.equal(touchingTrainer(swing,240,0,1,-.74),false);
 assert.equal(touchingTrainer(swing,240,0,0,-1.2),false);
 assert.equal(hit(240),true);
 receiveTrainerContact(trainer,swing,240);
 assert.equal(hit(250),false);
 assert.deepEqual(trainer.recoil,{at:240,side:-1,strength:1});
 assert.equal(player.recoil,undefined);
 assert.equal(beginWildsHandAction(player,"left","strike",275),false);
});

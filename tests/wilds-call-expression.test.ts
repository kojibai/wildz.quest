import assert from "node:assert/strict";
import test from "node:test";
import {animateCallExpression,createCallExpression,readSpeechFrame} from "../src/features/play/call-expression";
import {createWildsCreatureFace,fallbackWildsCreatureFace} from "../src/features/play/wilds-creature-face";

function sound(hz:number, amplitude=20, remaining=.2, ending=1){
  const frame={openness:0,spread:0,emphasis:0,lift:0};
  const samples=Uint8Array.from({length:256},(_,i)=>128+Math.round(amplitude*Math.sin(i*2*Math.PI*hz/48000)));
  readSpeechFrame(frame,samples,48000,1,1,remaining,ending);
  return frame;
}

test("the same volume can shape a rounded vowel, a wide vowel and a narrow consonant",()=>{
  const round=sound(380),wide=sound(1900),hiss=sound(4900);
  assert.ok(round.spread<-.5 && wide.spread>.5);
  assert.ok(hiss.openness<round.openness*.5);
  assert.ok(sound(380,5).emphasis<round.emphasis);
  assert.equal(sound(380,20,.8).lift,0);
  assert.ok(round.lift>0 && sound(380,20,.2,-.85).lift<0);
});

test("speech follows the same playback time in the full and minimized call, relaxing in silence",()=>{
  const speech=sound(450),silence=sound(0);
  const full=createCallExpression(),mini=createCallExpression();
  for(let i=0;i<18;i++)animateCallExpression(full,speech,1/60);
  for(let i=0;i<9;i++)animateCallExpression(mini,speech,1/30);
  for(const key of Object.keys(full) as (keyof typeof full)[])assert.ok(Math.abs(full[key]-mini[key])<1e-5);
  assert.ok(full.brow>.5 && full.mouth>.7);
  for(let i=0;i<40;i++)animateCallExpression(full,silence,1/60);
  assert.ok(Object.values(full).every(x=>Math.abs(x)<.01));
});

test("call brows and lip poses share the blink buffer without moving eyes or adding geometry",()=>{
  for(const mouth of ["beak","smile","muzzle","fang"] as const){
    const face={...fallbackWildsCreatureFace("expressive","mintcub"),mouth};
    const g=createWildsCreatureFace(face,"#8b9","#764","#345","expressive",undefined,undefined,true);
    const p=g.getAttribute("position"),pose=g.getAttribute("faceClosed"),part=g.getAttribute("faceMouth");
    let brow=0,jaw=0;
    for(let i=0;i<p.count;i++){
      assert.ok(Number.isFinite(pose.getZ(i)));
      if(g.getAttribute("faceOcular").getX(i))assert.equal(part.getX(i),0);
      if(part.getX(i)===1)brow=Math.max(brow,pose.getY(i)-p.getY(i));
      if(part.getX(i)===-1)jaw=Math.max(jaw,p.getY(i)-pose.getY(i));
    }
    assert.ok(brow>.01 && jaw>.02,mouth);
    assert.equal(g.groups.length,0);
    g.dispose();
  }
});

test("a listening tilt follows one utterance and settles without generating speech",async()=>{
  const {createListeningPose,updateListeningPose}=await import("../src/features/play/call-expression");
  const left=createListeningPose(42),right=createListeningPose(151);
  for (let i=0;i<8;i++) {
    updateListeningPose(left,true,1/30);
    updateListeningPose(right,true,1/30);
  }
  assert.ok(left.nod>.04 && right.nod>.04);
  assert.ok(left.incline<0 && right.incline>0);
  for (let i=0;i<40;i++) updateListeningPose(left,true,1/30);
  assert.ok(left.nod<.001 && left.brow>.1);
  for (let i=0;i<30;i++) updateListeningPose(left,false,1/30);
  assert.ok(Math.abs(left.incline)<.001 && left.brow<.001);
});

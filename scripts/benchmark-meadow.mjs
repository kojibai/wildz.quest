// After pnpm test. Compare the same articulated parts in both drawing paths.
// These timings cover CPU matrix composition, not GPU time or whole frames.
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import * as THREE from "three";
import { drawWildsFauna, writeWildsPartMatrix } from "../.test-build/src/features/play/wilds-fauna-model.js";
import { projectWildsFaunaMotion } from "../.test-build/src/features/play/wilds-fauna-motion.js";
import { beginFaunaCompany, createFaunaCompany, noteFaunaMember, finishFaunaCompany, faunaCompanyPose } from "../.test-build/src/features/play/wilds-fauna-company.js";

const animals=Array.from({length:18},(_,i)=>{
  const species=["hare","meadow-goat","ground-bird"][i%3];
  const id="fauna-"+i;
  return { id,species,x:i%6,y:0,z:Math.floor(i/6),...projectWildsFaunaMotion(id,species,1816570131415,.9) };
});
const parts=[];
for(const a of animals) {
  drawWildsFauna(a.species,a.gait,a.moving,a.grazing,(_,x,y,z,sx,sy,sz,tone,tilt=0,roll=0,yaw=0)=>{
    parts.push({x,y,z,sx,sy,sz,tilt,heading:a.heading+yaw,roll,yaw,sin:Math.sin(a.heading),cos:Math.cos(a.heading)});
  },a.pose);
}
const transform=new THREE.Object3D(), buffer=new Float32Array(parts.length*16);
const before=(p,i)=>{
  transform.position.set(p.x,p.y,p.z);
  transform.scale.set(p.sx,p.sy,p.sz);
  transform.rotation.set(p.tilt,p.heading,p.roll,"YXZ");
  transform.updateMatrix();
  transform.matrix.toArray(buffer,i*16);
};
const after=(p,i)=>writeWildsPartMatrix(buffer,i,p.x,p.y,p.z,p.sx,p.sy,p.sz,p.tilt,p.roll,
  p.yaw?Math.sin(p.heading):p.sin,p.yaw?Math.cos(p.heading):p.cos);
parts.forEach(before);
const original=buffer.slice();
parts.forEach(after);
for(let i=0;i<buffer.length;i++)assert.ok(Math.abs(original[i]-buffer[i])<1e-7);
let sum=0;
const batch=write=>()=>{ for(let i=0;i<parts.length;i++)write(parts[i],i); sum+=buffer[0]; };
const group=createFaunaCompany();
let tick=0;
function socialize() {
  const now=++tick*1000/60;
  beginFaunaCompany(group,now,true);
  for (const a of animals) {
    noteFaunaMember(group,a.id,a.species,a,a.heading,a.pose.variant,false);
    sum+=faunaCompanyPose(group,a.id,a.pose,now).headYaw;
  }
  finishFaunaCompany(group,now);
}
const runs=[batch(before),batch(after),socialize],samples=[[],[],[]];
for(let trial=0;trial<11;trial++){
  for (const i of trial%2 ? [0,1,2] : [2,1,0]) {
    const start=performance.now();
    for(let k=0;k<1500;k++) runs[i]();
    if(trial>=2)samples[i].push((performance.now()-start)/1500);
  }
}
assert.ok(Number.isFinite(sum));
console.log(animals.length,"animals,",parts.length,"matched transforms");
for (const [i,label] of ["Scene object","Direct matrix","Social reactions"].entries())
  console.log(label,samples[i].sort((a,b)=>a-b)[4].toFixed(5),"ms per batch");

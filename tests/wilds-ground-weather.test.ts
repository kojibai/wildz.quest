import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { KAI_N_DAY_MICRO } from '../src/features/play/kai-klok-moment';
import { createGroundWeather, groundSnowAt } from '../src/features/play/wilds-ground-weather';
import { kaiPrecipitation } from '../src/features/play/wilds-kai-wind';

const day = Number(KAI_N_DAY_MICRO)/1_000_000;
test('a winter front deposits snow, which persists between showers and thaws in summer',()=>{
 const start=Math.floor(day*294);
 const times=Array.from({length:4000},(_,i)=>start+i);
 const snow=times.find(p=>kaiPrecipitation(p,0,0)>.8 && groundSnowAt(p+16,0,48)>groundSnowAt(p,0,48));
 assert.ok(snow);
 const clear=times.find(p=>p>snow && kaiPrecipitation(p,0,0)===0 && groundSnowAt(p,0,48)>.1);
 assert.ok(clear);
 assert.equal(groundSnowAt(Math.floor(day*126),0,0),0);
 assert.equal(groundSnowAt(0,0,48),0);
});

test('the terrain reuses a fixed strip and reconstructs identical weather after travel or cold reopen',()=>{
 function create() {
  const field=createGroundWeather();
  const shader={...THREE.ShaderLib.standard,uniforms:{}} as Parameters<typeof field.compile>[0];
  field.compile(shader);
  assert.match(shader.vertexShader,/normal.y/);
  assert.ok(shader.fragmentShader.startsWith("varying vec3 groundClimate;\n"));
  assert.match(shader.fragmentShader,/groundClimate.x/);
  return {field, snow:shader.uniforms.groundSnow!.value as Float32Array};
 }
 const live=create(),cold=create(),pulse=Math.floor(day*294)*1_000_000;
 live.field.update(pulse-1000000,1,5);
 live.field.update(pulse,-42,-88);
 cold.field.update(pulse,-42,-88);
 assert.equal(live.snow.length,36);
 assert.deepEqual(live.snow,cold.snow);
 const start=Math.floor((-.003*42-.005*88)*8);
 assert.equal(live.snow[3],Math.fround(groundSnowAt(pulse/1_000_000,start/8,48)));
 live.field.update(pulse,-42,-63);
 assert.deepEqual(live.snow.slice(0,32),cold.snow.slice(4));
});

test("snow columns match a cold projection across reverse steps, jumps, seams and a new pulse",()=>{
 const field=createGroundWeather();
 const shader={...THREE.ShaderLib.standard,uniforms:{}} as Parameters<typeof field.compile>[0];
 field.compile(shader);
 const snow=shader.uniforms.groundSnow!.value as Float32Array;
 for(const change of [0,1]){
  const pulse=Math.floor(day*294)+change;
  for(const base of [0,1,2,-1,-8,-9,-1,12,3,-20]){
   field.update(pulse*1000000,0,(base+.5)/.04);
   for(let i=0;i<36;i++)assert.equal(snow[i],Math.fround(groundSnowAt(pulse,(base+Math.floor(i/4))/8,(i%4)*16)));
  }
 }
});

test("summer showers leave a damp strip that dries and matches a cold reverse approach",()=>{
 function strip(){
  const field=createGroundWeather();
  const shader={...THREE.ShaderLib.standard,uniforms:{}} as Parameters<typeof field.compile>[0];
  field.compile(shader);
  assert.match(shader.fragmentShader,/soilDamp/);
  return {field, wet:shader.uniforms.groundDamp!.value as Float32Array};
 }
 const a=strip(), b=strip();
 let persisted=false,dried=false;
 for(let t=Math.floor(day*126),end=t+2000;t<end;t+=4){
  a.field.update(t*1e6,0,0);
  if(kaiPrecipitation(t,0,0)===0 && a.wet[0]!>0)persisted=true;
  if(persisted && !a.wet[0])dried=true;
  b.field.update(t*1e6,0,50);
  b.field.update(t*1e6,0,0);
  assert.deepEqual(a.wet,b.wet);
 }
 assert.ok(persisted && dried);
});

test("contact shade reads the final boot matrices and clears absent actors without new buffers",async()=>{
 const {createWildsEnvironmentResponse}=await import('../src/features/play/wilds-environment-response');
 const state=createWildsEnvironmentResponse();
 const weather=createGroundWeather([],undefined,state);
 const shader={...THREE.ShaderLib.standard,uniforms:{}} as Parameters<typeof weather.compile>[0];
 weather.compile(shader);
 const feet=shader.uniforms.groundContacts!.value as Float32Array;
 assert.equal(feet.length,12);
 const left=new THREE.Matrix4().makeRotationY(Math.PI/2);
 state.leftBoot=left.elements;
 state.rightBoot=new THREE.Matrix4().makeTranslation(.22,.07,0).elements;
 state.companionBase={x:-1,y:.125,z:2};
 left.setPosition(-.25,.32,0);
 weather.contact();
 assert.ok(Math.abs(feet[0]+.305)<1e-6);
 assert.ok(Math.abs(feet[1]-(.32-.61*.07))<1e-6);
 const axes = shader.uniforms.soleAxes!.value as Float32Array;
 assert.ok(Math.abs(axes[0]-.103)<1e-6 && Math.abs(axes[2])<1e-6);
 assert.ok(Math.abs(axes[5]-.103)<1e-6 && Math.abs(axes[3])<1e-6);
 left.makeRotationX(.37).scale(new THREE.Vector3(.83,.83,.83)).setPosition(.1,.2,.3);
 weather.contact();
 const toe = new THREE.Vector3(0,-.61*.07,.103-.055).applyMatrix4(left);
 for(const [i,v] of toe.toArray().entries())assert.ok(Math.abs(feet[i]+axes[i]-v)<1e-6);
 assert.equal(shader.uniforms.soleAxes!.value,axes);
 assert.equal(feet[3],1);
 assert.ok(Math.abs(feet[6]+.055)<1e-6);
 assert.deepEqual([...feet.slice(8)],[-1,.125,2,1]);
 state.leftBoot=state.rightBoot=state.companionBase=undefined;
 weather.contact();
 assert.equal(shader.uniforms.groundContacts!.value,feet);
 assert.deepEqual([feet[3],feet[7],feet[11]],[0,0,0]);
});

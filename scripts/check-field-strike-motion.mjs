// Run after pnpm test. Exercise the actual field renderer and 60 Hz combat steps.
import { Group, PerspectiveCamera } from "three";
import { fieldMotion } from "../.test-build/src/features/play/field-motion.js";
import { createField, stepField, NEUTRAL } from "../.test-build/src/features/play/field-combat.js";
import assert from "node:assert/strict";
function mount(x) {
 const root=new Group(), node=new Group();
 root.add(node);
 root.position.set(x,0,0);
 root.updateMatrixWorld();
 return {node:{current:node},attack:{current:null},pose:{current:null},strike:{current:null},target:{current:null}};
}
const actor={id:"spar",guard:30,speed:40,power:40,hp:200,element:"Grove"};
const battle={player:actor,wild:actor,encounterSeed:"sparring"};
const effects={reset(){},launch(){},miss(){},contact(){},trace(){}};
const camera=new PerspectiveCamera();
const contacts = new Map();
for(const reduced of [false,true])for(const sequence of ['quick','heavy','chain']){
 const a=mount(-1),b=mount(1),render=fieldMotion();
 const sim=createField('test',actor,actor,false),body=sim.actors[0];
 const driver={me:0,advance:()=>sim,events:[]};
 let min=0,peak=0,combatTicks=0,impact,coil=0,hits=[];
 for(let i=0;i<66;i++){
  const move=i===0?(sequence==='heavy'?'heavy':'quick'):sequence==='chain'&&i===body.ready && body.attacks===1?'heavy':undefined;
  stepField(sim,{...NEUTRAL,move},NEUTRAL,driver.events);
  const before=structuredClone(sim);
  for(const event of driver.events)hits.push([event.tick,event.result,event.damage]);
  render(driver,battle,a,b,undefined,undefined,camera,1/60,reduced,effects);
  assert.deepEqual(sim,before);
  const node=a.node.current;
  if(sequence==='chain' && !body.cross)continue;
  min=Math.min(min,node.position.y);
  peak=Math.max(peak,Math.abs(node.rotation.y-Math.PI/2));
  if(reduced)assert.equal(a.attack.current,null);
  if(sim.tick===body.impact){assert.equal(a.pose.current,'attack');impact=sim.tick;}
  if(sim.tick<body.impact)combatTicks++;
  if(a.pose.current==='coil')coil++;
 }
 assert.ok(impact&&coil&&coil<combatTicks);
 if(reduced)assert.ok(min===0&&peak===0);
 else assert.ok(min<0&&peak>0);
 if (reduced) assert.deepEqual(hits, contacts.get(sequence));
 else contacts.set(sequence, hits);
 console.log({sequence,reduced,min,peak,coil,combatTicks,impact,hits});
}

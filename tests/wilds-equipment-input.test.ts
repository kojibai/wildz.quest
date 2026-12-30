import assert from 'node:assert/strict';
import test from 'node:test';
import {WildsPlayerActionPad,type WildsPlayerHandIntent} from '../src/features/play/WildsPlayerActionPad';
import {mountPanelComponent,panelElements} from './support/panel-component-harness';
import type {WildsEquipmentControls} from '../src/features/play/wilds-equipment-controls';

function setup(mode:'bow'|'rifle'){
 const saved=new Map(['window','document','HTMLElement','setInterval','clearInterval'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
 const keyRegistrations: string[] = [];
 class InputTarget extends EventTarget {
   override addEventListener(type: string, callback: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) {
     if (type === 'keydown' || type === 'keyup') keyRegistrations.push(type);
     super.addEventListener(type, callback, options);
   }
 }
 const windowTarget=new InputTarget(),documentTarget=new EventTarget(),intervals=new Map<number,()=>void>();let nextId=0;
 class Element{constructor(readonly tagName:string){}isContentEditable=false;}
 Object.defineProperties(globalThis,{window:{configurable:true,value:windowTarget},document:{configurable:true,value:documentTarget},HTMLElement:{configurable:true,value:Element},setInterval:{configurable:true,value:(fn:()=>void)=>{intervals.set(++nextId,fn);return nextId;}},clearInterval:{configurable:true,value:(id:number)=>intervals.delete(id)}});
 const actions:WildsPlayerHandIntent[]=[],panel=mountPanelComponent(WildsPlayerActionPad);
 let equipment:WildsEquipmentControls={id:'gear-one',mode,hand:'left',label:'Test gear',capacity:120,durability:120};
 let signal=0;
 const render=()=>{const tree=panel.render({enabled:true,cancelSignal:signal,equipment,onJump(){},onHandAction:(_,intent)=>actions.push(intent)});panel.flushEffects();return panelElements(tree);};
 const button=(side:'left'|'right')=>render().find(element=>element.props.className===`wildz-player-hand is-${side}`)!;
 const pointer=(side:'left'|'right',phase:'Down'|'Up'|'Cancel',id=side==='left'?1:2)=>{(button(side).props[`onPointer${phase}`]as(event:unknown)=>void)({button:0,pointerId:id,preventDefault(){},currentTarget:{setPointerCapture(){}}});};
 const key=(phase:'keydown'|'keyup',code:string,target:EventTarget=windowTarget)=>{const event=new Event(phase,{cancelable:true});Object.assign(event,{code,repeat:false,altKey:false,ctrlKey:false,metaKey:false,shiftKey:false});Object.defineProperty(event,'target',{value:target});windowTarget.dispatchEvent(event);};
 render();actions.length=0;
 const outside=(type:string,pointerId:number,buttons=0)=>documentTarget.dispatchEvent(Object.assign(new Event(type),{pointerId,buttons,pointerType:'mouse'}));
 return {actions,intervals,pointer,key,Element,render,keyRegistrations,outside,cancel(){signal++;render();},switchGear(){equipment={...equipment,id:'gear-two'};render();},cleanup(){panel.unmount();for(const[key,descriptor]of saved){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else Reflect.deleteProperty(globalThis,key);}}};
}
test('bow supports independent held aim and draw, fires once on release, and canceled draw never shoots',()=>{
 const ui=setup('bow');try{
  ui.pointer('left','Down');ui.pointer('right','Down');ui.render();ui.pointer('right','Up');ui.pointer('left','Up');
  assert.deepEqual(ui.actions,['aim','draw','shoot','release-aim']);
  ui.actions.length=0;ui.pointer('right','Down');ui.pointer('right','Cancel');assert.deepEqual(ui.actions,['draw','cancel']);
  ui.pointer('right','Up');assert.equal(ui.actions.includes('shoot'),false);
 }finally{ui.cleanup();}
});
test('rifle held fire survives presentation renders and stops on panel cancellation and same-kind gear replacement',()=>{
 const ui=setup('rifle');try{
  ui.pointer('right','Down');assert.equal(ui.intervals.size,1);ui.render();[...ui.intervals.values()][0]();assert.deepEqual(ui.actions,['shoot','shoot']);
  ui.cancel();assert.equal(ui.intervals.size,0);ui.pointer('right','Up');assert.equal(ui.actions.filter(action=>action==='shoot').length,2);
  ui.pointer('right','Down');ui.switchGear();assert.equal(ui.intervals.size,0);ui.pointer('right','Up');assert.equal(ui.actions.filter(action=>action==='shoot').length,3);
 }finally{ui.cleanup();}
});
test('typing an unmatched E key cannot fire; accepted gameplay Q and E keep independent release actions',()=>{
 const ui=setup('bow');try{
  ui.key('keyup','KeyE');assert.deepEqual(ui.actions,[]);
  ui.key('keydown','KeyQ');ui.key('keydown','KeyE');ui.key('keyup','KeyE');ui.key('keyup','KeyQ');assert.deepEqual(ui.actions,['aim','draw','shoot','release-aim']);
 }finally{ui.cleanup();}
});

test('overlapping keyboard and pointer holds release only the last holder of each hand',()=>{
 const ui=setup('bow');try{
  ui.key('keydown','KeyQ');ui.pointer('left','Down');ui.pointer('left','Up');assert.deepEqual(ui.actions,['aim']);ui.key('keyup','KeyQ');assert.deepEqual(ui.actions,['aim','release-aim']);
  ui.actions.length=0;ui.key('keydown','KeyE');ui.pointer('right','Down');ui.pointer('right','Up');assert.deepEqual(ui.actions,['draw']);ui.key('keyup','KeyE');assert.deepEqual(ui.actions,['draw','shoot']);
 }finally{ui.cleanup();}
 const gun=setup('rifle');try{gun.key('keydown','KeyE');gun.pointer('right','Down');gun.pointer('right','Up');assert.equal(gun.intervals.size,1);gun.key('keyup','KeyE');assert.equal(gun.intervals.size,0);}finally{gun.cleanup();}
});

test('a second pointer on the same hand cannot steal or release a held draw', () => {
  const ui = setup('bow');
  try {
    ui.pointer('right', 'Down', 2);
    ui.pointer('right', 'Down', 3);
    ui.pointer('right', 'Up', 3);
    ui.pointer('right', 'Cancel', 3);
    assert.deepEqual(ui.actions, ['draw']);
    ui.pointer('right', 'Up', 2);
    assert.deepEqual(ui.actions, ['draw', 'shoot']);
  } finally { ui.cleanup(); }
});

test('keyboard listeners remain attached across gameplay renders and equipment changes', () => {
  const ui = setup('bow');
  try {
    ui.render();
    ui.switchGear();
    ui.render();
    assert.deepEqual(ui.keyRegistrations, ['keydown', 'keyup']);
    ui.key('keydown', 'KeyE');
    ui.key('keyup', 'KeyE');
    assert.deepEqual(ui.actions.slice(-2), ['draw', 'shoot']);
  } finally { ui.cleanup(); }
});

test('an outside release ends the same bow draw once, and a missed rifle release stops repeating', () => {
 const bow = setup('bow');
 try {
  bow.pointer('right', 'Down');
  bow.outside('pointerup', 9);
  assert.deepEqual(bow.actions, ['draw']);
  bow.outside('pointerup', 2);
  bow.pointer('right', 'Up');
  assert.deepEqual(bow.actions, ['draw', 'shoot']);
  bow.pointer('right', 'Down');
  bow.outside('pointercancel', 2);
  bow.outside('pointerup', 2);
  assert.deepEqual(bow.actions, ['draw', 'shoot', 'draw', 'cancel']);
 } finally { bow.cleanup(); }
 const rifle = setup('rifle');
 try {
  rifle.pointer('right', 'Down');
  rifle.outside('pointermove', 2, 0);
  assert.equal(rifle.intervals.size, 0);
  assert.deepEqual(rifle.actions, ['shoot', 'cancel']);
 } finally { rifle.cleanup(); }
});

test('one thumb can arc up into a kick, change stance or guide a hand independently of steering',()=>{
 const saved=['window','document'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)] as const);
 const doc=new EventTarget();
 Object.defineProperties(globalThis,{window:{configurable:true,value:new EventTarget()},document:{configurable:true,value:doc}});
 const panel=mountPanelComponent(WildsPlayerActionPad);
 try{
  const log:string[]=[];
  const tree=panel.render({enabled:true,cancelSignal:0,onJump:()=>log.push('jump'),
    onCrouch:()=>log.push('lower'),onJumpKick:hand=>log.push(hand+' kick'),
    onHandGuide:hand=>log.push(hand+' reach'),onHandAction:(hand,action)=>log.push(hand+' '+action)});
  panel.flushEffects();
  log.length=0;
  const group=panelElements(tree).find(node=>node.props.role==='group')!;
  const pad={setPointerCapture(){},style:{setProperty(){},removeProperty(){}},setAttribute(){},querySelector(){return this;}};
  const start=()=> (group.props.onPointerDown as (event:unknown)=>void)({button:0,pointerId:2,clientX:0,clientY:0,target:pad,currentTarget:pad,preventDefault(){}});
  const move=(clientX:number,clientY:number,type='pointermove',pointerId=2)=>
    doc.dispatchEvent(Object.assign(new Event(type),{pointerId,clientX,clientY,pointerType:'touch'}));
  start();move(0,-27);move(-60,-10,'pointermove',1);move(40,0);move(-46,0);move(0,0,'pointerup');
  assert.deepEqual(log,['jump','right kick']);
  start();move(0,32);move(0,0,'pointerup');
  start();move(0,-23);move(0,0,'pointercancel');move(-52,0);
  assert.deepEqual(log,['jump','right kick','lower','jump']);
  start();move(-24,0);move(-50,0,'pointercancel');move(-52,0,'pointerup');
  assert.equal(log.at(-1),'left reach');
  start();move(38,0);move(60,0,'pointerup');
  assert.deepEqual(log.slice(-2),['right reach','right strike']);
  // One continuous touch, simultaneous steering and no extra release hit.
  log.length=0;
  start(); move(39,0); move(40,1); move(-42,0,'pointermove',1);
  assert.deepEqual(log,['right reach','right strike']);
  move(0,0); move(-38,0); move(1,0); move(0,-34); move(35,-28);
  move(0,0); move(0,38); move(0,39); move(0,0); move(38,0);
  move(38,0,'pointerup'); move(0,0); move(39,0);
  assert.deepEqual(log,['right reach','right strike','left reach','left strike',
    'jump','right kick','lower','right reach','right strike']);
  log.length=0;
  start();move(20,0);move(0,0);move(0,-38);move(0,-38,'pointercancel');move(38,-38);
  assert.deepEqual(log,['right reach','jump']);
 }finally{
  panel.unmount();
  for(const [key,descriptor] of saved)if(descriptor)Object.defineProperty(globalThis,key,descriptor);else Reflect.deleteProperty(globalThis,key);
 }
});

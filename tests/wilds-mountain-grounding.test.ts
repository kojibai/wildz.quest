import { createCreatureTraffic } from '../src/features/play/wilds-creature-traffic';
import { readFaunaPosition } from '../src/features/play/wilds-embodied-audio';
import * as faunaWeather from '../src/features/play/wilds-fauna-weather';
import * as company from '../src/features/play/wilds-fauna-company';
import { createWildsResidentSelector } from '../src/features/play/wilds-resident-livestock';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import * as animalEcology from '../src/features/play/wilds-animal-ecology';
import * as presence from '../src/features/play/wilds-presence-motion';
import { appendWildsFaunaBody } from '../src/features/play/wilds-fauna-contact';
import * as faunaMotion from '../src/features/play/wilds-fauna-motion';
import * as faunaModel from '../src/features/play/wilds-fauna-model';
import * as visuals from '../src/features/play/wilds-nourishment-visuals';
import * as picking from '../src/features/play/wilds-nourishment-picking';
import * as materials from '../src/features/play/wilds-nourishment-materials';
import * as interaction from '../src/features/play/wilds-animal-interaction';
import * as kai from '../src/features/play/wilds-kai-runtime';
import * as resourcePlacements from '../src/features/play/wilds-resource-placements';
import * as terrainObstacles from '../src/features/play/wilds-terrain-obstacles';
import * as terrain from '../src/features/play/wilds-terrain-authority';
import * as runtime from '../src/features/play/wilds-site-runtime';
import { admitWildsDiscoveryPhysicalNeighborhood, admitWildsOriginalDiscoveryPhysicalNeighborhood } from '../src/features/play/wilds-discovery-sites';
import { mountFrameComponent } from './support/frame-component-harness';
import { createWildsMovingInstancesRuntime, writeWildsMovingInstances } from '../src/features/play/wilds-moving-instances';

test('moving migration creatures retain their motion while following each local slope',()=>{
  const state=createWildsMovingInstancesRuntime(),matrix=new THREE.Matrix4();let count=0;
  const target={instanceMatrix:{needsUpdate:false},setMatrixAt(_i:number,m:THREE.Matrix4){matrix.copy(m);assert.ok(Math.abs(matrix.elements[13]-(.34+matrix.elements[12]*.5))<1e-7);count++;}};
  for(let i=0;i<60;i++)assert.equal(writeWildsMovingInstances(state,target,9,i/60,false,(x)=>x*.5),state);
  assert.equal(count,540);
});

test('a footprint across four index cells keeps the neighboring ledge separate from center support', () => {
  const spaceId = 'wildz.space.outer.v1' as const;
  const physical = admitWildsDiscoveryPhysicalNeighborhood(0, 0);
  const ridge = (id: string, x: number, y: number) => ({
    id, siteKey: id, spaceId, center: { x, y, z: -16 }, halfExtents: { x: 2, y: 4, z: 2 },
    columns: 2, rows: 2,
    nodes: [[-2,-2],[2,-2],[-2,2],[2,2]].map(([dx,dz]) => ({
      x: x + dx!, z: -16 + dz!, baseY: 0, topY: y + dx! * .5
    }))
  });
  const slope = ridge('slope', -16, 10);
  const ledge = ridge('ledge', -13.875, 15);
  for (const mountainFields of [[slope, ledge], [ledge, slope]]) {
    const site = runtime.prepareWildsSiteRuntime({ ...physical, mountainFields, surfaces: [], climbingLandmarks: [] });
    for (const x of [-16.001, -16, -15.999]) {
      const center = 10 + (x + 16) * .5;
      assert.ok(Math.abs(runtime.wildsSiteRuntimeGroundY(site, spaceId, x, -16, -1) - center) < 1e-9);
      const top = runtime.wildsMountainFootprintTop(site, spaceId, x, -16, .25);
      assert.ok(Math.abs(top - (15 + (x + .25 - ledge.center.x) * .5)) < 1e-6);
      assert.ok(Math.abs(runtime.wildsVisibleFootSupport(site, spaceId, x, -16, -1, center) - center) < 1e-9);
    }
  }
});

test('grove pollinators stay above their rotating mountain path and reset when the field leaves',()=>{
  const physical=admitWildsDiscoveryPhysicalNeighborhood(0,0),position={x:40,z:40};
  const field={id:'mountain:pollinators',siteKey:'pollinators',spaceId:'wildz.space.outer.v1' as const,
    center:{x:40,y:10,z:40},halfExtents:{x:4,y:4,z:4},columns:2,rows:2,
    nodes:[[-4,-4],[4,-4],[-4,4],[4,4]].map(([x,z])=>({x:40+x!,z:40+z!,baseY:0,topY:10+x!*.5}))};
  const siteRuntime=runtime.prepareWildsSiteRuntime({...physical,mountainFields:[field]});
  const mounted=mountFrameComponent('src/features/play/WildsRegenerativeGroveEnvironment.tsx',['GrovePollinators'],{...runtime,Shared:()=>null});
  const props={count:2,geometry:{},material:{},siteRuntime,position,groundY:10};
  const element=mounted.render(props),root=new THREE.Group();
  for(const child of element.props.children){const mesh=new THREE.Mesh();mesh.position.set(...child.props.position as [number,number,number]);root.add(mesh);}
  element.props.ref.current=root;
  for(let frame=0;frame<60;frame++){
    mounted.frame({clock:{elapsedTime:frame/60}});root.updateMatrixWorld(true);
    for(let i=0;i<root.children.length;i++){
      const p=root.children[i]!.getWorldPosition(new THREE.Vector3());
      const ground=runtime.wildsSiteRuntimeGroundY(siteRuntime,'wildz.space.outer.v1',p.x+40,p.z+40,10);
      assert.ok(p.y+10-ground>=1,'pollinators cannot fly through an uphill flower bed');
    }
  }
  mounted.render({...props,siteRuntime:runtime.prepareWildsSiteRuntime({...physical,mountainFields:[]})});mounted.frame({clock:{elapsedTime:2}});
  assert.equal(root.children[0]!.position.y,0);assert.equal(root.children[1]!.position.y,.18);
});

test('hunt impact remains at the mountain animal instead of its old base-land coordinate',()=>{
  const physical=admitWildsOriginalDiscoveryPhysicalNeighborhood(0,0),position={x:40,y:0,z:40};
  const field={id:'mountain:hunt',siteKey:'hunt',spaceId:'wildz.space.outer.v1' as const,
    center:{x:40,y:5,z:40},halfExtents:{x:2,y:5,z:2},columns:2,rows:2,
    nodes:[[-2,-2],[2,-2],[-2,2],[2,2]].map(([x,z])=>({x:40+x!,z:40+z!,baseY:0,topY:10}))};
  const siteRuntime=runtime.prepareWildsSiteRuntime({...physical,mountainFields:[field]});
  const mounted=mountFrameComponent('src/features/play/WildsAnimalHuntEffect.tsx',['WildsAnimalHuntEffect'],{...interaction,...runtime,performance:{now:()=>500}});
  const hunt={position,from:{x:39,y:11,z:40},spaceId:'wildz.space.outer.v1',startedAtMs:100};
  const element=mounted.render({hunt,origin:{current:{x:40,y:10,z:40}},reducedMotion:false,siteRuntime});
  const root=new THREE.Group();element.props.ref.current=root;
  for(const child of element.props.children)child.props.ref.current=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial());
  mounted.frame();assert.ok(Math.abs(root.position.y-.3)<1e-6);
  assert.equal(hunt.position.y,0,'visual grounding leaves the saved command untouched');
});

test('grove trees and flowers independently follow their local mountain height',()=>{
  const physical=admitWildsDiscoveryPhysicalNeighborhood(0,0),p={x:40,y:0,z:40};
  const field={id:'mountain:grove',siteKey:'grove',spaceId:'wildz.space.outer.v1' as const,
    center:{x:p.x,y:10,z:p.z},halfExtents:{x:4,y:4,z:4},columns:2,rows:2,
    nodes:[[-4,-4],[4,-4],[-4,4],[4,4]].map(([x,z])=>({x:p.x+x!,z:p.z+z!,baseY:0,topY:10+x!*.5}))};
  const siteRuntime=runtime.prepareWildsSiteRuntime({...physical,mountainFields:[field]});
  const mounted=mountFrameComponent('src/features/play/WildsRegenerativeGroveEnvironment.tsx',['GroveManifestation'],{
    ...runtime,...terrain,Shared:()=>null,GrovePollinators:()=>null
  });
  const flowerGeometry={};
  const element=mounted.render({grove:{position:p,groveId:'grove:mountain',ecology:{maturity:60,flowers:5,moisture:0,pollinators:1},structures:{hive:0,nursery:0}},
    siteRuntime,groundY:10,geometry:{flower:flowerGeometry},materials:{},position:[0,0,0]});
  const children=element.props.children.flat().filter(Boolean);
  const trees=children.filter((child:any)=>child.type==='group');
  assert.equal(trees.length,6);
  for(const tree of trees) {
    const [x,y,z]=tree.props.position;
    assert.ok(Math.abs(y-(runtime.wildsSiteRuntimeGroundY(siteRuntime,'wildz.space.outer.v1',p.x+x,p.z+z,0)-10))<1e-6);
  }
  // Flower geometry is the distinct shared input, so this also catches foliage
  // left on the old flat site plane while only its central tree was lifted.
  const flowers=children.filter((c:any)=>c?.props.geometry===flowerGeometry);
  assert.equal(flowers.length,5);
  for(const flower of flowers) {
    const [x,y,z]=flower.props.position;
    assert.ok(Math.abs(y-.16-(runtime.wildsSiteRuntimeGroundY(siteRuntime,'wildz.space.outer.v1',p.x+x,p.z+z,0)-10))<1e-6);
  }
});

test('actual animal meshes, selection ring and nearby sound follow mountain skin while their proof anchors stay intact',()=>{
  const animal=Array.from({length:100},(_,i)=>animalEcology.wildsWildAnimalsForTile(i%10-5,Math.floor(i/10)-5)).flat()[0]!;
  assert.ok(animal);
  const p=animal.anchor,physical=admitWildsDiscoveryPhysicalNeighborhood(0,0);
  const field={id:'mountain:fauna',siteKey:'fauna',spaceId:'wildz.space.outer.v1' as const,
    center:{x:p.x,y:p.y+5,z:p.z},halfExtents:{x:2,y:5,z:2},columns:2,rows:2,
    nodes:[[-2,-2],[2,-2],[-2,2],[2,2]].map(([x,z])=>({x:p.x+x!,z:p.z+z!,baseY:p.y,topY:p.y+10+x!*.5}))};
  const siteRuntime=runtime.prepareWildsSiteRuntime({...physical,mountainFields:[field]});
  const audio=new Map(),shapes=['body','limb','tip','apple','leaf'];
  const senses = presence.createWildsPresenceMotion();
  const visitor = {...p,y:p.y+10};
  presence.recordWildsPresenceContact(senses.contact,visitor,field.spaceId,100,'rock',false,false,false);
  const mounted=mountFrameComponent('src/features/play/WildsNourishmentEnvironment.tsx',['WildsNourishmentEnvironment'],{
    readFaunaPosition,
    ...company,...presence,appendWildsFaunaBody,EMPTY_FAUNA_BODIES:[],...animalEcology,...faunaMotion,...faunaModel,...visuals,...picking,...materials,...interaction,...kai,...resourcePlacements,...terrainObstacles,...terrain,...runtime,
    createWildsResidentSelector,useContext:()=>audio,WildsEmbodiedAudioContext:{},performance:{now:()=>100},
    createWildsNourishmentTexture:()=>new THREE.Texture(),CAPACITY:1536,SHAPES:shapes,ANIMAL_SHAPES:shapes.slice(0,3),
    DETAIL:{low:{plants:24,animals:6,livestock:3,segments:8,rings:6},medium:{plants:32,animals:10,livestock:4,segments:10,rings:6}},
    batches:()=>Object.fromEntries(shapes.map(s=>[s,{mesh:null,count:0,picks:[],tones:[],colorsChanged:false}]))
  });
  const projected={...animal,position:p,status:'wild',canHunt:true,canCapture:true,distance:0};
  const element=mounted.render({traffic:createCreatureTraffic(),animals:[projected],presenceMotion:senses,origin:visitor,kaiUPulse:0,siteRuntime,selectedAnimalId:animal.animalId});
  const meshes:THREE.InstancedMesh[]=[];let ring:THREE.Mesh|undefined;
  for(const child of element.props.children.flat().filter(Boolean)){
    if(child.type==='instancedMesh'){const mesh=new THREE.InstancedMesh(...child.props.args as [THREE.BufferGeometry,THREE.Material,number]);child.props.ref(mesh);meshes.push(mesh);}
    if(child.props.name==='selected-landscape-animal'){ring=new THREE.Mesh();child.props.ref.current=ring;}
  }
  const anchor={...animal.anchor};
  mounted.flushEffects();mounted.frame({},1/60);
  const source=audio.get(`fauna:${animal.animalId}`)();
  const expected=runtime.wildsSiteRuntimeGroundY(siteRuntime,'wildz.space.outer.v1',source.position.x,source.position.z,p.y);
  assert.equal(source.position.y,expected,'spatial audio must follow the animal on the mountain');
  assert.equal(senses.attention.animalId, animal.animalId, 'the resident hears the step ten metres above its base terrain');
  assert.equal(senses.attention.y,expected,'the companion looks at the visible animal');
  assert.equal(senses.faunaBodies[0]?.position.y,expected,'contact and hearing agree on the surface');
  assert.ok(Math.abs(ring!.position.y-(expected-(p.y+10)+.025))<1e-6,'selection must follow its visible body');
  const normal=new THREE.Vector3(0,0,1).applyQuaternion(ring!.quaternion);
  assert.ok(normal.distanceTo(new THREE.Vector3(-.5,1,0).normalize())<.0001,'selection lies on the same incline as the feet');
  const limb=meshes.find(m=>m.geometry.type==='CylinderGeometry'&&m.material===meshes[5].material)!;
  const matrix=new THREE.Matrix4();let minY=Infinity;
  const vertex = new THREE.Vector3();
  for (const mesh of meshes.filter(m => m.material === limb.material && m.count)) {
    assert.ok(mesh.boundingSphere, "animal bounds must be ready before sorting");
    const positions = mesh.geometry.getAttribute("position");
    for (let i=0; i<mesh.count; ++i) {
      mesh.getMatrixAt(i,matrix);
      for (let j=0; j<positions.count; ++j) {
        vertex.fromBufferAttribute(positions,j).applyMatrix4(matrix);
        assert.ok(mesh.boundingSphere.containsPoint(vertex), "an inclined joint escaped its picking bound");
      }
    }
  }
  for(let i=0;i<limb.count;i++){limb.getMatrixAt(i,matrix);minY=Math.min(minY,matrix.elements[13]);}
  assert.ok(minY>-.5,'feet must not remain ten metres inside the mountain');
  assert.deepEqual(animal.anchor,anchor,'presentation cannot rewrite the canonical animal');
  // Walk out of view and back. A dirty attribute with no update range
  // makes Three upload the entire 1,536-slot backing store.
  const camera = new THREE.PerspectiveCamera(55,1,.1,15);
  camera.position.set(200,0,200);
  camera.updateMatrixWorld();
  const version = limb.instanceMatrix.version;
  mounted.frame({camera},1/60);
  assert.equal(limb.count,0);
  assert.equal(limb.instanceMatrix.version,version);
  mounted.render({animals:[projected],origin:visitor,kaiUPulse:0,siteRuntime,selectedAnimalId:null});
  mounted.flushEffects();
  assert.equal(limb.count,0,'an immediate selection change must use the same camera');
  assert.equal(limb.instanceMatrix.version,version);
  assert.equal(ring!.visible,false);
  camera.position.set(0,2,6);
  camera.lookAt(0,0,0);
  mounted.frame({camera},1/60);
  assert.ok(limb.count>0);
  assert.ok(limb.instanceMatrix.version>version);
  assert.deepEqual(limb.instanceMatrix.updateRanges,[{start:0,count:limb.count*16}]);
  const reader=audio.get(`fauna:${animal.animalId}`);
  const movedAnimal = { ...projected, distance: .1 };
  let inspected: unknown;
  const nextProps = { animals: [movedAnimal], origin: { ...p, x: p.x + .1, y: p.y + 10 },
    kaiUPulse: 0, siteRuntime, selectedAnimalId: animal.animalId,
    onInspect: (animal: unknown) => { inspected = animal; } };
  const moved = mounted.render(nextProps);
  mounted.flushEffects();
  assert.equal(audio.get(`fauna:${animal.animalId}`),reader,'walking past a resident should keep its audio reader');
  for (let i = 0; i < 3; i++) assert.equal(moved.props.children[i], element.props.children[i]);
  assert.ok(meshes[5]!.count > 0, 'the animal is visible again');
  const click = element.props.children[1][0].props.onClick;
  click({ instanceId: 0, stopPropagation() {} });
  assert.equal(inspected, movedAnimal, 'unchanged mesh binds the current pick and callback');
  inspected = undefined;
  const inactive = mounted.render({ ...nextProps, interactive: false });
  mounted.flushEffects();
  assert.equal(inactive.props.children[1][0].props.onClick, undefined);
  click({ instanceId: 0, stopPropagation() {} });
  assert.equal(inspected, undefined, 'an old event must respect suspension of interaction');
  const lighter = mounted.render({ ...nextProps, qualityTier: "low" });
  const batches = (view: typeof element) => view.props.children[1].map((mesh: {props: {args: unknown[]}}) => mesh.props.args);
  const before = batches(inactive), after = batches(lighter);
  assert.notEqual(after[0][0], before[0][0]);
  assert.equal(after[1][0], before[1][0]);
  assert.equal(after[0][1], before[0][1]);
  mounted.unmount();
  assert.equal(audio.size,0);
});

test('the mounted farm greets only a visible arrival, settles, and welcomes a return',()=>{
  const shapes=['body','limb','tip','apple','leaf'];
  const animalId='local-goat', species='meadow-goat', spaceId='wildz.space.outer.v1';
  const livestock=[{animalId,species,spaceId,position:{x:0,y:0,z:0}}];
  const senses=presence.createWildsPresenceMotion();
  const motion=faunaMotion.projectWildsFaunaMotion(animalId,species,0,.35);
  const origin={x:motion.offset.x+Math.sin(motion.heading)*1.5,y:0,z:motion.offset.z+Math.cos(motion.heading)*1.5};
  let now=0, observed=NaN;
  const mounted=mountFrameComponent('src/features/play/WildsNourishmentEnvironment.tsx',['WildsNourishmentEnvironment'],{
    readFaunaPosition,
    ...company,...presence,...faunaWeather,...faunaMotion,...visuals,...picking,...materials,...interaction,appendWildsFaunaBody,
    createWildsResidentSelector,EMPTY_FAUNA_BODIES:[],useContext:()=>null,WildsEmbodiedAudioContext:{},
    createWildsKaiRuntimeClock:()=>({read:()=>0}),performance:{now:()=>now},
    createFaunaJoints:faunaModel.createFaunaJoints,
    drawWildsFauna:(_species:string,_gait:number,_moving:boolean,_grazing:boolean,_draw:unknown,pose:faunaMotion.WildsFaunaLifePose)=>{observed=pose.headPitch;},
    createWildsNourishmentTexture:()=>new THREE.Texture(),CAPACITY:1536,SHAPES:shapes,ANIMAL_SHAPES:shapes.slice(0,3),
    DETAIL:{medium:{plants:32,animals:10,livestock:4,segments:10,rings:6}},
    batches:()=>Object.fromEntries(shapes.map(s=>[s,{mesh:null,count:0,picks:[],tones:[],colorsChanged:false}]))
  });
  function sample(at:number,player=origin,reducedMotion=false){
    now=at;
    mounted.render({origin:player,spaceId,livestock,presenceMotion:senses,kaiUPulse:0,reducedMotion});
    mounted.flushEffects();
    mounted.frame();
    return observed;
  }
  assert.equal(sample(0),motion.pose.headPitch);
  assert.ok(sample(400)<motion.pose.headPitch);
  assert.equal(sample(3000),motion.pose.headPitch);
  assert.equal(sample(5000),motion.pose.headPitch);
  sample(5500,{x:9,y:0,z:9});
  sample(6000);
  assert.ok(sample(6400)<motion.pose.headPitch);
  assert.equal(sample(6500,origin,true),motion.pose.headPitch);
  assert.equal(sample(6900,origin,true),motion.pose.headPitch);
  assert.equal(senses.attention.animalId,'','a farm visit does not announce a wild find');
  mounted.unmount();
});

test('mounted wildlife answers another species without an explorer cue or a second motion projection',async()=>{
  const {createWildsEnvironmentResponse,recordWildsPassage,settleWildsPassages}=await import('../src/features/play/wilds-environment-response');
  const field=createWildsEnvironmentResponse(), scene=new THREE.Scene();
  const shapes=['body','limb','tip','apple','leaf'];
  const animals=[{animalId:'one',species:'meadow-goat',status:'wild',position:{x:0,y:0,z:0}},
    {animalId:'two',species:'hare',status:'wild',position:{x:0,y:0,z:3}}];
  const observed:number[]=[];
  let now=0,calls=0;
  const motion=faunaMotion.projectWildsFaunaMotion('one','meadow-goat',0,.35);
  const pose=Object.freeze({...motion.pose,locomotion:.35,forage:1});
  const mounted=mountFrameComponent('src/features/play/WildsNourishmentEnvironment.tsx',['WildsNourishmentEnvironment'],{
    readFaunaPosition,
    ...company,...presence,...faunaWeather,...faunaMotion,...visuals,...picking,...materials,...interaction,appendWildsFaunaBody,
    createWildsResidentSelector,EMPTY_FAUNA_BODIES:[],useContext:()=>null,WildsEmbodiedAudioContext:{},
    createWildsKaiRuntimeClock:()=>({read:()=>0}),performance:{now:()=>now},
    projectWildsWildAnimalPosition:(a:typeof animals[number])=>{
      calls++; return {...motion,pose,position:a.position,heading:a.animalId==='one'?0:Math.PI,moving:true};
    },
    recordWildsPassage,wildsFieldForScene:()=>field,
    createFaunaJoints:faunaModel.createFaunaJoints,
    drawWildsFauna:(_species:string,_gait:number,_moving:boolean,_grazing:boolean,_draw:unknown,p:faunaMotion.WildsFaunaLifePose)=>observed.push(p.forage),
    createWildsNourishmentTexture:()=>new THREE.Texture(),CAPACITY:1536,SHAPES:shapes,ANIMAL_SHAPES:shapes.slice(0,3),
    DETAIL:{medium:{plants:32,animals:10,livestock:4,segments:10,rings:6}},
    batches:()=>Object.fromEntries(shapes.map(s=>[s,{mesh:null,count:0,picks:[],tones:[],colorsChanged:false}]))
  });
  const senses=presence.createWildsPresenceMotion();
  const props={animals,origin:{x:8,y:0,z:0},presenceMotion:senses,kaiUPulse:0};
  mounted.render(props);mounted.flushEffects();
  const sample=(t:number)=>{
    now=t;calls=0;observed.length=0;
    settleWildsPassages(field,t,true);
    mounted.frame({scene});
    assert.equal(calls,2);
  };
  sample(0);sample(240);
  assert.ok(observed[0]!<1 && observed[1]===1);
  assert.ok(field.passages[0]!.power>0);
  sample(480);sample(720);
  assert.ok(observed[1]!<1);
  assert.equal(senses.attention.animalId,"");
  mounted.render({...props,reducedMotion:true});mounted.flushEffects();sample(800);
  assert.deepEqual(observed,[1,1]);
  mounted.unmount();
});

test('the invisible flat ridge at Wayfinder Hollow cannot hold boots above the dirt', () => {
  const physical = admitWildsDiscoveryPhysicalNeighborhood(0,0);
  const site = runtime.prepareWildsSiteRuntime(physical);
  const space = 'wildz.space.outer.v1';
  const ground = runtime.wildsSiteRuntimeGroundY(site, space, 72, 48, -Infinity);
  assert.ok(Number.isFinite(ground));
  const soil = ground - .04;
  assert.equal(runtime.wildsVisibleFootSupport(site, space, 72, 48, soil), soil);
  const ridge = physical.mountainFields.find(field => field.nodes.some(node => node.topY > node.baseY + 1))!;
  const peak = ridge.nodes.reduce((a,b) => a.topY > b.topY ? a : b);
  assert.ok(runtime.wildsVisibleFootSupport(site, space, peak.x, peak.z, peak.baseY) >= peak.topY - .00001);
  assert.equal(runtime.wildsSiteRuntimeGroundY(site, space, 72, 48, -Infinity), ground);
});

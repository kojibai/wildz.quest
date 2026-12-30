import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { createWildsRootShade } from "../src/features/play/wilds-root-shade";
import { createWildsFoodLeafGeometry } from "../src/features/play/wilds-nourishment-materials";
import { prepareWildsShadowPrograms } from "../src/features/play/wilds-shadow-programs";
import { prepareWildsFirstDraw, prewarmRestoredWildsScene } from "../src/features/play/wilds-shader-prewarm";

test("the contact mask follows the planted rest pose across tiers, tile rebases and harvest", () => {
  const shade = createWildsRootShade();
  const {data,width} = shade.map.image;
  assert.ok(data);
  const empty = new THREE.InstancedMesh(undefined,undefined,1);
  empty.count = 0;
  const trees = new THREE.InstancedMesh(undefined,undefined,2);
  trees.count = 1;
  const matrix = new THREE.Matrix4();
  function read(radius:number, dx:number) {
    trees.setMatrixAt(0,matrix.makeTranslation(dx,0,0));
    shade.place(radius,trees,trees,empty,empty,empty);
    // Sample the same world point through the shader's patch transform.
    const at = (x:number) => Math.floor(width * ((12*radius+x)*shade.transform.x + shade.transform.y));
    return Array.from(data!.slice(at(0)*width+at(dx)-11,at(0)*width+at(dx)+12));
  }
  const row=read(4,0);
  assert.ok(row[11]>160 && row[15]>10 && row[21]===0);
  assert.deepEqual(read(3,-12),row);
  assert.deepEqual(read(2,12),row);
  assert.equal(shade.map.image.data,data);
  trees.setMatrixAt(0,matrix.makeScale(0,0,0));
  shade.place(4,trees,trees,empty,empty,empty);
  assert.equal(data.some(n => n!==0),false);
  shade.map.dispose();
  trees.dispose();
  empty.dispose();
});

test("folded food leaves use both sides of their vein map in the same eight triangles", () => {
  const g = createWildsFoodLeafGeometry();
  assert.equal(g.index!.count,24);
  const uv=g.getAttribute("uv"), normals=g.getAttribute("normal");
  for (const n of uv.array) assert.ok(n>=0 && n<=1);
  assert.equal(Math.max(...uv.array),1);
  assert.ok(normals.getX(1)*normals.getX(3)<0);
  g.dispose();
});

function fixture() {
  const scene = new THREE.Scene(), camera = new THREE.Camera();
  scene.fog = new THREE.Fog(0,1,2);
  const light = new THREE.DirectionalLight();
  light.castShadow = true;
  const foliage = new THREE.MeshStandardMaterial({side:THREE.DoubleSide, map:new THREE.Texture(), alphaTest:.42});
  const tree = new THREE.InstancedMesh(new THREE.BufferGeometry(),foliage,1);
  tree.castShadow = true;
  const duplicate = tree.clone();
  const hidden = new THREE.Mesh();
  hidden.castShadow = true;
  hidden.visible = false;
  scene.add(tree,duplicate,light,hidden);
  const program = {};
  let releases = 0, compiled = 0, target: THREE.WebGLRenderTarget | null = null;
  const renderer = {
    shadowMap:{enabled:true,type:THREE.PCFShadowMap},
    getRenderTarget:()=>target,
    setRenderTarget:(next:THREE.WebGLRenderTarget|null)=>{target=next;},
    extensions:{has:()=>true,get:()=>({COMPLETION_STATUS_KHR:0x91b1})},
    info:{programs:[{program}]},
    getContext:()=>({isContextLost:()=>false,getProgramParameter:()=>true}),
    compile:(source:THREE.Object3D,view:THREE.Camera,lighting:THREE.Scene)=>{
      if(lighting===scene) return;
      assert.equal(view,camera);
      assert.equal(lighting.fog,null);
      assert.equal(light.parent,scene);
      assert.ok(target);
      assert.equal(source.children.length,1);
      const proxy=source.children[0] as THREE.InstancedMesh<THREE.BufferGeometry,THREE.MeshDepthMaterial>;
      assert.ok(proxy.isInstancedMesh && proxy.material.isMeshDepthMaterial);
      assert.equal(proxy.material.map,foliage.map);
      assert.equal(proxy.material.side,THREE.DoubleSide);
      assert.equal(proxy.material.alphaTest,.42);
      proxy.material.addEventListener("dispose",()=>releases++);
      compiled++;
    }
  } as unknown as THREE.WebGLRenderer;
  return {scene,camera,renderer,tree,foliage,counts:()=>[compiled,releases]};
}

test("one depth link survives until the real first draw without reparenting or drawing a proxy",async()=>{
  const f=fixture();
  let drew=false;
  const stop=prepareWildsFirstDraw(f.renderer,f.scene,f.camera,task=>{task(); return ()=>{};},ok=>{
    assert.ok(ok);
    queueMicrotask(()=>{assert.deepEqual(f.counts(),[1,0]);drew=true;});
  });
  await Promise.resolve();
  assert.ok(drew);
  assert.deepEqual(f.counts(),[1,1]);
  assert.equal(f.tree.parent,f.scene);
  assert.equal(f.tree.material,f.foliage);
  assert.equal(f.renderer.getRenderTarget(),null);
  stop();
  assert.deepEqual(f.counts(),[1,1]);
});

test("context recovery prepares the visible world once and releases the depth pass on draw or interruption", async () => {
  for (const mode of ["draw","loss","unmount","unsupported","failure","lost","during-link"]) {
    const f = fixture();
    let flushed = 0, draws = 0, queries = 0;
    const events: string[] = [];
    const seen: THREE.Object3D[] = [];
    const excluded = new THREE.Mesh();
    excluded.layers.set(2);
    const pick = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ visible: false }));
    const hidden = new THREE.Mesh(pick.geometry, [pick.material]);
    const mixed = new THREE.Mesh(pick.geometry, [pick.material, f.foliage]);
    f.scene.add(excluded,pick,hidden,mixed);
    const after = f.scene.onAfterRender = () => { ++draws; };
    const renderer = {
      ...f.renderer,
      extensions: {has: () => mode !== "unsupported"},
      capabilities: {getMaxAnisotropy: () => { events.push("filter"); return 4; }},
      getContext: () => ({
        isContextLost: () => mode === "lost" || (mode === "during-link" && events.includes("display")),
        getProgramParameter: () => { ++queries; },
        flush: () => { ++flushed; if (mode === "failure") throw Error("interrupted"); }
      }),
      compile(source: THREE.Object3D, camera: THREE.Camera, target: THREE.Scene) {
        events.push(target === f.scene ? "display" : "shadow");
        if (target === f.scene) source.traverse(o => seen.push(o));
        else f.renderer.compile(source, camera, target);
      }
    } as unknown as THREE.WebGLRenderer;
    const cancel = prewarmRestoredWildsScene(renderer, f.scene, f.camera);
    const skipped = mode === "unsupported" || mode === "lost";
    const submitted = !skipped && mode !== "during-link";
    assert.equal(draws,0);
    assert.equal(queries,0);
    assert.equal(flushed,submitted ? 1 : 0);
    assert.deepEqual(events, skipped ? [] : submitted ? ["filter","display","shadow"] : ["filter","display"]);
    assert.deepEqual(seen, skipped ? [] : f.scene.children.filter(o => o instanceof THREE.InstancedMesh || o === mixed));
    assert.ok(pick.visible && !pick.material.visible && pick.parent === f.scene);
    if (mode === "draw" || mode === "loss") {
      assert.deepEqual(f.counts(),[1,0]);
      f.scene.onAfterRender(renderer,f.scene,f.camera,f.tree.geometry,f.foliage,new THREE.Group());
      if (mode === "loss") cancel?.();
      await Promise.resolve();
      assert.equal(draws,1);
      assert.deepEqual(f.counts(),[1,1]);
    }
    cancel?.();
    assert.equal(f.scene.onAfterRender,after);
    assert.deepEqual(f.counts(),submitted ? [1,1] : [0,0]);
  }
});

test("a distant mountain keeps its own prepared depth program until the scene releases it",()=>{
  const f=fixture();
  const depth = new THREE.MeshDepthMaterial({
    map:f.foliage.map, side:f.foliage.side, alphaTest:f.foliage.alphaTest, depthPacking:THREE.RGBADepthPacking
  });
  const ridges = f.scene.children.filter(o => o instanceof THREE.InstancedMesh);
  for (const ridge of ridges) {
    ridge.castShadow = false;
    ridge.customDepthMaterial = depth;
  }
  const release = prepareWildsShadowPrograms(f.renderer,f.scene,f.camera);
  assert.ok(release);
  release();
  assert.deepEqual(f.counts(),[1,0]);
  for (const ridge of ridges) {
    assert.equal(ridge.castShadow,false);
    assert.equal(ridge.material,f.foliage);
    assert.equal(ridge.customDepthMaterial,depth);
  }
  depth.dispose();
  assert.deepEqual(f.counts(),[1,1]);
});

test("a depth material with different flags is left alone and its proxy is temporary",()=>{
  const f=fixture();
  const custom = new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking});
  for (const ridge of f.scene.children.filter(o => o instanceof THREE.InstancedMesh)) {
    ridge.castShadow = false;
    ridge.customDepthMaterial = custom;
  }
  assert.equal(prepareWildsShadowPrograms(f.renderer,f.scene,f.camera),undefined);
  f.tree.castShadow = true;
  prepareWildsShadowPrograms(f.renderer,f.scene,f.camera)?.();
  assert.deepEqual(f.counts(),[1,1]);
  assert.equal(custom.map,null);
  assert.equal(custom.alphaTest,0);
  assert.equal(custom.side,THREE.FrontSide);
  custom.dispose();
});

test("shadow preparation skips offscreen passes and restores the target on driver failure",()=>{
  const f=fixture();
  const other=new THREE.WebGLRenderTarget(1,1);
  f.renderer.setRenderTarget(other);
  assert.equal(prepareWildsShadowPrograms(f.renderer,f.scene,f.camera),undefined);
  assert.equal(f.renderer.getRenderTarget(),other);
  f.renderer.setRenderTarget(null);
  const good=f.renderer.compile;
  f.renderer.compile=(...args)=>{good(...args);throw Error("driver");};
  assert.throws(()=>prepareWildsShadowPrograms(f.renderer,f.scene,f.camera),/driver/);
  assert.deepEqual(f.counts(),[1,1]);
  assert.equal(f.renderer.getRenderTarget(),null);
  other.dispose();
});

test("the meadow fans meet the supporting plane on both halves of a sloped cell", async()=>{
  const {placeMeadowCover} = await import("../src/features/play/wilds-meadow-cover");
  const {wildsTerrainSurfaceTint} = await import("../src/features/play/wilds-place-presentation");
  const {createWildsGrassGeometry} = await import("../src/features/play/wilds-botanical-geometry");
  const {GROUND_CLEARANCE} = await import("../src/features/play/wilds-natural-form");
  const ground = new THREE.BufferGeometry();
  const pos:number[]=[],colors:number[]=[],indices:number[]=[];
  for (let x=0;x<12;x+=2) {
    const start=pos.length/3;
    for (const [dx,dz] of [[0,0],[0,2],[2,0],[2,2]]) {
      pos.push(24+x+dx, .3*(x+dx)-.13*dz,24+dz);
      colors.push(...wildsTerrainSurfaceTint("grass"));
    }
    indices.push(start,start+1,start+2,start+1,start+2,start+3);
  }
  ground.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
  ground.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  ground.setIndex(indices);
  const mesh=new THREE.InstancedMesh(createWildsGrassGeometry(),new THREE.MeshBasicMaterial(),6);
  placeMeadowCover(mesh,ground,0,0,2,[]);
  assert.equal(mesh.count,6);
  const matrix=new THREE.Matrix4(),p=new THREE.Vector3();
  const vertices=mesh.geometry.getAttribute("position");
  const halves=new Set<boolean>();
  for (let i=0;i<mesh.count;i++) {
    mesh.getMatrixAt(i,matrix);
    halves.add(matrix.elements[12]-2*i+matrix.elements[14]>2);
    for (let j=0;j<vertices.count;j++) {
      if (vertices.getY(j)!==0) continue;
      p.fromBufferAttribute(vertices,j).applyMatrix4(matrix);
      assert.ok(Math.abs(p.y-(.3*p.x-.13*p.z-GROUND_CLEARANCE-.022))<1e-5);
    }
  }
  assert.equal(halves.size,2);
  mesh.dispose();
  mesh.material.dispose();
  mesh.geometry.dispose();
  ground.dispose();
});

test("ankle samples follow both displayed triangles across graded and ordinary tile boundaries",async()=>{
  const {createWildsTerrainPatchStream}=await import("../src/features/play/wilds-terrain-stream");
  const {GROUND_CLEARANCE}=await import("../src/features/play/wilds-natural-form");
  const project=createWildsTerrainPatchStream();
  const pad={id:"bed",ownerId:"test",sourceHead:"a",center:{x:13,y:2,z:4},halfExtents:{x:1,z:2},yaw:.4};
  for (const x of [0,1,-1]) {
    const field=project(x,0,2,6,[pad]);
    const p=field.positions, idx=field.indices;
    for (let i=0;i<idx.length;i+=3) {
      const a=idx[i]*3,b=idx[i+1]*3,c=idx[i+2]*3;
      const u=(p[a]+p[b]+p[c])/3+(x-2)*12;
      const v=(p[a+2]+p[b+2]+p[c+2])/3-24;
      const y=(p[a+1]+p[b+1]+p[c+1])/3-GROUND_CLEARANCE;
      assert.ok(Math.abs(field.visibleLoam(u,v)-y)<1e-5);
    }
    assert.ok(Number.isNaN(field.visibleLoam(5000,0)));
  }
});

test("long downhill strides lower the pelvis so both legs can reach the soles",async()=>{
  const {wildsPelvisDrop,writeWildsExplorerFoot,WILDS_EXPLORER_SHIN,WILDS_EXPLORER_THIGH}=await import("../src/features/play/wilds-explorer-footing");
  for(const stride of [-.28,-.17,0,.17,.28]){
    const shift=wildsPelvisDrop(.76,.59,stride);
    for(const height of [.76,.59]){
      const thigh={x:0},shin={x:0},boot={x:0};
      writeWildsExplorerFoot(thigh,shin,boot,height-shift,stride);
      const actual=WILDS_EXPLORER_THIGH*Math.cos(thigh.x)+WILDS_EXPLORER_SHIN*Math.cos(thigh.x+shin.x);
      assert.ok(Math.abs(actual+shift-height)<1e-6);
    }
  }
  assert.equal(wildsPelvisDrop(.58,.56,.15),0);
});

test("a planted boot keeps a sole ring in contact throughout heel strike and toe off",async()=>{
  const {writeWildsRollingFoot,WILDS_EXPLORER_SHIN,WILDS_EXPLORER_THIGH,WILDS_EXPLORER_BOOT_SOLE}=await import("../src/features/play/wilds-explorer-footing");
  for (const running of [true,false]) for(let i=-22;i<=22;i++){
    const thigh={x:0}, shin={x:0}, boot={x:0};
    writeWildsRollingFoot(thigh,shin,boot,.61,i*.01,0,running);
    const pitch=thigh.x+shin.x+boot.x;
    const ankle=.61+WILDS_EXPLORER_BOOT_SOLE-Math.cos(thigh.x)*WILDS_EXPLORER_THIGH-Math.cos(thigh.x+shin.x)*WILDS_EXPLORER_SHIN;
    let gap=Infinity;
    for(let ring=-4;ring<=4;ring++){
      const theta=ring*Math.PI/8;
      const y=Math.max(-.61,-.65*Math.cos(theta))*.07;
      const z=.17*Math.sin(theta)-.055;
      gap=Math.min(gap,ankle+y*Math.cos(pitch)-z*Math.sin(pitch));
    }
    assert.ok(Math.abs(gap)<.0007, String(gap));
  }
});

test("elongated contacts rotate with planted objects and retain shade beneath a canopy", () => {
  const shade = createWildsRootShade();
  const {data, width} = shade.map.image;
  const empty = new THREE.InstancedMesh(undefined,undefined,1);
  empty.count = 0;
  const tree = new THREE.InstancedMesh(undefined,undefined,1);
  const stone = new THREE.InstancedMesh(undefined,undefined,1);
  const matrix = new THREE.Matrix4();
  const read = (dx:number, dz:number) => {
    const origin = Math.floor(width * (24*shade.transform.x + shade.transform.y));
    return data![(origin+dz)*width+origin+dx]!;
  };
  stone.setMatrixAt(0,matrix.makeScale(1,1,.25));
  shade.place(2,empty,empty,empty,stone,empty);
  assert.ok(read(4,0)>50);
  assert.equal(read(0,4),0);
  const center = read(0,0);
  stone.setMatrixAt(0,matrix.makeRotationY(Math.PI/2).scale(new THREE.Vector3(1,1,.25)));
  shade.place(2,empty,empty,empty,stone,empty);
  assert.ok(read(0,4)>50);
  assert.equal(read(4,0),0);
  shade.place(2,empty,tree,empty,stone,empty);
  assert.ok(read(0,0)>center && read(0,0)<255);
  assert.ok(read(4,0)>0);
  shade.place(2,empty,empty,empty,empty,empty);
  assert.equal(data!.some(value=>value!==0),false);
  shade.map.dispose();
  for (const mesh of [empty, tree, stone]) mesh.dispose();
});

test("a single tree cut and regrowth only recomposite its footprint, including overlapping roots", () => {
  const local = createWildsRootShade(), rebuilt = createWildsRootShade();
  const trees = new THREE.InstancedMesh(undefined,undefined,1000);
  const small = new THREE.InstancedMesh(undefined,undefined,2);
  const pose = new THREE.Matrix4();
  for (let i=0;i<1000;i++) {
    trees.setMatrixAt(i,pose.makeRotationY(i).setPosition(i%31*2-30,0,Math.floor(i/31)*2-32));
  }
  small.setMatrixAt(0,pose.makeTranslation(.74,0,.1));
  small.setMatrixAt(1,pose.makeTranslation(-1.2,0,-.3));
  const index=511;
  local.place(3,trees,trees,small,small,small);
  const original=local.map.image.data!.slice();
  for (const scale of [.73,0,2.47,1]) {
    trees.setMatrixAt(index,pose.makeRotationY(index).scale(new THREE.Vector3(scale,scale,scale)).setPosition(0,0,0));
    local.place(3,trees,trees,small,small,small,{mesh:trees,index});
    rebuilt.place(3,trees,trees,small,small,small);
    const pixels=local.map.image.data!;
    assert.deepEqual(pixels,rebuilt.map.image.data);
    const center = 384*(3*12*local.transform.x+local.transform.y)-.5;
    for (let j=0;j<pixels.length;j++) {
      if (Math.abs(j%384-center)>18 || Math.abs(Math.floor(j/384)-center)>18) assert.equal(pixels[j],original[j]);
    }
    if (scale===0) assert.notDeepEqual(pixels,original);
    if (scale===1) assert.deepEqual(pixels,original);
  }
  local.map.dispose(); rebuilt.map.dispose(); trees.dispose(); small.dispose();
});

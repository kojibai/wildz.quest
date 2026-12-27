import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Texture, SRGBColorSpace, NoColorSpace, RepeatWrapping, PerspectiveCamera, Scene, type Mesh, type WebGLRenderer } from 'three';
import { creationMetricUVs, creationRenderUploadBytes } from '../src/features/play/creation/render-geometry';
import { createCreationMaterialLibrary, creationSceneMaterials, prepareCreationSurface } from '../src/features/play/creation/material-library';

test('editor preparation reuses the actual preview maps and shader without drawing or linking in another pass',async()=>{
  const scene=new Scene(),camera=new PerspectiveCamera(),loaded:Texture[]=[];
  const library=createCreationMaterialLibrary({resolution:512,anisotropy:4,stageUploads:true,load:async()=>{
    const texture=new Texture();
    loaded.push(texture);
    return texture;
  }});
  let otherPass=true,parallel=true,compiled=0,disposed=0;
  const renderer={
    extensions:{has:(name:string)=>parallel && name==='KHR_parallel_shader_compile'},
    getRenderTarget:()=>otherPass?{}:null,
    compile(probe:Mesh,view:PerspectiveCamera,lights:Scene){
      assert.equal(view,camera);
      assert.equal(lights,scene);
      assert.equal(probe.parent,null);
      assert.equal(probe.material,library.material('timber'));
      probe.geometry.addEventListener('dispose',()=>disposed++);
      if(++compiled===2)throw Error('context lost');
    }
  } as unknown as Pick<WebGLRenderer,'extensions'|'getRenderTarget'|'compile'>;
  const prepare=()=>prepareCreationSurface(renderer,scene,camera,library,'timber');
  assert.equal(prepare(),false);
  assert.equal(loaded.length,0);
  otherPass=false;
  assert.equal(prepare(),true);
  assert.equal(disposed,1);
  await library.load('timber');
  const uploads:Texture[]=[];
  for(let i=1;i<=3;i++){
    library.uploadNext({initTexture:t=>uploads.push(t)});
    assert.equal(uploads.length,i);
  }
  const wood=library.material('timber');
  assert.deepEqual([wood.map,wood.normalMap,wood.roughnessMap],loaded);
  parallel=false;
  assert.equal(prepare(),true);
  assert.equal(compiled,1);
  parallel=true;
  assert.throws(prepare,/context lost/);
  assert.equal(disposed,2);
  assert.equal(loaded.length,3);
  assert.equal(scene.children.length,0);
  library.dispose();
});
test('metric mapping keeps metre-scale detail across wall sizes and rotations', () => {
  const positions = new Float32Array([0,0,0, 4,0,0, 4,3,0]);
  const normals = new Float32Array([0,0,1, 0,0,1, 0,0,1]);
  assert.deepEqual([...creationMetricUVs(positions,normals)], [0,0,4,0,4,3]);
  const rotated = new Float32Array([0,0,0, 0,0,-4, 0,3,-4]);
  assert.deepEqual([...creationMetricUVs(rotated,new Float32Array([1,0,0,1,0,0,1,0,0]))], [0,0,4,0,4,3]);
  assert.equal(creationRenderUploadBytes({positions,normals}), 102);
  assert.throws(()=>creationMetricUVs(positions,new Float32Array(1)), /geometry/);
});
test('materials load only when requested and reuse the same three maps across all objects', async () => {
  const requests:string[]=[];
  const library=createCreationMaterialLibrary({resolution:256,anisotropy:2,load:async url=>{requests.push(url);return new Texture();}});
  assert.equal(requests.length,0);
  const wood=library.material('timber');
  const materialVersion = wood.version;
  assert.equal(library.material('timber'),wood);
  assert.equal(requests.length,0);
  await Promise.all([library.load('timber'),library.load('timber')]);
  assert.equal(requests.length,3);
  assert.ok(requests.every(url=>url.startsWith('/materials/creation/')&&url.includes('256')));
  assert.equal(wood.map?.colorSpace,SRGBColorSpace);
  assert.equal(wood.normalMap?.colorSpace,NoColorSpace);
  assert.equal(wood.roughnessMap?.colorSpace,NoColorSpace);
  assert.equal(wood.version, materialVersion, 'loading detail must not invalidate the active shader');
  assert.equal(wood.map?.wrapS,RepeatWrapping);
  assert.equal(wood.map?.anisotropy,2);
  assert.equal(library.textureBytes(), 3*Math.ceil(256*256*4*4/3));
  library.dispose();
});
test('failed or late map loads retain the immediate surface and release unused textures', async () => {
  const finishes:((value:Texture)=>void)[]=[];
  const late=new Texture();let disposed=0;late.addEventListener('dispose',()=>disposed++);
  const library=createCreationMaterialLibrary({resolution:256,anisotropy:1,load:()=>new Promise<Texture>(resolve=>{finishes.push(resolve);})});
  const hay=library.material('hay');await library.load('hay');
  assert.ok(hay.map);assert.equal(finishes.length,0);
  const pending=library.load('timber');
  library.dispose();
  // All requests resolve to one test texture; disposal is still idempotent per snapshot.
  finishes.forEach(resolve=>resolve(late));
  await pending;
  assert.equal(disposed,1);
});
test('a read failure leaves the whole fallback coherent and disposes partial downloads', async () => {
  const textures:Texture[]=[];let count=0,disposed=0;
  const library=createCreationMaterialLibrary({resolution:512,anisotropy:1,load:async()=>{if(++count===2)throw Error('offline');const t=new Texture();t.addEventListener('dispose',()=>disposed++);textures.push(t);return t;}});
  const material=library.material('stone'),fallback=material.map,neutralNormal=material.normalMap;
  await library.load('stone');
  assert.equal(material.map,fallback);
  assert.equal(disposed,2);
  assert.ok(neutralNormal);
  assert.equal(material.normalMap,neutralNormal);
  assert.ok(library.textureBytes()<=Math.ceil(128*128*4*4/3));
  library.dispose();
});
test('staged uploads keep the fallback visible until the last detail map and cancel on close',async()=>{
  const loaded:Texture[]=[],submitted:Texture[]=[],disposed:Texture[]=[];
  const renderer={initTexture(texture:Texture){submitted.push(texture);}};
  const library=createCreationMaterialLibrary({resolution:256,anisotropy:1,stageUploads:true,load:async()=>{
    const texture=new Texture();
    texture.addEventListener('dispose',()=>disposed.push(texture));
    loaded.push(texture);
    return texture;
  }});
  const wood=library.material('timber'),fallback=wood.map;
  await library.load('timber');
  for(let i=1;i<=2;i++){
    library.uploadNext(renderer);
    assert.equal(submitted.length,i);
    assert.equal(wood.map,fallback);
  }
  library.uploadNext(renderer);
  assert.deepEqual(submitted,loaded);
  assert.deepEqual([wood.map,wood.normalMap,wood.roughnessMap],loaded);
  await library.load('stone');
  library.uploadNext(renderer);
  library.dispose();
  library.uploadNext(renderer);
  assert.equal(submitted.length,4);
  assert.deepEqual(disposed,loaded);
});
test('preview hands its resident shader and maps to the placed home on the same canvas',()=>{
  const renderer={capabilities:{getMaxAnisotropy:()=>2},info:{render:{frame:1}},initTexture(){}};
  const preview=creationSceneMaterials(renderer,256),endPreview=preview.retain();
  const wood=preview.library.material('timber');
  endPreview();
  const home=creationSceneMaterials(renderer,256),endHome=home.retain();
  assert.equal(home.library.material('timber'),wood);
  assert.notEqual(creationSceneMaterials({...renderer},256),home);
  assert.notEqual(creationSceneMaterials(renderer,512),home);
  endHome();
});

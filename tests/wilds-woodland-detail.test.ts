import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { createWildsNaturalTextureData } from "../src/features/play/wilds-natural-material";
import { createWildsFlowerGeometry, createWildsGrassGeometry } from "../src/features/play/wilds-botanical-geometry";
import { createWildsOrganicGeometry } from "../src/features/play/wilds-organic-geometry";

test("foliage masks have many separated edges and retain coverage in the lower mip levels", () => {
  for (const role of ["grass","canopy"] as const) {
    const pixels = createWildsNaturalTextureData(role);
    assert.deepEqual(pixels,createWildsNaturalTextureData(role));
    const alpha = pixels.filter((_,i) => i%4===3);
    const threshold = role==="grass" ? .36 : .42;
    const coverage = alpha.reduce((sum,a) => sum+a,0)/alpha.length/255;
    assert.ok(coverage>threshold && coverage<.7,role);
    let gaps = 0;
    for (let i=1; i<alpha.length; i++) {
      if (alpha[i]!<threshold*255 && alpha[i-1]!>=threshold*255) gaps++;
    }
    assert.ok(gaps>300,role);
  }
  const grass = createWildsGrassGeometry();
  const uv = grass.getAttribute("uv"), p = grass.getAttribute("position");
  assert.equal(uv.count,36);
  for (let i=0; i<uv.count; i++) assert.equal(uv.getY(i)===0,p.getY(i)===0);
  grass.dispose();
});

test("the five flower cups stay attached to the stem and share the moving grass program", async () => {
  const { createWildsFoliageBreeze } = await import("../src/features/play/use-wilds-foliage-breeze");
  const breeze = createWildsFoliageBreeze();
  assert.equal(breeze.flower, breeze.grass);
  const pixels = createWildsNaturalTextureData("petal");
  const alpha = (u: number, v: number) => pixels[4*(Math.floor(v*128)*128+Math.floor(u*128))+3]!;
  const average = pixels.filter((_, i) => i%4===3).reduce((a,b) => a+b, 0)/(128*128*255);
  assert.ok(average > .36 && average < .6);
  assert.equal(alpha(.5, .52), 255);
  assert.ok(alpha(.5, .935) < 90 && alpha(.615, .935) > 180, "notch between the lobes");
  assert.ok(alpha(.04, .88) < 90 && alpha(.97, .96) < 90, "no rectangular corners");
  const flower = createWildsFlowerGeometry();
  try {
    const positions = flower.getAttribute("position"), uv = flower.getAttribute("uv");
    const normals = flower.getAttribute("normal");
    const vertex = (i: number) => new THREE.Vector3().fromBufferAttribute(positions, i);
    assert.equal(positions.count, 24);
    assert.equal(uv.count, positions.count);
    for (const i of [2,5,8,9,12,15,18,21]) {
      assert.deepEqual(vertex(i), vertex(2));
      assert.equal(uv.getX(i), .5, "zero twisting force at every join");
      assert.equal(alpha(uv.getX(i),uv.getY(i)), 255);
    }
    for (let i=9; i<24; i+=3) {
      const face = new THREE.Triangle(vertex(i),vertex(i+1),vertex(i+2)).getNormal(new THREE.Vector3());
      assert.ok(face.y > 0);
      for (let j=i; j<i+3; j++) assert.ok(face.dot(new THREE.Vector3().fromBufferAttribute(normals,j)) > .65);
    }
  } finally { flower.dispose(); }
});

test("shrubs and trunks stay inside their geometry budgets with closed cut ends", () => {
  const shrub = createWildsOrganicGeometry("shrub",true);
  assert.equal(shrub.getAttribute("position").count,80*3);
  shrub.dispose();
  const trunk = createWildsOrganicGeometry("trunk");
  const p = trunk.getAttribute("position"), indices = trunk.index!.array;
  const uv = trunk.getAttribute("uv"), normals = trunk.getAttribute("normal");
  assert.equal(indices.length,32*3);
  for (const i of [0,7,14]) {
    assert.equal(uv.getX(i),0);
    assert.equal(uv.getX(i+6),1);
    assert.deepEqual(new THREE.Vector3().fromBufferAttribute(normals,i),new THREE.Vector3().fromBufferAttribute(normals,i+6));
  }
  const ends = [0,0];
  const points = [new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3()];
  for (let i=0;i<indices.length;i+=3) {
    const [a,b,c] = points.map((v,j)=>v.fromBufferAttribute(p,indices[i+j]!));
    const face = new THREE.Triangle(a,b,c);
    assert.ok(face.getArea()>.0001);
    if (a!.y===b!.y && a!.y===c!.y) {
      assert.ok(face.getNormal(new THREE.Vector3()).y*a!.y>.59);
      const planar = [0,1,2].map(j => {
        const idx = indices[i+j]!;
        assert.equal(normals.getY(idx), Math.sign(p.getY(idx)));
        assert.ok(uv.getX(idx) > 1.02);
        return new THREE.Vector3(uv.getX(idx),0,uv.getY(idx));
      });
      assert.ok(new THREE.Triangle(...planar).getArea() > .01, "growth rings cannot use a single bark row");
      ends[a!.y>0?1:0]!++;
    }
  }
  assert.deepEqual(ends,[4,4]);
  trunk.dispose();
});

test("meadow roots never rise on approach and only the distant meadow fringe thins", async () => {
  const {createWildsFoliageBreeze} = await import("../src/features/play/use-wilds-foliage-breeze");
  const breeze = createWildsFoliageBreeze();
  function program(compile: THREE.Material["onBeforeCompile"]) {
    const {vertexShader,fragmentShader} = THREE.ShaderLib.standard;
    const shader = {vertexShader,fragmentShader,uniforms:{}} as Parameters<typeof compile>[0];
    compile(shader,{} as THREE.WebGLRenderer);
    return shader;
  }
  const close = program(breeze.cover), field = program(breeze.grass);
  assert.equal(close.vertexShader,field.vertexShader);
  assert.equal(close.fragmentShader,field.fragmentShader);
  assert.equal(close.uniforms.uWildsTracks,field.uniforms.uWildsTracks);
  assert.equal(field.uniforms.uMeadowFringe!.value,0);
  assert.equal(close.uniforms.uMeadowFringe!.value,1);
  assert.doesNotMatch(close.vertexShader,/uCoverDrop|mvPosition\.y\s*[-+]=/);
  assert.match(close.vertexShader,/smoothstep\(324\.00, 552\.25, dot\(root,root\)\)/);
  assert.match(close.fragmentShader,/diffuseColor\.a -= vMeadowFringe;\s*#include <alphatest_fragment>/);
});

test("a full meadow keeps every visible tuft across straight and diagonal tile boundaries", async () => {
  const { placeMeadowCover, MEADOW_EDGE_DISTANCE, MEADOW_INSTANCE_CAPACITY } = await import("../src/features/play/wilds-meadow-cover");
  const { wildsTerrainSurfaceTint } = await import("../src/features/play/wilds-place-presentation");
  const mesh = new THREE.InstancedMesh(new THREE.BufferGeometry(),new THREE.MeshBasicMaterial(),MEADOW_INSTANCE_CAPACITY);
  for (const segments of [6,8]) {
    const geometry = new THREE.BufferGeometry();
    const positions: number[] = [], colors: number[] = [], indices: number[] = [];
    const cells = 5*segments, spacing = 12/segments;
    const tint = wildsTerrainSurfaceTint("grass");
    for (let z=0; z<=cells; z++) for (let x=0; x<=cells; x++) {
      positions.push(x*spacing,0,z*spacing);
      colors.push(...tint);
      if (x<cells && z<cells) {
        const a = z*(cells+1)+x, b = a+cells+1;
        indices.push(a,b,a+1,b,a+1,b+1);
      }
    }
    geometry.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
    geometry.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
    geometry.setIndex(indices);
    function read(x: number,z: number,px: number,pz: number) {
      placeMeadowCover(mesh,geometry,x,z,2,[]);
      assert.ok(mesh.count>9*segments**2 && mesh.count<MEADOW_INSTANCE_CAPACITY);
      const visible = new Map<string,{dx:number;dz:number;pose:number[]}>();
      const matrix = new THREE.Matrix4();
      for (let i=0; i<mesh.count; ++i) {
        mesh.getMatrixAt(i,matrix);
        const m = matrix.elements;
        const dx = m[12]+x*12-px, dz = m[14]+z*12-pz;
        if (Math.hypot(dx,dz)<MEADOW_EDGE_DISTANCE) {
          const cell = Math.floor((dx+px)/spacing)+","+Math.floor((dz+pz)/spacing);
          assert.ok(!visible.has(cell));
          visible.set(cell,{dx,dz,pose:m.slice(0,12)});
        }
      }
      return visible;
    }
    for (const [x,z] of [[1,0],[0,-1],[1,-1],[-1,1]]) {
      const px=6+6*x, pz=6+6*z;
      const before = read(0,0,px,pz);
      assert.ok(before.size>400);
      const after = read(x,z,px,pz);
      assert.equal(after.size,before.size);
      for (const [cell,root] of before) {
        const moved = after.get(cell);
        assert.ok(moved);
        // Tile-local positions are uploaded as Float32, including at 36 m.
        assert.ok(Math.hypot(moved.dx-root.dx,moved.dz-root.dz)<.000004);
        assert.deepEqual(moved.pose,root.pose);
      }
    }
    geometry.dispose();
  }
  mesh.geometry.dispose();
  mesh.material.dispose();
  mesh.dispose();
});

test("shrub roots and worked rocks intersect the ground while their upper surfaces stay exposed", async () => {
  const { wildsStonePose } = await import("../src/features/play/wilds-ecology-placement");
  const { projectWildsResourceBody } = await import("../src/features/play/wilds-work-presentation");
  for (const compact of [true,false]) {
    const shrub = createWildsOrganicGeometry("shrub",compact);
    const p = shrub.getAttribute("position");
    const uv = shrub.getAttribute("uv");
    for (const scale of [.72, 1, 1.34]) {
      let lowest = Infinity, highest = -Infinity;
      for (let i=0;i<p.count;i++) {
        const height = .23 + .38 * scale * p.getY(i);
        if (height < 0 && p.getY(i) < -.55 && Math.abs(uv.getX(i)-.5)<.021) lowest = Math.min(lowest,height);
        assert.ok(uv.getY(i)>=0 && uv.getY(i)<=1);
        highest = Math.max(highest,height);
      }
      assert.ok(lowest < -.02 && highest > .44);
    }
    shrub.dispose();
  }
  const stone = createWildsOrganicGeometry("stone");
  stone.computeBoundingBox();
  for (const scale of [.5, .8, 1, 1.38, 2]) for (let availableCapacity=0; availableCapacity<=6; availableCapacity++) {
    const resourceBody = projectWildsResourceBody({ kind: "stone", capacity: 6, availableCapacity });
    const pose = wildsStonePose({ scale, resourceBody });
    assert.ok(pose.y + pose.scale[1]*stone.boundingBox!.min.y < 0);
    assert.ok(pose.y + pose.scale[1]*stone.boundingBox!.max.y > 0);
    assert.equal(pose.scale[1], .21 * (scale * resourceBody.rock.scale));
  }
  stone.dispose();
});

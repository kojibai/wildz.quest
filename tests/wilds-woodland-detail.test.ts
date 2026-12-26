import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { createWildsNaturalTextureData } from "../src/features/play/wilds-natural-material";
import { createWildsGrassGeometry } from "../src/features/play/wilds-botanical-geometry";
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

test("shrubs and trunks stay inside their geometry budgets with closed cut ends", () => {
  const shrub = createWildsOrganicGeometry("shrub",true);
  assert.equal(shrub.getAttribute("position").count,80*3);
  shrub.dispose();
  const trunk = createWildsOrganicGeometry("trunk");
  const p = trunk.getAttribute("position"), indices = trunk.index!.array;
  assert.equal(indices.length,32*3);
  const ends = [0,0];
  const points = [new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3()];
  for (let i=0;i<indices.length;i+=3) {
    const [a,b,c] = points.map((v,j)=>v.fromBufferAttribute(p,indices[i+j]!));
    const face = new THREE.Triangle(a,b,c);
    assert.ok(face.getArea()>.0001);
    if (a!.y===b!.y && a!.y===c!.y) {
      assert.ok(face.getNormal(new THREE.Vector3()).y*a!.y>.59);
      ends[a!.y>0?1:0]!++;
    }
  }
  assert.deepEqual(ends,[4,4]);
  trunk.dispose();
});

test("the meadow and flower beds share identical grass programs with separate edge falloff", async () => {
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
  assert.equal(field.uniforms.uCoverDrop!.value,0);
  assert.ok(close.uniforms.uCoverDrop!.value>.5);
});

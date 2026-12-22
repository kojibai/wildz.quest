import assert from "node:assert/strict";
import {test} from "node:test";
import {createWildsCaveBatch,createWildsCaveMouth,naturalWildsCaveWalls} from "../src/features/play/wilds-cave-geometry";
test("cave batch preserves exact physical bounds with one geometry and finite texture coordinates",()=>{
  const boxes=Array.from({length:90},(_,i)=>({center:{x:i*.5,y:-4,z:20},halfExtents:{x:.25,y:.08,z:1.5}}));
  const {geometry,origin}=createWildsCaveBatch(boxes,"floor");
  geometry.computeBoundingBox();
  assert.equal(geometry.groups.length,0,"no separate material draw groups");
  assert.equal(geometry.boundingBox!.min.x+origin.x,-.25);
  assert.equal(geometry.boundingBox!.max.x+origin.x,44.75);
  assert.ok([...geometry.getAttribute("uv").array].every(Number.isFinite));
  geometry.dispose();
});
test("natural cave walls leave overlapping chamber connections open",()=>{
  const floors=[{center:{x:0,y:0,z:0},halfExtents:{x:3,y:.1,z:3}},{center:{x:5,y:0,z:0},halfExtents:{x:3,y:.1,z:3}}];
  const walls=naturalWildsCaveWalls(floors,[]);
  assert.ok(walls.length>0);
  assert.ok(!walls.some(w=>w.center.x>1.5&&w.center.x<3.5&&Math.abs(w.center.z)<2.5),"connection remains clear");
});

test("natural mouths have a recessed dark center, irregular grounded rim and stable silhouette",async()=>{
  const {Mesh,MeshBasicMaterial,Raycaster,Vector3}=await import("three");
  const a=createWildsCaveMouth("site:123abc"),b=createWildsCaveMouth("site:123abc"),c=createWildsCaveMouth("site:808aff");
  const points=a.getAttribute("position").array;
  assert.deepEqual(points,b.getAttribute("position").array);
  assert.notDeepEqual(points,c.getAttribute("position").array);
  a.computeBoundingBox();
  assert.ok(a.boundingBox!.min.y< -1.5);
  const mesh=new Mesh(a,new MeshBasicMaterial());
  for(const x of [-.4,.05,.4]){
    const ray=new Raycaster(new Vector3(x,0,3),new Vector3(0,0,-1));
    const [hit]=ray.intersectObject(mesh);
    assert.ok(hit && hit.point.z<-.2);
    assert.ok(a.getAttribute("color").getX(hit.face!.a)<.01);
  }
  mesh.material.dispose();a.dispose();b.dispose();c.dispose();
});

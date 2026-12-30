import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as THREE from "three";
import * as flightPoseModule from "../src/features/play/wilds-explorer-flight-pose";
import { writeWildsExplorerWingFlightPose } from "../src/features/play/wilds-explorer-flight-pose";
import { writeWildsWalkingShoulder, writeWildsWingClearance } from "../src/features/play/wilds-explorer-gait";
import { WILDS_UPPER_ARM_LENGTH, WILDS_FOREARM_LENGTH } from "../src/features/play/wilds-player-actions";
import { flightWingGeometry } from "../src/features/wardrobe/adornments";
import { firstPattern, luxury } from "../src/features/wardrobe/atelier";
import { piece } from "../src/features/wardrobe/styles";

function wing() {
  return { rotation: { x: 0, y: 0, z: 0 } };
}

describe("Wilds explorer powered-flight wing pose", () => {
  it("extends the equipped pair symmetrically, flaps only under power and settles on landing",()=>{
    const left=new THREE.Object3D(),right=new THREE.Object3D();
    left.scale.x=-1;
    const pose=(t:number,air=true,glide=false,motion=1)=>
      writeWildsExplorerWingFlightPose(left,right,air,glide,t,motion,0,true,1/60);
    for(let i=0;i<30;i++)pose(i/60);
    const up=right.rotation.z;
    assert.ok(up>.3 && right.scale.x>1.4);
    for(let i=30;i<70;i++)pose(i/60);
    assert.ok(right.rotation.z<-.15);
    assert.equal(left.rotation.z,-right.rotation.z);
    assert.equal(left.rotation.y,-right.rotation.y);
    assert.equal(left.scale.x,-right.scale.x);
    pose(2,true,false,0);
    const steady=right.rotation.z;
    pose(3,true,false,0);
    assert.equal(right.rotation.z,steady);
    pose(4,true,true);
    assert.equal(right.rotation.z,steady);
    for(let i=0;i<70;i++)pose(5+i/60,false);
    assert.ok(Math.abs(right.rotation.z)<1e-8 && Math.abs(right.scale.x-1)<1e-8);
  });
  it("crosses the signed-pi seam by the shortest turn instead of spinning south", () => {
    const nextFacing = (flightPoseModule as unknown as {
      nextWildsExplorerFacing?: (current: number, target: number, blend: number) => number;
    }).nextWildsExplorerFacing;
    assert.equal(typeof nextFacing, "function");

    const current = Math.PI - .02;
    const target = -Math.PI + .02;
    const next = nextFacing!(current, target, .5);
    assert.ok(Math.abs(next - current) < .03);
    assert.ok(Math.abs(next) > 3);
  });

  it("composes yaw before flight pitch so every compass direction stays upright", () => {
    const writeOrientation = (flightPoseModule as unknown as {
      writeWildsExplorerOrientation?: (
        rotation: THREE.Euler,
        heading: number,
        pitch: number,
        blend: number
      ) => void;
    }).writeWildsExplorerOrientation;
    assert.equal(typeof writeOrientation, "function");

    for (const heading of [-Math.PI, -Math.PI / 2, 0, Math.PI / 2, Math.PI]) {
      const rotation = new THREE.Euler(0, heading, 0);
      writeOrientation!(rotation, heading, -1.12, 1);
      const forward = new THREE.Vector3(0, 0, 1).applyEuler(rotation);
      assert.equal(rotation.order, "YXZ");
      assert.ok(forward.y > .85, `heading ${heading} tipped the explorer backward`);
    }
  });

  it("deploys laterally and flaps symmetrically instead of pointing both wings forward", () => {
    const left = wing();
    const right = wing();
    writeWildsExplorerWingFlightPose(left, right, true, false, 0, 1, 0);
    const firstLeft = left.rotation.z;
    assert.ok(firstLeft > 0);
    assert.ok(right.rotation.z < 0);
    assert.equal(left.rotation.z, -right.rotation.z);
    assert.equal(left.rotation.y, -right.rotation.y);

    writeWildsExplorerWingFlightPose(left, right, true, false, .25, 1, 0);
    assert.notEqual(left.rotation.z, firstLeft);
    assert.equal(left.rotation.z, -right.rotation.z);
    assert.equal(left.rotation.y, -right.rotation.y);
  });

  it("holds a broad stable glide and honors reduced motion", () => {
    const left = wing();
    const right = wing();
    writeWildsExplorerWingFlightPose(left, right, true, true, 1, 1, -.4);
    const glide = { left: { ...left.rotation }, right: { ...right.rotation } };
    writeWildsExplorerWingFlightPose(left, right, true, true, 4, 1, -.4);
    assert.deepEqual(left.rotation, glide.left);
    assert.deepEqual(right.rotation, glide.right);

    writeWildsExplorerWingFlightPose(left, right, true, false, 1, 0, 0);
    const reduced = { left: { ...left.rotation }, right: { ...right.rotation } };
    writeWildsExplorerWingFlightPose(left, right, true, false, 4, 0, 0);
    assert.deepEqual(left.rotation, reduced.left);
    assert.deepEqual(right.rotation, reduced.right);
  });
});

it("retains the wardrobe mount and opens back to its unswept shape on landing", () => {
  const left=new THREE.Object3D(),right=new THREE.Object3D();
  left.position.set(-.115,.24,.24);
  right.position.set(.115,.24,.24);
  for (let frame=0;frame<120;frame++) {
    const air=frame>0 && frame<20;
    writeWildsExplorerWingFlightPose(left,right,air,false,frame/60,1,0,true,1/60);
    assert.equal(left.position.z,.24);
    assert.equal(right.position.z,.24);
    assert.equal(right.rotation.y,-left.rotation.y);
    if (!frame || frame===119) assert.ok(Math.abs(left.rotation.y)<1e-8);
    if (frame===19) assert.ok(left.rotation.y>.15);
  }
});

it("clears the inner plumes through walk and sprint without moving the wing roots", () => {
  const shoulder=new THREE.Object3D(), elbow=new THREE.Object3D(), wrist=new THREE.Object3D();
  shoulder.add(elbow); elbow.add(wrist);
  elbow.position.y=-WILDS_UPPER_ARM_LENGTH;
  wrist.position.y=-WILDS_FOREARM_LENGTH;
  const tri=new THREE.Triangle(),closest=new THREE.Vector3(),bounds=new THREE.Box3();
  for (const theme of [0,16,17]) {
    const samples: {point:THREE.Vector3;radius:number}[]=[];
    for (const runMix of [0,.5,1,1.42]) for (let frame=0;frame<24;frame++) {
      const phase=frame*Math.PI/12, swing=Math.sin(phase)*(.48+.28*runMix);
      writeWildsWalkingShoulder(shoulder.position,1,swing,-Math.cos(phase),1);
      shoulder.rotation.set(-swing,-.04+swing*.13,.076+Math.abs(swing)*.045-swing*.08,"YXZ");
      elbow.rotation.x=.191+.274*runMix+.26*Math.min(1,runMix)+Math.max(0,-Math.sin(phase-.36)*(.42+.21*runMix))*.67;
      writeWildsWingClearance(shoulder,luxury(firstPattern+6*theme)>0);
      if (swing<=0) assert.equal(shoulder.rotation.x,-swing);
      const e=elbow.getWorldPosition(new THREE.Vector3()), w=wrist.getWorldPosition(new THREE.Vector3());
      for (let j=0;j<=10;j++) {
        samples.push({point:shoulder.position.clone().lerp(e,j/10),radius:.085},
          {point:e.clone().lerp(w,j/10),radius:.074});
      }
    }
    for (let form=0;form<6;form++) {
      const geo=flightWingGeometry(piece("a".repeat(64),"wings",firstPattern+theme*6+form));
      geo.translate(.115,.24,.24);
      const pos=geo.getAttribute("position"), index=geo.index;
      for(let i=0;i<(index?.count??pos.count);i+=3){
        let k=i;
        for (const v of [tri.a,tri.b,tri.c]) {
          v.fromBufferAttribute(pos,index?index.getX(k):k);
          k++;
        }
        if (tri.getArea()<1e-10) continue;
        bounds.setFromPoints([tri.a,tri.b,tri.c]);
        for (const {point,radius} of samples) if (bounds.distanceToPoint(point)<radius)
          assert.ok(tri.closestPointToPoint(point,closest).distanceTo(point)>radius, 'arm intersects wing '+theme+'/'+form);
      }
      geo.dispose();
    }
  }
});

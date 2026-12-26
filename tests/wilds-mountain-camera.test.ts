import assert from 'node:assert/strict';
import { test } from 'node:test';
import { admitWildsDiscoveryPhysicalNeighborhood } from '../src/features/play/wilds-discovery-sites';
import { prepareWildsSiteRuntime, wildsSiteRuntimeGroundY, wildsSiteRuntimeDiagnostics, writeWildsMountainCameraPosition } from '../src/features/play/wilds-site-runtime';

test('mountain camera keeps the whole sightline above real admitted mountain triangles',()=>{
  const runtime=prepareWildsSiteRuntime(admitWildsDiscoveryPhysicalNeighborhood(0,0));
  const before=wildsSiteRuntimeDiagnostics(),target={x:0,y:.9,z:0};let checked=0,lifted=0;
  for(const field of runtime.physical.mountainFields.slice(0,4))for(let node=0;node<field.nodes.length;node+=Math.max(1,Math.floor(field.nodes.length/9))) {
    const point=field.nodes[node]!,origin={x:point.x,y:wildsSiteRuntimeGroundY(runtime,field.spaceId,point.x,point.z,point.topY),z:point.z};
    for(let angle=0;angle<12;angle++) {
      const output={x:Math.cos(angle/12*Math.PI*2)*12,y:1.3,z:Math.sin(angle/12*Math.PI*2)*12};
      assert.equal(writeWildsMountainCameraPosition(output,runtime,field.spaceId,origin,target),output);
      const raised={x:Math.cos(angle/12*Math.PI*2)*12,y:1.3,z:Math.sin(angle/12*Math.PI*2)*12};
      const arm={fraction:1,delta:1/60,checkBanks:false,allowLift:true};
      writeWildsMountainCameraPosition(raised,runtime,field.spaceId,origin,target,arm);
      if (raised.y>output.y+.01) lifted++;
      assert.ok(Math.abs(raised.x*output.z-raised.z*output.x)<1e-7,'framing a cliff preserves yaw');
      for(const shot of [output,raised]) for(let step=0;step<=32;step++) {
        const t=step/32,x=origin.x+shot.x*t,z=origin.z+shot.z*t,y=origin.y+target.y+(shot.y-target.y)*t;
        const ground=wildsSiteRuntimeGroundY(runtime,field.spaceId,x,z,Number.NaN);
        if(Number.isFinite(ground))assert.ok(y>=ground+.17999,'camera and intervening view must stay outside the visible skin');
      }
      checked++;
    }
  }
  assert.ok(checked>=100);
  assert.ok(lifted>0,"steep terrain gives the explorer headroom");
  assert.equal(wildsSiteRuntimeDiagnostics().indexBuilds,before.indexBuilds);
  assert.equal(wildsSiteRuntimeDiagnostics().authorityBuilds,before.authorityBuilds);
});

test('camera terrain protection leaves clear, flat, high flight and interior views unchanged',()=>{
  const physical=admitWildsDiscoveryPhysicalNeighborhood(0,0),runtime=prepareWildsSiteRuntime(physical);
  for(const [spaceId,origin,desired] of [
    ['wildz.space.outer.v1',{x:1e5,y:0,z:1e5},{x:.45,y:.9,z:0}],
    ['wildz.space.outer.v1',{x:0,y:1e5,z:0},{x:6,y:3,z:6}],
    ['interior:test',{x:0,y:0,z:0},{x:6,y:1,z:0}]
  ] as const) {
    const output={...desired};writeWildsMountainCameraPosition(output,runtime,spaceId,origin,{x:0,y:.9,z:0});assert.deepEqual(output,desired);
  }
  const empty=prepareWildsSiteRuntime({...physical,mountainFields:[]}),output={x:6,y:1,z:0};
  writeWildsMountainCameraPosition(output,empty,'wildz.space.outer.v1',{x:0,y:0,z:0},{x:0,y:.9,z:0});assert.deepEqual(output,{x:6,y:1,z:0});
});

test('swim and flight camera shorten the shifted sightline, then ease only outward without steering',()=>{
  const physical=admitWildsDiscoveryPhysicalNeighborhood(0,0);
  const runtime=prepareWildsSiteRuntime({...physical,mountainFields:[]});
  const target={x:-.34,y:.6,z:.13};
  const arm={fraction:1,delta:1/60,checkBanks:true};
  const origin={x:0,y:0,z:0};
  const pose=(dy:number)=>{
    const out={x:target.x+4,y:target.y+dy,z:target.z+2};
    writeWildsMountainCameraPosition(out,runtime,'wildz.space.outer.v1',origin,target,arm);
    assert.ok(Math.abs((out.x-target.x)-2*(out.z-target.z))<1e-9);
    assert.ok(Math.abs(out.y-target.y-dy*arm.fraction)<1e-9);
    return out;
  };
  origin.y=30;
  const first=pose(-50);
  assert.ok(arm.fraction>0 && arm.fraction<1);
  const contact=arm.fraction;
  assert.ok(first.y+origin.y>=-8+.18);
  pose(1);
  assert.ok(arm.fraction>contact && arm.fraction<1);
  const released=arm.fraction;
  arm.delta=0;
  pose(1);assert.equal(arm.fraction,released);
  arm.delta=1/60;
  pose(-50);assert.equal(arm.fraction,contact);
  for(let i=0;i<60;i++)pose(1);
  assert.equal(arm.fraction,1);
});

test('repeated orbit rays keep easing, and changes to ground, banks or the view take effect immediately',()=>{
  const physical=admitWildsDiscoveryPhysicalNeighborhood(0,0);
  const empty=prepareWildsSiteRuntime({...physical,mountainFields:[]});
  const filled=prepareWildsSiteRuntime(physical);
  const space='wildz.space.outer.v1', target={x:0,y:.9,z:0};
  const arm={fraction:1,delta:1/60,checkBanks:true,allowLift:true};
  const origin={x:0,y:30,z:0};
  for(const current of [empty,filled,empty]) {
    for(const [x,y,z,banks] of [[2,-50,3,true],[2,-50,3,false],[2,-50,3,true],[2,1,3,true],[3,1,2,true]] as const) {
      arm.checkBanks=banks;
      for(let frame=0;frame<4;frame++){
        const actual={x,y,z}, expected={...actual}, reference={...arm};
        writeWildsMountainCameraPosition(actual,current,space,origin,target,arm);
        writeWildsMountainCameraPosition(expected,current,space,origin,target,reference);
        assert.deepEqual(actual,expected);
        assert.equal(arm.fraction,reference.fraction);
      }
    }
    origin.x+=1;
  }
});

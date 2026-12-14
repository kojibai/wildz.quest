import assert from "node:assert/strict";
import test from "node:test";
import { canWarmWorldModel, warmCompanionMind } from "../src/features/play/creature-mind-runtime";
import { createWildsKaiWeatherSample, writeWildsKaiWeather } from "../src/features/play/wilds-kai-wind";
import { showAmbientMotes } from "../src/features/play/wilds-snow";

test("the large WebGPU worker never starts on Apple touch devices even with an adapter",()=>{
  for (const userAgent of ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X)", "iPad", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"]) {
    assert.equal(canWarmWorldModel({userAgent,maxTouchPoints:5}),false);
    assert.equal(canWarmWorldModel({userAgent,maxTouchPoints:5,deviceMemory:8}),false);
  }
  assert.equal(canWarmWorldModel({userAgent:"Android Mobile"}),false);
  assert.equal(canWarmWorldModel({deviceMemory:4}),false);
  assert.equal(canWarmWorldModel({userAgent:"Macintosh",maxTouchPoints:0}),true);
  assert.equal(canWarmWorldModel({deviceMemory:8}),true);
});

test("on iPhone both field and call skip model preparation before scheduling or reading GPU",()=>{
  const prior=["window","navigator"].map(key=>Object.getOwnPropertyDescriptor(globalThis,key));
  try {
    Object.defineProperty(globalThis,"window",{configurable:true,value:{}});
    Object.defineProperty(globalThis,"navigator",{configurable:true,value:{
      userAgent:"iPhone",get gpu(){throw Error("unexpected adapter access");}
    }});
    assert.equal(warmCompanionMind(),undefined);
    assert.equal(warmCompanionMind(),undefined);
  } finally {
    ["window","navigator"].forEach((key,i)=>{
      if (prior[i]) Object.defineProperty(globalThis,key,prior[i]!);
      else Reflect.deleteProperty(globalThis,key);
    });
  }
});

test("a settled summit never swaps ice for Kai accent particles between showers",()=>{
  const field=createWildsKaiWeatherSample();
  let snow=0,clear=0;
  assert.equal(showAmbientMotes(),false);
  for (let pulse=0;pulse<1500;pulse++) {
    writeWildsKaiWeather(field,pulse*1_000_000,6202,-34219,48);
    assert.equal(showAmbientMotes(field),false);
    if (field.snow) snow++; else clear++;
  }
  assert.ok(snow && clear);
  assert.equal(showAmbientMotes({...field,temperature:.5,snow:false,precipitation:.4}),false);
  assert.equal(showAmbientMotes({...field,temperature:.5,snow:false,precipitation:0}),true);
});

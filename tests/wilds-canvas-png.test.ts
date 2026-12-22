import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeWildsCanvasPng } from "../src/features/play/wilds-canvas-png";

test("map and journal encoding retains the canvas for native fallback and releases each worker",async()=>{
  let closed=0,terminated=0,native=0;
  const result=new Blob(["worker"],{type:"image/png"});
  const canvas={toBlob(done:BlobCallback,type:string){
    native++;
    assert.equal(type,"image/png");
    done(new Blob(["native"],{type}));
  }} as HTMLCanvasElement;
  const keys=["OffscreenCanvas","Worker","createImageBitmap"] as const;
  const saved=keys.map(key=>Object.getOwnPropertyDescriptor(globalThis,key));
  try{
    let fail=false;
    Object.assign(globalThis,{
      OffscreenCanvas:class{convertToBlob(){}},
      createImageBitmap:async(source:unknown)=>{
        assert.equal(source,canvas);
        return {close(){closed++}};
      },
      Worker:class{
        onmessage!:(event:{data:Blob|null})=>void;
        postMessage(pixels:unknown,transfer:unknown[]){assert.deepEqual(transfer,[pixels]);this.onmessage({data:fail?null:result});}
        terminate(){terminated++;}
      }
    });
    assert.equal(await encodeWildsCanvasPng(canvas,"Photo unavailable."),result);
    assert.equal(native,0);
    fail=true;
    assert.equal(await (await encodeWildsCanvasPng(canvas,"Photo unavailable.")).text(),"native");
    assert.equal(closed,2);
    assert.equal(terminated,2);
    Reflect.deleteProperty(globalThis,"Worker");
    assert.equal(await (await encodeWildsCanvasPng(canvas,"Map unavailable.")).text(),"native");
    assert.equal(native,2);
    await assert.rejects(encodeWildsCanvasPng({toBlob(done:BlobCallback){done(null);}} as HTMLCanvasElement,
      "Photo unavailable."),/Photo unavailable/);
  }finally{
    keys.forEach((key,i)=>{
      const original=saved[i];
      if(original) Object.defineProperty(globalThis,key,original);
      else Reflect.deleteProperty(globalThis,key);
    });
  }
});

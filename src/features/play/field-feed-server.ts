import type { FieldUpdate } from "./field-feed";

type Listener=(value:FieldUpdate)=>void;
const rooms=new Map<string,Set<Listener>>();
export function notifyField(room:string,id:string,value:FieldUpdate){
  const listeners=rooms.get(room+"/"+id);
  if(listeners)for(const receive of listeners)receive(value);
}

export function fieldFeed(room:string,id:string,initial:FieldUpdate,signal:AbortSignal){
  const key=room+"/"+id;
  const encoder=new TextEncoder();
  let close:()=>void;
  let cancelled=false;
  return new ReadableStream<Uint8Array>({
    start(controller){
      const listeners=rooms.get(key)??new Set<Listener>();
      rooms.set(key,listeners);
      const send:Listener=value=>{
        if((controller.desiredSize??0)<=0){close();return;}
        controller.enqueue(encoder.encode(JSON.stringify(value)+"\n"));
      };
      const timer=setTimeout(()=>close(),24000);
      close=()=>{
        if(!listeners.delete(send))return;
        if(!listeners.size)rooms.delete(key);
        signal.removeEventListener("abort",close);
        clearTimeout(timer);
        if(!cancelled)controller.close();
      };
      listeners.add(send);
      if(signal.aborted){close();return;}
      signal.addEventListener("abort",close,{once:true});
      send(initial);
    },
    cancel(){cancelled=true;close();}
  },{highWaterMark:4});
}

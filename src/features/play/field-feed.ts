import type { LiveDuel } from "./field-duel-simulation";
import type { WildsMultiplayerSnapshot } from "./multiplayer-ledger";

export type FieldUpdate={live?:LiveDuel; snapshot?:WildsMultiplayerSnapshot|null};
export type WatchField=(id:string,receive:(live:LiveDuel)=>void,signal:AbortSignal)=>Promise<void>;

// Only carries changes already accepted in the room. Commands and snapshots
// continue to work if a proxy buffers the stream or routes it to another node.
export async function readFieldFeed(body:ReadableStream<Uint8Array>,receive:(value:FieldUpdate)=>void){
  const reader=body.getReader();
  const decoder=new TextDecoder();
  let pending="";
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(done)return;
      pending+=decoder.decode(value,{stream:true});
      const lines=pending.split("\n");
      pending=lines.pop()!;
      for(const line of lines)if(line)receive(JSON.parse(line));
    }
  }finally{await reader.cancel().catch(()=>{});}
}

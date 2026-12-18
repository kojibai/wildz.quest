import { useEffect, useState } from "react";
import { parseWildzPlayerCoordinate } from "../../lib/receiz/wildz-player-coordinate";
import { fetchPublicWildzProfile } from "../profile/public-profile-reader";
import type { PublicWildzProfile } from "../profile/public-profile";
import { fieldLookHint, validFieldHint } from "./field-look";

type Visual = NonNullable<PublicWildzProfile["explorer"]>;
const recent=new Map<string,Visual>();
const pending=new Map<string,Promise<Visual|null>>();
function published(handle:string,key:string,hint:string) {
  const held=recent.get(key);
  if(held)return Promise.resolve(held);
  const running=pending.get(key);
  if(running)return running;
  const request=fetchPublicWildzProfile(handle,fetch,{outfit:true,signal:AbortSignal.timeout(8000)})
    .then(profile=>{
      const explorer=profile?.explorer;
      if (!explorer) return null;
      if (fieldLookHint(explorer.look) !== hint) {
        // Older senders only included equipped pieces in their hint.
        if (!explorer.look?.portrait || fieldLookHint({...explorer.look, portrait:undefined}) !== hint) return null;
      }
      if(recent.size>=64)recent.delete(recent.keys().next().value!);
      recent.set(key,explorer);
      return explorer;
    }).catch(()=>null).finally(()=>pending.delete(key));
  pending.set(key,request);
  return request;
}

// Detailed actors only. Never fetch a vault or block a movement tick. The
// owner may still be publishing when their changed outfit first comes in range.
export function useFieldLook(identity:string,hint?:string) {
  const handle=validFieldHint(hint)?parseWildzPlayerCoordinate(identity)?.actorId:undefined;
  const key=handle+"."+hint;
  const [view,setView]=useState<{key:string;visual:Visual}>();
  useEffect(()=>{
    if(!handle || !hint || recent.has(key))return;
    let current=true,attempt=0;
    const load=async()=>{
      const visual=await published(handle,key,hint);
      if(!current)return;
      if(visual)setView({key,visual});
      else if(++attempt<3)timer=setTimeout(load,attempt*5000);
    };
    let timer=setTimeout(load,180);
    return ()=>{current=false;clearTimeout(timer);};
  },[handle,hint,key]);
  return view?.key===key?view.visual:recent.get(key);
}

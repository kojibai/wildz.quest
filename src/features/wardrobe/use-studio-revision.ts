import {useEffect,useState} from "react";

// Notify mounted readers only after the original bytes and heads commit.
export function useStudioRevision(keyId?:string) {
  const [revision,bump]=useState(0);
  useEffect(()=>{
    if(!keyId)return;
    const refresh=()=>bump(n=>n+1);
    const name="wildz:studio:restored:"+keyId;
    window.addEventListener(name,refresh);
    return ()=>window.removeEventListener(name,refresh);
  },[keyId]);
  return revision;
}

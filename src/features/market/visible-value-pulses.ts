import { millisecondsUntilNextKaiPulse } from "../play/kai-klok-moment";

/** One timer per visible gallery. Rejoin the current pulse after backgrounding. */
export function watchValuePulses(refresh:()=>void) {
  let timer:number|undefined;
  const schedule=()=>{
    window.clearTimeout(timer);
    if(document.visibilityState==="visible")timer=window.setTimeout(tick,millisecondsUntilNextKaiPulse()+20);
  };
  function tick(){
    schedule();
    if(document.visibilityState==="visible")refresh();
  }
  schedule();
  document.addEventListener("visibilitychange",tick);
  return ()=>{window.clearTimeout(timer);document.removeEventListener("visibilitychange",tick);};
}

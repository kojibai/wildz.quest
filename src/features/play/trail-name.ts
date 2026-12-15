import { explorerFirstName, personalAddress } from "./wilds-field-reaction";

// A private way to address the explorer, never a profile, proof or handle.
// Store only the chosen name (or an empty "already asked" marker).
type StoragePort = Pick<Storage,"getItem"|"setItem">;
function cleanName(value:string) {
  const name=value.trim().normalize("NFC").replace(/\s+/gu," ");
  if (!name || name.length>32 || !explorerFirstName(name)) return "";
  const parts=name.split(" ");
  if (parts.length>2 || parts.some(word=>!explorerFirstName(word))) return "";
  return name;
}

const introduction=/^(?:please |you can )?(?:call me|my name is|my name['’]s|i go by|i['’]d like to be called)\s+(.+?)\s*[.!]*$/iu;
const decline=/^(?:no|nope|nah|no thanks|maybe later|not now|skip|nothing|never mind|nevermind|i don't know|i'd rather not|don't ask|no name)$/i;
// A bare name is only meaningful as a direct answer. Avoid interpreting
// ordinary conversational acknowledgements or commands as names.
const other=/^(?:i|you|me|my|it|we|that|this|is|what|go|why|how|where|when|who|yes|yeah|yep|sure|ok|okay|hi|hey|hello|thanks|fine|good|great|cool|nice|awesome|amazing|perfect|hungry|sleepy|wait|really|wow|huh|right|alright|weather|listen|follow|run|jump|play|look|bye|well|happy|stop|help|later|back|please|tomorrow|now|again|maybe|something|whatever|anything|tired|ready|no|let's|don't)$/i;
export const nameQuestion="What do you like to be called?";

export function createTrailName(keyId:string, storage:()=>StoragePort, changed:()=>void) {
  const key="wildz:trail-name:"+keyId;
  let saved:string|null=null;
  try { saved=storage().getItem(key); } catch { /* Session only. */ }
  let name=cleanName(saved ?? "");
  let asked=saved!==null;
  let pending:{asset:string;until:number}|undefined;
  function remember(value:string) {
    name=value;
    asked=true;
    try { storage().setItem(key,value); } catch { /* Keep it in this session. */ }
    changed();
  }
  // Preview and final recognition use the same parser. Only the final
  // submission may consume the invitation or commit a preference.
  function resolve(asset:string,message:string) {
    const reply=pending?.asset===asset && pending.until>Date.now();
    const text=message.trim().replace(/[.!]+$/,"").replaceAll("’","'");
    if (reply && decline.test(text)) return {words:"We can leave that for another day."};
    const explicit=introduction.exec(text);
    const candidate=explicit?.[1] ?? (reply ? text.replace(/^(?:it's|i'm|i am) /i,"") : "");
    if (!candidate || (!explicit && (candidate.includes(" ") || other.test(candidate)))) return;
    const chosen=cleanName(candidate);
    if (!chosen || decline.test(candidate) || /^(?:when|later|back|tomorrow|now|again|please|at|in|after)\b/i.test(candidate)) return;
    return {chosen,words:"I'll call you "+chosen+"."};
  }
  return {
    get name(){return name;},
    get canAsk(){return !asked && !name;},
    invited(asset:string) {
      if (name) return;
      pending={asset,until:Date.now()+90000};
      if (!asked) remember("");
    },
    preview(asset:string,message:string) {
      return resolve(asset,message)?.words;
    },
    answer(asset:string,message:string) {
      const response=resolve(asset,message);
      pending=undefined;
      if (response?.chosen) remember(response.chosen);
      return response?.words;
    }
  };
}
export type TrailName = ReturnType<typeof createTrailName>;

export function trailAddress(trail:TrailName|undefined,asset:string,firstName:string,message:string,recent:boolean) {
  const reply=trail?.answer(asset,message);
  if (reply) return {direct:true,words:reply};
  const address=personalAddress(firstName,message,recent);
  if (address?.direct && !firstName) {
    if (trail?.canAsk) {
      trail.invited(asset);
      return {direct:true,words:nameQuestion};
    }
    return {direct:true,words:"I know you by the time we've spent together."};
  }
  return address;
}

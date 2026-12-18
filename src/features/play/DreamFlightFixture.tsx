"use client";
import { watchWildzKai } from "../../lib/receiz/wildz-kai";
import {useEffect,useState} from "react";
import {generateWildzCharacter} from "../identity/wildz-genesis";
import {applyWildsInput,initialPlayState} from "./game-state";
import {createWildsDreamTrial} from "./wilds-dream-trial";
import {observeWildsKaiUPulse} from "./wilds-kai-runtime";
import WildsDreamWorld from "./WildsDreamWorld";
const character=generateWildzCharacter({identityRef:"a".repeat(64),kaiPulse:"1000",gender:"female",version:1});
export function DreamFlightFixture() {
  const [ready, setReady] = useState(false);
  useEffect(() => watchWildzKai(() => setReady(true)), []);
  return ready ? <PreparedFixture /> : <p>Opening Kai…</p>;
}

function PreparedFixture(){
  const [state,set]=useState(()=>applyWildsInput(initialPlayState,{type:"sleep",kaiUPulse:observeWildsKaiUPulse()}));
  const [trial,start]=useState<ReturnType<typeof createWildsDreamTrial>|null>(null);
  const fly=()=>start(createWildsDreamTrial(state.selectedAssetId,observeWildsKaiUPulse()));
  return <main style={{position:"fixed",inset:0}}>
    <button onClick={fly}>Enter dream</button>
    <p>{state.lastEvent}</p>
    {trial && <WildsDreamWorld key={trial.id} trial={trial} party={{character,identityKey:character.identityRef,cards:state.inventory.slice(0,3)}}
      readKaiUPulse={observeWildsKaiUPulse} companionName={state.inventory[0].manifest.name} onExit={()=>{set(current=>applyWildsInput(current,{type:"wake",kaiUPulse:observeWildsKaiUPulse()}));start(null);}}
      resultMessage={state.lastEvent} onComplete={(trial,taps)=>set(current=>applyWildsInput(current,{type:"dream-trial",trial,taps,kaiUPulse:observeWildsKaiUPulse()}))}/>}
  </main>;
}

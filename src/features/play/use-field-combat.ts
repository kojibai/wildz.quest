import { useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { createFieldDriver, type CombatSource, type FieldReadout } from "./field-driver";
import type { FieldMove } from "./field-combat";
import type { BattleStick } from "./wilds-footwork";

const bindings:Record<string,string>={
  KeyW:"up",ArrowUp:"up",KeyA:"left",ArrowLeft:"left",KeyS:"down",ArrowDown:"down",KeyD:"right",ArrowRight:"right",
  Space:"quick",Digit1:"quick",Digit2:"heavy",KeyE:"dodge",ShiftLeft:"guard",ShiftRight:"guard",KeyF:"focus"
};

export function useFieldCombat(stick:BattleStick,source:CombatSource|null){
  const latest=useRef(source);
  const [hud,setHud]=useState<FieldReadout>();
  const id=!source?null:"wild" in source?source.wild.encounterSeed+"/"+source.wild.player.id:source.battle.id+"/"+source.selfId;
  useLayoutEffect(()=>{latest.current=source;});
  useLayoutEffect(()=>{
    const initial=latest.current;
    if(!initial)return;
    const driver=createFieldDriver("wild" in initial?{...initial,dispatch(action){
      const s=latest.current;
      if(s && "wild" in s)s.dispatch(action);
    }}:{...initial,get battle(){
      const s=latest.current;
      return s && "battle" in s?s.battle:initial.battle;
    }},stick,setHud);
    stick.live=driver;
    const input=(event:KeyboardEvent)=>{
      const key=bindings[event.code];
      if(!key||event.metaKey||event.altKey||event.ctrlKey||event.target instanceof HTMLInputElement)return;
      if(event.code==="Space" && event.target instanceof HTMLButtonElement)return;
      event.preventDefault();event.stopImmediatePropagation();
      if(event.type==="keyup"){driver.keys.delete(key);return;}
      if(event.repeat)return;
      driver.keys.add(key);
      if(["quick","heavy","dodge","guard","focus"].includes(key))driver.press(key as FieldMove);
    };
    window.addEventListener("keydown",input,true);
    window.addEventListener("keyup",input,true);
    window.addEventListener("blur",driver.reset);
    document.addEventListener("visibilitychange",driver.reset);
    return ()=>{
      driver.close();
      if(stick.live===driver)stick.live=null;
      window.removeEventListener("keydown",input,true);
      window.removeEventListener("keyup",input,true);
      window.removeEventListener("blur",driver.reset);
      document.removeEventListener("visibilitychange",driver.reset);
    };
  },[id,stick]);
  const release=()=>stick.live?.hold(false);
  return {
    hud, press:(type:FieldMove,direction?:number)=>stick.live?.press(type,direction),
    guard:{onPointerDown(e:PointerEvent<HTMLButtonElement>){
      if(e.button!==0)return;
      e.currentTarget.setPointerCapture(e.pointerId);stick.live?.hold(true);
    },onPointerUp:release,onPointerCancel:release,onLostPointerCapture:release},
    flush:()=>stick.live?.flush()
  };
}

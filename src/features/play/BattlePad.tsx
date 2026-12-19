import { useEffect, useRef, type PointerEvent, type MouseEvent } from "react";
import { ChevronLeft, ChevronRight, ChevronUp, ChevronDown } from "lucide-react";
import { CROSS_WINDOW_MS, type BattleStick, type Flank } from "./wilds-footwork";
import styles from "./WildsBattle.module.css";

// Mobile browsers can suppress the compatibility click for a second
// finger. Route that press through the same enabled button exactly once.
export function useCombatPress(stick?:BattleStick) {
  const pressed = useRef(new WeakSet<HTMLButtonElement>());
  return {
    onPointerDownCapture(event:PointerEvent<HTMLElement>) {
      const button = (event.target as Element).closest<HTMLButtonElement>("button:enabled");
      if (!button || event.button !== 0) return;
      if(button.matches(".mortal-arena-guard,.mortal-arena-flee"))return;
      if(stick)stick.used=true;
      event.preventDefault();
      pressed.current.add(button);
      button.click();
    },
    onClickCapture(event:MouseEvent<HTMLElement>) {
      const button = (event.target as Element).closest<HTMLButtonElement>("button");
      if (event.detail && button && pressed.current.delete(button)) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
  };
}

export function useBattleButtons(stick:BattleStick) {
  const group = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let pulse:Animation | undefined;
    stick.flash = () => {
      const key = group.current?.querySelector("button:nth-child(2):enabled > :first-child");
      if (!key) return;
      pulse?.cancel();
      pulse = key.animate([
        {borderColor:"#fff2ac",boxShadow:"0 0 18px #ffcf7399", color:"#fff2ac"},
        {borderColor:"#ffe592",offset:.68},
        {}
      ], CROSS_WINDOW_MS);
    };
    return () => { stick.flash=null; pulse?.cancel(); };
  }, [stick]);
  return {
    ref:group,
    ...useCombatPress(stick)
  };
}

export function BattlePad({stick, enabled, onDodge, hint}: {
  stick:BattleStick; enabled:boolean; onDodge:(direction:Flank)=>void; hint:string;
}) {
  const pointer = useRef<number | null>(null);
  const knob = useRef<HTMLSpanElement>(null);
  const center = useRef({x:0,y:0});
  useEffect(() => {
    const reset = () => {
      pointer.current = null;
      stick.x = stick.z = 0;
      stick.follow = stick.windup = null;
      if (knob.current) knob.current.style.transform = "";
    };
    window.addEventListener("blur", reset);
    document.addEventListener("visibilitychange",reset);
    return () => {
      reset();
      window.removeEventListener("blur",reset);
      document.removeEventListener("visibilitychange",reset);
    };
  }, [stick]);
  const steer = (event:PointerEvent<HTMLDivElement>) => {
    if (pointer.current !== event.pointerId) return;
    const dx = event.clientX-center.current.x, dy = event.clientY-center.current.y;
    const scale = Math.max(28,Math.hypot(dx,dy));
    stick.x = dx/scale; stick.z = dy/scale;
    knob.current!.style.transform = `translate3d(${stick.x*23}px,${stick.z*23}px,0)`;
  };
  const release = (event:PointerEvent<HTMLDivElement>) => {
    if (pointer.current !== event.pointerId) return;
    const {x,z,used} = stick;
    stick.x = stick.z = 0; pointer.current = null;
    knob.current!.style.transform = "";
    if (enabled && !used && event.type === "pointerup" && Math.abs(x) > .6 && Math.abs(x) > Math.abs(z)) onDodge(x<0?-1:1);
  };
  return <div className={styles.pad}>
    <div className={styles.stick} role="group" aria-label="Move. Push up with a strike for power. Step back or sideways just before impact to soften a hit. Flick sideways to dodge."
      onPointerDown={event => {
        if (pointer.current !== null || event.button !== 0) return;
        const rect = event.currentTarget.getBoundingClientRect();
        center.current = {x:rect.x+rect.width/2,y:rect.y+rect.height/2};
        event.currentTarget.setPointerCapture(event.pointerId);
        pointer.current = event.pointerId; stick.used = false;
        steer(event);
      }} onPointerMove={steer} onPointerCancel={release} onPointerUp={release} onLostPointerCapture={release}>
      <ChevronUp size={14}/><ChevronDown size={14}/>
      {([-1,1] as const).map(dir => <button key={dir} type="button" aria-label={dir<0?"Dodge left":"Dodge right"}
        aria-disabled={!enabled} onClick={event=>{if (enabled && event.detail === 0) onDodge(dir);}}>
        {dir<0?<ChevronLeft size={18}/>:<ChevronRight size={18}/>}
      </button>)}
      <span ref={knob}/>
    </div>
    <small>{hint}</small>
  </div>;
}

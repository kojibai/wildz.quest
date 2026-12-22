"use client";

import {useEffect,useRef} from "react";
import {watchRadioWave} from "./wildz-radio-signal";

const heights=[5,12,18,10,5];
// Low end at the center, upper harmonics toward the edges.
const bands=[4,2,1,3,5];

export function RadioWave({playing,size=22}:{playing:boolean;size?:number}){
  const ref=useRef<SVGSVGElement>(null);
  useEffect(()=>{
    const svg=ref.current;
    if(!playing || !svg)return;
    const motion=window.matchMedia("(prefers-reduced-motion: reduce)");
    const bars=svg.querySelectorAll("rect");
    let stop:(()=>void)|undefined;
    function reset(){
      stop?.();
      bars.forEach(bar=>bar.style.removeProperty("transform"));
    }
    function sync(){
      reset();
      if(motion.matches)return;
      stop=watchRadioWave(bins=>{
        for(let i=0;i<bars.length;i++){
          const energy=bins[bands[i]!]!/255;
          const height=4+(i===2?16:i%2?13:9)*energy**3;
          bars[i]!.style.transform="scaleY("+(height/heights[i]!).toFixed(2)+")";
        }
      });
    }
    sync();
    motion.addEventListener("change",sync);
    return ()=>{motion.removeEventListener("change",sync);reset();};
  },[playing]);
  return <svg ref={ref} viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true">
    {heights.map((height,i)=><rect key={i} x={2+i*4.5} y={12-height/2} width={2} height={height} rx={1}
      style={{transformOrigin:"center",transition:"transform 105ms ease-out"}}/>)}
  </svg>;
}

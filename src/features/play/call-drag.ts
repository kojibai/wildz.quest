import { useCallback, useLayoutEffect, useRef, type PointerEvent, type KeyboardEvent, type RefObject } from "react";

const clamp = (n:number) => Math.min(1, Math.max(0,n));

// Keep the tile in the same relative spot across rotation and viewport changes.
// Only the handle captures a pointer. Movement outside it belongs to the world.
export function useCallDrag(tile:RefObject<HTMLElement|null>, bounds:RefObject<HTMLElement|null>, enabled:boolean, initialY:number) {
  const point=useRef({x:1,y:initialY});
  const drag=useRef<{id:number; x:number; y:number; left:number; top:number}|null>(null);
  const place=useCallback(()=>{
    const element=tile.current, area=bounds.current;
    if (!element || !area) return;
    element.style.left=Math.round(point.current.x*Math.max(0,area.clientWidth-element.offsetWidth))+"px";
    element.style.top=Math.round(point.current.y*Math.max(0,area.clientHeight-element.offsetHeight))+"px";
  },[tile,bounds]);
  useLayoutEffect(()=>{
    const element=tile.current, area=bounds.current;
    if (!enabled || !element || !area) return;
    place();
    const observer=new ResizeObserver(place);
    observer.observe(area);
    observer.observe(element);
    return ()=>{
      observer.disconnect();
      element.style.removeProperty("left");
      element.style.removeProperty("top");
      drag.current=null;
    };
  },[enabled,tile,bounds,place]);
  return {
    onPointerDown(e:PointerEvent<HTMLElement>){
      if (!enabled || !tile.current || !e.isPrimary || e.button!==0) return;
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,left:tile.current.offsetLeft,top:tile.current.offsetTop};
    },
    onPointerMove(e:PointerEvent<HTMLElement>){
      const start=drag.current,area=bounds.current,element=tile.current;
      if (!start || start.id!==e.pointerId || !area || !element) return;
      e.stopPropagation();
      point.current.x=clamp((start.left+e.clientX-start.x)/Math.max(1,area.clientWidth-element.offsetWidth));
      point.current.y=clamp((start.top+e.clientY-start.y)/Math.max(1,area.clientHeight-element.offsetHeight));
      place();
    },
    onLostPointerCapture(){drag.current=null;},
    onKeyDown(e:KeyboardEvent<HTMLElement>){
      if (!enabled || !e.key.startsWith("Arrow")) return;
      e.preventDefault();
      e.stopPropagation();
      const p=point.current;
      p.x=clamp(p.x+(e.key==="ArrowRight" ? .1 : e.key==="ArrowLeft" ? -.1 : 0));
      p.y=clamp(p.y+(e.key==="ArrowDown" ? .1 : e.key==="ArrowUp" ? -.1 : 0));
      place();
    }
  };
}

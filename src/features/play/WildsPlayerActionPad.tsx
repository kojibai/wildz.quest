"use client";

import { useEffect, useMemo, useRef, type PointerEvent as ReactPointerEvent } from "react";
import { Crosshair, Target, Hammer, Undo2 } from 'lucide-react';
import {wildsEquipmentHandLabel,type WildsEquipmentControls} from './wilds-equipment-controls';
import {classifyHandStroke, composePadMotion, type PadMotion, type HandGuide} from "./wilds-player-actions";
import {wildsPlayerActionKey} from "./player-action-key";

export type WildsPlayerHand = "left" | "right";
export type WildsPlayerHandIntent = "strike" | "grab" | "aim" | "release-aim" | "draw" | "shoot" | "use" | "unequip" | "cancel";

function HandIcon({side}: {side: WildsPlayerHand}) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" style={side === "left" ? {transform: "scaleX(-1)"} : undefined}>
    <path d="M6 12V6a2 2 0 0 1 4 0v5M10 6a2 2 0 0 1 4 0v5M14 7a2 2 0 0 1 4 0v5M18 9a2 2 0 0 1 3 1.7V15c0 3-2 5-5 5H10c-2 0-3-1-4-3l-3-4a1.8 1.8 0 0 1 2.5-2.5L8 13" />
  </svg>;
}

function JumpIcon() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="m7 11 5-5 5 5M7 18l5-5 5 5" />
  </svg>;
}

function CrouchIcon({lowered}: {lowered: boolean}) {
  return <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
    <circle cx="16.25" cy="5.25" r="2.35" fill={lowered ? "#ffdf91" : "currentColor"} />
    <path d="M6.9 13.1 10 8.5c.8-1.16 2-1.62 3.24-1.01l1.02.5c.73.36 1.07 1.22.64 1.96l-2.26 3.6-3.69 1.67c-1.43.6-2.92-.76-2.05-2.12Z" />
    <g fill="none" stroke="currentColor" strokeWidth="2.15" strokeLinecap="round" strokeLinejoin="round">
      <path d="m12.8 8.95 3.1 3.1 4.4-1.25M11 14l4.85 1.12-2.1 4.76h3.1" />
      <path d="m8.1 14.5-3.25 4.8h4.4" />
    </g>
  </svg>;
}

/** One controller housing; pointer cancellation never becomes an action. */
export function WildsPlayerActionPad({enabled, cancelSignal, equipment, onJump, onJumpKick, onHandAction, onHandGuide, onPadMotion, padDirection, crouched, onCrouch, ledgeStage}: {
  enabled: boolean;
  cancelSignal: number;
  onJump?: () => void;
  onJumpKick?: (hand:WildsPlayerHand) => void;
  crouched?: boolean;
  onCrouch?: () => void;
  padDirection?: React.RefObject<{x:number;z:number}>;
  onPadMotion?: (motion: PadMotion) => void;
  onHandGuide?: (hand: WildsPlayerHand, guide: HandGuide) => void;
  onHandAction?: (hand: WildsPlayerHand, intent: WildsPlayerHandIntent) => void;
  equipment?:WildsEquipmentControls;
  ledgeStage?: 'hang' | 'mantle' | null;
}) {
  const presses = useRef<Record<WildsPlayerHand, {pointerId: number; startedAt: number; x:number; y:number; button:HTMLButtonElement; pad?:HTMLElement; guide?:HandGuide} | null>>({left: null, right: null});
  const chains = useRef(useMemo(() => new Map<number,PadMotion>(), []));
  const strokeMotion = (id:number, x:number, y:number, started:number, pressure:number, guide?:HandGuide) => {
    const now = performance.now();
    const next = composePadMotion(chains.current.get(id), now, x, y, padDirection?.current, now-started, pressure);
    chains.current.set(id,next);
    if (guide) guide.motion=next;
    onPadMotion?.(next);
  };
  const pointerClick = useRef<Record<WildsPlayerHand,boolean>>({left:false,right:false});
  const repeatFire=useRef<ReturnType<typeof setInterval>|null>(null);
  const currentAction=useRef(onHandAction);currentAction.current=onHandAction;
  const heldKeys=useRef(useMemo(() => new Set<string>(), []));
  const gearHolders=useRef(useMemo(() => ({left:new Set<string>(),right:new Set<string>()}), []));
  const ranged=equipment?.mode==='bow'||equipment?.mode==='rifle';
  const resetPress = (hand: WildsPlayerHand) => {
    const press = presses.current[hand];
    if (!press) return;
    if (press.guide) press.guide.released = performance.now();
    press.button.style?.removeProperty("--hand-x");
    press.button.style?.removeProperty("--hand-y");
    press.button.removeAttribute?.("data-guiding");
    presses.current[hand] = null;
  };
  const arc = useRef<{
    id:number; x:number; y:number; pad:HTMLElement; stage:"center"|"jump"|"spent"; started:number; turnX:number; turnY:number;
  } | null>(null);
  const endArc = () => {
    arc.current?.pad.style.removeProperty("--hub-x");
    arc.current?.pad.style.removeProperty("--hub-y");
    arc.current = null;
  };
  // A held thumb can return through neutral or turn into another
  // sector. Keep the same pointer captured and never poll a held pose.
  const startArc = (event:ReactPointerEvent<HTMLElement>, stage:"center"|"jump"|"spent") => {
    if (!enabled || event.button !== 0 || arc.current || equipment || ledgeStage) return;
    const pad = stage==="center" ? event.currentTarget : event.currentTarget.parentElement;
    if (!pad) return;
    event.preventDefault();
    const box = stage==="center" ? null : pad.getBoundingClientRect?.();
    const x = box ? box.left + box.width/2 : event.clientX;
    const y = box ? box.top + box.height/2 : event.clientY;
    arc.current = {id:event.pointerId, x, y, pad, stage, started:performance.now(),
      turnX:stage==="jump"?event.clientX-x:0, turnY:stage==="spent"?1:0};
    if (stage!=="center") strokeMotion(event.pointerId,0,stage==="jump"?-40:40,arc.current.started,event.pressure);
    try {event.currentTarget.setPointerCapture(event.pointerId);} catch { /* Document listeners still own release. */ }
  };
  const moveArc = (event:PointerEvent) => {
    const a = arc.current!;
    const x=event.clientX-a.x, y=event.clientY-a.y;
    const distance=Math.hypot(x,y);
    if (!Number.isFinite(distance)) return;
    const now=performance.now(), scale=11/Math.max(30,distance);
    a.pad.style.setProperty("--hub-x",x*scale+"px");
    a.pad.style.setProperty("--hub-y",y*scale+"px");
    if (distance<=10) {
      a.stage="center";
      a.started=now;
      return;
    }
    if (a.stage==="jump") {
      // A sideways turn just after takeoff makes a kick. A slow
      // sweep after landing can start the next move instead.
      if (now-a.started<440 && !(y>=20 && y>Math.abs(x))) {
        if (Math.abs(x-a.turnX)<27) return;
        strokeMotion(a.id,x,y,a.started,event.pressure);
        onJumpKick?.(x<a.turnX?"left":"right");
        a.stage="spent";
        a.turnX=x/distance; a.turnY=y/distance; a.started=now;
        return;
      }
      a.stage="spent";
      a.turnX=0; a.turnY=-1;
    }
    if (a.stage==="spent") {
      // About 70 degrees of deliberate change. Ignore jitter at the
      // rim and coalesced events from the stroke we just accepted.
      if (distance<24 || now-a.started<90 || x*a.turnX+y*a.turnY>distance*.34) return;
      a.stage="center";
      a.started=now;
    }
    if (distance<17) return;
    if (Math.abs(y)>Math.abs(x)) {
      strokeMotion(a.id,x,y,a.started,event.pressure);
      a.started=now;
      if (y>0) {
        a.stage="spent"; a.turnX=x/distance; a.turnY=y/distance;
        onCrouch?.();
      } else {
        a.stage="jump"; a.turnX=x;
        onJump?.();
      }
      return;
    }
    const hand=x<0?"left":"right";
    if (presses.current[hand] || !onHandAction || !onHandGuide) return;
    const button=a.pad.querySelector<HTMLButtonElement>(".wildz-player-hand.is-"+hand);
    if (!button) return;
    endArc();
    presses.current[hand]={button,pad:a.pad,pointerId:a.id,x:a.x,y:a.y,startedAt:Math.max(a.started,now-75)};
  };
  const moveHand = (event: PointerEvent) => {
    if (arc.current?.id===event.pointerId && enabled && !equipment && !ledgeStage) moveArc(event);
    const hand = presses.current.left?.pointerId === event.pointerId ? "left"
      : presses.current.right?.pointerId === event.pointerId ? "right" : null;
    if (!hand || !enabled || equipment || ledgeStage || !onHandGuide) return;
    const press = presses.current[hand]!;
    const x = event.clientX - press.x, y = event.clientY - press.y;
    const distance = Math.hypot(x,y);
    if (!Number.isFinite(distance) || (!press.guide && distance < 7)) return;
    const pad = press.pad ?? press.button.parentElement;
    if (press.guide && pad && distance<=10 && !arc.current) {
      resetPress(hand);
      arc.current={id:event.pointerId, x:press.x, y:press.y, pad,
        stage:"center", started:performance.now(), turnX:0, turnY:0};
      return;
    }
    if (!press.guide) {
      press.guide = {side:hand==="left"?-1:1, x,y, started:performance.now()};
      press.button.setAttribute("data-guiding","true");
      onHandGuide(hand,press.guide);
    }
    press.guide.x=x;
    press.guide.y=y;
    const now = performance.now();
    const stroke = classifyHandStroke(press.guide, now-press.startedAt);
    if (stroke && distance>=30 && !arc.current && pad) {
      // Commit while the finger is down. Detach this guide so later
      // samples cannot bend the strike or fire it again on pointerup.
      press.guide.stroke=stroke;
      strokeMotion(event.pointerId,x,y,press.startedAt,event.pressure,press.guide);
      resetPress(hand);
      arc.current={id:event.pointerId, x:press.x, y:press.y, pad,
        stage:"spent", started:now, turnX:x/distance, turnY:y/distance};
      onHandAction?.(hand,"strike");
      return;
    }
    const scale = 8 / Math.max(42, distance);
    press.button.style.setProperty("--hand-x",x*scale+"px");
    press.button.style.setProperty("--hand-y",y*scale+"px");
  };
  const pointerMove = useRef(moveHand);
  pointerMove.current=moveHand;
  const stop=()=>{chains.current.clear();endArc();if(repeatFire.current!==null)clearInterval(repeatFire.current);repeatFire.current=null;heldKeys.current.clear();gearHolders.current.left.clear();gearHolders.current.right.clear();resetPress("left");resetPress("right");currentAction.current?.('left','cancel');};
  const pressGear=(hand:WildsPlayerHand,holder:string)=>{
    if(!ranged)return false;
    const holders=gearHolders.current[hand];if(holders.has(holder))return true;const first=holders.size===0;holders.add(holder);if(!first)return true;
    if(hand==='left')onHandAction?.(hand,'aim');
    else if(equipment?.mode==='bow')onHandAction?.(hand,'draw');
    else {onHandAction?.(hand,'shoot');if(repeatFire.current===null)repeatFire.current=setInterval(()=>currentAction.current?.('right','shoot'),450);}
    return true;
  };
  const releaseGear=(hand:WildsPlayerHand,holder:string)=>{
    if(!ranged)return false;
    const holders=gearHolders.current[hand];if(!holders.delete(holder)||holders.size)return true;
    if(hand==='left')onHandAction?.(hand,'release-aim');
    else {if(repeatFire.current!==null)clearInterval(repeatFire.current);repeatFire.current=null;if(equipment?.mode==='bow')onHandAction?.(hand,'shoot');}
    return true;
  };
  const finishPointer = (pointerId: number, cancelled: boolean) => {
    if (arc.current?.id===pointerId) endArc();
    const prior = chains.current.get(pointerId);
    chains.current.delete(pointerId);
    const hand = presses.current.left?.pointerId === pointerId ? 'left'
      : presses.current.right?.pointerId === pointerId ? 'right' : null;
    if (!hand) return;
    if (cancelled || !enabled) { if (ranged) stop(); else resetPress(hand); return; }
    const press = presses.current[hand]!;
    resetPress(hand);
    if (press.guide) {
      press.guide.stroke = classifyHandStroke(press.guide,performance.now()-press.startedAt);
      if (press.guide.stroke) {
        const {x,y}=press.guide;
        const now=performance.now();
        press.guide.motion=composePadMotion(prior,now,x,y,padDirection?.current,now-press.startedAt);
        onPadMotion?.(press.guide.motion);
        onHandAction?.(hand,"strike");
      }
      return;
    }
    if (releaseGear(hand, `pointer:${pointerId}`)) return;
    const holding = performance.now() - press.startedAt >= 350;
    onHandAction?.(hand, holding ? 'grab' : equipment?.mode === 'tool' && equipment.hand === hand ? 'use' : 'strike');
  };
  const pointerFinish = useRef(finishPointer);
  pointerFinish.current = finishPointer;
  const latestStop=useRef(stop);
  latestStop.current=stop;
  useEffect(() => {
    latestStop.current();
    return () => latestStop.current();
    // Input cleanup must use the latest callback without cancelling on every game render.
  }, [enabled, cancelSignal,equipment?.mode,equipment?.hand,equipment?.id]);
  useEffect(() => {
    const cancel = () => latestStop.current();
    const release = (event: PointerEvent) => { pointerMove.current(event); pointerFinish.current(event.pointerId, false); };
    const cancelPointer = (event: PointerEvent) => pointerFinish.current(event.pointerId, true);
    const recoverMouse = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' && event.buttons === 0) cancelPointer(event);
      else pointerMove.current(event);
    };
    window.addEventListener("blur", cancel); document.addEventListener("visibilitychange", cancel);
    // These listeners also cover releases when capture is refused or an overlay consumes the event.
    document.addEventListener('pointerup', release, true);
    document.addEventListener('pointercancel', cancelPointer, true);
    document.addEventListener('pointermove', recoverMouse, true);
    return () => {
      cancel();
      window.removeEventListener('blur', cancel);
      document.removeEventListener('visibilitychange', cancel);
      document.removeEventListener('pointerup', release, true);
      document.removeEventListener('pointercancel', cancelPointer, true);
      document.removeEventListener('pointermove', recoverMouse, true);
    };
  }, []);
  const keyboard = useRef<{ down: (event: KeyboardEvent) => void; up: (event: KeyboardEvent) => void }>(null);
  keyboard.current = {
    down(event) {
      if(!enabled)return;
      const action=wildsPlayerActionKey(event,event.target instanceof HTMLElement?event.target:null);
      if(!action)return;
      if(action.kind==="jump"&&onJump){event.preventDefault();onJump();}
      if(action.kind==="crouch"&&onCrouch){event.preventDefault();onCrouch();}
      if(action.kind==="hand"&&onHandAction){event.preventDefault();heldKeys.current.add(event.code);if(!pressGear(action.hand,`key:${event.code}`))onHandAction(action.hand,equipment?.mode==='tool'&&equipment.hand===action.hand&&!event.shiftKey?'use':action.intent);}
    },
    up(event) {
      if (!heldKeys.current.delete(event.code)) return;
      if (event.code === 'KeyQ' || event.code === 'KeyE') releaseGear(event.code === 'KeyQ' ? 'left' : 'right', `key:${event.code}`);
    }
  };
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => keyboard.current?.down(event);
    const keyup = (event: KeyboardEvent) => keyboard.current?.up(event);
    window.addEventListener("keydown",keydown);
    window.addEventListener('keyup',keyup);
    return ()=>{window.removeEventListener("keydown",keydown);window.removeEventListener('keyup',keyup);};
  }, []);
  return <div className={`wildz-player-action-pad${onCrouch ? " has-stance" : ""}`} role="group"
    onPointerDown={event=>{if(event.target===event.currentTarget)startArc(event,"center");}}
    onLostPointerCapture={event=>finishPointer(event.pointerId,true)}
    aria-label={onCrouch ? "Jump, stance and hand controls" : "Jump and hand controls"}>
    <button className="wildz-player-jump" aria-label={ledgeStage === 'hang' ? 'Pull up' : 'Jump'} aria-keyshortcuts="Space" title={ledgeStage === 'hang' ? 'Pull up · Space' : 'Jump · Space'} disabled={!enabled || !onJump || ledgeStage === 'mantle'}
      onPointerDown={event => {if (event.button === 0) {event.preventDefault(); startArc(event,"jump"); onJump?.();}}}
      onClick={event => {if (event.detail === 0) onJump?.();}} type="button">
      <JumpIcon />
    </button>
    {onCrouch ? <button className="wildz-player-crouch" aria-label={ledgeStage === 'hang' ? 'Drop from ledge' : 'Crouch'} aria-keyshortcuts="C" aria-pressed={ledgeStage ? undefined : Boolean(crouched)}
      title={ledgeStage === 'hang' ? 'Drop from ledge · C' : 'Crouch · C'} disabled={!enabled || ledgeStage === 'mantle'}
      onPointerDown={event => { if (event.button === 0) { event.preventDefault(); startArc(event,"spent"); onCrouch(); } }}
      onClick={event => { if (event.detail === 0) onCrouch(); }} type="button"><CrouchIcon lowered={Boolean(crouched && !ledgeStage)} /></button> : null}
    {(["left", "right"] as const).map(hand => <button key={hand} className={`wildz-player-hand is-${hand}`} aria-label={wildsEquipmentHandLabel(hand,equipment)} aria-description={equipment ? undefined : "Drag to reach. Flick to strike. Return to center or turn to chain moves. Flick during a jump to kick."} title={`${wildsEquipmentHandLabel(hand,equipment)} · ${hand==='left'?'Q':'E'}`} disabled={!enabled || !onHandAction}
      onPointerDown={event => {
        if (!enabled || event.button !== 0 || presses.current[hand]) return;
        event.preventDefault(); pointerClick.current[hand]=true; presses.current[hand] = {pointerId: event.pointerId, startedAt: performance.now(), x:event.clientX, y:event.clientY, button:event.currentTarget};
        try {event.currentTarget.setPointerCapture(event.pointerId);} catch { /* Release still binds the same pointer. */ }
        pressGear(hand,`pointer:${event.pointerId}`);
      }}
      onPointerUp={event => finishPointer(event.pointerId, false)}
      onPointerCancel={event => finishPointer(event.pointerId, true)}
      onLostPointerCapture={event => finishPointer(event.pointerId, true)}
      onBlur={stop}
      onKeyDown={()=>{pointerClick.current[hand]=false;}}
      onClick={event => {if(pointerClick.current[hand]){pointerClick.current[hand]=false;return;}if(enabled&&event.detail===0){if(ranged){onHandAction?.(hand,hand==='left'?'aim':'shoot');if(hand==='left')onHandAction?.(hand,'release-aim');}else onHandAction?.(hand,event.shiftKey?'grab':equipment?.mode==='tool'&&equipment.hand===hand?'use':'strike');}}}
      type="button">{ranged?hand==='left'?<Crosshair size={22}/>:<Target size={22}/>:equipment?.mode==='tool'&&equipment.hand===hand?<Hammer size={22}/>:<HandIcon side={hand}/>}</button>)}
    <span aria-hidden="true" className="wildz-action-hub" />
    {equipment ? <div className="wildz-player-equipment-row">
      <span className="wildz-player-equipment-readout" role="status">{equipment.label} · {equipment.durability}/{equipment.capacity}</span>
      <button type="button" aria-label="Put gear back" title="Return gear to where you picked it up" disabled={!enabled || !onHandAction}
        onClick={() => { stop(); onHandAction?.(equipment.hand, 'unequip'); }}><Undo2 size={16} aria-hidden="true" /></button>
    </div> : null}
  </div>;
}

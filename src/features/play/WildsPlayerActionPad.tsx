"use client";

import { useEffect, useRef } from "react";
import { Crosshair, Target, Hammer, Undo2 } from 'lucide-react';
import {wildsEquipmentHandLabel,type WildsEquipmentControls} from './wilds-equipment-controls';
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
export function WildsPlayerActionPad({enabled, cancelSignal, equipment, onJump, onHandAction, crouched, onCrouch, ledgeStage}: {
  enabled: boolean;
  cancelSignal: number;
  onJump?: () => void;
  crouched?: boolean;
  onCrouch?: () => void;
  onHandAction?: (hand: WildsPlayerHand, intent: WildsPlayerHandIntent) => void;
  equipment?:WildsEquipmentControls;
  ledgeStage?: 'hang' | 'mantle' | null;
}) {
  const presses = useRef<Record<WildsPlayerHand, {pointerId: number; startedAt: number} | null>>({left: null, right: null});
  const pointerClick = useRef<Record<WildsPlayerHand,boolean>>({left:false,right:false});
  const repeatFire=useRef<ReturnType<typeof setInterval>|null>(null);
  const currentAction=useRef(onHandAction);currentAction.current=onHandAction;
  const heldKeys=useRef(new Set<string>());
  const gearHolders=useRef({left:new Set<string>(),right:new Set<string>()});
  const ranged=equipment?.mode==='bow'||equipment?.mode==='rifle';
  const stop=()=>{if(repeatFire.current!==null)clearInterval(repeatFire.current);repeatFire.current=null;heldKeys.current.clear();gearHolders.current.left.clear();gearHolders.current.right.clear();presses.current.left=null;presses.current.right=null;currentAction.current?.('left','cancel');};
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
    const hand = presses.current.left?.pointerId === pointerId ? 'left'
      : presses.current.right?.pointerId === pointerId ? 'right' : null;
    if (!hand) return;
    if (cancelled || !enabled) { stop(); return; }
    const press = presses.current[hand]!;
    presses.current[hand] = null;
    if (releaseGear(hand, `pointer:${pointerId}`)) return;
    const holding = performance.now() - press.startedAt >= 350;
    onHandAction?.(hand, holding ? 'grab' : equipment?.mode === 'tool' && equipment.hand === hand ? 'use' : 'strike');
  };
  const pointerFinish = useRef(finishPointer);
  pointerFinish.current = finishPointer;
  useEffect(() => {
    stop();
    return stop;
    // Input cleanup must use the latest callback without cancelling on every game render.
  }, [enabled, cancelSignal,equipment?.mode,equipment?.hand,equipment?.id]);
  useEffect(() => {
    const cancel = () => stop();
    const release = (event: PointerEvent) => pointerFinish.current(event.pointerId, false);
    const cancelPointer = (event: PointerEvent) => pointerFinish.current(event.pointerId, true);
    const recoverMouse = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' && event.buttons === 0) cancelPointer(event);
    };
    window.addEventListener("blur", cancel); document.addEventListener("visibilitychange", cancel);
    // These listeners also cover releases when capture is refused or an overlay consumes the event.
    document.addEventListener('pointerup', release, true);
    document.addEventListener('pointercancel', cancelPointer, true);
    document.addEventListener('pointermove', recoverMouse, true);
    return () => {
      stop();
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
  return <div className={`wildz-player-action-pad${onCrouch ? " has-stance" : ""}`} role="group" aria-label={onCrouch ? "Jump, stance and hand controls" : "Jump and hand controls"}>
    <button className="wildz-player-jump" aria-label={ledgeStage === 'hang' ? 'Pull up' : 'Jump'} aria-keyshortcuts="Space" title={ledgeStage === 'hang' ? 'Pull up · Space' : 'Jump · Space'} disabled={!enabled || !onJump || ledgeStage === 'mantle'}
      onPointerDown={event => {if (event.button === 0) {event.preventDefault(); onJump?.();}}}
      onClick={event => {if (event.detail === 0) onJump?.();}} type="button">
      <JumpIcon />
    </button>
    {onCrouch ? <button className="wildz-player-crouch" aria-label={ledgeStage === 'hang' ? 'Drop from ledge' : 'Crouch'} aria-keyshortcuts="C" aria-pressed={ledgeStage ? undefined : Boolean(crouched)}
      title={ledgeStage === 'hang' ? 'Drop from ledge · C' : 'Crouch · C'} disabled={!enabled || ledgeStage === 'mantle'}
      onPointerDown={event => { if (event.button === 0) { event.preventDefault(); onCrouch(); } }}
      onClick={event => { if (event.detail === 0) onCrouch(); }} type="button"><CrouchIcon lowered={Boolean(crouched && !ledgeStage)} /></button> : null}
    {(["left", "right"] as const).map(hand => <button key={hand} className={`wildz-player-hand is-${hand}`} aria-label={wildsEquipmentHandLabel(hand,equipment)} title={`${wildsEquipmentHandLabel(hand,equipment)} · ${hand==='left'?'Q':'E'}`} disabled={!enabled || !onHandAction}
      onPointerDown={event => {
        if (!enabled || event.button !== 0 || presses.current[hand]) return;
        event.preventDefault(); pointerClick.current[hand]=true; presses.current[hand] = {pointerId: event.pointerId, startedAt: performance.now()};
        try {event.currentTarget.setPointerCapture(event.pointerId);} catch { /* Release still binds the same pointer. */ }
        pressGear(hand,`pointer:${event.pointerId}`);
      }}
      onPointerUp={event => finishPointer(event.pointerId, false)}
      onPointerCancel={event => finishPointer(event.pointerId, true)}
      onLostPointerCapture={event => finishPointer(event.pointerId, true)}
      onBlur={stop}
      onKeyDown={()=>{pointerClick.current[hand]=false;}}
      onClick={event => {if(pointerClick.current[hand]){pointerClick.current[hand]=false;return;}if(enabled&&event.detail===0){if(ranged){onHandAction?.(hand,hand==='left'?'aim':'shoot');if(hand==='left')onHandAction?.(hand,'release-aim');}else onHandAction?.(hand,event.shiftKey?'grab':equipment?.mode==='tool'&&equipment.hand===hand?'use':'strike');}}}
      type="button">{ranged?hand==='left'?<Crosshair size={22}/>:<Target size={22}/>:equipment?.mode==='tool'&&equipment.hand===hand?<Hammer size={22}/>:<HandIcon side={hand}/>}<small aria-hidden="true">{hand === "left" ? "L" : "R"}</small></button>)}
    {equipment ? <div className="wildz-player-equipment-row">
      <span className="wildz-player-equipment-readout" role="status">{equipment.label} · {equipment.durability}/{equipment.capacity}</span>
      <button type="button" aria-label="Put gear back" title="Return gear to where you picked it up" disabled={!enabled || !onHandAction}
        onClick={() => { stop(); onHandAction?.(equipment.hand, 'unequip'); }}><Undo2 size={16} aria-hidden="true" /></button>
    </div> : null}
  </div>;
}

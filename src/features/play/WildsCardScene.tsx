"use client";

import React, { useEffect, useRef, useState } from "react";
import type { PortableCardAsset } from "./portable-card";
import { WildsCard } from "./WildsCard";
import { WildsCardBack } from "./WildsCardBack";
import type { AdventureCardCondition } from "./adventure/card-condition";

export function WildsCardScene({ asset, origin, qr, condition, onSaveProof, tapToFlip = false, speaking = false, flipped:controlledFlipped,onFlippedChange,interactive=true,front,deferBack=false }: { asset: PortableCardAsset; origin: string; qr: string; condition?: AdventureCardCondition | null; tapToFlip?: boolean; speaking?: boolean; onSaveProof?: () => Promise<void>;flipped?:boolean;onFlippedChange?(flipped:boolean):void;interactive?:boolean;front?:React.ReactNode;deferBack?:boolean }) {
  const scene = useRef<HTMLDivElement>(null);
  const bounds = useRef<DOMRect | null>(null);
  const [turns, setTurns] = useState(controlledFlipped ? 1 : 0);
  const resetTilt = () => {
    bounds.current = null;
    const node = scene.current;
    if (!node) return;
    delete node.dataset.dragging;
    for (const key of ["--turn-drag","--tilt-x","--tilt-y","--creature-gaze-x","--creature-gaze-y","--shine-x","--shine-y","--back-light"])
      node.style.removeProperty(key);
  };
  const lastGesture = useRef(-Infinity);
  const swipeStart = useRef<{ x: number; y: number; pointerId: number; startedAt: number; interactive: boolean; moved: boolean } | null>(null);
  const [localFlipped, setFlipped] = useState(false);
  const flipped=controlledFlipped??localFlipped;
  const [openedBack, setOpenedBack] = useState<PortableCardAsset | null>(flipped ? asset : null);
  // Remember the first turn before committing the back. An effect here
  // made the whole dossier render a second time during the flip.
  if (deferBack && flipped && openedBack !== asset) setOpenedBack(asset);
  // Consecutive swipes in the same direction continue through the turn.
  // Controlled flips (Vault and capture buttons) still use their actual side.
  const angle = Math.abs(turns % 2) === Number(flipped) ? turns : turns + (flipped ? 1 : -1);
  if (angle !== turns) setTurns(angle);
  const flip = (direction = flipped ? -1 : 1) => {
    setTurns(angle + direction);
    resetTilt();
    if (onFlippedChange) onFlippedChange(!flipped);
    else setFlipped(value=>!value);
  };
  useEffect(() => { resetTilt(); }, [flipped,asset.id]);
  return (
    <div
      aria-label={`Two-sided ${asset.manifest.name} card. Swipe horizontally to flip.`}
      className={`wilds-card-scene${speaking ? " is-speaking" : ""}`}
      onClick={(event) => {
        // Screen readers activate through a click without pointer events.
        // Ordinary pointer clicks are already handled by the gesture below.
        if (!tapToFlip || event.detail !== 0 || performance.now() - lastGesture.current < 400) return;
        const target = event.target instanceof Element ? event.target : null;
        if (target?.closest("button, a, input, select, textarea, summary, [role='button']")) return;
        flip();
      }}
      onKeyDown={(event) => {
        if (event.target===event.currentTarget&&(event.key === "Enter" || event.key === " ")) {
          event.preventDefault();
          lastGesture.current = performance.now();
          flip();
        }
      }}
      onPointerCancel={() => { swipeStart.current = null; resetTilt(); }}
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0) return;
        const target = event.target instanceof Element ? event.target : null;
        swipeStart.current = {
          x: event.clientX,
          y: event.clientY,
          pointerId: event.pointerId,
          startedAt: performance.now(),
          moved: false,
          interactive: Boolean(target?.closest("button, a, input, select, textarea, summary, [role='button']"))
        };
        if (!swipeStart.current.interactive) {
          bounds.current = event.currentTarget.getBoundingClientRect();
          // Capture on the hit descendant so nested foil controls and back
          // scrolling keep their original event path.
          if (target?.isConnected) target.setPointerCapture?.(event.pointerId);
        }
      }}
      onPointerLeave={() => { if (!swipeStart.current) resetTilt(); }}
      onPointerMove={(event) => {
        const start = swipeStart.current;
        if (start?.interactive || (!start && event.pointerType !== "mouse")) return;
        if (start && event.pointerId !== start.pointerId) return;
        const rect = bounds.current ??= event.currentTarget.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)) - .5;
        const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)) - .5;
        const node = event.currentTarget;
        if (start) {
          const dx = event.clientX-start.x, dy = event.clientY-start.y;
          if (dx*dx + dy*dy > 81) start.moved = true;
          if (Math.abs(dy) > 9 && Math.abs(dx) < Math.abs(dy)) {
            swipeStart.current = null;
            resetTilt();
            return;
          }
          if (Math.abs(dx)>4 || node.dataset.dragging) {
            node.dataset.dragging = "true";
            node.style.setProperty("--turn-drag",Math.max(-65,Math.min(65,dx/rect.width*125))+"deg");
          }
        }
        if (flipped) {
          if (asset.manifest.foil !== "standard") node.style.setProperty("--back-light", (x*40+y*10)+"%");
          return;
        }
        const maximum = Math.max(1, ...Object.values(asset.manifest.stats));
        const gazeRange = 2.5 + asset.manifest.stats.speed / maximum * 4.5;
        node.style.setProperty("--tilt-y", `${x * 14}deg`);
        node.style.setProperty("--tilt-x", `${y * -10}deg`);
        node.style.setProperty("--shine-x", (x+.5)*100+"%");
        node.style.setProperty("--shine-y", (y+.5)*100+"%");
        node.style.setProperty("--creature-gaze-x", `${x * gazeRange}px`);
        node.style.setProperty("--creature-gaze-y", `${y * gazeRange}px`);
      }}
      onPointerUp={(event) => {
        const start = swipeStart.current;
        if (!start || start.pointerId !== event.pointerId) return;
        swipeStart.current = null;
        resetTilt();
        if (start.interactive) return;
        const deltaX = event.clientX - start.x;
        const deltaY = event.clientY - start.y;
        if (Math.abs(deltaX) >= 28 && Math.abs(deltaX) > Math.abs(deltaY) * 1.2) {
          lastGesture.current = performance.now();
          flip(deltaX < 0 ? -1 : 1);
          return;
        }
        if (tapToFlip && !start.moved && performance.now() - start.startedAt <= 360 && Math.hypot(deltaX, deltaY) <= 9) {
          lastGesture.current = performance.now();
          flip();
        }
      }}
      ref={scene}
      role="group"
      tabIndex={0}
    >
      <div className="wilds-card-orbit" aria-hidden="true"><i /><i /><i /></div>
      <div className="wilds-card-float">
        <div style={{ "--turn-angle": angle*180+"deg" } as React.CSSProperties} className={`wilds-card-flipper${flipped ? " is-flipped" : ""}`}>
          <div aria-hidden={flipped} className="wilds-card-face wilds-card-face-front" inert={flipped ? true : undefined}>{front??<WildsCard asset={asset} condition={condition} speaking={speaking} interactive={interactive}/>}</div>
          <div aria-hidden={!flipped} className="wilds-card-face wilds-card-face-back" inert={!flipped ? true : undefined}>
            {!deferBack || flipped || openedBack === asset ? <WildsCardBack onSaveProof={onSaveProof} asset={asset} condition={condition} origin={origin} qr={qr} /> : null}
          </div>
        </div>
      </div>
    </div>
  );
}

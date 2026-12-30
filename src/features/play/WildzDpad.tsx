"use client";

import { Icons } from "@/components/icons";
import type { WildsInput } from "./game-state";
import { WILDS_MOVEMENT_REPEAT_MS, WILDS_PAD_WALK, cameraRelativeMovement, canStepOnJoystickTurn, nextWildsMovementDeadline, type WildsMovementMode } from "./wilds-movement";
import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent, type MutableRefObject, type RefObject } from "react";

export function WildzDpad({ cameraHeadingRef, steeringRef, padDirection, movementMode, onInput, cancelSignal = 0, label, analogFoot = false, worldKeys = false }: {
  cameraHeadingRef: RefObject<number>;
  steeringRef?: MutableRefObject<boolean>;
  padDirection?: MutableRefObject<{x:number;z:number}>;
  movementMode: WildsMovementMode;
  onInput: (input: WildsInput, immediate?: boolean) => void;
  cancelSignal?: number;
  label?: string;
  worldKeys?: boolean;
  analogFoot?: boolean;
}) {
  const vector = useRef({ x: 0, z: 0 });
  const dragging = useRef(false);
  const activePointerIdRef = useRef<number | null>(null);
  const captureTargetRef = useRef<HTMLButtonElement | null>(null);
  const boundsRef = useRef<DOMRect | null>(null);
  const frameRef = useRef<number | null>(null);
  const nextEmissionRef = useRef<number | null>(null);
  const lastDriven = useRef<{ x: number; z: number } | null>(null);
  const gestureRevisionRef = useRef(0);
  const input = useRef(onInput);
  const mode = useRef(movementMode);
  const analog = useRef(analogFoot);
  const lastSample = useRef<number | null>(null);
  const ownerType = useRef("");
  const knobRef = useRef<HTMLElement>(null);

  input.current = onInput;
  mode.current = movementMode;
  analog.current = analogFoot;

  const emitMovement = useCallback((next = vector.current, sampledAt = performance.now(), turning = false) => {
    const radius = Math.hypot(next.x, next.z);
    if (radius < .08) return;
    const relative = cameraRelativeMovement(next, cameraHeadingRef.current);
    const immediate = !dragging.current || nextEmissionRef.current === null || turning;
    if (dragging.current && analog.current) {
      // Spend elapsed display time once. A pointer event storm must never
      // add steps. Limit sustained work on 120/144 Hz displays to ~60 Hz.
      const elapsed = lastSample.current === null ? 1000 / 60 : sampledAt - lastSample.current;
      if (elapsed <= 0) return;
      lastSample.current = sampledAt;
      nextEmissionRef.current = sampledAt + 12;
      lastDriven.current = next;
      input.current({type:"move-vector", x:relative.x, z:relative.z, padMs:Math.min(WILDS_MOVEMENT_REPEAT_MS, elapsed),
        mode:radius > WILDS_PAD_WALK ? "run" : "walk"}, immediate);
      return;
    }
    lastSample.current = null;
    if (dragging.current) {
      nextEmissionRef.current = nextWildsMovementDeadline(nextEmissionRef.current, sampledAt);
      lastDriven.current = next;
    }
    input.current({ type: "move-vector", x: relative.x, z: relative.z, mode: mode.current }, immediate);
  }, [cameraHeadingRef]);

  const reset = useCallback(() => {
    const pointerId = activePointerIdRef.current;
    const target = captureTargetRef.current;
    dragging.current = false;
    if (steeringRef) steeringRef.current = false;
    activePointerIdRef.current = null;
    ownerType.current = "";
    lastSample.current = null;
    captureTargetRef.current = null;
    boundsRef.current = null;
    gestureRevisionRef.current++;
    if (frameRef.current !== null) window.cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    nextEmissionRef.current = null;
    lastDriven.current = null;
    vector.current = { x: 0, z: 0 };
    if (padDirection) padDirection.current = vector.current;
    if (knobRef.current) knobRef.current.style.transform = "translate(0px, 0px)";
    if (target) target.ariaPressed = "false";
    try {
      if (pointerId !== null && target?.hasPointerCapture(pointerId)) target.releasePointerCapture(pointerId);
    } catch { /* Ref cancellation also works when capture is unavailable. */ }
  }, [steeringRef, padDirection]);

  useEffect(() => reset(), [cancelSignal, reset]);

  const startRepeat = useCallback(() => {
    const revision = gestureRevisionRef.current;
    const tick = (now: number) => {
      if (!dragging.current || revision !== gestureRevisionRef.current) return;
      frameRef.current = null;
      if (nextEmissionRef.current === null || now >= nextEmissionRef.current) {
        emitMovement(vector.current, now);
      }
      if (dragging.current && revision === gestureRevisionRef.current) frameRef.current = window.requestAnimationFrame(tick);
    };
    frameRef.current = window.requestAnimationFrame(tick);
  }, [emitMovement]);

  const update = useCallback((event: { clientX: number; clientY: number }) => {
    const rect = boundsRef.current;
    if (!rect) return vector.current;
    const radius = Math.max(1, Math.min(rect.width, rect.height) * 0.42);
    const rawX = event.clientX - (rect.left + rect.width / 2);
    const rawY = event.clientY - (rect.top + rect.height / 2);
    const magnitude = Math.hypot(rawX, rawY);
    const scale = magnitude > radius ? radius / magnitude : 1;
    const x = rawX * scale;
    const y = rawY * scale;
    const next = { x: x / radius, z: y / radius };
    vector.current = next;
    if (padDirection) padDirection.current = next;
    if (steeringRef) steeringRef.current = magnitude >= radius * 0.08;
    if (knobRef.current) knobRef.current.style.transform = `translate(${x}px, ${y}px)`;
    return next;
  }, [steeringRef, padDirection]);

  const steer = useCallback((event: { clientX: number; clientY: number }) => {
    const next = update(event);
    if (analog.current && Math.hypot(next.x, next.z) < .08) {
      lastDriven.current = null;
      lastSample.current = performance.now();
      return;
    }
    const deadline = nextEmissionRef.current;
    const now = performance.now();
    if (analog.current && !lastDriven.current && lastSample.current !== null) {
      lastSample.current = Math.max(now - 1000 / 60, lastSample.current);
    }
    if (deadline === null || (analog.current ? !lastDriven.current && now >= deadline
      : canStepOnJoystickTurn(lastDriven.current, next, deadline, now))) {
      emitMovement(next, now, true);
    }
  }, [emitMovement, update]);

  useEffect(() => {
    const stop = () => reset();
    const finishPointer = (event: PointerEvent) => {
      if (activePointerIdRef.current === event.pointerId) reset();
    };
    const endTouches = (event: TouchEvent) => {
      if (ownerType.current === "touch" && !event.touches.length) reset();
    };
    const movePointer = (event: PointerEvent) => {
      if (!dragging.current || activePointerIdRef.current !== event.pointerId) return;
      if (event.pointerType === 'mouse' && event.buttons === 0) reset();
      else if (!captureTargetRef.current || !event.composedPath().includes(captureTargetRef.current)) {
        steer(event);
      }
    };
    // Capture-phase document listeners survive a failed pointer capture and an
    // outside release, even when another overlay consumes the event.
    // Safari may end a touch or freeze a page without a final pointerup.
    window.addEventListener("pagehide", stop);
    window.addEventListener("touchend", endTouches, true);
    window.addEventListener("touchcancel", endTouches, true);
    document.addEventListener("pointerup", finishPointer, true);
    document.addEventListener("pointercancel", finishPointer, true);
    document.addEventListener("pointermove", movePointer, true);
    window.addEventListener("blur", stop);
    document.addEventListener("visibilitychange", stop);
    return () => {
      window.removeEventListener("pagehide", stop);
      window.removeEventListener("touchend", endTouches, true);
      window.removeEventListener("touchcancel", endTouches, true);
      document.removeEventListener("pointerup", finishPointer, true);
      document.removeEventListener("pointercancel", finishPointer, true);
      document.removeEventListener("pointermove", movePointer, true);
      window.removeEventListener("blur", stop);
      document.removeEventListener("visibilitychange", stop);
      reset();
    };
  }, [reset, steer]);

  const release = (event?: ReactPointerEvent<HTMLButtonElement>) => {
    if (event && activePointerIdRef.current !== event.pointerId) return;
    reset();
  };

  return (
    <button
      aria-label={label || (analogFoot ? "Movement trackpad. Drag farther to walk, jog, run or sprint. Release to stop." : `Movement trackpad. ${movementMode === "run" ? "Running" : "Walking"}. Hold and drag in any direction to travel.`)}
      data-world-keys={worldKeys || undefined}
      onKeyDown={worldKeys ? undefined : event => {
        const directions: Record<string,{x:number;z:number}> = {
          ArrowUp:{x:0,z:-1}, ArrowDown:{x:0,z:1}, ArrowLeft:{x:-1,z:0}, ArrowRight:{x:1,z:0}
        };
        if (Object.hasOwn(directions, event.key)) {
          event.preventDefault();
          event.stopPropagation();
          emitMovement(directions[event.key]);
        }
      }}
      aria-pressed={false}
      className="wildz-dpad"
      onLostPointerCapture={release}
      onPointerCancel={release}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        if (activePointerIdRef.current !== null) {
          if (!event.isPrimary || event.pointerType !== ownerType.current) return;
          reset();
        }
        ownerType.current = event.pointerType;
        event.preventDefault();
        activePointerIdRef.current = event.pointerId;
        captureTargetRef.current = event.currentTarget;
        boundsRef.current = event.currentTarget.getBoundingClientRect();
        // The knob and pressed state belong to the same live gesture.
        // Set both before input can synchronously cancel or replace it.
        event.currentTarget.ariaPressed = "true";
        dragging.current = true;
        try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* document fallback */ }
        const next = update(event);
        emitMovement(next);
        if (activePointerIdRef.current !== event.pointerId) return;
        startRepeat();
      }}
      onPointerMove={(event) => {
        if (!dragging.current || activePointerIdRef.current !== event.pointerId) return;
        steer(event);
      }}
      onPointerUp={release}
      onContextMenu={(event) => { event.preventDefault(); reset(); }}
      type="button"
    >
      <span className="wildz-dpad-ring" aria-hidden="true" />
      <Icons.chevronUp className="wildz-dpad-north" aria-hidden="true" size={18} />
      <Icons.chevronRight className="wildz-dpad-east" aria-hidden="true" size={18} />
      <Icons.chevronDown className="wildz-dpad-south" aria-hidden="true" size={18} />
      <Icons.chevronLeft className="wildz-dpad-west" aria-hidden="true" size={18} />
      <i className="wildz-dpad-knob" aria-hidden="true" ref={knobRef} />
    </button>
  );
}

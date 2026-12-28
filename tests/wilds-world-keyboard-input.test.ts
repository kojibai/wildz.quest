import assert from "node:assert/strict";
import test from "node:test";
import type { WildsInput } from "../src/features/play/game-state";
import { installWildsWorldKeyboardInput } from "../src/features/play/world-keyboard-routing";

test("held keys follow the current view at the movement-pad cadence and stop on release", () => {
  const events = new EventTarget();
  const frames = new Map<number, FrameRequestCallback>();
  const inputs: WildsInput[] = [];
  const expedited: boolean[] = [];
  let transfer = false;
  let now = 0;
  let frameId = 0;
  let heading = 0;
  const detach = installWildsWorldKeyboardInput({
    addEventListener: events.addEventListener.bind(events) as Window["addEventListener"],
    removeEventListener: events.removeEventListener.bind(events) as Window["removeEventListener"],
    requestAnimationFrame(callback) { frames.set(++frameId, callback); return frameId; },
    cancelAnimationFrame(id) { frames.delete(id); },
    performance: { now: () => now } as Performance
  }, (input, immediate) => {
    inputs.push(input);
    expedited.push(!!immediate);
    if (transfer) detach();
  }, () => heading, () => "walk");
  const key = (type: string, key: string, repeat = false) => {
    return events.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { key, repeat }));
  };
  const frame = (at: number) => {
    now = at;
    const pending = [...frames.values()];
    frames.clear();
    pending.forEach(callback => callback(now));
  };

  assert.equal(key("keydown", "w"), false);
  assert.deepEqual(inputs, [{ type: "move-vector", mode: "walk", x: 0, z: -1 }]);
  key("keydown", "w", true);
  frame(17);
  assert.equal(inputs.length, 1);
  heading = Math.PI / 2;
  frame(50);
  const turned = inputs[1];
  assert.equal(turned?.type, "move-vector");
  assert.equal(turned.x, -1);
  assert.ok(Math.abs(turned.z) < 1e-12);
  key("keyup", "w");
  frame(100);
  assert.equal(inputs.length, 2);
  key("keydown", "a");
  events.dispatchEvent(new Event("blur"));
  frame(160);
  assert.equal(inputs.length, 3);
  assert.deepEqual(expedited, [true, false, true]);
  key("keydown", "m");
  assert.equal(inputs[3]?.type, "mission");
  assert.equal(expedited[3], false);
  assert.equal(frames.size, 0);

  transfer = true;
  key("keydown", "w");
  assert.equal(expedited[4], true);
  assert.equal(frames.size, 0);
  key("keydown", "d");
  frame(260);
  assert.equal(inputs.length, 5);
  assert.equal(frames.size, 0);
});

test("WASD resumes from the Crew opener while panels and other controls retain keyboard ownership", async () => {
  const {worldInputForKeyboardEvent} = await import("../src/features/play/world-keyboard-routing");
  const route = (key:string, opener:boolean, modal:boolean) => worldInputForKeyboardEvent({
    key, defaultPrevented:false, target:{
      closest:(selector:string)=>selector.includes("button") || modal ? {} : null,
      matches:(selector:string)=>opener && selector.includes("wildz-crew-control")
    } as unknown as EventTarget
  });
  assert.deepEqual(route("W",true,false),{type:"move",direction:"north"});
  assert.equal(route("w",true,true),null);
  assert.equal(route("w",false,false),null);
  assert.equal(route("ArrowDown",true,false),null);
  assert.equal(route("t",true,false),null);
});

test("gathering preserves held movement and the restored Bond opener accepts WASD", async () => {
  const { worldInputForKeyboardEvent } = await import("../src/features/play/world-keyboard-routing");
  const events = new EventTarget();
  let frame: FrameRequestCallback | undefined;
  let steps = 0;
  const detach = installWildsWorldKeyboardInput({
    addEventListener: events.addEventListener.bind(events) as Window["addEventListener"],
    removeEventListener: events.removeEventListener.bind(events) as Window["removeEventListener"],
    requestAnimationFrame(callback) { frame = callback; return 1; },
    cancelAnimationFrame() { frame = undefined; },
    performance: { now: () => 0 } as Performance
  }, () => steps++, () => 0, () => "walk");
  const button = (name: string, dialog = false) => ({
    matches: (selector: string) => selector.includes("button." + name + ":enabled"),
    closest: (selector: string) => selector.includes("button") || dialog ? {} : null
  } as unknown as EventTarget);
  const focus = (target: EventTarget) => {
    const event = new Event("focusin");
    Object.defineProperty(event, "target", { value: target });
    events.dispatchEvent(event);
  };
  events.dispatchEvent(Object.assign(new Event("keydown"), { key: "w" }));
  for (const name of ["wilds-capability-control", "wilds-companion-command"]) {
    const target = button(name);
    focus(target);
    frame?.(steps * 50);
    const route = (key: string) => worldInputForKeyboardEvent({ key, defaultPrevented: false, target });
    assert.deepEqual(route("a"), { type: "move", direction: "west" });
    assert.equal(route("ArrowLeft"), null);
    assert.equal(route("Enter"), null);
  }
  assert.equal(steps, 3);
  focus(button("wilds-companion-command", true));
  assert.equal(frame, undefined);
  detach();
});

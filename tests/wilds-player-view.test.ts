import assert from "node:assert/strict";
import test from "node:test";
import type { Events } from "@react-three/fiber";
import { worldOrbitSurface, worldCameraEvents } from "../src/features/play/wilds-player-view";

test("orbit reads the latest stage size without flushing HUD layout or losing native events", () => {
  let layouts = 0;
  const stage = Object.assign(new EventTarget(), { style: { touchAction: "auto" } });
  Object.defineProperty(stage, "clientHeight", {get() { layouts++; return 720; }});
  const size = { height: 843.8, width: 390.1, top: 0, left: 0 };
  const surface = worldOrbitSurface(stage as unknown as HTMLElement, () => ({ size }));
  let count = 0;
  const move = (event: Event) => { assert.equal(event.target, stage); count++; };
  surface.addEventListener("pointermove", move);
  surface.style.touchAction = "none";
  for (let i = 0; i < 120; ++i) {
    stage.dispatchEvent(new Event("pointermove"));
    assert.equal(surface.clientHeight, 844);
  }
  size.height = 390;
  size.width = 844;
  assert.equal(surface.clientHeight, 390);
  assert.equal(surface.clientWidth, 844);
  assert.equal(stage.style.touchAction, "none");
  assert.equal(layouts, 0);
  surface.removeEventListener("pointermove", move);
  stage.dispatchEvent(new Event("pointermove"));
  assert.equal(count, 120);
  size.height = 0;
  assert.equal(surface.clientHeight, 720);
  assert.equal(layouts, 1);
});
import { wildsPlayerTapDestination, writeWildsPlayerViewPose, writeWildsEmbodiedEyeAnchor, wildsFirstPersonZoomedOut, prioritizeWildsLocalPlayerHit, WILDS_FIRST_PERSON_DISTANCE } from "../src/features/play/wilds-player-view";

function cameraFixture() {
  const handlers: Record<string, () => void> = { onClick() {} };
  const internal = {
    interaction: [{ __r3f: { handlers } }],
    hovered: new Map(), capturedMap: new Map(), lastEvent: { current: null }
  };
  const received: Event[] = [];
  const forward = (event: Event) => { received.push(event); };
  const fiber: Events = {
    onPointerDown: forward, onPointerUp: forward, onPointerMove: forward, onPointerLeave: forward,
    onPointerCancel: forward, onLostPointerCapture: forward, onClick: forward, onDoubleClick: forward,
    onWheel: forward, onContextMenu: forward
  };
  // The React Canvas supplies this callback even when the prop is omitted.
  const state = {internal, onPointerMissed() {}} as unknown as ReturnType<Parameters<typeof worldCameraEvents>[0]>;
  return { handlers, internal, received, events: worldCameraEvents(() => state, fiber) };
}

function point(type: string, x: number, pointerId = 1, detail = 1) {
  return Object.assign(new Event(type), {clientX: x, clientY: 12, button: 0, isPrimary: true, pointerId, detail});
}

test("camera-only movement skips picking but live hover and construction capture still use Fiber", () => {
  const {handlers, internal, received, events} = cameraFixture();
  const event = new Event("pointermove");
  const move = events.onPointerMove;
  move(event);
  assert.equal(internal.lastEvent.current, event);
  assert.equal(received.length, 0);
  for (const key of ["Move", "Over", "Enter", "Leave", "Out"]) {
    handlers["onPointer"+key] = () => {};
    move(event);
    delete handlers["onPointer"+key];
  }
  internal.hovered.set("tree", {});
  move(event);
  internal.hovered.clear();
  internal.capturedMap.set(1, new Map());
  move(event);
  internal.capturedMap.clear();
  move(event);
  assert.equal(received.length, 7);
  assert.ok(received.every(next => next === event));
});

test("zoom and release skip picking only on a live click-only scene", () => {
  const {handlers, internal, received, events} = cameraFixture();
  const wheel = new Event("wheel", {cancelable: true}), up = point("pointerup", 25);
  events.onWheel(wheel);
  assert.equal(internal.lastEvent.current, wheel);
  assert.equal(wheel.defaultPrevented, false);
  events.onPointerUp(up);
  assert.equal(internal.lastEvent.current, up);
  assert.deepEqual(received, []);
  handlers.onWheel = () => {};
  events.onWheel(wheel);
  delete handlers.onWheel;
  handlers.onPointerUp = () => {};
  events.onPointerUp(up);
  delete handlers.onPointerUp;
  internal.capturedMap.set(1, new Map());
  events.onPointerUp(up);
  internal.capturedMap.clear();
  handlers.onPointerMissed = () => {};
  events.onPointerUp(up);
  delete handlers.onPointerMissed;
  internal.interaction.push({} as typeof internal.interaction[number]);
  events.onWheel(wheel);
  events.onPointerUp(up);
  assert.deepEqual(received, [wheel, up, up, up, wheel, up]);
});

test("an orbit that returns to the avatar ignores its release click and preserves the next tap", () => {
  const {events, received, internal} = cameraFixture();
  const down = point("pointerdown", 50), end = point("pointerup", 50.5), click = point("click", 50);
  events.onPointerDown(down);
  events.onPointerMove(point("pointermove", 175));
  events.onPointerMove(point("pointermove", 50));
  events.onPointerUp(end);
  events.onLostPointerCapture(point("lostpointercapture", 50));
  events.onClick(click);
  assert.equal(internal.lastEvent.current, click);
  assert.deepEqual(received.map(e => e.type), ["pointerdown","lostpointercapture"]);
  events.onPointerDown(down);
  events.onPointerMove(point("pointermove", 55));
  events.onPointerUp(end);
  events.onClick(click);
  assert.deepEqual(received.slice(2), [down, click]);
});

test("cancel, separate pointers, keyboard activation and a newly active builder preserve clicks", () => {
  for (const mode of ["cancel", "pointer", "keyboard", "capture", "builder", "late", "next", "different target"]) {
    const {events, received, handlers, internal} = cameraFixture();
    events.onPointerDown(point("pointerdown", 50));
    events.onPointerMove(point("pointermove", 118));
    if (mode === "cancel") events.onPointerCancel(point("pointercancel", 118));
    if (mode === "capture") internal.capturedMap.set(1, new Map());
    const end = point("pointerup", 50);
    events.onPointerUp(end);
    internal.capturedMap.clear();
    if (mode === "builder") handlers.onPointerDown = () => {};
    if (mode === "next") events.onPointerDown(point("pointerdown", 50));
    const click = point("click", 50, mode === "pointer" ? 3 : 1, mode === "keyboard" ? 0 : 1);
    if (mode === "late") Object.defineProperty(click, "timeStamp", {value: end.timeStamp + 501});
    if (mode === "different target") Object.defineProperty(click, "target", {value: new EventTarget()});
    events.onClick(click);
    assert.equal(received.at(-1), click, mode);
  }
});

test("embodied first person follows the rendered eye and jump without changing free look", () => {
  const position={x:0,y:1.35,z:.045},target={x:0,y:1.35,z:0},eye={x:.1,y:1.29,z:-.16};
  writeWildsEmbodiedEyeAnchor(position,target,eye,.8);
  assert.deepEqual(position,{x:.1,y:2.09,z:-.16});
  assert.ok(Math.abs(position.z-target.z-.045)<1e-8);
  assert.ok(Math.abs(position.y-target.y)<1e-8);
  assert.equal(wildsFirstPersonZoomedOut(position,target),false);
  position.z+=.001;
  assert.equal(wildsFirstPersonZoomedOut(position,target),true);
});

test("a sleeping avatar enters its dream; an awake avatar enters first person", () => {
  assert.equal(wildsPlayerTapDestination("bed"), "dream");
  assert.equal(wildsPlayerTapDestination("sleep"), "dream");
  assert.equal(wildsPlayerTapDestination("active"), "first-person");
  assert.equal(wildsPlayerTapDestination("camp"), "first-person");
});
test("a real avatar mesh wins over an overlapping resource tap proxy, while ordinary occlusion retains its order", () => {
  const player = {name: "player", parent: null, userData: {wildsLocalPlayer: true}};
  const body = {object: {name: "body", parent: player, userData: {}}};
  const proxy = {object: {name: "resource-tap-proxy", parent: null, userData: {}}};
  const wall = {object: {name: "wall", parent: null, userData: {}}};
  assert.deepEqual(prioritizeWildsLocalPlayerHit([proxy,body]), [body,proxy]);
  const opaque = [wall,body]; assert.equal(prioritizeWildsLocalPlayerHit(opaque),opaque);
  const covered = [proxy,wall,body]; assert.equal(prioritizeWildsLocalPlayerHit(covered),covered);
  const behindWall = [wall,proxy,body]; assert.equal(prioritizeWildsLocalPlayerHit(behindWall),behindWall);
});
test("first person preserves the viewed direction and zoom-out restores the orbit distance", () => {
  const position = {x: 4, y: 3.9, z: -4}, target = {x: 0, y: .9, z: 0};
  const radius = Math.hypot(4, 3, -4), priorDirection = [4 / radius, 3 / radius, -4 / radius];
  writeWildsPlayerViewPose(position, target, 1.38, WILDS_FIRST_PERSON_DISTANCE);
  assert.equal(wildsFirstPersonZoomedOut(position, target), false);
  assert.ok(Math.abs(position.x / WILDS_FIRST_PERSON_DISTANCE - priorDirection[0]) < 1e-8);
  position.x *= 1.25; position.y = target.y + (position.y - target.y) * 1.25; position.z *= 1.25;
  assert.equal(wildsFirstPersonZoomedOut(position, target), true);
  writeWildsPlayerViewPose(position, target, .9, radius);
  assert.ok(Math.abs(Math.hypot(position.x, position.y - target.y, position.z) - radius) < 1e-8);
  assert.ok(Math.abs(position.z / radius - priorDirection[2]) < 1e-8);
});

test('tapping from either side enters the same rendered gaze without turning the body',async()=>{
  const {writeWildsFirstPersonLook}=await import('../src/features/play/wilds-player-view');
  const eye={x:3,y:1.4,z:-2,bodyYaw:1.4,gazeYaw:1.48,gazePitch:-.14};
  for(const angle of [1.4,1.4+Math.PI,-.42]){
    const position={x:eye.x,y:eye.y,z:eye.z},target={x:Math.sin(angle),y:0,z:Math.cos(angle)};
    writeWildsFirstPersonLook(position,target,eye,true);
    assert.ok(Math.abs(Math.atan2(position.x-target.x,position.z-target.z)-eye.gazeYaw)<1e-9);
    assert.ok(Math.abs((target.y-position.y)/WILDS_FIRST_PERSON_DISTANCE-Math.sin(eye.gazePitch))<1e-9);
    assert.equal(eye.bodyYaw,1.4);
    assert.equal(wildsFirstPersonZoomedOut(position,target),false);
  }
});

test('first person limits neck and pitch in both directions across north without changing eye position',async()=>{
  const {writeWildsFirstPersonLook,wildsNeckOffset,WILDS_NECK_YAW}=await import('../src/features/play/wilds-player-view');
  assert.ok(Math.abs(wildsNeckOffset(-Math.PI+.05,Math.PI-.05)-.1)<1e-9);
  for(const sign of [-1,1]){
    const eye={x:0,y:0,z:0,bodyYaw:0,viewYaw:0,viewPitch:0,fixedBody:true},position={x:0,y:0,z:0},target={x:-sign*.01,y:sign,z:.01};
    writeWildsFirstPersonLook(position,target,eye);
    assert.equal(eye.viewYaw,sign*WILDS_NECK_YAW);
    assert.ok(Math.abs(eye.viewPitch*180/Math.PI-(sign===1?55:-70))<1e-9);
    assert.deepEqual(position,{x:0,y:0,z:0});
    assert.equal(wildsFirstPersonZoomedOut(position,target),false);
  }
});

test('a glance moves the head only, then the body follows continuous swipes through a full turn in either direction',async()=>{
  const {writeWildsFirstPersonLook,wildsFirstPersonBodyYaw,wildsNeckOffset}=await import('../src/features/play/wilds-player-view');
  for(const direction of [-1,1]){
    const eye={x:0,y:0,z:0,bodyYaw:0,viewYaw:0};
    for(let degrees=0;degrees<=720;degrees+=5){
      const requested=direction*degrees*Math.PI/180;
      const target={x:-Math.sin(requested)*WILDS_FIRST_PERSON_DISTANCE,y:0,z:-Math.cos(requested)*WILDS_FIRST_PERSON_DISTANCE};
      writeWildsFirstPersonLook(eye,target,eye);
      assert.ok(Math.abs(Math.sin(eye.viewYaw)-Math.sin(requested))<1e-9);
      assert.ok(Math.abs(Math.cos(eye.viewYaw)-Math.cos(requested))<1e-9);
      eye.bodyYaw=wildsFirstPersonBodyYaw(eye.bodyYaw,eye.viewYaw);
      if(degrees<55)assert.equal(eye.bodyYaw,0);
      assert.ok(Math.abs(wildsNeckOffset(eye.viewYaw,eye.bodyYaw))<=55*Math.PI/180+1e-9);
    }
    assert.ok(direction*eye.bodyYaw>Math.PI*3.5);
  }
});

test('in-place turns plant between steps and finish without requiring more input',async()=>{
  const {advanceWildsTurnStep}=await import('../src/features/play/wilds-player-view');
  for(const sign of [1,-1]){
    const step={phase:1,turn:0,lead:0};
    assert.equal(advanceWildsTurnStep(step,0,.016),0);
    assert.equal(advanceWildsTurnStep(step,.01*sign,.016),0);
    for(let i=1;i<=8;i++){
      const lift=advanceWildsTurnStep(step,i===1?.24*sign:0,.035);
      assert.ok(Math.abs(lift-sign*[0,.5,1,.5,0,-.5,-1,-.5,0][i]!)<1e-8);
    }
    assert.equal(advanceWildsTurnStep(step,0,.016),0);
    assert.ok(advanceWildsTurnStep(step,-sign*.1,.016)*sign<0);
  }
});

test("tapping a rustle beside a resource prefers the clue, without reaching through a wall or distant trunk", () => {
  const hit = (name: string, distance: number) => ({object:{name, parent:null, userData:{}},distance});
  const proxy = hit("resource-tap-proxy", 2);
  const trunk = hit("ecology-trunk", 2.6);
  const rock = hit("ecology-stone", 2.8);
  const bush = hit("wilds-discovery-cover", 3);
  for (const obstacle of [trunk, rock, hit("ecology-shrub", 2.9)]) {
    assert.deepEqual(prioritizeWildsLocalPlayerHit([proxy,obstacle,bush]),[bush,proxy,obstacle]);
    const plain = [proxy,obstacle];
    assert.equal(prioritizeWildsLocalPlayerHit(plain),plain);
  }
  for (const blocker of [hit("wall",2.5),hit("ecology-trunk",1),hit("food",2.4),hit("avatar",2.6)]) {
    const blocked = [proxy,blocker,bush];
    assert.equal(prioritizeWildsLocalPlayerHit(blocked),blocked);
  }
});

test("both the floating wings and the ring can win the tap over a harvesting volume", () => {
  const proxy = {object:{name:"resource-tap-proxy", parent:null, userData:{}}, distance:2};
  for (const name of ["airborne-discovery-signal", "air-discovery-pulse"]) {
    const marker = {object:{name:"", parent:{name, parent:null, userData:{}},userData:{}}, distance:2.5};
    assert.equal(prioritizeWildsLocalPlayerHit([proxy,marker])[0],marker);
  }
});

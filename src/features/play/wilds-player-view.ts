import type { DomEvent, EventHandlers, Events, RootState } from "@react-three/fiber";

// OrbitControls reads clientHeight twice per drag sample, often just after
// the compass and HUD have written styles. Fiber already observes this stage
// in CSS pixels. Keep its live size through rotations without reconnecting
// listeners or changing the actual DOM element used for input and capture.
export function worldOrbitSurface(element: HTMLElement, read: () => Pick<RootState, "size">) {
  return new Proxy(element, {
    get(target, key) {
      if (key === "clientHeight" || key === "clientWidth") {
        const size = read().size;
        const pixels = Math.round(key === "clientHeight" ? size.height : size.width);
        return pixels > 0 ? pixels : Math.max(1, target[key]);
      }
      const value = Reflect.get(target, key, target);
      // Native methods require a real Element receiver.
      return typeof value === "function" ? value.bind(target) : value;
    }
  });
}

type WorldInput = Pick<RootState, "internal">;

// OrbitControls handles native input. Fiber raycasts the scene even on wheel
// and release. Check the live registry so construction, hover and capture can
// take over on the very first event, including midway through an orbit.
// Canvas always supplies a root miss callback, even without a prop. Every
// genuine tap still goes through Fiber, including misses on empty ground.
function cameraOnly({ internal }: WorldInput) {
  const { interaction, hovered, capturedMap } = internal;
  if (hovered.size || capturedMap.size) return false;
  for (let i = 0; i < interaction.length; i++) {
    const item = interaction[i] as { __r3f?: { handlers?: EventHandlers } };
    const h = item.__r3f?.handlers;
    if (!h || h.onWheel || h.onPointerDown || h.onPointerUp || h.onPointerMissed ||
        h.onPointerMove || h.onPointerOver || h.onPointerEnter || h.onPointerOut || h.onPointerLeave)
      return false;
  }
  return true;
}

export function worldCameraEvents(get: () => WorldInput, fiber: Events): Events {
  let press: PointerEvent | undefined, release: PointerEvent | undefined;
  let dragged = false;
  function track(point: PointerEvent) {
    if (!press || dragged || point.pointerId !== press.pointerId) return;
    // Track the whole path. A camera turn can end exactly over its first hit.
    const x = point.clientX - press.clientX, y = point.clientY - press.clientY;
    dragged = x * x + y * y > 8 * 8;
  }
  return {
    ...fiber,
    onPointerDown(event) {
      const point = event as PointerEvent;
      release = undefined;
      dragged = false;
      press = point.isPrimary && point.button === 0 && cameraOnly(get()) ? point : undefined;
      fiber.onPointerDown(event); // Fiber owns initial hits and click coordinates.
    },
    onPointerMove(event) {
      const state = get();
      if (!cameraOnly(state)) {
        press = undefined;
        return fiber.onPointerMove(event);
      }
      if (event.type === "pointermove") track(event as PointerEvent);
      state.internal.lastEvent.current = event as DomEvent;
    },
    onPointerUp(event) {
      const state = get(), point = event as PointerEvent;
      const orbit = cameraOnly(state);
      track(point);
      release = orbit && dragged && press?.pointerId === point.pointerId ? point : undefined;
      press = undefined;
      if (!orbit) return fiber.onPointerUp(event);
      state.internal.lastEvent.current = point;
    },
    onPointerCancel(event) {
      press = release = undefined;
      fiber.onPointerCancel(event);
    },
    onClick(event) {
      const end = release, click = event as MouseEvent;
      release = undefined;
      // Ignore only the compatible click from this completed orbit. Keyboard
      // activation, independent taps and clicks in an editor still reach Fiber.
      if (end && click.detail > 0 && click.button === 0 && click.target === end.target &&
          (!("pointerId" in click) || click.pointerId === end.pointerId) &&
          click.timeStamp >= end.timeStamp && click.timeStamp - end.timeStamp < 500 &&
          Math.abs(click.clientX - end.clientX) < 2 && Math.abs(click.clientY - end.clientY) < 2) {
        const state = get();
        if (cameraOnly(state)) {
          state.internal.lastEvent.current = click;
          return;
        }
      }
      fiber.onClick(event);
    },
    onWheel(event) {
      const state = get();
      if (!cameraOnly(state)) return fiber.onWheel(event);
      state.internal.lastEvent.current = event as WheelEvent;
    },
  };
}

export const WILDS_FIRST_PERSON_DISTANCE = .045;
export const WILDS_FIRST_PERSON_ZOOM_EXIT = .0455;
export type WildsPlayerEyePose = {
  x:number; y:number; z:number;
  bodyYaw?:number; gazeYaw?:number; gazePitch?:number;
  viewYaw?:number; viewPitch?:number; fixedBody?:boolean;
};
type Point = WildsPlayerEyePose;

/** Keep the camera at the rendered binocular midpoint while retaining free look. */
export function writeWildsEmbodiedEyeAnchor(position: Point, target: Point, eye: Point, clearance: number) {
  const dx=position.x-target.x,dy=position.y-target.y,dz=position.z-target.z;
  position.x=eye.x; position.y=eye.y+clearance; position.z=eye.z;
  target.x=position.x-dx; target.y=position.y-dy; target.z=position.z-dz;
}

export function wildsPlayerTapDestination(sleepMode?: string): "dream" | "first-person" {
  return sleepMode === "sleep" || sleepMode === "bed" ? "dream" : "first-person";
}

/** Reuses the existing orbit camera and direction; no second camera or frame loop. */
export function writeWildsPlayerViewPose(position: Point, target: Point, targetY: number, distance: number) {
  const dx = position.x - target.x, dy = position.y - target.y, dz = position.z - target.z;
  const length = Math.hypot(dx, dy, dz);
  const scale = length > 1e-8 ? distance / length : 0;
  target.y = targetY;
  position.x = target.x + dx * scale;
  position.y = target.y + dy * scale;
  position.z = target.z + (length > 1e-8 ? dz * scale : distance);
}

export function wildsFirstPersonZoomedOut(position: Point, target: Point) {
  return Math.hypot(position.x - target.x, position.y - target.y, position.z - target.z) > WILDS_FIRST_PERSON_ZOOM_EXIT;
}

type HitObject = {name: string; parent: HitObject | null; userData: Record<string, unknown>};
// Fiber already sorted these intersections front to back. Only move a hit
// past invisible resource proxies or foliage touching the actual hiding spot.
// A wall, another actor or a gap between the objects ends the search.
export function prioritizeWildsLocalPlayerHit<T extends {object: HitObject; distance?: number}>(hits: T[]): T[] {
  let sceneryDepth: number | undefined;
  for (let i = 0; i < hits.length; i++) {
    const hit = hits[i];
    if (hit.object.name === "resource-tap-proxy") continue;
    if (sceneryDepth !== undefined && (hit.distance === undefined || hit.distance - sceneryDepth > .65)) break;
    const name = hit.object.name;
    if (name === "ecology-trunk" || name === "ecology-stone" || name === "ecology-shrub") {
      if (hit.distance === undefined) break;
      sceneryDepth ??= hit.distance;
      continue;
    }
    let object: HitObject | null = hit.object;
    while (object) {
      if (object.name === "wilds-discovery-cover" || object.name === "airborne-discovery-signal"
        || object.name === "air-discovery-pulse" || (sceneryDepth === undefined && object.userData.wildsLocalPlayer === true)) {
        if (!i) return hits;
        return [hit, ...hits.slice(0, i), ...hits.slice(i + 1)];
      }
      object = object.parent;
    }
    break;
  }
  return hits;
}

// OrbitControls measures the angle from the target back to the eye. The
// explorer faces local -Z, so this azimuth equals the rendered torso yaw.
export const WILDS_NECK_YAW = 80 * Math.PI / 180;
export const WILDS_EYE_MIN_POLAR = (90 - 70) * Math.PI / 180;
export const WILDS_EYE_MAX_POLAR = (90 + 55) * Math.PI / 180;

export function wildsNeckOffset(yaw:number,body:number){
  return Math.max(-WILDS_NECK_YAW,Math.min(WILDS_NECK_YAW,wildsNeckDelta(yaw-body)));
}

// The view tracks the finger directly. The body takes only the excess yaw,
// retaining a relaxed over-shoulder glance when the swipe ends.
const shoulderTurn=55*Math.PI/180;
export function wildsFirstPersonBodyYaw(body:number,view:number){
  const delta=wildsNeckDelta(view-body);
  return Math.abs(delta)<=shoulderTurn+1e-9 ? body : body+delta-Math.sign(delta)*shoulderTurn;
}

function wildsNeckDelta(angle:number){
  if (Math.abs(angle)<=Math.PI) return angle;
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

// A signed lift drives the leading foot first, then the trailing foot. This
// only poses the legs. Neither the camera nor the player waits for a step.
export function advanceWildsTurnStep(step:{phase:number; turn:number; lead:number}, deltaYaw:number, dt:number){
  if (step.phase>.75) step.turn+=deltaYaw;
  if(step.phase>=1){
    if(Math.abs(step.turn)<.06)return 0;
    step.lead=Math.sign(step.turn);
    step.phase=0;
    step.turn=0;
  }
  step.phase=Math.min(1,step.phase+dt/.28);
  if(step.phase===1) return 0;
  const swing=Math.sin(step.phase*2*Math.PI);
  return step.lead*swing*Math.abs(swing);
}

/** Called on entry and on control changes. The old orbit never chooses the
 * initial sightline, and only a fixed stance limits horizontal look. */
export function writeWildsFirstPersonLook(position:Point,target:Point,eye:WildsPlayerEyePose,enter=false){
  const body=eye.bodyYaw??0;
  const dx=position.x-target.x,dz=position.z-target.z;
  const yaw=enter?eye.gazeYaw??body:Math.atan2(dx,dz);
  const pitch=enter?eye.gazePitch??0:Math.atan2(target.y-position.y,Math.hypot(dx,dz));
  eye.viewYaw=eye.fixedBody?body+wildsNeckOffset(yaw,body):yaw;
  eye.viewPitch=Math.max(WILDS_EYE_MIN_POLAR-Math.PI/2,Math.min(WILDS_EYE_MAX_POLAR-Math.PI/2,pitch));
  if(!enter && Math.abs(pitch-eye.viewPitch)<1e-9 && Math.abs(yaw-eye.viewYaw)<1e-9)return;
  const horizontal=WILDS_FIRST_PERSON_DISTANCE*Math.cos(eye.viewPitch);
  target.x=position.x-horizontal*Math.sin(eye.viewYaw);
  target.y=position.y+WILDS_FIRST_PERSON_DISTANCE*Math.sin(eye.viewPitch);
  target.z=position.z-horizontal*Math.cos(eye.viewYaw);
}

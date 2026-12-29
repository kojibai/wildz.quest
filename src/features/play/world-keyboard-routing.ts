import type { WildsInput } from "./game-state";
import { cameraRelativeMovement, dpadMovementIntent, nextWildsMovementDeadline, type WildsMovementMode } from "./wilds-movement";

type WorldKeyboardEvent = Pick<KeyboardEvent, "key" | "defaultPrevented" | "target">;
type MoveDirection = Extract<WildsInput, { type: "move" }>["direction"];

const INTERACTIVE_KEYBOARD_TARGET = [
  "input",
  "textarea",
  "select",
  "button",
  "[contenteditable='true']",
  "[role='listbox']",
  "[role='option']",
  "[role='menu']",
  "[role='dialog']"
].join(", ");

function isInteractiveKeyboardTarget(target: WorldKeyboardEvent["target"]) {
  return !!(target as { closest?: (selector: string) => unknown } | null)?.closest?.(INTERACTIVE_KEYBOARD_TARGET);
}

// A quick field action may take button focus while the player is walking.
// Keep WASD on the trail, leaving activation and dialog navigation alone.
function acceptsTrailMovement(target: EventTarget | null) {
  const element = target as Element | null;
  return element?.matches?.("button.wildz-crew-control:enabled, button.wilds-capability-control:enabled, button.wilds-companion-command:enabled")
    && !element.closest("[role='dialog'], [inert]");
}

// Let the focused world pad use the same clock as WASD. Other pads (such
// as placement) own their keys and never feed the walking controller.
function worldPad(target: EventTarget | null) {
  const element = target as Element | null;
  return element?.matches?.("button.wildz-dpad[data-world-keys]:enabled")
    && !element.closest("[role='dialog'], [inert]");
}

export function worldInputForKeyboardEvent(
  event: WorldKeyboardEvent,
  occurredAt: () => string = () => new Date().toISOString()
): WildsInput | null {
  if (event.defaultPrevented) return null;
  const key = event.key.toLowerCase();
  if (isInteractiveKeyboardTarget(event.target)
    && !(worldPad(event.target) && /^(arrow(up|down|left|right)|[wasd])$/.test(key))
    && (!/^[wasd]$/.test(key) || !acceptsTrailMovement(event.target))) return null;
  return key === "arrowup" || key === "w" ? { type: "move", direction: "north" }
    : key === "arrowdown" || key === "s" ? { type: "move", direction: "south" }
      : key === "arrowleft" || key === "a" ? { type: "move", direction: "west" }
        : key === "arrowright" || key === "d" ? { type: "move", direction: "east" }
          : key === "t" ? { type: "train", at: occurredAt() }
            : key === "m" ? { type: "mission" }
              : key === "r" ? { type: "rest", at: occurredAt() }
                : null;
}

export function installWildsWorldKeyboardInput(
  host: Pick<Window, "addEventListener" | "removeEventListener" | "requestAnimationFrame" | "cancelAnimationFrame" | "performance">,
  onInput: (input: WildsInput, immediate?: boolean) => void,
  readHeading: () => number,
  readMode: () => WildsMovementMode
) {
  const held = new Map<string, MoveDirection>();
  let frame: number | null = null;
  let next: number | null = null;

  const emit = (now: number, immediate = false) => {
    next = nextWildsMovementDeadline(next, now);
    const directions = new Set(held.values());
    const x = Number(directions.has("east")) - Number(directions.has("west"));
    const z = Number(directions.has("south")) - Number(directions.has("north"));
    if (x || z) onInput(dpadMovementIntent(cameraRelativeMovement({ x, z }, readHeading()), readMode()), immediate);
  };
  const tick = (now: number) => {
    frame = null;
    if (next === null || now >= next) emit(now);
    if (held.size) frame = host.requestAnimationFrame(tick);
  };
  const stop = () => {
    held.clear();
    if (frame !== null) host.cancelAnimationFrame(frame);
    frame = next = null;
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const input = worldInputForKeyboardEvent(event);
    if (!input) return;
    event.preventDefault();
    if (input.type !== "move") {
      onInput(input);
      return;
    }
    if (event.repeat) return;
    held.set(event.key.toLowerCase(), input.direction);
    if (frame === null) {
      // Match the pad's first accepted step. A synchronous commit may
      // transfer input ownership to a panel and detach this listener.
      emit(host.performance.now(), true);
      if (held.size) frame = host.requestAnimationFrame(tick);
    }
  };
  const onKeyUp = (event: KeyboardEvent) => {
    held.delete(event.key.toLowerCase());
    if (!held.size) stop();
  };
  const onFocus = (event: FocusEvent) => {
    if (isInteractiveKeyboardTarget(event.target) && !worldPad(event.target) && !acceptsTrailMovement(event.target)) stop();
  };
  host.addEventListener("keydown", onKeyDown);
  host.addEventListener("keyup", onKeyUp);
  host.addEventListener("blur", stop);
  host.addEventListener("focusin", onFocus);
  return () => {
    stop();
    host.removeEventListener("keydown", onKeyDown);
    host.removeEventListener("keyup", onKeyUp);
    host.removeEventListener("blur", stop);
    host.removeEventListener("focusin", onFocus);
  };
}

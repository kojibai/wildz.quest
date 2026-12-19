import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as gesture from "../src/features/play/companion-command-gesture";

// Exercise the real button and document handlers with capture unavailable,
// following the D-pad test's DOM boundary. No render is needed between inputs.
function mountCommand() {
  const document = new EventTarget();
  const window = Object.assign(new EventTarget(), {
    setTimeout: () => 1, clearTimeout() {}, requestAnimationFrame: () => 1, cancelAnimationFrame() {}
  });
  const cleanup: (() => void)[] = [];
  const react = {
    useRef: (current: unknown) => ({ current }),
    useMemo: (read: () => unknown) => read(),
    useState: (value: unknown) => [value, () => {}],
    useEffect(effect: () => void | (() => void)) {
      const dispose = effect();
      if (dispose) cleanup.push(dispose);
    }
  };
  const jsx = (type: unknown, props: unknown) => ({ type, props });
  const compiled = ts.transpileModule(readFileSync("src/features/play/WildsCompanionCommand.tsx", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX }
  });
  const exports = {} as { WildsCompanionCommand(props: unknown): { props: { children: { props: any }[] } } };
  runInNewContext(compiled.outputText, {
    exports, document, window, performance: { now: () => 0 },
    require(name: string) {
      if (name === "react") return react;
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (name === "./companion-command-gesture") return gesture;
      if (name === "./wilds-haptics") return { playWildsHaptic() {} };
      if (name === "./schedule-after-paint") return { scheduleAfterPaint: () => () => {} };
      return {};
    }
  });
  const actions: string[] = [];
  const command = exports.WildsCompanionCommand({
    activeEntry: { asset: { id: "b", manifest: { variant: { traits: { palette: {} } } } } },
    carousel: { previousId: "a", nextId: "c" },
    onAudioCue: (cue: string) => { if (cue === "companion-tap") actions.push("tap"); },
    onSelectCard: (id: string) => actions.push(id),
    onRequestDrawer: (snap: string) => actions.push(snap)
  });
  const button = command.props.children[1]!.props;
  const target = {
    setPointerCapture() { throw Error("unavailable"); }, hasPointerCapture: () => false,
    style: { setProperty() {}, removeProperty() {} }
  };
  const down = (pointerId: number, isPrimary = true) => button.onPointerDown({
    pointerId, isPrimary, pointerType: "touch", currentTarget: target, clientX: 100, clientY: 600, preventDefault() {}
  });
  const release = (pointerId: number, dx = 0, dy = 0, type = "pointerup") =>
    document.dispatchEvent(Object.assign(new Event(type), { pointerId, clientX: 100 + dx, clientY: 600 + dy }));
  return { down, release, actions, window, unmount: () => cleanup.forEach(fn => fn()) };
}

test("an outside release cycles once and leaves tap and Slate responsive", () => {
  const pad = mountCommand();
  pad.down(1);
  pad.down(2, false);
  pad.release(2, 90);
  pad.release(1, -90);
  pad.release(1, -90);
  pad.down(3); pad.release(3);
  pad.down(4); pad.release(4, 0, -90);
  assert.deepEqual(pad.actions, ["a", "tap", "preview"]);
  pad.unmount();
});

test("missing releases, cancellations and app interruptions never strand the selector", () => {
  const pad = mountCommand();
  pad.down(1);
  pad.down(2); pad.release(1, -70); pad.release(2, 70);
  pad.down(3); pad.release(3, 70, 0, "pointercancel");
  pad.down(4, false); pad.release(4, -70);
  pad.down(5); pad.window.dispatchEvent(new Event("blur")); pad.release(5, 70);
  pad.down(6, false); pad.release(6);
  pad.down(7); pad.window.dispatchEvent(new Event("pagehide")); pad.release(7, 70);
  pad.down(8); pad.unmount(); pad.release(8, 70);
  assert.deepEqual(pad.actions, ["c", "a", "tap"]);
});

// Public, counterless receipt saved by the unmodified v130 SDK. Only the
// installed SDK can verify and resume it.
import { mock } from "node:test";
import { readFileSync } from "node:fs";
import { prepareReceizKai } from "@receiz/sdk";

let elapsed = 0;
export function advanceElapsed(ms: number) { elapsed += ms; }

// Call from the test module after imports. Even a module-level before hook
// can expose a temporary window while Next selects its server or WebGL loader.
export async function prepareTestKai() {
  const receipt = readFileSync("tests/support/receiz-kai-receipt.json", "utf8");
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: {
    localStorage: { getItem: (key: string) => key === "receiz.kai.resumption.v1" ? receipt : null }
  } });
  // The reader binds performance.now during restore. Control only that elapsed
  // interval so repeated samples and whole-pulse rollovers are deterministic.
  const timer = mock.method(performance, "now", () => elapsed);
  try {
    await prepareReceizKai();
  } finally {
    timer.mock.restore();
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
  }
}

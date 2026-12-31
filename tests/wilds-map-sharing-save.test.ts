import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";
import { mountPanelComponent, panelElements } from "./support/panel-component-harness";
import type { WildsExplorationAtlas } from "../src/features/play/wilds-exploration-atlas";

/** Keep the component, shared coordinator and native save rail real. Replace only
 * the costly map raster and device sealer boundaries, with distinguishable bytes. */
test("explicit Map Save retains the requested atlas while later discovery warmup is queued", async () => {
  const portKey = Symbol.for("wildz.test.map-save-pressure");
  const globals = globalThis as typeof globalThis & { [portKey]?: unknown };
  let release!: () => void, started!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const firstStarted = new Promise<void>(resolve => { started = resolve; });
  const built: string[] = [];
  globals[portKey] = {
    render: async (atlas: WildsExplorationAtlas) => {
      const label = atlas.siteKeys[0]!; built.push(label);
      if (label === "old") { started(); await gate; }
      return new Blob([label], { type: "image/png" });
    },
    seal: async ({ bytes, filename }: { bytes: Uint8Array; filename: string }) => ({ bytes, filename, mimeType: "image/png", blob: new Blob([bytes.slice().buffer], { type: "image/png" }) })
  };
  const hook = registerHooks({ resolve(specifier, context, nextResolve) {
    const source = specifier.endsWith("/wilds-map-image-render.js")
      ? 'export const renderWildsMapImage = (...args) => globalThis[Symbol.for("wildz.test.map-save-pressure")].render(...args);'
      : specifier.endsWith("/wildz-game-image-export.js")
        ? 'export const prepareWildzGameImage = (...args) => globalThis[Symbol.for("wildz.test.map-save-pressure")].seal(...args);' : null;
    return source ? { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true } : nextResolve(specifier, context);
  } });
  const windowDescriptor = Object.getOwnPropertyDescriptor(globalThis, "window"), navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  let id = 0;
  const frames = new Map<number, FrameRequestCallback>(), tasks = new Map<number, () => void>();
  const files: File[] = [];
  const events = new EventTarget();
  Object.defineProperty(globalThis, "window", { configurable: true, value: Object.assign(events, {
    requestAnimationFrame(callback: FrameRequestCallback) { frames.set(++id, callback); return id; },
    cancelAnimationFrame: (handle: number) => frames.delete(handle),
    setTimeout(callback: () => void) { tasks.set(++id, callback); return id; },
    clearTimeout: (handle: number) => tasks.delete(handle)
  }) });
  const device = { onLine:true, standalone:true, canShare: () => true, share: async (data: ShareData) => { files.push(...data.files ?? []); } };
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: device });
  const paint = () => { const work = [...frames.values()]; frames.clear(); work.forEach(callback => callback(0)); const later = [...tasks.values()]; tasks.clear(); later.forEach(callback => callback()); };
  const { WildsMapSharing } = await import("../src/features/play/WildsMapSharing");
  const panel = mountPanelComponent(WildsMapSharing);
  const atlas = (label: string): WildsExplorationAtlas => ({ version: 1, rows: [], siteKeys: [label] });
  const onImport = () => {};
  try {
    const hidden = atlas("restored");
    panel.render({ atlas: hidden, onImport, active: false }); panel.flushEffects(); paint();
    panel.render({ atlas: hidden, onImport, active: true }); panel.flushEffects();
    panel.render({ atlas: hidden, onImport, active: false }); panel.flushEffects(); paint();
    for (let i = 0; i < 100; i++) {
      panel.render({ atlas: atlas("walk-" + i), onImport, active: false }); panel.flushEffects(); paint();
    }
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(built, [], "hidden updates and closing before paint cannot start an export");
    panel.render({ atlas: atlas("old"), onImport }); panel.flushEffects(); paint(); await firstStarted;
    const requested = atlas("requested");
    const tree = panel.render({ atlas: requested, onImport }); panel.flushEffects();
    const save = panelElements(tree).find(element => element.type === "button" && element.props["aria-label"] === "Save map image");
    assert.ok(save); (save.props.onClick as () => void)();
    const latest = atlas("new discovery");
    panel.render({ atlas: latest, onImport }); panel.flushEffects(); paint();
    release();
    for (let turn = 0; turn < 8; turn++) await new Promise(resolve => setImmediate(resolve));
    assert.equal(files.length, 1, "the explicit requested Map Save must reach device sharing");
    assert.equal(await files[0]!.text(), "requested");
    assert.deepEqual(built, ["old", "requested", "new discovery"]);

    function controls(active = true, current = latest) {
      const tree = panel.render({ atlas: current, onImport, active });
      panel.flushEffects();
      return panelElements(tree).filter(el => el.type === "button");
    }
    const nearby = () => controls().find(el => /nearby/.test(String(el.props["aria-label"])));
    assert.equal(nearby(), undefined);
    device.onLine = false;
    events.dispatchEvent(new Event("offline"));
    assert.equal(controls().length, 2, "the phone toolbar keeps both existing slots");
    const mobile = nearby();
    assert.equal(mobile?.props["aria-label"], "Save map or share nearby");
    (mobile!.props.onClick as () => void)();
    assert.equal(files.length, 2, "the native sheet opens inside the tap");
    assert.equal(await files[1]!.text(), "new discovery");
    device.standalone = false;
    assert.equal(nearby()?.props["aria-label"], "Share map nearby");
    assert.ok(controls().some(el => el.props["aria-label"] === "Save map image"));
    device.onLine = true;
    events.dispatchEvent(new Event("online"));
    assert.equal(nearby(), undefined);
    device.canShare = () => false;
    device.onLine = false;
    events.dispatchEvent(new Event("offline"));
    assert.equal(nearby(), undefined);
    assert.equal(controls(false).length, 2);
    paint();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(built, ["old", "requested", "new discovery"], "offline and online events never reseal the map");
    device.onLine = true;
    events.dispatchEvent(new Event("online"));
    device.standalone = true;
    device.canShare = () => true;
    const surface = { ...atlas("surface"), rows: [{ z: 1, ranges: [{ minX: -5000, maxX: 5000 }] }] };
    controls(true, surface);
    assert.equal(controls(true, surface).length, 2);
    paint();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(built.length, 3, "opening a surface atlas draws no export");
    device.onLine = false;
    events.dispatchEvent(new Event("offline"));
    const request = controls(true, surface).find(el => el.props["aria-label"] === "Save map or share nearby");
    assert.ok(request);
    (request.props.onClick as () => void)();
    for (let turn = 0; turn < 8; turn++) await new Promise(resolve => setImmediate(resolve));
    assert.equal(await files.at(-1)!.text(), "surface");
    assert.deepEqual(built, ["old", "requested", "new discovery", "surface"]);
  } finally {
    release(); panel.unmount(); hook.deregister(); delete globals[portKey];
    if (windowDescriptor) Object.defineProperty(globalThis, "window", windowDescriptor); else Reflect.deleteProperty(globalThis, "window");
    if (navigatorDescriptor) Object.defineProperty(globalThis, "navigator", navigatorDescriptor); else Reflect.deleteProperty(globalThis, "navigator");
  }
});

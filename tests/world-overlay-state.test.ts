import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createWorldOverlayStore, initialWorldOverlayState, reduceWorldOverlay, shouldSuspendWildsWorld } from "../src/features/play/world-overlay-state";
import { restorePlayModalFocusOnRelease } from "../src/features/play/use-play-modal-lifecycle";

describe("living-world overlay authority", () => {
  it("publishes drawer snaps only to controls while keeping world ownership in sync", () => {
    const store = createWorldOverlayStore();
    const stage = store.readStage();
    let updates = 0;
    const unsubscribe = stage.subscribe(() => { updates += 1; });
    for (let i = 0; i < 1000; ++i) {
      const snap = i % 2 === 0 ? "preview" : "closed";
      store.reduce({ type: "drawer", snap });
      const controls = stage.readControls();
      assert.equal(controls.drawerSnap, snap);
      assert.equal(store.readStage(), stage);
      store.reduce({ type: "drawer", snap });
      assert.equal(stage.readControls(), controls);
    }
    assert.equal(updates, 1000);
    unsubscribe();
    store.reduce({ type: "tools", open: true });
    assert.equal(store.readStage().toolsOpen, true);
    store.reduce({ type: "drawer", snap: "expanded" });
    assert.equal(store.readStage().toolsOpen, false);
    store.reduce({ type: "exclusive", owner: "combat" });
    store.reduce({ type: "drawer", snap: "preview" });
    assert.equal(store.readStage().exclusiveOwner, "combat");
    assert.equal(store.readControls().drawerSnap, "closed");
    store.reduce({ type: "dismiss" });
    assert.equal(store.readControls(), initialWorldOverlayState);
    assert.equal(updates, 1000);
  });

  it("pauses drawing behind Vault and resumes it for the visible world and creation tools", () => {
    assert.equal(shouldSuspendWildsWorld("command", "vault", false), true);
    assert.equal(shouldSuspendWildsWorld("none", null, false), false);
    assert.equal(shouldSuspendWildsWorld("creation", null, false), false);
    assert.equal(shouldSuspendWildsWorld("command", "construction", false), false);
    assert.equal(shouldSuspendWildsWorld("command", "satchel", false), false);
    assert.equal(shouldSuspendWildsWorld("market", null, false), true);
    assert.equal(shouldSuspendWildsWorld("profile", null, false, true), true);
    assert.equal(shouldSuspendWildsWorld("profile", null, false, false), false);
    assert.equal(shouldSuspendWildsWorld("none", null, false, true), false);
    assert.equal(shouldSuspendWildsWorld("dream", null, false), true);
    assert.equal(shouldSuspendWildsWorld("ceremony", "vault", false), true);
    assert.equal(shouldSuspendWildsWorld("ceremony", null, false), true);
    assert.equal(shouldSuspendWildsWorld("map", null, true), true);
    assert.equal(shouldSuspendWildsWorld("map", null, false), false);
  });

  it("keeps only one bottom expansion open", () => {
    const roster = reduceWorldOverlay(initialWorldOverlayState, { type: "drawer", snap: "preview" });
    const tools = reduceWorldOverlay(roster, { type: "tools", open: true });
    assert.equal(tools.drawerSnap, "closed");
    assert.equal(tools.toolsOpen, true);
  });

  it("dismisses every expansion for trainer, map, and combat ownership", () => {
    const open = reduceWorldOverlay(initialWorldOverlayState, { type: "drawer", snap: "expanded" });
    const blocked = reduceWorldOverlay(open, { type: "exclusive", owner: "combat" });
    assert.deepEqual(blocked, { drawerSnap: "closed", toolsOpen: false, panelKey: null, exclusiveOwner: "combat" });
  });

  it("makes wallet one exact exclusive owner", () => {
    const open = reduceWorldOverlay(initialWorldOverlayState, { type: "drawer", snap: "expanded" });
    const owned = reduceWorldOverlay(open, { type: "exclusive", owner: "wallet" });
    assert.deepEqual(owned, { drawerSnap: "closed", toolsOpen: false, panelKey: null, exclusiveOwner: "wallet" });
    assert.equal(reduceWorldOverlay(owned, { type: "tools", open: true }), owned);
  });

  it("restores the wallet origin exactly once after a takeover releases", () => {
    let focusCalls = 0;
    const origin = {} as HTMLElement;
    assert.equal(restorePlayModalFocusOnRelease("wallet", "profile", origin, () => { focusCalls += 1; return true; }), false);
    assert.equal(restorePlayModalFocusOnRelease("profile", "none", origin, () => { focusCalls += 1; return true; }), true);
    assert.equal(focusCalls, 1);
  });

  it("cancels ambiguous state on viewport changes without changing data", () => {
    const open = reduceWorldOverlay(initialWorldOverlayState, { type: "tools", open: true });
    assert.deepEqual(reduceWorldOverlay(open, { type: "viewport-change" }), initialWorldOverlayState);
  });
});

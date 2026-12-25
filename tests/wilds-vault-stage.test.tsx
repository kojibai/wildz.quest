import assert from "node:assert/strict";
import { test } from "node:test";
import { mountPanelComponent, panelElements } from "./support/panel-component-harness";
import { VaultCardStage } from "../src/features/play/VaultCardStage";
import { WildsChildCeremony } from "../src/features/play/WildsChildCeremony";
import { WildsCardScene } from "../src/features/play/WildsCardScene";
import { createOwnerBoundInitialPlayState } from "../src/features/play/game-state";

test("the phone Vault mounts the latest selection once when near and releases observation on close", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "IntersectionObserver");
  const targets = new Set<Element>();
  let notify!: (entries: { isIntersecting: boolean }[]) => void;
  class Observer {
    constructor(callback: typeof notify) { notify = callback; }
    observe(node: Element) { targets.add(node); }
    disconnect() { targets.clear(); }
  }
  Object.defineProperty(globalThis, "IntersectionObserver", { configurable: true, value: Observer });
  try {
    const props = { defer: true, name: "First", children: <span>First</span> };
    const stage = mountPanelComponent(VaultCardStage);
    const slot = panelElements(stage.render(props))[0]!;
    assert.equal(slot.props.className, "wilds-card-scene");
    (slot.props.ref as { current: unknown }).current = { closest: () => ({}) };
    stage.flushEffects();
    assert.equal(targets.size, 1);
    notify([{ isIntersecting: false }]);
    const next = { ...props, name: "Second", children: <span>Second</span> };
    assert.notEqual(stage.render(next), next.children);
    notify([{ isIntersecting: true }]);
    assert.equal(targets.size, 0);
    assert.equal(stage.render(next), next.children);
    stage.flushEffects();
    assert.equal(stage.render(props), props.children);
    stage.unmount();

    const closed = mountPanelComponent(VaultCardStage);
    const waiting = panelElements(closed.render(props))[0]!;
    (waiting.props.ref as { current: unknown }).current = { closest: () => ({}) };
    closed.flushEffects();
    closed.unmount();
    assert.equal(targets.size, 0);
    assert.equal(mountPanelComponent(VaultCardStage).render({ ...props, defer: false }), props.children);
  } finally {
    if (original) Object.defineProperty(globalThis, "IntersectionObserver", original);
    else Reflect.deleteProperty(globalThis, "IntersectionObserver");
  }
});

test("skipping the egg mounts the held child immediately without triggering another birth", () => {
  const state = createOwnerBoundInitialPlayState("keeper", "2026-10-07T12:00:00.000Z");
  const child = state.inventory[0]!;
  state.lineageReveal = { childId: child.id, parentIds: ["a", "b"], eventId: "reveal" };
  const ceremony = mountPanelComponent(WildsChildCeremony);
  const props = { state, onInput: () => assert.fail("unexpected input") };
  const forming = panelElements(ceremony.render(props));
  assert.ok(!forming.some(n => n.type === WildsCardScene));
  const skip = forming.find(n => n.props.children === "Meet your child now")!;
  (skip.props.onClick as () => void)();
  const revealed = panelElements(ceremony.render(props));
  assert.equal(revealed.find(n => n.type === WildsCardScene)?.props.asset, child);
});

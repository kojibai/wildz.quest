import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { mountPanelComponent, panelElements } from "./support/panel-component-harness";
import { WildsCaptureReward } from "../src/features/play/WildsCaptureReward";
import { WildsCardScene } from "../src/features/play/WildsCardScene";
import { sealCollectedCard, verifyAnyWildsCard } from "../src/features/play/portable-card";

test("capture presents the held card offline and defers the dossier and export until requested", () => {
  const asset = sealCollectedCard({
    ownerReceizId: "explorer", encounterId: "capture-reveal", formId: "mintcub-1", capturedAt: "2026-10-07T12:00:00.000Z"
  });
  const snapshot = JSON.stringify(asset);
  const reopened: typeof asset = JSON.parse(snapshot);
  assert.ok(verifyAnyWildsCard(reopened).ok);
  const unexpected = () => assert.fail("presentation dispatched an action");
  const actions = { onClose: unexpected, onOpenVault: unexpected, onSaveProof: async () => unexpected() };
  assert.equal(renderToStaticMarkup(<WildsCaptureReward {...actions} asset={null} />), "");
  const front = renderToStaticMarkup(<WildsCaptureReward {...actions} asset={reopened} />);
  for (const text of ["wilds-card-scene", "wilds-card-art", "Flip card", "Save verified card",
    "Replay card reveal", "Inspect card", "Open Card Vault", "Swipe to flip", asset.proof.digest.slice(7, 19)]) {
    assert.ok(front.includes(text), text);
  }
  assert.ok(!front.includes("Living card back"));
  const back = renderToStaticMarkup(<WildsCardScene asset={reopened} origin="https://wildz.quest" qr="" deferBack flipped />);
  assert.ok(back.includes("Living card back"));
  assert.ok(back.includes("is-flipped"));
  assert.equal(JSON.stringify(reopened), snapshot);
});

test("finger drags follow the card, leave scrolling alone and turn only once on release", () => {
  const asset = sealCollectedCard({
    ownerReceizId: "explorer", encounterId: "capture-swipe", formId: "mintcub-1", capturedAt: "2026-10-07T12:00:00.000Z"
  });
  const scene = mountPanelComponent(WildsCardScene);
  const flips: boolean[] = [];
  const styles = new Map<string, string>();
  const node = {
    style: {
      setProperty: (name: string, value: string) => styles.set(name, value),
      removeProperty: (name: string) => styles.delete(name)
    },
    dataset: {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 300, height: 420 })
  };
  const original = Object.getOwnPropertyDescriptor(globalThis, "Element");
  class Hit {
    constructor(readonly control: boolean) {}
    closest() { return this.control ? this : null; }
  }
  Object.defineProperty(globalThis, "Element", { value: Hit, configurable: true });
  try {
    const drag = (dx: number, dy: number, cancel = false, control = false) => {
      const { props } = panelElements(scene.render({
        asset, origin: "https://wildz.quest", qr: "", tapToFlip: true, flipped: flips.at(-1) ?? false,
        onFlippedChange: side => flips.push(side)
      }))[0]!;
      (props.ref as { current: typeof node }).current = node;
      const point = { target: new Hit(control), currentTarget: node, isPrimary: true, button: 0,
        pointerType: "touch", pointerId: 4, clientX: 150, clientY: 210 };
      const send = (handler: string) => (props[handler] as (e: typeof point) => void)(point);
      send("onPointerDown");
      point.clientX += dx;
      point.clientY += dy;
      send("onPointerMove");
      const turn = parseFloat(styles.get("--turn-drag") ?? "0");
      send(cancel ? "onPointerCancel" : "onPointerUp");
      assert.equal(styles.has("--turn-drag"), false);
      return turn;
    };
    assert.ok(drag(-90, 2) < 0);
    assert.equal(drag(5, -110), 0);
    assert.equal(drag(95, 1, false, true), 0);
    drag(96, 3, true);
    drag(16, 1);
    assert.deepEqual(flips, [true]);
    assert.ok(drag(92, 3) > 0);
    drag(0, 0);
    assert.deepEqual(flips, [true, false, true]);
  } finally {
    if (original) Object.defineProperty(globalThis, "Element", original);
    else Reflect.deleteProperty(globalThis, "Element");
  }
});

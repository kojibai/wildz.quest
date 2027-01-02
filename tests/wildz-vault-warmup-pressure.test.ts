import assert from "node:assert/strict";
import test from "node:test";
import { WildsInventory } from "../src/features/play/WildsInventory";
import { mountPanelComponent, panelElements } from "./support/panel-component-harness";
import { initialPlayState } from "../src/features/play/game-state";
import {admitLocallySealedWildsInventory,admittedInventoryDiagnostics} from "../src/features/play/admitted-inventory";
import { sealCollectedCard, wildsCardVerificationDiagnostics } from "../src/features/play/portable-card";
import { admitLegacyCard } from "../src/features/play/living-card-proof";
import { cardArtifactFingerprint } from "../src/features/play/prepared-card-artifact";
import { createWildsPlayerVault } from "../src/features/play/wilds-player-vault";
import { deriveKaiKlokMoment } from "../src/features/play/kai-klok-moment";
import type { WildzPreparedIdentityOwnedCard } from "../src/lib/receiz/wildz-identity-adapter";

const occurredAt = "2026-10-10T12:00:00.000Z";
function setup() {
  const asset = admitLegacyCard(sealCollectedCard({ formId: "mintcub-1", ownerReceizId: "keeper", encounterId: "warmup", capturedAt: occurredAt }), occurredAt);
  const state = { ...initialPlayState, inventory: [asset] };
  const raw: Parameters<typeof createWildsPlayerVault>[0] = { playerId: "keeper", exportedAt: occurredAt, playState: state,
    settings: { avatarStyle: null, movementMode: "walk", audio: {} }, personalEvents: [],
    canonicalCursor: { worldId: "wilds:global:v3", revision: 0, eventId: null }, receipts: [] };
  let hashes = 0, preparations = 0, saves = 0;
  const inputs: unknown[] = [];
  const artifact = { assetId: asset.id, bytes: new Uint8Array([1]), filename: "card.png", mimeType: "image/png", ownerReceizId: "keeper", cardFingerprint: cardArtifactFingerprint(asset) };
  let finish: ((value: WildzPreparedIdentityOwnedCard) => void) | undefined;
  let preparedAtSave: WildzPreparedIdentityOwnedCard | undefined;
  const props = {
    state, ownerReceizId: "keeper", kaiMoment: deriveKaiKlokMoment({ occurredAt, authority: "local" }), focusedAssetId: asset.id,
    cardOrder: "rarity", onCardOrderChange: () => {},
    playerVault: () => { hashes++; return createWildsPlayerVault(raw); },
    playerVaultInput: () => raw,
    vaultAdmission: {} as Parameters<typeof WildsInventory>[0]["vaultAdmission"],
    onPrepareCard: async (_asset: unknown, player: unknown, options?: { speculative?: boolean; allowPrompt?: boolean }) => { preparations++; inputs.push(player); assert.equal(options?.allowPrompt, true); assert.ok(!options?.speculative); return new Promise<WildzPreparedIdentityOwnedCard>(resolve => { finish = resolve; }); },
    onExportCard: async (_asset: unknown, _player: unknown, prepared?: WildzPreparedIdentityOwnedCard) => { saves++; preparedAtSave = prepared; },
    onExportVault: async () => {}, onInput: () => {}, onRestoreArtifact: async () => { throw new Error("unused"); }
  } satisfies Parameters<typeof WildsInventory>[0] & { playerVaultInput: () => typeof raw };
  return { props, asset, artifact, inputs, raw, saves: () => saves, counts: () => ({ hashes, preparations }), finish: () => finish?.(artifact), saved: () => preparedAtSave };
}
function platform() {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window"), originalFetch = globalThis.fetch;
  let next = 0;
  const frames = new Map<number, FrameRequestCallback>(), tasks = new Map<number, { run: () => void; delay: number }>();
  Object.defineProperty(globalThis, "window", { configurable: true, value: {
    requestAnimationFrame: (callback: FrameRequestCallback) => { frames.set(++next, callback); return next; },
    cancelAnimationFrame: (id: number) => frames.delete(id),
    setTimeout: (run: () => void, delay = 0) => { tasks.set(++next, {run, delay}); return next; }, clearTimeout: (id: number) => tasks.delete(id),
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    location: { origin: "https://fixture.invalid" }, localStorage: { getItem: () => null }, addEventListener() {}, removeEventListener() {}, dispatchEvent() {}
  } });
  globalThis.fetch = async () => new Response("{}", { status: 404 });
  return { paint() { const work = [...frames.values()]; frames.clear(); work.forEach(callback => callback(0)); },
    task(limit = Infinity) { for (const [id, task] of [...tasks]) if (task.delay <= limit) { tasks.delete(id); task.run(); } },
    restore() { globalThis.fetch = originalFetch; if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow); else Reflect.deleteProperty(globalThis, "window"); } };
}
const flush = () => new Promise<void>(resolve => setImmediate(resolve));

test("Vault browsing and remounts never prepare, sign or hash an export", async () => {
  const runtime = platform(), f = setup();
  Object.freeze(admitLocallySealedWildsInventory(f.props.state.inventory));
  const counts = () => [admittedInventoryDiagnostics().verifierCalls, wildsCardVerificationDiagnostics().executions];
  const before = counts();
  let requests = 0;
  globalThis.fetch = async () => { requests++; throw Error("offline"); };
  try {
    for (let i = 0; i < 3; i++) {
      const panel = mountPanelComponent(WildsInventory);
      try { panel.render(f.props); panel.flushEffects(); runtime.paint(); runtime.task(); await flush(); f.finish(); await flush(); }
      finally { panel.unmount(); }
    }
    assert.deepEqual(f.counts(), { hashes: 0, preparations: 0 });
    assert.deepEqual(f.inputs, []);
    assert.deepEqual(counts(), before);
    assert.equal(requests, 0);
  } finally { runtime.restore(); }
});

test("closing before the deferred warmup prevents any payload or export work", async () => {
  const runtime = platform(), f = setup();
  try {
    for (const afterPaint of [false, true]) {
      const panel = mountPanelComponent(WildsInventory);
      panel.render(f.props); panel.flushEffects();
      if (afterPaint) runtime.paint();
      panel.unmount(); runtime.paint(); runtime.task(); await flush();
    }
    assert.deepEqual(f.counts(), { hashes: 0, preparations: 0 });
  } finally { runtime.restore(); }
});

test("an old-owner late Save cannot hand a file to the new owner", async () => {
  const runtime = platform(), f = setup(), panel = mountPanelComponent(WildsInventory);
  try {
    panel.render(f.props); panel.flushEffects(); runtime.paint(); runtime.task(); await flush();
    const first = panelElements(panel.render(f.props)).find(el => el.props["aria-label"] === "Save verified card");
    assert.ok(first);
    (first.props.onClick as () => void)();
    runtime.paint(); runtime.task(); await flush();
    assert.equal(f.counts().preparations, 1);
    const changed = { ...f.props, ownerReceizId: "other_keeper" };
    panel.render(changed); panel.flushEffects();
    f.finish(); await flush();
    assert.equal(f.saves(), 0);
    assert.equal(f.saved(), undefined);
  } finally { panel.unmount(); runtime.restore(); }
});

test("a warm exact prepared card reaches Save synchronously without another payload hash", async () => {
  const runtime = platform(), f = setup(), panel = mountPanelComponent(WildsInventory);
  try {
    panel.render(f.props); panel.flushEffects(); runtime.paint(); runtime.task(); await flush();
    f.finish(); await flush();
    const tree = panel.render(f.props);
    const save = panelElements(tree).find(element => element.type === "button" && element.props["aria-label"] === "Save verified card");
    assert.ok(save);
    (save.props.onClick as () => void)();
    runtime.paint(); runtime.task(); await flush(); f.finish(); await flush();
    assert.equal(f.saves(), 1);
    assert.equal(f.inputs[0], f.raw);
    (save.props.onClick as () => void)();
    assert.equal(f.saves(), 2, "the second Save reaches the prepared file before yielding");
    assert.equal(f.counts().preparations, 1);
    assert.equal(f.saved(), f.artifact);
    assert.equal(f.counts().hashes, 0);
    await flush();
  } finally { panel.unmount(); runtime.restore(); }
});

test("a focused Vault opens on the exact card and large page jumps keep its detail selected", () => {
  const f = setup();
  const inventory = Array.from({length: 25}, (_, index) => {
    const capturedAt = new Date(Date.parse(occurredAt) + index * 1000).toISOString();
    return admitLegacyCard(sealCollectedCard({formId: "mintcub-1", ownerReceizId: "keeper",
      encounterId: `focused-${index}`, capturedAt}), capturedAt);
  });
  const focusedAssetId = inventory[24]!.id;
  const props = {...f.props, state: {...f.props.state, inventory}, focusedAssetId, cardOrder: "oldest" as const};
  const view = mountPanelComponent(WildsInventory);
  const elements = panelElements(view.render(props));
  const picker = elements.find(el => el.props["aria-label"] === "Vault page");
  assert.ok(picker);
  assert.equal(picker.props.value, 3);
  assert.ok(elements.some(el => el.props["aria-label"] === "Vault page 4 of 4"));
  assert.ok(elements.some(el => el.key === focusedAssetId && el.props["aria-pressed"] === true));
  (picker.props.onChange as (event: {target: {value: string}}) => void)({target: {value: "0"}});
  const first = panelElements(view.render(props));
  assert.ok(first.some(el => el.props["aria-label"] === "Vault page 1 of 4"));
  assert.ok(first.some(el => el.props.asset === inventory[24]));
  assert.deepEqual(f.counts(), {hashes: 0, preparations: 0});
  view.unmount();
});

test("rapid preview switches never render an export file", async () => {
  const runtime = platform(), f = setup(), panel = mountPanelComponent(WildsInventory);
  const inventory = [f.asset, ...["second", "third"].map(encounterId => admitLegacyCard(sealCollectedCard({
    formId: "mintcub-1", ownerReceizId: "keeper", encounterId, capturedAt: occurredAt
  }), occurredAt))];
  const props = { ...f.props, state: { ...f.props.state, inventory } };
  const render = () => {
    const tree = panel.render(props);
    panel.flushEffects();
    return panelElements(tree);
  };
  try {
    let elements = render();
    runtime.paint(); runtime.task(); await flush();
    f.finish(); await flush();
    for (const card of inventory.slice(1)) {
      const button = elements.find(element => element.key === card.id && element.type === "button");
      assert.ok(button);
      (button.props.onClick as () => void)();
      elements = render();
      assert.ok(elements.some(element => element.key === card.id && element.props["aria-pressed"] === true));
      runtime.paint();
    }
    runtime.task(); await flush();
    assert.deepEqual(f.counts(), { hashes: 0, preparations: 0 });
    f.finish(); await flush();
  } finally { panel.unmount(); runtime.restore(); }
});

test("briefly viewing a deep family skips speculative work while explicit Save still starts after paint", async () => {
  const runtime = platform(), f = setup(), panel = mountPanelComponent(WildsInventory);
  try {
    const asset = {...f.asset, manifest: {...f.asset.manifest, revisions: Array(40).fill(f.asset.manifest.revisions[0])}};
    f.artifact.cardFingerprint = cardArtifactFingerprint(asset);
    const tree = panel.render({...f.props, state: {...f.props.state, inventory: [asset]}});
    panel.flushEffects(); runtime.paint(); runtime.task(500); await flush();
    assert.equal(f.counts().preparations, 0);
    const save = panelElements(tree).find(el => el.props["aria-label"] === "Save verified card");
    assert.ok(save);
    (save.props.onClick as () => void)();
    runtime.paint(); runtime.task(0); await flush(); f.finish(); await flush();
    assert.equal(f.saves(), 1);
    panel.unmount(); runtime.task(); await flush();
    assert.equal(f.counts().preparations, 1);
  } finally { runtime.restore(); }
});

test("a menu visit can go straight into breeding without signing a preview, including repeated returns to the roster", async () => {
  const runtime = platform(), f = setup(), panel = mountPanelComponent(WildsInventory);
  const props = { ...f.props, automaticPreview: true };
  const render = () => {
    const elements = panelElements(panel.render(props));
    panel.flushEffects();
    runtime.paint();
    const toggle = elements.find(el => el.props["aria-label"] === "Fuse cards");
    assert.ok(toggle);
    return toggle.props.onClick as () => void;
  };
  try {
    const open = render();
    runtime.task(500); await flush();
    assert.equal(f.counts().preparations, 0);
    open();
    const close = render();
    runtime.task(); await flush();
    assert.equal(f.counts().preparations, 0);
    close();
    render(); runtime.task(); await flush();
    assert.equal(f.counts().preparations, 0);
    f.finish(); await flush();
    const reopen = render();
    reopen();
    const closeAgain = render();
    closeAgain();
    render(); runtime.task(); await flush();
    assert.equal(f.counts().preparations, 0);
  } finally { panel.unmount(); runtime.restore(); }
});

test("opening the Vault for breeding still allows explicit Save on the first paint", async () => {
  const runtime = platform(), f = setup(), panel = mountPanelComponent(WildsInventory);
  try {
    const tree = panel.render({ ...f.props, initialBreeding: true });
    panel.flushEffects(); runtime.paint(); runtime.task(); await flush();
    assert.equal(f.counts().preparations, 0);
    const save = panelElements(tree).find(el => el.props["aria-label"] === "Save verified card");
    assert.ok(save);
    (save.props.onClick as () => void)();
    runtime.paint(); runtime.task(0); await flush(); f.finish(); await flush();
    assert.equal(f.saves(), 1);
  } finally { panel.unmount(); runtime.restore(); }
});

test("Vault Send double tap starts one username gift without exporting a backup", async () => {
  const runtime = platform(), f = setup(), panel = mountPanelComponent(WildsInventory);
  const originals = ["document","HTMLElement"].map(key => [key,Object.getOwnPropertyDescriptor(globalThis,key)] as const);
  const sent: import("../src/features/play/wallet/wilds-wallet-asset-send").WildsWalletAssetSendRequest[] = [];
  const props = {...f.props, onSendGift: async (request: typeof sent[number]) => {
    sent.push(request);
    return {status:"sent" as const, message:"Sent"};
  }};
  try {
    Object.defineProperty(globalThis,"document",{configurable:true,value:{activeElement:null}});
    Object.defineProperty(globalThis,"HTMLElement",{configurable:true,value:class {}});
    let confirmed = 0;
    window.confirm = () => { confirmed++; return true; };
    const controls = () => panelElements(panel.render(props));
    const target = controls().find(e => e.props["aria-label"] === "Receiz username or email to send this card");
    assert.ok(target);
    (target.props.onChange as (event:unknown)=>void)({target:{value:"@other_keeper"}});
    const send = controls().find(e => e.type === "button" && e.props.children === "Send card");
    assert.ok(send);
    const tap = send.props.onClick as ()=>void;
    tap(); tap();
    await flush();
    assert.equal(confirmed,1);
    assert.equal(sent.length,1);
    assert.equal(sent[0]?.recipientHandle,"other_keeper.receiz.id");
    assert.deepEqual(sent[0]?.asset,{kind:"creature",assetId:f.asset.id});
    assert.equal(f.saves(),0);
    assert.deepEqual(f.counts(),{hashes:0,preparations:0});
  } finally {
    for (const [key,descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis,key,descriptor);
      else Reflect.deleteProperty(globalThis,key);
    }
    panel.unmount(); runtime.restore();
  }
});

import { prepareTestKai } from "./support/prepare-receiz-kai";
import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { WildzProfileVaultGallery } from "../src/features/profile/WildzProfileVaultGallery";
import { sealCollectedCard, wildsCardVerificationDiagnostics } from "../src/features/play/portable-card";
import { createPublicWildsCardRecord } from "../src/features/play/public-card-registry";
import { mountMutableReact } from "./helpers/react-mutation-renderer";
import { prepareWildzProfilePageSeed } from "../src/lib/receiz/wildz-profile-page-seed";
import { createPublicWildzProfileRecord } from "../src/lib/receiz/wildz-profile-record";
import { WildzPublicProfilePage } from "../src/features/profile/WildzPublicProfilePage";
import { profileExplorerForDisplay, refreshedWildzProfilePage } from "../src/features/profile/profile-page-seed";
import { createOwnerPublicWildzProfile } from "../src/features/profile/public-profile";
import { generateIdentityBoundWildzCharacter } from "../src/features/identity/wildz-genesis";
import { piece } from "../src/features/wardrobe/styles";
import { gunzipSync } from "node:zlib";

await prepareTestKai();

const asset = sealCollectedCard({ capturedAt: "2026-08-11T12:00:00.000Z", encounterId: "profile-values", formId: "mintcub-1", ownerReceizId: "receiz:profile-owner" });
const card = { id: asset.id, name: asset.manifest.name, proofDigest: asset.proof.digest, visibility: "public" as const };

test("signed-out public profile shows the actual explorer above reputation even before wardrobe publication", () => {
  const explorer = generateIdentityBoundWildzCharacter({ keyId:"public-model", createdAt:"2026-08-10T19:00:00.000Z" });
  const source = { username:"fern", explorer, assets:[] };
  const profile = createOwnerPublicWildzProfile(source);
  const seed = { profile, cards:[], values:{}, artwork:{} };
  const html = renderToStaticMarkup(<WildzPublicProfilePage username="@fern" initialSeed={seed} />);
  assert.match(html, /class="wildz-profile-explorer" data-side="right"/);
  assert.ok(html.indexOf("wildz-profile-explorer") < html.indexOf("wildz-profile-stats"));
  const look = { outfit:piece(explorer.digest, "outfit", 2) };
  const dressed = createOwnerPublicWildzProfile({ ...source, look });
  assert.deepEqual(profileExplorerForDisplay(profile, dressed)?.look, look);
  assert.equal(profile.explorer?.look, undefined);
  const reset = createOwnerPublicWildzProfile({ ...source, look:{} });
  assert.deepEqual(profileExplorerForDisplay(reset, dressed)?.look, {});
  assert.equal(profileExplorerForDisplay(profile, { ...dressed, username:"@other" })?.look, undefined);
  assert.equal(profileExplorerForDisplay(profile, { ...dressed, explorer:{...dressed.explorer!, digest:"other"} })?.look, undefined);
});

test("offscreen card recovery cannot hold the first settled profile document", async () => {
  const assets = Array.from({ length: 6 }, (_, index) => sealCollectedCard({ capturedAt: "2026-08-11T12:00:00.000Z", encounterId: `first-row-${index}`, formId: "mintcub-1", ownerReceizId: "first_row" }));
  const record = createPublicWildzProfileRecord({ username: "@first_row", vault: assets.map(asset => ({ id: asset.id, name: asset.manifest.name, proofDigest: asset.proof.digest, visibility: "public" })) }, "https://wildz.quest/u/first_row");
  const reads: string[] = [], artwork: string[] = [];
  let release!: () => void;
  const offscreen = new Promise<void>(resolve => { release = resolve; });
  const operation = prepareWildzProfilePageSeed(record, async card => {
    reads.push(card.id);
    const index = assets.findIndex(asset => asset.id === card.id);
    if (index >= 2) await offscreen;
    return assets[index]!;
  }, asset => { artwork.push(asset.id); });
  const seed = await Promise.race([operation, new Promise<null>(resolve => setTimeout(() => resolve(null), 500))]);
  release();
  await operation;
  assert.ok(seed, "the body must not wait for an offscreen Original");
  assert.deepEqual(reads, assets.slice(0, 2).map(asset => asset.id));
  assert.deepEqual(artwork, reads);
  assert.equal(seed.profile.vault.length, 6, "all held rows remain in the profile");
  const html = renderToStaticMarkup(<WildzPublicProfilePage username="@first_row" initialSeed={seed} />);
  assert.equal((html.match(/loading="eager"/g) ?? []).length, 2);
  assert.equal((html.match(/loading="lazy"/g) ?? []).length, 4);
});

test("a public refresh cannot relabel held artwork as a new revision on reopen", () => {
  const profile = createOwnerPublicWildzProfile({ username: "@fern", assets: [asset] });
  const seed = { profile, cards: [asset], values: {}, artwork: { [asset.id]: "original" } };
  assert.deepEqual(refreshedWildzProfilePage(profile, seed).artwork, seed.artwork);
  const refreshed = refreshedWildzProfilePage({ ...profile, vault: [{ ...card, proofDigest: "sha256:" + "0".repeat(64) }] }, seed);
  assert.deepEqual(refreshed.artwork, {});
  assert.equal(refreshed.cards, seed.cards);
  assert.equal(refreshedWildzProfilePage({ ...profile, username: "@other" }, seed).cards.length, 0);
});

test("a large reference-only public Vault mounts a bounded row window and keeps its whole index", () => {
  for (const size of [94, 1000]) {
    const cards = Array.from({ length: size }, (_, i) => ({ ...card, id: `wilds:${i.toString(16).padStart(24, "0")}` }));
    const html = renderToStaticMarkup(<WildzProfileVaultGallery cards={cards} profileHandle="@trailkeeper" />);
    assert.ok(html.includes(`${size} verified cards`));
    assert.equal((html.match(/class="wildz-profile-card-entry"/g) ?? []).length, 12);
    assert.equal((html.match(/loading="eager"/g) ?? []).length, 2);
    assert.match(html, /More companions/);
  }
});

test("profile artwork and proof value open the Market card view without a document navigation", () => {
  const html = renderToStaticMarkup(<WildzProfileVaultGallery cards={[card]} profileHandle="profile-owner" />);
  assert.match(html, /aria-label="Open .* market card"/);
  assert.match(html, /View value chart/);
  assert.doesNotMatch(html, /href="\/cards\//);
  assert.match(html, /Proof value/);
  assert.match(html, /Open .* market card/);
  assert.doesNotMatch(html, /role="dialog"/);
});

test("every card on an owner profile can open Market before deferred previews mount", () => {
  const html = renderToStaticMarkup(<WildzProfileVaultGallery cards={[card]} ownerAssets={[asset]} profileHandle="profile-owner" />);
  assert.match(html, /aria-label="Open .* market card"/);
  assert.match(html, /data-profile-preview="deferred"/);
  assert.match(html, /Proof value/);
  assert.doesNotMatch(html, /<strong>—<\/strong>/, "held owner proofs supply values during the first render");
  assert.match(html, /<strong>\$[\d,.]+<\/strong>/);
});

test("a closed owner profile does not calculate card values during gameplay", () => {
  const held = sealCollectedCard({ capturedAt: "2026-08-11T12:00:00.000Z", encounterId: "inactive-profile-value", formId: "mintcub-1", ownerReceizId: "inactive_profile" });
  const entries = [{ id: held.id, name: held.manifest.name, proofDigest: held.proof.digest, visibility: "public" as const }];
  const before = wildsCardVerificationDiagnostics().executions;
  renderToStaticMarkup(<WildzProfileVaultGallery active={false} cards={entries} ownerAssets={[held]} profileHandle="inactive_profile" />);
  assert.equal(wildsCardVerificationDiagnostics().executions, before, "hidden profile work must not run on the gameplay path");
});

function browser() {
  const saved = new Map(["window", "document", "self", "IntersectionObserver", "Worker", "fetch"].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const badges = new Map<string, { dataset: { marketValueAsset: string } }>();
  const observations: { notify: IntersectionObserverCallback; target: Element }[] = [];
  const workers: ValueWorker[] = [];
  const doc = Object.assign(new EventTarget(), { visibilityState: "visible" });
  let tick = () => {}, cleared = false, fetches = 0;
  class ValueWorker extends EventTarget {
    stopped = false;
    constructor() { super(); workers.push(this); queueMicrotask(() => this.dispatchEvent(new MessageEvent("message", { data: { type: "value-ready" } }))); }
    postMessage(request: { requestId: number; assetId: string; card: typeof asset; evaluation: { valuationKaiUPulse: string } }) {
      this.dispatchEvent(new MessageEvent("message", { data: { type: "value-result", requestId: request.requestId, result: { status: "ready", value: {
        assetId: request.assetId, proofDigest: request.card.proof.digest, historyHead: null, algorithm: "worker-test", policyChecksum: "test", projectionDigest: "test", originKaiUPulse: null,
        valuationKaiUPulse: request.evaluation.valuationKaiUPulse, proofValuePhiMicro: "123450000", marketReferenceValuePhiMicro: null, displayUsdCents: "12345", priceBasisDigest: null,
        samples: [{ kaiUPulse: "1", phiMicro: "100000000", usdCents: "10000" }, { kaiUPulse: "2", phiMicro: "123450000", usdCents: "12345" }], calculation: []
      } } } }));
    }
    terminate() { this.stopped = true; }
  }
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: Object.assign(new EventTarget(), { location: { origin: "https://wildz.quest", href: "https://wildz.quest/u/profile-values" }, requestAnimationFrame: () => 1, cancelAnimationFrame() {}, setTimeout: (callback: () => void) => { tick = callback; return 1; }, clearTimeout: () => { cleared = true; } }) },
    document: { configurable: true, value: doc },
    self: { configurable: true, value: { setTimeout } },
    Worker: { configurable: true, value: ValueWorker },
    IntersectionObserver: { configurable: true, value: class {
      constructor(private notify: IntersectionObserverCallback) {}
      observe(target: Element) { observations.push({ notify: this.notify, target }); }
      disconnect() {}
    } },
    fetch: { configurable: true, value: async () => {
      fetches++;
      return Response.json({ ok: true, record: createPublicWildsCardRecord(asset, "https://wildz.quest/cards/test", "2026-08-11T12:01:00.000Z") });
    } }
  });
  return {
    restore() { for (const [key, descriptor] of saved) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key); } },
    workers, doc, tick: () => tick(), fetches: () => fetches, cleared: () => cleared,
    notify(visible: boolean) { for (const { notify, target } of observations) notify([{ target, isIntersecting: visible } as IntersectionObserverEntry], {} as IntersectionObserver); },
    publicInstance(node: { type?: string; props?: Record<string, unknown> }) {
      const id = node.props?.["data-market-value-asset"];
      if (typeof id === "string") { const badge = { dataset: { marketValueAsset: id } }; badges.set(id, badge); return badge; }
      if (node.props?.className === "wildz-profile-vault-gallery") return { querySelectorAll: () => [...badges.values()], closest: () => null };
      return null;
    }
  };
}

test("profile uses Market values for visible cards and pauses reads and workers when inactive", async context => {
  const env = browser();
  const view = await mountMutableReact(<WildzProfileVaultGallery cards={[card]} profileHandle="profile-values" />, env);
  context.after(async () => { await view.unmount(); env.restore(); });
  assert.equal(env.fetches(), 0);
  env.notify(true);
  for (let frame = 0; frame < 20 && !view.text().includes("$123.45"); frame++) await view.flush();
  assert.match(view.text(), /\$123\.45/);
  assert.match(view.text(), /\+23\.45%/);
  assert.equal(env.fetches(), 1);
  env.notify(false);
  env.tick();
  await view.flush();
  assert.equal(env.fetches(), 1);
  await view.update(<WildzProfileVaultGallery cards={[card]} profileHandle="profile-values" active={false} />);
  assert.ok(env.workers.every(worker => worker.stopped));
  assert.equal(env.cleared(), true);
});

test("a prepared profile's first HTML contains its cards, artwork and values without a loading pass", async () => {
  const record = createPublicWildzProfileRecord({ username: "@profile-values", displayName: "Settled Explorer", vault: [card] }, "https://wildz.quest/u/profile-values", "2026-08-11T12:01:00.000Z");
  record.vaultCards = [asset];
  const seed = await prepareWildzProfilePageSeed(record);
  assert.equal(seed.values[asset.id]?.status, "ready");
  assert.equal(seed.cards.length, 0, "the public page carries display data, not full original dossiers");
  const packet = (seed as unknown as { vaultPacket?: { data: string } }).vaultPacket;
  assert.ok(packet, "the already verified public cards must remain available in the first response");
  assert.deepEqual(JSON.parse(gunzipSync(Buffer.from(packet.data, "base64")).toString()), [asset]);
  assert.ok(JSON.stringify(seed).length < 15_000, "initial display excludes the calculation and offline replay payloads");
  const html = renderToStaticMarkup(<WildzPublicProfilePage username="@profile-values" initialSeed={seed} />);
  assert.match(html, /Settled Explorer/);
  const image = new URL(seed.artwork[asset.id]!, "https://wildz.quest");
  assert.equal(image.pathname, `/api/cards/${encodeURIComponent(asset.id)}/image`);
  assert.equal(image.searchParams.get("profile"), "@profile-values");
  assert.equal(image.searchParams.get("digest"), asset.proof.digest);
  assert.doesNotMatch(JSON.stringify(seed), /data:image\/svg\+xml/);
  assert.match(html, /Proof value/);
  assert.doesNotMatch(html, /Loading explorer|Finding explorer|Card preview|Proof value<\/span><div><strong>—/);
});

test("a prepared profile reuses its carried value when opening the chart, and reads full detail only on request", async context => {
  const record = createPublicWildzProfileRecord({ username: "@profile-values", vault: [card] }, "https://wildz.quest/u/profile-values");
  record.vaultCards = [asset];
  const seed = await prepareWildzProfilePageSeed(record);
  const env = browser();
  const view = await mountMutableReact(<WildzProfileVaultGallery cards={[card]} profileHandle="@profile-values" initialSeed={seed} />, env);
  context.after(async () => { await view.unmount(); env.restore(); });
  env.notify(true);
  await view.flush();
  const badge = view.nodes().find(node => node.props?.["data-market-value-asset"] === card.id)!;
  (badge.props!.onClick as (event: unknown) => void)({ preventDefault() {} });
  for (let frame = 0; frame < 10 && !view.nodes().some(node => node.type === "svg" && String(node.props?.["aria-label"]).includes("Recomputed proof value")); frame++) await view.flush();
  assert.ok(view.nodes().some(node => node.type === "svg" && String(node.props?.["aria-label"]).includes("Recomputed proof value")));
  assert.equal(env.workers.length, 0, "opening a carried chart must not start another valuation");
  assert.equal(env.fetches(), 0, "the front and chart do not need a full original download");
  const calculation = view.nodes().find(node => node.type === "details" && node.children.some(child => child.type === "summary" && child.children.some(text => text.text === "How this value is calculated")))!;
  (calculation.props!.onToggle as (event: unknown) => void)({ currentTarget: { open: true } });
  for (let frame = 0; frame < 20 && !env.workers.length; frame++) await view.flush();
  assert.equal(env.workers.length, 1, "the complete calculation is recovered when expanded");
  assert.equal(env.fetches(), 0, "local calculation reuses the carried card without downloading it again");
});

test("the complete public Vault is carried beyond the first visible cards", async () => {
  const assets = Array.from({ length: 6 }, (_, index) => sealCollectedCard({ capturedAt: "2026-08-11T12:00:00.000Z", encounterId: `complete-profile-${index}`, formId: "mintcub-1", ownerReceizId: "receiz:profile-owner" }));
  const record = createPublicWildzProfileRecord({ username: "@complete-profile", vault: assets.map(asset => ({ id: asset.id, name: asset.manifest.name, proofDigest: asset.proof.digest, visibility: "public" })) }, "https://wildz.quest/u/complete-profile");
  record.vaultCards = assets;
  let reads = 0;
  const artwork: string[] = [];
  const seed = await prepareWildzProfilePageSeed(record, async () => { reads++; return null; }, card => { artwork.push(card.id); });
  const packet = (seed as unknown as { vaultPacket?: { data: string } }).vaultPacket;
  assert.ok(packet, "the first response retains the complete held collection");
  assert.deepEqual(JSON.parse(gunzipSync(Buffer.from(packet.data, "base64")).toString()), assets);
  assert.equal(reads, 0);
  assert.deepEqual(artwork, assets.slice(0, 2).map(card => card.id), "preparing all values must not render offscreen artwork");
  const html = renderToStaticMarkup(<WildzPublicProfilePage username="@complete-profile" initialSeed={seed} />);
  assert.equal((html.match(/<strong>\$[\d,.]+<\/strong>/g) ?? []).length, 6, "all values arrive in the first HTML, including offscreen cards");
  assert.doesNotMatch(html, /<strong>—<\/strong>/);
  const revised = { ...record.profile.vault[5]!, proofDigest: `sha256:${"0".repeat(64)}` };
  const revisedHtml = renderToStaticMarkup(<WildzProfileVaultGallery cards={[revised]} initialSeed={seed} profileHandle="@complete-profile" />);
  assert.match(revisedHtml, /<strong>—<\/strong>/, "an old summary cannot supply a different proof revision");
});

test("offscreen prepared values are present before observers or workers run", async context => {
  const assets = Array.from({ length: 6 }, (_, index) => sealCollectedCard({ capturedAt: "2026-08-11T12:00:00.000Z", encounterId: `settled-values-${index}`, formId: "mintcub-1", ownerReceizId: "settled_values" }));
  const record = createPublicWildzProfileRecord({ username: "@settled_values", vault: assets.map(asset => ({ id: asset.id, name: asset.manifest.name, proofDigest: asset.proof.digest, visibility: "public" })) }, "https://wildz.quest/u/settled_values");
  record.vaultCards = assets;
  const seed = await prepareWildzProfilePageSeed(record);
  const env = browser();
  const view = await mountMutableReact(<WildzProfileVaultGallery cards={record.profile.vault} initialSeed={seed} profileHandle="@settled_values" />, env);
  context.after(async () => { await view.unmount(); env.restore(); });
  assert.equal(view.nodes().filter(node => node.type === "strong" && node.children.some(child => /^\$[\d,.]+$/.test(child.text ?? ""))).length, 6);
  assert.equal(env.workers.length, 0);
  assert.equal(env.fetches(), 0);
  env.notify(true);
  for (let frame = 0; frame < 5; frame++) await view.flush();
  assert.equal(env.workers.length, 0, "revealing a settled badge must not rebuild its full calculation");
  assert.equal(env.fetches(), 0);
});

test("live owner badges refresh from held proofs without building full replay values", async context => {
  const env = browser();
  const view = await mountMutableReact(<WildzProfileVaultGallery cards={[card]} ownerAssets={[asset]} profileHandle="@profile-values" />, env);
  context.after(async () => { await view.unmount(); env.restore(); });
  env.notify(true);
  await view.flush();
  const future = Date.now() + 6000;
  context.mock.method(Date, "now", () => future);
  env.tick();
  await view.flush();
  assert.match(view.text(), /\$[\d,.]+/);
  assert.equal(env.workers.length, 0);
  assert.equal(env.fetches(), 0);
});

test("the prepared chart opens from profile values and survives Back and reopening without another card read", async context => {
  const env = browser();
  const view = await mountMutableReact(<WildzProfileVaultGallery cards={[card]} profileHandle="profile-values" />, env);
  context.after(async () => { await view.unmount(); env.restore(); });
  env.notify(true);
  for (let frame = 0; frame < 20 && !view.text().includes("$123.45"); frame++) await view.flush();
  const galleryCard = view.nodes().find(node => node.props?.["aria-label"] === `Open ${card.name} market card`)!;
  const badge = view.nodes().find(node => node.props?.["data-market-value-asset"] === card.id)!;
  (badge.props!.onClick as (event: unknown) => void)({ preventDefault() {} });
  await view.flush();
  assert.ok(view.nodes().some(node => node.props?.["aria-label"] === "Live proof value"));
  assert.ok(view.nodes().some(node => node.type === "svg" && String(node.props?.["aria-label"]).includes("Recomputed proof value")));
  const detail = view.nodes().find(node => node.props?.["data-profile-market-card"] !== undefined)!;
  assert.equal(detail.props?.hidden, false);
  const back = view.nodes().find(node => node.type === "button" && node.children.some(child => child.text === "Back to profile"))!;
  (back.props!.onClick as () => void)();
  await view.flush();
  assert.equal(detail.props?.hidden, true);
  assert.ok(view.nodes().includes(galleryCard), "profile tile DOM stays mounted");
  (galleryCard.props!.onClick as (event: unknown) => void)({ currentTarget: { isConnected: false }, preventDefault() {} });
  await view.flush();
  assert.ok(view.nodes().includes(detail), "Market detail and chart DOM stay mounted");
  assert.equal(detail.props?.hidden, false);
  assert.equal(env.fetches(), 1);
});

test("the owner byline returns straight to the retained profile", async context => {
  const env = browser();
  const view = await mountMutableReact(<WildzProfileVaultGallery cards={[card]} profileHandle="@profile-values" />, env);
  context.after(async () => { await view.unmount(); env.restore(); });
  const tile = view.nodes().find(node => node.props?.["aria-label"] === `Open ${card.name} market card`)!;
  (tile.props!.onClick as (event: unknown) => void)({ currentTarget: { isConnected: false }, preventDefault() {} });
  await view.flush();
  const detail = view.nodes().find(node => node.props?.["data-profile-market-card"] !== undefined)!;
  const owner = view.nodes().find(node => node.type === "a" && node.props?.href === "/u/profile-values")!;
  assert.ok(owner, "the byline has a canonical native profile link");
  let prevented = false;
  (owner.props!.onClick as (event: unknown) => void)({ button: 0, preventDefault() { prevented = true; } });
  await view.flush();
  assert.equal(prevented, true);
  assert.equal(detail.props?.hidden, true);
  assert.ok(view.nodes().includes(tile), "the exact profile DOM is retained");
});

test("a revised profile never shows the previous proof's value and retains navigation when recovery fails", async context => {
  const env = browser();
  const view = await mountMutableReact(<WildzProfileVaultGallery cards={[card]} profileHandle="profile-values-revision" />, env);
  context.after(async () => { await view.unmount(); env.restore(); });
  env.notify(true);
  for (let frame = 0; frame < 20 && !view.text().includes("$123.45"); frame++) await view.flush();
  assert.match(view.text(), /\$123\.45/);
  const revised = { ...card, proofDigest: `sha256:${"0".repeat(64)}` };
  await view.update(<WildzProfileVaultGallery cards={[revised]} profileHandle="profile-values-revision" />);
  assert.doesNotMatch(view.text(), /\$123\.45/);
  env.notify(true);
  for (let frame = 0; frame < 20 && !view.text().includes("Value unavailable"); frame++) await view.flush();
  assert.match(view.text(), /Value unavailable/);
  assert.ok(view.nodes().some(node => node.type === "a" && node.props?.["aria-label"] === `Open ${card.name} market card`));
});

test("opening a card while its profile value is recovering shares the exact pending proof read", async context => {
  const env = browser();
  let release!: () => void, requests = 0;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const respond = globalThis.fetch;
  globalThis.fetch = async (...args) => { requests++; await gate; return respond(...args); };
  const view = await mountMutableReact(<WildzProfileVaultGallery cards={[card]} profileHandle="profile-values-pending" />, env);
  context.after(async () => { release(); await view.unmount(); env.restore(); });
  env.notify(true);
  await view.flush();
  const tile = view.nodes().find(node => node.props?.["aria-label"] === `Open ${card.name} market card`)!;
  (tile.props!.onClick as (event: unknown) => void)({ currentTarget: { isConnected: false }, preventDefault() {} });
  for (let frame = 0; frame < 10 && !view.nodes().some(node => node.props?.["aria-label"] === `Flip ${card.name}`); frame++) await view.flush();
  const front = view.nodes().find(node => node.props?.["aria-label"] === `Flip ${card.name}`)!;
  (front.props!.onClick as (event: unknown) => void)({ detail: 0, currentTarget: { isConnected: false } });
  await view.flush();
  release();
  for (let frame = 0; frame < 30 && !view.nodes().some(node => String(node.props?.className).startsWith("wilds-card-scene")); frame++) await view.flush();
  assert.ok(view.nodes().some(node => String(node.props?.className).startsWith("wilds-card-scene")), "the verified card back becomes available");
  assert.equal(requests, 1);
});

test("a failed front cache write cannot discard the verified card, history or value", async () => {
  const record = createPublicWildzProfileRecord({username:"@profile-owner",vault:[card]}, "https://wildz.quest/u/profile-owner");
  const seed = await prepareWildzProfilePageSeed(record, async () => asset, async () => { throw Error("cache unavailable"); });
  assert.equal(seed.values[card.id]?.status,"ready");
  assert.ok(seed.artwork[card.id]?.includes(encodeURIComponent(card.proofDigest)));
  assert.deepEqual(JSON.parse(gunzipSync(Buffer.from(seed.vaultPacket!.data, "base64")).toString()), [asset]);
});

test("owner detail keeps the held card front without requesting a public replacement", async context => {
  const env = browser();
  const view = await mountMutableReact(<WildzProfileVaultGallery cards={[card]} ownerAssets={[asset]} profileHandle="profile-owner" />, env);
  context.after(async () => { await view.unmount(); env.restore(); });
  const tile = view.nodes().find(node => node.props?.["aria-label"] === `Open ${card.name} market card`)!;
  (tile.props!.onClick as (event: unknown) => void)({ currentTarget: { isConnected: false }, preventDefault() {} });
  await view.flush();
  assert.ok(view.nodes().some(node => String(node.props?.className).startsWith("wilds-collectible-card")));
  assert.ok(!view.nodes().some(node => node.type === "img" && String(node.props?.src).includes("/api/cards/")));
  assert.equal(env.fetches(),0);
});

test("an unavailable chart cannot trigger its own recovery loop", async context => {
  const env = browser();
  let reads = 0;
  globalThis.fetch = async () => { reads++; return Response.json({ok:false}, {status:503}); };
  const view = await mountMutableReact(<WildzProfileVaultGallery cards={[card]} />, env);
  context.after(async () => { await view.unmount(); env.restore(); });
  const tile = view.nodes().find(node => node.props?.["aria-label"] === `Open ${card.name} market card`)!;
  (tile.props!.onClick as (event: unknown) => void)({ currentTarget: { isConnected: false }, preventDefault() {} });
  for (let frame=0;frame<12;frame++) await view.flush();
  assert.equal(reads,1);
  assert.match(view.text(),/Value unavailable/);
});

test("a failed badge read cannot mask an exact value delivered later", async context => {
  const record = createPublicWildzProfileRecord({ username: "@profile-values", vault: [card] }, "https://wildz.quest/u/profile-values");
  record.vaultCards = [asset];
  const seed = await prepareWildzProfilePageSeed(record);
  const env = browser();
  globalThis.fetch = async () => Response.json({ ok: false }, { status: 503 });
  const view = await mountMutableReact(<WildzProfileVaultGallery cards={[card]} />, env);
  context.after(async () => { await view.unmount(); env.restore(); });
  env.notify(true);
  for (let frame = 0; frame < 20 && !view.text().includes("Value unavailable"); frame++) await view.flush();
  assert.match(view.text(), /Value unavailable/);
  await view.update(<WildzProfileVaultGallery cards={[card]} initialSeed={seed} />);
  assert.doesNotMatch(view.text(), /Value unavailable/);
  assert.match(view.text(), /\$[\d,.]+/);
});

test("a windowed owner Profile starts with two measurable rows and keeps its whole collection", () => {
  const io = Object.getOwnPropertyDescriptor(globalThis, "IntersectionObserver");
  const ro = Object.getOwnPropertyDescriptor(globalThis, "ResizeObserver");
  try {
    const cards = Array.from({ length: 1000 }, (_, i) => ({ ...card, id: `wilds:${i.toString(16).padStart(24, "0")}` }));
    Object.defineProperty(globalThis, "IntersectionObserver", { configurable: true, value: class {} });
    Object.defineProperty(globalThis, "ResizeObserver", { configurable: true, value: class {} });
    const html = renderToStaticMarkup(<WildzProfileVaultGallery cards={cards} ownerAssets={[]} profileHandle="@trailkeeper" />);
    assert.match(html, /1000 verified cards/);
    assert.equal((html.match(/class="wildz-profile-card-entry"/g) ?? []).length, 4);
    assert.match(html, /aria-setsize="1000"/);
    assert.match(html, /More companions/);
  } finally {
    for (const [name, original] of [["IntersectionObserver", io], ["ResizeObserver", ro]] as const) {
      if (original) Object.defineProperty(globalThis, name, original);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
});

test("an unseeded visitor begins the next price batch before those cards mount", async context => {
  const env = browser();
  const cards = Array.from({length: 40}, (_,i) => ({...card,id:`wilds:${i.toString(16).padStart(24,"0")}`}));
  const requested = new Set<string>();
  globalThis.fetch = async url => {
    requested.add(decodeURIComponent(String(url)));
    return Response.json({ok:false},{status:503});
  };
  const view = await mountMutableReact(<WildzProfileVaultGallery cards={cards} />,env);
  context.after(async () => { await view.unmount(); env.restore(); });
  for(let i=0;i<12&&!requested.size;i++) await view.flush();
  assert.ok([...requested].some(url=>url.includes(cards[12]!.id)));
  assert.ok(![...requested].some(url=>url.includes(cards[24]!.id)));
  assert.equal(view.nodes().filter(node=>node.props?.["data-market-value-asset"]).length,12);
  assert.doesNotMatch(view.text(),/\$123\.45/);
});

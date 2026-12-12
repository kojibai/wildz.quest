import assert from "node:assert/strict";
import { test } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WildsWalletInstrument } from "../src/features/play/wallet/WildsWalletInstrument";
import { nextWildsWalletPageForKey, WildsWalletTerminal } from "../src/features/play/wallet/WildsWalletTerminal";
import { createWildsWalletAuthorizationHoldRuntime, isWildsWalletAuthorizationHoldKey } from "../src/features/play/wallet/WildsWalletSend";
import { formatWildsPhiCompact } from "../src/features/play/wallet/wilds-wallet-format";
import { createWildsWalletControllerState, gateWildsWalletClientCapabilities, reduceWildsWalletController } from "../src/features/play/wallet/wilds-wallet-controller";
import { totalWildsStewardPhiMicro } from "../src/features/play/wallet/wilds-wallet-inventory";
import { initialPlayState } from "../src/features/play/game-state";
import { walletFoodFixture } from "./fixtures/wilds-wallet-food";

function state(overrides: Record<string, unknown> = {}) {
  return {
    ...createWildsWalletControllerState("explorer-with-an-intentionally-long-coordinate"),
    open: true,
    status: "verified" as const,
    summary: {
      status: "verified" as const,
      admittedPhiMicro: "123456789012345678901234567890",
      displayUsdCents: "98765432109876543210",
      assetCountsStatus: "available" as const,
      transferableResourceCount: 734,
      transferableCardCount: 18,
      reservedCardCount: 3,
      pendingCount: 1
    },
    capabilities: {
      read: "available" as const,
      receive: "available" as const,
      recipientLookup: { available: false as const, reason: "receiz_v123_execution_unavailable" as const },
      send: { available: false as const, reason: "receiz_v123_execution_unavailable" as const },
      resourceTransfer: { available: false as const, reason: "receiz_v123_execution_unavailable" as const },
      cardTransfer: { available: false as const, reason: "receiz_v123_execution_unavailable" as const },
      phiSettlement: { available: false as const, reason: "receiz_v123_execution_unavailable" as const },
      phiReserve: { available: false as const, reason: "receiz_v123_execution_unavailable" as const }
    },
    ledger: { cursor: null, nextCursor: null, entries: [] },
    ...overrides
  };
}

const actions = {
  onClose() {}, onNavigate() {}, onLookupRecipient() {}, onSelectRecipient() {}, onReviewAmount() {},
  onStage() {}, onAuthorizationPointerStart() {}, onAuthorizationPointerCancel() {}, onAuthorize() {},
  onRecover() {}, onEditTransfer() {}, onResetTransfer() {}, onRefresh() {}, onRequestReceive() {}
};

test("a failed balance read displays its connection reference and retry instead of endless verification", () => {
  const markup = renderToStaticMarkup(createElement(WildsWalletTerminal, {
    state: state({ status: "loading", summary: null, readFailureCode: "WALLET_READ_TIMEOUT" }),
    publicUsername: "explorer",
    ...actions
  }));
  assert.match(markup, /Wallet connection pending/);
  assert.match(markup, /WALLET_READ_TIMEOUT/);
  assert.match(markup, /Retry connection/);
  assert.doesNotMatch(markup, /Verifying reserve/);
});

test("wallet instrument announces exact admitted value while abbreviating the visual HUD value", () => {
  const markup = renderToStaticMarkup(createElement(WildsWalletInstrument, {
    disabled: false,
    state: state(),
    onOpen() {}
  }));
  assert.match(markup, /class="wilds-wallet-glyph"/);
  assert.doesNotMatch(markup, /PHI RESERVE|SECURE|VERIFYING/);
  assert.match(markup, /aria-label="Open sovereign wallet\. Exact admitted Phi reserve: 123456789012345678901234\.56789 Phi\. Status: verified\."/);
  assert.match(markup, /data-wallet-status="verified"/);
  assert.match(markup, /aria-label="123456789Q Phi"/);
  assert.match(markup, /class="phi-network-mark"/);
  assert.doesNotMatch(markup, /98765432109876543210/);
});

test("a verified Receiz ID renders its carried wallet without a projection workflow", () => {
  const edgeState = state({ status: "source-verified", sourceAuthorityVerified: true, edgeAuthorityVerified: true });
  const instrument = renderToStaticMarkup(createElement(WildsWalletInstrument, { disabled: false, state: edgeState, onOpen() {} }));
  const terminal = renderToStaticMarkup(createElement(WildsWalletTerminal, { publicUsername: "explorer", state: edgeState, ...actions }));
  assert.match(instrument, /data-wallet-status="verified"/);
  assert.match(instrument, /Status: verified/);
  assert.match(terminal, />VERIFIED</);
  assert.match(terminal, /class="phi-network-mark wilds-wallet-phi-seal"/);
  assert.match(terminal, /ADMITTED PHI/);
  assert.doesNotMatch(terminal, /SYNC PENDING/);
  assert.doesNotMatch(terminal, /discover|resolve|projection|preserved|source authority|authorization required|safely locked|awaiting/i);
  assert.doesNotMatch(terminal, /Reserved cards|Not admitted/);
});

test("verified display quote preserves every admitted cent beyond Number precision", () => {
  const markup = renderToStaticMarkup(createElement(WildsWalletTerminal, { publicUsername: "explorer", state: state(), ...actions }));
  assert.match(markup, /\$987,654,321,098,765,432\.10/);
});

test("wallet Assets renders the user's real two-sided card and direct send control", () => {
  const card = initialPlayState.inventory[0]!;
  const markup = renderToStaticMarkup(createElement(WildsWalletTerminal, {
    cards: [card],
    cardConditions: initialPlayState.adventureConditions,
    onOpenVaultCard() {},
    onPrepareCard: async () => ({ assetId: card.id, bytes: new Uint8Array(), filename: "card.png", mimeType: "image/png", ownerReceizId: card.manifest.ownerReceizId }),
    publicUsername: "explorer",
    state: state({ page: "assets" }),
    ...actions
  }));

  assert.match(markup, new RegExp(card.manifest.name));
  assert.match(markup, /Living companion dossier/);
  assert.match(markup, /Tap or swipe the card to see its complete verified back/);
  assert.match(markup, new RegExp(`aria-label="Open ${card.manifest.name} in Card Vault"`));
  assert.match(markup, /class="wilds-wallet-vault-pill"/);
  assert.match(markup, /Wallet asset recipient/);
  assert.match(markup, /Review send/);
  assert.match(markup, new RegExp(`Send ${card.manifest.name}`));
  assert.doesNotMatch(markup, /Reserved cards|Not admitted/);
});

test("wallet Assets renders exact warmed resource custody without fetching or estimating it", () => {
  const resourceLot = {
    schema: "wildz.resource-lot.v1", lotId: `wildz:resource:living-honey:${"a".repeat(64)}`, kind: "living-honey", quantity: 1, quality: 4,
    ownerReceizId: "explorer", source: { groveId: "grove:one", groveSourceHead: `sha256:${"b".repeat(64)}`, groveAdmittedHead: `sha256:${"c".repeat(64)}`, operationId: "grove:one:harvest-honey:1", operationPlanDigest: `sha256:${"d".repeat(64)}`, kaiUPulse: 1 },
    revision: 0, parentHead: null, transferable: true, authority: "source-proof-objects", head: `sha256:${"e".repeat(64)}`
  } as const;
  const markup = renderToStaticMarkup(createElement(WildsWalletTerminal, {
    publicUsername: "explorer", resourceLots: [resourceLot], state: state({ page: "assets" }), ...actions
  }));
  assert.match(markup, /Living Honey/);
  assert.match(markup, /1 sealed unit/);
  assert.match(markup, /Quality 4/);
  assert.match(markup, /Harvested with a willing companion/);
  assert.match(markup, /VERIFIED/);
  assert.doesNotMatch(markup, /Loading|reconnecting|projection/i);
});

test("wallet Resources includes every stored fruit, vegetable and meat portion alongside Living Honey", () => {
  const { nourishment, meatLabel } = walletFoodFixture();
  const resourceLot = {
    schema: "wildz.resource-lot.v1", lotId: `wildz:resource:living-honey:${"a".repeat(64)}`, kind: "living-honey", quantity: 2, quality: 4,
    ownerReceizId: "explorer", source: { groveId: "grove:one", groveSourceHead: `sha256:${"b".repeat(64)}`, groveAdmittedHead: `sha256:${"c".repeat(64)}`, operationId: "grove:one:harvest-honey:1", operationPlanDigest: `sha256:${"d".repeat(64)}`, kaiUPulse: 1 },
    revision: 0, parentHead: null, transferable: true, authority: "source-proof-objects", head: `sha256:${"e".repeat(64)}`
  } as const;
  const props = { publicUsername: "explorer", nourishment, resourceLots: [resourceLot], state: state({ page: "assets" }), ...actions };
  const markup = renderToStaticMarkup(createElement(WildsWalletTerminal, props));
  assert.match(markup, /<span>Resources<\/span><b>8<\/b>/);
  assert.match(markup, /<strong>Wild fruit<\/strong><small>2 stored portions/);
  assert.match(markup, /<strong>Wild berries<\/strong><small>1 stored portion/);
  assert.match(markup, /<strong>Wild vegetables<\/strong><small>2 stored portions/);
  assert.ok(markup.includes(`<strong>${meatLabel}</strong><small>1 stored portion`));
  assert.match(markup, /Living Honey/);
  assert.match(markup, /2 sealed units/);
});

test("wallet stored food omits consumed and unavailable portions", () => {
  const { nourishment: gathered } = walletFoodFixture();
  const [fruit] = Object.values(gathered.items).filter(item => item.foodKind === "orchard-fruit");
  const vegetables = Object.values(gathered.items).filter(item => item.foodKind === "wild-vegetable");
  const nourishment = { ...gathered, items: { ...gathered.items, [fruit!.itemId]: { ...fruit!, consumedKaiUPulse: 101 } }, unavailableItemIds: vegetables.map(item => item.itemId) };
  const props = { publicUsername: "explorer", nourishment, state: state({ page: "assets" }), ...actions };
  const markup = renderToStaticMarkup(createElement(WildsWalletTerminal, props));
  assert.match(markup, /<span>Resources<\/span><b>3<\/b>/);
  assert.match(markup, /<strong>Wild fruit<\/strong><small>1 stored portion/);
  assert.doesNotMatch(markup, /<strong>Wild vegetables<\/strong>/);
});

test("Ledger Resources uses the same available food, Honey units and packages as Assets", () => {
  const { nourishment: gathered, meatLabel } = walletFoodFixture();
  const fruit = Object.values(gathered.items).find(item => item.foodKind === "orchard-fruit")!;
  const vegetables = Object.values(gathered.items).filter(item => item.foodKind === "wild-vegetable");
  const nourishment = { ...gathered, items: { ...gathered.items, [fruit.itemId]: { ...fruit, consumedKaiUPulse: 101 } }, unavailableItemIds: vegetables.map(item => item.itemId) };
  const resourceLot = {
    schema: "wildz.resource-lot.v1", lotId: `wildz:resource:living-honey:${"a".repeat(64)}`, kind: "living-honey", quantity: 2, quality: 4,
    ownerReceizId: "explorer", source: { groveId: "grove:one", groveSourceHead: `sha256:${"b".repeat(64)}`, groveAdmittedHead: `sha256:${"c".repeat(64)}`, operationId: "grove:one:harvest-honey:1", operationPlanDigest: `sha256:${"d".repeat(64)}`, kaiUPulse: 1 },
    revision: 0, parentHead: null, transferable: true, authority: "source-proof-objects", head: `sha256:${"e".repeat(64)}`
  } as const;
  const resourceCards = [{ id: "package:one", title: "Farm supplies", summary: "2 vegetables · 1 timber", status: "packed" as const, transferable: true, unpackable: true, cancellable: false }];
  const props = { publicUsername: "explorer", nourishment, resourceLots: [resourceLot], resourceCards, ...actions };
  const assets = renderToStaticMarkup(createElement(WildsWalletTerminal, { ...props, state: state({ page: "assets" }) }));
  const ledger = renderToStaticMarkup(createElement(WildsWalletTerminal, { ...props, state: state({ page: "ledger" }) }));
  for (const markup of [assets, ledger]) assert.match(markup, /<span>Resources<\/span><b>6<\/b>/);
  assert.match(ledger, /Wild fruit gathered/);
  assert.match(ledger, /Wild berries gathered/);
  assert.ok(ledger.includes(`${meatLabel} gathered`));
  assert.match(ledger, /Living Honey gathered/);
  assert.match(ledger, /2 exact units/);
  assert.match(ledger, /Farm supplies/);
  assert.doesNotMatch(ledger, /Wild vegetables gathered/);
  assert.equal(ledger.includes(fruit.itemId), false);
});

test("wallet groups large exact custody by asset kind and never substitutes aggregate projection counts", () => {
  const card = initialPlayState.inventory[0]!;
  const materialLots = ["timber", "stone"].map((kind, index) => ({
    schema: "wildz.material-lot.v1" as const,
    lotId: `wildz:material:${kind}:${"a".repeat(63)}${index}`,
    kind: kind as "timber" | "stone",
    quantity: 1 as const,
    quality: 3 as const,
    ownerReceizId: "explorer",
    source: { sourceId: `source:${kind}`, sourceHead: `sha256:${"b".repeat(64)}`, admittedSourceHead: `sha256:${"c".repeat(64)}`, kaiUPulse: index + 1 },
    contributors: { explorerReceizId: "explorer" }, authority: "source-proof-object" as const, head: `sha256:${"d".repeat(64)}`
  }));
  const markup = renderToStaticMarkup(createElement(WildsWalletTerminal, {
    cards: [card], materialLots, publicUsername: "explorer", state: state({ page: "assets" }), ...actions
  }));
  assert.match(markup, /All assets/);
  assert.match(markup, /Creatures/);
  assert.match(markup, /Timber/);
  assert.match(markup, /Stone/);
  assert.match(markup, /aria-label="Search exact wallet assets"/);
  assert.match(markup, /1 exact unit/);
  assert.match(markup, /class="phi-network-amount" data-compact="true"/);
  assert.ok(markup.indexOf("wilds-wallet-card-vault") < markup.indexOf("wilds-wallet-resource-vault"), "All assets must present creatures before resources");
});

test("source-settled Phi sums exact micro-Phi without waiting for or mutating the remote projection", () => {
  assert.equal(totalWildsStewardPhiMicro([
    { amountPhiMicro: "9007199254740993000001" }, { amountPhiMicro: "999999" }
  ]), "9007199254740994000000");
});

test("ledger includes exact creature, material, resource, Phi, and remote transfer evidence", () => {
  const card = initialPlayState.inventory[0]!;
  const award = {
    schema: "wildz.steward-phi-award.v1" as const, awardId: "award:one", ownerReceizId: "explorer", amountPhiMicro: "2500000",
    operationId: "operation:harvest", operationPlanDigest: "a".repeat(64), sourceEmissionHead: `sha256:${"b".repeat(64)}`,
    admittedEmissionHead: `sha256:${"c".repeat(64)}`, rail: "settlement" as const, authority: "source-proof-objects" as const, head: `sha256:${"d".repeat(64)}`
  };
  const markup = renderToStaticMarkup(createElement(WildsWalletTerminal, {
    cards: [card], stewardPhiAwards: [award], publicUsername: "explorer",
    state: state({ page: "ledger", ledger: { cursor: null, nextCursor: null, entries: [{ receiptReference: null, direction: "received", state: "committed", counterpartyUsername: "friend", amountPhiMicro: "1000000", createdAt: "2026-08-25T12:00:00.000Z" }] } }),
    ...actions
  }));
  assert.match(markup, /All activity/);
  assert.match(markup, /Value/);
  assert.match(markup, /Creatures/);
  assert.match(markup, /Materials/);
  assert.match(markup, /Creature admitted/);
  assert.match(markup, /Stewardship award/);
  assert.match(markup, /Received/);
});

test("terminal is one modal dialog with five named surfaces and fail-closed send", () => {
  const markup = renderToStaticMarkup(createElement(WildsWalletTerminal, { publicUsername: null, state: state({ page: "send" }), ...actions }));
  assert.match(markup, /role="dialog"/);
  assert.match(markup, /aria-modal="true"/);
  assert.match(markup, />Wallet<\/h1>/);
  for (const label of ["Overview", "Send", "Receive", "Assets", "Trade", "Ledger"]) assert.match(markup, new RegExp(`>${label}<`));
  assert.match(markup, /Sending is unavailable/);
  assert.doesNotMatch(markup, /Transfer complete/);
  assert.doesNotMatch(markup, /proofDigest|subjectId|ownerReceizId|accessToken/);
  assert.doesNotMatch(markup, /explorer-with-an-intentionally-long-coordinate/);
  assert.match(markup, /PUBLIC HANDLE NOT AVAILABLE/);
  assert.match(markup, /RECEIZ V129\.5\.0 · PROOF-NATIVE CUSTODY/);
  assert.doesNotMatch(markup, /RECEIZ V(?:123|128)\b/);
});

test("client capability projection takes send authority from the Receiz ID signer, not public lookup", () => {
  const live = state().capabilities!;
  const serverLive = { ...live, recipientLookup: { available: true as const }, send: { available: true as const }, phiSettlement: { available: true as const } };
  assert.equal(gateWildsWalletClientCapabilities(serverLive, { proofAuthorization: false }).send.available, false);
  assert.equal(gateWildsWalletClientCapabilities({ ...serverLive, recipientLookup: { available: false as const, reason: "receiz_v123_execution_unavailable" as const } }, { proofAuthorization: true }).send.available, true);
  assert.equal(gateWildsWalletClientCapabilities(serverLive, { proofAuthorization: true }).send.available, true);
});

test("compact Phi formatting uses exact K M B T tiers without Number precision", () => {
  assert.equal(formatWildsPhiCompact("999999000000"), "999.9K");
  assert.equal(formatWildsPhiCompact("1000000000000"), "1M");
  assert.equal(formatWildsPhiCompact("1234567000000000"), "1.2B");
  assert.equal(formatWildsPhiCompact("1234567000000000000"), "1.2T");
  assert.equal(formatWildsPhiCompact("999999999999999999999999"), "999.9Q");
});

test("wallet tabs rove with arrows and boundaries while keyboard authorization requires a hold key", () => {
  assert.equal(nextWildsWalletPageForKey("overview", "ArrowLeft"), "ledger");
  assert.equal(nextWildsWalletPageForKey("send", "ArrowRight"), "receive");
  assert.equal(nextWildsWalletPageForKey("assets", "Home"), "overview");
  assert.equal(nextWildsWalletPageForKey("overview", "End"), "ledger");
  assert.equal(nextWildsWalletPageForKey("overview", "Enter"), null);
  assert.equal(isWildsWalletAuthorizationHoldKey("Enter"), true);
  assert.equal(isWildsWalletAuthorizationHoldKey(" "), true);
  assert.equal(isWildsWalletAuthorizationHoldKey("a"), false);
  const markup = renderToStaticMarkup(createElement(WildsWalletTerminal, { publicUsername: "explorer", state: state(), ...actions }));
  assert.equal((markup.match(/tabindex="-1"/g) ?? []).length >= 4, true);
});

test("authorization runtime completes only an uninterrupted deliberate hold", () => {
  let scheduled: (() => void) | null = null;
  const events: string[] = [];
  const runtime = createWildsWalletAuthorizationHoldRuntime({
    onArm: (id) => events.push(`arm:${id}`), onCancel: (id) => events.push(`cancel:${id}`), onComplete: (id) => events.push(`complete:${id}`),
    schedule: (operation) => { scheduled = operation; return 1; }, cancelSchedule: () => { scheduled = null; }
  });
  runtime.start(-1);
  runtime.cancel(-1);
  assert.deepEqual(events, ["arm:-1", "cancel:-1"]);
  assert.equal(scheduled, null);
  runtime.start(-1);
  (scheduled as (() => void) | null)?.();
  assert.deepEqual(events, ["arm:-1", "cancel:-1", "arm:-1", "complete:-1"]);
});

test("transfer outcomes remain distinct and never promote ambiguous execution to success", () => {
  let unknown = state({ page: "send" as const });
  unknown = {
    ...unknown,
    transfer: {
      ...unknown.transfer,
      phase: "unknown" as const,
      recipientUsername: "friend",
      amountPhiMicro: "2500000",
      rail: "settlement" as const,
      attempt: "opaque-attempt",
      result: { status: "unknown" as const, rail: "settlement" as const, amountPhiMicro: "2500000" }
    }
  };
  const unknownMarkup = renderToStaticMarkup(createElement(WildsWalletTerminal, { publicUsername: "explorer", state: unknown, ...actions }));
  assert.match(unknownMarkup, /Payment pending/);
  assert.match(unknownMarkup, /Check payment status/);
  assert.doesNotMatch(unknownMarkup, /Payment sent/);

  const rejected = reduceWildsWalletController(unknown, { type: "transfer-reset" });
  const rejectedMarkup = renderToStaticMarkup(createElement(WildsWalletTerminal, {
    publicUsername: "explorer", state: { ...rejected, page: "send", transfer: { ...rejected.transfer, phase: "zero-write", result: { status: "zero-write", rail: "reserve", code: "SOURCE_HEAD_STALE" } } },
    ...actions
  }));
  assert.match(rejectedMarkup, /Nothing moved/);
});


test("wallet overview and HUD show the exact current spendable PHI balance", () => {
  const current = state({ balanceBasis: "current", summary: { ...state().summary, admittedPhiMicro: "20000", displayUsdCents: null } });
  const markup = renderToStaticMarkup(createElement(WildsWalletTerminal, { publicUsername: "explorer", state: current, ...actions }));
  assert.match(markup, /AVAILABLE PHI/);
  assert.match(markup, /aria-label="0.02 Phi"/);
  const hud = renderToStaticMarkup(createElement(WildsWalletInstrument, { disabled: false, state: current, onOpen() {} }));
  assert.match(hud, /Available Phi: 0.02 Phi/);
});


test("authorized users see their saved PHI during automatic refresh without a reconnect instruction", () => {
  for (const status of ["source-verified", "loading"] as const) {
    const authorized = state({ status, sourceAuthorityVerified: true, balanceBasis: "saved", summary: { ...state().summary, admittedPhiMicro: "20000" } });
    const markup = renderToStaticMarkup(createElement(WildsWalletTerminal, { publicUsername: "explorer", state: authorized, ...actions }));
    assert.match(markup, /aria-label="0.02 Phi"/);
    assert.doesNotMatch(markup, /Connect and refresh|Refresh to check|SAVED PHI|Updating balance/);
  }
});


test("overview shows live inventory counts and the same creature activity as Ledger", () => {
  const summary = { ...state().summary, admittedPhiMicro: "19726741562", displayUsdCents: "671317465", assetCountsStatus: "unknown" as const, transferableResourceCount: null, transferableCardCount: null, reservedCardCount: null, pendingCount: null };
  const props = { publicUsername: "explorer", cards: initialPlayState.inventory, inventoryCounts: { resourceUnits: 233, creatureCards: 46 }, ...actions };
  const overview = renderToStaticMarkup(createElement(WildsWalletTerminal, { ...props, state: state({ page: "overview", balanceBasis: "current", summary }) }));
  assert.match(overview, /19,726\.741562 Phi/);
  assert.match(overview, /\$6,713,174\.65/);
  assert.match(overview, /<dd>233<\/dd>/);
  assert.match(overview, /<dd>46<\/dd>/);
  assert.match(overview, /Recent activity/);
  assert.match(overview, /Creature admitted/);
  assert.doesNotMatch(overview, /No admitted entries/);
  const ledger = renderToStaticMarkup(createElement(WildsWalletTerminal, { ...props, state: state({ page: "ledger", summary }) }));
  assert.match(ledger, /Creature admitted/);
});

test("assets uses live resource units when the wallet summary is unknown or stale, including zero", () => {
  for (const resourceUnits of [1234, 0]) {
    for (const transferableResourceCount of [null, 734]) {
      const summary = { ...state().summary, transferableResourceCount };
      const markup = renderToStaticMarkup(createElement(WildsWalletTerminal, {
        publicUsername: "explorer", state: state({ page: "assets", summary }),
        inventoryCounts: { resourceUnits, creatureCards: 0 }, ...actions
      }));
      assert.match(markup, new RegExp(`<dt>Resource units</dt><dd>${resourceUnits === 1234 ? "1,234" : "0"}</dd>`));
    }
  }
});

test("source-backed assets use current card restrictions after a same-account inventory change", () => {
  const card = initialPlayState.inventory[0]!;
  for (const status of ["verified", "listed", "suspended", "revoked"] as const) {
    const markup = renderToStaticMarkup(createElement(WildsWalletTerminal, {
      publicUsername: "explorer", cards: [{ ...card, status }],
      state: state({ page: "assets", balanceBasis: "saved", sourceAuthorityVerified: true }), ...actions
    }));
    if (status === "verified") assert.doesNotMatch(markup, /Unavailable to send/);
    else assert.match(markup, /<dt>Unavailable to send<\/dt><dd>1<\/dd>/);
  }
});

test("assets preserves unknown and available summary counts without live inventory", () => {
  for (const [transferableResourceCount, expected] of [[null, "—"], [734, "734"]] as const) {
    const markup = renderToStaticMarkup(createElement(WildsWalletTerminal, {
      publicUsername: "explorer", state: state({ page: "assets", summary: { ...state().summary, transferableResourceCount } }), ...actions
    }));
    assert.match(markup, new RegExp(`<dt>Resource units</dt><dd>${expected}</dd>`));
  }
});

test("send review provides an escape from locked transfer details", () => {
  const base = state();
  const markup = renderToStaticMarkup(createElement(WildsWalletTerminal, {
    publicUsername: "explorer",
    state: { ...base, page: "send", capabilities: gateWildsWalletClientCapabilities(base.capabilities, { proofAuthorization: true }),
      transfer: { ...base.transfer, phase: "review", recipientUsername: "klok", amountPhiMicro: "1000", rail: "settlement", operationNonce: "review-nonce" } },
    ...actions
  }));
  assert.match(markup, /Edit amount/);
  assert.match(markup, /Edit recipient/);
  assert.match(markup, /Cancel transfer/);
  assert.match(markup, /confirm before anything is sent/);
});

test("failed preparation has a visible retry and pending preparation disables editing", () => {
  const base = state();
  const reviewed = { ...base, page: "send" as const, capabilities: gateWildsWalletClientCapabilities(base.capabilities, { proofAuthorization: true }), transfer: { ...base.transfer, phase: "review" as const, recipientUsername: "klok", amountPhiMicro: "1000", rail: "settlement" as const, operationNonce: "review-nonce" } };
  const pending = reduceWildsWalletController(reviewed, { type: "transfer-stage-start", requestId: 7, identityKey: reviewed.identityKey, authorityGeneration: reviewed.authorityGeneration });
  const failed = reduceWildsWalletController(pending, { type: "transfer-stage-failed", requestId: 7 });
  const render = (value: typeof pending) => renderToStaticMarkup(createElement(WildsWalletTerminal, { publicUsername: "explorer", state: value, ...actions }));
  assert.match(render(failed), /role="alert"[^>]*>Could not prepare your transfer/);
  assert.match(render(failed), /Retry preparation/);
  assert.match(render(pending), /disabled=""[^>]*>Edit amount/);
  assert.match(render(pending), /disabled=""[^>]*>Cancel transfer/);
});

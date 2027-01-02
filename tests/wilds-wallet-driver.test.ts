import assert from "node:assert/strict";
import { test } from "node:test";
import { createWildsWalletControllerDriver } from "../src/features/play/wallet/wilds-wallet-controller-driver";
import { createWildsWalletSessionCache } from "../src/features/play/wallet/wilds-wallet-controller";
import { writeWildsCreatureLocomotionFrame } from "../src/features/play/WildsCreatureActor";
import type { WildsWalletReadResponse } from "../src/features/play/wallet/wilds-wallet-controller";

function projectSource(driver: ReturnType<typeof createWildsWalletControllerDriver>, project: () => Promise<WildsWalletReadResponse | null>) {
  const sourceDriver = driver as typeof driver & { projectSourceAuthority(project: () => Promise<WildsWalletReadResponse | null>): Promise<void> };
  return sourceDriver.projectSourceAuthority(project);
}

test("closing and reopening the wallet joins the source already being verified", async () => {
  let release!: () => void, projections = 0;
  const held = new Promise<void>(resolve => { release = resolve; });
  const driver = createWildsWalletControllerDriver({ identityKey: "keeper", authorityGeneration: "seal",
    cache: createWildsWalletSessionCache(4), publish() {}, fetcher: async () => { throw new Error("offline"); } });
  const project = async () => { projections++; await held; return null; };
  const first = projectSource(driver, project);
  driver.open(); driver.close(); driver.open();
  const reopened = projectSource(driver, project);
  assert.equal(reopened, first);
  assert.equal(projections, 1);
  release(); await reopened;
  assert.equal(driver.state.sourceAuthorityVerified, true);
});

test("disposing a wallet retires late source admission without affecting a replacement", async () => {
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const driver = createWildsWalletControllerDriver({ identityKey: "keeper", authorityGeneration: "seal",
    cache: createWildsWalletSessionCache(4), publish() {}, fetcher: async () => { throw new Error("offline"); } });
  const first = projectSource(driver, async () => { await held; return null; });
  (driver as typeof driver & { dispose(): void }).dispose();
  release(); await first;
  assert.equal(driver.state.sourceAuthorityVerified, false);
  await projectSource(driver, async () => null);
  assert.equal(driver.state.sourceAuthorityVerified, true);
});

test("distribution-session renewal cannot replay an unchanged local Seal", async () => {
  let projections = 0;
  const driver = createWildsWalletControllerDriver({ identityKey: "keeper", authorityGeneration: "remote-1",
    ...{ sourceKey: "local-seal-1" }, cache: createWildsWalletSessionCache(4), publish() {},
    fetcher: async () => { throw new Error("offline"); } });
  const renew = driver.setAuthority as (owner: string, generation: string, sourceKey: string) => void;
  const project = async () => { projections++; return null; };
  await projectSource(driver, project);
  renew("keeper", "remote-2", "local-seal-1");
  await projectSource(driver, project);
  assert.equal(projections, 1);
  assert.equal(driver.state.sourceAuthorityVerified, true);
  renew("keeper", "remote-2", "local-seal-2");
  await projectSource(driver, project);
  assert.equal(projections, 2, "replacing the local source requires its actual proof");
});

test("a local source finishing during transport renewal admits only the same held Seal", async () => {
  let release!: () => void, projections = 0;
  const held = new Promise<void>(resolve => { release = resolve; });
  const driver = createWildsWalletControllerDriver({ identityKey: "keeper", authorityGeneration: "remote-1",
    ...{ sourceKey: "local-seal" }, cache: createWildsWalletSessionCache(4), publish() {},
    fetcher: async () => { throw new Error("offline"); } });
  const renew = driver.setAuthority as (owner: string, generation: string, sourceKey: string) => void;
  const project = async () => { projections++; await held; return null; };
  const before = projectSource(driver, project);
  renew("keeper", "remote-2", "local-seal");
  const after = projectSource(driver, project);
  assert.equal(before, after);
  release(); await after;
  assert.equal(projections, 1);
  assert.equal(driver.state.authorityGeneration, "remote-2");
  assert.equal(driver.state.sourceAuthorityVerified, true);
});

test("retained source authority survives transport retries without reopening its proof archive", async () => {
  let projections = 0;
  const driver = createWildsWalletControllerDriver({ identityKey: "keeper", authorityGeneration: "seal-1",
    cache: createWildsWalletSessionCache(4), publish() {}, fetcher: async () => { throw new Error("offline"); } });
  const project = async () => { projections++; return null; };
  await projectSource(driver, project);
  for (let attempt = 0; attempt < 5; attempt++) {
    await driver.refresh();
    await projectSource(driver, project);
  }
  assert.equal(projections, 1);
  assert.equal(driver.state.sourceAuthorityVerified, true);
  driver.setAuthority("keeper", "seal-2");
  await projectSource(driver, project);
  assert.equal(projections, 2, "a new authority generation must reopen the actual source");
});

test("source projection joins pending work and retries failure without admitting authority", async () => {
  let release!: () => void, attempts = 0;
  const held = new Promise<void>(resolve => { release = resolve; });
  const driver = createWildsWalletControllerDriver({ identityKey: "keeper", authorityGeneration: "seal",
    cache: createWildsWalletSessionCache(4), publish() {}, fetcher: async () => { throw new Error("offline"); } });
  const project = async () => { attempts++; await held; throw new Error("source unavailable"); };
  const first = projectSource(driver, project), joined = projectSource(driver, project);
  assert.equal(first, joined);
  assert.equal(attempts, 1);
  release();
  await assert.rejects(first, /source unavailable/);
  assert.equal(driver.state.sourceAuthorityVerified, false);
  await projectSource(driver, async () => { attempts++; return null; });
  assert.equal(attempts, 2);
  assert.equal(driver.state.sourceAuthorityVerified, true);
});

test("a source finishing after an account round trip cannot admit stale authority", async () => {
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const driver = createWildsWalletControllerDriver({ identityKey: "keeper", authorityGeneration: "seal",
    cache: createWildsWalletSessionCache(4), publish() {}, fetcher: async () => { throw new Error("offline"); } });
  const first = projectSource(driver, async () => { await held; return null; });
  driver.setAuthority("other", "other-seal");
  driver.setAuthority("keeper", "seal");
  release(); await first;
  assert.equal(driver.state.sourceAuthorityVerified, false);
  await projectSource(driver, async () => null);
  assert.equal(driver.state.sourceAuthorityVerified, true);
});

const response = () => ({
  summary: { status: "verified", admittedPhiMicro: "1", displayUsdCents: null, assetCountsStatus: "unknown", transferableResourceCount: null, transferableCardCount: null, reservedCardCount: null, pendingCount: null },
  capabilities: { read: "available", receive: "available", recipientLookup: { available: false, reason: "receiz_v123_execution_unavailable" }, send: { available: false, reason: "receiz_v123_execution_unavailable" }, resourceTransfer: { available: false, reason: "receiz_v123_execution_unavailable" }, cardTransfer: { available: false, reason: "receiz_v123_execution_unavailable" }, phiSettlement: { available: false, reason: "receiz_v123_execution_unavailable" }, phiReserve: { available: false, reason: "receiz_v123_execution_unavailable" } },
  ledger: { cursor: null, nextCursor: null, entries: [] }
});

test("driver deduplicates a read, clears malformed receive completion, and permits retry", async () => {
  const publications: unknown[] = [];
  let receiveCalls = 0;
  const driver = createWildsWalletControllerDriver({
    identityKey: "kai", authorityGeneration: "issued-1",
    publish: (state) => publications.push(state),
    fetcher: async (path) => {
      if (path === "/api/wilds/wallet/request") {
        receiveCalls += 1;
        return receiveCalls === 1 ? { ok: true, status: 200, json: async () => ({ invalid: true }) } : { ok: true, status: 200, json: async () => ({ locator: "wildz:receive:kai" }) };
      }
      const part = path.endsWith("summary") ? response().summary : path.endsWith("capabilities") ? response().capabilities : response().ledger;
      return { ok: true, status: 200, json: async () => part };
    }
  });
  driver.open();
  const first = driver.refresh();
  assert.equal(driver.refresh(), first);
  await first;
  await driver.requestReceive();
  assert.equal(driver.state.receiveRequestId, null);
  assert.equal(driver.state.receiveLocator, null);
  await driver.requestReceive();
  assert.equal(driver.state.receiveLocator, "wildz:receive:kai");
  assert.ok(publications.length > 0);
});

test("driver revokes verified state from exact server code and synchronously hides a renewed generation cache", async () => {
  const cache = createWildsWalletSessionCache(2);
  cache.write("kai:issued-1", response());
  const driver = createWildsWalletControllerDriver({
    identityKey: "kai", authorityGeneration: "issued-1", publish: () => {},
    cache,
    fetcher: async (path) => path.endsWith("summary")
      ? { ok: false, status: 401, json: async () => ({ error: "receiz_wallet_authority_revoked" }) }
      : { ok: true, status: 200, json: async () => response().capabilities }
  });
  assert.equal(driver.state.status, "offline-verified");
  driver.open();
  await driver.refresh();
  assert.equal(driver.state.status, "revoked");
  assert.equal(driver.state.summary, null);
  driver.setAuthority("kai", "issued-2");
  assert.equal(driver.state.summary, null);
});

test("ambiguous HTTP 401 clears the shared cache and live diagnostics stay unchanged through world frames", async () => {
  const cache = createWildsWalletSessionCache(4);
  cache.write("kai:issued-1", response());
  const driver = createWildsWalletControllerDriver({
    identityKey: "kai", authorityGeneration: "issued-1", cache, publish: () => {},
    fetcher: async (path) => path.endsWith("summary")
      ? { ok: false, status: 401, json: async () => ({}) }
      : { ok: true, status: 200, json: async () => path.endsWith("capabilities") ? response().capabilities : response().ledger }
  });
  driver.open();
  await driver.refresh();
  assert.equal(driver.state.status, "revoked");
  assert.equal(cache.read("kai:issued-1"), null);

  const working = createWildsWalletControllerDriver({
    identityKey: "other", authorityGeneration: "issued-2", cache, publish: () => {},
    fetcher: async (path) => path.endsWith("request")
      ? { ok: true, status: 200, json: async () => ({ locator: "wildz:receive:other" }) }
      : { ok: true, status: 200, json: async () => path.endsWith("summary") ? response().summary : path.endsWith("capabilities") ? response().capabilities : response().ledger }
  });
  working.open();
  await working.refresh();
  await working.requestReceive();
  const baseline = working.diagnostics();
  const frame = { rootY: 0, rootPitch: 0, rootRoll: 0, limbPitch: 0, wingAngle: 0 };
  for (let index = 0; index < 10_000; index += 1) writeWildsCreatureLocomotionFrame(frame, "air", index / 60, 1, .25, "idle");
  assert.ok(baseline.refreshStarts > 0 && baseline.cacheWrites > 0 && baseline.receiveStarts > 0 && baseline.publications > 0);
  assert.deepEqual(working.diagnostics(), baseline);
});

test("driver deduplicates staging, requires an armed pointer, and recovers an ambiguous exact attempt", async () => {
  const calls: string[] = [];
  let statusReads = 0;
  let checkpoint: unknown;
  const driver = createWildsWalletControllerDriver({
    identityKey: "kai", authorityGeneration: "issued-1", publish: () => {},
    recoveryStore: { load: () => checkpoint, write: (_identity, value) => { checkpoint = value; }, delete: () => { checkpoint = undefined; } },
    fetcher: async (path) => {
      calls.push(path);
      if (path.endsWith("/preview")) return {
        ok: true, status: 200,
        json: async () => ({ status: "staged", rail: "settlement", amountPhiMicro: "25", quotedUsdCents: "1", attempt: "v1.opaque", expiresAtKai: 100 })
      };
      if (path.endsWith("/execute")) return {
        ok: true, status: 202,
        json: async () => ({ status: "unknown", rail: "settlement", amountPhiMicro: "25" })
      };
      if (path.includes("/status?")) return {
        ok: true, status: 200,
        json: async () => ({ status: ++statusReads === 1 ? "unknown" : "committed", rail: "settlement", amountPhiMicro: "25", recipientUsername: "friend" })
      };
      const part = path.endsWith("summary") ? response().summary : path.endsWith("capabilities") ? response().capabilities : response().ledger;
      return { ok: true, status: 200, json: async () => part };
    }
  });
  driver.open();
  driver.selectTransferRecipient("friend");
  driver.reviewTransferAmount("settlement", "25", "nonce-one");
  const stage = driver.stageTransfer();
  assert.equal(driver.stageTransfer(), stage);
  await stage;
  assert.equal(driver.state.transfer.phase, "authorize");

  await driver.authorizeTransfer(7, { artifact: "signed", challenge: {} });
  assert.equal(calls.filter((path) => path.endsWith("/execute")).length, 0);
  driver.authorizationPointerStart(7);
  await driver.authorizeTransfer(7, { artifact: "signed", challenge: {} });
  assert.equal(driver.state.transfer.phase, "unknown");
  await driver.recoverTransfer();
  assert.equal(driver.state.transfer.phase, "committed");
  assert.equal(driver.state.stagedTransactionId, null);
  assert.equal(calls.filter((path) => path.endsWith("/preview")).length, 1);
});

for (const reply of ["lost", "malformed", "pending"] as const) {
  test(`driver resolves a ${reply} execution reply by reading the original payment without another send`, async () => {
    const calls: string[] = [];
    let checkpoint: unknown;
    const driver = createWildsWalletControllerDriver({
      identityKey: `recovery-${reply}`, authorityGeneration: "issued-1", publish() {},
      recoveryStore: { load: () => checkpoint, write: (_identity, value) => { checkpoint = value; }, delete: () => { checkpoint = undefined; } },
      fetcher: async path => {
        calls.push(path);
        if (path.endsWith("/preview")) return { ok: true, status: 200, json: async () => ({ status: "staged", rail: "settlement", amountPhiMicro: "100", quotedUsdCents: "0", attempt: "v3.original-payment", expiresAtKai: 100 }) };
        if (path.endsWith("/execute")) {
          if (reply === "lost") throw new TypeError("connection closed after submission");
          return { ok: true, status: 202, json: async () => reply === "malformed" ? { ok: true } : { status: "unknown", rail: "settlement", amountPhiMicro: "100" } };
        }
        if (path.includes("/status?")) return { ok: true, status: 200, json: async () => ({ status: "committed", rail: "settlement", amountPhiMicro: "100", recipientUsername: "friend" }) };
        const part = path.endsWith("summary") ? response().summary : path.endsWith("capabilities") ? response().capabilities : response().ledger;
        return { ok: true, status: 200, json: async () => part };
      }
    });
    driver.open();
    driver.selectTransferRecipient("friend");
    driver.reviewTransferAmount("settlement", "100", "original-nonce");
    await driver.stageTransfer();
    driver.authorizationPointerStart(7);
    await driver.authorizeTransfer(7, { artifact: "signed", challenge: {} });
    assert.equal(driver.state.transfer.phase, "committed");
    assert.equal(checkpoint, undefined);
    assert.equal(calls.filter(path => path.endsWith("/execute")).length, 1);
    assert.deepEqual(calls.filter(path => path.includes("/status?")), ["/api/wilds/wallet/transfer/status?attempt=v3.original-payment"]);
  });
}

test("a scanned receiving QR stages against its sealed locator and keeps its proposed amount editable", async () => {
  const bodies: Record<string, unknown>[] = [];
  const driver = createWildsWalletControllerDriver({
    identityKey: "kai", authorityGeneration: "issued-1", publish: () => {},
    fetcher: async (path, init) => {
      assert.equal(path, "/api/wilds/wallet/transfer/preview");
      bodies.push(JSON.parse(init.body ?? "null"));
      return { ok: true, status: 200, json: async () => ({ status: "staged", rail: "settlement", amountPhiMicro: "3000000", quotedUsdCents: "1", attempt: "v1.coordinate", expiresAtKai: 100 }) };
    }
  });
  driver.open();
  driver.selectReceiveCoordinate("friend", "wildz:receive:v1.aaa.bbb.ccc", "2500000");
  assert.equal(driver.state.transfer.amountPhiMicro, "2500000");
  driver.reviewTransferAmount("settlement", "3000000", "nonce-coordinate");
  await driver.stageTransfer();
  assert.deepEqual(bodies, [{ recipientLocator: "wildz:receive:v1.aaa.bbb.ccc", expectedRecipientUsername: "friend", amountPhiMicro: "3000000", rail: "settlement", operationNonce: "nonce-coordinate" }]);
  assert.equal(driver.state.transfer.phase, "authorize");
});

test("driver converts malformed execution success to unknown and cancellation cannot publish a late commit", async () => {
  let resolveExecute!: (value: { ok: boolean; status: number; json(): Promise<unknown> }) => void;
  let checkpoint: unknown;
  const driver = createWildsWalletControllerDriver({
    identityKey: "kai", authorityGeneration: "issued-1", publish: () => {},
    recoveryStore: { load: () => checkpoint, write: (_identity, value) => { checkpoint = value; }, delete: () => { checkpoint = undefined; } },
    fetcher: async (path) => {
      if (path.endsWith("/preview")) return { ok: true, status: 200, json: async () => ({ status: "staged", rail: "settlement", amountPhiMicro: "25", quotedUsdCents: "1", attempt: "v1.opaque", expiresAtKai: 100 }) };
      if (path.endsWith("/execute")) return new Promise((resolve) => { resolveExecute = resolve; });
      return { ok: true, status: 200, json: async () => response().ledger };
    }
  });
  driver.open();
  driver.selectTransferRecipient("friend");
  driver.reviewTransferAmount("settlement", "25", "nonce-one");
  await driver.stageTransfer();
  driver.authorizationPointerStart(9);
  const execution = driver.authorizeTransfer(9, { artifact: "signed", challenge: {} });
  driver.cancelPending();
  resolveExecute({ ok: true, status: 200, json: async () => ({ status: "committed", rail: "settlement", amountPhiMicro: "25", executionId: "private" }) });
  await execution;
  assert.equal(driver.state.transfer.phase, "unknown");
  assert.equal(driver.state.stagedTransactionId, "v1.opaque");
});

test("driver performs bounded live recipient lookup and admits only the sanitized projection", async () => {
  const bodies: unknown[] = [];
  const driver = createWildsWalletControllerDriver({
    identityKey: "private-actor-coordinate", authorityGeneration: "issued-1", publish: () => {},
    fetcher: async (path, init) => {
      assert.equal(path, "/api/wilds/wallet/recipient");
      bodies.push(JSON.parse(init.body ?? "null"));
      return { ok: true, status: 200, json: async () => ({ username: "friend_2", profileMark: "F2", allowedTransferKinds: ["phi"] }) };
    }
  });
  driver.open();
  await driver.lookupRecipient("friend_2");
  assert.deepEqual(bodies, [{ username: "friend_2" }]);
  assert.deepEqual(driver.state.recipient.projection, { username: "friend_2", profileMark: "F2", allowedTransferKinds: ["phi"] });
});

test("driver rejects a valid but crossed recipient response that does not match the normalized request", async () => {
  const driver = createWildsWalletControllerDriver({
    identityKey: "private-actor-coordinate", authorityGeneration: "issued-1", publish: () => {},
    fetcher: async () => ({ ok: true, status: 200, json: async () => ({ username: "different_user", profileMark: null, allowedTransferKinds: ["phi"] }) })
  });
  driver.open();
  await driver.lookupRecipient("@Friend_2.RECEIZ.ID");
  assert.equal(driver.state.recipient.status, "failed");
  assert.equal(driver.state.recipient.projection, null);
});


test("refreshing a source-backed wallet shows and caches settled earnings", async () => {
  const cache = createWildsWalletSessionCache(2);
  const source = response();
  const live = { ...source, summary: { ...source.summary, admittedPhiMicro: "20000" } };
  const driver = createWildsWalletControllerDriver({
    identityKey: "earner", authorityGeneration: "generation-1", cache, publish() {},
    fetcher: async path => ({ ok: true, status: 200, json: async () => path.endsWith("summary") ? live.summary : path.endsWith("capabilities") ? live.capabilities : live.ledger })
  });
  driver.admitSourceAuthority(source as Parameters<typeof driver.admitSourceAuthority>[0]);
  await driver.refresh();
  assert.equal(driver.state.summary?.admittedPhiMicro, "20000");
  assert.equal(cache.read("earner:generation-1")?.summary.admittedPhiMicro, "20000");
  driver.admitSourceAuthority(source as Parameters<typeof driver.admitSourceAuthority>[0]);
  assert.equal(cache.read("earner:generation-1")?.summary.admittedPhiMicro, "20000");
});


test("card-upload session renewal keeps the last balance visible, resets transfer authority, and reads the new balance", async () => {
  const cache = createWildsWalletSessionCache(3);
  let amount = "20000";
  const driver = createWildsWalletControllerDriver({
    identityKey: "bjklock", authorityGeneration: "before-upload", cache, publish() {},
    fetcher: async path => ({ ok: true, status: 200, json: async () => path.endsWith("summary")
      ? { ...response().summary, admittedPhiMicro: amount }
      : path.endsWith("capabilities") ? response().capabilities : response().ledger })
  });
  await driver.refresh();
  driver.open();
  driver.selectTransferRecipient("recipient");
  driver.reviewTransferAmount("settlement", "1", "prior-consent");
  driver.setAuthority("bjklock", "after-upload");
  assert.equal(driver.state.summary?.admittedPhiMicro, "20000");
  assert.equal(driver.state.status, "offline-verified");
  assert.equal(driver.state.transportAuthorityRequired, true);
  assert.equal(driver.state.transfer.phase, "recipient");
  assert.equal(driver.state.transfer.operationNonce, null);
  assert.equal(cache.read("bjklock:after-upload"), null, "old data is not issued as proof for the renewed session");
  amount = "30000";
  await driver.refresh();
  assert.equal(driver.state.summary?.admittedPhiMicro, "30000");
  assert.equal(driver.state.status, "verified");
  assert.equal(driver.state.transportAuthorityRequired, false);
  driver.setAuthority("other-player", "other-session");
  assert.equal(driver.state.summary, null);
});

test("a late saved identity projection cannot populate a different account", () => {
  const driver = createWildsWalletControllerDriver({ identityKey: "old", authorityGeneration: "one", cache: createWildsWalletSessionCache(2), publish() {}, fetcher: async () => { throw new Error("not needed"); } });
  driver.setAuthority("new", "two");
  driver.admitSourceAuthority(response() as Parameters<typeof driver.admitSourceAuthority>[0], { identityKey: "old", authorityGeneration: "one" });
  assert.equal(driver.state.summary, null);
  assert.equal(driver.state.sourceAuthorityVerified, false);
});


test("remounting offline keeps the last current balance instead of the old identity balance", async () => {
  const cache = createWildsWalletSessionCache(2);
  const source = response();
  cache.write("earner:generation-2", { ...source, summary: { ...source.summary, admittedPhiMicro: "30000" } });
  const driver = createWildsWalletControllerDriver({ identityKey: "earner", authorityGeneration: "generation-2", cache, publish() {}, fetcher: async () => { throw new Error("offline"); } });
  driver.admitSourceAuthority(source as Parameters<typeof driver.admitSourceAuthority>[0]);
  await driver.refresh();
  assert.equal(driver.state.summary?.admittedPhiMicro, "30000");
  assert.equal(driver.state.status, "offline-verified");
});


test("the current PHI amount appears without waiting for transfer capabilities or history", async () => {
  let releaseDetails!: () => void;
  const details = new Promise<void>(resolve => { releaseDetails = resolve; });
  const source = response();
  const driver = createWildsWalletControllerDriver({ identityKey: "bjklock", authorityGeneration: "one", cache: createWildsWalletSessionCache(2), publish() {},
    fetcher: async path => {
      if (!path.endsWith("summary")) await details;
      return { ok: true, status: 200, json: async () => path.endsWith("summary") ? { ...source.summary, admittedPhiMicro: "1234567" } : path.endsWith("capabilities") ? source.capabilities : source.ledger };
    }
  });
  try {
    const read = driver.refresh();
    await Promise.race([read, new Promise(resolve => setTimeout(resolve, 30))]);
    assert.equal(driver.state.summary?.admittedPhiMicro, "1234567");
    assert.equal(driver.state.status, "verified");
  } finally { releaseDetails(); driver.close(); }
});

test("unavailable history does not suppress a successful balance response", async () => {
  const source = response();
  const driver = createWildsWalletControllerDriver({ identityKey: "bjklock", authorityGeneration: "one", cache: createWildsWalletSessionCache(2), publish() {},
    fetcher: async path => {
      if (path.endsWith("ledger")) throw new Error("history unavailable");
      return { ok: true, status: 200, json: async () => path.endsWith("summary") ? { ...source.summary, admittedPhiMicro: "1234567" } : source.capabilities };
    }
  });
  await driver.refresh();
  assert.equal(driver.state.summary?.admittedPhiMicro, "1234567");
  assert.equal(driver.state.status, "verified");
  driver.close();
});

test("a stalled optional read times out without hiding the available PHI", async () => {
  const driver = createWildsWalletControllerDriver({
    identityKey: "timeout-fixture", authorityGeneration: "one", readTimeoutMs: 15,
    cache: createWildsWalletSessionCache(2), publish() {},
    fetcher: async path => path.endsWith("summary")
      ? { ok: true, status: 200, json: async () => response().summary }
      : new Promise(() => {})
  });
  await driver.refresh();
  assert.equal(driver.state.summary?.admittedPhiMicro, "1");
  assert.equal(driver.state.status, "verified");
  assert.equal(driver.state.requestId, null);
  driver.close();
});

test("a stalled balance request settles instead of loading forever", async () => {
  const driver = createWildsWalletControllerDriver({
    identityKey: "timeout-fixture", authorityGeneration: "two", readTimeoutMs: 15,
    cache: createWildsWalletSessionCache(2), publish() {},
    fetcher: async () => new Promise(() => {})
  });
  await driver.refresh();
  assert.equal(driver.state.status, "failed");
  assert.equal(driver.state.summary, null);
  assert.equal(driver.state.requestId, null);
  assert.equal(driver.state.readFailureCode, "WALLET_READ_TIMEOUT");
  driver.close();
});

test("an empty identity wallet snapshot cannot mask failed live reads or late failures", async () => {
  let connected = false;
  const driver = createWildsWalletControllerDriver({
    identityKey: "uploaded-card-owner", authorityGeneration: "new-vault",
    cache: createWildsWalletSessionCache(2), publish() {},
    fetcher: async path => connected
      ? { ok: true, status: 200, json: async () => path.endsWith("summary") ? response().summary : path.endsWith("capabilities") ? response().capabilities : response().ledger }
      : { ok: false, status: 401, json: async () => ({ error: "receiz_wallet_read_scope_required" }) }
  });
  driver.admitSourceAuthority(null);
  await driver.refresh();
  assert.equal(driver.state.status, "authority-required");
  assert.equal(driver.state.readFailureCode, "receiz_wallet_read_scope_required");
  driver.admitSourceAuthority(null);
  assert.equal(driver.state.status, "authority-required");
  assert.equal(driver.state.sourceAuthorityVerified, true);
  connected = true;
  await driver.refresh();
  assert.equal(driver.state.status, "verified");
  assert.equal(driver.state.summary?.admittedPhiMicro, "1");
  assert.equal(driver.state.readFailureCode, null);
  driver.close();
});

test("refreshing a known amount keeps it visible without a loading state", async () => {
  const driver = createWildsWalletControllerDriver({
    identityKey: "silent-fixture", authorityGeneration: "one",
    cache: createWildsWalletSessionCache(2), publish() {},
    fetcher: async path => ({ ok: true, status: 200, json: async () => path.endsWith("summary") ? response().summary : path.endsWith("ledger") ? response().ledger : response().capabilities })
  });
  await driver.refresh();
  const refresh = driver.refresh();
  assert.equal(driver.state.status, "verified");
  assert.equal(driver.state.summary?.admittedPhiMicro, "1");
  await refresh;
  driver.close();
});

test("combat takeover preserves the background balance read while closing interactive wallet work", async () => {
  let resolveSummary!: (value: { ok: boolean; status: number; json(): Promise<unknown> }) => void;
  let summarySignal: AbortSignal | undefined;
  const driver = createWildsWalletControllerDriver({
    identityKey: "overlay-race", authorityGeneration: "one", cache: createWildsWalletSessionCache(1), publish: () => {},
    fetcher: async (path, init) => {
      if (path.endsWith("summary")) {
        summarySignal = init.signal;
        return new Promise(resolve => { resolveSummary = resolve; });
      }
      return { ok: true, status: 200, json: async () => path.endsWith("ledger") ? response().ledger : response().capabilities };
    }
  });
  driver.open();
  const pending = driver.refresh();
  await Promise.resolve();
  driver.cancelForExclusiveOwner("combat");
  assert.equal(driver.state.open, false);
  const afterTakeover = driver.diagnostics().publications;
  for (let frame = 0; frame < 100; frame++) driver.cancelForExclusiveOwner("combat");
  assert.equal(driver.diagnostics().publications, afterTakeover);
  assert.equal(summarySignal?.aborted, false);
  assert.notEqual(driver.state.requestId, null);
  resolveSummary({ ok: true, status: 200, json: async () => response().summary });
  await pending;
  assert.equal(driver.state.summary?.admittedPhiMicro, "1");
  assert.equal(driver.state.status, "verified");
  assert.equal(driver.state.open, false);
  driver.close();
});

test("same actor replacement key never retains the previous live balance", async () => {
  const data = response();
  const driver = createWildsWalletControllerDriver({ identityKey: "keeper", authorityGeneration: "remote", sourceKey: "key-A",
    cache: createWildsWalletSessionCache(4), publish() {}, fetcher: async path => ({ok: true, status: 200, json: async () => path.endsWith("summary") ? data.summary : path.endsWith("capabilities") ? data.capabilities : data.ledger}) });
  await driver.refresh();
  assert.equal(driver.state.summary?.admittedPhiMicro, "1");
  driver.setAuthority("keeper", "remote", "key-B");
  assert.equal(driver.state.summary, null);
  driver.dispose();
});


test("an explicit source cannot inherit a pending unspecified source with the same fallback token", async () => {
  let release!: () => void;
  const held = new Promise<void>(resolve => {release = resolve;});
  const driver = createWildsWalletControllerDriver({identityKey: "keeper", authorityGeneration: "same-key", cache: createWildsWalletSessionCache(4), publish() {}, fetcher: async () => {throw Error("offline");}});
  const old = driver.projectSourceAuthority(async () => {await held; return null;});
  driver.setAuthority("keeper", "same-key", "same-key"); release(); await old;
  assert.equal(driver.state.sourceAuthorityVerified, false); assert.equal(driver.state.sourceKey, "same-key"); driver.dispose();
});

test("a cold wallet refuses optional transport reads until its summary is admitted", async () => {
  const paths: string[] = [];
  let authorized = false;
  const driver = createWildsWalletControllerDriver({
    identityKey: "cold-keeper",
    authorityGeneration: "cold-session",
    cache: createWildsWalletSessionCache(4),
    publish() {},
    async fetcher(path) {
      paths.push(path);
      if (!authorized) return { ok: false, status: 401, json: async () => ({ error: "receiz_wallet_read_scope_required" }) };
      const part = path.endsWith("summary") ? response().summary : path.endsWith("capabilities") ? response().capabilities : response().ledger;
      return { ok: true, status: 200, json: async () => part };
    }
  });
  await driver.refresh();
  assert.deepEqual(paths, ["/api/wilds/wallet/summary"]);
  assert.equal(driver.state.status, "authority-required");
  authorized = true;
  paths.length = 0;
  await driver.refresh();
  assert.deepEqual(paths, ["/api/wilds/wallet/summary", "/api/wilds/wallet/capabilities", "/api/wilds/wallet/ledger"]);
  assert.equal(driver.state.summary?.admittedPhiMicro, "1");
  assert.equal(driver.state.ledger?.entries.length, 0);
});

test("overlapping Wallet opens and resume join the grant and its result, without replaying a rejected read", async () => {
  let grants=0, summaries=0, authorized=false;
  const driver=createWildsWalletControllerDriver({identityKey:"keeper",authorityGeneration:"one",cache:createWildsWalletSessionCache(1),
    publish(){}, async fetcher(path) {
      if(path.endsWith("summary")) summaries++;
      if(!authorized) return {ok:false,status:401,json:async()=>({error:"receiz_wallet_read_scope_required"})};
      const part=path.endsWith("summary")?response().summary:path.endsWith("capabilities")?response().capabilities:response().ledger;
      return {ok:true,status:200,json:async()=>part};
    }});
  await driver.refresh();
  driver.admitSourceAuthority(response() as WildsWalletReadResponse);
  assert.equal(driver.state.transportAuthorityRequired,true);
  const renew=async()=>{grants++;authorized=true;return true;};
  await Promise.all([driver.refreshAuthorized(renew),driver.refreshAuthorized(renew)]);
  assert.equal(grants,1);
  assert.equal(summaries,2);
  assert.equal(driver.state.status,"verified");
  assert.equal(driver.state.balanceBasis,"current");
});

test("a late Wallet grant cannot refresh a replacement incarnation with the same key", async () => {
  let complete!: (value:boolean)=>void,reads=0;
  const grant=new Promise<boolean>(resolve=>{complete=resolve;});
  const driver=createWildsWalletControllerDriver({identityKey:"keeper",authorityGeneration:"one",sourceKey:"k",incarnation:"old",
    cache:createWildsWalletSessionCache(1),publish(){},async fetcher(){reads++;return {ok:false,status:401,json:async()=>({error:"receiz_wallet_read_scope_required"})};}});
  await driver.refresh();
  const pending=driver.refreshAuthorized(()=>grant);
  driver.setAuthority("keeper","one","k","new");
  complete(true);
  await pending;
  assert.equal(reads,1);
  assert.equal(driver.state.summary,null);
});

test("pending activity releases the stale summary slot and permits immediate recovery",async()=>{
  let hung=false;
  const driver=createWildsWalletControllerDriver({identityKey:"session",authorityGeneration:"active",
    cache:createWildsWalletSessionCache(1),publish(){},async fetcher(path) {
      if(hung)return new Promise<never>(()=>{});
      const result=response();
      return {ok:true,status:200,json:async()=>path.endsWith("summary")?result.summary:path.endsWith("ledger")?result.ledger:result.capabilities};
    }});
  await driver.refresh();
  hung=true;
  const stale=driver.refresh();
  await Promise.resolve();
  await driver.markObservationPending();
  assert.equal(driver.state.requestId,null);
  assert.equal(driver.state.observationPending,true);
  hung=false;
  await driver.refresh();
  await stale;
  assert.equal(driver.state.status,"verified");
  assert.equal(driver.state.observationPending,false);
});

test("cold wallet read joins one identity load across overlapping opens and replaces only an expired ticket", async () => {
  const {authorizeWildsWalletReadWithIdentity} = await import("../src/features/play/wallet/wilds-wallet-read-authorization");
  const {WILDS_WALLET_READ_AUTHORITY_SCOPES: scopes} = await import("../src/lib/receiz/wilds-wallet-authority-scopes");
  const keyId = "c".repeat(64);
  let connected = false, loads = 0, issued = 0, completions = 0, reads = 0;
  const driver = createWildsWalletControllerDriver({
    identityKey:"keeper",authorityGeneration:"cold",cache:createWildsWalletSessionCache(1),publish(){},
    async fetcher(path) {
      if (path.endsWith("/summary")) reads++;
      if (!connected) return {ok:false,status:401,json:async()=>({error:"receiz_wallet_authority_required"})};
      const value = path.endsWith("/summary") ? response().summary : path.endsWith("/ledger") ? response().ledger : response().capabilities;
      return {ok:true,status:200,json:async()=>value};
    }
  });
  const renew = () => authorizeWildsWalletReadWithIdentity(keyId,{
    loadIdentity:async()=>{
      loads++;
      return {artifact:"public-artifact",artifactDigest:"a".repeat(64),keyId,
        sign:async challengeB64Url=>({schema:"receiz.identity.login_proof.v1",keyId,alg:"Ed25519",challengeB64Url,signatureB64Url:"signature"})};
    },
    challengeText:JSON.stringify,
    request:async(path,body)=>{
      assert.match(path,/^\/api\/auth\/wildz\/wallet-authority/);
      if (!body) return {ok:true,value:{applicationId:"wildz",keyId,scopes,unsigned:{
        schema:"receiz.identity.proof-authority-challenge.v123", audience:"wildz", nonce:"wallet-read-nonce-0000000"+(++issued),
        issuedAtKai:13_731_001,expiresAtKai:13_731_061,consent:{approved:true,statementDigest:"b".repeat(64)}
      }}};
      if (++completions === 1) return {ok:false,value:{error:"receiz_wallet_identity_authority_ticket_required"}};
      connected = true;
      return {ok:true,value:{status:"connected",scopes}};
    }
  });
  await Promise.all([driver.refreshAuthorized(renew),driver.refreshAuthorized(renew)]);
  assert.deepEqual({loads,issued,completions,reads},{loads:1,issued:2,completions:2,reads:2});
  assert.equal(driver.state.status,"verified");
  assert.equal(driver.state.balanceBasis,"current");
});

test("background wallet renewal requests a ticket with the held digest before reopening a signer", async () => {
  const {authorizeWildsWalletReadWithIdentity} = await import("../src/features/play/wallet/wilds-wallet-read-authorization");
  const {WILDS_WALLET_READ_AUTHORITY_SCOPES: scopes} = await import("../src/lib/receiz/wilds-wallet-authority-scopes");
  const keyId = "keeper";
  const held = "a".repeat(64), changed = "c".repeat(64);
  let loads = 0, signatures = 0, posts = 0;
  const attempt = (ticket: boolean, current: string) => {
    const requests: string[] = [];
    const result = authorizeWildsWalletReadWithIdentity(keyId, {
      heldDigest: async id => { assert.equal(id, keyId); return held; },
      loadIdentity: async () => {
        loads++;
        return {artifact: "current", artifactDigest: current, keyId,
          sign: async challengeB64Url => {
            signatures++;
            assert.equal(requests.at(-1), current);
            return {schema:"receiz.identity.login_proof.v1",keyId,alg:"Ed25519",challengeB64Url,signatureB64Url:"signature"};
          }};
      },
      challengeText: JSON.stringify,
      request: async (path, body) => {
        if (body) { posts++; return {ok:true,value:{status:"connected",scopes}}; }
        requests.push(new URL(path, "https://local.test").searchParams.get("artifactDigest")!);
        if (!ticket) return {ok:false,value:{error:"unavailable"}};
        return {ok:true,value:{applicationId:"wildz",keyId,scopes,unsigned:{
          schema:"receiz.identity.proof-authority-challenge.v123", audience:"wildz", nonce:"wallet-read-nonce-0000000"+requests.length,
          issuedAtKai:13_731_001,expiresAtKai:13_731_061,consent:{approved:true,statementDigest:"b".repeat(64)}
        }}};
      }
    });
    return {requests,result};
  };
  for(let index=0; index<3; index++) await assert.rejects(attempt(false,held).result);
  assert.deepEqual([loads,signatures,posts],[0,0,0]);
  const same = attempt(true,held);
  assert.equal(await same.result,true);
  assert.deepEqual(same.requests,[held]);
  const rotated = attempt(true,changed);
  assert.equal(await rotated.result,true);
  assert.deepEqual(rotated.requests,[held,changed]);
  assert.deepEqual([loads,signatures,posts],[2,2,2]);
});

test("a reopened Wallet checks a restored session after a failed grant without signing again", async () => {
  let available = false, grants = 0;
  const paths: string[] = [];
  const driver = createWildsWalletControllerDriver({
    identityKey: "keeper", authorityGeneration: "one", cache: createWildsWalletSessionCache(1),
    publish() {}, async fetcher(path) {
      paths.push(path.split("/").at(-1)!);
      if (!available) return {ok:false, status:401, json:async()=>({error:"receiz_wallet_read_scope_required"})};
      const live = response();
      return {ok:true,status:200,json:async()=>path.endsWith("summary") ? live.summary : path.endsWith("ledger") ? live.ledger : live.capabilities};
    }
  });
  const unavailable = async () => { grants++; return false; };
  driver.open();
  assert.equal(await driver.refreshAuthorized(unavailable), false);
  driver.close();
  available = true;
  driver.open();
  const retry = driver.refreshAuthorized(unavailable);
  assert.equal(driver.refreshAuthorized(unavailable), retry);
  assert.equal(await retry, true);
  assert.equal(driver.state.status, "verified");
  assert.equal(driver.state.balanceBasis, "current");
  assert.equal(grants, 1);
  assert.deepEqual(paths, ["summary","summary","capabilities","ledger"]);
});

test("a grant is not a balance confirmation and a closed Wallet ignores its late completion", async () => {
  let reads = 0;
  const driver = createWildsWalletControllerDriver({
    identityKey:"keeper",authorityGeneration:"one",cache:createWildsWalletSessionCache(1),publish(){},
    async fetcher() { reads++; return {ok:false,status:401,json:async()=>({error:"receiz_wallet_read_scope_required"})}; }
  });
  driver.open();
  assert.equal(await driver.refreshAuthorized(async()=>true), false);
  assert.equal(driver.state.readFailureCode, "receiz_wallet_read_scope_required");
  assert.equal(reads, 2);
  let finish!: (result:boolean)=>void;
  const grant = new Promise<boolean>(resolve=>{finish=resolve;});
  let started!: ()=>void;
  const pending = new Promise<void>(resolve=>{started=resolve;});
  const retry = driver.refreshAuthorized(()=>{started();return grant;});
  await pending;
  driver.close();
  const atClose = reads;
  finish(true);
  await retry;
  assert.equal(driver.state.open, false);
  assert.equal(driver.state.requestId, null);
  assert.equal(reads, atClose);
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { GET as sessionProbe } from "../app/api/auth/wildz/session/route";
import { createWildzRemoteSessionBridge, wildzRemoteSessionBridge } from "../src/lib/receiz/wildz-session-bridge";
import { connectWildzProofSession } from "../src/lib/receiz/wildz-identity-adapter";
import { GET as inbox } from "../app/api/wilds/messages/inbox/route";
import { GET as challenge } from "../app/api/auth/wildz/wallet-authority/route";
import { createWildsInboxReader } from "../src/features/play/wilds-messenger-delivery";
import { appendWildsDirectMessage } from "../src/features/play/wilds-messenger-ledger";
import { walletConfigurationMissing, WildsWalletAuthorizationError } from "../src/features/play/wallet/wilds-wallet-authorization-error";
import { createWildzReceizIdProofSession, packWildzProofSession, WILDZ_PROOF_SESSION_COOKIE } from "../src/lib/receiz/wildz-proof-session";

test("standalone Market keeps local participant history without starting guest or gameplay wallet reads", () => {
  const campaign = readFileSync("src/features/play/PlayCampaign.tsx", "utf8");
  assert.match(campaign, /backgroundReady: worldVisible && !marketOnly/);
  assert.match(campaign, /inboxEnabled: !marketOnly \|\| Boolean\(marketMessengerPrincipal\)/);
  assert.match(campaign, /marketMessengerPrincipal \?\? standaloneMessengerHandle/);
  assert.match(campaign, /guestId: marketOnly \? "" : multiplayer.guestId/);
});

test("simultaneous reads share work within one inbox only and never reuse results or errors", async () => {
  let calls = 0;
  const read = async (query: string) => {
    calls++;
    if (query === "offline") throw Error("offline");
    return calls;
  };
  const first = createWildsInboxReader(read);
  const second = createWildsInboxReader(read);
  const pending = first("peers=a");
  assert.equal(first("peers=a"), pending);
  assert.deepEqual(await Promise.all([pending, first("peers=b"), second("peers=a")]), [1, 2, 3]);
  assert.equal(await first("peers=a"), 4);
  const failed = first("offline");
  assert.equal(first("offline"), failed);
  await assert.rejects(failed, /offline/);
  await assert.rejects(first("offline"), /offline/);
  assert.equal(calls, 6);
});

test("an absent identity is distinguishable from a service outage and practice still works", async () => {
  const url = "https://wildz.quest/api/wilds/messages/inbox?guestId=";
  const missing = await inbox(new NextRequest(url));
  assert.equal(missing.status, 401);
  assert.equal((await missing.json()).error, "wilds_guest_identity_required");
  const guest = await inbox(new NextRequest(url + "practice-1234"));
  assert.equal(guest.status, 200);
  assert.deepEqual((await guest.json()).conversations, []);
});

test("a matched session reads its retained messages without guest fallback when external reads fail", async (t) => {
  const secret = "market-inbox-fixture-only-secret-at-least-32-bytes";
  const previous = process.env.RECEIZ_OAUTH_STATE_SECRET;
  process.env.RECEIZ_OAUTH_STATE_SECRET = secret;
  t.after(() => {
    if (previous === undefined) delete process.env.RECEIZ_OAUTH_STATE_SECRET;
    else process.env.RECEIZ_OAUTH_STATE_SECRET = previous;
  });
  t.mock.method(globalThis, "fetch", async () => { throw Error("offline"); });
  const session = createWildzReceizIdProofSession({
    keyId: "receiz_identity_key_12345678", username: "inbox_owner", displayName: "Inbox Owner", issuedAt: Date.now()
  }, secret);
  const recipient = { id: session.profileHandle, handle: session.profileHandle };
  const sender = { id: "peer.receiz.id", handle: "peer.receiz.id" };
  const { conversation } = appendWildsDirectMessage({
    sender, recipient, body: "Saved offer", clientMessageId: "inbox-history-001", now: new Date().toISOString()
  });
  const request = new NextRequest("https://wildz.quest/api/wilds/messages/inbox");
  request.cookies.set(WILDZ_PROOF_SESSION_COOKIE, packWildzProofSession(session, secret));
  for (let i = 0; i < 2; i++) {
    const response = await inbox(request);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    const result = await response.json();
    assert.deepEqual(result.conversations, JSON.parse(JSON.stringify([conversation])));
    assert.equal(result.summaries.length, 1);
  }
});

test("missing deployment settings fail closed without blaming the player's identity", async (t) => {
  const names = ["RECEIZ_CLIENT_ID", "RECEIZ_OAUTH_STATE_SECRET", "RECEIZ_CLIENT_SECRET"];
  const saved = names.map(name => process.env[name]);
  try {
    for (const name of names) delete process.env[name];
    const probe = createWildzRemoteSessionBridge({
      fetcher: async () => sessionProbe(new NextRequest("https://wildz.quest/api/auth/wildz/session"))
    });
    t.mock.method(wildzRemoteSessionBridge, "current", probe.current);
    const requests = t.mock.method(globalThis, "fetch", async () => { throw Error("unexpected challenge"); });
    const result = await connectWildzProofSession({
      schema: "receiz.wildz.identity_session.v1", keyId: "synthetic-connect-key", actorId: "keeper",
      username: "keeper", displayName: "Keeper", portableStateStatus: "verified",
      localAuthority: "verified", remoteStatus: "offline"
    });
    assert.equal(result.status, "unavailable");
    assert.equal(requests.mock.callCount(), 0);
    for (const code of ["receiz_wallet_application_required", "receiz_wallet_state_secret_required"]) {
      const response = await challenge(new NextRequest("https://wildz.quest/api/auth/wildz/wallet-authority?keyId=" + "a".repeat(64)));
      assert.equal(response.status, 503);
      assert.deepEqual(await response.json(), { error: code });
      assert.equal(response.cookies.getAll().length, 0);
      assert.ok(walletConfigurationMissing(code));
      assert.match(new WildsWalletAuthorizationError(code).message, /server is missing/);
      process.env.RECEIZ_CLIENT_ID = "configured-test-client";
    }
    process.env.RECEIZ_OAUTH_STATE_SECRET = "market-recovery-fixture-secret-at-least-32-bytes";
    assert.equal((await probe.current()).status, "unknown");
    for (const code of ["CHALLENGE_EXPIRED", "IDENTITY_NOT_BOUND", "AUTHORIZATION_UNAVAILABLE", undefined]) {
      assert.equal(walletConfigurationMissing(code), false);
    }
  } finally {
    names.forEach((name, i) => {
      if (saved[i] === undefined) delete process.env[name];
      else process.env[name] = saved[i];
    });
  }
});

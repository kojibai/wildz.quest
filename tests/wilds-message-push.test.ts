import assert from "node:assert/strict";
import { test } from "node:test";
import { messagePushPublicKey, parseMessagePushSubscription } from "../src/lib/receiz/wilds-message-push";

const keys = { p256dh: Buffer.alloc(65, 4).toString("base64url"), auth: Buffer.alloc(16, 1).toString("base64url") };

test("push configuration uses the Receiz public key once, with no credentials or Redis", async t => {
  const publicKey = Buffer.alloc(65,4).toString("base64url");
  let calls = 0;
  t.mock.method(globalThis,"fetch",async (url:URL, init:RequestInit) => {
    assert.equal(new URL(url).pathname, "/api/chat/notifications/push");
    assert.equal(new Headers(init.headers).has("cookie"),false);
    assert.equal(new Headers(init.headers).has("authorization"),false);
    calls++;
    return Response.json({ok:true,publicKey});
  });
  assert.deepEqual(await Promise.all([messagePushPublicKey(),messagePushPublicKey()]), [publicKey,publicKey]);
  assert.equal(calls,1);
});

test("push subscriptions accept browser providers and strip extra client fields", () => {
  for (const endpoint of ["https://fcm.googleapis.com/fcm/send/token", "https://web.push.apple.com/token", "https://updates.push.services.mozilla.com/wpush/v2/token", "https://wns2.notify.windows.com/token"]) {
    assert.deepEqual(parseMessagePushSubscription({ endpoint, keys, actorId: "someone-else" }), { endpoint, keys });

  }
});

test("push subscriptions reject private hosts, provider lookalikes and malformed keys", () => {
  for (const endpoint of ["http://fcm.googleapis.com/token", "https://localhost/token", "https://127.0.0.1/token", "https://fcm.googleapis.com.attacker.test/token", "https://fcm.googleapis.com:8443/token", "https://user:password@web.push.apple.com/token"]) {
    assert.throws(() => parseMessagePushSubscription({ endpoint, keys }), /invalid/);
  }
  assert.throws(() => parseMessagePushSubscription({ endpoint: "https://web.push.apple.com/token", keys: { ...keys, auth: "bad" } }), /invalid/);
});

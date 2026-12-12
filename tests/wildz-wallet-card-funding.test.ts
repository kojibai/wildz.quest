import assert from "node:assert/strict";
import test from "node:test";
import { isWildzDepositSession, parseWildzDepositAmount, prepareWildzWalletCardFunding } from "../src/lib/receiz/wildz-wallet-card-funding";

const reference = "123e4567-e89b-42d3-a456-426614174000";
const ownerHandle = "explorer.receiz.id";
const sessionId = "cs_test_funding_123";
const cents = "2500";
const checkoutUrl = "https://checkout.stripe.com/c/pay/cs_test_funding_123";
const request = { action: "check", ownerHandle, reference, cents, sessionId };
const session = { sessionId, referenceId: reference, currency: "usd", amountUsdCents: cents, isPaid: true };

function dependencies(check: unknown = {}) {
  return {
    origin: "https://wildz.quest",
    profileHandle: ownerHandle,
    userId: "owner-user",
    async checkout() { throw Error("unexpected checkout"); },
    async check() { return check; }
  };
}

test("Wallet top-up sends the exact approved USD amount to native checkout", async () => {
  assert.equal(parseWildzDepositAmount(" 25.0 "), cents);
  assert.equal(parseWildzDepositAmount("0.50"), "50");
  for (const input of ["0.49", "1e3", "25.001", "100000.01", "-1", ""]) assert.equal(parseWildzDepositAmount(input), null);
  const context = dependencies();
  const result = await prepareWildzWalletCardFunding({ action: "start", ownerHandle, cents, reference }, {
    ...context,
    async checkout(body) {
      assert.equal(body.accountFunding, true);
      assert.equal(body.amountUsd, "25.00");
      assert.equal(body.uiMode, "hosted");
      assert.equal(body.referenceId, reference);
      assert.equal(body.successUrl, "https://wildz.quest/?walletDeposit=1");
      assert.equal(body.cancelUrl, body.successUrl);
      return { ok: true, checkout: { mode: "hosted", sessionId, url: checkoutUrl, currency: "usd", amountUsdCents: cents, referenceId: reference } };
    }
  });
  assert.deepEqual(result, { status: "checkout", checkout: { reference, cents, sessionId, checkoutUrl } });
});

test("a card redirect or paid session without account settlement cannot credit the Wallet", async () => {
  assert.deepEqual(await prepareWildzWalletCardFunding(request, dependencies({ ok: true, session })), { status: "settling" });
  assert.deepEqual(await prepareWildzWalletCardFunding(request, dependencies({ ok: true, session: { ...session, state: "expired", isPaid: false } })), { status: "expired" });
  const settled = { ok: true, session, settlement: { userId: "owner-user", amountUsdCents: cents, amountPhiMicro: "300000" } };
  assert.deepEqual(await prepareWildzWalletCardFunding(request, dependencies(settled)), { status: "credited", amountPhiMicro: "300000" });
  await assert.rejects(prepareWildzWalletCardFunding(request, dependencies({ ...settled, settlement: { ...settled.settlement, userId: "another-user" } })), /another account/);
  await assert.rejects(prepareWildzWalletCardFunding(request, dependencies({ ...settled, session: { ...session, referenceId: "other" } })), /different deposit session/);
  await assert.rejects(prepareWildzWalletCardFunding({ ...request, ownerHandle: "different.receiz.id" }, dependencies(settled)), /another Wallet/);
});

test("a hosted deposit URL for a different session cannot be opened or resumed", () => {
  const saved = { reference, cents, sessionId, checkoutUrl };
  assert.equal(isWildzDepositSession({ ...saved, checkoutUrl: checkoutUrl + "#stripe" }), true);
  assert.equal(isWildzDepositSession({ ...saved, sessionId: "cs_test_funding_456" }), false);
  assert.equal(isWildzDepositSession({ ...saved, checkoutUrl: checkoutUrl.replace("123","%34%35%36") }), false);
});

test("a missing or inconsistent deposit status keeps the same deposit pending", async () => {
  for (const change of [
    {session: {...session, isPaid: undefined, state: "expired"}},
    {session: {...session, isPaid: false, state: "expired"}, settlement: {amountUsdCents: cents}},
    {session: {...session, isPaid: false, state: "unknown"}}
  ]) {
    assert.deepEqual(await prepareWildzWalletCardFunding(request, dependencies({ok:true,...change})), {status:"settling"});
  }
});

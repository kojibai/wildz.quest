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

import { mountFrameComponent } from "./support/frame-component-harness";
import { formatWildsPhiExact } from "../src/features/play/wallet/wilds-wallet-format";

test("cold wallet reopen recovers the same card deposit through unavailable, open and settling reads", async () => {
  const saved = { stage:"checkout", checkout:{reference,cents,sessionId,checkoutUrl} };
  const events = new EventTarget();
  const timers = new Map<number,()=>void>();
  let checks=0, refreshes=0, starts=0, timer=0;
  const scope = {keyId:"test",ownerHandle};
  const component=mountFrameComponent("src/features/play/wallet/WildsWalletAddFunds.tsx",["WildsWalletAddFunds"],{
    useId:()=>"id",styles:{},Plus:"plus",CreditCard:"card",parseWildzDepositAmount,formatWildsPhiExact,formatWildsUsdCents:String,
    document:Object.assign(events,{visibilityState:"visible"}),
    window:Object.assign(new EventTarget(),{setTimeout(fn:()=>void){timers.set(++timer,fn);return timer;},clearTimeout(id:number){timers.delete(id);}}),
    loadFunding:async()=>({
      readWalletDeposit:async()=>saved,
      startWalletDeposit:async()=>{starts++;},
      checkWalletDeposit:async (owner:unknown,original:typeof saved)=>{
        assert.equal(owner,scope);assert.equal(original.checkout,saved.checkout);
        checks++;
        if(checks===1) throw Error("offline");
        if(checks===2) return {status:"open"};
        if(checks===3) return {status:"settling"};
        return {status:"credited",amountPhiMicro:"12345"};
      }
    })
  });
  const render=async()=>{
    component.render({scope,onRefresh:()=>refreshes++});component.flushEffects();
    await new Promise(resolve=>setImmediate(resolve));
  };
  await render();await render();
  for(let index=1;index<=3;index++){
    assert.equal(refreshes,0);assert.equal(timers.size,1);
    [...timers.values()][0]!();
    await render();await render();
  }
  events.dispatchEvent(new Event("visibilitychange"));
  await render();
  assert.equal(checks,4);assert.equal(refreshes,1);assert.equal(starts,0);assert.equal(timers.size,0);
  component.unmount();
});

test("in-app funding saves only the session and reopens the original form with a fresh authenticated read", async () => {
  const origin = "https://wildz.quest";
  const form = { sessionId, amountUsdCents:cents, clientSecret:sessionId+"_secret_fixture",
    embedUrl:"https://receiz.com/payments/embed/checkout?client_id=test&parent_origin="+encodeURIComponent(origin) };
  const checkout = { ...form, currency:"usd", mode:"embedded", referenceId:reference };
  const result=await prepareWildzWalletCardFunding({action:"start",ownerHandle,cents,reference},{
    ...dependencies(),embedded:true,async checkout(body){
      assert.equal(body.accountFunding,true);
      assert.equal(body.uiMode,"embedded");
      assert.equal(body.embedOrigin,origin);
      return {ok:true,checkout};
    }
  });
  assert.deepEqual(result,{status:"checkout",checkout:{mode:"embedded",sessionId,cents,reference},embedded:form});
  if(result.status!=="checkout")throw Error("missing checkout");
  assert.ok(isWildzDepositSession(result.checkout));
  assert.ok(!JSON.stringify(result.checkout).includes("secret"));
  const check=(change:object)=>prepareWildzWalletCardFunding(request,{
    ...dependencies({ok:true,session:{...checkout,state:"open",isPaid:false,...change}}),embedded:true
  });
  assert.deepEqual(await check({}),{status:"open",embedded:form});
  await assert.rejects(check({clientSecret:"cs_another_session_secret_wrong"}));
  await assert.rejects(check({embedUrl:form.embedUrl.replace("wildz.quest","different.example")}));
  assert.deepEqual(await check({isPaid:true,state:"paid"}),{status:"settling"});
});

import { ReceizHttpError } from "@receiz/sdk";
import { rejectedCheckoutOrigin } from "../src/lib/receiz/wildz-checkout-dispatch";

test("a pre-provider origin rejection releases the attempt, while uncertain responses keep recovery", () => {
  const error={ok:false,error:"payments_invalid_embed_origin"};
  assert.equal(rejectedCheckoutOrigin(new ReceizHttpError(400,error)),true);
  assert.equal(rejectedCheckoutOrigin(new ReceizHttpError(500,error)),false);
  assert.equal(rejectedCheckoutOrigin(new ReceizHttpError(400,{ok:false,error:"other"})),false);
  assert.equal(rejectedCheckoutOrigin(new Error("payments_invalid_embed_origin")),false);
});

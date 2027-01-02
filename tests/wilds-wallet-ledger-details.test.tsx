import assert from "node:assert/strict";
import { test } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { initialPlayState } from "../src/features/play/game-state";
import { ledgerEvidence, ledgerTrailFields, matchesLedgerDigest } from "../src/features/play/wallet/WildsLedgerEvidence";
import { WildsWalletLedger } from "../src/features/play/wallet/WildsWalletLedger";
import { createWildsWalletControllerState } from "../src/features/play/wallet/wilds-wallet-controller";

import { admitLegacyCard, appendLivingCardHistory } from "../src/features/play/living-card-proof";
import { isLivingCardAsset } from "../src/features/play/living-card-types";

function ledgerCard() {
  const source = initialPlayState.inventory[0]!;
  const asset = isLivingCardAsset(source) ? source : admitLegacyCard(source, source.manifest.capturedAt);
  const occurredAt = new Date(Date.parse(asset.proof.sealedAt) + 60_000).toISOString();
  return appendLivingCardHistory({
    asset,
    event: {
      eventId: `training:${asset.id}:ledger`,
      rulesetVersion: "wildz.training.v1",
      occurredAt,
      source: { mode: "training", activityId: "training:ledger", actorId: asset.manifest.ownerReceizId, authority: "local" },
      evidence: {},
      effects: [{ kind: "progress", xpDelta: 40, growthEvents: [
        { eventId: `bond:${asset.id}:ledger`, kind: "bond_moment", path: "bond", amount: 1, occurredAt }
      ] }]
    }
  });
}

test("ledger discloses the held seal after a cold reopen and refuses altered content", () => {
  const original = ledgerCard();
  const card = JSON.parse(JSON.stringify(original));
  const evidence = ledgerEvidence({card});
  assert.equal(evidence.check?.(), true);
  assert.equal(evidence.fields["Seal digest"], original.proof.digest);
  assert.ok(matchesLedgerDigest({card}, original.proof.digest.replace(/^sha256:/,"")));
  assert.ok(card.manifest.history);
  const trail = card.manifest.history.events;
  const last = ledgerTrailFields(card, "History", trail.length - 1);
  assert.equal(last["Event digest"], trail.at(-1)?.digest);
  assert.equal(last["Predecessor"], trail.at(-1)?.parentDigest);
  assert.equal(ledgerTrailFields(card,"Revisions",0)["Genome digest"],card.manifest.revisions[0].genomeDigest);
  assert.doesNotMatch(JSON.stringify(last), /creatureText|userText|observerMemory/);
  assert.equal(evidence.fields["History head"], card.manifest.history.headDigest);
  assert.equal(evidence.fields["History root"], card.manifest.history.rootDigest);
  const changed = JSON.parse(JSON.stringify(original));
  changed.manifest.name += " changed";
  assert.equal(ledgerEvidence({card: changed}).check?.(), false);
  assert.equal(ledgerEvidence({card: original}).check?.(), true);
});

test("payment projection stays a projection even when the status says committed", () => {
  const result = ledgerEvidence({transfer:{direction:"sent",state:"committed",createdAt:"2026-12-12T15:00:00.000Z",
    receiptReference:null,amountPhiMicro:"1000001",counterpartyUsername:"bob"}});
  assert.equal(result.check, undefined);
  assert.equal(result.fields["Micro-PHI"], "1000001");
  assert.match(result.note!, /cannot verify settlement/);
  assert.doesNotMatch(JSON.stringify(result.fields), /receipt|proof|verified/i);
});

test("Studio receipts appear once with the order price, exact payment and searchable piece details without the public ledger",async()=>{
  const purchase={purchaseId:"market:purchase:"+"a".repeat(64),receiptDigest:"e".repeat(64),transferId:"55555555-5555-4555-8555-555555555555",
    state:"committed" as const,buyer:"alice.receiz.id",recipient:"wildz.receiz.id" as const,totalCents:1295,amountPhiMicro:"159455",issuedPulse:11,
    pieces:["Amethyst","Fern locks","Frost silver","Mint leaf","Deep fjord"].map((name,i)=>({name,id:String(i).repeat(64),category:"outfit" as const}))};
  const state=createWildsWalletControllerState("explorer");
  const props={state,purchases:[purchase]};
  for(const preview of [true,false]){
    const html=renderToStaticMarkup(createElement(WildsWalletLedger,{...props,preview}));
    assert.equal((html.match(/Studio purchase/g)??[]).length,1);
    assert.match(html,/0\.159455/);
    assert.ok(html.includes("$12.95") && html.includes("Frost silver"));
    assert.doesNotMatch(html,/alice.receiz.id/);
  }
  assert.equal(ledgerEvidence({purchase}).fields["Piece 5"],"Deep fjord · #44444444");
  assert.ok(matchesLedgerDigest({purchase},"eeeeeeee"));
  const {mountPanelComponent,panelElements}=await import("./support/panel-component-harness");
  const view=mountPanelComponent(WildsWalletLedger);
  const render=()=>panelElements(view.render(props));
  const purchases=render().find(el=>el.key==="purchases")!;
  (purchases.props.onClick as ()=>void)();
  const search=render().find(el=>el.props.type==="search")!;
  for(const term of ["fern locks","missing","eeeeeeee","12.95",purchase.transferId]){
    (search.props.onChange as (e:{target:{value:string}})=>void)({target:{value:term}});
    assert.equal(render().filter(el=>el.props.entry).length,term==="missing"?0:1);
  }
  view.unmount();
});

test("ten thousand held activities stay paged with three matching preview rows and lazy evidence", () => {
  const state = createWildsWalletControllerState("explorer");
  const actionHistory = Array.from({length:10_000},(_,i)=>({
    id:String(i),kind:"activity" as const,title:"Work "+i,detail:"Gathered",authority:"local" as const,uPulse:i
  }));
  const render = (preview:boolean) => renderToStaticMarkup(createElement(WildsWalletLedger,{state, actionHistory, preview}));
  const ledger = render(false);
  const preview = render(true);
  assert.equal((ledger.match(/<summary/g)??[]).length,20);
  assert.equal((preview.match(/<article/g)??[]).length,3);
  assert.deepEqual(preview.match(/Work \d+/g),ledger.match(/Work \d+/g)?.slice(0,3));
  assert.ok(ledger.indexOf("Work 9999") < ledger.indexOf("Work 9998"));
  assert.doesNotMatch(ledger,/Work 9979|Copy details|Activity details/);
});

test("overview reads labels only for the three selected activities and keeps full ledger tie order", () => {
  const state = createWildsWalletControllerState("explorer");
  const projected:number[] = [];
  const actionHistory = [12, 5, 12, 7, 12, 13, 2].map((uPulse,i)=>({
    id:String(i),kind:"activity" as const,authority:"local" as const,uPulse,
    get title(){projected.push(i);return "Action "+i;},detail:"Held activity"
  }));
  const render = (preview:boolean) => renderToStaticMarkup(createElement(WildsWalletLedger,{state,actionHistory,preview}));
  const preview=render(true);
  assert.deepEqual(preview.match(/Action \d+/g),["Action 5","Action 4","Action 2"]);
  assert.deepEqual(projected.sort(),[2,4,5]);
  assert.deepEqual(render(false).match(/Action \d+/g)?.slice(0,3),preview.match(/Action \d+/g));
});

test("wallet ledger swipes turn one page in either direction without expanding a transaction", async () => {
  const {mountPanelComponent,panelElements} = await import("./support/panel-component-harness");
  const ledger = mountPanelComponent(WildsWalletLedger);
  const state = createWildsWalletControllerState("explorer");
  const actionHistory = Array.from({length:42},(_,i)=>({
    id:String(i),kind:"activity" as const,title:"Work "+i,detail:"Gathered",authority:"local" as const,uPulse:i
  }));
  const render = () => panelElements(ledger.render({state,actionHistory}));
  for (const [dx,page] of [[-100,1],[100,0]]) {
    const list = render().find(e=>e.props.role==="list")!;
    const event = {pointerId:4,button:0,isPrimary:true,target:{closest:()=>null},currentTarget:{closest:()=>null},clientX:140,clientY:80};
    (list.props.onPointerDownCapture as (e:object)=>void)(event);
    (list.props.onPointerUpCapture as (e:object)=>void)({...event,clientX:140+dx});
    assert.equal(render().find(e=>e.props.label==="Activity page")?.props.page,page);
  }
  ledger.unmount();
});

test("wallet overview respects coalesced tails, earlier replacements and equal pulses on reopen", async () => {
  const { appendWildsActivity, normalizeWildsActivityHistory } = await import("../src/features/play/wallet/wilds-activity-history");
  const state = createWildsWalletControllerState("explorer");
  const row = (id: number, uPulse: number) => ({
    id: String(id), kind: "activity" as const, authority: "local" as const,
    title: "Action " + id, detail: "Stored", uPulse
  });
  let actionHistory = normalizeWildsActivityHistory([12,5,12,7,12,13,2].map((time,id) => row(id,time)));
  const show = (preview: boolean) => renderToStaticMarkup(createElement(WildsWalletLedger, {state, actionHistory, preview})).match(/Action \d+/g);
  for (const action of [row(6,2), row(6,99), row(6,12), row(5,1), row(7,100), row(7,0)]) {
    actionHistory = appendWildsActivity(actionHistory, action);
    const expected = show(false)?.slice(0,3);
    assert.deepEqual(show(true), expected);
    assert.deepEqual(show(true), expected);
  }
});

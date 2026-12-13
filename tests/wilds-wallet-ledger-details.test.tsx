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

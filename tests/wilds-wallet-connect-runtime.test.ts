import { prepareTestKai } from "./support/prepare-receiz-kai";
import assert from "node:assert/strict";
import test from "node:test";
import { createReceizClient, createReceizIdentityKeyFile, createReceizProofAuthorityChallenge, digestReceizCanonicalV122, receizKaiNow, receizOidcScopesForRails, serializeReceizIdentityArtifact, signReceizIdentityLoginProof } from "@receiz/sdk";
import { wildsWalletTransferConsentStatementDigest } from "../src/lib/receiz/wilds-wallet-transfer-consent";
import { WILDZ_RECEIZ_APPLICATION_ID } from "../src/lib/receiz/wildz-application";

await prepareTestKai();
const modulePath = "../src/lib/receiz/wilds-wallet-connect-runtime.js";
const OWNER = "11111111-1111-4111-8111-111111111111";
const PEER = "22222222-2222-4222-8222-222222222222";
const CONVERSATION = "33333333-3333-4333-8333-333333333333";
const MESSAGE = "44444444-4444-4444-8444-444444444444";
const TRANSFER = "55555555-5555-4555-8555-555555555555";
const SECRET = "connect-runtime-synthetic-fixture-secret-32-bytes";

async function fixture(options: { studio?: true; reviewWallet?: {balancePhiMicro:string; balanceUsd:string}; executionRate?: string; wrongKey?: boolean; recipient?: string; amountPhiMicro?: string; amountUsdCents?: string } = {}) {
  const { keyFile } = await createReceizIdentityKeyFile({ owner: { uid: "fixture", username: "alice", displayName: "Fixture" }, passphrase: "fixture-only" });
  const artifact = serializeReceizIdentityArtifact(keyFile);
  const authority = { accessToken: "fixture-read", ownerReceizId: OWNER, actorId: "alice", profileHandle: "alice.receiz.id" };
  const session = { schema: "wildz.receiz.chat-session.v1", origin: "https://receiz.example", userId: OWNER, keyId: keyFile.keyId, profileHandle: "alice.receiz.id", cookie: "fixture-upstream-cookie", issuedAt: Date.now() };
  let lostReply = false, chatUnavailable = false;
  let corruptMember = false;
  let debitCount = 0;
  let endlessPages=false,pageIndex=0,insufficient=false,now=receizKaiNow().pulse;
  const calls: { path: string; body: any; method: string }[] = [];
  const committed = new Map<string, any>();
  const originals = new Map<string, any>();
  const scope = receizOidcScopesForRails("wallet").join(" ");
  const claims = { token_use:"access", client_id:WILDZ_RECEIZ_APPLICATION_ID, sub:OWNER, scope,
    actor_type:"proof_authority_v123", actor_label:options.wrongKey ? "a".repeat(64) : keyFile.keyId };
  const writerToken = "fixture."+Buffer.from(JSON.stringify(claims)).toString("base64url")+".signature";
  const fetchImpl: typeof fetch = async (url, init) => {
    const path = new URL(String(url)).pathname;
    if (path === "/api/oidc/introspect") {
      const form = new URLSearchParams(String(init?.body));
      assert.equal(form.get("token"), writerToken);
      assert.equal(form.get("client_id"), WILDZ_RECEIZ_APPLICATION_ID);
      return Response.json({active:true, token_type:"access_token", client_id:WILDZ_RECEIZ_APPLICATION_ID, sub:OWNER, scope});
    }
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    calls.push({ path, body, method: init?.method ?? "GET" });
    if (path === "/api/chat/conversations") {
      assert.equal(new Headers(init?.headers).get("cookie"), "receiz_session=fixture-upstream-cookie");
      return Response.json({ ok: true, conversation: { id: CONVERSATION, kind: "dm", members: [{ kind: "user", userId: OWNER, username: "alice" }, { kind: "user", userId: PEER, username: corruptMember ? "mallory" : options.recipient ?? "bob" }] } });
    }
    if (path.endsWith("/messages")) {
      if (chatUnavailable) throw new TypeError("fixture chat history unavailable");
      assert.equal(new Headers(init?.headers).get("cookie"), "receiz_session=fixture-upstream-cookie");
      return Response.json({ ok: true, conversation: { id: CONVERSATION }, messages: [...committed.values()], hasMore: endlessPages, nextCursor: endlessPages?new Date(Date.now()-(++pageIndex)*86_400_000).toISOString():null });
    }
    if (path === "/api/connect/wallet/me" && options.studio) return Response.json({ok:true,wallet:{userId:OWNER,balancePhiMicro:"1356090",balanceUsd:"109.50",...options.reviewWallet,quote:{usdPerPhiMicrocents:"8071057834"}}});
    if (path === "/api/connect/wallet/me") return Response.json({ ok: true, wallet: { userId: OWNER, balancePhiMicro: "9007199254740993000000", balanceUsd:"90071992547409930000.00", quote: { usdPerPhiMicrocents: "1000000000000" } } });
    if (path === "/api/sdk/v1/identity/proof-authority/exchange") {
      const challenge = body.challenge;
      const basis = { schema: "receiz.identity.proof-authority.v123", applicationId: WILDZ_RECEIZ_APPLICATION_ID, keyId: keyFile.keyId, artifactDigest: body.artifact.digest, grantedScopes: [...body.scopes].sort(), issuedAtKai: challenge.issuedAtKai, expiresAtKai: challenge.expiresAtKai, nonce: challenge.nonce, revocationHead: "a".repeat(64), tokenType: "Bearer", expiresIn: 300, refreshable: false, authority: { grantIsIdentityAuthority: false, strongerTruth: "receiz-identity-artifact" } };
      return Response.json({ ...basis, authorityDigest: await digestReceizCanonicalV122(basis), accessToken: writerToken });
    }
    if (path === "/api/connect/transfers") {
      if ((init?.method ?? "GET") === "GET") {
        assert.equal(new Headers(init?.headers).get("authorization"), "Bearer fixture-read");
        const nonce = new URL(String(url)).searchParams.get("clientNonce");
        assert.ok(nonce, "recovery uses the exact retained nonce");
        return Response.json(originals.get(nonce) ?? { ok: true, found: false });
      }
      if(insufficient)return Response.json({ok:false,error:"wallet_insufficient_funds"},{status:409});
      assert.equal(new Headers(init?.headers).get("authorization"), "Bearer "+writerToken);
      const previous = committed.get(body.clientNonce);
      if (!previous) {
        debitCount += 1;
        const amountPhiMicro = BigInt(body.amountPhi.replace(".", "")).toString();
        const walletTransfer = { kind: "chat_transfer", transferId: TRANSFER, senderUserId: OWNER, recipientUserId: PEER, amountPhiMicro, note: body.note };
        committed.set(body.clientNonce, { id: MESSAGE, conversationId: CONVERSATION, senderUserId: OWNER, walletTransfer, sealedOriginal: { primitive: "receiz.chat.message.original.v1", version: 1, messageId: MESSAGE, conversationId: CONVERSATION, senderUserId: OWNER, walletTransfer: { ...walletTransfer, transferId: null }, receiptDigest: "b".repeat(64), payloadDigest: "c".repeat(64), originDigest: "d".repeat(64) } });
        const values = { ...walletTransfer, transferId: null, amountUsdCents: options.amountUsdCents ?? amountPhiMicro, usdPerPhiMicrocents: options.executionRate ?? (options.studio ? "8071057834" : options.amountUsdCents === "0" ? "100000000" : "1000000000000") };
        const receipt = { digest: "b".repeat(64), payloadDigest: "c".repeat(64), originDigest: "d".repeat(64) };
        originals.set(body.clientNonce, { ok: true, found: true,
          transfer: { id: TRANSFER, messageId: MESSAGE, conversationId: CONVERSATION, senderUserId: OWNER, recipientUserId: PEER, clientNonce: body.clientNonce, amountPhiMicro, amountUsdCents: values.amountUsdCents, usdPerPhiMicrocents: values.usdPerPhiMicrocents },
          source: { transfer: { id: TRANSFER, message_id: MESSAGE, conversation_id: CONVERSATION, sender_user_id: OWNER, recipient_user_id: PEER, client_nonce: body.clientNonce, amount_phi_micro: amountPhiMicro, amount_usd_cents: values.amountUsdCents, usd_per_phi_microcents: values.usdPerPhiMicrocents, metadata: { ...values } },
            message: { id: MESSAGE, conversation_id: CONVERSATION, sender_user_id: OWNER, body: "Synthetic transfer original", wallet_transfer: { ...values }, receiz_receipt: receipt,
              sealed_original: { version: 1, primitive: "receiz.chat.message.original.v1", messageId: MESSAGE, conversationId: CONVERSATION, senderUserId: OWNER, body: "Synthetic transfer original", walletTransfer: { ...values }, receiptDigest: receipt.digest, payloadDigest: receipt.payloadDigest, originDigest: receipt.originDigest } } } });
      }
      if (lostReply) { lostReply = false; throw new TypeError("fixture committed reply lost"); }
      return Response.json({ ok: true, transfer: { id: TRANSFER, messageId: MESSAGE, conversationId: CONVERSATION, senderUserId: OWNER, recipientUserId: PEER, amountPhiMicro: committed.get(body.clientNonce).walletTransfer.amountPhiMicro, alreadyProcessed: Boolean(previous) } });
    }
    throw new Error(`unexpected published path ${path}`);
  };
  const clientFor = (accessToken: string) => createReceizClient({ baseUrl: session.origin, accessToken, fetchImpl });
  const createAdapter = (accessToken: string) => {
    const client = clientFor(accessToken);
    return { client, walletSummary: () => client.connect.wallet(), connectTransfer: (body: any, idempotencyKey?: string) => client.connect.transfer(body, { idempotencyKey }), connectTransferByClientNonce: (nonce: string) => client.request(`/api/connect/transfers?clientNonce=${encodeURIComponent(nonce)}`, { method: "GET" }), exchangeProofAuthorityV123: (body: any) => client.identity.exchangeProofAuthority(body) };
  };
  const connectRuntimeModule = await import(modulePath);
  const create = (admittedSession: unknown = session) => connectRuntimeModule.createWildsWalletConnectTransferRuntime({ session: admittedSession, studioCheckout:options.studio, createAdapter, fetchImpl, secret: SECRET, applicationId: WILDZ_RECEIZ_APPLICATION_ID, currentKai: () => now });
  const consent = async (attempt: string, scopes = receizOidcScopesForRails("wallet")) => {
    // Use the SDK's exact artifact digest, never the fixture's display account.
    const { sha256ReceizBytes } = await import("@receiz/sdk");
    const signed = createReceizProofAuthorityChallenge({ applicationId: WILDZ_RECEIZ_APPLICATION_ID, artifactDigest: await sha256ReceizBytes(new TextEncoder().encode(artifact)), scopes, consentStatementDigest: await wildsWalletTransferConsentStatementDigest({ attempt, amountPhiMicro: options.amountPhiMicro ?? "9007199254740993", rail: "settlement" }), ttlPulses: 60 });
    return { artifact, challenge: { ...signed.challenge, proof: await signReceizIdentityLoginProof({ keyFile, passphrase: "fixture-only", challengeB64Url: signed.challengeB64Url }) } };
  };
  const command = { recipientUsername: "bob", amountPhiMicro: options.amountPhiMicro ?? "9007199254740993", rail: "settlement", operationNonce: "88888888-8888-4888-8888-888888888888" };
  return { authority, session, createAdapter, create, command, consent, calls, committed, originals, debitCount: () => debitCount, loseReply: () => { lostReply = true; }, hideChat: () => { chatUnavailable = true; }, corruptMember: () => { corruptMember = true; },insufficient:()=>{insufficient=true;},clearInsufficient:()=>{insufficient=false;},endlessPages:()=>{endlessPages=true;},setKai:(value:number)=>{now=value;} };
}

test("Connect compares the reviewed QR recipient with the sealed receiving username before opening a conversation", async () => {
  const f = await fixture(), peerAuthority = { ...f.authority, ownerReceizId: PEER, actorId: "bob", profileHandle: "bob.receiz.id" };
  const receiver = f.create({ ...f.session, userId: PEER, profileHandle: peerAuthority.profileHandle });
  const { locator } = await receiver.receive(peerAuthority, null);
  const { recipientUsername, ...payment } = f.command;
  const reviewed = { ...payment, recipientLocator: locator, expectedRecipientUsername: "different" };
  await assert.rejects(f.create().preview(f.authority, reviewed), /wilds_wallet_receive_recipient_mismatch/);
  assert.equal(f.calls.length, 0);
  const staged = await f.create().preview(f.authority, { ...reviewed, expectedRecipientUsername: recipientUsername });
  assert.equal(staged.status, "staged");
  assert.equal(f.debitCount(), 0);
});

test("released SDK Connect Send resolves real members and moves exact micro-Phi once across a lost reply and runtime reconstruction", async () => {
  const f = await fixture();
  const staged = await f.create().preview(f.authority, f.command);
  assert.match(staged.attempt, /^v3\./);
  f.loseReply();
  const result = await f.create().execute(f.authority, { attempt: staged.attempt, consent: await f.consent(staged.attempt) });
  assert.equal(result.status, "committed");
  assert.equal(f.debitCount(), 1);
  const before = f.calls.filter(call => call.path === "/api/connect/transfers" && call.method === "POST").length;
  assert.deepEqual(await f.create().status(f.authority, staged.attempt), { status: "committed", rail: "settlement", amountPhiMicro: "9007199254740993", recipientUsername: "bob" });
  assert.equal(f.calls.filter(call => call.path === "/api/connect/transfers" && call.method === "POST").length, before, "status is strictly read-only");
  await f.create().execute(f.authority, { attempt: staged.attempt, consent: await f.consent(staged.attempt) });
  assert.equal(f.debitCount(), 1);
  const writes = f.calls.filter(call => call.path === "/api/connect/transfers" && call.method === "POST");
  assert.equal(writes[0].body.amountPhi, "9007199254.740993");
  assert.equal(writes[0].body.conversationId, CONVERSATION);
  assert.equal(writes[0].body.recipientUserId, PEER);
  assert.equal(new Set(writes.map(call => call.body.clientNonce)).size, 1);
});
test("actual SDK insufficient rejection yields a bounded retry witness that cannot release before original consent expiry",async()=>{
 const f=await fixture(),staged=await f.create().preview(f.authority,f.command);f.insufficient();
 const outcome=await f.create().execute(f.authority,{attempt:staged.attempt,consent:await f.consent(staged.attempt)});
 assert.equal(outcome.status,"zero-write");assert.match(outcome.noWriteWitness,/^nw1\./);assert.equal(typeof f.create().noWrite,"function");
 const exact={attempt:staged.attempt,senderHandle:"alice.receiz.id",recipientHandle:"bob.receiz.id",amountPhiMicro:f.command.amountPhiMicro,operationNonce:f.command.operationNonce,noWriteWitness:outcome.noWriteWitness};
 const early=await f.create().noWrite(f.authority,exact);assert.equal(early.terminal,false);assert.equal(early.retryAfterKai,staged.expiresAtKai);
 f.setKai(staged.expiresAtKai);assert.equal((await f.create().noWrite(f.authority,exact)).terminal,true);
 await assert.rejects(f.create().noWrite(f.authority,{...exact,amountPhiMicro:"1"}),/binding_invalid/);
 // Change a complete encoded byte, not the trailing base64 padding bits.
 const damaged=outcome.noWriteWitness.slice(0,4)+(outcome.noWriteWitness[4]==='A'?'B':'A')+outcome.noWriteWitness.slice(5);
 await assert.rejects(f.create().noWrite(f.authority,{...exact,noWriteWitness:damaged}),/invalid/);
 await assert.rejects(f.create().execute(f.authority,{attempt:staged.attempt,consent:await f.consent(staged.attempt)}),/review_expired/);assert.equal(f.debitCount(),0);
});

test("Connect preview refuses a mismatched canonical recipient without a financial write", async () => {
  const f = await fixture(); f.corruptMember();
  await assert.rejects(f.create().preview(f.authority, f.command), /recipient_unavailable/);
  assert.equal(f.debitCount(), 0);
});

test("Connect Send denies changed account, old rail consent and absent upstream cookie before any debit", async () => {
  const f = await fixture();
  const staged = await f.create().preview(f.authority, f.command);
  await assert.rejects(f.create().execute({ ...f.authority, ownerReceizId: PEER }, { attempt: staged.attempt, consent: await f.consent(staged.attempt) }), /identity_mismatch/);
  await assert.rejects(f.create().execute(f.authority, { attempt: staged.attempt, consent: await f.consent(staged.attempt, receizOidcScopesForRails("settlement")) }), /PROOF|consent|scope/i);
  await assert.rejects(f.create(null).preview(f.authority, f.command), /session_required/);
  assert.equal(f.debitCount(), 0);
});

test("an unexecuted exact attempt stays unknown on read-only recovery", async () => {
  const f = await fixture(); const staged = await f.create().preview(f.authority, f.command);
  assert.equal((await f.create().status(f.authority, staged.attempt)).status, "unknown");
  assert.equal(f.debitCount(), 0);
});

test("sender confirms a 0.0001 PHI original by its nonce when chat history is unavailable", async () => {
  const f = await fixture({ amountPhiMicro: "100", amountUsdCents: "0" });
  const staged = await f.create().preview(f.authority, f.command);
  f.hideChat();
  const result = await f.create().execute(f.authority, { attempt: staged.attempt, consent: await f.consent(staged.attempt) });
  assert.equal(result.status, "committed");
  const writesBefore = f.calls.filter(call => call.method === "POST" && call.path === "/api/connect/transfers").length;
  assert.equal((await f.create().status(f.authority, staged.attempt)).status, "committed");
  assert.equal(f.calls.filter(call => call.method === "POST" && call.path === "/api/connect/transfers").length, writesBefore);
  assert.equal(f.debitCount(), 1);
});

test("the same authenticated sender recovers the retained original without a chat cookie", async () => {
  const f = await fixture();
  const staged = await f.create().preview(f.authority, f.command);
  await f.create().execute(f.authority, { attempt: staged.attempt, consent: await f.consent(staged.attempt) });
  const reader = f.create(null);
  const callsBefore = f.calls.length;
  assert.equal((await reader.status(f.authority, staged.attempt)).status, "committed");
  assert.deepEqual(f.calls.slice(callsBefore).map(call => [call.method, call.path]), [["GET", "/api/connect/transfers"]]);
  for (const authority of [{ ...f.authority, ownerReceizId: PEER }, { ...f.authority, actorId: "mallory" }, { ...f.authority, profileHandle: "mallory.receiz.id" }]) {
    await assert.rejects(reader.status(authority, staged.attempt), /identity_mismatch/);
  }
  await assert.rejects(reader.execute(f.authority, { attempt: staged.attempt, consent: await f.consent(staged.attempt) }), /session_required/);
  assert.equal(f.debitCount(), 1);
});

for (const corruption of ["nonce", "amount", "note", "message", "receipt"] as const) {
  test(`sender recovery rejects an exact original with a foreign ${corruption}`, async () => {
    const f = await fixture();
    const staged = await f.create().preview(f.authority, f.command);
    await f.create().execute(f.authority, { attempt: staged.attempt, consent: await f.consent(staged.attempt) });
    const original = [...f.originals.values()][0];
    if (corruption === "nonce") original.source.transfer.client_nonce = "different-nonce";
    if (corruption === "amount") original.source.transfer.amount_phi_micro = "1";
    if (corruption === "note") original.source.message.sealed_original.walletTransfer.note = "other payment";
    if (corruption === "message") original.source.message.id = PEER;
    if (corruption === "receipt") original.source.message.receiz_receipt.digest = "f".repeat(64);
    assert.equal((await f.create().status(f.authority, staged.attempt)).status, "unknown");
    assert.equal(f.debitCount(), 1);
  });
}

test("forged receipt recipient or amount is never accepted as a committed send", async () => {
  const f = await fixture(); const staged = await f.create().preview(f.authority, f.command);
  await f.create().execute(f.authority, { attempt: staged.attempt, consent: await f.consent(staged.attempt) });
  const original = [...f.originals.values()][0];
  original.source.message.sealed_original.walletTransfer.recipientUserId = OWNER;
  assert.equal((await f.create().status(f.authority, staged.attempt)).status, "unknown");
});

test("Connect consent challenges use the actual configured application and wallet scopes from the closed attempt", async () => {
  const f = await fixture(); const staged = await f.create().preview(f.authority, f.command);
  const envelope = await f.create().consentChallenge(f.authority, { attempt: staged.attempt, artifactDigest: "e".repeat(64) });
  assert.equal(envelope.applicationId, WILDZ_RECEIZ_APPLICATION_ID);
  assert.deepEqual(envelope.scopes, ["receiz:wallet.read", "receiz:wallet.transfer"]);
  assert.equal(envelope.unsigned.audience, envelope.applicationId);
  assert.equal(envelope.unsigned.consent.statementDigest, await wildsWalletTransferConsentStatementDigest({ attempt: staged.attempt, amountPhiMicro: f.command.amountPhiMicro, rail: "settlement" }));
  assert.equal(f.debitCount(), 0);
});

test("a recipient independently observes only the exact sealed Connect leg without sender credentials or another write", async () => {
  const f = await fixture(); const staged = await f.create().preview(f.authority, f.command);
  await f.create().execute(f.authority, { attempt: staged.attempt, consent: await f.consent(staged.attempt) });
  const peerAuthority = { ...f.authority, ownerReceizId: PEER, actorId: "bob", profileHandle: "bob.receiz.id" };
  const peerSession = { ...f.session, userId: PEER, keyId: "f".repeat(64), profileHandle: "bob.receiz.id" };
  const reader = f.create(peerSession);
  assert.equal(typeof reader.observe, "function", "the exact peer observation port is available");
  const leg = { attempt: staged.attempt, senderHandle: "alice.receiz.id", recipientHandle: "bob.receiz.id", amountPhiMicro: f.command.amountPhiMicro, operationNonce: f.command.operationNonce };
  const before = f.calls.filter(call => call.path === "/api/connect/transfers").length;
  assert.equal((await reader.observe(peerAuthority, leg)).status, "committed");
  await assert.rejects(reader.observe(peerAuthority, { ...leg, amountPhiMicro: "1" }), /binding_invalid/);
  await assert.rejects(reader.observe(peerAuthority, { ...leg, senderHandle: "mallory.receiz.id" }), /binding_invalid/);
  await assert.rejects(reader.observe(peerAuthority, { ...leg, operationNonce: "different-nonce" }), /binding_invalid/);
  await assert.rejects(f.create({ ...peerSession, userId: "66666666-6666-4666-8666-666666666666" }).observe({ ...peerAuthority, ownerReceizId: "66666666-6666-4666-8666-666666666666" }, leg), /identity_mismatch/);
  assert.equal(f.calls.filter(call => call.path === "/api/connect/transfers").length, before);
  assert.equal(f.debitCount(), 1);
});

test("a known rejection witness never overrides an actual later canonical commitment of the same native nonce",async()=>{
 const f=await fixture(),staged=await f.create().preview(f.authority,f.command);f.insufficient();
 const rejected=await f.create().execute(f.authority,{attempt:staged.attempt,consent:await f.consent(staged.attempt)});assert.equal(rejected.status,"zero-write");
 f.clearInsufficient();const actual=await f.create().execute(f.authority,{attempt:staged.attempt,consent:await f.consent(staged.attempt)});assert.equal(actual.status,"committed");f.setKai(staged.expiresAtKai);
 await assert.rejects(f.create().noWrite(f.authority,{attempt:staged.attempt,senderHandle:"alice.receiz.id",recipientHandle:"bob.receiz.id",amountPhiMicro:f.command.amountPhiMicro,operationNonce:f.command.operationNonce,noWriteWitness:rejected.noWriteWitness}),/committed_since_rejection/);assert.equal(f.debitCount(),1);
});

test("truncated canonical history remains unknown and cannot qualify rejected-payment closure",async()=>{
 const f=await fixture(),staged=await f.create().preview(f.authority,f.command);f.insufficient();const rejected=await f.create().execute(f.authority,{attempt:staged.attempt,consent:await f.consent(staged.attempt)});f.setKai(staged.expiresAtKai);f.endlessPages();
 await assert.rejects(f.create().noWrite(f.authority,{attempt:staged.attempt,senderHandle:"alice.receiz.id",recipientHandle:"bob.receiz.id",amountPhiMicro:f.command.amountPhiMicro,operationNonce:f.command.operationNonce,noWriteWitness:rejected.noWriteWitness}),/receipt_unavailable/);assert.equal(f.debitCount(),0);
});

test("a five-piece $10.95 Studio transfer recovers at its original Φ0.135609 after the review expired",async()=>{
  const prior={RECEIZ_CLIENT_ID:process.env.RECEIZ_CLIENT_ID,RECEIZ_OAUTH_STATE_SECRET:process.env.RECEIZ_OAUTH_STATE_SECRET};
  try{
    process.env.RECEIZ_CLIENT_ID=WILDZ_RECEIZ_APPLICATION_ID;
    process.env.RECEIZ_OAUTH_STATE_SECRET=SECRET;
    const {assertStudioTransfer,readStudioSettlement}=await import(modulePath);
    const f=await fixture({studio:true,recipient:"wildz",amountPhiMicro:"135609",amountUsdCents:"1095"});
    const staged=await f.create().preview(f.authority,{...f.command,recipientUsername:"wildz"});
    f.loseReply();
    await f.create().execute(f.authority,{attempt:staged.attempt,consent:await f.consent(staged.attempt)});
    f.hideChat();
    f.setKai(staged.expiresAtKai+1000);
    const attempt=assertStudioTransfer(staged.attempt,{ownerReceizId:OWNER,keyId:f.session.keyId,
      profileHandle:f.session.profileHandle,operationNonce:f.command.operationNonce,amountPhiMicro:"135609",cents:1095});
    const start=f.calls.length;
    const result=await readStudioSettlement(f.createAdapter("fixture-read"),attempt);
    assert.deepEqual(result,{transferId:TRANSFER,receiptDigest:"b".repeat(64),amountPhiMicro:"135609"});
    assert.deepEqual(f.calls.slice(start).map(call=>[call.method,call.path]),[["GET","/api/connect/transfers"]]);
    assert.equal(f.debitCount(),1);
  }finally{
    for(const [key,value] of Object.entries(prior)) if(value===undefined)delete process.env[key];else process.env[key]=value;
  }
});

test("Studio recovers the exact Φ0.159455 approved at $12.95 when Connect records $12.97", async () => {
  const prior = { RECEIZ_CLIENT_ID:process.env.RECEIZ_CLIENT_ID, RECEIZ_OAUTH_STATE_SECRET:process.env.RECEIZ_OAUTH_STATE_SECRET };
  try {
    process.env.RECEIZ_CLIENT_ID=WILDZ_RECEIZ_APPLICATION_ID;
    process.env.RECEIZ_OAUTH_STATE_SECRET=SECRET;
    const {assertStudioTransfer,readStudioSettlement}=await import(modulePath);
    const f=await fixture({studio:true,recipient:"wildz",amountPhiMicro:"159455",amountUsdCents:"1297",
      reviewWallet:{balancePhiMicro:"1594550",balanceUsd:"129.50"},executionRate:"8135055241"});
    const staged=await f.create().preview(f.authority,{...f.command,recipientUsername:"wildz"});
    const terms={ownerReceizId:OWNER,keyId:f.session.keyId,profileHandle:f.session.profileHandle,
      operationNonce:f.command.operationNonce,amountPhiMicro:"159455",cents:1295};
    const attempt=assertStudioTransfer(staged.attempt,terms);
    assert.throws(()=>assertStudioTransfer(staged.attempt,{...terms,cents:1297}));
    f.loseReply();
    await f.create().execute(f.authority,{attempt:staged.attempt,consent:await f.consent(staged.attempt)});
    f.hideChat();
    f.setKai(staged.expiresAtKai+1000);
    const start=f.calls.length;
    const rail=f.createAdapter("fixture-read");
    const expected={transferId:TRANSFER,receiptDigest:"b".repeat(64),amountPhiMicro:"159455"};
    assert.deepEqual(await readStudioSettlement(rail,attempt),expected);
    assert.deepEqual(f.calls.slice(start).map(call=>[call.method,call.path]),[["GET","/api/connect/transfers"]]);
    const {source,transfer}=f.originals.get(attempt.clientNonce);
    const {message}=source;
    const amounts=[transfer,source.transfer.metadata,message.wallet_transfer,message.sealed_original.walletTransfer];
    // Even a consistent set of copies must reconcile with the actual execution rate.
    for(const row of amounts)row.amountUsdCents="1295";
    source.transfer.amount_usd_cents="1295";
    await assert.rejects(readStudioSettlement(rail,attempt),/studio_settlement_amount_changed/);
    // An execution below the reviewed display price is also a valid exact Phi transfer.
    for(const row of amounts){row.amountUsdCents="1293";row.usdPerPhiMicrocents="8108883409";}
    source.transfer.amount_usd_cents="1293";
    source.transfer.usd_per_phi_microcents="8108883409";
    assert.deepEqual(await readStudioSettlement(rail,attempt),expected);
    for(const row of amounts)row.amountPhiMicro="159454";
    source.transfer.amount_phi_micro="159454";
    await assert.rejects(readStudioSettlement(rail,attempt),/studio_payment_not_found/);
    assert.equal(f.debitCount(),1);
  } finally {
    for(const [key,value] of Object.entries(prior)) if(value===undefined)delete process.env[key];else process.env[key]=value;
  }
});

test("Studio recovers only the buyer’s exact settled Connect payment to @wildz after a lost reply", async () => {
  const prior = { RECEIZ_CLIENT_ID:process.env.RECEIZ_CLIENT_ID, RECEIZ_OAUTH_STATE_SECRET:process.env.RECEIZ_OAUTH_STATE_SECRET };
  try {
    process.env.RECEIZ_CLIENT_ID=WILDZ_RECEIZ_APPLICATION_ID;
    process.env.RECEIZ_OAUTH_STATE_SECRET=SECRET;
    const {assertStudioTransfer,readStudioSettlement}=await import(modulePath);
    const f=await fixture({recipient:"wildz",amountPhiMicro:"1095"});
    const staged=await f.create().preview(f.authority,{...f.command, recipientUsername:"wildz"});
    const terms={ownerReceizId:OWNER,keyId:f.session.keyId,profileHandle:f.session.profileHandle,
      amountPhiMicro:"1095",operationNonce:f.command.operationNonce,cents:1095};
    const matched=assertStudioTransfer(staged.attempt,terms);
    for(const wrong of [{ownerReceizId:PEER},{keyId:"bad"},{amountPhiMicro:"1094"},{cents:1},{operationNonce:"other"}])
      assert.throws(()=>assertStudioTransfer(staged.attempt,{...terms,...wrong}));
    const rail=f.createAdapter("fixture-read");
    await assert.rejects(readStudioSettlement(rail,matched));
    f.loseReply();
    await f.create().execute(f.authority,{attempt:staged.attempt,consent:await f.consent(staged.attempt)});
    f.hideChat();
    const payment=await readStudioSettlement(rail,matched);
    assert.deepEqual(payment,{transferId:TRANSFER,receiptDigest:"b".repeat(64),amountPhiMicro:"1095"});
    assert.deepEqual(await readStudioSettlement(f.createAdapter("fixture-read"),matched),payment);
    f.originals.get(matched.clientNonce).source.message.wallet_transfer.recipientUserId=OWNER;
    await assert.rejects(readStudioSettlement(rail,matched));
    assert.equal(f.debitCount(),1);
    const peer=await fixture({amountPhiMicro:"1095"});
    const other=await peer.create().preview(peer.authority,peer.command);
    assert.throws(()=>assertStudioTransfer(other.attempt,{...terms,keyId:peer.session.keyId}));
  } finally {
    for(const [key,value] of Object.entries(prior)) if(value===undefined)delete process.env[key];else process.env[key]=value;
  }
});

test("a wallet transfer cannot use an active grant bound to a different identity key",async()=>{
  const f=await fixture({wrongKey:true});
  const staged=await f.create().preview(f.authority,f.command);
  await assert.rejects(f.create().execute(f.authority,{attempt:staged.attempt,consent:await f.consent(staged.attempt)}),/source grant/);
  assert.equal(f.calls.some(call=>call.path==="/api/connect/transfers"),false);
});

test("Studio can review a previously blocked order, without replacing the sender nonce or issuing a second debit",async()=>{
  const prior={RECEIZ_CLIENT_ID:process.env.RECEIZ_CLIENT_ID,RECEIZ_OAUTH_STATE_SECRET:process.env.RECEIZ_OAUTH_STATE_SECRET};
  try {
    process.env.RECEIZ_CLIENT_ID=WILDZ_RECEIZ_APPLICATION_ID;
    process.env.RECEIZ_OAUTH_STATE_SECRET=SECRET;
    const {assertStudioTransfer,readStudioSettlement,renewStudioReview}=await import(modulePath);
    const f=await fixture({recipient:"wildz",amountPhiMicro:"1095"});
    const original=await f.create().preview(f.authority,{...f.command,recipientUsername:"wildz"});
    const terms={ownerReceizId:OWNER,keyId:f.session.keyId,profileHandle:f.session.profileHandle,
      amountPhiMicro:"1095",operationNonce:f.command.operationNonce,cents:1095};
    const attempt=assertStudioTransfer(original.attempt,terms);
    f.setKai(original.expiresAtKai);
    const rail=f.createAdapter("fixture-read");
    await assert.rejects(readStudioSettlement(rail,attempt),/studio_transfer_unrecorded/);
    for(const result of [{ok:false,found:false},{ok:true,found:false,submission:{}},{ok:true,found:true}]){
      await assert.rejects(readStudioSettlement({connectTransferByClientNonce:async()=>result},attempt),/studio_payment_not_found/);
    }
    const next={issuedAtKai:original.expiresAtKai,expiresAtKai:original.expiresAtKai+120,
      amountPhiMicro:"1095",priceUsdCents:"1095",usdPerPhiMicrocents:"1000000000000"};
    const hold="f".repeat(64),operationNonce="b".repeat(64);
    const renewed=renewStudioReview(attempt,hold,operationNonce,next);
    const refreshed=assertStudioTransfer(renewed.attempt,{...terms,operationNonce,currentKai:next.issuedAtKai});
    assert.equal(refreshed.clientNonce,attempt.clientNonce);
    assert.equal(refreshed.studioHold,hold);
    assert.equal(f.debitCount(),0);
    assert.throws(()=>renewStudioReview(attempt,hold,operationNonce,{...next,priceUsdCents:"1"}));
    await assert.rejects(f.create().execute(f.authority,{attempt:renewed.attempt,consent:await f.consent(original.attempt)}));
    assert.equal(f.debitCount(),0);
    f.hideChat();
    for(let i=0;i<2;i++)await f.create().execute(f.authority,{attempt:renewed.attempt,consent:await f.consent(renewed.attempt)});
    assert.equal(f.debitCount(),1);
    assert.deepEqual(await readStudioSettlement(rail,refreshed),await readStudioSettlement(rail,attempt));
  }finally{
    for(const [key,value] of Object.entries(prior)) if(value===undefined)delete process.env[key];else process.env[key]=value;
  }
});

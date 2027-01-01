import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { getWildsConversationsForActor } from "../src/features/play/wilds-messenger-ledger";
import { createWildsWalletTradeDraft } from "../src/features/play/wallet/wilds-wallet-trade";
import { projectWildsWalletTradeInbox, wildsWalletTradeMessageId } from "../src/features/play/wallet/wilds-wallet-trade-messaging";
import type { WildsWalletTradeMessage } from "../src/features/play/wallet/wilds-wallet-trade-messaging";
import { publishWildsConversation } from "../src/lib/receiz/wilds-messenger-server";
import { hydrateWildzPrivateTrades, sendWildzPrivateTrade } from "../src/lib/receiz/wilds-private-trade-messenger";
import { createWildzReceizIdProofSession, packWildzProofSession, WILDZ_PROOF_SESSION_COOKIE } from "../src/lib/receiz/wildz-proof-session";
import { retainWildzReceizChatSession, WILDZ_RECEIZ_CHAT_SESSION_COOKIE } from "../src/lib/receiz/wildz-receiz-chat-session";

const secret = "wildz-private-trade-qualification-state-secret";
const origin = "https://receiz.example";
const conversation = {
  id: "33333333-3333-4333-8333-333333333333", kind: "dm",
  members: [
    { userId: "11111111-1111-4111-8111-111111111111", username: "trade_seller" },
    { userId: "22222222-2222-4222-8222-222222222222", username: "trade_buyer" },
  ],
};
const freshLedger = () => { delete (globalThis as Record<symbol, unknown>)[Symbol.for("receiz.wilds.messenger-ledger.v1")]; };

test("two separate players reopen the same private Trade offer and counteroffer after a lost reply", async (t) => {
  const previous = { ...process.env };
  process.env.RECEIZ_OAUTH_STATE_SECRET = secret;
  process.env.RECEIZ_BASE_URL = origin;

  const members = conversation.members.map(({ userId, username }, index) => {
    const keyId = String(index + 1).repeat(64);
    const proof = createWildzReceizIdProofSession({ keyId, username, displayName: null }, secret);
    const signedProof = packWildzProofSession(proof, secret);
    const upstreamCookie = `verified-user-${index}`;
    const chat = retainWildzReceizChatSession({
      response: new Response(null, { headers: { "set-cookie": `receiz_session=${upstreamCookie}; Secure; HttpOnly` } }),
      baseUrl: origin, userId, keyId, profileHandle: proof.profileHandle,
    }, secret);
    assert.ok(chat);
    const request = new NextRequest("https://wildz.quest/api/wilds/messages/thread", { headers: {
      cookie: `${WILDZ_PROOF_SESSION_COOKIE}=${signedProof}; ${WILDZ_RECEIZ_CHAT_SESSION_COOKIE}=${chat}`,
    } });
    return { userId, upstreamCookie, request, actor: { id: proof.profileHandle, handle: proof.profileHandle } };
  });
  const [seller, buyer] = members;
  assert.ok(seller && buyer);
  const known = new Map<string, { thread: typeof conversation; original: Record<string, unknown>; receipt: Record<string, unknown> }>();
  const operations: string[] = [];
  let loseFirstReply = true;

  t.mock.method(globalThis, "fetch", async (input: URL, init: RequestInit) => {
    const url = new URL(input);
    const headers = new Headers(init.headers);
    const viewer = members.find(member => headers.get("cookie") === `receiz_session=${member.upstreamCookie}`);
    assert.ok(viewer, "native Chat uses the matching proof-bound upstream session");
    assert.equal(headers.has("authorization"), false);
    assert.equal(url.origin, origin);
    operations.push(url.pathname);
    if (url.pathname === "/api/chat/conversations" && !url.search) {
      assert.equal(init.method, "POST");
      if (viewer === buyer) return Response.json({ ok: false, error: "chat_unknown_error" }, { status: 500 });
      return Response.json({ ok: true, conversation });
    }
    assert.equal(url.searchParams.get("appMessage"), "wildz-trade");
    if (url.pathname === "/api/chat/conversations") {
      const only = url.searchParams.get("conversationId");
      if (only) assert.equal(only, conversation.id);
      return Response.json({ ok: true, viewerId: viewer.userId, results: [...known.values()].reverse(), nextCursor: null });
    }
    assert.equal(url.pathname, `/api/chat/conversations/${conversation.id}/messages`);
    const sent = JSON.parse(String(init.body));
    assert.equal(sent.appMessage.recipientUserId, members.find(member => member !== viewer)?.userId);
    const key = `${viewer.userId}/${sent.appMessage.clientMessageId}`;
    const prior = known.get(key);
    if (prior) return Response.json({ ok: true, ...prior });
    const messageId = known.size === 0 ? "44444444-4444-4444-8444-444444444444" : "55555555-5555-4555-8555-555555555555";
    const receipt = {
      kind: "message", scopeId: messageId, receizedBy: viewer.userId,
      digest: "a".repeat(64), payloadDigest: "b".repeat(64), originDigest: "c".repeat(64),
    };
    const row = { thread: conversation, receipt, original: {
      version: 1, primitive: "receiz.chat.message.original.v1", messageId,
      conversationId: conversation.id, senderKind: "user", senderUserId: viewer.userId,
      createdAt: `2026-11-26T20:00:0${known.size}.000Z`, body: sent.body, walletTransfer: sent.appMessage,
      receiptDigest: receipt.digest, payloadDigest: receipt.payloadDigest, originDigest: receipt.originDigest,
    } };
    known.set(key, row);
    if (loseFirstReply) {
      loseFirstReply = false;
      throw Error("fixture lost the accepted response");
    }
    return Response.json({ ok: true, ...row }, { status: 201 });
  });
  t.after(() => {
    freshLedger();
    for (const key of ["RECEIZ_OAUTH_STATE_SECRET", "RECEIZ_BASE_URL"]) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  });

  const makeDraft = (from: typeof seller, to: typeof buyer, id: string) => createWildsWalletTradeDraft({
    selfHandle: from.actor.handle, recipient: to.actor.handle, attemptId: id,
    phiMicro: "1", requestedPhiMicro: "1", requestNote: "Review exact package", selections: [],
  });
  const send = (from: typeof seller, to: typeof buyer, context: WildsWalletTradeMessage) => sendWildzPrivateTrade(from.request, {
    sender: from.actor, recipient: to.actor, body: "Review the exact trade in Wallet.",
    clientMessageId: wildsWalletTradeMessageId(from.actor.handle, context), context,
  });
  const offer = { kind: "trade-package", stage: "offer", draft: makeDraft(seller, buyer, "reviewed:offer") } as const;
  await assert.rejects(send(seller, buyer, offer));
  const recovered = await send(seller, buyer, offer);
  assert.ok(recovered.message.nativeOriginal);
  assert.equal(known.size, 1);
  freshLedger();

  await hydrateWildzPrivateTrades(buyer.request);
  const incoming = projectWildsWalletTradeInbox(getWildsConversationsForActor(buyer.actor.id), buyer.actor.handle);
  assert.deepEqual(incoming.map(item => item.message), [offer]);
  const counteroffer = {
    kind: "trade-package", stage: "counteroffer", draft: makeDraft(buyer, seller, "reviewed:counter"),
    inReplyTo: { senderHandle: seller.actor.handle, draft: offer.draft },
  } as const;
  await send(buyer, seller, counteroffer);
  freshLedger();
  await hydrateWildzPrivateTrades(seller.request);
  assert.deepEqual(projectWildsWalletTradeInbox(getWildsConversationsForActor(seller.actor.id), seller.actor.handle).map(item => item.message), [counteroffer]);
  assert.equal(known.size, 2);
  assert.ok(operations.every(path => path.startsWith("/api/chat/conversations")));

  const retained = getWildsConversationsForActor(seller.actor.id)[0]!;
  let exportedMessages = -1;
  const publicAdapter = (() => ({
    client: { appState: { publish: async (input: { state: typeof retained }) => {
      exportedMessages = input.state.messages.length;
      return { ok: true };
    } } },
  })) as never;
  await publishWildsConversation(seller.request, {
    playerId: seller.actor.id, handle: seller.actor.handle, receizActorId: seller.userId, practice: false,
  }, retained, publicAdapter);
  assert.equal(exportedMessages, 0, "private trade messages cannot enter the Public Proof relay");
  assert.equal(retained.messages.length, 2, "only the public projection is filtered");

});

test("restore follows older private pages, fetching only matching gift originals without populating the live inbox", async t => {
  const {readPrivateGiftHistory} = await import("../src/features/identity/wildz-private-gift-history");
  const {GET} = await import("../app/api/wilds/messages/inbox/route");
  const {createWildsWalletGiftAgreement} = await import("../src/features/play/wallet/wilds-wallet-trade");
  const {createWildsWalletStagedTradePlan} = await import("../src/features/play/wallet/wilds-wallet-staged-trade-types");
  const {wildsWalletStagedTradeMessageId} = await import("../src/features/play/wallet/wilds-wallet-staged-trade-messaging");
  const previous = { ...process.env };
  process.env.RECEIZ_OAUTH_STATE_SECRET = secret;
  process.env.RECEIZ_BASE_URL = origin;
  freshLedger();
  t.after(()=>{
    freshLedger();
    for (const key of ["RECEIZ_OAUTH_STATE_SECRET","RECEIZ_BASE_URL"]) {
      if (previous[key] === undefined) delete process.env[key]; else process.env[key]=previous[key];
    }
  });
  const seller = conversation.members[0]!, buyer = conversation.members[1]!;
  const owner=seller.username+".receiz.id", recipientHandle=buyer.username+".receiz.id", keyId="1".repeat(64);
  const proof=createWildzReceizIdProofSession({keyId,username:seller.username,displayName:null},secret);
  const chat=retainWildzReceizChatSession({baseUrl:origin,userId:seller.userId,keyId,profileHandle:owner,
    response:new Response(null,{headers:{"set-cookie":"receiz_session=history-user; Secure; HttpOnly"}})},secret);
  const cookie=WILDZ_PROOF_SESSION_COOKIE+"="+packWildzProofSession(proof,secret)+"; "+WILDZ_RECEIZ_CHAT_SESSION_COOKIE+"="+chat;
  const assetId="wilds:"+"a".repeat(24);
  const plan=createWildsWalletStagedTradePlan(createWildsWalletGiftAgreement(owner,{
    attemptId:"gift:history-restore",recipientHandle,asset:{kind:"creature",assetId}
  }));
  const {legId}=plan.legs[0]!;
  const carrier=(byte:string)=>({schema:"receiz.sealed-artifact-bytes.v124",artifactSha256:byte.repeat(64),
    exactBytesB64u:"YQ",filename:"gift.receized",mimeType:"application/octet-stream",payloadSha256:"b".repeat(64)});
  const makeRow=(outgoing:boolean,context:Record<string,unknown>,clientMessageId:string,n:number)=>{
    const senderUserId=outgoing?seller.userId:buyer.userId;
    const messageId="33333333-3333-4333-8333-33333333333"+n;
    const receipt={kind:"message",scopeId:messageId,receizedBy:senderUserId,digest:"a".repeat(64),payloadDigest:"b".repeat(64),originDigest:"c".repeat(64)};
    return {thread:conversation,receipt,original:{version:1,primitive:"receiz.chat.message.original.v1",messageId,
      conversationId:conversation.id,senderKind:"user",senderUserId,createdAt:"2026-11-26T20:00:0"+n+".000Z",body:"Creature gift",
      walletTransfer:{kind:"wildz_trade_message",recipientUserId:outgoing?buyer.userId:seller.userId,clientMessageId,context},
      receiptDigest:receipt.digest,payloadDigest:receipt.payloadDigest,originDigest:receipt.originDigest}};
  };
  const approval=(outgoing:boolean,n:number)=>{
    const context={kind:"trade-staged-approval",plan,approval:{ownerHandle:outgoing?owner:recipientHandle,keyId}};
    return makeRow(outgoing,context,wildsWalletStagedTradeMessageId(context as never),n);
  };
  const common={tradeId:plan.tradeId,legId};
  const rows=[
    makeRow(false,{...common,kind:"trade-bearer-accepted",sourceArtifactSha256:carrier("a").artifactSha256,original:carrier("d")},
      "trade-bearer-accepted:"+legId+":"+carrier("d").artifactSha256,4),
    makeRow(true,{...common,kind:"trade-bearer-source",original:carrier("a"),projectionOriginal:carrier("c"),originProof:{}},
      "trade-bearer-source:"+legId+":"+carrier("a").artifactSha256,3),
    approval(false,2),approval(true,1)
  ];
  const reads:string[]=[];
  t.mock.method(globalThis,"fetch",async (url:URL,init:RequestInit)=>{
    const params=new URL(url).searchParams;
    assert.equal(new Headers(init.headers).get("cookie"),"receiz_session=history-user");
    assert.equal(params.has("after"),false);
    const id=params.get("clientMessageId");
    const n=Number(params.get("before")??0);
    if (id) assert.equal(params.get("conversationId"),conversation.id);
    reads.push(id??"page"+n);
    return Response.json({ok:true,viewerId:seller.userId,results:id?rows.filter(row=>row.original.walletTransfer.clientMessageId===id):[rows[n]],
      nextCursor:id||n===3?null:String(n+1)});
  });
  const fetcher:typeof fetch=async (url,init)=>{
    const headers=new Headers(init?.headers);
    headers.set("cookie",cookie);
    const response=await GET(new NextRequest("https://wildz.quest"+url,{headers}));
    assert.equal(response.status,200);
    assert.equal(response.headers.get("cache-control"),"private, no-store");
    return response;
  };
  let opens=0;
  const input={owner,keyId,ids:new Set([assetId]),current:()=>true,signal:new AbortController().signal};
  await readPrivateGiftHistory({...input,open:async (id,messages)=>{
    opens++;
    assert.equal(id,assetId);
    assert.deepEqual(messages.map(message=>message.context?.kind),["trade-staged-approval","trade-staged-approval","trade-bearer-source","trade-bearer-accepted"]);
  }},fetcher);
  assert.equal(opens,1);
  assert.deepEqual(reads.slice(0,4),["page0","page1","page2","page3"]);
  assert.equal(reads.length,8);
  assert.equal(getWildsConversationsForActor(owner).flatMap(c=>c.messages).length,0);
  const skip=async()=>{assert.fail("wrong owner or unrelated card");};
  await readPrivateGiftHistory({...input,ids:new Set(["other"]),open:skip},fetcher);
  assert.equal(reads.length,12);
  await readPrivateGiftHistory({...input,keyId:"2".repeat(64),open:skip},fetcher);
  assert.equal(reads.length,13);
  await readPrivateGiftHistory({...input,current:()=>false,open:skip},fetcher);
  assert.equal(reads.length,13);
  await readPrivateGiftHistory({...input,needed:async (id,sha)=>{
    assert.equal(id,assetId);
    assert.equal(sha,carrier("a").artifactSha256);
    return false;
  },open:skip},fetcher);
  assert.equal(reads.length,17,"a known transfer skips all four original downloads");
  const controller = new AbortController();
  await readPrivateGiftHistory({...input,signal:controller.signal,open:skip},async (url,init)=>{
    const page=await fetcher(url,init);
    controller.abort();
    return page;
  });
  assert.equal(reads.length,18,"an account switch during the first request stops pagination");
  rows.reverse();
  for (const row of rows) row.original.createdAt = rows[0]!.original.createdAt;
  await readPrivateGiftHistory({...input,open:async (id,messages)=>{
    assert.equal(id,assetId);
    assert.equal(messages.length,4);
    opens++;
  }},fetcher);
  assert.equal(opens,2,"a tied timestamp can put acceptance on the final page");
});

test("Wildz registers Receiz push and sends one private chat Original which reopens by notification ID",async t=>{
  const {POST}=await import("../app/api/wilds/messages/push/route");
  const {sendWildzChatText,readWildzChatThread}=await import("../src/lib/receiz/wilds-private-trade-messenger");
  const env = {...process.env};
  process.env.RECEIZ_BASE_URL=origin;
  process.env.RECEIZ_OAUTH_STATE_SECRET=secret;
  t.after(()=>{process.env=env;});
  const keyId="1".repeat(64);
  const [viewer,peer]=conversation.members;
  const proof=createWildzReceizIdProofSession({keyId,username:viewer!.username,displayName:null},secret);
  const chat=retainWildzReceizChatSession({response:new Response(null,{headers:{"set-cookie":"receiz_session=chat_only; Secure; HttpOnly"}}),
    baseUrl:origin,userId:viewer!.userId,keyId,profileHandle:proof.profileHandle},secret);
  const headers={origin:"https://wildz.quest",cookie:`${WILDZ_PROOF_SESSION_COOKIE}=${packWildzProofSession(proof,secret)}; ${WILDZ_RECEIZ_CHAT_SESSION_COOKIE}=${chat}; unwanted=blocked`};
  const subscription={endpoint:"https://web.push.apple.com/notify",keys:{p256dh:Buffer.alloc(65,4).toString("base64url"),auth:Buffer.alloc(16,1).toString("base64url")}};
  const req=(actorId:string)=>new NextRequest("https://wildz.quest/api/wilds/messages/push",{headers,method:"POST",body:JSON.stringify({subscription,actorId})});
  const id="aaaaaaaa-1111-4111-8111-111111111111";
  const receipt={scopeId:id,kind:"message",receizedBy:viewer!.userId,digest:"a".repeat(64),payloadDigest:"b".repeat(64),originDigest:"c".repeat(64)};
  const message={id,senderUserId:viewer!.userId,senderKind:"user",body:"See you by the spring",conversationId:conversation.id,receipt};
  const original={...message,primitive:"receiz.chat.message.original.v1",version:1,messageId:id,receiptDigest:receipt.digest,
    payloadDigest:receipt.payloadDigest,originDigest:receipt.originDigest,walletTransfer:null,createdAt:new Date().toISOString()};
  const row={...message,sealedOriginal:original};
  let sends=0,binds=0;
  t.mock.method(globalThis,"fetch",async (input:URL,init:RequestInit)=>{
    const url=new URL(input);
    assert.equal(url.origin,origin);
    assert.equal(new Headers(init.headers).get("cookie"),"receiz_session=chat_only");
    if(url.pathname==="/api/chat/notifications/push"){
      binds++;assert.deepEqual(JSON.parse(String(init.body)),{subscription});return Response.json({ok:true});
    }
    if(url.pathname==="/api/chat/conversations")return Response.json({ok:true,conversation});
    assert.equal(url.pathname,`/api/chat/conversations/${conversation.id}/messages`);
    if(init.method==="POST"){sends++;assert.deepEqual(JSON.parse(String(init.body)),{body:row.body});return Response.json({ok:true,message:row});}
    return Response.json({ok:true,conversation,messages:[row]});
  });
  assert.equal((await POST(req("other.receiz.id"))).status,403);
  const request=req(proof.profileHandle);
  const response=await POST(request);
  assert.equal(response.status,200);
  assert.equal((await response.json()).recipientUserId,viewer!.userId);
  const recipient={handle:peer!.username+".receiz.id",id:peer!.username+".receiz.id"};
  const draft={sender:{handle:proof.profileHandle,id:proof.profileHandle},recipient,body:row.body,clientMessageId:"hello-test"};
  const {POST:postText} = await import("../app/api/wilds/messages/thread/route");
  const post = (actorId:string) => postText(new NextRequest("https://wildz.quest/api/wilds/messages/thread",{
    headers,method:"POST",body:JSON.stringify({action:"send", actorId, peer:recipient, message:draft.body, clientMessageId:draft.clientMessageId})
  }));
  assert.equal((await post("other.receiz.id")).status,401);
  assert.equal(sends,0);
  const [result,duplicate,throughRoute]=await Promise.all([sendWildzChatText(request,draft),sendWildzChatText(request,draft),post(proof.profileHandle)]);
  assert.equal(throughRoute.status,200);
  assert.equal((await throughRoute.json()).publication.mode,"receiz_synced");
  assert.equal(result.message,duplicate.message);
  assert.equal((await sendWildzChatText(request,draft)).message,result.message);
  await assert.rejects(sendWildzChatText(request,{...draft,body:"Altered"}), /idempotency_conflict/);
  assert.equal(result.message.nativeOriginal?.messageId,id);
  assert.deepEqual(await readWildzChatThread(request,conversation.id),recipient);
  await assert.rejects(readWildzChatThread(request,conversation.id,"another_player"));
  assert.equal(sends,1);assert.equal(binds,1);
});

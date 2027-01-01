import "server-only";
import type { NextRequest } from "next/server";
import type { WildsDirectMessage, WildsMessengerParticipant } from "@/features/play/wilds-messenger-core";
import { appendWildsDirectMessage, getWildsConversation } from "@/features/play/wilds-messenger-ledger";
import { canonicalPortableCardJson } from "@/features/play/portable-card";
import { wildsWalletTradeMessageId } from "@/features/play/wallet/wilds-wallet-trade-messaging";
import { wildzMarketOfferMessageId } from "@/features/market/wildz-market-offers";
import { createWildzReceizChatClient, readWildzReceizChatSessionForIdentity } from "./wildz-receiz-chat-session";
import { parseWildzPlayerCoordinate, sameWildzPlayerCoordinate } from "./wildz-player-coordinate";
import { readWildzProofSessionCookie } from "./wildz-proof-session";

const carrierKind = "wildz_trade_message";
const inboxPath = "/api/chat/conversations?appMessage=wildz-trade";
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const digest = /^[a-f0-9]{64}$/;
const sourceKinds = new Set([
  "trade-package", "trade-staged-approval", "trade-staged-progress",
  "trade-bearer-source", "trade-bearer-accepted", "trade-resource-source", "trade-resource-accepted",
  "market-offer", "market-offer-response", "resource-offer",
]);

export const isWildzPrivateTradeMessage = (value: unknown) => {
  const kind = asObject(value)?.kind;
  return typeof kind === "string" && sourceKinds.has(kind);
};

const unavailable = (): never => { throw Error("wildz_private_trade_delivery_pending"); };
function asObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function directThread(value: unknown, viewerId: string, viewerHandle: string, expectedPeer?: string) {
  const thread = asObject(value);
  if (!thread || typeof thread.id !== "string" || !uuid.test(thread.id) || !Array.isArray(thread.members) || thread.members.length !== 2) return unavailable();
  const members = thread.members.map(member => {
    const record = asObject(member);
    const handle = typeof record?.username === "string" ? parseWildzPlayerCoordinate(record.username)?.profileHandle : null;
    if (!handle || typeof record?.userId !== "string" || !uuid.test(record.userId)) return unavailable();
    return { handle, userId: record.userId };
  });
  const viewer = members.find(member => member.userId === viewerId);
  const peer = members.find(member => member.userId !== viewerId);
  if (!viewer || !peer || !sameWildzPlayerCoordinate(viewer.handle, viewerHandle)
    || sameWildzPlayerCoordinate(viewer.handle, peer.handle)
    || (expectedPeer !== undefined && !sameWildzPlayerCoordinate(peer.handle, expectedPeer))) return unavailable();
  return { conversationId: thread.id, viewer, peer };
}

function connection(request: NextRequest) {
  const proof = readWildzProofSessionCookie(request);
  if (proof.authority !== "identity-key") throw Error("receiz_wallet_authority_required");
  const session = readWildzReceizChatSessionForIdentity(request, proof);
  return { session, client: createWildzReceizChatClient(session) };
}

type DirectThread = ReturnType<typeof directThread>;
function messageOriginal(value: unknown, thread: DirectThread) {
  const supplied = asObject(value);
  const original = asObject(supplied?.original);
  const receipt = asObject(supplied?.receipt);
  const carrier = asObject(original?.walletTransfer);
  const sender = [thread.viewer, thread.peer].find(member => member.userId === original?.senderUserId);
  if (!original || original.version !== 1 || original.primitive !== "receiz.chat.message.original.v1"
    || original.conversationId !== thread.conversationId || !sender || original.senderKind !== "user"
    || typeof original.messageId !== "string" || !uuid.test(original.messageId)
    || typeof original.body !== "string" || typeof original.createdAt !== "string" || !Number.isFinite(Date.parse(original.createdAt))
    || receipt?.kind !== "message" || receipt.scopeId !== original.messageId || receipt.receizedBy !== sender.userId
    || typeof original.receiptDigest !== "string" || !digest.test(original.receiptDigest)
    || receipt.digest !== original.receiptDigest || receipt.payloadDigest !== original.payloadDigest || receipt.originDigest !== original.originDigest
    ) return unavailable();
  const recipient = sender === thread.viewer ? thread.peer : thread.viewer;
  return {sender,recipient,carrier,original,body:original.body,createdAt:original.createdAt,
    nativeOriginal:{messageId:original.messageId,receiptDigest:original.receiptDigest}};
}

function readOriginal(value: unknown, thread: DirectThread) {
  const {sender,recipient,carrier,body,createdAt,nativeOriginal} = messageOriginal(value,thread);
  if (carrier?.kind !== carrierKind || typeof carrier.clientMessageId !== "string" || !isWildzPrivateTradeMessage(carrier.context)) return unavailable();
  if (carrier.recipientUserId !== recipient.userId) return unavailable();
  return {
    sender: { id: sender.handle, handle: sender.handle },
    recipient: { id: recipient.handle, handle: recipient.handle },
    body,
    clientMessageId: carrier.clientMessageId,
    context: carrier.context as WildsDirectMessage["context"],
    now: createdAt, nativeOriginal,
    nativeThread: thread,
  };
}

type ConversationConnection = ReturnType<typeof connection>;

async function nativeMessages(port: ConversationConnection, query = "") {
  const value = asObject(await port.client.request(inboxPath + query, { bearerToken: null }));
  if (value?.ok !== true || value.viewerId !== port.session.userId || !Array.isArray(value.results)) return unavailable();
  return {
    results: value.results.map(item => {
      const thread = directThread(asObject(item)?.thread, port.session.userId, port.session.profileHandle);
      return readOriginal(item, thread);
    }),
    cursor: typeof value.nextCursor === "string" ? value.nextCursor : null,
    head: typeof value.headCursor === "string" ? value.headCursor : null,
  };
}

// A restore can be older than the current 40-message / byte-limited inbox.
// Read its private originals independently of the live notification cursor.
// Do not put historical payloads back in the hot conversation list.
export async function readWildzPrivateGiftPage(request: NextRequest) {
  const port = connection(request);
  const {profileHandle:owner,keyId} = port.session;
  const params = request.nextUrl.searchParams;
  const conversationId = params.get("conversationId"), clientMessageId = params.get("clientMessageId");
  if (conversationId || clientMessageId) {
    if (!conversationId || !uuid.test(conversationId) || !clientMessageId ||
      !/^(?:wilds:trade-stage:|trade-bearer-(?:source|accepted):)[A-Za-z0-9:._-]{1,600}$/.test(clientMessageId)) return unavailable();
    const page = await nativeMessages(port,"&"+new URLSearchParams({conversationId,clientMessageId}));
    const match = page.results.find(row=>row.nativeThread.conversationId===conversationId && row.clientMessageId===clientMessageId);
    if (!match || !["trade-staged-approval","trade-bearer-source","trade-bearer-accepted"].includes(match.context?.kind ?? "")) return unavailable();
    const {message} = appendWildsDirectMessage({...match,preview:true});
    return {owner,keyId,message};
  }
  const before = params.get("before");
  if (before && before.length>100) return unavailable();
  const page = await nativeMessages(port,before ? "&before="+encodeURIComponent(before) : "");
  const locations: import("../../features/identity/wildz-private-gift-history").GiftLocation[] = [];
  for (const row of page.results) {
    const context = row.context;
    const address = {conversationId:row.nativeThread.conversationId,clientMessageId:row.clientMessageId};
    const outgoing = sameWildzPlayerCoordinate(row.sender.handle,owner);
    if (context?.kind==="trade-staged-approval" && Array.isArray(context.plan?.legs)) {
      for (const leg of context.plan.legs) {
        if (leg?.kind!=="asset" || leg.request?.asset?.kind!=="creature" || leg.senderHandle!==owner) continue;
        locations.push({...address,role:outgoing?"sender":"recipient",legId:leg.legId,assetId:leg.request.asset.assetId});
      }
    } else if ((context?.kind==="trade-bearer-source" && outgoing) || (context?.kind==="trade-bearer-accepted" && !outgoing)) {
      locations.push({...address,role:outgoing?"source":"accepted",legId:context.legId});
    }
  }
  return {owner,keyId,locations,before:page.cursor};
}

function originalOfferId(context: WildsDirectMessage["context"]) {
  if (context?.kind === "trade-package" && context.stage === "counteroffer" && context.inReplyTo) {
    return wildsWalletTradeMessageId(context.inReplyTo.senderHandle, { kind: "trade-package", stage: "offer", draft: context.inReplyTo.draft });
  }
  if (context?.kind === "market-offer-response") return wildzMarketOfferMessageId({ kind: "market-offer", offer: context.offer });
  return null;
}

function missingOriginal(cause: unknown) {
  return cause instanceof Error && ["wilds_wallet_trade_original_offer_required", "wildz_market_original_offer_required"].includes(cause.message);
}

async function recoverOriginalOffer(port: ConversationConnection, conversationId: string, context: WildsDirectMessage["context"]) {
  const id = originalOfferId(context);
  if (!id) return;
  const query = new URLSearchParams({ conversationId, clientMessageId: id });
  const page = await nativeMessages(port, `&${query}`);
  for (const original of page.results) if (original.clientMessageId === id) appendWildsDirectMessage(original);
}

const observedHead = new Map<string, string>();
const runningInbox = new Map<string, Promise<void>>();

export async function hydrateWildzPrivateTrades(request: NextRequest) {
  let port: ConversationConnection;
  try { port = connection(request); } catch { return; }
  const viewer = JSON.stringify([port.session.origin, port.session.userId, port.session.profileHandle, port.session.keyId]);
  const running = runningInbox.get(viewer);
  if (running) return running;
  const read = async () => {
    const after = observedHead.get(viewer);
    const page = await nativeMessages(port, after ? `&after=${encodeURIComponent(after)}` : "");
    // Native order is ascending for additions and descending on cold reopen.
    const messages = after ? page.results : page.results.reverse();
    for (const message of messages) {
      try {
        appendWildsDirectMessage(message);
      } catch (cause) {
        if (!missingOriginal(cause)) continue;
        await recoverOriginalOffer(port, message.nativeThread.conversationId, message.context);
        try { appendWildsDirectMessage(message); } catch { /* No exact original offer was admitted. */ }
      }
    }
    if (page.head) {
      observedHead.delete(viewer);
      observedHead.set(viewer, page.head);
      if (observedHead.size > 512) observedHead.delete(observedHead.keys().next().value!);
    }
  };
  const operation = read();
  runningInbox.set(viewer, operation);
  try { await operation; }
  finally { runningInbox.delete(viewer); }
}

export async function sendWildzPrivateTrade(request: NextRequest, input: {
  sender: WildsMessengerParticipant;
  recipient: WildsMessengerParticipant;
  clientMessageId: string;
  body: string;
  context: NonNullable<WildsDirectMessage["context"]>;
}) {
  const port = connection(request);
  const recipient = parseWildzPlayerCoordinate(input.recipient.handle);
  if (!recipient || !sameWildzPlayerCoordinate(input.sender.handle, port.session.profileHandle)) return unavailable();
  const originalId = originalOfferId(input.context);
  const inbox = originalId ? await nativeMessages(port).catch(() => null) : null;
  const original = inbox?.results.find(message => message.clientMessageId === originalId
    && sameWildzPlayerCoordinate(message.nativeThread.peer.handle, recipient.profileHandle));
  let thread: DirectThread;
  if (original) {
    appendWildsDirectMessage(original);
    thread = original.nativeThread;
  } else {
    thread = await openDirect(port, recipient);
  }
  const normalized = {
    ...input,
    sender: { id: thread.viewer.handle, handle: thread.viewer.handle },
    recipient: { id: thread.peer.handle, handle: thread.peer.handle },
  };
  const preview = async () => {
    const draft = { ...normalized, preview: true as const };
    try { return appendWildsDirectMessage(draft); }
    catch (cause) {
      if (!missingOriginal(cause)) throw cause;
      await recoverOriginalOffer(port, thread.conversationId, input.context);
      return appendWildsDirectMessage(draft);
    }
  };
  const prepared = await preview();
  const response = await port.client.request(`/api/chat/conversations/${thread.conversationId}/messages?appMessage=wildz-trade`, {
    method: "POST", bearerToken: null, body: {
      body: prepared.message.body,
      appMessage: {
        kind: carrierKind, clientMessageId: normalized.clientMessageId,
        recipientUserId: thread.peer.userId, context: normalized.context,
      },
    },
  });
  const admitted = readOriginal(response, thread);
  if (admitted.sender.id !== normalized.sender.id || admitted.clientMessageId !== normalized.clientMessageId
    || admitted.body !== prepared.message.body
    || canonicalPortableCardJson(admitted.context) !== canonicalPortableCardJson(normalized.context)) return unavailable();
  return appendWildsDirectMessage(admitted);
}


async function openDirect(port: ConversationConnection, recipient: NonNullable<ReturnType<typeof parseWildzPlayerCoordinate>>) {
    const envelope = asObject(await port.client.request("/api/chat/conversations", {
      method: "POST", bearerToken: null, body: { kind: "dm", participantUsernames: [recipient.actorId] },
    }));
    const conversation = asObject(envelope?.conversation);
    if (envelope?.ok !== true || conversation?.kind !== "dm") return unavailable();
    return directThread(conversation, port.session.userId, port.session.profileHandle, recipient.profileHandle);
}

// Ordinary DMs and the existing trade carrier share the same signed session
// and membership check. Only the chat host emits a notification.
function projectText(thread: DirectThread, value: unknown, outgoing?: {body:string; replyToId?:string|null}) {
  const message = asObject(value);
  if (!message || message.walletTransfer || message.senderKind !== "user") return;
  const row = messageOriginal({original:message.sealedOriginal, receipt:message.receipt},thread);
  if (row.original.walletTransfer != null || message.id !== row.nativeOriginal.messageId
    || message.conversationId !== thread.conversationId || message.senderUserId !== row.sender.userId
    || message.body !== row.body || (outgoing && (row.sender !== thread.viewer || outgoing.body !== row.body))) return unavailable();
  return appendWildsDirectMessage({
    sender:{id:row.sender.handle, handle:row.sender.handle}, recipient:{id:row.recipient.handle, handle:row.recipient.handle},
    body:row.body, now:row.createdAt, clientMessageId:"receiz:"+row.nativeOriginal.messageId,
    nativeOriginal:{...row.nativeOriginal,conversationId:thread.conversationId},replyToId:outgoing?.replyToId
  });
}

function chatConnection(request: NextRequest) {
  try { return connection(request); }
  catch { throw Error("wildz_chat_session_required"); }
}

type ChatResult = ReturnType<typeof appendWildsDirectMessage>;
const sending = new Map<string, { body: string; reply: string | null; operation: Promise<ChatResult> }>();
// A local retry correlates to an already admitted Original. Never change
// the native message ID or persist a second copy of its body.
const sentDrafts = new WeakMap<NonNullable<WildsDirectMessage["nativeOriginal"]>, string>();

export async function sendWildzChatText(request: NextRequest, input: Parameters<typeof appendWildsDirectMessage>[0]) {
  const port = chatConnection(request);
  const recipient = parseWildzPlayerCoordinate(input.recipient.handle);
  if (!recipient || input.recipient.id !== recipient.profileHandle || input.sender.id !== port.session.profileHandle) return unavailable();
  const key = JSON.stringify([port.session.userId, recipient.profileHandle, input.clientMessageId]);
  const reply = input.replyToId ?? null;
  const active = sending.get(key);
  if (active) {
    if (input.body !== active.body || reply !== active.reply) throw Error("wilds_message_idempotency_conflict");
    return active.operation;
  }
  const conversation = getWildsConversation(input.sender, input.recipient);
  const previous = conversation.messages.find(message => message.nativeOriginal && sentDrafts.get(message.nativeOriginal) === key);
  if (previous) {
    if (previous.body !== input.body || previous.replyToId !== reply) throw Error("wilds_message_idempotency_conflict");
    return {conversation, message:previous};
  }
  const draft = appendWildsDirectMessage({...input,preview:true}).message;
  const deliver = async () => {
    const thread = await openDirect(port,recipient);
    const value = asObject(await port.client.request(`/api/chat/conversations/${thread.conversationId}/messages`, {
      method:"POST",bearerToken:null,body:{body:draft.body}
    }));
    if (value?.ok !== true) return unavailable();
    const result = projectText(thread,value.message,draft) ?? unavailable();
    sentDrafts.set(result.message.nativeOriginal!, key);
    return result;
  };
  const operation = deliver().finally(() => sending.delete(key));
  sending.set(key, {body:input.body, reply, operation});
  return operation;
}

export async function readWildzChatThread(request:NextRequest, id:string, expectedPeer?:string) {
  if (!uuid.test(id)) return unavailable();
  const port = chatConnection(request);
  const messageId = request.nextUrl.searchParams.get("messageId");
  if (messageId && !uuid.test(messageId)) return unavailable();
  const value = asObject(await port.client.request(`/api/chat/conversations/${id}/messages${messageId ? "?messageId="+messageId : ""}`,{bearerToken:null}));
  if (value?.ok !== true || !Array.isArray(value.messages) || asObject(value.conversation)?.kind !== "dm") return unavailable();
  const thread = directThread(value.conversation,port.session.userId,port.session.profileHandle,expectedPeer);
  if (thread.conversationId !== id) return unavailable();
  for (const item of value.messages) {
    try { projectText(thread,item); } catch { /* A non-text or unavailable Original cannot replace existing history. */ }
  }
  return {id:thread.peer.handle,handle:thread.peer.handle};
}

export async function hydrateWildzChatPreviews(request:NextRequest) {
  const port = chatConnection(request);
  const value=asObject(await port.client.request("/api/chat/conversations",{bearerToken:null}));
  if (value?.ok !== true || !Array.isArray(value.conversations)) return;
  for (const item of value.conversations) {
    const row=asObject(item);
    if (row?.kind !== "dm" || !row.previewMessage || row.emailChannel) continue;
    try {
      projectText(directThread(row,port.session.userId,port.session.profileHandle),row.previewMessage);
    } catch { /* Unsupported rooms and missing Originals never become Wildz text. */ }
  }
}

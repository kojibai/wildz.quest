import type {WildzMarketOfferMessage} from '../market/wildz-market-offers';
import type { WildsWalletResourceSourceMessageV128 } from "./wallet/wilds-wallet-resource-source-messaging-v128";
import type { WildsResourceOfferMessage } from './wilds-resource-messaging';
import type { WildsWalletTradeMessage } from "./wallet/wilds-wallet-trade-messaging";
import type { WildsWalletStagedTradeMessage } from "./wallet/wilds-wallet-staged-trade-types";
import type { WildsWalletBearerGiftMessage } from "./wallet/wilds-wallet-bearer-gift-messaging";
import { canonicalPortableCardJson, sha256PortableBasis } from "./portable-card";
import type { PortableCardAsset } from "./portable-card";
import type { WildsCardTransferOffer } from "@/lib/receiz/wilds-card-transfer";
import type { WildsPortableClaimKind } from "./wilds-portable-claim";

export const WILDS_DIRECT_MESSAGE_MAX_LENGTH = 2_000;
export const WILDS_DIRECT_MESSAGE_PAGE_SIZE = 60;
export const WILDS_DIRECT_MESSAGE_REACTIONS = ["❤️", "✨", "😂", "🔥", "👍", "🙏"] as const;

export type WildsMessengerParticipant = {
  id: string;
  handle: string;
};

export type WildsDirectMessageReaction = {
  emoji: string;
  actorIds: string[];
};

export type WildsDirectMessage = {
  schema: "receiz.wilds_direct_message.v1";
  id: string;
  clientMessageId: string;
  conversationId: string;
  senderId: string;
  senderHandle: string;
  recipientId: string;
  recipientHandle: string;
  body: string;
  createdAt: string;
  editedAt: string | null;
  deletedAt: string | null;
  replyToId: string | null;
  reactions: WildsDirectMessageReaction[];
  nativeOriginal?: { messageId: string; receiptDigest: string; conversationId?:string };
  context?: WildzMarketOfferMessage | WildsWalletResourceSourceMessageV128 | WildsResourceOfferMessage | WildsWalletTradeMessage | WildsWalletStagedTradeMessage | WildsWalletBearerGiftMessage | {
    kind: "group-invite";
    roomId: string;
    roomName: string;
  } | {
    kind: "phi-transfer";
    amountPhiMicro: string;
    rail: "settlement";
    status: "committed";
    transferReference: string;
  } | {
    kind: "card-offer";
    offer: WildsCardTransferOffer;
    claimId?: string;
    claimProof?: string;
  } | {
    kind: "card-transfer";
    card: PortableCardAsset;
    subjectId: string;
    transferId: string;
    receiptId: string;
    sourceHandle: string;
    targetHandle: string;
    priorOwnerReceizId: string;
    nextOwnerReceizId: string;
    priorOwnershipHead?: string;
    nextOwnershipHead?: string;
    status: "claimed";
  } | {
    kind: "portable-claim";
    claimId: string;
    claimKind: WildsPortableClaimKind;
    title: string;
    status: "committed";
    executionId: string;
  };
  authority: {
    source: "receiz-id-proof-object";
    projection: "sync-only";
  };
};

export type WildsGroupMessage = {
  id: string;
  clientMessageId: string;
  senderId: string;
  senderHandle: string;
  body: string;
  createdAt: string;
};

export type WildsGroupRoom = {
  schema: "receiz.wilds_group_room.v1";
  id: string;
  name: string;
  owner: WildsMessengerParticipant;
  members: WildsMessengerParticipant[];
  revision: number;
  messages: WildsGroupMessage[];
  createdAt: string;
  updatedAt: string;
};

export function normalizeWildsGroupRoomName(value: string) {
  const name = value.replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim();
  if (!name || name.length > 48) throw new Error("wilds_group_room_name_invalid");
  return name;
}

export function wildsGroupRoomId(ownerId: string, clientRoomId: string) {
  if (!ownerId.trim() || !clientRoomId.trim()) throw new Error("wilds_group_room_id_invalid");
  return `group-room:${sha256PortableBasis(canonicalPortableCardJson({ ownerId: ownerId.trim(), clientRoomId: clientRoomId.trim() })).slice(7, 39)}`;
}

export type WildsConversation = {
  schema: "receiz.wilds_conversation.v1";
  id: string;
  revision: number;
  participants: [WildsMessengerParticipant, WildsMessengerParticipant];
  messages: WildsDirectMessage[];
  readThrough: Record<string, string>;
  createdAt: string;
  updatedAt: string;
};

export type WildsConversationSummary = {
  id: string;
  peer: WildsMessengerParticipant;
  latestMessage: WildsDirectMessage | null;
  unreadCount: number;
  updatedAt: string;
};

function laterIso(left?: string, right?: string) {
  if (!left) return right;
  if (!right) return left;
  return Date.parse(left) >= Date.parse(right) ? left : right;
}

function earlierIso(left: string, right: string) {
  return Date.parse(left) <= Date.parse(right) ? left : right;
}

// Ordinary conversation can roll out of the reading window. A gift, reply to
// an offer, or retained original is still needed to interpret later messages.
export function retainWildsMessages(messages:WildsDirectMessage[],count:number){
  const start=messages.length-count;
  if(start<=0)return messages;
  return messages.filter((message,index)=>index>=start || message.nativeOriginal ||
    (message.context && message.context.kind!=="group-invite"));
}

// These are JSON projections. A matching revision or message ID alone
// misses updates such as reactions, read positions and restored Originals.
function sameProjection(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((v,i) => sameProjection(v,b[i]));
  if (Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(key =>
    Object.prototype.hasOwnProperty.call(b, key) && sameProjection((a as Record<string,unknown>)[key], (b as Record<string,unknown>)[key]));
}

export function mergeWildsConversations(left: WildsConversation, right: WildsConversation): WildsConversation {
  if (left.id !== right.id) throw new Error("wilds_conversation_mismatch");
  if (left.revision === right.revision && sameProjection(left, right)) return left;
  const byId = new Map<string, WildsDirectMessage>();
  const revisionAt=(value:WildsDirectMessage)=>Math.max(Date.parse(value.createdAt),Date.parse(value.editedAt??value.createdAt),Date.parse(value.deletedAt??value.createdAt));
  for (const message of [...left.messages, ...right.messages]) {
    const current = byId.get(message.id);
    if (!current || (message.nativeOriginal && !current.nativeOriginal)
      || (Boolean(message.nativeOriginal) === Boolean(current.nativeOriginal) && revisionAt(message) >= revisionAt(current))) {
      byId.set(message.id, message);
    }
  }
  const readThrough: Record<string, string> = {};
  for (const actorId of new Set([...Object.keys(left.readThrough), ...Object.keys(right.readThrough)])) {
    const value = laterIso(left.readThrough[actorId], right.readThrough[actorId]);
    if (value) readThrough[actorId] = value;
  }
  const newest = left.revision >= right.revision ? left : right;
  const merged = {
    ...newest,
    revision: Math.max(left.revision, right.revision),
    messages: retainWildsMessages([...byId.values()].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)),1_000),
    readThrough,
    createdAt: earlierIso(left.createdAt, right.createdAt),
    updatedAt: laterIso(left.updatedAt, right.updatedAt)!
  };
  return sameProjection(left,merged) ? left : merged;
}

/** An inbox is a retrieval window, not a replacement for admitted history.
 * Explicit message edits/deletions merge through their original source. */
export function mergeWildsConversationHistory(current:readonly WildsConversation[],incoming:readonly WildsConversation[]):WildsConversation[]{
  const byId=new Map(current.map(conversation=>[conversation.id,conversation]));
  for(const conversation of incoming){
    const prior=byId.get(conversation.id);
    byId.set(conversation.id,prior?mergeWildsConversations(prior,conversation):conversation);
  }
  return [...byId.values()];
}

export function mergeWildsGroupRooms(left: WildsGroupRoom, right: WildsGroupRoom): WildsGroupRoom {
  if (left.id !== right.id) throw new Error("wilds_group_room_mismatch");
  const members = new Map([...left.members, ...right.members].map((member) => [member.id, member]));
  const messages = new Map([...left.messages, ...right.messages].map((message) => [message.id, message]));
  const newest = left.revision >= right.revision ? left : right;
  return {
    ...newest,
    revision: Math.max(left.revision, right.revision),
    members: [...members.values()].sort((a, b) => a.id.localeCompare(b.id)),
    messages: [...messages.values()].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)).slice(-1_000),
    createdAt: earlierIso(left.createdAt, right.createdAt),
    updatedAt: laterIso(left.updatedAt, right.updatedAt)!
  };
}

export function normalizeWildsMessengerParticipant(input: WildsMessengerParticipant) {
  const id = input.id.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  const handle = input.handle.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  if (!id || id.length > 240) throw new Error("wilds_message_participant_invalid");
  if (!handle || handle.length > 80) throw new Error("wilds_message_handle_invalid");
  return { id, handle };
}

export function sanitizeWildsDirectMessage(input: string) {
  const body = input
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
  if (!body) throw new Error("wilds_message_empty");
  if (body.length > WILDS_DIRECT_MESSAGE_MAX_LENGTH) throw new Error("wilds_message_too_long");
  return body;
}

export function wildsConversationId(leftId: string, rightId: string) {
  const participants = [leftId.trim(), rightId.trim()].sort();
  if (!participants[0] || !participants[1] || participants[0] === participants[1]) {
    throw new Error("wilds_message_participants_invalid");
  }
  return `conversation:${sha256PortableBasis(canonicalPortableCardJson({ participants })).slice(7, 39)}`;
}

export function wildsDirectMessageId(input: {
  conversationId: string;
  senderId: string;
  recipientId: string;
  clientMessageId: string;
}) {
  return `direct-message:${sha256PortableBasis(canonicalPortableCardJson(input)).slice(7, 39)}`;
}

export function wildsConversationSummary(conversation: WildsConversation, actorId: string): WildsConversationSummary {
  const peer = conversation.participants.find((participant) => participant.id !== actorId);
  if (!peer) throw new Error("wilds_message_participant_required");
  const readAt = Date.parse(conversation.readThrough[actorId] ?? "1970-01-01T00:00:00.000Z");
  return {
    id: conversation.id,
    peer,
    latestMessage: conversation.messages.at(-1) ?? null,
    unreadCount: conversation.messages.filter((message) => (
      message.recipientId === actorId && !message.deletedAt && Date.parse(message.createdAt) > readAt
    )).length,
    updatedAt: conversation.updatedAt
  };
}

export function wildsMessageDeliveryState(
  message: WildsDirectMessage,
  conversation: WildsConversation,
  actorId: string
): "sending" | "sent" | "read" {
  if (message.senderId !== actorId) return "sent";
  const recipientReadAt = Date.parse(conversation.readThrough[message.recipientId] ?? "1970-01-01T00:00:00.000Z");
  return recipientReadAt >= Date.parse(message.createdAt) ? "read" : "sent";
}

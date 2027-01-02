"use client";

import {admitWildzMarketOfferMessage,wildzMarketOfferMessageId,type WildzMarketOfferMessage} from '../market/wildz-market-offers';
import { admitWildsWalletResourceSourceMessageV128, wildsWalletResourceSourceMessageIdV128, type WildsWalletResourceSourceMessageV128 } from "./wallet/wilds-wallet-resource-source-messaging-v128";

import {defaultContinuityDatabase as messageCache} from "../../lib/receiz/wildz-active-identity";
import { clearMessagePushOwner, registerMessagePush, supportsMessagePush, readMessagePushConfig, type MessagePushConfig, WILDZ_MESSAGE_PUSH } from "@/features/pwa/message-push-client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  wildsConversationId,
  wildsDirectMessageId,
  wildsConversationSummary,
  retainWildsMessages, mergeWildsConversations,
  mergeWildsConversationHistory,
  mergeWildsGroupRooms,
  type WildsConversation,
  type WildsConversationSummary,
  type WildsDirectMessage,
  type WildsGroupRoom,
  type WildsMessengerParticipant
} from "./wilds-messenger-core";
import type { PortableCardAsset } from "./portable-card";
import type {
  WildsCardTransferAdmission,
  WildsCardTransferOffer
} from "@/lib/receiz/wilds-card-transfer";
import { resourceOfferMessage } from './wilds-resource-messaging';
import { formatWildsPhiExact } from "./wallet/wilds-wallet-format";
import { assertWildsPrivateMessagePublished, createWildsInboxReader, retryWildsWalletMessageAfterAuthorityRefusal, wildsMessageRequestFailure } from "./wilds-messenger-delivery";
import { validateWildsWalletTradeMessage, wildsWalletTradeMessageId, type WildsWalletTradeMessage } from "./wallet/wilds-wallet-trade-messaging";
import { admitWildsWalletStagedTradeMessage, wildsWalletStagedTradeMessageId } from "./wallet/wilds-wallet-staged-trade-messaging";
import type { WildsWalletStagedTradeMessage } from "./wallet/wilds-wallet-staged-trade-types";
import {admitWildsWalletBearerGiftMessage,wildsWalletBearerGiftMessageId,type WildsWalletBearerGiftMessage} from './wallet/wilds-wallet-bearer-gift-messaging';

type MessengerCache = {
  peers: WildsMessengerParticipant[];
  conversations: WildsConversation[];
  rooms: WildsGroupRoom[];
};

type PendingMessage = {
  message: WildsDirectMessage;
  state: "sending" | "failed";
};

function messengerStorageKey(actorId: string) {
  return `receiz:wilds:messenger:v1:${actorId}`;
}

function readCache(actorId: string): MessengerCache {
  if (!actorId) return { peers: [], conversations: [], rooms: [] };
  try {
    const parsed = JSON.parse(window.localStorage.getItem(messengerStorageKey(actorId)) ?? "null") as MessengerCache | null;
    return parsed && Array.isArray(parsed.peers) && Array.isArray(parsed.conversations) ? { ...parsed, rooms: Array.isArray(parsed.rooms) ? parsed.rooms : [] } : { peers: [], conversations: [], rooms: [] };
  } catch {
    return { peers: [], conversations: [], rooms: [] };
  }
}

function writeCache(actorId: string, peers: WildsMessengerParticipant[], conversations: WildsConversation[], rooms: WildsGroupRoom[]) {
  if (!actorId) return;
  try {
    window.localStorage.setItem(messengerStorageKey(actorId), JSON.stringify({
      peers: peers.slice(0, 80),
      conversations: conversations.slice(-80).map((conversation) => ({ ...conversation,
        messages: conversation.messages.slice(-120).filter(message=>!message.context && !message.nativeOriginal) })),
      rooms: rooms.slice(0, 40).map((room) => ({ ...room, messages: room.messages.slice(-120) }))
    }));
  } catch {
    // The source proof and Receiz sync remain authoritative if the cache is full.
  }
}

async function messengerRequest<T>(url: string, init?: RequestInit) {
  const response = await fetch(url, init);
  const result = await response.json().catch(() => null) as (T & { error?: string }) | null;
  if (!response.ok || !result) throw wildsMessageRequestFailure(result);
  return result;
}

function mergePeers(...lists: readonly (readonly WildsMessengerParticipant[])[]) {
  const byId = new Map<string, WildsMessengerParticipant>();
  for (const list of lists) for (const peer of list) if (peer.id && peer.handle) byId.set(peer.id, peer);
  return [...byId.values()];
}

function admitConversationState(current: WildsConversation[], incoming: WildsConversation) {
  const existing = current.find((conversation) => conversation.id === incoming.id);
  const admitted = existing ? mergeWildsConversations(existing, incoming) : incoming;
  return admitted === existing ? current : [...current.filter((conversation) => conversation.id !== incoming.id), admitted];
}

function admitRoomState(current: WildsGroupRoom[], incoming: WildsGroupRoom) {
  const existing = current.find((room) => room.id === incoming.id);
  const admitted = existing ? mergeWildsGroupRooms(existing, incoming) : incoming;
  return [admitted, ...current.filter((room) => room.id !== incoming.id)];
}

export function useWildsMessenger(input: {
  guestId: string;
  selfId: string;
  selfHandle: string;
  reconnectChat?: () => Promise<boolean>;
  authorizeWalletRead?: () => Promise<boolean>;
  inboxEnabled?: boolean;
  livePeers: readonly WildsMessengerParticipant[];
}) {
  const [messageAlert, setMessageAlert] = useState<{ peer: WildsMessengerParticipant; body: string } | null>(null);
  const [notificationSupport, setNotificationSupport] = useState(false);
  const [pushConfig, setPushConfig] = useState<MessagePushConfig | null>(null);
  const [pushOwner, setPushOwner] = useState<string | null>(null);
  const pushBinding = useRef({ pending: false, registered: false });
  const [checkingPush, setCheckingPush] = useState(false);
  const [pushPermission, setPushPermission] = useState<NotificationPermission>("default");
  const [notificationError, setNotificationError] = useState("");
  const [enablingNotifications, setEnablingNotifications] = useState(false);
  const inboxReadyRef = useRef(false);
  const notifiedIdsRef = useRef(new Set<string>());
  const [open, setOpen] = useState(false);
  const [selectedPeer, setSelectedPeer] = useState<WildsMessengerParticipant | null>(null);
  const [peers, setPeers] = useState<WildsMessengerParticipant[]>([]);
  const [conversations, setConversations] = useState<WildsConversation[]>([]);
  const [rooms, setRooms] = useState<WildsGroupRoom[]>([]);
  const [selectedRoom, setSelectedRoom] = useState<WildsGroupRoom | null>(null);
  const [pending, setPending] = useState<PendingMessage[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState("");
  const hydratedActorRef = useRef("");
  const [cacheActor, setCacheActor] = useState("");
  const inboxEnabled = Boolean(input.selfId) && input.inboxEnabled !== false;
  const conversationsRef = useRef<WildsConversation[]>([]);
  const roomsRef = useRef<WildsGroupRoom[]>([]);
  const sendingClientIdsRef = useRef(new Set<string>());
  const publishedCardOffersRef = useRef(new Set<string>());
  const conversationListenersRef=useRef(new Set<(value:readonly WildsConversation[])=>void>());

  useEffect(() => {
    const admitted=conversations.filter(thread=>thread.participants.some(participant=>participant.id===input.selfId));
    conversationsRef.current = admitted.length === conversations.length ? conversations : admitted;
    for(const listener of conversationListenersRef.current)listener(admitted);
  }, [conversations,input.selfId]);
  useEffect(() => { roomsRef.current = rooms; }, [rooms]);

  useEffect(() => {
    if (hydratedActorRef.current === input.selfId) return;
    hydratedActorRef.current = input.selfId;
    inboxReadyRef.current = false;
    notifiedIdsRef.current.clear();
    publishedCardOffersRef.current.clear();
    setMessageAlert(null);
    const cache = readCache(input.selfId);
    conversationsRef.current=cache.conversations.filter(thread=>thread.participants.some(participant=>participant.id===input.selfId));
    setCacheActor(input.selfId);
    setPeers(cache.peers);
    setConversations(conversationsRef.current);
    const actor=input.selfId;
    if(actor)void messageCache.read<WildsConversation[]>("meta",messengerStorageKey(actor)).then(held=>{
      if(hydratedActorRef.current!==actor || !held?.length)return;
      const own=held.filter(thread=>thread.participants.some(p=>p.id===actor));
      setConversations(current=>hydratedActorRef.current===actor ? mergeWildsConversationHistory(own,current) : current);
    }).catch(()=>{});
    setRooms(cache.rooms);
  }, [input.selfId]);

  // Keep the admitted context on disk, away from synchronous Web Storage.
  // Merge within the transaction so a second tab cannot discard an offer.
  useEffect(()=>{
    const actor=input.selfId;
    if(!actor || cacheActor!==actor || !conversations.length)return;
    const held=conversations.filter(thread=>thread.participants.some(p=>p.id===actor) &&
      thread.messages.some(message=>message.context || message.nativeOriginal))
      .map(thread=>({...thread,messages:retainWildsMessages(thread.messages,120)}));
    if(!held.length)return;
    const key=messengerStorageKey(actor);
    void messageCache.transaction(["meta"],"readwrite",async tx=>{
      const prior=await tx.get<WildsConversation[]>("meta",key) ?? [];
      const next=mergeWildsConversationHistory(prior,held);
      await tx.put("meta",next.map(thread=>({...thread,messages:retainWildsMessages(thread.messages,120)})),key);
    }).catch(()=>{ /* The source inbox can still recover the exact exchange. */ });
  },[cacheActor,conversations,input.selfId]);

  // Movement and new timestamps are not contact changes. Reusing the list also
  // keeps the archive effect from serializing every chat on each walking packet.
  const contacts = useMemo(() => {
    let last: WildsMessengerParticipant[] = [];
    return (live: readonly WildsMessengerParticipant[]) => {
      const next = mergePeers(peers, live);
      if (next.length !== last.length || next.some((peer,i) => peer.id !== last[i]?.id || peer.handle !== last[i]?.handle)) last=next;
      return last;
    };
  },[peers]);
  const allPeers = useMemo(() => contacts(input.livePeers), [contacts,input.livePeers]);
  const allPeersRef = useRef(allPeers);
  allPeersRef.current = allPeers;

  useEffect(() => {
    // Do not write the previous render's state over a newly opened archive.
    if (cacheActor === input.selfId) writeCache(input.selfId, allPeers, conversations, rooms);
  }, [allPeers, cacheActor, conversations, input.selfId, rooms]);

  const refreshRooms = useCallback(async (roomIds?: readonly string[]) => {
    if (!inboxEnabled || document.visibilityState === "hidden" || navigator.onLine === false) return;
    const inviteIds = conversationsRef.current.flatMap((conversation) => conversation.messages.flatMap((message) => message.context?.kind === "group-invite" ? [message.context.roomId] : []));
    const ids = [...new Set([...(roomIds ?? roomsRef.current.map((room) => room.id)), ...inviteIds])].slice(0, 40);
    if (!ids.length) return;
    try {
      const params = new URLSearchParams({ guestId: input.guestId, ids: ids.join(",") });
      const result = await messengerRequest<{ rooms: WildsGroupRoom[] }>(`/api/wilds/messages/rooms?${params.toString()}`, { cache: "no-store" });
      if (hydratedActorRef.current !== input.selfId) return;
      if (!result.rooms.length) return;
      setRooms((current) => {
        const byId = new Map(current.map((room) => [room.id, room]));
        for (const room of result.rooms) {
          const existing = byId.get(room.id);
          byId.set(room.id, existing ? mergeWildsGroupRooms(existing, room) : room);
        }
        const next = [...byId.values()].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
        return next.length === current.length && next.every((room, index) => room.id === current[index]?.id && room.revision === current[index]?.revision) ? current : next;
      });
      setSelectedRoom((current) => {
        if (!current) return null;
        const next = result.rooms.find((room) => room.id === current.id);
        return next ? mergeWildsGroupRooms(current, next) : current;
      });
    } catch { /* cached rooms remain available */ }
  }, [inboxEnabled, input.guestId, input.selfId]);

  const rememberPeer = useCallback((peer: WildsMessengerParticipant) => {
    setPeers((current) => current.some((item) => item.id === peer.id && item.handle === peer.handle)
      ? current : mergePeers(current, [peer]));
  }, []);

  const { reconnectChat, selfId } = input;
  const chatThread = useCallback(async (url: string, init: RequestInit) => {
    const read = () => messengerRequest<{conversation: WildsConversation}>(url,init);
    try { return await read(); }
    catch (error) {
      // This response is produced before opening a conversation or posting.
      // Never retry an ambiguous write, including lost network responses.
      if (!(error instanceof Error) || error.message !== "wildz_chat_session_required"
        || hydratedActorRef.current !== selfId || !await reconnectChat?.() || hydratedActorRef.current !== selfId) throw error;
      return read();
    }
  }, [reconnectChat, selfId]);

  const refreshThread = useCallback(async (peer: WildsMessengerParticipant, quiet = false) => {
    if (!inboxEnabled) return null;
    if (!quiet) setSyncing(true);
    try {
      const params = new URLSearchParams({ guestId: input.guestId, peerId: peer.id, peerHandle: peer.handle });
      const held = conversationsRef.current.find(row=>row.id===wildsConversationId(input.selfId, peer.id));
      const native = held?.messages.find(message=>message.nativeOriginal?.conversationId)?.nativeOriginal;
      if (native?.conversationId) params.set("conversationId",native.conversationId);
      const result = await chatThread(`/api/wilds/messages/thread?${params.toString()}`, { cache: "no-store" });
      if (hydratedActorRef.current !== input.selfId) return null;
      setConversations((current) => admitConversationState(current, result.conversation));
      setPending((current) => current.length ? current.filter((item) => !result.conversation.messages.some((message) => message.clientMessageId === item.message.clientMessageId)) : current);
      setError("");
      return result.conversation;
    } catch (cause) {
      if (!quiet) setError(cause instanceof Error ? cause.message : "Messages could not sync");
      return null;
    } finally {
      if (!quiet) setSyncing(false);
    }
  }, [chatThread, inboxEnabled, input.guestId, input.selfId]);

  const openRef = useRef(open);
  openRef.current = open;
  const readInbox = useMemo(() => createWildsInboxReader(async (query) => {
    const result = await messengerRequest<{ summaries: WildsConversationSummary[]; conversations: WildsConversation[] }>(
      query ? `/api/wilds/messages/inbox?${query}` : "/api/wilds/messages/inbox", { cache: "no-store" });
    if (hydratedActorRef.current !== input.selfId) return;
    // Another tab can change the cookie during a poll. Never mix its threads
    // into this actor's notifications, trade history or local archive.
    if (result.conversations.some(thread => !thread.participants.some(peer => peer.id === input.selfId))) return;
    for (const summary of result.summaries) rememberPeer(summary.peer);
    const previous = conversationsRef.current;
    // An empty inbox delta still completes the poll and refreshes group rooms.
    if (!result.conversations.length) {
      inboxReadyRef.current = true;
      void refreshRooms();
      setError("");
      return previous;
    }
    const next = mergeWildsConversationHistory(previous, result.conversations);
    const changed = next.filter((thread,i) => thread !== previous[i]);
    const known = new Set(previous.flatMap((thread,i) => thread === next[i] ? [] : thread.messages.map(message => message.id)));
    const incoming = changed.flatMap((thread) => thread.messages.filter((message) =>
      message.recipientId === input.selfId && !message.deletedAt && !known.has(message.id)
      && !notifiedIdsRef.current.has(message.id)
      && Date.parse(message.createdAt) > Date.parse(thread.readThrough[input.selfId] ?? "1970-01-01")));
    for (const message of incoming) notifiedIdsRef.current.add(message.id);
    if (inboxReadyRef.current && incoming.length) {
      const latest = incoming.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)).at(-1)!;
      setMessageAlert({ peer: { id: latest.senderId, handle: latest.senderHandle }, body: latest.body });
    }
    inboxReadyRef.current = true;
    if (changed.length) conversationsRef.current = next;
    setConversations(current => {
      // React can batch a send/thread admission before this update commits.
      // Merge into that actual state, not the ref snapshot at request return.
      const admitted = current === previous ? next : mergeWildsConversationHistory(current, result.conversations);
      const unchanged = admitted.length === current.length && admitted.every((thread, index) =>
        thread === current[index]);
      return unchanged ? current : admitted;
    });
    void refreshRooms();
    setError("");
    return next;
  }), [input.selfId, refreshRooms, rememberPeer]);

  const refreshInbox = useCallback(async (quiet = false, includeChat = false) => {
    if (!input.selfId || document.visibilityState === "hidden") return;
    if (input.inboxEnabled === false || navigator.onLine === false) return;
    if (!quiet) setSyncing(true);
    try {
      const params = new URLSearchParams();
      if (input.guestId) params.set("guestId", input.guestId);
      if (includeChat || openRef.current || !inboxReadyRef.current || !pushBinding.current.registered) params.set("chat","1");
      // The inbox route accepts at most 80 explicit peers.
      const peers = allPeersRef.current.slice(0, 80);
      if (peers.length) params.set("peers", peers.map((peer) => encodeURIComponent(JSON.stringify(peer))).join("|"));
      return await readInbox(params.toString());
    } catch (cause) {
      if (!quiet) setError(cause instanceof Error ? cause.message : "Inbox could not sync");
    } finally {
      if (!quiet) setSyncing(false);
    }
  }, [input.selfId, input.inboxEnabled, input.guestId, readInbox]);

  // Opening refreshes explicitly. Closing only changes the next poll time.
  // Neither transition should replace a running read or lose a queued push.
  const rescheduleInbox = useRef<((open:boolean) => void) | null>(null);
  useEffect(() => { rescheduleInbox.current?.(open); }, [open]);
  useEffect(() => {
    if (!inboxEnabled || cacheActor !== input.selfId) return;
    let stopped = false;
    let timer: number | null = null;
    let running = false;
    let pendingPush = false;
    const schedule = (open:boolean) => {
      if (stopped || running) return;
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(tick, open ? 4_000 : 15_000);
    };
    const tick = async (fromPush = false) => {
      if (stopped) return;
      pendingPush ||= fromPush;
      if (running || document.hidden) return;
      if (timer !== null) window.clearTimeout(timer);
      running = true;
      const refreshChat = pendingPush;
      pendingPush = false;
      try { await refreshInbox(true,refreshChat); } finally { running = false; }
      if (pendingPush) { void tick(); return; }
      schedule(openRef.current);
    };
    const wake = () => { if (document.visibilityState === "visible") void tick(); };
    const push = (event: MessageEvent) => { if (event.data?.type === WILDZ_MESSAGE_PUSH && event.data.recipientId === input.selfId) void tick(true); };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    navigator.serviceWorker?.addEventListener("message", push);
    rescheduleInbox.current = schedule;
    void tick();
    return () => {
      stopped = true;
      rescheduleInbox.current = null;
      if (timer !== null) window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
      navigator.serviceWorker?.removeEventListener("message", push);
    };
  }, [cacheActor, inboxEnabled, input.selfId, refreshInbox]);

  useEffect(() => {
    if (!messageAlert) return;
    const timer = window.setTimeout(() => setMessageAlert(null), 7000);
    return () => window.clearTimeout(timer);
  }, [messageAlert]);

  const retryPush = useRef<() => void>(() => {});
  const pushSession = useCallback((binding: typeof pushBinding.current) => ({
    actorId:input.selfId, current:() => binding === pushBinding.current, reconnect:input.reconnectChat
  }), [input.selfId, input.reconnectChat]);
  const notificationsEnabled = inboxEnabled && pushOwner === input.selfId;
  const enableNotifications = useCallback(async () => {
    const binding = pushBinding.current;
    if (binding.pending || checkingPush || enablingNotifications || !inboxEnabled) return;
    binding.pending = true;
    setEnablingNotifications(true);
    setNotificationError("");
    try {
      await registerMessagePush(true, pushConfig ?? undefined, pushSession(binding));
      if (binding === pushBinding.current) {
        binding.registered = true;
        setPushOwner(input.selfId);
      }
    } catch (cause) {
      if (binding === pushBinding.current) setNotificationError(cause instanceof Error ? cause.message : "Could not enable notifications.");
    } finally {
      binding.pending = false;
      if (binding === pushBinding.current) {
        if (supportsMessagePush()) setPushPermission(Notification.permission);
        setEnablingNotifications(false);
      }
    }
  }, [pushSession, pushConfig, checkingPush, enablingNotifications, inboxEnabled, input.selfId]);

  useEffect(() => {
    const binding = { pending: false, registered: false };
    retryPush.current = () => {};
    pushBinding.current = binding;
    setCheckingPush(false);
    setEnablingNotifications(false);
    setPushOwner(null);
    setPushConfig(null);
    setNotificationError("");
    const supported = supportsMessagePush();
    setNotificationSupport(supported);
    if (!inboxEnabled || input.selfId.startsWith("guest:") || !supported) {
      if (supported && input.selfId.startsWith("guest:")) void clearMessagePushOwner().catch(() => {});
      return;
    }
    let cancelled = false;
    let ready = false;
    // A worker replacement can happen without a reload. Rebind the same
    // browser subscription, silently, even when the inbox is closed.
    const restore = async (force = false) => {
      if (cancelled || binding.pending) return;
      const current = Notification.permission;
      if (!force && (current === "granted" ? binding.registered : !binding.registered && ready)) return;
      ready = false;
      setPushPermission(current);
      if (current !== "granted") {
        binding.registered = false;
        setPushOwner(null);
      }
      binding.pending = true;
      setCheckingPush(true);
      try {
        const config = await readMessagePushConfig();
        if (cancelled) return;
        ready = config.configured;
        setPushConfig(config);
        setNotificationError("");
        if (!config.configured || Notification.permission !== "granted") {
          binding.registered = false;
          setPushOwner(null);
          return;
        }
        await registerMessagePush(false, config, pushSession(binding));
        if (!cancelled) {
          binding.registered = true;
          setPushOwner(input.selfId);
        }
      } catch (cause) {
        ready = false;
        binding.registered = false;
        if (!cancelled) {
          setPushOwner(null);
          setNotificationError(cause instanceof Error ? cause.message : "Message notifications are temporarily unavailable.");
        }
      } finally {
        binding.pending = false;
        if (!cancelled) setCheckingPush(false);
      }
    };
    const wake = () => { if (!document.hidden && (Notification.permission === "granted" || binding.registered || ready)) void restore(); };
    const replaced = () => { if (Notification.permission === "granted") void restore(true); };
    retryPush.current = () => { void restore(); };
    if (Notification.permission === "granted") {
      void clearMessagePushOwner(input.selfId).catch(() => {}).then(() => { if (!cancelled) void restore(); });
    }
    else setPushPermission(Notification.permission);
    window.addEventListener("online", wake);
    navigator.serviceWorker.addEventListener("controllerchange", replaced);
    document.addEventListener("visibilitychange", wake);
    return () => {
      cancelled = true;
      if (pushBinding.current === binding) pushBinding.current = {pending:false,registered:false};
      window.removeEventListener("online", wake);
      navigator.serviceWorker.removeEventListener("controllerchange", replaced);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [inboxEnabled, input.selfId, pushSession]);

  const conversation = selectedPeer
    ? conversations.find((item) => item.id === wildsConversationId(input.selfId, selectedPeer.id)) ?? null
    : null;
  const summaries = useMemo(() => conversations.map((item) => wildsConversationSummary(item, input.selfId))
    .sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt)), [conversations, input.selfId]);
  const unreadCount = summaries.reduce((total, summary) => total + summary.unreadCount, 0);

  const selectConversation = useCallback((peer: WildsMessengerParticipant | null) => {
    setSelectedRoom(null);
    setSelectedPeer(peer);
    if (peer) { rememberPeer(peer); void refreshThread(peer); }
  }, [refreshThread, rememberPeer]);

  const openMessenger = useCallback((peer?: WildsMessengerParticipant) => {
    setMessageAlert(null);
    setOpen(true);
    if (peer) selectConversation(peer);
    // This event fires before React commits the open state.
    else void refreshInbox(false, true);
  }, [refreshInbox, selectConversation]);

  useEffect(() => {
    if (!inboxEnabled || !input.selfId || input.selfId.startsWith("guest:")) return;
    let cancelled = false;
    const handleOpen = (data: { type?: string; recipientId?: string; peer?: WildsMessengerParticipant; conversationId?:string; messageId?:string }) => {
      if (data.type !== "wildz-message-open" || data.recipientId !== input.selfId) return;
      if (!data.conversationId) return openMessenger(data.peer);
      setMessageAlert(null);
      setOpen(true);
      setSelectedRoom(null);
      setSelectedPeer(null);
      const params = new URLSearchParams({conversationId:data.conversationId});
      if (data.messageId) params.set("messageId",data.messageId);
      void chatThread(`/api/wilds/messages/thread?${params}`,{cache:"no-store"})
        .then(({conversation})=>{
          if (cancelled || !conversation.participants.some(p=>p.id===input.selfId)) return;
          const peer = wildsConversationSummary(conversation,input.selfId).peer;
          rememberPeer(peer);
          setConversations(current=>admitConversationState(current,conversation));
          setSelectedPeer(peer);
        }).catch(()=>{if (!cancelled) setError("Open Messages to retry this conversation.");});
    };
    const handler = (event: MessageEvent) => handleOpen(event.data ?? {});
    navigator.serviceWorker?.addEventListener("message", handler);
    const url = new URL(window.location.href);
    if (url.searchParams.get("messages") === "1" && url.searchParams.get("recipientId") === input.selfId) {
      const id = url.searchParams.get("peerId"), handle = url.searchParams.get("peerHandle");
      handleOpen({type:"wildz-message-open",recipientId:input.selfId,peer:id && handle ? {id,handle} : undefined,
        conversationId:url.searchParams.get("conversationId") ?? undefined, messageId:url.searchParams.get("messageId") ?? undefined});
      for (const key of ["messages", "recipientId", "peerId", "peerHandle","conversationId","messageId"]) url.searchParams.delete(key);
      window.history.replaceState(window.history.state, "", url);
    }
    return () => { cancelled=true; navigator.serviceWorker?.removeEventListener("message", handler); };
  }, [chatThread, input.selfId, openMessenger, inboxEnabled, rememberPeer]);

  const closeMessenger = useCallback(() => {
    setOpen(false);
    setSelectedPeer(null);
    setSelectedRoom(null);
    setError("");
  }, []);

  const createRoom = useCallback(async (name: string, members: WildsMessengerParticipant[]) => {
    const result = await messengerRequest<{ room: WildsGroupRoom }>("/api/wilds/messages/rooms", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "create", guestId: input.guestId, name, members, clientRoomId: crypto.randomUUID() }) });
    setRooms((current) => admitRoomState(current, result.room));
    setSelectedPeer(null); setSelectedRoom(result.room); return result.room;
  }, [input.guestId]);

  const selectRoom = useCallback((room: WildsGroupRoom | null) => { setSelectedPeer(null); setSelectedRoom(room); if (room) void refreshRooms([room.id]); }, [refreshRooms]);

  const sendRoom = useCallback(async (body: string) => {
    if (!selectedRoom) return;
    const result = await messengerRequest<{ room: WildsGroupRoom }>("/api/wilds/messages/rooms", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "send", guestId: input.guestId, roomId: selectedRoom.id, message: body, clientMessageId: `wilds-group-message:${crypto.randomUUID()}` }) });
    setRooms((current) => admitRoomState(current, result.room)); setSelectedRoom((current) => current ? mergeWildsGroupRooms(current, result.room) : result.room);
  }, [input.guestId, selectedRoom]);

  const addRoomMembers = useCallback(async (members: WildsMessengerParticipant[]) => {
    if (!selectedRoom) return;
    const result = await messengerRequest<{ room: WildsGroupRoom }>("/api/wilds/messages/rooms", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "add-members", guestId: input.guestId, roomId: selectedRoom.id, members }) });
    setRooms((current) => admitRoomState(current, result.room)); setSelectedRoom((current) => current ? mergeWildsGroupRooms(current, result.room) : result.room);
  }, [input.guestId, selectedRoom]);

  const send = useCallback(async (body: string, replyToId?: string | null, retryClientMessageId?: string) => {
    if (!selectedPeer || !input.selfId) return;
    const now = new Date().toISOString();
    const clientMessageId = retryClientMessageId ?? `wilds-message:${crypto.randomUUID()}`;
    if (sendingClientIdsRef.current.has(clientMessageId)) return;
    sendingClientIdsRef.current.add(clientMessageId);
    const conversationId = wildsConversationId(input.selfId, selectedPeer.id);
    const optimistic: WildsDirectMessage = {
      schema: "receiz.wilds_direct_message.v1",
      id: wildsDirectMessageId({ conversationId, senderId: input.selfId, recipientId: selectedPeer.id, clientMessageId }),
      clientMessageId,
      conversationId,
      senderId: input.selfId,
      senderHandle: input.selfHandle,
      recipientId: selectedPeer.id,
      recipientHandle: selectedPeer.handle,
      body: body.trim(),
      createdAt: now,
      editedAt: null,
      deletedAt: null,
      replyToId: replyToId ?? null,
      reactions: [],
      authority: { source: "receiz-id-proof-object", projection: "sync-only" }
    };
    setPending((current) => [...current.filter((item) => item.message.clientMessageId !== clientMessageId), { message: optimistic, state: "sending" }]);
    setError("");
    try {
      const result = await chatThread("/api/wilds/messages/thread", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "send", actorId: input.selfId, guestId: input.guestId, peer: selectedPeer, message: body, clientMessageId, replyToId })
      });
      if (hydratedActorRef.current !== input.selfId || !result.conversation.participants.some(p=>p.id===input.selfId)) return;
      setConversations((current) => admitConversationState(current, result.conversation));
      setPending((current) => current.filter((item) => item.message.clientMessageId !== clientMessageId));
    } catch (cause) {
      setPending((current) => current.map((item) => item.message.clientMessageId === clientMessageId ? { ...item, state: "failed" } : item));
      setError(cause instanceof Error ? cause.message : "Message not sent");
    } finally {
      sendingClientIdsRef.current.delete(clientMessageId);
    }
  }, [chatThread, input.guestId, input.selfHandle, input.selfId, selectedPeer]);

  const { authorizeWalletRead, selfId: walletMessageActor } = input;
  const requestWalletThread = useCallback((request: RequestInit) => {
    const dispatch = () => messengerRequest<{ conversation: WildsConversation; publication?: unknown }>("/api/wilds/messages/thread", request);
    return retryWildsWalletMessageAfterAuthorityRefusal(dispatch, async () => {
      if (!authorizeWalletRead || !walletMessageActor || hydratedActorRef.current !== walletMessageActor) return false;
      return await authorizeWalletRead() && hydratedActorRef.current === walletMessageActor;
    });
  }, [authorizeWalletRead, walletMessageActor]);

  const sendResourceClaim = useCallback(async (peer: WildsMessengerParticipant, claimProof: string) => {
    if (!input.selfId) throw Error('Sign in to send resource cards.');
    const context = resourceOfferMessage(claimProof);
    const result = await requestWalletThread({
      method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'resource-offer', guestId: input.guestId, peer, message: context.title, clientMessageId: context.claimId, context })
    });
    rememberPeer(peer);
    setConversations(current => admitConversationState(current, result.conversation));
    assertWildsPrivateMessagePublished(result.publication);
  }, [input.guestId, input.selfId, rememberPeer, requestWalletThread]);

  const sendTradePackage = useCallback(async (context: WildsWalletTradeMessage) => {
    if (!input.selfId || input.selfId.startsWith("guest:")) throw Error("Sign in to propose a trade.");
    const actor = input.selfId;
    const peer = {id: context.draft.recipientHandle, handle: context.draft.recipientHandle};
    const admitted = validateWildsWalletTradeMessage(context, input.selfHandle, peer.handle);
    const result = await requestWalletThread({
      method: "POST", credentials: "same-origin", headers: {"content-type": "application/json"},
      body: JSON.stringify({action: "trade-package", guestId: input.guestId, peer,
        message: admitted.stage === "counteroffer" ? "Trade counteroffer — review the package in Wallet." : "Trade offer — review the package in Wallet.",
        clientMessageId: wildsWalletTradeMessageId(input.selfHandle, admitted), context: admitted})
    });
    assertWildsPrivateMessagePublished(result.publication);
    if (hydratedActorRef.current !== actor) throw Error("The signed-in Explorer changed. Reopen the wallet.");
    rememberPeer(peer); setConversations(current => admitConversationState(current, result.conversation));
    return admitted.draft.attemptId;
  }, [input.guestId, input.selfHandle, input.selfId, rememberPeer, requestWalletThread]);

  const sendMarketOffer=useCallback(async(context:WildzMarketOfferMessage,peerHandle:string)=>{
    if(!input.selfId||input.selfId.startsWith('guest:'))throw Error('Sign in to send an offer.');
    const actor=input.selfId,peer={id:peerHandle,handle:peerHandle};
    const admitted=admitWildzMarketOfferMessage(context,input.selfHandle,peerHandle);
    const result=await requestWalletThread({
      method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({action:'market-offer',guestId:input.guestId,peer,
        message:admitted.kind==='market-offer'?`New offer for ${admitted.offer.title}. Review it in Market.`:admitted.outcome==='accepted'?`Your offer for ${admitted.offer.title} was accepted. Review the purchase in Market.`:`Offer for ${admitted.offer.title} ${admitted.outcome}.`,
        clientMessageId:wildzMarketOfferMessageId(admitted),context:admitted})
    });
    if(hydratedActorRef.current!==actor)throw Error('The signed-in Explorer changed. Reopen Market.');
    rememberPeer(peer);setConversations(current=>admitConversationState(current,result.conversation));
    assertWildsPrivateMessagePublished(result.publication);
  },[input.guestId,input.selfHandle,input.selfId,rememberPeer, requestWalletThread]);

  const sendStagedTrade = useCallback(async (context: WildsWalletStagedTradeMessage, peerHandle: string) => {
    if (!input.selfId || input.selfId.startsWith("guest:")) throw Error("Sign in to approve a trade.");
    const actor = input.selfId;
    const peer = {id: peerHandle, handle: peerHandle};
    const admitted = admitWildsWalletStagedTradeMessage(context, input.selfHandle, peerHandle);
    const result = await requestWalletThread({
      method: "POST", credentials: "same-origin", headers: {"content-type": "application/json"},
      body: JSON.stringify({action: "trade-staged", guestId: input.guestId, peer,
        message: admitted.kind === "trade-staged-approval" ? "Trade agreement approved. Review the exact stages in Wallet." : "Trade stage update. Check the original agreement in Wallet.",
        clientMessageId: wildsWalletStagedTradeMessageId(admitted), context: admitted})
    });
    assertWildsPrivateMessagePublished(result.publication);
    if (hydratedActorRef.current !== actor) throw Error("The signed-in Explorer changed. Reopen the wallet.");
    rememberPeer(peer); setConversations(current => admitConversationState(current, result.conversation));
  }, [input.guestId, input.selfHandle, input.selfId, rememberPeer, requestWalletThread]);

  const readTradeConversations = useCallback(async () => {
    const fresh = await refreshInbox(true);
    return fresh ?? conversationsRef.current;
  }, [refreshInbox]);

  const subscribeTradeConversations=useCallback((listener:(value:readonly WildsConversation[])=>void)=>{
    conversationListenersRef.current.add(listener);
    listener(conversationsRef.current.filter(thread=>thread.participants.some(participant=>participant.id===input.selfId)));
    return()=>{conversationListenersRef.current.delete(listener);};
  },[input.selfId]);

  const sendBearerGift=useCallback(async(context:WildsWalletBearerGiftMessage,peerHandle:string)=>{
    if(!input.selfId||input.selfId.startsWith('guest:'))throw Error('Sign in to send this gift.');
    const actor=input.selfId,peer={id:peerHandle,handle:peerHandle};
    const admitted=admitWildsWalletBearerGiftMessage(context,input.selfHandle,peerHandle);
    const result=await requestWalletThread({
      method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({action:'trade-bearer',guestId:input.guestId,peer,
        message:admitted.kind==='trade-bearer-source'?'Your agreed gift is ready to receive in Wallet.':'Your agreed gift was received. Check the saved trade in Wallet.',
        clientMessageId:wildsWalletBearerGiftMessageId(admitted),context:admitted})});
    assertWildsPrivateMessagePublished(result.publication);
    if(hydratedActorRef.current!==actor)throw Error('The signed-in Explorer changed. Reopen the wallet.');
    rememberPeer(peer);setConversations(current=>admitConversationState(current,result.conversation));return true;
  },[input.selfId,input.selfHandle,input.guestId,rememberPeer, requestWalletThread]);


  const sendResourceSource = useCallback(async (context: WildsWalletResourceSourceMessageV128, peerHandle: string) => {
    if (!input.selfId || input.selfId.startsWith("guest:")) throw Error("Sign in to send this package.");
    const actor = input.selfId, peer = {id: peerHandle, handle: peerHandle};
    const admitted = admitWildsWalletResourceSourceMessageV128(context, input.selfHandle, peerHandle);
    const result = await requestWalletThread({
      method: "POST", credentials: "same-origin", headers: {"content-type": "application/json"},
      body: JSON.stringify({action: "trade-resource-source", guestId: input.guestId, peer,
        message: admitted.kind === "trade-resource-source" ? "Your agreed package is ready to receive in Wallet." : "Your agreed package was received. Check the saved trade in Wallet.",
        clientMessageId: wildsWalletResourceSourceMessageIdV128(admitted), context: admitted})
    });
    assertWildsPrivateMessagePublished(result.publication);
    if (hydratedActorRef.current !== actor) throw Error("The signed-in Explorer changed. Reopen the wallet.");
    rememberPeer(peer); setConversations(current => admitConversationState(current, result.conversation)); return true;
  }, [input.selfId, input.selfHandle, input.guestId, rememberPeer, requestWalletThread]);

  const recordPhiTransfer = useCallback(async (
    peer: WildsMessengerParticipant,
    amountPhiMicro: string,
    transferReference: string
  ) => {
    if (!input.selfId) throw new Error("wilds_message_participant_required");
    const clientMessageId = `wilds-message:${transferReference}`;
    const result = await messengerRequest<{ conversation: WildsConversation }>("/api/wilds/messages/thread", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "phi-transfer",
        guestId: input.guestId,
        peer,
        message: `Sent Φ${formatWildsPhiExact(amountPhiMicro)}`,
        clientMessageId,
        context: { kind: "phi-transfer", amountPhiMicro, rail: "settlement", status: "committed", transferReference }
      })
    });
    rememberPeer(peer);
    setConversations((current) => admitConversationState(current, result.conversation));
    return result.conversation;
  }, [input.guestId, input.selfId, rememberPeer]);

  const sendCardOffer = useCallback(async (card: PortableCardAsset, targetHandle: string) => {
    const result = await messengerRequest<{ offer: WildsCardTransferOffer; conversation: WildsConversation; publication?: unknown }>("/api/wilds/cards/transfers", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "issue", card, targetHandle })
    });
    const peer = { id: result.offer.targetHandle, handle: result.offer.targetHandle };
    rememberPeer(peer);
    setConversations((current) => admitConversationState(current, result.conversation));
    assertWildsPrivateMessagePublished(result.publication);
    publishedCardOffersRef.current.add(JSON.stringify([card.id, result.offer.targetHandle]));
    return result.offer;
  }, [rememberPeer]);

  const hasPublishedCardOffer = useCallback((assetId: string, targetHandle: string) => publishedCardOffersRef.current.has(JSON.stringify([assetId, targetHandle])), []);

  const claimCardOffer = useCallback(async (offer: WildsCardTransferOffer) => {
    const result = await messengerRequest<{ admission: WildsCardTransferAdmission; conversation: WildsConversation }>("/api/wilds/cards/transfers", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "claim", offer })
    });
    const [{retainClaimedCard}, {defaultContinuityDatabase}] = await Promise.all([
      import("../../lib/receiz/wilds-card-transfer-projection"), import("../../lib/receiz/wildz-active-identity")
    ]);
    await retainClaimedCard(defaultContinuityDatabase, result.admission);
    setConversations((current) => admitConversationState(current, result.conversation));
    return result.admission;
  }, []);

  const markRead = useCallback(async () => {
    if (!open || document.visibilityState !== "visible" || !selectedPeer || !conversation || !conversation.messages.length) return;
    const through = conversation.messages.at(-1)!.createdAt;
    if (Date.parse(conversation.readThrough[input.selfId] ?? "1970-01-01") >= Date.parse(through)) return;
    try {
      const result = await messengerRequest<{ conversation: WildsConversation }>("/api/wilds/messages/thread", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "read", guestId: input.guestId, peer: selectedPeer, through })
      });
      setConversations((current) => admitConversationState(current, result.conversation));
    } catch { /* the next poll retries the read receipt */ }
  }, [conversation, input.guestId, input.selfId, open, selectedPeer]);

  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === "visible") void markRead(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [markRead]);

  const react = useCallback(async (messageId: string, emoji: string) => {
    if (!selectedPeer) return;
    try {
      const result = await messengerRequest<{ conversation: WildsConversation }>("/api/wilds/messages/thread", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "react", guestId: input.guestId, peer: selectedPeer, messageId, emoji })
      });
      setConversations((current) => admitConversationState(current, result.conversation));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Reaction not sent");
    }
  }, [input.guestId, selectedPeer]);

  return {
    messageAlert,
    dismissMessageAlert: () => setMessageAlert(null),
    notificationSupport,
    pushPermission,
    checkNotifications: () => retryPush.current(),
    notificationsAvailable: pushConfig?.configured === true,
    checkingNotifications: notificationSupport && !input.selfId.startsWith("guest:") && (checkingPush),
    notificationsEnabled,
    notificationError,
    enablingNotifications,
    enableNotifications,
    open,
    selectedPeer,
    selectedRoom,
    rooms,
    allPeers,
    conversation,
    conversations,
    summaries,
    unreadCount,
    pending: selectedPeer ? pending.filter((item) => item.message.recipientId === selectedPeer.id) : [],
    syncing,
    error,
    openMessenger,
    closeMessenger,
    selectConversation,
    selectRoom,
    createRoom,
    sendRoom,
    addRoomMembers,
    send,
    recordPhiTransfer,
    sendCardOffer,
    hasPublishedCardOffer,
    sendResourceClaim,
    sendTradePackage,
    sendStagedTrade,
    sendMarketOffer,
    sendBearerGift,
    sendResourceSource,
    readTradeConversations,
    subscribeTradeConversations,
    claimCardOffer,
    markRead,
    react,
    refreshInbox
  };
}

export type WildsMessengerController = ReturnType<typeof useWildsMessenger>;

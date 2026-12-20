"use client";
import {readFieldFeed,type WatchField} from "./field-feed";
import {sameOrigin,worldCoordinate,type WorldPoint} from "./wilds-world-frame";
import { wildzJsonUploadBody } from "../../lib/performance/wildz-json-upload";
import { sameWildzPlayerCoordinate } from "../../lib/receiz/wildz-player-coordinate";

import type { FieldPlay } from "./wilds-field-play";
import type { WildsRoamingPresenceUpload } from "./wilds-roaming-presence";

import { startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { BuildSignals } from "./wilds-building-notices";
import { CROWD_RANGE, DETAIL_RANGE, EMPTY_CROWD, crowdInFrame, mergeWalkingCrowd, type CrowdPose } from "./wilds-walking-crowd";
import { indexWildsExplorers } from "./wilds-nearby-presence";
import { receiveLiveRoom, livePeers, fieldPeers, type LiveRoomView } from "./wilds-live-continuity";
import { projectPeer, WILDS_REGION_SIZE, createInviteRoom, expirePresence, presenceCatchUpMs, roomKeyForPosition, WILDS_PRESENCE_TTL_MS, type WildsPresence } from "./multiplayer-core";
import type { WildsMultiplayerSnapshot } from "./multiplayer-ledger";
import type { WildsAtlasPlayerCluster } from "./wilds-world-atlas";
import type { PvpIntent } from "./pvp-battle-engine";
import type { PortableCardAsset } from "./portable-card";
import type { WildzVaultCardMembershipProof } from "@/lib/receiz/wildz-vault-card-admission";
import {
  shouldAttemptWildsNetwork,
  isOpaqueWildsNetworkFailure,
  WILDS_NETWORK_RETRY_BACKOFF_MS,
  WILDS_MULTIPLAYER_OFFLINE_MESSAGE,
  wildsNetworkFailureMessage
} from "./wilds-network-status";

const GUEST_KEY = "receiz:wilds:multiplayer-guest:v1";
const WILDS_MULTIPLAYER_HEARTBEAT_MS = 2_500;
const WILDS_GLOBAL_PRESENCE_REFRESH_MS = 1_000;
const EMPTY_GLOBAL_PLAYERS: WildsPresence[] = [];

export type WildsLiveAtlasPresence = {
  total?: number;
  crowd?: readonly CrowdPose[];
  builds?: readonly string[];
  directory?: {page:number;pages:number;players:WildsPresence[]};
  players: WildsPresence[];
  clusters: WildsAtlasPlayerCluster[];
};

function samePlay(a:WildsPresence["play"], b:WildsPresence["play"]) {
  if (a === b) return true;
  if (!a || !b || a.site !== b.site) return false;
  if (a.kind === "race") return b.kind === "race" && a.gate === b.gate && a.ms === b.ms;
  return b.kind === "table" && a.stood === b.stood && a.cards.length === b.cards.length
    && a.cards.every((card,i) => card === b.cards[i]);
}

function sameRoaming(a:WildsPresence["roamingCreatures"], b:WildsPresence["roamingCreatures"]) {
  if (a === b) return true;
  if (!a?.length || !b?.length) return !a?.length && !b?.length;
  if (a.length !== b.length) return false;
  for (let i=0; i<a.length; i++) {
    const x=a[i]!, y=b[i]!;
    if (x !== y && (x.assetId !== y.assetId || x.proofDigest !== y.proofDigest || x.name !== y.name ||
      x.x !== y.x || x.z !== y.z || x.phase !== y.phase || x.returning !== y.returning ||
      x.ownerId !== y.ownerId || x.ownerHandle !== y.ownerHandle)) return false;
  }
  return true;
}

export function sameWildsMultiplayerPresence(left: WildsPresence[], right: WildsPresence[]) {
  if (left.length !== right.length) return false;
  return left.every((player, index) => {
    const candidate = right[index];
    if (candidate === player) return true;
    return Boolean(candidate
      && player.playerId === candidate.playerId
      && player.handle === candidate.handle
      && player.style === candidate.style
      && player.outfitHint === candidate.outfitHint
      && sameOrigin(player.origin,candidate.origin)
      && player.x === candidate.x
      && player.z === candidate.z
      && player.heading === candidate.heading
      && player.practice === candidate.practice
      && player.status === candidate.status
      && player.lastSeenAt === candidate.lastSeenAt
      && player.activeCard.proofDigest === candidate.activeCard.proofDigest
      && samePlay(player.play, candidate.play)
      && player.walkingParty?.length === candidate.walkingParty?.length
      && (!player.walkingParty || player.walkingParty.every((mate,i) => {
        const other = candidate.walkingParty?.[i];
        return other?.assetId === mate.assetId && other.name === mate.name && other.slot === mate.slot && other.look.proofDigest === mate.look.proofDigest
          && other.dx === mate.dx && other.dz === mate.dz;
      }))
      && sameRoaming(player.roamingCreatures,candidate.roamingCreatures));
  });
}

function guestIdentity() {
  try {
    const saved = window.localStorage.getItem(GUEST_KEY);
    if (saved && /^[a-z0-9-]{8,64}$/i.test(saved)) return saved;
    const created = typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `guest-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    window.localStorage.setItem(GUEST_KEY, created);
    return created;
  } catch {
    return `guest-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
  }
}

function queryInviteRoom() {
  const room = new URLSearchParams(window.location.search).get("wildsJoin") ?? "";
  return /^invite:[a-f0-9]{16}$/.test(room) ? room : null;
}

async function jsonRequest<T>(url: string, init?: RequestInit) {
  if (!shouldAttemptWildsNetwork()) throw new Error(WILDS_MULTIPLAYER_OFFLINE_MESSAGE);
  let response: Response;
  try {
    response = await fetch(url, { ...init, signal: init?.signal ?? AbortSignal.timeout(8_000) });
  } catch (cause) {
    throw new TypeError(wildsNetworkFailureMessage(cause, "multiplayer"));
  }
  const result = await response.json().catch(() => null) as (T & { error?: string }) | null;
  if (!response.ok || !result) {
    const failure = new Error(result?.error ?? "wilds_multiplayer_request_failed");
    throw Object.assign(failure, { status: response.status });
  }
  return result;
}

export function shouldBackOffWildsHeartbeat(cause: unknown) {
  if (!(cause instanceof Error) || !("status" in cause)) return false;
  const status = cause.status;
  return status === 413 || status === 429 || (typeof status === "number" && status >= 500);
}

export type WildsMultiplayerController = ReturnType<typeof useWildsMultiplayer>;

type WalkingPose = {dx:number; dz:number} | null;
type WalkingInputs = {
  outfitHint?:string;
  supportCards?: readonly PortableCardAsset[];
  readWalkingPose?: (id: string) => WalkingPose | undefined;
  supportAdmission?: (card: PortableCardAsset) => WildzVaultCardMembershipProof | null;
};

export function buildWildsMultiplayerHeartbeatBody(input: WalkingInputs & WorldPoint & {
  play?: FieldPlay;
  admitted?: (card: PortableCardAsset, roaming: boolean) => boolean;
  roomKey: string;
  guestId: string;
  style: "female" | "male";
  x: number;
  z: number;
  heading: number;
  card: PortableCardAsset;
  cardAdmission: WildzVaultCardMembershipProof | null;
  roamingCreatures?: readonly WildsRoamingPresenceUpload[];
}, cardAlreadyAdmitted: boolean) {
  return {
    roomKey: input.roomKey,
    guestId: input.guestId,
    style: input.style,
    ...(input.outfitHint ? {outfitHint:input.outfitHint} : {}),
    ...(input.origin ? {origin:input.origin} : {}),
    x: input.x,
    z: input.z,
    heading: input.heading,
    ...(input.play ? {play:input.play} : {}),
    ...(input.readWalkingPose ? {leadPose: input.readWalkingPose(input.card.id)} : {}),
    ...(input.supportCards?.length ? {support: input.supportCards.slice(0,2).map(card => {
      const pose = input.readWalkingPose?.(card.id);
      if (pose === null) return null;
      return cardAlreadyAdmitted && (input.admitted?.(card,false) ?? true)
        ? {pose, cardRef:{assetId:card.id, proofDigest:card.proof.digest}}
        : {pose, card, cardAdmission:input.supportAdmission?.(card)};
    })} : {}),
    ...(input.roamingCreatures ? { roamingCreatures: input.roamingCreatures.map(({ card, cardAdmission, ...pose }) => ({
      ...pose, ...(cardAlreadyAdmitted && (input.admitted?.(card,true) ?? true) ? { cardRef: { assetId: card.id, proofDigest: card.proof.digest } } : { card, ...(cardAdmission ? { cardAdmission } : {}) })
    })) } : {}),
    ...(cardAlreadyAdmitted && (input.admitted?.(input.card,false) ?? true) ? {
      cardRef: { assetId: input.card.id, proofDigest: input.card.proof.digest }
    } : {
      card: input.card,
      ...(input.cardAdmission ? { cardAdmission: input.cardAdmission } : {})
    })
  };
}

export function useWildsMultiplayer(input: WalkingInputs & {
  buildSignals?: BuildSignals;
  enabled: boolean;
  surfaceOpen: boolean;
  mapOpen?: boolean;
  meetId?: string;
  style: "female" | "male";
  position: WorldPoint;
  activeCard: PortableCardAsset | null;
  cardAdmission: WildzVaultCardMembershipProof | null;
  readRoamingCreatures?: () => readonly WildsRoamingPresenceUpload[];
}) {
  const [guestId, setGuestId] = useState("");
  const [roomOverride, setRoomOverride] = useState<string | null>(null);
  const [{snapshot, result: duelResult}, setRoomView] = useState<LiveRoomView>({snapshot:null, result:null});
  const [atlasSample, setAtlasPresence] = useState<(WildsLiveAtlasPresence & {crowdOrigin?:WorldPoint["origin"]}) | null>(null);
  const [selfId, setSelfId] = useState("");
  const [mode, setMode] = useState<"connecting" | "receiz_live" | "local_practice" | "reconnecting">("connecting");
  const [error, setError] = useState("");
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [pageVisible, setPageVisible] = useState(() => typeof document === "undefined" || document.visibilityState === "visible");
  const [rosterPage,setRosterPage] = useState<number|null>(null);
  const [messengerOpen,setMessengerOpen] = useState(false);
  const globalView = Boolean(input.mapOpen) || messengerOpen;
  const shown = useRef<ReadonlySet<string>>(new Set());
  const retained = useRef<ReadonlySet<string>>(new Set());
  const latest = useRef(input);
  const retryAfter = useRef(0);
  const heartbeatRetryAfter = useRef(0);
  const atlasRetryAfter = useRef(0);
  const admittedHeartbeatCards = useRef(new Set<string>());
  latest.current = input;

  useEffect(() => {
    setGuestId(guestIdentity());
    setRoomOverride(queryInviteRoom());
  }, []);

  useEffect(() => {
    const updateVisibility = () => setPageVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", updateVisibility);
    window.addEventListener("pageshow", updateVisibility);
    return () => {
      window.removeEventListener("pageshow", updateVisibility);
      document.removeEventListener("visibilitychange", updateVisibility);
    };
  }, []);

  const pendingInvite = snapshot?.challenges.find(c => c.state === "offered" && c.challengerId === selfId);
  const openBattle = snapshot?.battles.find(b => b.phase === "active" && b.players[selfId]);
  const roomX = Math.floor(input.position.x/WILDS_REGION_SIZE);
  const roomZ = Math.floor(input.position.z/WILDS_REGION_SIZE);
  const roomOrigin = input.position.origin;
  const atlasPresence = useMemo(() => {
    if (!atlasSample?.crowd?.length || sameOrigin(atlasSample.crowdOrigin,roomOrigin)) return atlasSample;
    return {...atlasSample, crowd:crowdInFrame(atlasSample.crowd,atlasSample.crowdOrigin,roomOrigin), crowdOrigin:roomOrigin};
  }, [atlasSample,roomOrigin]);
  const fieldRoom = useMemo(()=>roomKeyForPosition("platform",{
    x:roomX*WILDS_REGION_SIZE,z:roomZ*WILDS_REGION_SIZE,origin:roomOrigin
  }),[roomX,roomZ,roomOrigin]);
  const roomKey = openBattle || duelResult ? snapshot!.roomKey : pendingInvite?.roomKey ?? roomOverride ?? fieldRoom;
  const room = useRef(roomKey);
  room.current = roomKey;
  const actor = useRef(selfId);
  actor.current = selfId;
  const receive = useCallback((next: WildsMultiplayerSnapshot) => {
    const key = room.current, self = actor.current;
    setRoomView(view => receiveLiveRoom(view, next, key, self));
  }, []);
  const watching = useRef(false);
  const offered = snapshot?.roomKey === roomKey && snapshot.challenges.some(c =>
    c.state === "offered" && (c.challengerId === selfId || c.opponentId === selfId));
  watching.current = !!openBattle || offered;
  const play = useRef<FieldPlay | undefined>(undefined);
  const wakePose = useRef<(() => void) | null>(null);
  const sharePlay = useCallback((value?: FieldPlay) => {
    if (value === play.current) return;
    play.current = value;
    wakePose.current?.();
  }, []);
  const heartbeatGeneration = useRef(0);
  const pendingPose = useRef<AbortController | null>(null);
  const invalidateHeartbeat = useCallback(() => {
    heartbeatGeneration.current++;
    pendingPose.current?.abort();
    pendingPose.current = null;
  }, []);
  const nearbySession = useRef(false);
  const nearbyMotionUntil = useRef(0);
  const lastPeerSample = useRef<WildsPresence[]>([]);
  const lastPose = useRef<WorldPoint & {ack:number;room:string} | null>(null);

  const heartbeat = useCallback(async () => {
    const current = latest.current;
    if (!current.enabled || document.visibilityState !== "visible" || !current.activeCard || !guestId) return;
    invalidateHeartbeat();
    const generation = heartbeatGeneration.current;
    const activeCard = current.activeCard;
    if (!shouldAttemptWildsNetwork()) {
      setMode("reconnecting");
      setError(WILDS_MULTIPLAYER_OFFLINE_MESSAGE);
      return;
    }
    if (Date.now() < Math.max(retryAfter.current, heartbeatRetryAfter.current)) return;
    // Supersede the write itself. Ignoring only its reply still lets a late
    // pose in the previous room look newer to the other explorer.
    const controller = new AbortController();
    pendingPose.current = controller;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8_000)]);
    const roamingCreatures = current.readRoamingCreatures?.() ?? [];
    const supportCards = current.supportCards;
    // Actor-scoped visual references and stricter roaming admissions use
    // separate server caches. A lead switch must not reupload the whole party.
    const pin = (card:PortableCardAsset, roaming:boolean) =>
      guestId + (roaming ? ":roam:" : ":field:") + card.id + ":" + card.proof.digest;
    const admitted = (card: PortableCardAsset, roaming:boolean) => admittedHeartbeatCards.current.has(pin(card,roaming));
    try {
      const retain = new URLSearchParams();
      for (const id of retained.current) retain.append("keep", id);
      const notice = current.buildSignals?.current();
      const sendHeartbeat = (cardAlreadyAdmitted: boolean) => jsonRequest<{
        actor: { playerId: string; practice: boolean };
        snapshot: WildsMultiplayerSnapshot;
        publication: { published: boolean; mode: "receiz_live" | "local_practice" | "receiz_recovery_pending" };
      }>("/api/wilds/multiplayer/session", {
        method: "POST",
        signal,
        headers: { "content-type": "application/json", "x-wildz-view": "field", "x-wildz-keep": retain.toString(),
          ...(notice ? {"x-wildz-activity":notice} : {}) },
        body: wildzJsonUploadBody(JSON.stringify(buildWildsMultiplayerHeartbeatBody({
          roomKey,
          guestId,
          style: current.style,
          outfitHint:current.outfitHint,
          origin: current.position.origin,
          x: current.position.x,
          z: current.position.z,
          heading: 0,
          play: play.current,
          card: activeCard,
          admitted,
          readWalkingPose: current.readWalkingPose,
          supportCards,
          supportAdmission: current.supportAdmission,
          cardAdmission: current.cardAdmission,
          roamingCreatures
        }, cardAlreadyAdmitted)))
      });
      const compactHeartbeat = admittedHeartbeatCards.current.size > 0;
      let result: Awaited<ReturnType<typeof sendHeartbeat>>;
      try {
        result = await sendHeartbeat(compactHeartbeat);
      } catch (cause) {
        if (signal.aborted || !compactHeartbeat
          || !(cause instanceof Error)
          || !(["wilds_multiplayer_card_required", "wilds_roaming_card_required"].includes(cause.message))) throw cause;
        // Serverless instances do not share the compact admission cache. Heal a
        // cold-instance miss immediately with the full verified card and never
        // surface this expected protocol retry as a connection failure.
        admittedHeartbeatCards.current.clear();
        result = await sendHeartbeat(false);
      }
      if (generation !== heartbeatGeneration.current || room.current !== roomKey) return;
      const pins = admittedHeartbeatCards.current;
      pins.add(pin(activeCard,false));
      for (const card of supportCards ?? []) {
        if (result.snapshot.players.find(p=>p.playerId===result.actor.playerId)?.walkingParty?.some(m=>m.assetId===card.id && m.look.proofDigest===card.proof.digest))
          pins.add(pin(card,false));
      }
      for (const item of roamingCreatures) pins.add(pin(item.card,true));
      while (pins.size > 128) pins.delete(pins.values().next().value!);
      lastPose.current = {...current.position, ack:performance.now(), room:roomKey};
      if (actor.current && actor.current !== result.actor.playerId) {
        setRoomView({snapshot:null, result:null});
        setAtlasPresence(null);
        setSelectedPlayerId(null);
      }
      actor.current = result.actor.playerId;
      setSelfId(result.actor.playerId);
      const nearby = result.snapshot.players.filter(p => p.playerId !== result.actor.playerId);
      // An empty room can still have a walking partner just across its edge.
      const cutoff = Date.now() - WILDS_PRESENCE_TTL_MS;
      const close = (p: WildsPresence) => p.status !== "private" && Date.parse(p.lastSeenAt) >= cutoff &&
        Math.hypot(p.x - current.position.x, p.z - current.position.z) < CROWD_RANGE;
      nearbySession.current = nearby.some(close) || lastPeerSample.current.some(close);
      const keep = retained.current;
      const full = latest.current.surfaceOpen || latest.current.mapOpen;
      if (nearby.length) startTransition(() => setAtlasPresence(prior => {
        const players = full ? livePeers(prior?.players ?? [], nearby) : fieldPeers(prior?.players ?? [], nearby, keep);
        // A heartbeat can arrive before the first atlas packet in a room.
        // The atlas owns the large silhouette batch. Only rebuild it on a
        // heartbeat for first contact or an explicit withdrawal.
        const crowdOrigin = current.position.origin;
        const retainedCrowd = crowdInFrame(prior?.crowd ?? EMPTY_CROWD,prior?.crowdOrigin,crowdOrigin);
        const crowd = retainedCrowd.length && !nearby.some(p => p.status === "private") ? retainedCrowd :
          mergeWalkingCrowd(retainedCrowd, EMPTY_CROWD, nearby, result.actor.playerId, current.position);
        return prior && prior.crowd === crowd && sameWildsMultiplayerPresence(prior.players, players)
          ? prior : { ...prior, players, crowd, crowdOrigin, clusters: prior?.clusters ?? [] };
      }));
      const requiresAttention = result.snapshot.challenges.some((challenge) => (
        challenge.opponentId === result.actor.playerId && challenge.state === "offered"
      )) || result.snapshot.battles.some((battle) => (
        Boolean(battle.players[result.actor.playerId]) && battle.phase !== "settled"
      )) || (result.snapshot.roamingEncounters ?? []).some(notice => sameWildzPlayerCoordinate(notice.defenderId, result.actor.playerId));
      // The global atlas owns passive world discovery. Keep room detail only
      // while its UI is open or an incoming interaction needs attention, so a
      // routine self-heartbeat cannot rerender the game every 2.5 seconds.
      if (latest.current.surfaceOpen || requiresAttention || watching.current) {
        startTransition(() => {
          receive(result.snapshot);
        });
      }
      // A server-accepted heartbeat is shared internet presence. Publication
      // controls durability; it does not decide whether other players see it.
      setMode("receiz_live");
      setError("");
      heartbeatRetryAfter.current = 0;
      retryAfter.current = 0;
    } catch (cause) {
      if (generation !== heartbeatGeneration.current || room.current !== roomKey) return;
      if (cause instanceof Error && cause.message === "wilds_multiplayer_card_required") admittedHeartbeatCards.current.clear();
      // A room boundary restarts the heartbeat. Do not rebuild a full, rejected
      // admission on every crossing, or suspend the atlas and room reads.
      if (shouldBackOffWildsHeartbeat(cause)) heartbeatRetryAfter.current = Date.now() + WILDS_NETWORK_RETRY_BACKOFF_MS;
      const opaqueFailure = isOpaqueWildsNetworkFailure(cause);
      if (opaqueFailure) retryAfter.current = Date.now() + 900;
      const offline = !shouldAttemptWildsNetwork() || opaqueFailure;
      setMode("reconnecting");
      setError(wildsNetworkFailureMessage(cause, "multiplayer", !offline));
    } finally {
      if (pendingPose.current === controller) pendingPose.current = null;
    }
  }, [guestId, roomKey, receive, invalidateHeartbeat]);

  // Resample the existing transport immediately on a party switch, even at rest.
  // Inventory rehydration with the same members must not restart movement.
  const lead = input.activeCard?.id;
  const firstSupport = input.supportCards?.[0]?.id;
  const secondSupport = input.supportCards?.[1]?.id;
  useEffect(() => {
    if (!input.enabled || !pageVisible) return;
    let stopped = false;
    let timer: number | null = null;
    let sentAt = -Infinity;
    let sending = false;
    let changed = false;
    const tickHeartbeat = () => {
      if (stopped) return;
      const position = latest.current.position;
      const prior = lastPose.current;
      const now = performance.now();
      const moved = prior && (position.x !== prior.x || position.z !== prior.z || !sameOrigin(position.origin,prior.origin));
      if (!changed && !moved && nearbySession.current && !watching.current && !latest.current.buildSignals?.pending() && now - sentAt < WILDS_MULTIPLAYER_HEARTBEAT_MS) {
        timer = window.setTimeout(tickHeartbeat, Math.min(200, WILDS_MULTIPLAYER_HEARTBEAT_MS - (now - sentAt)));
        return;
      }
      // A delayed request can land just before the next sample. Coalesce
      // motion into the latest real coordinate until the same speed check
      // can accept it. Never slow input, extrapolate or change the server rule.
      if (moved && prior.room === roomKey && now - prior.ack < WILDS_MULTIPLAYER_HEARTBEAT_MS) {
        const wait = presenceCatchUpMs(prior, position, now - prior.ack);
        if (wait > 0) {
          timer = window.setTimeout(tickHeartbeat, Math.min(360, wait));
          return;
        }
      }
      sentAt = now;
      sending = true;
      changed = false;
      void heartbeat().finally(() => {
        if (stopped) return;
        sending = false;
        if (changed) timer = window.setTimeout(tickHeartbeat, 0);
        else if (nearbySession.current && !watching.current) timer = window.setTimeout(tickHeartbeat, moved ? Math.max(80, 360 - (performance.now() - now)) : 200);
        else timer = window.setTimeout(tickHeartbeat, WILDS_MULTIPLAYER_HEARTBEAT_MS);
      });
    };
    wakePose.current = () => {
      changed = true;
      if (sending) return;
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(tickHeartbeat, 0);
    };
    tickHeartbeat();
    return () => {
      wakePose.current = null;
      stopped = true;
      invalidateHeartbeat();
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [heartbeat, input.enabled, pageVisible, invalidateHeartbeat, roomKey, lead, firstSupport, secondSupport]);

  const reading = useRef<string | null>(null);
  const refresh = useCallback(async () => {
    if (!input.enabled || !guestId) return;
    if (!shouldAttemptWildsNetwork()) {
      setMode("reconnecting");
      setError(WILDS_MULTIPLAYER_OFFLINE_MESSAGE);
      return;
    }
    if (Date.now() < retryAfter.current || reading.current === roomKey) return;
    reading.current = roomKey;
    const reader = actor.current;
    try {
      const result = await jsonRequest<{ snapshot: WildsMultiplayerSnapshot }>(`/api/wilds/multiplayer/snapshot?room=${encodeURIComponent(roomKey)}`, {cache:"no-store"});
      if (reader !== actor.current || room.current !== roomKey) return;
      receive(result.snapshot);
      setMode(current => current === "reconnecting" ? "connecting" : current);
      setError("");
      retryAfter.current = 0;
    } catch (cause) {
      const opaqueFailure = isOpaqueWildsNetworkFailure(cause);
      if (opaqueFailure) retryAfter.current = Date.now() + 900;
      const offline = !shouldAttemptWildsNetwork() || opaqueFailure;
      setMode("reconnecting");
      setError(wildsNetworkFailureMessage(cause, "multiplayer", !offline));
    } finally {
      if (reading.current === roomKey) reading.current = null;
    }
  }, [guestId, input.enabled, roomKey, receive]);

  useEffect(() => {
    const resume = () => {
      if (!latest.current.enabled || document.visibilityState !== "visible") return;
      heartbeatRetryAfter.current = 0;
      retryAfter.current = 0;
      // The heartbeat already includes the exact room snapshot. Consume it
      // when the roster is open, without sending a second snapshot request.
      void heartbeat();
    };
    window.addEventListener("online", resume);
    return () => window.removeEventListener("online", resume);
  }, [heartbeat]);

  const refreshGlobalPresence = useCallback(async (signal: AbortSignal) => {
    if (!latest.current.enabled || document.visibilityState !== "visible" || !guestId) return;
    setAtlasPresence(previous => {
      if (!previous) return previous;
      const players = expirePresence(previous.players);
      const cutoff = Date.now() - WILDS_PRESENCE_TTL_MS;
      const crowd = previous.crowd?.some(row => row[4] < cutoff)
        ? previous.crowd.filter(row => row[4] >= cutoff) : previous.crowd;
      return players.length === previous.players.length && crowd === previous.crowd ? previous : { ...previous, players, crowd };
    });
    // Keep expiring stale markers locally while the atlas transport is down.
    // A failed atlas must never suspend the player's heartbeat or other reads.
    if (!shouldAttemptWildsNetwork() || Date.now() < atlasRetryAfter.current) return;
    const current = latest.current;
    try {
      const params = new URLSearchParams({
        x: String(current.position.x),
        z: String(current.position.z),
        guestId
      });
      if (current.position.origin) params.set("origin",JSON.stringify(current.position.origin));
      if (!globalView) {
        params.set("view", "field");
        params.set("crowd", "1");
        if (rosterPage !== null) params.set("page",String(Math.max(0,rosterPage)));
        for (const id of retained.current) params.append("keep", id);
      }
      const result = await jsonRequest<WildsLiveAtlasPresence>(`/api/wilds/atlas?${params.toString()}`, { cache: "no-store", signal });
      if (signal.aborted) return;
      current.buildSignals?.sample(result.builds);
      const { players: incoming = [], clusters = [] } = result;
      // Accelerate nearby motion and party changes only. Two idle explorers
      // keep the same network budget as the rest of the world.
      const close = incoming.filter(peer => peer.status !== "private" &&
        Math.hypot(peer.x - current.position.x,peer.z - current.position.z) < CROWD_RANGE);
      if (close.length) {
        nearbySession.current = true;
        const prior = new Map(lastPeerSample.current.map(peer => [peer.playerId,peer]));
        if (close.some(p => {
          const last = prior.get(p.playerId);
          return !last || p.play?.kind !== last.play?.kind || last.x !== p.x || last.z !== p.z || last.activeCard.proofDigest !== p.activeCard.proofDigest
            || last.walkingParty?.length !== p.walkingParty?.length
            || p.walkingParty?.some((m,i) => m.look.proofDigest !== last.walkingParty?.[i]?.look.proofDigest);
        })) nearbyMotionUntil.current = performance.now() + 2200;
      }
      lastPeerSample.current = close;
      const keep = retained.current;
      startTransition(() => {
        setAtlasPresence(previous => {
          if (signal.aborted) return previous;
          const players = globalView ? livePeers(previous?.players ?? [], incoming)
            : fieldPeers(previous?.players ?? [], incoming, keep);
          const crowdOrigin = current.position.origin;
          const crowd = mergeWalkingCrowd(crowdInFrame(previous?.crowd ?? EMPTY_CROWD,previous?.crowdOrigin,crowdOrigin), result.crowd ?? EMPTY_CROWD,
            globalView ? close : players, actor.current, current.position, Date.now(), incoming);
          const sameClusters = previous?.clusters.length === clusters.length && clusters.every((cluster, index) => {
            const prior = previous.clusters[index];
            return prior?.id === cluster.id && prior.count === cluster.count;
          });
          const directory = result.directory;
          const sameDirectory = directory === previous?.directory || (directory && previous?.directory &&
            directory.page === previous.directory.page && directory.pages === previous.directory.pages &&
            sameWildsMultiplayerPresence(directory.players,previous.directory.players));
          return previous && sameDirectory && previous.crowd === crowd && previous.total === result.total && sameClusters && sameWildsMultiplayerPresence(previous.players, players)
            ? previous : { players, clusters, total: result.total, crowd, crowdOrigin, directory };
        });
      });
    } catch (cause) {
      if (!signal.aborted && isOpaqueWildsNetworkFailure(cause)) {
        atlasRetryAfter.current = Date.now() + WILDS_GLOBAL_PRESENCE_REFRESH_MS;
      }
      // Retain the last short-lived atlas projection until the next heartbeat.
      // Server-side TTL enforcement prevents stale players from reappearing.
    }
  }, [guestId, globalView, rosterPage]);

  useEffect(() => {
    if (!input.enabled || !pageVisible) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: number | null = null;
    let running = false;
    const tickPresence = () => {
      if (signal.aborted || running) return;
      running = true;
      void refreshGlobalPresence(AbortSignal.any([signal, AbortSignal.timeout(5_000)])).finally(() => {
        running = false;
        if (signal.aborted) return;
        if (!globalView && !watching.current && performance.now() < nearbyMotionUntil.current) timer = window.setTimeout(tickPresence, 320);
        else timer = window.setTimeout(tickPresence, WILDS_GLOBAL_PRESENCE_REFRESH_MS);
      });
    };
    const reconnect = () => {
      atlasRetryAfter.current = 0;
      if (timer !== null) window.clearTimeout(timer);
      tickPresence();
    };
    window.addEventListener("online", reconnect);
    reconnect();
    return () => {
      window.removeEventListener("online", reconnect);
      controller.abort();
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [input.enabled, pageVisible, refreshGlobalPresence, globalView]);

  useEffect(() => {
    if (selectedPlayerId && pageVisible) void refresh();
  }, [selectedPlayerId, pageVisible, refresh]);

  // Only a duel or outstanding invitation needs faster room reads. No
  // overlapping polls, additional card uploads or work per animation frame.
  const pollMs = !openBattle && offered ? 500 : 0;
  useEffect(() => {
    if (!input.enabled || !pageVisible || !pollMs) return;
    let stopped = false;
    let timer: number;
    const tick = async () => {
      await refresh();
      if (!stopped) timer = window.setTimeout(tick, pollMs);
    };
    timer = window.setTimeout(tick, pollMs);
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [input.enabled, pageVisible, pollMs, refresh]);

  const post = useCallback(async (path: "message" | "challenge" | "battle", body: Record<string, unknown>, destination = roomKey) => {
    const sender = actor.current;
    try {
      if (!latest.current.enabled) throw new Error("wilds_multiplayer_session_required");
      if (!guestId) throw new Error("wilds_guest_identity_required");
      const result = await jsonRequest<{ snapshot: WildsMultiplayerSnapshot }>(`/api/wilds/multiplayer/${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        // A turn is tiny. Allow an in-flight tap to finish across app switches.
        // Card uploads are deliberately excluded from the keepalive budget.
        keepalive: path === "battle",
        body: JSON.stringify({ ...body, roomKey:destination, guestId })
      });
      if (sender === actor.current && roomKey === room.current) {
        // At a tile seam the invitation lives in the recipient's room.
        if (destination !== roomKey && result.snapshot.roomKey === destination) setRoomView({snapshot:result.snapshot, result:null});
        else receive(result.snapshot);
      }
      return result.snapshot;
    } catch (cause) {
      throw new Error(wildsNetworkFailureMessage(cause, "multiplayer"));
    }
  }, [guestId, roomKey, receive]);

  const createInviteLink = useCallback(async () => {
    const room = roomKey.startsWith("invite:") ? roomKey : createInviteRoom(selfId || guestId, input.position, input.activeCard?.manifest.variant.kaiPulse ?? new Date().toISOString());
    setRoomOverride(room);
    const url = new URL(window.location.href);
    url.searchParams.set("wildsJoin", room);
    url.searchParams.set("wildsX", worldCoordinate(input.position,"x",true));
    url.searchParams.set("wildsZ", worldCoordinate(input.position,"z",true));
    url.hash = "play";
    window.history.replaceState(window.history.state, "", url);
    return url.toString();
  }, [guestId, input.activeCard, input.position, roomKey, selfId]);

  const globalPlayers = atlasPresence?.players ?? EMPTY_GLOBAL_PLAYERS;
  const visiblePeers = useMemo(() => {
    const visible = globalPlayers.filter(player => player.playerId !== selfId && player.status !== "private");
    if (visible.every(p=>sameOrigin(p.origin,roomOrigin))) return visible;
    const observer = {x:0,z:0,origin:roomOrigin};
    return visible.flatMap(p=>projectPeer(p,observer) ?? []);
  }, [globalPlayers, selfId,roomOrigin]);
  const remotePlayers = visiblePeers;
  const rosterPlayers = useMemo(() => {
    if (rosterPage === null) return visiblePeers.length <= 96 ? visiblePeers : EMPTY_GLOBAL_PLAYERS;
    const directory = atlasPresence?.directory;
    if (directory && (rosterPage >= 0 || !visiblePeers.length)) return directory.players;
    const squared=(p:WildsPresence)=>(p.x-input.position.x)**2+(p.z-input.position.z)**2;
    // The field response already contains the nearest actors plus held peers.
    // Avoid sorting a still-mounted global atlas while changing panels.
    return visiblePeers.slice(0,96).sort((a,b)=>squared(a)-squared(b));
  },[visiblePeers,rosterPage,atlasPresence?.directory,input.position.x,input.position.z]);
  const explorers = useMemo(() => indexWildsExplorers(visiblePeers, DETAIL_RANGE), [visiblePeers]);
  const fieldPlayers = useMemo(() => explorers({x:input.position.x, z:input.position.z}, shown.current, input.meetId, selectedPlayerId),
    [explorers, input.position.x, input.position.z, input.meetId, selectedPlayerId]);
  useLayoutEffect(() => {
    const changed = shown.current.size !== fieldPlayers.length || fieldPlayers.some(p => !shown.current.has(p.playerId));
    if (changed) {
      shown.current = new Set(fieldPlayers.map(p => p.playerId));
    }
    if (!changed && retained.current.size === shown.current.size &&
        !input.meetId && !selectedPlayerId) return;
    if (!input.meetId && !selectedPlayerId) { retained.current = shown.current; return; }
    const keep = new Set<string>();
    if (input.meetId) keep.add(input.meetId);
    if (selectedPlayerId) keep.add(selectedPlayerId);
    for (const id of shown.current) keep.add(id);
    retained.current = keep;
  }, [fieldPlayers, input.meetId, selectedPlayerId]);
  const selectedPlayer = selectedPlayerId ? remotePlayers.find((player) => player.playerId === selectedPlayerId) ?? null : null;
  const selectPlayer = useCallback((player: WildsPresence | null) => setSelectedPlayerId(player?.playerId ?? null), []);
  const selectRosterPlayer = useCallback((player: WildsPresence) => {
    // Preserve the chosen directory row until the existing keep query takes over.
    setAtlasPresence(prior => !prior || prior.players.some(p=>p.playerId===player.playerId)
      ? prior : {...prior,players:livePeers(prior.players,[player])});
    selectPlayer(player);
  }, [selectPlayer]);
  const offering = useRef(false);
  async function offerChallenge(opponentId: string, mode: "friendly" | "card_stake" | "money_stake" = "friendly") {
    if (offering.current || pendingInvite) throw new Error("Challenge already sent.");
    const opponent = remotePlayers.find(p => p.playerId === opponentId);
    if (!opponent) throw new Error("Explorer left the trail.");
    const destination = roomOverride ?? roomKeyForPosition("platform", opponent);
    const body = {action:"offer", opponentId, mode, card:input.activeCard, cardAdmission:input.cardAdmission};
    offering.current = true;
    try {
      try { return await post("challenge", body, destination); }
      catch (cause) {
        // Only retry an explicit rejection (zero writes), never an uncertain POST.
        if (!(cause instanceof Error && cause.message === "wilds_challenge_opponent_unavailable")) throw cause;
        await new Promise(resolve => window.setTimeout(resolve, WILDS_MULTIPLAYER_HEARTBEAT_MS));
        if (room.current !== roomKey || actor.current !== selfId || !latest.current.enabled ||
          document.visibilityState !== "visible" || latest.current.activeCard?.proof.digest !== body.card?.proof.digest)
          throw new Error("Challenge cancelled.");
        return await post("challenge", body, destination);
      }
    } finally { offering.current = false; }
  }
  const dismissBattle = useCallback((battleId: string) => {
    setRoomView(view => view.result?.id === battleId ? {...view, result:null} : view);
  }, []);
  const activeBattle = openBattle ?? duelResult;
  const incomingChallenge = snapshot?.roomKey === roomKey
    ? snapshot.challenges.find(challenge => challenge.opponentId === selfId && challenge.state === "offered") ?? null : null;

  return {
    guestId,
    roomKey,
    refreshLead: heartbeat,
    pageVisible,
    selfId,
    mode,
    error,
    snapshot,
    atlasPresence,
    remotePlayers, sharePlay,
    rosterPage, setRosterPage, rosterPlayers, selectRosterPlayer, setMessengerOpen,
    fieldPlayers,
    selectedPlayer,
    selectedPlayerId,
    selectPlayer,
    activeBattle,
    incomingChallenge,
    createInviteLink,
    sendMessage: (text: string) => post("message", { text }),
    offerChallenge,
    answerChallenge: (challengeId: string, action: "accept" | "decline") => post("challenge", { action, challengeId, card: input.activeCard, cardAdmission: input.cardAdmission }),
    watchField: (async (battleId,onLive,signal)=>{
      const sender=actor.current;
      const response=await fetch("/api/wilds/multiplayer/battle",{
        method:"POST",headers:{"content-type":"application/json"},signal,
        body:JSON.stringify({roomKey,guestId,battleId,watch:true})
      });
      if(!response.ok||!response.body)return;
      await readFieldFeed(response.body,({live,snapshot})=>{
        if(signal.aborted || sender!==actor.current || roomKey!==room.current)return;
        if(live)onLive(live);
        // The frame loop stops sending after a confirmed knockout. Keep
        // contact and result updates at normal priority, even on a busy HUD.
        if(snapshot)receive(snapshot);
      });
    }) satisfies WatchField,
    sendField: async (battleId:string, packet:import("./field-duel-simulation").DuelPacket) => {
      const sender=actor.current;
      const result=await jsonRequest<{live:import("./field-duel-simulation").LiveDuel; snapshot:WildsMultiplayerSnapshot|null}>(
        "/api/wilds/multiplayer/battle", {
          method:"POST", headers:{"content-type":"application/json"}, signal:AbortSignal.timeout(8000),
          body:JSON.stringify({roomKey,guestId,battleId,packet})
        });
      if(sender!==actor.current || roomKey!==room.current) throw Error("wilds_duel_changed");
      if(result.snapshot)receive(result.snapshot);
      return result.live;
    },
    submitIntent: (battleId: string, intent: PvpIntent | { type: "concede" }) => post("battle", { battleId, intent, expectedTurn:activeBattle?.turn, intentId: crypto.randomUUID() }),
    dismissBattle,
    refresh
  };
}

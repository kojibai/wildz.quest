"use client";
import { wildzJsonUploadBody } from "../../lib/performance/wildz-json-upload";
import { sameWildzPlayerCoordinate } from "../../lib/receiz/wildz-player-coordinate";

import type { WildsRoamingPresenceUpload } from "./wilds-roaming-presence";

import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createInviteRoom, expirePresence, roomKeyForPosition, type WildsPresence } from "./multiplayer-core";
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
  players: WildsPresence[];
  clusters: WildsAtlasPlayerCluster[];
};

export function sameWildsMultiplayerPresence(left: WildsPresence[], right: WildsPresence[]) {
  if (left.length !== right.length) return false;
  return left.every((player, index) => {
    const candidate = right[index];
    return Boolean(candidate
      && player.playerId === candidate.playerId
      && player.handle === candidate.handle
      && player.style === candidate.style
      && player.x === candidate.x
      && player.z === candidate.z
      && player.status === candidate.status
      && player.lastSeenAt === candidate.lastSeenAt
      && player.activeCard.proofDigest === candidate.activeCard.proofDigest
      && JSON.stringify(player.roamingCreatures ?? []) === JSON.stringify(candidate.roamingCreatures ?? []));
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
    response = await fetch(url, init);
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

export function buildWildsMultiplayerHeartbeatBody(input: {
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
    x: input.x,
    z: input.z,
    heading: input.heading,
    ...(input.roamingCreatures ? { roamingCreatures: input.roamingCreatures.map(({ card, cardAdmission, ...pose }) => ({
      ...pose, ...(cardAlreadyAdmitted ? { cardRef: { assetId: card.id, proofDigest: card.proof.digest } } : { card, ...(cardAdmission ? { cardAdmission } : {}) })
    })) } : {}),
    ...(cardAlreadyAdmitted ? {
      cardRef: { assetId: input.card.id, proofDigest: input.card.proof.digest }
    } : {
      card: input.card,
      ...(input.cardAdmission ? { cardAdmission: input.cardAdmission } : {})
    })
  };
}

export function useWildsMultiplayer(input: {
  enabled: boolean;
  surfaceOpen: boolean;
  style: "female" | "male";
  position: { x: number; z: number };
  activeCard: PortableCardAsset | null;
  cardAdmission: WildzVaultCardMembershipProof | null;
  readRoamingCreatures?: () => readonly WildsRoamingPresenceUpload[];
}) {
  const [guestId, setGuestId] = useState("");
  const [roomOverride, setRoomOverride] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<WildsMultiplayerSnapshot | null>(null);
  const [atlasPresence, setAtlasPresence] = useState<WildsLiveAtlasPresence | null>(null);
  const [selfId, setSelfId] = useState("");
  const [mode, setMode] = useState<"connecting" | "receiz_live" | "local_practice" | "reconnecting">("connecting");
  const [error, setError] = useState("");
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [dismissedBattleIds, setDismissedBattleIds] = useState<Set<string>>(() => new Set());
  const [pageVisible, setPageVisible] = useState(() => typeof document === "undefined" || document.visibilityState === "visible");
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
    return () => document.removeEventListener("visibilitychange", updateVisibility);
  }, []);

  const roomKey = roomOverride ?? roomKeyForPosition("platform", input.position);

  const heartbeat = useCallback(async () => {
    const current = latest.current;
    if (!current.enabled || document.visibilityState !== "visible" || !current.activeCard || !guestId) return;
    const activeCard = current.activeCard;
    if (!shouldAttemptWildsNetwork()) {
      setMode("reconnecting");
      setError(WILDS_MULTIPLAYER_OFFLINE_MESSAGE);
      return;
    }
    if (Date.now() < Math.max(retryAfter.current, heartbeatRetryAfter.current)) return;
    const roamingCreatures = current.readRoamingCreatures?.() ?? [];
    const admissionPin = `${guestId}:${activeCard.id}:${activeCard.proof.digest}:${roamingCreatures.map(item => `${item.card.id}:${item.card.proof.digest}`).join(",")}`;
    try {
      const sendHeartbeat = (cardAlreadyAdmitted: boolean) => jsonRequest<{
        actor: { playerId: string; practice: boolean };
        snapshot: WildsMultiplayerSnapshot;
        publication: { published: boolean; mode: "receiz_live" | "local_practice" | "receiz_recovery_pending" };
      }>("/api/wilds/multiplayer/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: wildzJsonUploadBody(JSON.stringify(buildWildsMultiplayerHeartbeatBody({
          roomKey,
          guestId,
          style: current.style,
          x: current.position.x,
          z: current.position.z,
          heading: 0,
          card: activeCard,
          cardAdmission: current.cardAdmission,
          roamingCreatures
        }, cardAlreadyAdmitted)))
      });
      const compactHeartbeat = admittedHeartbeatCards.current.has(admissionPin);
      let result: Awaited<ReturnType<typeof sendHeartbeat>>;
      try {
        result = await sendHeartbeat(compactHeartbeat);
      } catch (cause) {
        if (!compactHeartbeat
          || !(cause instanceof Error)
          || !(["wilds_multiplayer_card_required", "wilds_roaming_card_required"].includes(cause.message))) throw cause;
        // Serverless instances do not share the compact admission cache. Heal a
        // cold-instance miss immediately with the full verified card and never
        // surface this expected protocol retry as a connection failure.
        admittedHeartbeatCards.current.delete(admissionPin);
        result = await sendHeartbeat(false);
      }
      if (admittedHeartbeatCards.current.size >= 128) admittedHeartbeatCards.current.delete(admittedHeartbeatCards.current.values().next().value!);
      admittedHeartbeatCards.current.add(admissionPin);
      setSelfId(result.actor.playerId);
      const requiresAttention = result.snapshot.challenges.some((challenge) => (
        challenge.opponentId === result.actor.playerId && challenge.state === "offered"
      )) || result.snapshot.battles.some((battle) => (
        Boolean(battle.players[result.actor.playerId]) && battle.phase !== "settled"
      )) || (result.snapshot.roamingEncounters ?? []).some(notice => sameWildzPlayerCoordinate(notice.defenderId, result.actor.playerId));
      // The global atlas owns passive world discovery. Keep room detail only
      // while its UI is open or an incoming interaction needs attention, so a
      // routine self-heartbeat cannot rerender the game every 2.5 seconds.
      if (latest.current.surfaceOpen || requiresAttention) {
        startTransition(() => {
          setSnapshot((prior) => prior?.revision === result.snapshot.revision ? prior : result.snapshot);
        });
      }
      // A server-accepted heartbeat is shared internet presence. Publication
      // controls durability; it does not decide whether other players see it.
      setMode("receiz_live");
      setError("");
      heartbeatRetryAfter.current = 0;
      retryAfter.current = 0;
    } catch (cause) {
      if (cause instanceof Error && cause.message === "wilds_multiplayer_card_required") admittedHeartbeatCards.current.delete(admissionPin);
      // A room boundary restarts the heartbeat. Do not rebuild a full, rejected
      // admission on every crossing, or suspend the atlas and room reads.
      if (shouldBackOffWildsHeartbeat(cause)) heartbeatRetryAfter.current = Date.now() + WILDS_NETWORK_RETRY_BACKOFF_MS;
      const opaqueFailure = isOpaqueWildsNetworkFailure(cause);
      if (opaqueFailure) retryAfter.current = Date.now() + WILDS_NETWORK_RETRY_BACKOFF_MS;
      const offline = !shouldAttemptWildsNetwork() || opaqueFailure;
      setMode("reconnecting");
      setError(wildsNetworkFailureMessage(cause, "multiplayer", !offline));
    }
  }, [guestId, roomKey]);

  useEffect(() => {
    if (!input.enabled || !pageVisible) return;
    let stopped = false;
    let timer: number | null = null;
    const tickHeartbeat = () => {
      if (stopped) return;
      void heartbeat().finally(() => {
        if (!stopped) timer = window.setTimeout(tickHeartbeat, WILDS_MULTIPLAYER_HEARTBEAT_MS);
      });
    };
    tickHeartbeat();
    return () => {
      stopped = true;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [heartbeat, input.enabled, pageVisible]);

  const refresh = useCallback(async () => {
    if (!input.enabled || !guestId) return;
    if (!shouldAttemptWildsNetwork()) {
      setMode("reconnecting");
      setError(WILDS_MULTIPLAYER_OFFLINE_MESSAGE);
      return;
    }
    if (Date.now() < retryAfter.current) return;
    try {
      const result = await jsonRequest<{ snapshot: WildsMultiplayerSnapshot }>(`/api/wilds/multiplayer/snapshot?room=${encodeURIComponent(roomKey)}`);
      setSnapshot((current) => current?.revision === result.snapshot.revision ? current : result.snapshot);
      setMode(current => current === "reconnecting" ? "connecting" : current);
      setError("");
      retryAfter.current = 0;
    } catch (cause) {
      const opaqueFailure = isOpaqueWildsNetworkFailure(cause);
      if (opaqueFailure) retryAfter.current = Date.now() + WILDS_NETWORK_RETRY_BACKOFF_MS;
      const offline = !shouldAttemptWildsNetwork() || opaqueFailure;
      setMode("reconnecting");
      setError(wildsNetworkFailureMessage(cause, "multiplayer", !offline));
    }
  }, [guestId, input.enabled, roomKey]);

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
      return players.length === previous.players.length ? previous : { ...previous, players };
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
      const result = await jsonRequest<WildsLiveAtlasPresence>(`/api/wilds/atlas?${params.toString()}`, { cache: "no-store", signal });
      if (signal.aborted) return;
      const { players = [], clusters = [] } = result;
      startTransition(() => {
        setAtlasPresence(previous => {
          if (signal.aborted) return previous;
          const sameClusters = previous?.clusters.length === clusters.length && clusters.every((cluster, index) => {
            const prior = previous.clusters[index];
            return prior?.id === cluster.id && prior.count === cluster.count;
          });
          return previous && sameClusters && sameWildsMultiplayerPresence(previous.players, players)
            ? previous : { players, clusters };
        });
      });
    } catch (cause) {
      if (!signal.aborted && isOpaqueWildsNetworkFailure(cause)) {
        atlasRetryAfter.current = Date.now() + WILDS_NETWORK_RETRY_BACKOFF_MS;
      }
      // Retain the last short-lived atlas projection until the next heartbeat.
      // Server-side TTL enforcement prevents stale players from reappearing.
    }
  }, [guestId]);

  useEffect(() => {
    if (!input.enabled || !pageVisible) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: number | null = null;
    let running = false;
    const tickPresence = () => {
      if (signal.aborted || running) return;
      running = true;
      void refreshGlobalPresence(signal).finally(() => {
        running = false;
        if (!signal.aborted) timer = window.setTimeout(tickPresence, WILDS_GLOBAL_PRESENCE_REFRESH_MS);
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
  }, [input.enabled, pageVisible, refreshGlobalPresence]);

  useEffect(() => {
    if (!input.surfaceOpen || !pageVisible) return;
    // Opening the room surface requests its exact interaction state without
    // controlling whether the player exists in the living world.
    void refresh();
  }, [input.surfaceOpen, pageVisible, refresh]);

  const post = useCallback(async (path: "message" | "challenge" | "battle", body: Record<string, unknown>) => {
    try {
      if (!latest.current.enabled) throw new Error("wilds_multiplayer_session_required");
      if (!guestId) throw new Error("wilds_guest_identity_required");
      const result = await jsonRequest<{ snapshot: WildsMultiplayerSnapshot }>(`/api/wilds/multiplayer/${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...body, roomKey, guestId })
      });
      setSnapshot((current) => current?.revision === result.snapshot.revision ? current : result.snapshot);
      return result.snapshot;
    } catch (cause) {
      throw new Error(wildsNetworkFailureMessage(cause, "multiplayer"));
    }
  }, [guestId, roomKey]);

  const createInviteLink = useCallback(async () => {
    const room = roomKey.startsWith("invite:") ? roomKey : createInviteRoom(selfId || guestId, input.position, input.activeCard?.manifest.variant.kaiPulse ?? new Date().toISOString());
    setRoomOverride(room);
    const url = new URL(window.location.href);
    url.searchParams.set("wildsJoin", room);
    url.searchParams.set("wildsX", String(Math.round(input.position.x * 100) / 100));
    url.searchParams.set("wildsZ", String(Math.round(input.position.z * 100) / 100));
    url.hash = "play";
    window.history.replaceState(window.history.state, "", url);
    return url.toString();
  }, [guestId, input.activeCard, input.position, roomKey, selfId]);

  const globalPlayers = atlasPresence?.players ?? EMPTY_GLOBAL_PLAYERS;
  const visiblePeers = useMemo(() => {
    const newestByPlayer = new Map<string, WildsPresence>();
    const roomPlayers = input.surfaceOpen ? snapshot?.players ?? [] : [];
    for (const player of [...roomPlayers, ...globalPlayers]) {
      const current = newestByPlayer.get(player.playerId);
      if (!current || Date.parse(player.lastSeenAt) > Date.parse(current.lastSeenAt)) newestByPlayer.set(player.playerId, player);
    }
    return [...newestByPlayer.values()]
    .filter((player) => player.playerId !== selfId && player.status !== "private")
  }, [globalPlayers, input.surfaceOpen, selfId, snapshot?.players]);
  const remotePlayers=useMemo(()=>{
    // The open roster needs distance order. Movement uses local point queries
    // so the map, messenger and minimap can retain the last atlas snapshot.
    if(!input.surfaceOpen || visiblePeers.length<2) return visiblePeers;
    const squared=(p:WildsPresence)=>(p.x-input.position.x)**2+(p.z-input.position.z)**2;
    return [...visiblePeers].sort((a,b)=>squared(a)-squared(b));
  },[visiblePeers,input.surfaceOpen,input.position.x,input.position.z]);
  const selectedPlayer = selectedPlayerId ? remotePlayers.find((player) => player.playerId === selectedPlayerId) ?? null : null;
  const selectPlayer = useCallback((player: WildsPresence | null) => setSelectedPlayerId(player?.playerId ?? null), []);
  const activeBattle = snapshot?.battles.find((battle) => battle.phase === "active" && Boolean(battle.players[selfId]))
    ?? snapshot?.battles.find((battle) => battle.phase === "settled" && Boolean(battle.players[selfId]) && !dismissedBattleIds.has(battle.id))
    ?? null;
  const incomingChallenge = snapshot?.challenges.find((challenge) => challenge.opponentId === selfId && challenge.state === "offered") ?? null;

  return {
    guestId,
    roomKey,
    selfId,
    mode,
    error,
    snapshot,
    atlasPresence,
    remotePlayers,
    selectedPlayer,
    selectedPlayerId,
    selectPlayer,
    activeBattle,
    incomingChallenge,
    createInviteLink,
    sendMessage: (text: string) => post("message", { text }),
    offerChallenge: (opponentId: string, mode: "friendly" | "card_stake" | "money_stake" = "friendly") => post("challenge", { action: "offer", opponentId, mode, card: input.activeCard, cardAdmission: input.cardAdmission }),
    answerChallenge: (challengeId: string, action: "accept" | "decline") => post("challenge", { action, challengeId, card: input.activeCard, cardAdmission: input.cardAdmission }),
    submitIntent: (battleId: string, intent: PvpIntent) => post("battle", { battleId, intent, intentId: `${selfId}:${battleId}:${activeBattle?.turn ?? 0}:${crypto.randomUUID()}` }),
    dismissBattle: (battleId: string) => setDismissedBattleIds((current) => new Set(current).add(battleId)),
    refresh
  };
}

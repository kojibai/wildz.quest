"use client";
import {persistWildsOrdinaryMaterialAdmission,type WildsOrdinaryMaterialAdmission,type WildsMaterialAdmissionFence} from "./wilds-material-edge-admission";
import { prepareReceivedWildsWorldProofs } from "./wilds-received-proof-immutability";
import { emitWildsPlaytestDuration } from "./wilds-playtest-events";
import {preserveWildsClearanceHistory} from "./wilds-building-clearance";
import type { BuildSignals } from "./wilds-building-notices";
import { createWildsWorldRefreshCoordinator } from "./wilds-world-refresh-coordinator";
import type { WildsBurrowRequest } from "./wilds-burrow";
import { settleWildsBuild } from "./wilds-steward-build-settlement";
import { playerStewardBuilder } from "./wilds-steward-construction";
import type { WildsActivityEntry } from "./wallet/wilds-activity-history";
import { projectWildsStoryActivity } from "./wilds-story-activity";
import { resolveWildsCraftWorkstation } from "./wilds-construction-function";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { sha256PortableBasis, type PortableCardAsset } from "./portable-card";
import type { WildzVaultCardMembershipProof } from "@/lib/receiz/wildz-vault-card-admission";
import type { WildsWorldCommand } from "./wilds-world-service";
import { WILDS_WORLD_ID, type WildsWorldEvent } from "./wilds-world-event";
import { initialWildsWorldProjection, wildsMaterialCustodian, type WildsWorldProjection } from "./wilds-world-state";
import type { WildsWorldSnapshot } from "./wilds-world-record";
import type { WildsRaidIntent } from "./wilds-raid-encounter";
import type { WildsGameplayVerb } from "./wilds-saga-types";
import type { WildsRegenerativeGroveV1 } from "./wilds-regenerative-grove";
import type { WildsLivingOperationPlanV1 } from "./wilds-living-operation";
import { admitWildsEmission, previewWildsEmission, type WildsWorldEmissionProofV1 } from "./wilds-world-emission";
import type { WildsResourceLotV1 } from "./wilds-resource-lot";
import type { WildsResourceSource } from "./wilds-resource-authority";
import type { WildsCreatureMandateV1 } from "./wilds-creature-mandate";
import { completeWildsConstructionSite, contributeWildsConstructionSite, createWildsConstructionSite, type WildsConstructionBlueprint } from "./wilds-construction-site";
import {
  createWildsMaterialHarvest,
  createWildsStewardHarvestOperation,
  createWildsStewardPhiAward,
  createWildsStewardStructureOperation,
  createWildsStewardTool,
  createWildsStewardToolOperation,
  createWildsTrailCache,
  createWildsTrailBridge,
  createWildsTrailShelter,
  createWildsWorkstation,
  wildsMaterialContributorReceizIds,
  type WildsStewardToolKind
} from "./wilds-steward-construction";
import {frameTerrain} from "./wilds-addressed-terrain";
import type {WorldPoint} from "./wilds-world-frame";
import { isWildsEdgeAdmittedCommand, isWildsEdgeImmediateConstructionCommand, worldCommandRequiresCard } from "./wilds-world-authority";
import type { WildsCityCommand } from "./wilds-city";
import { mergeWildsAtlasSource, withoutUnqualifiedCivicWorld, type WildsAtlasSourceProjection } from "./wilds-atlas-receiz-projection";
import { isWildsCivicCommand } from "./wilds-civic-command";
import { wildzNativeApplicationId } from "@/lib/receiz/wildz-native-application";
import type { createWildsAtlasSource, WildsAtlasSourceRuntime } from "@/lib/receiz/wilds-atlas-source";
import { withWildsWorldCommandKai, verifyWildsWorldCommandKai } from "./wilds-world-authority";
import { deriveKaiKlokMomentFromUPulse } from "./kai-klok-moment";
import { createKaiTemporalRoot } from "./kai-temporal-root";
import { publishActiveWildsWorldWithIdentityProof } from "@/lib/receiz/wilds-world-identity-publication";
import {
  createWildsWorldEdgeAdmissionQueue,
  preserveWildsConstructionHistory,
  prepareWildsWorldOutboxPublication,
  bindWildsCrewOutboxIdentity,
  reconcileWildsWorldOutboxProjection,
  type WildsWorldOutboxEntry
} from "./wilds-world-outbox";
import { createWildsSessionRestore } from "./wilds-session-restore";
import { projectWildsWorldOutboxAsync, prepareAndPersistWildsWorldOutboxEntryAsync, prepareWildsWorldOutboxEntryAsync, restoreWildsWorldEdgeSource, acknowledgeWildsWorldCommand, acknowledgeWildsWorldPublication, persistWildsWorldCommand, readWildsWorldOutbox } from "./wilds-world-work-client";
import {
  shouldAttemptWildsNetwork,
  isOpaqueWildsNetworkFailure,
  WILDS_NETWORK_RETRY_BACKOFF_MS,
  WILDS_WORLD_OFFLINE_MESSAGE,
  wildsNetworkFailureMessage
} from "./wilds-network-status";
import { createWildsSourceAuthorityProjection, planWildsMaterialHarvest, replanQueuedWildsMaterialHarvest } from "./wilds-source-work-authority";
import { wildsWorldSourceEmission } from "./wilds-world-genesis";
import type { WildsOwnedWorldAdditions } from "./game-state";
import { mergeWildsOwnedWorldAdditions } from "./wilds-player-world-additions";
import { preserveWildsResourcePackageHistory } from "./wilds-resource-package-continuity";
import {mergeQualifiedWildsResourceWorldV128} from './wilds-resource-application-world-v128';

import { publishWildsConstructionEntry } from "./wilds-construction-publication";
import type { WildsBlueprintPlacement } from "./wilds-world-construction";
import type { WildsConstructionPlacementRequest } from "./wilds-construction-placement";

export function acceptWildsWorldSnapshot(current: WildsWorldProjection | null, candidate: WildsWorldProjection, owned?: WildsOwnedWorldAdditions) {
  const started = performance.now();
  try {
    if (owned) candidate = mergeWildsOwnedWorldAdditions(candidate, owned);
    if (current && candidate.revision < current.revision) return current;
    return current ? preserveWildsResourcePackageHistory(current, preserveWildsConstructionHistory(current, candidate)) : candidate;
  } finally { emitWildsPlaytestDuration('world-adopt', performance.now() - started); }
}

export function buildWildsWorldCommandBody(
  guestId: string,
  command: WildsWorldCommand,
  card?: PortableCardAsset,
  cardAdmission?: WildzVaultCardMembershipProof | null
) {
  return card
    ? { guestId, command, card, ...(cardAdmission ? { cardAdmission } : {}) }
    : { guestId, command };
}

export function assertWildsWorldCommandCardAuthority(command:Pick<WildsWorldCommand,'type'>,authorityCard:PortableCardAsset|null,hasBeforeAdmit:boolean){
 if(hasBeforeAdmit&&!authorityCard&&command.type!=='creation.construct'&&command.type!=='creation.evolve'&&command.type!=='creation.action')throw new Error('wilds_crew_worker_card_required');
}

function validWildsWorldProjection(projection: WildsWorldProjection | undefined) {
  return projection?.schema === "receiz.wilds_world_projection.v3"
    && projection.worldId === WILDS_WORLD_ID
    && Number.isSafeInteger(projection.revision)
    && projection.revision >= 0;
}

export function parseWildsWorldSnapshotResponse(value: unknown): WildsWorldSnapshot {
  if (!value || typeof value !== "object") throw new Error("wilds_world_snapshot_invalid");
  const response = value as Record<string, unknown>;
  const projection = response.projection as WildsWorldProjection | undefined;
  const mode = response.mode;
  if (response.ok !== true || !validWildsWorldProjection(projection) || (mode !== "receiz_live" && mode !== "kai_live" && mode !== "local_practice")) {
    throw new Error("wilds_world_snapshot_invalid");
  }
  return { projection: withoutUnqualifiedCivicWorld(projection!), mode };
}

export type WildsWorldClientMode = "connecting" | "receiz_live" | "kai_live" | "local_practice" | "receiz_recovery_pending" | "reconnecting";
export type WildsWorldCommandMode = Extract<WildsWorldClientMode, "receiz_live" | "kai_live" | "local_practice" | "receiz_recovery_pending">;

export function wildsWorldModeAfterRequestFailure(
  offline: boolean,
  currentMode: WildsWorldClientMode
): WildsWorldClientMode {
  if (offline) return "receiz_recovery_pending";
  return currentMode === "receiz_live" || currentMode === "kai_live" ? currentMode : "reconnecting";
}

export function wildsWorldModeAfterConfirmedBootstrap(mode: WildsWorldClientMode): WildsWorldClientMode {
  return mode === "connecting" ? "kai_live" : mode;
}

export function shouldQueueWildsWorldCommandLocally(input: Readonly<{
  commandPending: boolean;
  networkEnabled: boolean;
  networkAvailable: boolean;
  canonicalAvailable: boolean;
}>) {
  return input.commandPending || !input.networkEnabled || !input.networkAvailable || !input.canonicalAvailable;
}

export function shouldSynchronizeWildsWorldCommandAfterPaint(command: Pick<WildsWorldCommand, "type">) {
  return command.type === "resource.material.harvest" || isWildsEdgeAdmittedCommand(command);
}

export function scheduleWildsWorldBackgroundSync(task: () => void) {
  if (typeof window === "undefined") {
    queueMicrotask(task);
    return;
  }
  window.requestAnimationFrame(() => window.setTimeout(task, 0));
}

export function parseWildsWorldCommandResponse(value: unknown): { projection: WildsWorldProjection; mode: WildsWorldCommandMode } {
  if (!value || typeof value !== "object") throw new Error("wilds_world_command_response_invalid");
  const response = value as Record<string, unknown>;
  const projection = response.projection as WildsWorldProjection | undefined;
  const mode = response.mode;
  if (response.ok !== true || !validWildsWorldProjection(projection) || (mode !== "receiz_live" && mode !== "kai_live" && mode !== "local_practice" && mode !== "receiz_recovery_pending")) {
    throw new Error("wilds_world_command_response_invalid");
  }
  return { projection: withoutUnqualifiedCivicWorld(projection!), mode };
}

/** Run the refresh transaction independently of React's presentation state. */
export async function refreshWildsWorldClient(input: {
  current: () => WildsWorldProjection;
  currentMode: () => WildsWorldClientMode;
  networkAvailable: () => boolean;
  readPending: () => Promise<WildsWorldOutboxEntry[]>;
  requestSnapshot: () => Promise<WildsWorldSnapshot>;
  adopt: (projection: WildsWorldProjection) => WildsWorldProjection;
  flush: (projection: WildsWorldProjection, mode: WildsWorldCommandMode) => Promise<{ projection: WildsWorldProjection; mode: WildsWorldClientMode }>;
}): Promise<{ projection?: WildsWorldProjection; mode: WildsWorldClientMode; error: string; retryAfter?: number } | null> {
  if (!input.networkAvailable()) {
    return { mode: "receiz_recovery_pending", error: WILDS_WORLD_OFFLINE_MESSAGE };
  }
  try {
    const pending = await input.readPending();
    if (pending.some((entry) => isWildsEdgeImmediateConstructionCommand(entry.command))) await input.flush(input.current(), "receiz_live");
    const snapshot = await input.requestSnapshot();
    const projection = input.adopt(snapshot.projection);
    const flushed = await input.flush(projection, snapshot.mode);
    const remaining = await input.readPending();
    return {
      projection: flushed.projection,
      mode: remaining.length ? "receiz_recovery_pending" : flushed.mode,
      error: remaining.length ? "Your work is admitted here and will keep syncing globally in the background." : "",
      retryAfter: 0
    };
  } catch (cause) {
    if ((cause as Error).name === "AbortError") return null;
    const opaqueFailure = isOpaqueWildsNetworkFailure(cause);
    const offline = !input.networkAvailable() || opaqueFailure;
    return {
      mode: wildsWorldModeAfterRequestFailure(offline, input.currentMode()),
      error: wildsNetworkFailureMessage(cause, "world", !offline),
      ...(opaqueFailure ? { retryAfter: Date.now() + WILDS_NETWORK_RETRY_BACKOFF_MS } : {})
    };
  }
}

/** Present an available bootstrap immediately through the normal admission
 * boundary. Account recovery continues independently, preserving its history. */
export async function startWildsWorldClient(input: {
  initialProjection?: WildsWorldProjection | null;
  cancelled: () => boolean;
  adopt: (projection: WildsWorldProjection) => WildsWorldProjection;
  current: () => WildsWorldProjection;
  publish: (projection: WildsWorldProjection) => void;
  restore: () => Promise<unknown>;
  refresh?: () => Promise<unknown>;
}) {
  if (input.cancelled()) return;
  if (input.initialProjection && validWildsWorldProjection(input.initialProjection)) {
    input.publish(input.adopt(withoutUnqualifiedCivicWorld(input.initialProjection)));
  }
  await input.restore();
  if (input.cancelled()) return;
  input.publish(input.current());
  await input.refresh?.();
}

// Long-lived world callbacks read these listeners through the existing refs.
// Keep obsolete listener closures out of the captured world inputs.
export function useWildsWorld({onActivity, onAdmittedCommand, admitResourceSourceCommand, openAtlasRuntime, ...input}: {
  buildSignals?: BuildSignals;
  onAdmittedCommand?: (entry: WildsWorldOutboxEntry, groveMandate?: WildsCreatureMandateV1) => void | Promise<void>;
  admitResourceSourceCommand?: (entry:WildsWorldOutboxEntry,beforeAdmit?: WildsMaterialAdmissionFence)=>Promise<Readonly<{projection:WildsWorldProjection;events:readonly WildsWorldEvent[];entry?:WildsWorldOutboxEntry;beforeApply?:()=>Promise<void>;afterAdmit?:()=>Promise<void>}>|WildsOrdinaryMaterialAdmission|null>;
  atlasVisible?: boolean;
  openAtlasRuntime?: () => Promise<WildsAtlasSourceRuntime>;
  onActivity?: (activity: WildsActivityEntry) => void;
  enabled: boolean;
  networkEnabled: boolean;
  actorId: string;
  guestId: string;
  kaiUPulse: number;
  readKaiUPulse?: () => number;
  activeCard: PortableCardAsset | null;
  cardAdmission: WildzVaultCardMembershipProof | null;
  initialSnapshot?: { projection: WildsWorldProjection; mode: "receiz_live" | "kai_live" } | null;
  ownedWorldAdditions?: WildsOwnedWorldAdditions;
  authorizeLivingWorld?: (input: Readonly<{
    operationId: string;
    planDigest: string;
    semanticIdempotencyKey: string;
    amountPhiMicro: string;
  }>) => Promise<unknown>;
}) {
  const activityListener = useRef(onActivity);
  activityListener.current = onActivity;
  const commandListener = useRef(onAdmittedCommand);commandListener.current=onAdmittedCommand;
  const resourceSourceListener=useRef(admitResourceSourceCommand);resourceSourceListener.current=admitResourceSourceCommand;
  const atlasRuntime = useRef(openAtlasRuntime);
  atlasRuntime.current = openAtlasRuntime;
  const atlasSource = useRef<{ actorId: string; source?: Promise<ReturnType<typeof createWildsAtlasSource>>; verified?: WildsAtlasSourceProjection }>({ actorId: input.actorId });
  if (atlasSource.current.actorId !== input.actorId) atlasSource.current = { actorId: input.actorId };
  const atlasScope = atlasSource.current;
  const resourceSourceWorld=useRef<WildsWorldProjection|null>(null);
  const groveCaptureMandates=useRef(new Map<string,WildsCreatureMandateV1>());
  const ownedWorldAdditions = useRef(input.ownedWorldAdditions);
  ownedWorldAdditions.current = input.ownedWorldAdditions;
  const [snapshot, setSnapshot] = useState<WildsWorldProjection | null>(() => mergeWildsOwnedWorldAdditions(
    input.initialSnapshot ? withoutUnqualifiedCivicWorld(input.initialSnapshot.projection) : createWildsSourceAuthorityProjection(),
    input.ownedWorldAdditions ?? { constructionSites: {}, structures: {}, harvestedSources: {}, materialLots: {}, materialCustody: {}, consumedMaterialLots: {}, reservedMaterialLots: {}, storedMaterialLots: {} }
  ));
  const [mode, setMode] = useState<WildsWorldClientMode>(() => input.initialSnapshot?.mode ?? "connecting");
  const currentMode = useRef(mode);
  currentMode.current = mode;
  const [error, setError] = useState("");
  const [pendingCommand, setPendingCommand] = useState<string | null>(null);
  const commandPending = useRef(false);
  const canonicalSnapshot = useRef<WildsWorldProjection | null>(null);
  const controllers = useRef(new Set<AbortController>());
  const clientActive = useRef(true);
  const retryAfter = useRef(0);
  const authorizeLivingWorld = input.authorizeLivingWorld;
  const edge = useRef<{ actorId: string; queue: ReturnType<typeof createWildsWorldEdgeAdmissionQueue>; refresh: ReturnType<typeof createWildsWorldRefreshCoordinator> } | null>(null);
  if (!edge.current || edge.current.actorId !== input.actorId) {
    resourceSourceWorld.current=null;
    edge.current = { actorId: input.actorId, refresh: createWildsWorldRefreshCoordinator(), queue: createWildsWorldEdgeAdmissionQueue({
      initialProjection: snapshot ?? createWildsSourceAuthorityProjection(),
      prepare: prepareWildsWorldOutboxEntryAsync,
      prepareAndPersist: prepareAndPersistWildsWorldOutboxEntryAsync,
      persist: async (entry) => {
        try { await persistWildsWorldCommand(entry); }
        catch (cause) { throw new Error("wilds_world_local_persistence_failed", { cause }); }
      },
      onAdmitted: (projection, entry, events, constitution) => {
        canonicalSnapshot.current = projection;
        setSnapshot((current) => acceptWildsWorldSnapshot(current, projection, ownedWorldAdditions.current));
        for (const event of events) {
          if (event.actorId !== entry.actorId) continue;
          activityListener.current?.(projectWildsStoryActivity(event, constitution));
        }
      }
    }) };
  }
  const edgeQueue = edge.current.queue;
  const adoptSnapshot = useCallback((projection: WildsWorldProjection) => {
    let candidate = acceptWildsWorldSnapshot(null, projection, ownedWorldAdditions.current);
    if (resourceSourceWorld.current) candidate = mergeQualifiedWildsResourceWorldV128(candidate, resourceSourceWorld.current);
    if (atlasScope.verified) candidate = mergeWildsAtlasSource(candidate, atlasScope.verified);
    return edgeQueue.adopt(candidate);
  }, [atlasScope, edgeQueue]);
  const getAtlasSource = useCallback(() => {
    if (!atlasScope.source) {
      const applicationId = wildzNativeApplicationId();
      atlasScope.source = Promise.all([import("@/lib/receiz/wilds-atlas-source"), import("@/lib/receiz/wildz-active-identity")])
        .then(([source, custody]) => source.createWildsAtlasSource({ applicationId, database: custody.defaultContinuityDatabase }));
    }
    return atlasScope.source;
  }, [atlasScope]);
  const adoptAtlasSource = useCallback((verified: WildsAtlasSourceProjection) => {
    if (!clientActive.current || atlasSource.current !== atlasScope || atlasScope.verified === verified) return;
    atlasScope.verified = verified;
    const projection = adoptSnapshot(edgeQueue.current());
    setSnapshot(current => acceptWildsWorldSnapshot(current, projection));
  }, [adoptSnapshot, atlasScope, edgeQueue]);
  const refreshAtlas = useCallback(async (cancelled: () => boolean = () => false, nearby = false) => {
    if (!input.enabled || (!input.atlasVisible && !nearby)) return;
    try {
      const source = await getAtlasSource();
      const held = await source.restore();
      if (!cancelled()) adoptAtlasSource(held);
      if (!cancelled() && input.networkEnabled && shouldAttemptWildsNetwork() && atlasRuntime.current) {
        const verified = await source.refresh(await atlasRuntime.current());
        if (!cancelled()) adoptAtlasSource(verified);
      }
    } catch { /* Held play and the Atlas stay available during transport outages. */ }
  }, [adoptAtlasSource, getAtlasSource, input.atlasVisible, input.enabled, input.networkEnabled]);
  useEffect(() => {
    if (!input.enabled) return;
    let active = true;
    const onOnline = () => { void refreshAtlas(() => !active, true); };
    if (input.atlasVisible) onOnline();
    window.addEventListener("online", onOnline);
    return () => {
      active = false;
      window.removeEventListener("online", onOnline);
    };
  }, [input.atlasVisible, input.enabled, refreshAtlas]);
  const refreshAtlasOnFocus = useRef(refreshAtlas);
  refreshAtlasOnFocus.current = refreshAtlas;
  const adoptApplicationResourceWorld=useCallback((qualifiedSource:WildsWorldProjection,events:readonly WildsWorldEvent[]=[])=>{
    const projection=mergeQualifiedWildsResourceWorldV128(edgeQueue.current(),qualifiedSource);
    resourceSourceWorld.current=qualifiedSource;edgeQueue.adopt(projection);canonicalSnapshot.current=projection;
    setSnapshot(current=>mergeQualifiedWildsResourceWorldV128(current,qualifiedSource));
    for(const event of events)activityListener.current?.(projectWildsStoryActivity(event));
    return projection;
  },[edgeQueue]);
  const currentApplicationResourceSource = useCallback(() => resourceSourceWorld.current, []);

  const projectPending = useCallback((base: WildsWorldProjection, entries: WildsWorldOutboxEntry[], adopt = false) => reconcileWildsWorldOutboxProjection({
    base, entries, actorId: input.actorId, current: edgeQueue.current,
    project: projectWildsWorldOutboxAsync, adopt: adopt ? adoptSnapshot : projection => projection,
    cancelled: () => !clientActive.current || edge.current?.queue !== edgeQueue
  }), [adoptSnapshot, edgeQueue, input.actorId]);

  const adoptServerWorld = useCallback((projection: WildsWorldProjection) => {
    if (!validWildsWorldProjection(projection)) throw Error('wilds_world_projection_invalid');
    canonicalSnapshot.current = projection;
    const admitted = adoptSnapshot(projection);
    setSnapshot(current => acceptWildsWorldSnapshot(current, admitted, ownedWorldAdditions.current));
    return admitted;
  }, [adoptSnapshot]);


  const restoreSession = useMemo(() => createWildsSessionRestore(async () => {
    const restored = await restoreWildsWorldEdgeSource(edgeQueue.current(), input.actorId);
    if (edge.current?.queue !== edgeQueue) throw new Error("wilds_world_session_changed");
    adoptSnapshot(restored);
  }), [adoptSnapshot, edgeQueue, input.actorId]);

  const request = useCallback(async (url: string, init?: RequestInit) => {
    const controller = new AbortController();
    controllers.current.add(controller);
    try {
      const response = await fetch(url, { ...init, signal: controller.signal });
      const value = await response.json().catch(() => null) as Record<string, unknown> | null;
      if (!response.ok || !value) {
        const error = new Error(typeof value?.error === "string" ? value.error : "wilds_world_request_failed") as Error & { status?: number };
        error.status = response.status;
        throw error;
      }
      if (value.projection) await prepareReceivedWildsWorldProofs(value.projection, { cancelled: () => controller.signal.aborted });
      controller.signal.throwIfAborted();
      return value;
    } finally {
      controllers.current.delete(controller);
    }
  }, []);

  const buildSignals = input.buildSignals;
  const sendEntry = useCallback(async (entry: WildsWorldOutboxEntry) => {
    const isCivic = isWildsCivicCommand(entry.command);
    const anchoredInAtlas = Boolean(entry.admittedSource?.checkpoint?.projection.cities || entry.admittedSource?.checkpoint?.projection.clans);
    if (isCivic || anchoredInAtlas && isWildsEdgeImmediateConstructionCommand(entry.command)) {
      const open = atlasRuntime.current;
      if (!open) throw Error("wilds_atlas_authority_unavailable");
      const source = await getAtlasSource();
      const runtime = await open();
      adoptAtlasSource(await (isCivic ? source.publish(entry, runtime) : source.observeBuilding(entry, runtime)));
      buildSignals?.published("atlas", entry.command.commandId);
      return { projection: edgeQueue.current(), mode: "receiz_live" as const, commandId: entry.command.commandId, globallyPublished: true };
    }
    if (isWildsEdgeImmediateConstructionCommand(entry.command)) {
      const result = await publishWildsConstructionEntry(entry, `${window.location.origin}/api/wilds/world/snapshot`);
      buildSignals?.published("world",entry.command.commandId);
      return result;
    }
    const receizExecution = (entry.command.type === "grove.act"
      || entry.command.type === "resource.material.harvest"
      || entry.command.type === "structure.trail-shelter.build"
      || entry.command.type === "structure.trail-bridge.build"
      || entry.command.type === "structure.steward-workbench.build"
      || entry.command.type === "structure.trail-cache.build"
      || entry.command.type === "construction.site.work"
      || entry.command.type === "tool.steward.craft") && entry.command.operation && entry.command.amountPhiMicro && entry.command.amountPhiMicro !== "0"
      ? await authorizeLivingWorld?.({
          operationId: entry.command.operation.operationId,
          planDigest: entry.command.operation.planDigest,
          semanticIdempotencyKey: entry.command.operation.semanticIdempotencyKey,
          amountPhiMicro: entry.command.amountPhiMicro
        })
      : undefined;
    const value = await request("/api/wilds/world/command", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        guestId: entry.guestId,
        command: entry.command,
        ...(entry.card ? { card: entry.card } : {}),
        ...(entry.cardAdmission ? { cardAdmission: entry.cardAdmission } : {}),
        ...(receizExecution ? { receizExecution } : {})
      })
    });
    const publication = value.publication as Record<string, unknown> | undefined;
    let globallyPublished = publication?.published === true || value.mode === "local_practice";
    if (publication?.required === "identity_proof" && publication.published === false) {
      await publishActiveWildsWorldWithIdentityProof(publication.draft);
      globallyPublished = true;
    }
    const parsed = parseWildsWorldCommandResponse(value);
    if (globallyPublished && value.mode !== "local_practice" && /^(construction|structure)\./.test(entry.command.type)) {
      buildSignals?.published("world",entry.command.commandId);
    }
    return { ...parsed, commandId: entry.command.commandId, globallyPublished };
  }, [adoptAtlasSource, authorizeLivingWorld, buildSignals, edgeQueue, getAtlasSource, request]);

  const flushOutbox = useCallback(async (base: WildsWorldProjection, initialMode: WildsWorldCommandMode) => {
    if (commandPending.current) {
      const entries = await readWildsWorldOutbox(input.actorId);
      return { projection: await projectPending(base, entries), mode: initialMode as WildsWorldClientMode };
    }
    commandPending.current = true;
    let canonical = base;
    let nextMode: WildsWorldClientMode = initialMode;
    let entries: WildsWorldOutboxEntry[] = [];
    try {
      entries = await readWildsWorldOutbox(input.actorId);
      for (const queued of entries) {
        if (!shouldAttemptWildsNetwork()) break;
        const entry = prepareWildsWorldOutboxPublication(queued, command => replanQueuedWildsMaterialHarvest({
          projection: canonical, source: command.source, actorId: input.actorId, actorPosition: command.actorPosition,
          kaiUPulse: command.kai?.uPulse ?? command.operation?.kaiUPulse ?? 0, commandId: command.commandId,
          card: queued.card, mandate: command.mandate, kai: command.kai
        }));
        let parsed;
        try { parsed = await sendEntry(entry); } catch (error) {
          if (!isWildsCivicCommand(entry.command)) throw error;
          // Its exact local event remains queued until qualified distribution can resume.
          continue;
        }
        if ("commandId" in parsed && parsed.commandId !== queued.command.commandId) throw new Error("wilds_world_published_head_mismatch");
        canonical = acceptWildsWorldSnapshot(edgeQueue.current(), parsed.projection);
        nextMode = parsed.mode;
        if (!parsed.globallyPublished) break;
        entries = await acknowledgeWildsWorldCommand(input.actorId, queued.command.commandId);
      }
    } finally {
      commandPending.current = false;
    }
    canonical = await projectPending(canonical, entries, true);
    canonicalSnapshot.current = canonical;
    return { projection: canonical, mode: nextMode };
  }, [edgeQueue, input.actorId, projectPending, sendEntry]);

  const publicClearanceReader = useRef<ReturnType<typeof import('./wilds-clearance-public-worker-client')['createWildsClearancePublicWorkerReader']>|null>(null);
  const publicClearanceAbort = useRef<AbortController|null>(null);
  const refreshPublicClearance = useCallback(async()=>{
    if(!input.enabled||!input.networkEnabled)return;
    const controller=publicClearanceAbort.current??new AbortController();publicClearanceAbort.current=controller;
    try{
      if(!publicClearanceReader.current){const {createWildsClearancePublicWorkerReader}=await import('./wilds-clearance-public-worker-client');if(controller.signal.aborted)return;publicClearanceReader.current??=createWildsClearancePublicWorkerReader();}
      const history=await publicClearanceReader.current.read(controller.signal);
      if(controller.signal.aborted||!history)return;
      const projection=preserveWildsClearanceHistory(history,edgeQueue.current());edgeQueue.adopt(projection);
      setSnapshot(current=>current?preserveWildsClearanceHistory(history,current):current);
    }catch{/* Keep known sealed history visible while public transport is unavailable. */}
  },[edgeQueue,input.enabled,input.networkEnabled]);
  useEffect(()=>{
    void refreshPublicClearance();
    const resume=()=>{if(document.visibilityState==='visible'){void refreshPublicClearance();void refreshAtlasOnFocus.current();}};
    const timer=setInterval(resume,30_000);window.addEventListener('focus',resume);
    return()=>{clearInterval(timer);window.removeEventListener('focus',resume);publicClearanceAbort.current?.abort();publicClearanceAbort.current=null;publicClearanceReader.current?.dispose();publicClearanceReader.current=null;};
  },[refreshPublicClearance]);
  const refreshCoordinator = edge.current.refresh;
  useEffect(() => () => refreshCoordinator.cancelPending(), [refreshCoordinator]);
  const refresh = useCallback(() => refreshCoordinator.run(async () => {
    if (!input.enabled || !input.networkEnabled) return;
    void refreshPublicClearance();
    if (shouldAttemptWildsNetwork() && Date.now() < retryAfter.current) return;
    const result = await refreshWildsWorldClient({
      current: edgeQueue.current,
      currentMode: () => currentMode.current,
      networkAvailable: shouldAttemptWildsNetwork,
      readPending: () => readWildsWorldOutbox(input.actorId),
      requestSnapshot: async () => parseWildsWorldSnapshotResponse(await request("/api/wilds/world/snapshot")),
      adopt: adoptSnapshot,
      flush: flushOutbox
    });
    if (!result) return;
    if (result.projection) {
      canonicalSnapshot.current = result.projection;
      setSnapshot((current) => acceptWildsWorldSnapshot(current, result.projection!, ownedWorldAdditions.current));
    }
    setMode(result.mode);
    setError(result.error);
    if (result.retryAfter !== undefined) retryAfter.current = result.retryAfter;
  }), [adoptSnapshot, edgeQueue, flushOutbox, input.actorId, input.enabled, input.networkEnabled, request, refreshCoordinator,refreshPublicClearance]);

  useEffect(() => {
    if (input.enabled) setMode(wildsWorldModeAfterConfirmedBootstrap);
  }, [input.enabled]);

  useEffect(() => {
    if (!input.enabled) return;
    let cancelled = false;
    void startWildsWorldClient({
      initialProjection: input.initialSnapshot?.projection,
      cancelled: () => cancelled,
      adopt: adoptSnapshot,
      current: edgeQueue.current,
      restore: restoreSession,
      publish: (admitted) => {
        canonicalSnapshot.current = admitted;
        setSnapshot((current) => acceptWildsWorldSnapshot(current, admitted, ownedWorldAdditions.current));
      },
      ...(input.networkEnabled ? { refresh } : {})
    })
      .catch((cause) => {
        if (cancelled || (cause as Error).name === "AbortError") return;
        setMode("receiz_recovery_pending");
        setError(wildsNetworkFailureMessage(cause, "world"));
      });
    return () => { cancelled = true; };
  }, [adoptSnapshot, edgeQueue, input.actorId, input.enabled, input.networkEnabled, input.initialSnapshot, refresh, restoreSession]);

  useEffect(() => {
    clientActive.current = true;
    const activeControllers = controllers.current;
    return () => {
      clientActive.current = false;
      for (const controller of activeControllers) controller.abort();
      activeControllers.clear();
    };
  }, []);

  // Peer traffic can only request a read. Never flush an outbox, authorize
  // spending or accept another player's projection from a presence packet.
  useEffect(() => {
    if (!input.enabled || !input.networkEnabled || !buildSignals) return;
    let stopped = false;
    const cancelled = () => stopped || edge.current?.queue !== edgeQueue;
    const unsubscribe = buildSignals.listen(async channel => {
      if (cancelled() || document.hidden || !shouldAttemptWildsNetwork()) return;
      if (channel === "atlas") return refreshAtlasOnFocus.current(cancelled, true);
      if (commandPending.current || Date.now() < retryAfter.current) return;
      const base = edgeQueue.current();
      const value = await request("/api/wilds/world/snapshot", {
        cache:"no-store", headers:{"x-wildz-after-revision":String(base.revision)}
      });
      if (value.unchanged === true) return;
      const result = parseWildsWorldSnapshotResponse(value);
      if (cancelled() || commandPending.current || result.mode === "local_practice") return;
      const held = edgeQueue.current();
      if (result.projection.revision <= held.revision) return;
      const admitted = adoptSnapshot(result.projection);
      if (admitted === held) return;
      canonicalSnapshot.current = admitted;
      setSnapshot(current => acceptWildsWorldSnapshot(current, admitted, ownedWorldAdditions.current));
    });
    const resume = () => { if (!document.hidden) buildSignals.resume(); };
    document.addEventListener("visibilitychange",resume);
    return () => {
      stopped = true;
      unsubscribe();
      document.removeEventListener("visibilitychange",resume);
    };
  }, [input.enabled, input.networkEnabled, buildSignals, edgeQueue, request, adoptSnapshot]);

  const readKaiUPulse=input.readKaiUPulse;
  const post = useCallback(async (
    command: WildsWorldCommand,
    authority?: Readonly<{ card: PortableCardAsset; cardAdmission?: WildzVaultCardMembershipProof | null }> | null,
    crewAdmission?:Readonly<{beforeAdmit(entry:WildsWorldOutboxEntry):Promise<void>;onAdmitted(projection:WildsWorldProjection,events:readonly WildsWorldEvent[]):void}>
  ) => {
    if (!input.enabled) throw new Error("wilds_world_session_required");
    const kaiAuthority = mode === "receiz_live" || mode === "kai_live" ? "world" : "local";
    const rootedCommand = crewAdmission && command.type !== "creation.construct" && command.type !== "creation.evolve" ? withWildsWorldCommandKai(command,verifyWildsWorldCommandKai(command)) : withWildsWorldCommandKai(command, createKaiTemporalRoot(
      deriveKaiKlokMomentFromUPulse({ uPulse: resourceSourceWorld.current!==null&&readKaiUPulse?readKaiUPulse():input.kaiUPulse, authority: kaiAuthority })
    ));
    const authorityCard = authority === null ? null : authority?.card ?? input.activeCard;
    const authorityCardAdmission = authority === null ? null : authority?.cardAdmission ?? input.cardAdmission;
    const unboundEntry: WildsWorldOutboxEntry = {
      schema: "receiz.wilds_world_outbox_entry.v1",
      actorId: input.actorId,
      guestId: input.guestId,
      command: rootedCommand,

      ...((crewAdmission || worldCommandRequiresCard(rootedCommand) || rootedCommand.type === "resource.material.harvest") && authorityCard ? { card: authorityCard } : {}),
      ...(authorityCardAdmission ? { cardAdmission: authorityCardAdmission } : {}),
      queuedAt: new Date().toISOString()
    };
    assertWildsWorldCommandCardAuthority(rootedCommand,authorityCard,Boolean(crewAdmission));
    const entry=crewAdmission&&authorityCard&&rootedCommand.type!=="creation.action"?bindWildsCrewOutboxIdentity(unboundEntry,authorityCard):unboundEntry;
    const captureAdmitted=async()=>{await commandListener.current?.(entry,groveCaptureMandates.current.get(entry.command.commandId));groveCaptureMandates.current.delete(entry.command.commandId);};
    const sourceAdmitted=await resourceSourceListener.current?.(entry,crewAdmission?.beforeAdmit);
    if (sourceAdmitted && "ordinary" in sourceAdmitted) {
      const projection = await persistWildsOrdinaryMaterialAdmission({admission:sourceAdmitted,persist:persistWildsWorldCommand,restore:restoreSession,apply:adoptApplicationResourceWorld,
        capture:async saved=>{await commandListener.current?.(saved,groveCaptureMandates.current.get(saved.command.commandId));groveCaptureMandates.current.delete(saved.command.commandId);},
        onAdmitted:crewAdmission?.onAdmitted});
      setError("");
      return projection;
    }
    if(sourceAdmitted){
      await sourceAdmitted.beforeApply?.();
      const projection=adoptApplicationResourceWorld(sourceAdmitted.projection,sourceAdmitted.events),saved=sourceAdmitted.entry??entry;
      crewAdmission?.onAdmitted(projection,sourceAdmitted.events);
      await commandListener.current?.(saved,groveCaptureMandates.current.get(saved.command.commandId));
      groveCaptureMandates.current.delete(saved.command.commandId);
      await sourceAdmitted.afterAdmit?.();
      if (isWildsEdgeImmediateConstructionCommand(saved.command)) buildSignals?.published("atlas", saved.command.commandId);
      setError('');return projection;
    }
    if (isWildsEdgeAdmittedCommand(rootedCommand)) {
      try {
        await restoreSession();
        const projection = await edgeQueue.admit(entry,crewAdmission);
        await captureAdmitted();
        setError("");
        scheduleWildsWorldBackgroundSync(() => {
          if (!input.networkEnabled) return;
          if (!isWildsCivicCommand(rootedCommand)) { void refresh(); return; }
          if (shouldAttemptWildsNetwork()) void flushOutbox(edgeQueue.current(), "receiz_recovery_pending").catch(() => undefined);
        });
        return projection;
      } catch (cause) {
        setError((cause as Error).message === "wilds_world_local_persistence_failed"
          ? "This change could not be saved on this device. Please try again."
          : "This placement or contribution could not be completed. Check its position and available materials.");
        throw cause;
      }
    }
    const locallyAdmittedProjection = await edgeQueue.admit(entry,crewAdmission);
    await captureAdmitted();
    const queueForGlobalCommit = async () => {
      setSnapshot((current) => acceptWildsWorldSnapshot(current, locallyAdmittedProjection, ownedWorldAdditions.current));
      setMode("receiz_recovery_pending");
      setError("Your work is admitted here and will keep syncing globally in the background.");
      return locallyAdmittedProjection;
    };
    if (shouldSynchronizeWildsWorldCommandAfterPaint(rootedCommand)) {
      scheduleWildsWorldBackgroundSync(() => {
        void refresh()
          .catch((cause) => {
            setError(wildsNetworkFailureMessage(cause, "world", false));
          });
      });
      return locallyAdmittedProjection;
    }
    if (shouldQueueWildsWorldCommandLocally({
      commandPending: commandPending.current,
      networkEnabled: input.networkEnabled,
      networkAvailable: shouldAttemptWildsNetwork(),
      canonicalAvailable: canonicalSnapshot.current !== null
    })) {
      return queueForGlobalCommit();
    }
    commandPending.current = true;
    setPendingCommand(command.commandId);
    try {
      const parsed = await sendEntry(entry);
      const projection = parsed.projection;
      canonicalSnapshot.current = projection;
      const queued = await acknowledgeWildsWorldPublication(entry, parsed);
      const synchronizedProjection = parsed.globallyPublished
        ? acceptWildsWorldSnapshot(locallyAdmittedProjection, projection)
        : await projectPending(projection, queued);
      setSnapshot((current) => acceptWildsWorldSnapshot(current, synchronizedProjection, ownedWorldAdditions.current));
      setMode(parsed.globallyPublished ? parsed.mode : "receiz_recovery_pending");
      setError(parsed.globallyPublished ? "" : "Your work is admitted here and its global projection will keep syncing in the background.");
      retryAfter.current = 0;
      return synchronizedProjection;
    } catch (cause) {
      if ((cause as Error).name === 'AbortError') throw cause;
      const opaqueFailure = isOpaqueWildsNetworkFailure(cause);
      if (opaqueFailure) retryAfter.current = Date.now() + WILDS_NETWORK_RETRY_BACKOFF_MS;
      return queueForGlobalCommit();
    } finally {
      commandPending.current = false;
      setPendingCommand(null);
    }
  }, [buildSignals, flushOutbox, adoptApplicationResourceWorld,edgeQueue, input.activeCard, input.actorId, input.cardAdmission, input.enabled, input.guestId, input.kaiUPulse, readKaiUPulse, input.networkEnabled, mode, projectPending, refresh, restoreSession, sendEntry]);

  useEffect(() => {
    const resume = () => {
      retryAfter.current = 0;
      void refresh();
    };
    window.addEventListener("online", resume);
    return () => window.removeEventListener("online", resume);
  }, [refresh]);

  const commandId = (kind: string) => `${kind}:${crypto.randomUUID()}`;
  const buildGroundStewardStructure = (blueprint: "steward-workbench" | "trail-cache", position: { x: number; z: number }, actorPosition: { x: number; z: number }, rotationQuarterTurns: number, lotIds: string[], mandate?: WildsCreatureMandateV1) => {
    if (mandate && !input.activeCard) throw new Error("wilds_world_active_card_required");
    if (!snapshot) throw new Error("wilds_world_session_required");
    const currentEmission = wildsWorldSourceEmission(snapshot);
    const lots = lotIds.map((lotId) => snapshot.materialLots[lotId]).filter(Boolean);
    if (lots.length !== lotIds.length || lots.some((lot) => wildsMaterialCustodian(snapshot, lot) !== input.actorId)
      || lotIds.some((lotId) => snapshot.consumedMaterialLots[lotId] || snapshot.storedMaterialLots[lotId] || snapshot.reservedMaterialLots[lotId])) throw new Error("wilds_world_structure_material_invalid");
    const creatureSubjectId = `creature:${sha256PortableBasis(input.activeCard?.id ?? input.actorId).slice(0, 32)}`;
    const creatureHead = sha256PortableBasis(input.activeCard?.proof.digest ?? input.actorId);
    const terrain = frameTerrain(position.x,position.z,(position as WorldPoint).origin);
    const structureInput = { ownerReceizId: input.actorId, position: { ...position, y: terrain.elevation }, rotationQuarterTurns, lots,
      materialContributorReceizIds: wildsMaterialContributorReceizIds(lots, input.actorId),
      builder: mandate ? { creatureSubjectId, creatureHead } : playerStewardBuilder(input.actorId), existingStructures: Object.values(snapshot.structures), kaiUPulse: input.kaiUPulse };
    const structure = blueprint === "steward-workbench" ? createWildsWorkstation(structureInput) : createWildsTrailCache(structureInput);
    const operation = createWildsStewardStructureOperation({ structure, lots, ownerReceizId: input.actorId, playerHead: sha256PortableBasis(input.actorId) });
    const settlement = settleWildsBuild({ operation, currentEmission, actorId: input.actorId });
    return post({ type: blueprint === "steward-workbench" ? "structure.steward-workbench.build" : "structure.trail-cache.build", position, actorPosition,
      rotationQuarterTurns, lotIds, ...(mandate ? { mandate } : {}), ...settlement,
      ...(input.activeCard ? { cardProofDigest: input.activeCard.proof.digest } : {}), commandId: commandId(`command:structure:${blueprint}`) });
  };
  const craftStewardTool = (kind: WildsStewardToolKind, workstationId: string, actorPosition: { x: number; z: number }, lotIds: string[], mandate?: WildsCreatureMandateV1) => {
    if (mandate && !input.activeCard) throw new Error("wilds_world_active_card_required");
    if (!snapshot) throw new Error("wilds_world_session_required");
    const currentEmission = wildsWorldSourceEmission(snapshot);
    const workstation = resolveWildsCraftWorkstation(snapshot, workstationId);
    if (!workstation) throw new Error("wilds_world_tool_workstation_invalid");
    const lots = lotIds.map((lotId) => snapshot.materialLots[lotId]).filter(Boolean);
    if (lots.length !== lotIds.length || lots.some((lot) => wildsMaterialCustodian(snapshot, lot) !== input.actorId)
      || lotIds.some((lotId) => snapshot.consumedMaterialLots[lotId] || snapshot.storedMaterialLots[lotId] || snapshot.reservedMaterialLots[lotId])) throw new Error("wilds_world_tool_material_invalid");
    const creatureSubjectId = `creature:${sha256PortableBasis(input.activeCard?.id ?? input.actorId).slice(0, 32)}`;
    const creatureHead = sha256PortableBasis(input.activeCard?.proof.digest ?? input.actorId);
    const tool = createWildsStewardTool({ kind, ownerReceizId: input.actorId, workstation, lots,
      materialContributorReceizIds: wildsMaterialContributorReceizIds(lots, input.actorId),
      builder: mandate ? { creatureSubjectId, creatureHead } : playerStewardBuilder(input.actorId), kaiUPulse: input.kaiUPulse });
    const operation = createWildsStewardToolOperation({ tool, lots, workstation, ownerReceizId: input.actorId, playerHead: sha256PortableBasis(input.actorId) });
    const settlement = settleWildsBuild({ operation, currentEmission, actorId: input.actorId });
    return post({ type: "tool.steward.craft", kind, workstationId, actorPosition, lotIds, ...(mandate ? { mandate } : {}), ...settlement, ...(input.activeCard ? { cardProofDigest: input.activeCard.proof.digest } : {}), commandId: commandId(`command:tool:${kind}`) });
  };
  const placeConstructionSite = (blueprint: WildsConstructionBlueprint, position: { x: number; z: number }, actorPosition: { x: number; z: number }, rotationQuarterTurns: number, lotIds: string[]) => {
    if (!snapshot) throw new Error("wilds_world_session_required");
    createWildsConstructionSite({ blueprint, placedByReceizId: input.actorId, actorPosition, position, rotationQuarterTurns,
      existingStructures: Object.values(snapshot.structures), existingSites: Object.values(snapshot.constructionSites), kaiUPulse: input.kaiUPulse });
    const required = blueprint === "trail-shelter" ? { timber: 2, stone: 1 } : { timber: 4, stone: 2 };
    const lots = lotIds.map((lotId) => snapshot.materialLots[lotId]).filter(Boolean);
    if (new Set(lotIds).size !== lotIds.length || lots.length !== required.timber + required.stone
      || lots.filter((lot) => lot.kind === "timber").length !== required.timber
      || lots.filter((lot) => lot.kind === "stone").length !== required.stone
      || lots.some((lot) => wildsMaterialCustodian(snapshot, lot) !== input.actorId)
      || lotIds.some((lotId) => snapshot.consumedMaterialLots[lotId] || snapshot.storedMaterialLots[lotId] || snapshot.reservedMaterialLots[lotId])) {
      throw new Error("wilds_construction_material_invalid");
    }
    return post({ type: "construction.site.place", blueprint, position, actorPosition, rotationQuarterTurns, lotIds,
      ...(input.activeCard ? { cardProofDigest: input.activeCard.proof.digest } : {}), commandId: commandId("command:construction:site:place") });
  };
  const contributeConstructionSite = (siteId: string, siteHead: string, actorPosition: { x: number; z: number }, lotIds: string[]) => {
    if (!snapshot) throw new Error("wilds_world_session_required");
    const site = snapshot.constructionSites[siteId];
    if (!site || site.head !== siteHead) throw new Error("wilds_construction_site_stale");
    const lots = lotIds.map((lotId) => snapshot.materialLots[lotId]).filter(Boolean);
    if (lots.length !== lotIds.length || lotIds.some((lotId) => snapshot.consumedMaterialLots[lotId] || snapshot.storedMaterialLots[lotId] || snapshot.reservedMaterialLots[lotId])) throw new Error("wilds_construction_material_invalid");
    contributeWildsConstructionSite({ site, expectedSiteHead: siteHead, contributorReceizId: input.actorId, lots, kaiUPulse: input.kaiUPulse });
    return post({ type: "construction.site.contribute", siteId, siteHead, actorPosition, lotIds,
      ...(input.activeCard ? { cardProofDigest: input.activeCard.proof.digest } : {}), commandId: commandId("command:construction:site:contribute") });
  };
  const workConstructionSite = (siteId: string, siteHead: string, actorPosition: { x: number; z: number }, mandate?: WildsCreatureMandateV1) => {
    if ((mandate && !input.activeCard) || !snapshot) throw new Error("wilds_world_active_card_required");
    const currentEmission = wildsWorldSourceEmission(snapshot);
    const site = snapshot.constructionSites[siteId];
    if (!site || site.head !== siteHead) throw new Error("wilds_construction_site_stale");
    const lots = site.contributedLots.map((entry) => snapshot.materialLots[entry.lotId]).filter(Boolean);
    const creatureSubjectId = `creature:${sha256PortableBasis(input.activeCard?.id ?? input.actorId).slice(0, 32)}`;
    const creatureHead = sha256PortableBasis(input.activeCard?.proof.digest ?? input.actorId);
    const completed = completeWildsConstructionSite({ site, expectedSiteHead: siteHead, lots, workerReceizId: input.actorId,
      ...(mandate ? { creature: { subjectId: creatureSubjectId, head: creatureHead } } : {}), existingStructures: Object.values(snapshot.structures), kaiUPulse: input.kaiUPulse });
    const operation = createWildsStewardStructureOperation({ structure: completed.structure, lots, ownerReceizId: completed.structure.ownerReceizId,
      actorReceizId: input.actorId, playerHead: sha256PortableBasis(input.actorId) });
    const settlement = settleWildsBuild({ operation, currentEmission, actorId: input.actorId });
    return post({ type: "construction.site.work", siteId, siteHead, actorPosition, ...(mandate ? { mandate } : {}), ...settlement, ...(input.activeCard ? { cardProofDigest: input.activeCard.proof.digest } : {}), commandId: commandId("command:construction:site:work") });
  };
  return {
    snapshot,
    mode,
    error,
    pendingCommand,
    submitCivicCommand: (command: WildsCityCommand) => post(command, null),
    refresh,
    restoreLocalSource: restoreSession,
    adoptServerWorld,
    adoptApplicationResourceWorld,
    currentApplicationResourceSource,
    digBurrow: (request:WildsBurrowRequest,actorPosition:{x:number;y:number;z:number;spaceId?:string}) => post({type:"construction.burrow.dig",request,actorPosition,cardProofDigest:input.activeCard?.proof.digest??"",commandId:commandId("command:burrow")}),
    createConstructionProject: (name: string, region: { x: number; z: number }) => post({ type: "construction.project.create", name, region, commandId: commandId("command:construction:project") }, null),
    placeConstructionComponent: (projectId: string, placement: WildsBlueprintPlacement, request: WildsConstructionPlacementRequest, actorPosition: { x: number; z: number }) => post({ type: "construction.component.place", projectId, placement, request, actorPosition, commandId: commandId("command:construction:place") }, null),
    adjustConstructionComponent: (componentId: string, componentHead: string, placement: WildsBlueprintPlacement, request: WildsConstructionPlacementRequest, actorPosition: {x:number;z:number}) => post({type: "construction.component.adjust", componentId, componentHead, placement, request, actorPosition, commandId: commandId("command:construction:adjust")}, null),
    depositConstructionMaterial: (componentId: string, componentHead: string, lotIds: string[], actorPosition: { x: number; z: number }) => post({ type: "construction.component.deposit", componentId, componentHead, lotIds, actorPosition, commandId: commandId("command:construction:deposit") }, null),
    maintainConstructionComponent: (componentId: string, componentHead: string, conditionHead: string | null, actorPosition: { x: number; z: number }, lotId?: string) => post({ type: "construction.component.maintain", componentId, componentHead, conditionHead, actorPosition, ...(lotId ? { lotId } : {}), commandId: commandId("command:construction:maintain") }, null),
    workConstructionComponent: (componentId: string, componentHead: string, actorPosition: { x: number; z: number }) => post({ type: "construction.component.work", componentId, componentHead, actorPosition, commandId: commandId("command:construction:work") }, null),
    contributeStory: (dayId: string, objectiveId: string, verb: WildsGameplayVerb, amount = 1, position?: { x: number; z: number }) => post({
      type: "story.contribute",
      dayId,
      objectiveId,
      verb,
      amount,
      position,
      cardProofDigest: input.activeCard?.proof.digest,
      commandId: commandId("command:story:contribute")
    }),
    settleTrainerBattle: (dayId: string, trainerId: string, outcome: "player_victory" | "trainer_victory" | "fled") => {
      if (!input.activeCard) throw new Error("wilds_world_active_card_required");
      return post({
        type: "story.trainer_battle",
        dayId,
        trainerId,
        matchId: `match:story:${crypto.randomUUID()}`,
        outcome,
        cardProofDigest: input.activeCard.proof.digest,
        commandId: commandId("command:story:trainer_battle")
      });
    },
    settleTournamentBattle: (tournamentId: string, receipt: import("./arena/receipt").ArenaReceipt) => {
      if (!input.activeCard) throw new Error("wilds_world_active_card_required");
      return post({
        type: "story.tournament_battle", tournamentId, receipt,
        cardProofDigest: input.activeCard.proof.digest,
        commandId: "command:story:tournament:" + receipt.digest
      });
    },
    reportExplorer: (subjectId: string, reason: string) => post({
      type: "social.report", subjectId, reason, commandId: commandId("command:social:report")
    }, null),
    enterSagaTournament: (tournamentId: string, qualificationGrantId: string) => {
      if (!input.activeCard) throw new Error("wilds_world_active_card_required");
      return post({
        type: "story.tournament_enter",
        tournamentId,
        qualificationGrantId,
        cardProofDigest: input.activeCard.proof.digest,
        commandId: commandId("command:story:tournament_enter")
      });
    },
    discoverEcology: (siteId: string, position: { x: number; z: number }) => post({ type: "ecology.discover", siteId, position, commandId: commandId("command:ecology:discover") }),
    discoverGrove: (grove: WildsRegenerativeGroveV1, emission: WildsWorldEmissionProofV1) => post({
      type: "grove.observe", grove, emission, commandId: commandId("command:grove:observe")
    }),
    actInGrove: (operation: WildsLivingOperationPlanV1, grove: WildsRegenerativeGroveV1, emission: WildsWorldEmissionProofV1, amountPhiMicro: string, resourceLot?: WildsResourceLotV1 | null, mandate?:WildsCreatureMandateV1|null) => {
      const id=commandId("command:grove:act");if(mandate)groveCaptureMandates.current.set(id,mandate);
      return post({type:"grove.act",operation,grove,emission,amountPhiMicro,resourceLot:resourceLot??null,commandId:id});
    },
    /** Exact crew command; preparation and mandate verification happen before this port.
     * The queued source transition retains its Kai root and idempotency identity. */
    currentSource: edgeQueue.current,
    /** The existing durable edge source admits one exact finite aggregate before rendering. */
    admitCreationAction: async (command: Extract<WildsWorldCommand,{type:"creation.action"}>,beforeAdmit:()=>Promise<void>) => {
      const events:WildsWorldEvent[]=[];
      const projection=await post(command,null,{beforeAdmit,onAdmitted:(_projection,admitted)=>{events.push(...admitted);}});
      return {projection,events};
    },
    admitCreation: (
      command: Extract<WildsWorldCommand, {type:"creation.construct"|"creation.evolve"}>,
      beforeAdmit: () => Promise<void>
    ) => new Promise<Readonly<{ projection: WildsWorldProjection; events: readonly WildsWorldEvent[] }>>((resolve, reject) => {
      // Complete placement once the exact source is durable and applied. The
      // post still finishes its ordered capture and delivery on the same command.
      void post(command, null, { beforeAdmit, onAdmitted: (projection, events) => resolve({ projection, events }) })
        .then(projection => resolve({ projection, events: [] }), reject);
    }),
    admitCrewHarvest: async (
      command:Extract<WildsWorldCommand,{type:"resource.material.harvest"}>,
      authority:Readonly<{card:PortableCardAsset;cardAdmission?:WildzVaultCardMembershipProof|null}>,
      beforeAdmit:(entry:WildsWorldOutboxEntry)=>Promise<void>
    )=>{
      const events:WildsWorldEvent[]=[];
      const projection=await post(command,authority,{beforeAdmit,onAdmitted:(_projection,admitted)=>{events.push(...admitted);}});
      return {projection,events};
    },
    admitCrewSourceWork: async (
      command:Extract<WildsWorldCommand,{type:"resource.material.harvest"|"construction.site.contribute"|"construction.site.work"}>,
      authority:Readonly<{card:PortableCardAsset;cardAdmission?:WildzVaultCardMembershipProof|null}>,
      beforeAdmit:(entry:WildsWorldOutboxEntry)=>Promise<void>
    )=>{
      const events:WildsWorldEvent[]=[];
      const projection=await post(command,authority,{beforeAdmit,onAdmitted:(_projection,admitted)=>{events.push(...admitted);}});
      return {projection,events};
    },
    harvestMaterial: (source: WildsResourceSource, sourceHead: string, actorPosition: { x: number; z: number }, mandate?: WildsCreatureMandateV1, authority?: Readonly<{ card: PortableCardAsset; cardAdmission?: WildzVaultCardMembershipProof | null }> | null) => {
      const authorityCard = authority === null ? null : authority?.card ?? input.activeCard;
      if (!snapshot) throw new Error("wilds_world_session_required");
      const command = planWildsMaterialHarvest({
        projection: snapshot,
        source,
        actorId: input.actorId,
        actorPosition,
        kaiUPulse: input.kaiUPulse,
        commandId: commandId("command:material:harvest"),
        card: authorityCard,
        mandate
      });
      if (command.sourceHead !== sourceHead) throw new Error("wilds_world_resource_source_stale");
      return post(command, authority);
    },
    placeConstructionSite,
    contributeConstructionSite,
    workConstructionSite,
    buildTrailShelter: (position: { x: number; z: number }, actorPosition: { x: number; z: number }, rotationQuarterTurns: number, lotIds: string[], mandate?: WildsCreatureMandateV1) => {
      if (!input.activeCard) throw new Error("wilds_world_active_card_required");
      if (!snapshot) throw new Error("wilds_world_session_required");
      const currentEmission = wildsWorldSourceEmission(snapshot);
      const lots = lotIds.map((lotId) => snapshot.materialLots[lotId]).filter((lot) => Boolean(lot));
      if (lots.length !== lotIds.length || lots.some((lot) => wildsMaterialCustodian(snapshot, lot) !== input.actorId)
        || lotIds.some((lotId) => snapshot.consumedMaterialLots[lotId] || snapshot.storedMaterialLots[lotId] || snapshot.reservedMaterialLots[lotId])) throw new Error("wilds_world_structure_material_invalid");
      const creatureSubjectId = `creature:${sha256PortableBasis(input.activeCard.id).slice(0, 32)}`;
      const creatureHead = sha256PortableBasis(input.activeCard.proof.digest);
      const terrain = frameTerrain(position.x,position.z,(position as WorldPoint).origin);
      const structure = createWildsTrailShelter({
        ownerReceizId: input.actorId,
        position: { ...position, y: terrain.elevation },
        rotationQuarterTurns,
        lots,
        materialContributorReceizIds: wildsMaterialContributorReceizIds(lots, input.actorId),
        builder: { creatureSubjectId, creatureHead },
        existingStructures: Object.values(snapshot.structures),
        kaiUPulse: input.kaiUPulse
      });
      const operation = createWildsStewardStructureOperation({ structure, lots, ownerReceizId: input.actorId, playerHead: sha256PortableBasis(input.actorId) });
      const preview = previewWildsEmission({ emission: currentEmission, operation, contributionClass: "construction" });
      if (!preview.eligible || preview.amountPhiMicro === "0") throw new Error("wilds_world_steward_emission_unavailable");
      const emission = admitWildsEmission({ emission: currentEmission, operation, contributionClass: "construction", preview });
      const phiAward = createWildsStewardPhiAward({ ownerReceizId: input.actorId, operation, currentEmission, nextEmission: emission, amountPhiMicro: preview.amountPhiMicro });
      return post({
        type: "structure.trail-shelter.build",
        position,
        actorPosition,
        rotationQuarterTurns,
        lotIds,
        mandate,
        operation,
        emission,
        amountPhiMicro: preview.amountPhiMicro,
        phiAward,
        cardProofDigest: input.activeCard.proof.digest,
        commandId: commandId("command:structure:trail-shelter")
      });
    },
    buildTrailBridge: (position: { x: number; z: number }, actorPosition: { x: number; z: number }, rotationQuarterTurns: number, lotIds: string[], mandate?: WildsCreatureMandateV1) => {
      if (!input.activeCard) throw new Error("wilds_world_active_card_required");
      if (!snapshot) throw new Error("wilds_world_session_required");
      const currentEmission = wildsWorldSourceEmission(snapshot);
      const lots = lotIds.map((lotId) => snapshot.materialLots[lotId]).filter((lot) => Boolean(lot));
      if (lots.length !== lotIds.length || lots.some((lot) => wildsMaterialCustodian(snapshot, lot) !== input.actorId)
        || lotIds.some((lotId) => snapshot.consumedMaterialLots[lotId] || snapshot.storedMaterialLots[lotId] || snapshot.reservedMaterialLots[lotId])) throw new Error("wilds_world_structure_material_invalid");
      const creatureSubjectId = `creature:${sha256PortableBasis(input.activeCard.id).slice(0, 32)}`;
      const creatureHead = sha256PortableBasis(input.activeCard.proof.digest);
      const structure = createWildsTrailBridge({
        ownerReceizId: input.actorId,
        position,
        rotationQuarterTurns,
        lots,
        materialContributorReceizIds: wildsMaterialContributorReceizIds(lots, input.actorId),
        builder: { creatureSubjectId, creatureHead },
        existingStructures: Object.values(snapshot.structures),
        kaiUPulse: input.kaiUPulse
      });
      const operation = createWildsStewardStructureOperation({ structure, lots, ownerReceizId: input.actorId, playerHead: sha256PortableBasis(input.actorId) });
      const preview = previewWildsEmission({ emission: currentEmission, operation, contributionClass: "construction" });
      if (!preview.eligible || preview.amountPhiMicro === "0") throw new Error("wilds_world_steward_emission_unavailable");
      const emission = admitWildsEmission({ emission: currentEmission, operation, contributionClass: "construction", preview });
      const phiAward = createWildsStewardPhiAward({ ownerReceizId: input.actorId, operation, currentEmission, nextEmission: emission, amountPhiMicro: preview.amountPhiMicro });
      return post({
        type: "structure.trail-bridge.build",
        position,
        actorPosition,
        rotationQuarterTurns,
        lotIds,
        mandate,
        operation,
        emission,
        amountPhiMicro: preview.amountPhiMicro,
        phiAward,
        cardProofDigest: input.activeCard.proof.digest,
        commandId: commandId("command:structure:trail-bridge")
      });
    },
    buildStewardWorkbench: (position: WorldPoint, actorPosition: WorldPoint, rotationQuarterTurns: number, lotIds: string[], mandate?: WildsCreatureMandateV1) => buildGroundStewardStructure("steward-workbench", position, actorPosition, rotationQuarterTurns, lotIds, mandate),
    buildTrailCache: (position: WorldPoint, actorPosition: WorldPoint, rotationQuarterTurns: number, lotIds: string[], mandate?: WildsCreatureMandateV1) => buildGroundStewardStructure("trail-cache", position, actorPosition, rotationQuarterTurns, lotIds, mandate),
    craftStewardTool,
    equipStewardTool: (toolId: string) => post({ type: "tool.steward.equip", toolId, commandId: commandId("command:tool:equip") }),
    lightTorch: async (lotId:string,lotHead:string) => {
      const id=commandId("command:torch");
      const admitted=await post({type:"camp.torch.light",lotId,lotHead,commandId:id},null);
      if(admitted.consumedMaterialLots[lotId]!==id)throw Error("wilds_torch_admission_changed");
      return admitted;
    },
    moveStoredMaterial: (lotId: string, cacheId: string, direction: "deposit" | "withdraw", actorPosition: { x: number; z: number }) => post({ type: "storage.material.move", lotId, cacheId, direction, actorPosition, commandId: commandId("command:storage:material") }),
    contributeEcology: (siteId: string, position: { x: number; z: number }, amount: number) => {
      if (!input.activeCard) throw new Error("wilds_world_active_card_required");
      return post({ type: "ecology.contribute", siteId, position, amount, cardProofDigest: input.activeCard.proof.digest, commandId: commandId("command:ecology:contribute") });
    },
    joinRaid: (bossId: string, preferredSquad?: number) => post({ type: "raid.join", bossId, preferredSquad, commandId: commandId("command:raid:join") }),
    trackBoss: (bossId: string, position: { x: number; z: number }) => post({ type: "boss.track", bossId, position, commandId: commandId("command:boss:track") }),
    enterRaid: (bossId: string, roundId: string, position: { x: number; z: number }, preferredSquad?: number) => post({ type: "raid.enter", bossId, roundId, position, preferredSquad, commandId: commandId("command:raid:enter") }),
    actRaid: (bossId: string, roundId: string, intent: WildsRaidIntent["type"]) => {
      if (!input.activeCard) throw new Error("wilds_world_active_card_required");
      return post({ type: "raid.act", bossId, roundId, intent, commandId: commandId("command:raid:act") });
    },
    leaseRaid: (bossId: string, roundId: string, status: "connected" | "disconnected") => post({ type: "raid.lease", bossId, roundId, status, commandId: commandId("command:raid:lease") }),
    retreatRaid: (bossId: string, roundId: string) => post({ type: "raid.retreat", bossId, roundId, commandId: commandId("command:raid:retreat") }),
    contribute: (bossId: string, damage: number, support: number) => {
      if (!input.activeCard) throw new Error("wilds_world_active_card_required");
      return post({ type: "raid.contribute", bossId, damage, support, cardProofDigest: input.activeCard.proof.digest, commandId: commandId("command:raid:contribute") });
    },
    createTeam: (name: string) => post({ type: "team.create", name, commandId: commandId("command:team:create") }),
    joinTeam: (teamId: string) => post({ type: "team.join", teamId, commandId: commandId("command:team:join") })
  };
}

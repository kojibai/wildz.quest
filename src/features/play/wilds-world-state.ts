import {worldDistance} from "./wilds-world-frame";
import { deriveWildsBuildingClearance, verifyWildsBuildingClearance, WILDS_BUILDING_CLEARANCE_RULE_HEAD, type WildsBuildingClearanceEventPayload, type WildsBuildingClearanceV1 } from './wilds-building-clearance';
import {resolveWildsClearancePickupV128} from '../../lib/receiz/wilds-clearance-admission-v128';
import {resolveWorldCreationAction,type WildsCreationActionRecord} from './creation/world-action';
import {isQualifiedWildsApplicationResourceCustodyV128} from '../../lib/receiz/wilds-resource-gameplay-v128';
import { applyWildsResourcePackageCommand, type WildsResourcePackageRecord, type WildsResourcePackageCommand, type WildsFoodCustody,type WildsFoodConsumptionReceipt } from "./wilds-resource-package-world";
import type { WildsResourcePackageMember } from "./wilds-resource-package";
import { projectWildsConstructionWeather, resolveWildsMaintenance, type WildsMaintenanceCommand, type WildsConstructionCondition } from "./wilds-construction-weather";
import { resolveWorldCreationBuild, type WildsCreationSourceRecord } from "./creation/world-source";
import type { WildsWorldEvent } from "./wilds-world-event";
import { transitionCommunity, type CommunityRequest, type WildsCommunity } from "./wilds-community";
import { reduceWildsCivicEvent, type WildsCity, type WildsClan } from "./wilds-city";
import { settleWildsConstructionWork, WILDS_CONSTRUCTION_WORK_REWARD_POLICY } from "./wilds-construction-work-reward";
import { createWildsBurrow, verifyWildsBurrow, type WildsBurrowV1 } from "./wilds-burrow";
import { previewWildsConstructionAdjustment, type WildsConstructionPlacementRequest } from "./wilds-construction-placement";
import { createWildsStewardStructureOperation } from "./wilds-steward-construction";
import { settleWildsBuild, verifyWildsBuildSettlement } from "./wilds-steward-build-settlement";
import { resolveWildsCraftWorkstation, resolveWildsMaterialCache } from "./wilds-construction-function";
import { verifyWildsConstructionProject, reviseWildsConstructionChunkReference, verifyWildsConstructionChunk, canWildsConstructionProject, createWildsConstructionChunk, appendWildsConstructionChunkReference, appendWildsConstructionProjectChunk, constructionProofDigest, validConstructionHead, type WildsConstructionProjectV1, type WildsConstructionChunkV1 } from "./wilds-construction-project";
import { adjustWildsConstructionComponent, constructionComponentCarriesHead, verifyWildsConstructionComponent, verifyWildsMaterialContribution, verifyWildsWorkContribution, projectWildsConstructionProgress, type WildsConstructionComponentV1, type WildsConstructionMaterialContributionV1, type WildsConstructionWorkContributionV1 } from "./wilds-construction-component";
import { canonicalPortableCardJson, sha256PortableBasis } from "./portable-card";
import type { WildsConstructionPersistence } from "./wilds-construction-persistence";
import {
  compareWildsWorldEvents,
  wildsWorldEventSequence,
  wildsWorldEventUPulse,
  verifyWildsWorldEvent,
  WILDS_WORLD_ID,
  type CompatibleWildsWorldEvent
} from "./wilds-world-event";
import type { WildsEcologySite } from "./wilds-ecology";
import type { WildsChapterMemory } from "./wilds-saga-director";
import type { WildsReward } from "./wilds-saga-types";
import { verifyWildsRegenerativeGrove, type WildsRegenerativeGroveV1 } from "./wilds-regenerative-grove";
import { verifyWildsLivingOperationPlan, type WildsLivingOperationPlanV1 } from "./wilds-living-operation";
import { verifyWildsWorldEmissionProof, wildsEmissionRegionRemaining, type WildsWorldEmissionProofV1 } from "./wilds-world-emission";
import { verifyWildsResourceLot, type WildsResourceLotV1 } from "./wilds-resource-lot";
import { isCanonicalWildsResourceSource, type WildsResourceSource } from "./wilds-resource-authority";
import {
  createWildsStewardTool,
  createWildsStewardToolOperation,
  initialWildsHarvestedSourceState,
  verifyWildsStewardPhiAward,
  verifyWildsStewardTool,
  verifyWildsHarvestedSourceState,
  verifyWildsMaterialLot,
  verifyWildsStructure,
  type WildsHarvestedSourceStateV1,
  type WildsMaterialLotV1,
  type WildsStewardPhiAwardV1,
  type WildsStewardToolV1,
  type WildsStructureV1
} from "./wilds-steward-construction";
import { verifyWildsConstructionSite, type WildsConstructionSiteV1 } from "./wilds-construction-site";
import { wildsWorldSourceEmission } from "./wilds-world-genesis";

export type WildsDynamicSitePhase = "rumored" | "tracked" | "emerged" | "assaulting" | "engaged" | "defeated" | "memorialized" | "expired";

export type WildsWorldSiteProjection = {
  id: string;
  familyId: string;
  name: string;
  position: { x: number; z: number };
  radius: number;
  phase: WildsDynamicSitePhase;
  spawnedAt: string;
  expiresAt: string;
  bossId: string | null;
  seedDigest: string;
};

export type WildsWorldEcologyProjection = WildsEcologySite & {
  discoveredAt: string | null;
  discoveredBy: string | null;
  contributionTotal: number;
  participantIds: string[];
  resolvedAt: string | null;
};

export type WildsWorldBossProjection = {
  id: string;
  siteId: string;
  phase: "rumored" | "tracked" | "emerged" | "contested" | "engaged" | "transforming" | "vulnerable" | "defeated" | "memorialized" | "withdrawn";
  health: number;
  maxHealth: number;
  defeatedAt: string | null;
  [key: string]: unknown;
};

export type WildsWorldRaidProjection = {
  id: string;
  bossId: string;
  phase: "forming" | "active" | "transformation_lock" | "resolving" | "settled" | "expired";
  [key: string]: unknown;
};

export type WildsWorldTeamProjection = {
  id: string;
  name: string;
  captainId: string;
  memberIds: string[];
  createdAt: string;
  members?: import("./wilds-social-core").WildsSocialMember[];
  invites?: import("./wilds-social-core").WildsSocialInvite[];
  events?: import("./wilds-social-core").WildsSocialEvent[];
};

export type WildsLeagueProjection = {
  seasonId: "v3-genesis";
  scores: Record<string, number>;
  standings: { teamId: string; score: number; rank: number }[];
  scoredEventIds: string[];
};

export type WildsStoryChapterProjection = {
  dayId: string;
  chapterId: string;
  frameworkVersion: "kai-saga.v1";
  openedAt: string;
  endsAt: string;
};

export type WildsAchievementGrantProjection = {
  grantId: string;
  playerId: string;
  definitionId: string;
  scopeInstanceId: string;
  reward: WildsReward;
};

export type WildsPlayerSagaState = {
  trainerXp: number;
  trainerLevel: number;
  reputation: Record<string, number>;
  contributions: Record<string, number>;
  achievementGrantIds: string[];
  rewardIds: string[];
  achievementGrants: Record<string, WildsAchievementGrantProjection>;
};

export type WildsStoryProjection = {
  activeChapter: WildsStoryChapterProjection | null;
  objectiveTotals: Record<string, number>;
  memories: WildsChapterMemory[];
  settledDayIds: string[];
};

export type WildsTrainerWorldProjection = { id: string; [key: string]: unknown };
export type WildsTournamentWorldProjection = { id: string; phase?: string; [key: string]: unknown };

export type WildsApplicationResourceCustodyV128=Readonly<{scheme:'wildz.resource-source.v128';ownerReceizId:string;packageId:string;unpackAppendId:string;sourceArtifactSha256:string}>;
export type WildsWorldProjection = {
  /** Exact replay consequence; shared reservation is a distinct native admission gate. */
  buildingClearances?: Record<string, WildsBuildingClearanceV1>;
  clearancePickups?: Record<string, import('../../lib/receiz/wilds-clearance-admission-v128').WildsClearancePickupV128>;
  clearanceTaken?: Record<string, number>;
  resourcePackages?: Record<string, WildsResourcePackageRecord>;
  reservedResourceLots?: Record<string, string>;
  reservedFoodItems?: Record<string, string>;
  foodItems?: Record<string, Extract<WildsResourcePackageMember, {kind: "food"}>>;
  foodCustody?: Record<string, WildsFoodCustody>;
  consumedFoodItems?: Record<string, string>;
  foodConsumptionReceipts?: Record<string,WildsFoodConsumptionReceipt>;
  creations?: Record<string, WildsCreationSourceRecord>;
  creationEvents?: Record<string, WildsWorldEvent>;
  communities?: Record<string, WildsCommunity>;
  cities?: Record<string, WildsCity>;
  clans?: Record<string, WildsClan>;
  constitutionalCommandReceipts?: Record<string, { digest: string; actorId: string; type: string; eventIds: string[] }>;
  constitutionalClaims?: Record<string, { id: string; claimant: string; subject: string; proposition: string; status: "ALLEGED"; sourceEventId: string }>;
  schema: "receiz.wilds_world_projection.v3";
  worldId: typeof WILDS_WORLD_ID;
  revision: number;
  cursor: {
    pulse: string;
    kaiKlok: number;
    eventId: string;
    /** Present on current checkpoints; absent only on exact legacy V3 checkpoints. */
    uPulse?: number;
    /** Present on current checkpoints; kaiKlok is the legacy alias. */
    sequence?: number;
  } | null;
  sites: Record<string, WildsWorldSiteProjection>;
  ecologySites: Record<string, WildsWorldEcologyProjection>;
  ecologyHistory: string[];
  groves: Record<string, WildsRegenerativeGroveV1>;
  resourceLots: Record<string, WildsResourceLotV1>;
  resourceCustody: Record<string, Readonly<{ ownerReceizId: string; subjectId: string; subjectHead: string; receiptId: string; transferId: string }>>;
  harvestedSources: Record<string, WildsHarvestedSourceStateV1>;
  materialLots: Record<string, WildsMaterialLotV1>;
  /** Derived only from an independently admitted resource source. Stored JSON alone conveys no title. */
  applicationSourceCustody?: Record<string,WildsApplicationResourceCustodyV128>;
  materialCustody: Record<string, Readonly<{ ownerReceizId: string; subjectId: string; subjectHead: string; receiptId: string; transferId: string }>>;
  consumedMaterialLots: Record<string, string>;
  structures: Record<string, WildsStructureV1>;
  burrows?: Record<string,WildsBurrowV1>;
  constructionProjects: Record<string, WildsConstructionProjectV1>;
  constructionChunks: Record<string, WildsConstructionChunkV1>;
  constructionComponents: Record<string, WildsConstructionComponentV1>;
  constructionMaterialContributions: Record<string, WildsConstructionMaterialContributionV1>;
  constructionConditions?: Record<string, WildsConstructionCondition>;
  constructionWorkContributions: Record<string, WildsConstructionWorkContributionV1>;
  constructionCommandReceipts: Record<string, Readonly<{ commandDigest: string; eventPayloadDigest: string; actorId: string; kind: string }>>;
  constructionRecoverySources?: WildsConstructionPersistence["constructionRecoverySources"];
  constructionSites: Record<string, WildsConstructionSiteV1>;
  reservedMaterialLots: Record<string, string>;
  stewardTools: Record<string, WildsStewardToolV1>;
  equippedStewardTools: Record<string, string>;
  storedMaterialLots: Record<string, string>;
  stewardPhiAwards: Record<string, WildsStewardPhiAwardV1>;
  livingOperations: Record<string, WildsLivingOperationPlanV1>;
  worldEmission: WildsWorldEmissionProofV1 | null;
  contributionHistory: Readonly<{ operationId: string; amountPhiMicro: string; eventId: string }>[];
  bosses: Record<string, WildsWorldBossProjection>;
  raids: Record<string, WildsWorldRaidProjection>;
  teams: Record<string, WildsWorldTeamProjection>;
  league: WildsLeagueProjection;
  story: WildsStoryProjection;
  players: Record<string, WildsPlayerSagaState>;
  trainers: Record<string, WildsTrainerWorldProjection>;
  tournaments: Record<string, WildsTournamentWorldProjection>;
  defeatedBossIds: string[];
  recentEventIds: string[];
};

export type WildsWorldCheckpoint = {
  schema: "receiz.wilds_world_checkpoint.v3";
  worldId: typeof WILDS_WORLD_ID;
  revision: number;
  lastEventId: string | null;
  projectionDigest: string;
  projection: WildsWorldProjection;
};

/** The sealed lot preserves creator provenance; a later receipt changes custody only. */
export function wildsMaterialCustodian(projection: Pick<WildsWorldProjection, "materialCustody" | "applicationSourceCustody">, lot: WildsMaterialLotV1) {
  const source=projection.applicationSourceCustody?.[lot.lotId];
  if(isQualifiedWildsApplicationResourceCustodyV128(source,lot.lotId,lot.head)&&source.scheme==='wildz.resource-source.v128'&&typeof source.ownerReceizId==='string'&&source.ownerReceizId
    &&/^wildz:package:[a-f0-9]{64}$/.test(source.packageId)&&/^[a-f0-9]{64}$/.test(source.sourceArtifactSha256)
    &&typeof source.unpackAppendId==='string'&&source.unpackAppendId)return source.ownerReceizId;
  return projection.materialCustody?.[lot.lotId]?.ownerReceizId ?? lot.ownerReceizId;
}

/** Route exact materials already held in the baseline world back through that
 * world's normal admission. Application source custody needs its own port. */
export function hasHeldWildsConstructionMaterials(input: Readonly<{
  world: WildsWorldProjection | null;
  actorId: string;
  command: Readonly<{ type: 'construction.component.deposit'; lotIds: readonly string[] }
    | { type: 'camp.torch.light';lotId:string;lotHead:string }
    | { type: 'creation.construct' | 'creation.evolve'; resources: readonly Readonly<{ id: string; head: string }>[] }>;
  lockedMemberIds: ReadonlySet<string>;
}>) {
  const { world, actorId, command, lockedMemberIds } = input;
  if (!world) return false;
  const sources = command.type === 'construction.component.deposit'
    ? command.lotIds.map(id => ({ id, head: null })) : command.type==="camp.torch.light"
      ? [{id:command.lotId,head:command.lotHead}] : command.resources;
  return sources.length > 0 && sources.every(({ id, head }) => {
    const lot = world.materialLots[id];
    return !world.applicationSourceCustody?.[id] && !lockedMemberIds.has(id)
      && !world.consumedMaterialLots[id] && !world.reservedMaterialLots[id] && !world.storedMaterialLots[id]
      && verifyWildsMaterialLot(lot) && lot.lotId === id && (head === null || lot.head === head)
      && wildsMaterialCustodian(world, lot) === actorId;
  });
}

/** A loose held lot follows the same local admission as construction.
 * A transferred or journaled lot must route through existing source custody. */
export function usesHeldTorchTimber(entry:import("./wilds-world-outbox").WildsWorldOutboxEntry,
  owner:string,world:WildsWorldProjection|null,source:WildsWorldProjection|null,locks:ReadonlySet<string>) {
  const {command,actorId}=entry;
  if(command.type!=="camp.torch.light" || actorId!==owner || !world || entry.admittedSource)return false;
  const id=command.lotId, lot=world.materialLots[id];
  return lot?.ownerReceizId===owner && lot.kind==="timber" && !world.materialCustody?.[id] &&
    !source?.materialLots[id] && !source?.materialCustody?.[id] && !source?.applicationSourceCustody?.[id] &&
    !source?.consumedMaterialLots[id] && !source?.reservedMaterialLots[id] && !source?.storedMaterialLots[id] &&
    hasHeldWildsConstructionMaterials({world,actorId,command,lockedMemberIds:locks});
}

/** Choose the existing edge queue only for the Explorer's own lots.
 * Worker custody is independently verified by the build admission fence. */
export function usesHeldCreationMaterials(
  entry: import("./wilds-world-outbox").WildsWorldOutboxEntry,
  owner: string, world: WildsWorldProjection | null, source: WildsWorldProjection | null,
  locks: ReadonlySet<string>
) {
  const { command, actorId } = entry;
  if (actorId !== owner || !world || entry.admittedSource) return false;
  const held = (id: string) => world.materialLots[id]?.ownerReceizId === owner && !world.materialCustody?.[id]
    && !source?.materialLots[id] && !source?.materialCustody?.[id] && !source?.applicationSourceCustody?.[id]
    && !source?.consumedMaterialLots[id] && !source?.reservedMaterialLots[id] && !source?.storedMaterialLots[id];
  if (command.type === "construction.component.deposit") {
    const component = world.constructionComponents[command.componentId];
    if (!component || component.head !== command.componentHead || source?.constructionComponents[command.componentId]
      || !Array.isArray(command.lotIds) || !command.lotIds.every(held)) return false;
  } else {
    if ((command.type !== "creation.construct" && command.type !== "creation.evolve") ||
        command.definition?.creatorId !== owner || command.context?.worldId !== world.worldId ||
        source?.creations?.[command.instanceId] || !Array.isArray(command.resources) ||
        !command.resources.every(({ id }) => held(id))) return false;
  }
  return hasHeldWildsConstructionMaterials({world,actorId,command,lockedMemberIds:locks});
}

export function initialWildsWorldProjection(): WildsWorldProjection {
  return {
    creations: {},
    creationEvents: {},
    schema: "receiz.wilds_world_projection.v3",
    worldId: WILDS_WORLD_ID,
    revision: 0,
    cursor: null,
    sites: {},
    ecologySites: {},
    ecologyHistory: [],
    groves: {},
    resourceLots: {},
    resourceCustody: {},
    harvestedSources: {},
    materialLots: {},
    materialCustody: {},
    consumedMaterialLots: {},
    structures: {},
    burrows: {},
    constructionProjects: {},
    constructionChunks: {},
    constructionComponents: {},
    constructionMaterialContributions: {},
    constructionWorkContributions: {},
    constructionCommandReceipts: {},
    constructionSites: {},
    reservedMaterialLots: {},
    stewardTools: {},
    equippedStewardTools: {},
    storedMaterialLots: {},
    stewardPhiAwards: {},
    livingOperations: {},
    worldEmission: null,
    contributionHistory: [],
    bosses: {},
    raids: {},
    teams: {},
    league: { seasonId: "v3-genesis", scores: {}, standings: [], scoredEventIds: [] },
    story: { activeChapter: null, objectiveTotals: {}, memories: [], settledDayIds: [] },
    players: {},
    trainers: {},
    tournaments: {},
    defeatedBossIds: [],
    recentEventIds: []
  };
}

function recordPayload(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("wilds_world_event_payload_invalid");
  return value as Record<string, unknown>;
}

function entity<T extends { id: string }>(value: unknown, label: string): T {
  const record = recordPayload(value);
  if (typeof record.id !== "string" || !record.id) throw new Error(`wilds_world_${label}_invalid`);
  return record as T;
}

function appendEvent(state: WildsWorldProjection, event: CompatibleWildsWorldEvent, patch: Partial<WildsWorldProjection>): WildsWorldProjection {
  const command = recordPayload(recordPayload(event.payload).constitutionalCommand ?? {});
  let receipts = state.constitutionalCommandReceipts;
  if (Object.keys(command).length) {
    if (!validConstructionHead(command.digest) || typeof command.type !== "string") throw new Error("wilds_constitution_command_source_invalid");
    const prior = receipts?.[event.causeId];
    if (prior && (prior.digest !== command.digest || prior.actorId !== event.actorId || prior.type !== command.type)) throw new Error("wilds_constitution_command_fork");
    receipts = { ...receipts, [event.causeId]: { digest: command.digest as string, type: command.type, actorId: event.actorId, eventIds: [...(prior?.eventIds ?? []), event.eventId] } };
  }
  return {
    ...state,
    ...patch,
    ...(receipts ? { constitutionalCommandReceipts: receipts } : {}),
    revision: state.revision + 1,
    cursor: {
      pulse: event.pulse,
      kaiKlok: event.kaiKlok,
      eventId: event.eventId,
      uPulse: wildsWorldEventUPulse(event),
      sequence: wildsWorldEventSequence(event)
    },
    recentEventIds: [...state.recentEventIds, event.eventId].slice(-512)
  };
}

function playerSagaState(state: WildsWorldProjection, playerId: string): WildsPlayerSagaState {
  return state.players[playerId] ?? {
    trainerXp: 0,
    trainerLevel: 1,
    reputation: {},
    contributions: {},
    achievementGrantIds: [],
    rewardIds: [],
    achievementGrants: {}
  };
}

function sagaIdentity(value: unknown, label: string) {
  if (typeof value !== "string" || !/^[a-z0-9][a-z0-9:._-]{2,179}$/i.test(value)) throw new Error(`wilds_story_${label}_invalid`);
  return value;
}

function sagaTime(value: unknown) {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) throw new Error("wilds_story_time_invalid");
  return value;
}

export function wildsWorldCursorUPulse(cursor: NonNullable<WildsWorldProjection["cursor"]>) {
  return cursor.uPulse ?? deriveCursorUPulse(cursor.pulse);
}

function deriveCursorUPulse(pulse: string) {
  return wildsWorldEventUPulse({ pulse });
}

export function wildsWorldCursorSequence(cursor: NonNullable<WildsWorldProjection["cursor"]>) {
  return cursor.sequence ?? cursor.kaiKlok;
}

function cursorAsEvent(cursor: NonNullable<WildsWorldProjection["cursor"]>) {
  return {
    eventId: cursor.eventId,
    pulse: cursor.pulse,
    kaiKlok: cursor.kaiKlok,
    ...(cursor.uPulse === undefined ? {} : { uPulse: cursor.uPulse }),
    ...(cursor.sequence === undefined ? {} : { sequence: cursor.sequence })
  } as CompatibleWildsWorldEvent;
}

function stewardEconomyPatch(state: WildsWorldProjection, event: CompatibleWildsWorldEvent, payload: Record<string, unknown>) {
  const operation = recordPayload(payload.operation) as unknown as WildsLivingOperationPlanV1;
  const amountPhiMicro = String(payload.amountPhiMicro ?? "");
  const currentEmission = wildsWorldSourceEmission(state);
  if (amountPhiMicro === "0" && ["structure.built", "construction.site_worked", "tool.crafted", "construction.work_contributed"].includes(event.kind)) {
    if (!verifyWildsLivingOperationPlan(operation).ok || operation.category !== "construction"
      || !operation.participants.some(participant => participant.kind === "player" && participant.id === event.actorId)
      || state.livingOperations[operation.operationId]) throw new Error("wilds_world_steward_economy_invalid");
    const expected = settleWildsBuild({ operation, currentEmission, actorId: event.actorId });
    verifyWildsBuildSettlement(payload, expected);
    return { livingOperations: { ...state.livingOperations, [operation.operationId]: operation },
      contributionHistory: [...state.contributionHistory, { operationId: operation.operationId, amountPhiMicro, eventId: event.eventId }].slice(-4_096) };
  }
  const emission = recordPayload(payload.emission) as unknown as WildsWorldEmissionProofV1;
  const phiAward = recordPayload(payload.phiAward) as unknown as WildsStewardPhiAwardV1;
  if (!verifyWildsLivingOperationPlan(operation).ok || operation.category !== "construction"
    || !operation.participants.some((participant) => participant.kind === "player" && participant.id === event.actorId)
    || state.livingOperations[operation.operationId] || !verifyWildsWorldEmissionProof(emission)
    || emission.parentHead !== currentEmission.head || emission.revision !== currentEmission.revision + 1
    || canonicalPortableCardJson(emission.consumedOperationIds) !== canonicalPortableCardJson([...currentEmission.consumedOperationIds, operation.operationId].sort())
    || !verifyWildsStewardPhiAward(phiAward) || phiAward.ownerReceizId !== event.actorId
    || phiAward.operationId !== operation.operationId || phiAward.operationPlanDigest !== operation.planDigest
    || phiAward.sourceEmissionHead !== currentEmission.head || phiAward.admittedEmissionHead !== emission.head
    || phiAward.amountPhiMicro !== amountPhiMicro || state.stewardPhiAwards[phiAward.awardId]
    || !/^[1-9][0-9]{0,39}$/.test(amountPhiMicro)) throw new Error("wilds_world_steward_economy_invalid");
  const amount = BigInt(amountPhiMicro);
  const regionId = String(operation.intention.regionId ?? "");
  const globalDelta = BigInt(currentEmission.globalRemainingPhiMicro) - BigInt(emission.globalRemainingPhiMicro);
  const regionDelta = BigInt(wildsEmissionRegionRemaining(currentEmission, regionId)) - BigInt(wildsEmissionRegionRemaining(emission, regionId));
  const classDelta = BigInt(currentEmission.classRemainingPhiMicro.construction ?? "-1") - BigInt(emission.classRemainingPhiMicro.construction ?? "-1");
  if (globalDelta !== amount || regionDelta !== amount || classDelta !== amount) throw new Error("wilds_world_steward_emission_invalid");
  return {
    livingOperations: { ...state.livingOperations, [operation.operationId]: operation },
    worldEmission: emission,
    stewardPhiAwards: { ...state.stewardPhiAwards, [phiAward.awardId]: phiAward },
    contributionHistory: [...state.contributionHistory, { operationId: operation.operationId, amountPhiMicro, eventId: event.eventId }].slice(-4_096)
  };
}

export function reduceWildsWorldEvent(state: WildsWorldProjection, event: CompatibleWildsWorldEvent): WildsWorldProjection {
  if (isContinuousConstructionEvent(event.kind)) {
    if (!verifyWildsWorldEvent(event).ok) throw new Error("wilds_world_event_invalid");
    const payload = recordPayload(event.payload);
    const receipt = state.constructionCommandReceipts?.[event.causeId];
    if (!validConstructionHead(payload.commandDigest)) throw new Error("wilds_construction_command_digest_invalid");
    if (receipt) {
      if (receipt.commandDigest !== payload.commandDigest || receipt.eventPayloadDigest !== constructionProofDigest(event.payload)
        || receipt.actorId !== event.actorId || receipt.kind !== event.kind) throw new Error("wilds_construction_command_conflict");
      return state;
    }
  }
  if (state.recentEventIds.includes(event.eventId)) return state;
  if (state.cursor) {
    const prior = cursorAsEvent(state.cursor);
    if (compareWildsWorldEvents(prior, event) >= 0) {
      throw new Error("wilds_world_event_order_invalid");
    }
  }
  const continuity = verifyWildsWorldEvent(event, state.cursor ? cursorAsEvent(state.cursor) : null);
  if (!continuity.ok) throw new Error(continuity.errors[0] ?? "wilds_world_event_invalid");
  const payload = recordPayload(event.payload);

  switch (event.kind) {
    case 'construction.clearance_derived': {
      if (!('uPulse' in event)) throw Error('wilds_clearance_temporal_source_required');
      const carried = payload as unknown as WildsBuildingClearanceEventPayload;
      if (carried.ruleHead !== WILDS_BUILDING_CLEARANCE_RULE_HEAD || !verifyWildsBuildingClearance(carried.clearance,
        { world: state, buildingId: carried.buildingId, buildingHead: carried.buildingHead, sourceCheckpoints: carried.sourceCheckpoints, kaiUPulse: event.uPulse,...(carried.historicalContext?{historicalContext:carried.historicalContext}:{}) })
        || carried.clearance.buildingOwnerId !== event.actorId || carried.clearance.kaiUPulse !== event.uPulse) throw Error('wilds_clearance_event_binding_invalid');
      return appendEvent(state, event, { buildingClearances: { ...state.buildingClearances, [carried.clearance.clearanceId]: carried.clearance } });
    }
    case 'construction.clearance_picked_up': {
      if(!('uPulse' in event))throw Error('wilds_clearance_temporal_source_required');
      const command=payload.command as import('../../lib/receiz/wilds-clearance-admission-v128').WildsClearancePickupCommandV128;
      if(command.commandId!==event.causeId)throw Error('wilds_clearance_pickup_binding_invalid');
      const pickup=resolveWildsClearancePickupV128(command,event.actorId,event.uPulse);
      if(canonicalPortableCardJson(pickup)!==canonicalPortableCardJson(payload.pickup)||state.clearancePickups?.[event.causeId])throw Error('wilds_clearance_pickup_binding_invalid');
      return appendEvent(state,event,{clearancePickups:{...state.clearancePickups,[event.causeId]:pickup},clearanceTaken:{...state.clearanceTaken,[pickup.pileId]:pickup.taken},
        ...(pickup.member.kind==='material'?{materialLots:{...state.materialLots,[pickup.member.id]:pickup.member.materialLot}}:{})});
    }
    case 'creation.acted': {
      if(!('uPulse' in event))throw Error('creation_action_temporal_source_required');
      const action=payload.record as WildsCreationActionRecord;
      if(!action||action.command.commandId!==event.causeId||payload.commandDigest!==constructionProofDigest(action.command))throw Error('creation_action_event_binding_invalid');
      const expected=resolveWorldCreationAction(state,action.command,event.actorId,event.uPulse);
      if(constructionProofDigest(expected.record)!==constructionProofDigest(action)||constructionProofDigest(expected.records)!==constructionProofDigest(payload.records))throw Error('creation_action_event_successor_invalid');
      const priorEvents=Object.fromEntries(Object.keys(expected.records).flatMap(id=>state.creationEvents?.[id]?[[state.creationEvents[id].eventId,state.creationEvents[id]]]:[]));
      return appendEvent(state,event,{creations:{...state.creations,...expected.records},creationEvents:{...state.creationEvents,...priorEvents,...Object.fromEntries(Object.keys(expected.records).map(id=>[id,event])),[event.eventId]:event},constructionCommandReceipts:{...state.constructionCommandReceipts,[event.causeId]:{commandDigest:payload.commandDigest as string,eventPayloadDigest:constructionProofDigest(event.payload),actorId:event.actorId,kind:event.kind}}});
    }

    case "creation.constructed":
    case "creation.evolved": {
      if (!("uPulse" in event)) throw new Error("creation_world_temporal_source_required");
      const source = payload.record as WildsCreationSourceRecord;
      if (!source?.command || source.command.type !== (event.kind === "creation.constructed" ? "creation.construct" : "creation.evolve") || source.command.commandId !== event.causeId || payload.commandDigest !== constructionProofDigest(source.command)) throw new Error("creation_world_event_binding_invalid");
      const expected = resolveWorldCreationBuild(state, source.command, event.actorId, event.uPulse).record;
      if (constructionProofDigest(source) !== constructionProofDigest(expected)) throw new Error("creation_world_successor_invalid");
      const after = appendEvent(state, event, {
        creations: { ...state.creations, [source.instance.instanceId]: source },
        creationEvents: { ...state.creationEvents, ...(state.creationEvents?.[source.instance.instanceId] ? { [state.creationEvents[source.instance.instanceId].eventId]: state.creationEvents[source.instance.instanceId] } : {}), [source.instance.instanceId]: event, [event.eventId]: event },
        consumedMaterialLots: { ...state.consumedMaterialLots, ...Object.fromEntries(source.command.resources.map(lot => [lot.id, source.instance.instanceId])) },
        constructionCommandReceipts: { ...state.constructionCommandReceipts, [event.causeId]: { commandDigest: payload.commandDigest as string, eventPayloadDigest: constructionProofDigest(event.payload), actorId: event.actorId, kind: event.kind } }
      });
      if (source.command.clearanceSourceCheckpoints !== undefined) {
        const clearance = deriveWildsBuildingClearance({ world: after, buildingId: source.instance.instanceId,
          buildingHead: source.instance.head, sourceCheckpoints: source.command.clearanceSourceCheckpoints, kaiUPulse: event.uPulse });
        return { ...after, buildingClearances: { ...after.buildingClearances, [clearance.clearanceId]: clearance } };
      }
      return after;
    }
    case "construction.weathered": {
      if (!("uPulse" in event) || event.actorId !== "receiz:pulse" || !Array.isArray(payload.conditions) || payload.conditions.length > 16) throw new Error("wilds_weather_authority_invalid");
      const conditions = { ...state.constructionConditions };
      const seen = new Set<string>();
      for (const condition of payload.conditions as WildsConstructionCondition[]) {
        if (seen.has(condition.componentId)) throw new Error("wilds_weather_duplicate_component");
        seen.add(condition.componentId);
        const expected = projectWildsConstructionWeather(state, condition.componentId, wildsWorldEventUPulse(event));
        if (!expected || constructionProofDigest(expected) !== constructionProofDigest(condition)) throw new Error("wilds_weather_transition_invalid");
        conditions[condition.componentId] = condition;
      }
      return appendEvent(state, event, { constructionConditions: conditions });
    }
    case "construction.component_maintained":
    case "construction.project_created":
    case "construction.burrow_dug":
    case "construction.component_adjusted":
    case "construction.component_placed":
    case "construction.material_contributed":
    case "construction.work_contributed":
      return reduceContinuousConstruction(state, event, payload);
    case "site.spawned": {
      const site = entity<WildsWorldSiteProjection>(payload.site, "site");
      if (state.sites[site.id]) throw new Error("wilds_world_site_exists");
      return appendEvent(state, event, { sites: { ...state.sites, [site.id]: site } });
    }
    case "site.phase_changed": {
      const siteId = String(payload.siteId ?? "");
      const phase = String(payload.phase ?? "") as WildsDynamicSitePhase;
      const site = state.sites[siteId];
      if (!site) throw new Error("wilds_world_site_missing");
      return appendEvent(state, event, { sites: { ...state.sites, [siteId]: { ...site, phase } } });
    }
    case "boss.emerged": {
      const boss = entity<WildsWorldBossProjection>(payload.boss, "boss");
      const raid = payload.raid ? entity<WildsWorldRaidProjection>(payload.raid, "raid") : null;
      const site = state.sites[boss.siteId];
      if (!site || state.bosses[boss.id] || state.defeatedBossIds.includes(boss.id)) throw new Error("wilds_world_boss_emergence_invalid");
      return appendEvent(state, event, {
        bosses: { ...state.bosses, [boss.id]: boss },
        raids: raid ? { ...state.raids, [raid.id]: raid } : state.raids,
        sites: { ...state.sites, [site.id]: { ...site, bossId: boss.id, phase: "emerged" } }
      });
    }
    case "raid.joined":
    case "raid.contributed":
    case "raid.entered":
    case "raid.acted":
    case "raid.lease_changed":
    case "raid.retreated": {
      const raid = entity<WildsWorldRaidProjection>(payload.raid, "raid");
      const boss = payload.boss ? entity<WildsWorldBossProjection>(payload.boss, "boss") : null;
      return appendEvent(state, event, {
        raids: { ...state.raids, [raid.id]: raid },
        bosses: boss ? { ...state.bosses, [boss.id]: boss } : state.bosses
      });
    }
    case "boss.defeated": {
      const bossId = String(payload.bossId ?? "");
      const boss = state.bosses[bossId];
      if (!boss || state.defeatedBossIds.includes(bossId)) throw new Error("wilds_world_boss_defeat_invalid");
      const defeatedAt = String(payload.defeatedAt ?? event.occurredAt);
      return appendEvent(state, event, {
        bosses: { ...state.bosses, [bossId]: { ...boss, phase: "defeated", health: 0, defeatedAt } },
        defeatedBossIds: [...state.defeatedBossIds, bossId]
      });
    }
    case "site.memorialized": {
      const siteId = String(payload.siteId ?? "");
      const site = state.sites[siteId];
      if (!site) throw new Error("wilds_world_site_missing");
      return appendEvent(state, event, { sites: { ...state.sites, [siteId]: { ...site, phase: "memorialized" } } });
    }
    case "ecology.spawned": {
      const site = entity<WildsWorldEcologyProjection>(payload.site, "ecology_site");
      if (state.ecologySites[site.id]) throw new Error("wilds_world_ecology_site_exists");
      return appendEvent(state, event, { ecologySites: { ...state.ecologySites, [site.id]: site } });
    }
    case "ecology.phase_changed": {
      const siteId = String(payload.siteId ?? "");
      const phase = String(payload.phase ?? "") as WildsWorldEcologyProjection["phase"];
      const site = state.ecologySites[siteId];
      if (!site) throw new Error("wilds_world_ecology_site_missing");
      return appendEvent(state, event, { ecologySites: { ...state.ecologySites, [siteId]: { ...site, phase } } });
    }
    case "ecology.discovered":
    case "ecology.contributed": {
      const site = entity<WildsWorldEcologyProjection>(payload.site, "ecology_site");
      if (!state.ecologySites[site.id]) throw new Error("wilds_world_ecology_site_missing");
      return appendEvent(state, event, { ecologySites: { ...state.ecologySites, [site.id]: site } });
    }
    case "ecology.resolved":
    case "ecology.historicized": {
      const site = entity<WildsWorldEcologyProjection>(payload.site, "ecology_site");
      if (!state.ecologySites[site.id]) throw new Error("wilds_world_ecology_site_missing");
      return appendEvent(state, event, {
        ecologySites: { ...state.ecologySites, [site.id]: site },
        ecologyHistory: state.ecologyHistory.includes(site.id) ? state.ecologyHistory : [...state.ecologyHistory, site.id].slice(-512)
      });
    }
    case "grove.discovered": {
      const grove = recordPayload(payload.grove) as unknown as WildsRegenerativeGroveV1;
      const emission = recordPayload(payload.emission) as unknown as WildsWorldEmissionProofV1;
      if (!verifyWildsRegenerativeGrove(grove) || !verifyWildsWorldEmissionProof(emission)) throw new Error("wilds_world_grove_discovery_invalid");
      if (state.groves[grove.groveId]) throw new Error("wilds_world_grove_exists");
      if (state.worldEmission && state.worldEmission.head !== emission.head) throw new Error("wilds_world_emission_conflict");
      return appendEvent(state, event, {
        groves: { ...state.groves, [grove.groveId]: grove },
        worldEmission: emission
      });
    }
    case "grove.operation_admitted": {
      const grove = recordPayload(payload.grove) as unknown as WildsRegenerativeGroveV1;
      const operation = recordPayload(payload.operation) as unknown as WildsLivingOperationPlanV1;
      const emission = recordPayload(payload.emission) as unknown as WildsWorldEmissionProofV1;
      const amountPhiMicro = String(payload.amountPhiMicro ?? "");
      const resourceLot = payload.resourceLot ?? null;
      const currentGrove = state.groves[grove.groveId];
      const currentEmission = wildsWorldSourceEmission(state);
      if (!currentGrove || grove.parentHead !== currentGrove.head || grove.revision !== currentGrove.revision + 1
        || grove.lastKaiUPulse !== operation.kaiUPulse || !verifyWildsRegenerativeGrove(grove)
        || !verifyWildsLivingOperationPlan(operation).ok || operation.intention.featureId !== grove.groveId
        || emission.parentHead !== currentEmission.head
        || emission.revision !== currentEmission.revision + 1 || !verifyWildsWorldEmissionProof(emission)
        || canonicalPortableCardJson(emission.consumedOperationIds) !== canonicalPortableCardJson([...currentEmission.consumedOperationIds, operation.operationId].sort())
        || !/^(?:0|[1-9][0-9]{0,39})$/.test(amountPhiMicro)) {
        throw new Error("wilds_world_grove_operation_invalid");
      }
      const harvest = operation.intention.kind === "grove.harvest-honey";
      if (harvest) {
        if (!verifyWildsResourceLot(resourceLot)
          || resourceLot.ownerReceizId !== event.actorId
          || resourceLot.source.groveId !== grove.groveId
          || resourceLot.source.groveSourceHead !== currentGrove.head
          || resourceLot.source.groveAdmittedHead !== grove.head
          || resourceLot.source.operationId !== operation.operationId
          || resourceLot.source.operationPlanDigest !== operation.planDigest
          || state.resourceLots[resourceLot.lotId]) {
          throw new Error("wilds_world_grove_resource_lot_invalid");
        }
      } else if (resourceLot !== null) {
        throw new Error("wilds_world_grove_resource_lot_invalid");
      }
      const emitted = BigInt(currentEmission.globalRemainingPhiMicro) - BigInt(emission.globalRemainingPhiMicro);
      const regionId = String(operation.intention.regionId ?? "");
      const contributionClass = operation.category === "construction" ? "construction" : "ecology";
      const regionEmitted = BigInt(currentEmission.regionRemainingPhiMicro[regionId] ?? "-1") - BigInt(emission.regionRemainingPhiMicro[regionId] ?? "-1");
      const classEmitted = BigInt(currentEmission.classRemainingPhiMicro[contributionClass] ?? "-1") - BigInt(emission.classRemainingPhiMicro[contributionClass] ?? "-1");
      if (emitted.toString() !== amountPhiMicro || regionEmitted !== emitted || classEmitted !== emitted) throw new Error("wilds_world_grove_emission_invalid");
      return appendEvent(state, event, {
        groves: { ...state.groves, [grove.groveId]: grove },
        resourceLots: harvest ? { ...state.resourceLots, [(resourceLot as WildsResourceLotV1).lotId]: resourceLot as WildsResourceLotV1 } : state.resourceLots,
        resourceCustody: harvest ? { ...state.resourceCustody, [(resourceLot as WildsResourceLotV1).lotId]: {
          ownerReceizId: (resourceLot as WildsResourceLotV1).ownerReceizId,
          subjectId: "",
          subjectHead: (resourceLot as WildsResourceLotV1).head.replace(/^sha256:/, ""),
          receiptId: "genesis",
          transferId: "genesis"
        } } : state.resourceCustody,
        livingOperations: { ...state.livingOperations, [operation.operationId]: operation },
        worldEmission: emission,
        contributionHistory: [...state.contributionHistory, { operationId: operation.operationId, amountPhiMicro, eventId: event.eventId }].slice(-4_096)
      });
    }
    case "resource.package_transitioned": {
      const command = payload.command as WildsResourcePackageCommand;
      if (!command || (!command.type.startsWith("resource.package.") && command.type !== "resource.food.consume")) throw Error("wilds_resource_package_command_invalid");
      return appendEvent(state, event, applyWildsResourcePackageCommand(state, command, event.actorId, wildsWorldEventUPulse(event)));
    }
    case "resource.custody_transferred": {
      const lotId = String(payload.lotId ?? "");
      const ownerReceizId = String(payload.ownerReceizId ?? "");
      const subjectId = String(payload.subjectId ?? "");
      const subjectHead = String(payload.subjectHead ?? "");
      const receiptId = String(payload.receiptId ?? "");
      const transferId = String(payload.transferId ?? "");
      if (!state.resourceLots[lotId] || !ownerReceizId || !subjectId || !/^[a-f0-9]{64}$/.test(subjectHead)
        || !receiptId || !transferId || ownerReceizId !== event.actorId) throw new Error("wilds_world_resource_transfer_invalid");
      const current = state.resourceCustody[lotId];
      if (current?.transferId === transferId) {
        throw new Error("wilds_world_resource_transfer_replay");
      }
      return appendEvent(state, event, { resourceCustody: { ...state.resourceCustody, [lotId]: { ownerReceizId, subjectId, subjectHead, receiptId, transferId } } });
    }
    case "resource.material_custody_transferred": {
      const lotId = String(payload.lotId ?? "");
      const ownerReceizId = String(payload.ownerReceizId ?? "");
      const subjectId = String(payload.subjectId ?? "");
      const subjectHead = String(payload.subjectHead ?? "");
      const receiptId = String(payload.receiptId ?? "");
      const transferId = String(payload.transferId ?? "");
      if (!state.materialLots[lotId] || !ownerReceizId || !subjectId || !/^[a-f0-9]{64}$/.test(subjectHead)
        || !receiptId || !transferId || ownerReceizId !== event.actorId
        || state.consumedMaterialLots[lotId] || state.reservedMaterialLots[lotId] || state.storedMaterialLots[lotId]) {
        throw new Error("wilds_world_material_transfer_invalid");
      }
      const current = state.materialCustody[lotId];
      if (current?.transferId === transferId) throw new Error("wilds_world_material_transfer_replay");
      return appendEvent(state, event, { materialCustody: { ...state.materialCustody, [lotId]: { ownerReceizId, subjectId, subjectHead, receiptId, transferId } } });
    }
    case "resource.material_harvested": {
      const source = recordPayload(payload.source) as unknown as WildsResourceSource;
      const sourceState = recordPayload(payload.sourceState) as unknown as WildsHarvestedSourceStateV1;
      const lot = recordPayload(payload.lot) as unknown as WildsMaterialLotV1;
      if (!isCanonicalWildsResourceSource(source)
        || !verifyWildsHarvestedSourceState(sourceState) || sourceState.sourceId !== source.sourceId
        || !verifyWildsMaterialLot(lot) || lot.ownerReceizId !== event.actorId || lot.source.sourceId !== source.sourceId
        || lot.source.admittedSourceHead !== sourceState.head || state.materialLots[lot.lotId]) {
        throw new Error("wilds_world_material_harvest_invalid");
      }
      const current = state.harvestedSources[source.sourceId] ?? initialWildsHarvestedSourceState(source);
      if (sourceState.parentHead !== current.head || sourceState.revision !== current.revision + 1
        || lot.source.sourceHead !== current.head || sourceState.harvestedCapacity < 1
        || sourceState.harvestedCapacity > source.capacity) throw new Error("wilds_world_material_conservation_invalid");
      const nextToolValue = payload.tool;
      let stewardTools = state.stewardTools;
      if (nextToolValue) {
        const nextTool = recordPayload(nextToolValue) as unknown as WildsStewardToolV1;
        const currentTool = state.stewardTools[nextTool.toolId];
        if (!currentTool || !verifyWildsStewardTool(nextTool) || currentTool.ownerReceizId !== event.actorId
          || nextTool.parentHead !== currentTool.head || nextTool.revision !== currentTool.revision + 1
          || nextTool.durability.remaining !== currentTool.durability.remaining - 1
          || state.equippedStewardTools[event.actorId] !== nextTool.toolId
          || nextTool.capability !== source.requirements.creature) throw new Error("wilds_world_material_tool_invalid");
        stewardTools = { ...state.stewardTools, [nextTool.toolId]: nextTool };
      }
      const economyValues = [payload.emission, payload.amountPhiMicro, payload.phiAward];
      const economy = economyValues.every((value) => value === undefined)
        ? {}
        : economyValues.every((value) => value !== undefined)
          ? stewardEconomyPatch(state, event, payload)
          : (() => { throw new Error("wilds_world_steward_economy_invalid"); })();
      return appendEvent(state, event, {
        harvestedSources: { ...state.harvestedSources, [source.sourceId]: sourceState },
        materialLots: { ...state.materialLots, [lot.lotId]: lot },
        stewardTools,
        ...economy
      });
    }
    case "structure.built": {
      const structure = recordPayload(payload.structure) as unknown as WildsStructureV1;
      if (!verifyWildsStructure(structure) || structure.ownerReceizId !== event.actorId || state.structures[structure.structureId]) {
        throw new Error("wilds_world_structure_invalid");
      }
      for (let index = 0; index < structure.consumedLotIds.length; index += 1) {
        const lotId = structure.consumedLotIds[index]!;
        const lot = state.materialLots[lotId];
        if (!lot || wildsMaterialCustodian(state, lot) !== event.actorId || lot.head !== structure.consumedLotHeads[index]
          || state.consumedMaterialLots[lotId] || state.storedMaterialLots[lotId]) throw new Error("wilds_world_structure_material_invalid");
      }
      const expectedOperation = createWildsStewardStructureOperation({ structure, lots: structure.consumedLotIds.map(id => state.materialLots[id]),
        ownerReceizId: structure.ownerReceizId, actorReceizId: event.actorId, playerHead: sha256PortableBasis(event.actorId) });
      if (canonicalPortableCardJson(expectedOperation) !== canonicalPortableCardJson(payload.operation)) throw new Error("wilds_world_structure_source_mismatch");
      const economy = stewardEconomyPatch(state, event, payload);
      return appendEvent(state, event, {
        structures: { ...state.structures, [structure.structureId]: structure },
        consumedMaterialLots: {
          ...state.consumedMaterialLots,
          ...Object.fromEntries(structure.consumedLotIds.map((lotId) => [lotId, structure.structureId]))
        },
        ...economy
      });
    }
    case "construction.site_placed": {
      const site = recordPayload(payload.site) as unknown as WildsConstructionSiteV1;
      if (!verifyWildsConstructionSite(site) || site.stage !== "placed" || site.revision !== 0
        || site.placedByReceizId !== event.actorId || state.constructionSites[site.siteId]
        || Object.values(state.structures).some((structure) => worldDistance(structure.position,site.position) < (site.blueprint === "trail-bridge" ? 9.25 : 7.25))
        || Object.values(state.constructionSites).some((existing) => existing.stage !== "complete" && worldDistance(existing.position,site.position) < (site.blueprint === "trail-bridge" ? 9.25 : 7.25))) {
        throw new Error("wilds_world_construction_site_invalid");
      }
      return appendEvent(state, event, { constructionSites: { ...state.constructionSites, [site.siteId]: site } });
    }
    case "construction.site_contributed": {
      const site = recordPayload(payload.site) as unknown as WildsConstructionSiteV1;
      const current = state.constructionSites[site.siteId];
      if (!current || !verifyWildsConstructionSite(site) || current.stage === "complete" || site.stage === "complete"
        || site.parentHead !== current.head || site.revision !== current.revision + 1) throw new Error("wilds_world_construction_site_transition_invalid");
      const prior = new Map(current.contributedLots.map((entry) => [entry.lotId, entry]));
      if (current.contributedLots.some((entry) => canonicalPortableCardJson(site.contributedLots.find((candidate) => candidate.lotId === entry.lotId)) !== canonicalPortableCardJson(entry))) {
        throw new Error("wilds_world_construction_site_transition_invalid");
      }
      const additions = site.contributedLots.filter((entry) => !prior.has(entry.lotId));
      if (additions.length < 1 || additions.some((entry) => {
        const lot = state.materialLots[entry.lotId];
        return entry.ownerReceizId !== event.actorId || !lot || wildsMaterialCustodian(state, lot) !== event.actorId || lot.head !== entry.lotHead || lot.kind !== entry.kind
          || state.consumedMaterialLots[entry.lotId] || state.storedMaterialLots[entry.lotId] || state.reservedMaterialLots[entry.lotId];
      })) throw new Error("wilds_world_construction_material_invalid");
      return appendEvent(state, event, {
        constructionSites: { ...state.constructionSites, [site.siteId]: site },
        reservedMaterialLots: { ...state.reservedMaterialLots, ...Object.fromEntries(additions.map((entry) => [entry.lotId, site.siteId])) }
      });
    }
    case "construction.site_worked": {
      const site = recordPayload(payload.site) as unknown as WildsConstructionSiteV1;
      const structure = recordPayload(payload.structure) as unknown as WildsStructureV1;
      const current = state.constructionSites[site.siteId];
      if (!current || !verifyWildsConstructionSite(site) || current.stage !== "materials-ready" || site.stage !== "complete"
        || site.parentHead !== current.head || site.revision !== current.revision + 1
        || !verifyWildsStructure(structure) || state.structures[structure.structureId]
        || site.terminalStructureId !== structure.structureId || site.terminalStructureHead !== structure.head
        || structure.ownerReceizId !== current.placedByReceizId
        || canonicalPortableCardJson(structure.consumedLotIds) !== canonicalPortableCardJson(current.contributedLots.map((entry) => entry.lotId))
        || canonicalPortableCardJson(structure.consumedLotHeads) !== canonicalPortableCardJson(current.contributedLots.map((entry) => entry.lotHead))) {
        throw new Error("wilds_world_construction_completion_invalid");
      }
      for (const entry of current.contributedLots) {
        const lot = state.materialLots[entry.lotId];
        if (!lot || lot.head !== entry.lotHead || state.reservedMaterialLots[entry.lotId] !== site.siteId || state.consumedMaterialLots[entry.lotId]) {
          throw new Error("wilds_world_construction_material_invalid");
        }
      }
      const reservedMaterialLots = { ...state.reservedMaterialLots };
      for (const entry of current.contributedLots) delete reservedMaterialLots[entry.lotId];
      const expectedOperation = createWildsStewardStructureOperation({ structure, lots: structure.consumedLotIds.map(id => state.materialLots[id]),
        ownerReceizId: structure.ownerReceizId, actorReceizId: event.actorId, playerHead: sha256PortableBasis(event.actorId) });
      if (canonicalPortableCardJson(expectedOperation) !== canonicalPortableCardJson(payload.operation)) throw new Error("wilds_world_structure_source_mismatch");
      const economy = stewardEconomyPatch(state, event, payload);
      return appendEvent(state, event, {
        constructionSites: { ...state.constructionSites, [site.siteId]: site },
        structures: { ...state.structures, [structure.structureId]: structure },
        reservedMaterialLots,
        consumedMaterialLots: { ...state.consumedMaterialLots, ...Object.fromEntries(structure.consumedLotIds.map((lotId) => [lotId, structure.structureId])) },
        ...economy
      });
    }
    case "tool.crafted": {
      const tool = recordPayload(payload.tool) as unknown as WildsStewardToolV1;
      if (!verifyWildsStewardTool(tool) || tool.ownerReceizId !== event.actorId || state.stewardTools[tool.toolId]
        || resolveWildsCraftWorkstation(state, tool.workstationId)?.head !== tool.workstationHead
        || resolveWildsCraftWorkstation(state, tool.workstationId)?.ownerReceizId !== event.actorId) throw new Error("wilds_world_tool_invalid");
      for (let index = 0; index < tool.consumedLotIds.length; index += 1) {
        const lotId = tool.consumedLotIds[index]!;
        const lot = state.materialLots[lotId];
        if (!lot || wildsMaterialCustodian(state, lot) !== event.actorId || lot.head !== tool.consumedLotHeads[index]
          || state.consumedMaterialLots[lotId] || state.storedMaterialLots[lotId] || state.reservedMaterialLots[lotId]) throw new Error("wilds_world_tool_material_invalid");
      }
      const workstation = resolveWildsCraftWorkstation(state, tool.workstationId)!;
      const lots = tool.consumedLotIds.map((id) => state.materialLots[id]);
      const expectedTool = createWildsStewardTool({ kind: tool.kind, ownerReceizId: event.actorId, workstation, lots,
        builder: tool.builder, materialContributorReceizIds: tool.materialContributorReceizIds, kaiUPulse: tool.kaiUPulse });
      const expectedOperation = createWildsStewardToolOperation({ tool: expectedTool, lots, workstation, ownerReceizId: event.actorId, playerHead: sha256PortableBasis(event.actorId) });
      if (canonicalPortableCardJson(expectedTool) !== canonicalPortableCardJson(tool)
        || canonicalPortableCardJson(expectedOperation) !== canonicalPortableCardJson(payload.operation)) throw new Error("wilds_world_tool_source_mismatch");
      const economy = stewardEconomyPatch(state, event, payload);
      return appendEvent(state, event, {
        stewardTools: { ...state.stewardTools, [tool.toolId]: tool },
        consumedMaterialLots: { ...state.consumedMaterialLots, ...Object.fromEntries(tool.consumedLotIds.map((lotId) => [lotId, tool.toolId])) },
        ...economy
      });
    }
    case "tool.equipped": {
      const toolId = String(payload.toolId ?? "");
      const tool = state.stewardTools[toolId];
      if (!tool || tool.ownerReceizId !== event.actorId || tool.durability.remaining < 1) throw new Error("wilds_world_tool_equip_invalid");
      return appendEvent(state, event, { equippedStewardTools: { ...state.equippedStewardTools, [event.actorId]: toolId } });
    }
    case "camp.torch_lit": {
      const {lotId,lotHead}=payload;
      const lot=typeof lotId==="string" && state.materialLots[lotId];
      if (!lot || !verifyWildsMaterialLot(lot) || lot.lotId!==lotId || lot.head!==lotHead || lot.kind!=="timber"
        || wildsMaterialCustodian(state,lot)!==event.actorId || state.consumedMaterialLots[lot.lotId]
        || state.storedMaterialLots[lot.lotId] || state.reservedMaterialLots[lot.lotId])
        throw Error("wilds_torch_timber_unavailable");
      return appendEvent(state,event,{consumedMaterialLots:{...state.consumedMaterialLots,[lot.lotId]:event.causeId}});
    }
    case "storage.material_moved": {
      const lotId = String(payload.lotId ?? "");
      const cacheId = String(payload.cacheId ?? "");
      const direction = String(payload.direction ?? "");
      const lot = state.materialLots[lotId];
      const cache = resolveWildsMaterialCache(state, cacheId);
      if (!lot || wildsMaterialCustodian(state, lot) !== event.actorId || state.consumedMaterialLots[lotId]
        || state.reservedMaterialLots[lotId] || !cache || cache.ownerReceizId !== event.actorId
        || (direction !== "deposit" && direction !== "withdraw")) throw new Error("wilds_world_storage_invalid");
      if (direction === "deposit") {
        if (state.storedMaterialLots[lotId]) throw new Error("wilds_world_storage_already_stored");
        return appendEvent(state, event, { storedMaterialLots: { ...state.storedMaterialLots, [lotId]: cacheId } });
      }
      if (state.storedMaterialLots[lotId] !== cacheId) throw new Error("wilds_world_storage_lot_missing");
      const storedMaterialLots = { ...state.storedMaterialLots };
      delete storedMaterialLots[lotId];
      return appendEvent(state, event, { storedMaterialLots });
    }
    case "team.created":
    case "team.joined":
    case "team.invited":
    case "team.invite_accepted":
    case "team.role_changed":
    case "team.event_scheduled":
    case "team.squad_assembled": {
      const team = entity<WildsWorldTeamProjection>(payload.team, "team");
      if (event.kind === "team.squad_assembled") {
        const previous = state.teams[team.id];
        const role = previous?.members?.find(member => member.playerId === event.actorId)?.role ?? (previous?.captainId === event.actorId ? "captain" : null);
        if (role !== "captain" && role !== "officer") throw new Error("wilds_social_organizer_forbidden");
        if (!previous || canonicalPortableCardJson({ ...team, events: previous.events }) !== canonicalPortableCardJson(previous)
          || team.events?.length !== previous.events?.length
          || team.events?.some((entry, index) => {
            const prior = previous.events?.[index];
            return !prior || canonicalPortableCardJson({ ...entry, squadPlayerIds: prior.squadPlayerIds }) !== canonicalPortableCardJson(prior)
              || entry.squadPlayerIds.length > 6 || new Set(entry.squadPlayerIds).size !== entry.squadPlayerIds.length
              || entry.squadPlayerIds.some(id => !previous.memberIds.includes(id));
          })) throw new Error("wilds_social_squad_scope_invalid");
      }
      return appendEvent(state, event, { teams: { ...state.teams, [team.id]: team } });
    }
    case "city.transitioned":
    case "clan.transitioned":
      return appendEvent(state, event, reduceWildsCivicEvent(state, event, payload));
    case "community.transitioned": {
      const request = payload.request as CommunityRequest;
      const previous = request && Object.hasOwn(state.communities ?? {}, request.communityId) ? state.communities?.[request.communityId] : undefined;
      if (!previous && Object.keys(state.communities ?? {}).length >= 32) throw new Error("wilds_community:Community capacity reached.");
      const community = transitionCommunity(previous, request, event.actorId, wildsWorldEventUPulse(event), event.causeId);
      return appendEvent(state, event, { communities: { ...state.communities, [community.id]: community } });
    }
    case "social.abuse_reported": {
      const report = recordPayload(payload.report);
      if (report.claimant !== undefined) {
        if (report.claimant !== event.actorId || report.claimStatus !== "ALLEGED" || typeof report.id !== "string" || typeof report.subject !== "string" || typeof report.proposition !== "string") throw new Error("wilds_constitution_claim_invalid");
        return appendEvent(state, event, { constitutionalClaims: { ...state.constitutionalClaims, [report.id]: { id: report.id, claimant: event.actorId, subject: report.subject, proposition: report.proposition, status: "ALLEGED", sourceEventId: event.eventId } } });
      }
      return appendEvent(state, event, {}); // Legacy report receipts establish no guilt.
    }
    case "league.scored": {
      const league = recordPayload(payload.league) as WildsLeagueProjection;
      if (league.seasonId !== "v3-genesis") throw new Error("wilds_world_league_invalid");
      return appendEvent(state, event, { league });
    }
    case "story.chapter_opened": {
      const chapter = recordPayload(payload.chapter) as WildsStoryChapterProjection;
      sagaIdentity(chapter.dayId, "day");
      sagaIdentity(chapter.chapterId, "chapter");
      if (chapter.frameworkVersion !== "kai-saga.v1") throw new Error("wilds_story_framework_invalid");
      sagaTime(chapter.openedAt);
      sagaTime(chapter.endsAt);
      if (chapter.endsAt <= chapter.openedAt) throw new Error("wilds_story_window_invalid");
      if (state.story.activeChapter && state.story.activeChapter.dayId !== chapter.dayId && !state.story.settledDayIds.includes(state.story.activeChapter.dayId)) {
        throw new Error("wilds_story_prior_chapter_unsettled");
      }
      return appendEvent(state, event, { story: { ...state.story, activeChapter: { ...chapter } } });
    }
    case "story.objective_contributed": {
      const dayId = sagaIdentity(payload.dayId, "day");
      const objectiveId = sagaIdentity(payload.objectiveId, "objective");
      const playerId = sagaIdentity(payload.playerId, "player");
      sagaIdentity(payload.verb, "verb");
      const amount = Number(payload.amount);
      if (!Number.isSafeInteger(amount) || amount < 1 || amount > 100) throw new Error("wilds_story_contribution_invalid");
      if (state.story.activeChapter?.dayId !== dayId || state.story.settledDayIds.includes(dayId)) throw new Error("wilds_story_chapter_inactive");
      const player = playerSagaState(state, playerId);
      const trainerXp = Math.min(10_000, player.trainerXp + amount);
      return appendEvent(state, event, {
        story: { ...state.story, objectiveTotals: { ...state.story.objectiveTotals, [objectiveId]: (state.story.objectiveTotals[objectiveId] ?? 0) + amount } },
        players: {
          ...state.players,
          [playerId]: {
            ...player,
            trainerXp,
            trainerLevel: Math.min(100, 1 + Math.floor(trainerXp / 100)),
            contributions: { ...player.contributions, [objectiveId]: (player.contributions[objectiveId] ?? 0) + amount }
          }
        }
      });
    }
    case "story.chapter_settled": {
      const memory = recordPayload(payload.memory) as unknown as WildsChapterMemory;
      sagaIdentity(memory.chapterId, "chapter");
      sagaIdentity(memory.dayId, "day");
      sagaIdentity(memory.hookId, "hook");
      sagaIdentity(memory.settledEventId, "settlement");
      sagaTime(memory.settledAt);
      if (!new Set(["success", "partial", "failure", "unopposed"]).has(memory.outcome)) throw new Error("wilds_story_outcome_invalid");
      if (state.story.settledDayIds.includes(memory.dayId)) throw new Error("wilds_story_chapter_already_settled");
      if (state.story.activeChapter?.dayId !== memory.dayId || state.story.activeChapter.chapterId !== memory.chapterId) throw new Error("wilds_story_chapter_inactive");
      return appendEvent(state, event, {
        story: {
          ...state.story,
          memories: [...state.story.memories, { ...memory }].slice(-2_048),
          settledDayIds: [...state.story.settledDayIds, memory.dayId].slice(-2_048)
        }
      });
    }
    case "story.achievement_granted": {
      const grant = recordPayload(payload.grant) as unknown as WildsAchievementGrantProjection;
      const grantId = sagaIdentity(grant.grantId, "achievement_grant");
      const playerId = sagaIdentity(grant.playerId, "player");
      sagaIdentity(grant.definitionId, "achievement");
      sagaIdentity(grant.scopeInstanceId, "scope");
      const reward = recordPayload(grant.reward) as unknown as WildsReward;
      sagaIdentity(reward.id, "reward");
      const player = playerSagaState(state, playerId);
      const existing = player.achievementGrants[grantId];
      if (existing && canonicalPortableCardJson(existing) !== canonicalPortableCardJson(grant)) throw new Error("wilds_story_achievement_divergent");
      if (existing) return appendEvent(state, event, {});
      return appendEvent(state, event, {
        players: {
          ...state.players,
          [playerId]: {
            ...player,
            achievementGrantIds: [...player.achievementGrantIds, grantId].slice(-4_096),
            rewardIds: player.rewardIds.includes(reward.id) ? player.rewardIds : [...player.rewardIds, reward.id].slice(-4_096),
            achievementGrants: { ...player.achievementGrants, [grantId]: { ...grant, reward: { ...reward } } }
          }
        }
      });
    }
    case "story.trainer_encountered":
    case "story.trainer_battle_settled": {
      const trainer = entity<WildsTrainerWorldProjection>(payload.trainer, "story_trainer");
      const existing = state.trainers[trainer.id];
      if (existing && event.kind === "story.trainer_battle_settled" && existing.settledMatchId === trainer.settledMatchId && canonicalPortableCardJson(existing) !== canonicalPortableCardJson(trainer)) {
        throw new Error("wilds_story_trainer_battle_divergent");
      }
      if (event.kind === "story.trainer_battle_settled") {
        const playerId = sagaIdentity(payload.playerId, "player");
        const xpAward = Number(payload.xpAward);
        if (!Number.isSafeInteger(xpAward) || xpAward < 0 || xpAward > 100) throw new Error("wilds_story_trainer_xp_invalid");
        const player = playerSagaState(state, playerId);
        const trainerXp = Math.min(10_000, player.trainerXp + xpAward);
        return appendEvent(state, event, {
          trainers: { ...state.trainers, [trainer.id]: trainer },
          players: { ...state.players, [playerId]: { ...player, trainerXp, trainerLevel: Math.min(100, 1 + Math.floor(trainerXp / 100)) } }
        });
      }
      return appendEvent(state, event, { trainers: { ...state.trainers, [trainer.id]: trainer } });
    }
    case "story.tournament_opened":
    case "story.tournament_entered":
    case "story.tournament_round_settled":
    case "story.tournament_settled": {
      const tournament = entity<WildsTournamentWorldProjection>(payload.tournament, "story_tournament");
      const existing = state.tournaments[tournament.id];
      if (existing?.phase === "settled" && canonicalPortableCardJson(existing) !== canonicalPortableCardJson(tournament)) throw new Error("wilds_story_tournament_divergent");
      return appendEvent(state, event, { tournaments: { ...state.tournaments, [tournament.id]: tournament } });
    }
  }
}

function projectionDigest(projection: WildsWorldProjection) {
  return sha256PortableBasis(canonicalPortableCardJson(projection));
}

// Preview, final placement and persistence ask for the same checkpoint.
// Keep one bounded browser encoding, weakly held by its source. A mutable
// projection must compare in full even when its revision has not changed.
let lastCheckpoint = new WeakMap<WildsWorldProjection,{text:string;digest:string}>();
function checkpointDigest(projection:WildsWorldProjection) {
  if (typeof self === 'undefined') return projectionDigest(projection);
  const text = canonicalPortableCardJson(projection);
  const prior = lastCheckpoint.get(projection);
  if (prior && prior.text === text) return prior.digest;
  const digest = sha256PortableBasis(text);
  if (text.length <= 262144) {
    lastCheckpoint = new WeakMap([[projection,{text,digest}]]);
  }
  return digest;
}

export function checkpointWildsWorld(projection: WildsWorldProjection): WildsWorldCheckpoint {
  return {
    schema: "receiz.wilds_world_checkpoint.v3",
    worldId: WILDS_WORLD_ID,
    revision: projection.revision,
    lastEventId: projection.cursor?.eventId ?? null,
    projectionDigest: checkpointDigest(projection),
    projection
  };
}

function verifyCheckpoint(checkpoint: WildsWorldCheckpoint) {
  return checkpoint.schema === "receiz.wilds_world_checkpoint.v3"
    && checkpoint.worldId === WILDS_WORLD_ID
    && checkpoint.revision === checkpoint.projection.revision
    && checkpoint.lastEventId === (checkpoint.projection.cursor?.eventId ?? null)
    && checkpoint.projectionDigest === projectionDigest(checkpoint.projection);
}

export function replayWildsWorld(events: readonly CompatibleWildsWorldEvent[], checkpoint?: WildsWorldCheckpoint) {
  if (checkpoint && !verifyCheckpoint(checkpoint)) throw new Error("wilds_world_checkpoint_invalid");
  return events.reduce(reduceWildsWorldEvent, hydrateWildsWorldProjection(checkpoint?.projection));
}

/** Restore historical optional-map defaults. This is not proof admission;
 * external checkpoints must still pass replayWildsWorld's digest verification. */
export function hydrateWildsWorldProjection(projection?: WildsWorldProjection): WildsWorldProjection {
  return projection ? {
    ...projection,
    groves: projection.groves ?? {},
    resourceLots: projection.resourceLots ?? {},
    resourceCustody: projection.resourceCustody ?? {},
    harvestedSources: projection.harvestedSources ?? {},
    materialLots: projection.materialLots ?? {},
    materialCustody: projection.materialCustody ?? {},
    consumedMaterialLots: projection.consumedMaterialLots ?? {},
    structures: projection.structures ?? {},
    burrows: projection.burrows ?? {},
    constructionProjects: projection.constructionProjects ?? {},
    constructionChunks: projection.constructionChunks ?? {},
    constructionComponents: projection.constructionComponents ?? {},
    constructionMaterialContributions: projection.constructionMaterialContributions ?? {},
    constructionWorkContributions: projection.constructionWorkContributions ?? {},
    constructionCommandReceipts: projection.constructionCommandReceipts ?? {},
    constructionSites: projection.constructionSites ?? {},
    reservedMaterialLots: projection.reservedMaterialLots ?? {},
    stewardTools: projection.stewardTools ?? {},
    equippedStewardTools: projection.equippedStewardTools ?? {},
    storedMaterialLots: projection.storedMaterialLots ?? {},
    stewardPhiAwards: projection.stewardPhiAwards ?? {},
    livingOperations: projection.livingOperations ?? {},
    worldEmission: projection.worldEmission ?? null,
    contributionHistory: projection.contributionHistory ?? []
  } : initialWildsWorldProjection();
}

function isContinuousConstructionEvent(kind: string) {
  return ["creation.constructed", "creation.evolved", "creation.acted", "construction.component_maintained", "construction.burrow_dug", "construction.project_created", "construction.component_adjusted", "construction.component_placed", "construction.material_contributed", "construction.work_contributed"].includes(kind);
}

export function projectWildsConstructionProgressFromWorld(world: WildsWorldProjection, componentId: string) {
  const component = world.constructionComponents[componentId];
  if (!component || !verifyWildsConstructionComponent(component)) throw new Error("wilds_construction_component_missing");
  return projectWildsConstructionProgress(component, Object.values(world.constructionMaterialContributions), Object.values(world.constructionWorkContributions));
}

function reduceContinuousConstruction(state: WildsWorldProjection, event: CompatibleWildsWorldEvent, payload: Record<string, unknown>): WildsWorldProjection {
  const invalid = () => { throw new Error("wilds_construction_transition_invalid"); };
  const same = (a: unknown, b: unknown) => constructionProofDigest(a) === constructionProofDigest(b);
  const finish = (patch: Partial<WildsWorldProjection>) => appendEvent(state, event, {
    ...patch,
    constructionCommandReceipts: { ...state.constructionCommandReceipts, [event.causeId]: {
      commandDigest: payload.commandDigest as string, eventPayloadDigest: constructionProofDigest(event.payload), actorId: event.actorId, kind: event.kind
    } }
  });
  if (event.kind === "construction.component_maintained") {
    if (!("uPulse" in event)) return invalid();
    const command = payload.command as WildsMaintenanceCommand;
    if (!command || command.type !== "construction.component.maintain" || command.commandId !== event.causeId || constructionProofDigest(command) !== payload.commandDigest) return invalid();
    const condition = resolveWildsMaintenance(state, command, event.actorId, wildsWorldEventUPulse(event));
    if (!condition || !same(condition, payload.condition)) return invalid();
    return finish({ constructionConditions: { ...state.constructionConditions, [condition.componentId]: condition },
      ...(command.lotId ? { consumedMaterialLots: { ...state.consumedMaterialLots, [command.lotId]: `repair:${condition.head}` } } : {}) });
  }
  if (event.kind === "construction.burrow_dug") {
    const proof=payload.burrow;
    if(!verifyWildsBurrow(proof)||proof.ownerReceizId!==event.actorId||proof.commandId!==event.causeId||state.burrows?.[proof.id])return invalid();
    const expected=createWildsBurrow({burrows:state.burrows??{},request:proof.request,ownerReceizId:event.actorId,creature:proof.creature,commandId:event.causeId,kaiUPulse:proof.kaiUPulse,actorPosition:payload.actorPosition as {x:number;y:number;z:number}});
    if(!same(expected,proof))return invalid();
    return finish({burrows:{...state.burrows,[proof.id]:proof}});
  }
  if (event.kind === "construction.project_created") {
    const project = payload.project;
    if (!verifyWildsConstructionProject(project) || project.ownerReceizId !== event.actorId || project.commandId !== event.causeId
      || project.revision !== 0 || project.firstChunkId !== null || state.constructionProjects[project.projectId]) return invalid();
    return finish({ constructionProjects: { ...state.constructionProjects, [project.projectId]: project } });
  }
  if (event.kind === "construction.component_adjusted") {
    const component = payload.component;
    if (!verifyWildsConstructionComponent(component)) return invalid();
    const previous = state.constructionComponents[component.componentId];
    if (!previous || previous.ownerReceizId !== event.actorId || component.adjustmentCommandId !== event.causeId) return invalid();
    const project = state.constructionProjects[previous.projectId];
    if (!project || !canWildsConstructionProject(project, event.actorId, "renovate")) return invalid();
    const position = payload.actorPosition as {x:number;z:number} | undefined;
    if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.z)
      || [previous, component].some(piece => worldDistance(piece.transform.position,position)>6)) return invalid();
    const preview = previewWildsConstructionAdjustment(state, previous.componentId, payload.request as WildsConstructionPlacementRequest);
    if (preview.blocker) return invalid();
    const expected = adjustWildsConstructionComponent({component: previous, placement: preview.placement, evidence: preview.evidence, commandId: event.causeId, kaiUPulse: component.kaiUPulse});
    if (!same(component, expected)) return invalid();
    const page = Object.values(state.constructionChunks).find(chunk => chunk.projectId === previous.projectId && chunk.references.some(ref => ref.componentId === previous.componentId && ref.componentHead === previous.head));
    if (!page) return invalid();
    const chunk = reviseWildsConstructionChunkReference(page, previous, component, component.kaiUPulse);
    if (!same(payload.chunk, chunk)) return invalid();
    return finish({constructionComponents: {...state.constructionComponents, [component.componentId]: component},
      constructionChunks: {...state.constructionChunks, [chunk.chunkId]: chunk},
      constructionRecoverySources: {...state.constructionRecoverySources, [previous.head]: previous, [page.head]: page}});
  }
  if (event.kind === "construction.component_placed") {
    const component = payload.component;
    const chunk = payload.chunk;
    if (!verifyWildsConstructionComponent(component) || !verifyWildsConstructionChunk(chunk)) return invalid();
    const project = state.constructionProjects[component.projectId];
    if (!project || !canWildsConstructionProject(project, event.actorId, "plan") || component.ownerReceizId !== event.actorId
      || component.commandId !== event.causeId || component.projectHead !== project.head || state.constructionComponents[component.componentId]
      || !same(component.region, project.region) || !same(chunk.region, project.region) || chunk.projectId !== project.projectId) return invalid();
    let current: WildsConstructionChunkV1;
    if (project.firstChunkId === null) {
      if (chunk.page !== 0 || state.constructionChunks[chunk.chunkId]) return invalid();
      current = createWildsConstructionChunk({ project, kaiUPulse: component.kaiUPulse });
    } else {
      let page = state.constructionChunks[project.firstChunkId];
      const visited = new Set<string>();
      while (page && page.chunkId !== chunk.chunkId && page.nextChunkId && !visited.has(page.chunkId)) {
        visited.add(page.chunkId); page = state.constructionChunks[page.nextChunkId];
      }
      if (!page || page.chunkId !== chunk.chunkId || !verifyWildsConstructionChunk(page)) return invalid();
      current = page;
    }
    const expected = appendWildsConstructionChunkReference({ chunk: current, component, kaiUPulse: component.kaiUPulse });
    if (!same(chunk, expected.chunk) || !same(payload.continuation ?? null, expected.continuation ?? null)) return invalid();
    if (expected.continuation && state.constructionChunks[expected.continuation.chunkId]) return invalid();
    const nextProject = appendWildsConstructionProjectChunk({ project, chunk: project.firstChunkId === null ? chunk : state.constructionChunks[project.firstChunkId], kaiUPulse: component.kaiUPulse });
    if (nextProject.head !== project.head ? !verifyWildsConstructionProject(payload.project) || !same(payload.project, nextProject)
      : payload.project !== undefined && (!verifyWildsConstructionProject(payload.project) || !same(payload.project, project))) return invalid();
    return finish({ constructionProjects: { ...state.constructionProjects, [project.projectId]: nextProject },
      constructionChunks: { ...state.constructionChunks, [chunk.chunkId]: chunk, ...(expected.continuation ? { [expected.continuation.chunkId]: expected.continuation } : {}) },
      constructionComponents: { ...state.constructionComponents, [component.componentId]: component } });
  }
  if (event.kind === "construction.material_contributed") {
    if (!Array.isArray(payload.contributions) || !payload.contributions.length || payload.contributions.length > 64) return invalid();
    const materials = { ...state.constructionMaterialContributions };
    const reserved = { ...state.reservedMaterialLots };
    let componentId: string | undefined;
    for (const proof of payload.contributions) {
      if (!verifyWildsMaterialContribution(proof)) return invalid();
      const component = state.constructionComponents[proof.componentId];
      const project = state.constructionProjects[proof.projectId];
      const lot = state.materialLots[proof.lotId];
      if (!component || !verifyWildsConstructionComponent(component) || !project || !canWildsConstructionProject(project, event.actorId, "contribute")
        || component.projectId !== project.projectId || component.head !== proof.componentHead || proof.kaiUPulse < component.kaiUPulse || proof.commandId !== event.causeId
        || proof.contributorReceizId !== event.actorId || proof.custodianReceizId !== event.actorId
        || !lot || !verifyWildsMaterialLot(lot) || !same(lot, proof.lot) || wildsMaterialCustodian(state, lot) !== event.actorId
        || state.consumedMaterialLots[lot.lotId] || state.storedMaterialLots[lot.lotId] || reserved[lot.lotId] || materials[proof.contributionId]
        || componentId !== undefined && componentId !== component.componentId) return invalid();
      componentId = component.componentId;
      materials[proof.contributionId] = proof; reserved[lot.lotId] = component.componentId;
    }
    return finish({ constructionMaterialContributions: materials, reservedMaterialLots: reserved });
  }
  const proof = payload.contribution;
  if (!verifyWildsWorkContribution(proof)) return invalid();
  const component = state.constructionComponents[proof.componentId];
  const project = state.constructionProjects[proof.projectId];
  if (!component || !project || !canWildsConstructionProject(project, event.actorId, "work") || component.projectId !== project.projectId
    || component.head !== proof.componentHead || proof.kaiUPulse < component.kaiUPulse || proof.commandId !== event.causeId || proof.worker.kind !== "player"
    || proof.worker.receizId !== event.actorId || proof.amount !== 1 || state.constructionWorkContributions[proof.contributionId]) return invalid();
  // Every sealed dependency must already be admitted on this exact structural lineage.
  for (const ref of proof.priorWork) {
    const prior = state.constructionWorkContributions[ref.contributionId];
    if (!prior || prior.head !== ref.contributionHead || !constructionComponentCarriesHead(component, prior.componentHead) || prior.componentId !== component.componentId) return invalid();
  }
  for (const allocation of proof.stageAllocations) for (const ref of allocation.materials) {
    const material = state.constructionMaterialContributions[ref.contributionId];
    const lot = material && state.materialLots[material.lotId];
    if (!material || material.head !== ref.contributionHead || material.componentId !== component.componentId || !constructionComponentCarriesHead(component, material.componentHead)
      || !lot || !verifyWildsMaterialLot(lot) || lot.head !== material.lotHead || wildsMaterialCustodian(state, lot) !== material.custodianReceizId
      || state.storedMaterialLots[lot.lotId]
      || (state.reservedMaterialLots[lot.lotId] !== component.componentId && state.consumedMaterialLots[lot.lotId] !== component.componentId)) return invalid();
  }
  const before = projectWildsConstructionProgressFromWorld(state, component.componentId);
  const work = { ...state.constructionWorkContributions, [proof.contributionId]: proof };
  const after = projectWildsConstructionProgress(component, Object.values(state.constructionMaterialContributions), Object.values(work));
  if (after.allocationConflicts.length || after.invalidWorkContributionIds.length || after.work.contributed <= before.work.contributed
    || !after.appliedWorkContributionIds.includes(proof.contributionId) || before.embeddedLotIds.some(id => !after.embeddedLotIds.includes(id))) return invalid();
  const reserved = { ...state.reservedMaterialLots }, consumed = { ...state.consumedMaterialLots };
  for (const lotId of after.embeddedLotIds.filter(id => !before.embeddedLotIds.includes(id))) {
    if (reserved[lotId] !== component.componentId || consumed[lotId] || state.storedMaterialLots[lotId]) return invalid();
    delete reserved[lotId]; consumed[lotId] = component.componentId;
  }
  let economy: Partial<WildsWorldProjection> = {};
  if (payload.rewardPolicy !== undefined) {
    if (payload.rewardPolicy !== WILDS_CONSTRUCTION_WORK_REWARD_POLICY) return invalid();
    const expected = settleWildsConstructionWork({ component, contribution: proof, currentEmission: wildsWorldSourceEmission(state) });
    verifyWildsBuildSettlement(payload, expected);
    economy = stewardEconomyPatch(state, event, payload);
  } else if (["operation", "emission", "phiAward", "amountPhiMicro"].some(key => payload[key] !== undefined)) return invalid();
  return finish({ ...economy, constructionWorkContributions: work, reservedMaterialLots: reserved, consumedMaterialLots: consumed });
}

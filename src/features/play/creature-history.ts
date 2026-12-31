import { applyAdventureConditionDelta, validateAdventureCondition } from "./adventure/card-condition";
import { applyGrowthEvent, growthReferences } from "./growth-engine";
import { deriveKaiKlokMoment, deriveKaiKlokMomentFromUPulse } from "./kai-klok-moment";
import { freezeProofData, isDeeplyFrozenPlainProofData } from "./immutable-proof-data";
import { canonicalPortableCardJson, sha256PortableBasis, canonicalHistoryParts, carriedHistoryDigestSteps, digestCarriedHistory, dialogueStreamingThreshold } from "./portable-card";
import {
  CREATURE_HISTORY_NAMESPACE,
  type CreateCreatureHistoryAdmissionInput,
  type CreateCreatureHistoryInput,
  type CreatureHistoryAdmissionEnvelope,
  type CreatureHistoryAdmissionNode,
  type CreatureHistoryAdmittedAuthority,
  type CreatureHistoryAuthorityVerifier,
  type CreatureHistoryChain,
  type CreatureHistoryEffect,
  type CreatureHistoryEvent,
  type CreatureHistoryEventDraft,
  type CreatureHistoryKaiCoordinate,
  type CreatureHistoryProjection,
  type CreatureHistoryRecord,
  type CreatureAutonomyMandate,
  type CreatureContinuityEvent,
  type CreatureContinuityProjection,
  type CreatureObserverMemoryProjection,
  type CreatureObserverMemoryTurn
} from "./creature-history-types";

const DIGEST = /^sha256:[a-f0-9]{64}$/;
const IDENTITY = /^[a-z0-9:._-]{1,180}$/i;
const MAX_GAMEPLAY_EVENTS = 16_384;
const MAX_EFFECTS = 32;
export const MAX_REFERENCES = 512;
export const MAX_CREATURE_OBSERVER_USER_TEXT = 600;
export const MAX_CREATURE_OBSERVER_REPLY_TEXT = 2_400;
const ADMITTED_AUTHORITIES = new Set<CreatureHistoryAdmittedAuthority>(["admitted", "verified-receipt", "canonical"]);

function longMemory(projection: CreatureHistoryProjection) {
  return (projection.observerMemory?.turns.length ?? 0) >= dialogueStreamingThreshold;
}

function* sameProjection(a: CreatureHistoryProjection, b: CreatureHistoryProjection): Generator<undefined,boolean> {
  if (!longMemory(a) && !longMemory(b)) return canonicalPortableCardJson(a) === canonicalPortableCardJson(b);
  const right = canonicalHistoryParts(b);
  for (const part of canonicalHistoryParts(a)) {
    if (part !== right.next().value) return false;
    if (part.length >= 16384) yield;
  }
  return !!right.next().done;
}

function digest(value: unknown) {
  return sha256PortableBasis(canonicalPortableCardJson(value));
}

function canonicalTime(value: string) {
  const milliseconds = Date.parse(value);
  return Number.isFinite(milliseconds) && new Date(milliseconds).toISOString() === value;
}

function kaiForDraft(draft: Pick<CreatureHistoryEventDraft, "occurredAt" | "kai">): CreatureHistoryKaiCoordinate {
  if (draft.kai) return { ...draft.kai };
  const moment = deriveKaiKlokMoment({ occurredAt: draft.occurredAt, authority: "local" });
  return {
    uPulse: moment.uPulse,
    pulse: moment.pulse,
    beat: moment.beat,
    stepIndex: moment.stepIndex,
    weekday: moment.weekday,
    chakra: moment.chakra,
    coordinate: moment.coordinate
  };
}

function validateKai(kai: CreatureHistoryKaiCoordinate) {
  if (!Number.isSafeInteger(kai.uPulse)
    || !Number.isSafeInteger(kai.pulse)
    || !Number.isSafeInteger(kai.beat)
    || !Number.isSafeInteger(kai.stepIndex)
    || kai.beat < 0
    || kai.stepIndex < 0
    || !kai.weekday.trim()
    || !kai.chakra.trim()
    || !kai.coordinate.trim()) throw new Error("creature_history_kai_invalid");
  const canonical = deriveKaiKlokMomentFromUPulse({ uPulse: kai.uPulse, authority: "admitted" });
  if (kai.pulse !== canonical.pulse
    || kai.beat !== canonical.beat
    || kai.stepIndex !== canonical.stepIndex
    || kai.weekday !== canonical.weekday
    || kai.chakra !== canonical.chakra
    || kai.coordinate !== canonical.coordinate) throw new Error("creature_history_kai_invalid");
}

function validateTextList(values: readonly string[], error: string, digestOnly = false) {
  if (values.length > MAX_REFERENCES || new Set(values).size !== values.length) throw new Error(error);
  if (values.some((value) => digestOnly ? !DIGEST.test(value) : !IDENTITY.test(value))) throw new Error(error);
}

function validateRecord(record: CreatureHistoryRecord) {
  for (const value of Object.values(record)) {
    if (!Number.isSafeInteger(value) || value < 0 || value > 1_000_000) throw new Error("creature_history_record_invalid");
  }
}

// Private to a single replay of a pinned chain. Compare the actual strings,
// including their order, before checking just the new suffix. Checkpoints can
// replace the list, so any changed prefix starts a fresh validation.
function growthReferenceValidator() {
  const checked: string[] = [];
  const ids = new Set<string>();
  return (values: readonly string[]) => {
    if (!Array.isArray(values) || values.length > MAX_REFERENCES) throw Error("creature_history_growth_invalid");
    if (values.length < checked.length || checked.some((id, index) => id !== values[index])) {
      checked.length = 0;
      ids.clear();
    }
    for (let i = checked.length; i < values.length; i++) {
      const id = values[i]!;
      if (typeof id !== "string") return validateTextList(values, "creature_history_growth_invalid");
      if (!IDENTITY.test(id) || ids.has(id)) throw Error("creature_history_growth_invalid");
      checked.push(id);
      ids.add(id);
    }
  };
}
type CheckGrowthReferences = ReturnType<typeof growthReferenceValidator>;

function validateGrowth(projection: CreatureHistoryProjection, checkReferences?: CheckGrowthReferences) {
  const growth = projection.growth;
  if (!Number.isSafeInteger(growth.bond) || growth.bond < 0 || growth.bond > 1_000_000) throw new Error("creature_history_growth_invalid");
  for (const value of Object.values(growth.paths)) {
    if (!Number.isSafeInteger(value) || value < 0 || value > 1_000_000) throw new Error("creature_history_growth_invalid");
  }
  if (checkReferences) checkReferences(growth.eventIds);
  else validateTextList(growth.eventIds, "creature_history_growth_invalid");
  validateTextList(growth.achievementIds, "creature_history_growth_invalid");
  validateTextList(growth.consumedAchievementIds, "creature_history_growth_invalid");
  validateTextList(growth.completedQuestIds, "creature_history_growth_invalid");
  if (growth.recoveryUntil !== null && !canonicalTime(growth.recoveryUntil)) throw new Error("creature_history_growth_invalid");
}

function creatureObserverTurnUnsigned(turn: CreatureObserverMemoryTurn) {
  const { digest: _digest, ...unsigned } = turn;
  return unsigned;
}

function validObserverText(value: string, maximum: number) {
  return value.length > 0 && value.length <= maximum && value.trim() === value;
}

// A turn's contents never change after admission and deep freeze. Its
// position and asset binding still have to match on every traversal.
const checkedImmutableTurns = new WeakSet<CreatureObserverMemoryTurn>();

export function validateCreatureObserverTurn(
  turn: CreatureObserverMemoryTurn,
  expectedPrevious: string | null,
  assetId?: string
) {
  if ((assetId !== undefined && turn.assetId !== assetId)
    || turn.previousTurnDigest !== expectedPrevious) throw new Error("creature_observer_memory_invalid");
  if (checkedImmutableTurns.has(turn)) return;
  if (turn.schema !== "receiz.wildz.creature_observer_turn.v1"
    || !IDENTITY.test(turn.assetId)
    || !IDENTITY.test(turn.turnId)
    || !IDENTITY.test(turn.ownerActorId)
    || (turn.observer !== "receiz-twin" && turn.observer !== "receiz-twin-local")
    || !canonicalTime(turn.observedAt)
    || !validObserverText(turn.userText, MAX_CREATURE_OBSERVER_USER_TEXT)
    || !validObserverText(turn.creatureText, MAX_CREATURE_OBSERVER_REPLY_TEXT)
    || !DIGEST.test(turn.contextDigest)
    || !DIGEST.test(turn.digest)
    || turn.digest !== digest(creatureObserverTurnUnsigned(turn))) throw new Error("creature_observer_memory_invalid");
  if (isDeeplyFrozenPlainProofData(turn) && Object.keys(turn).length === 11
    && ["schema","assetId","turnId","observedAt","observer","ownerActorId","userText","creatureText",
      "contextDigest","previousTurnDigest","digest"].every(key=>Object.hasOwn(turn,key))) {
    checkedImmutableTurns.add(turn);
  }
}

export function validateCreatureObserverMemory(
  memory: CreatureObserverMemoryProjection,
  assetId?: string
) {
  if (memory.schema !== "receiz.wildz.creature_observer_memory.v1"
    || !Array.isArray(memory.turns)) throw new Error("creature_observer_memory_invalid");
  let head: string | null = null;
  const turnIds = new Set<string>();
  for (const turn of memory.turns) {
    validateCreatureObserverTurn(turn, head, assetId);
    if (turnIds.has(turn.turnId)) throw new Error("creature_observer_memory_invalid");
    turnIds.add(turn.turnId);
    head = turn.digest;
  }
  if (memory.headDigest !== head) throw new Error("creature_observer_memory_invalid");
  return memory;
}

export function createCreatureObserverMemoryTurn(input: Readonly<{
  assetId: string;
  turnId: string;
  observedAt: string;
  ownerActorId: string;
  userText: string;
  creatureText: string;
  contextDigest: string;
  previousTurnDigest: string | null;
  observer?: CreatureObserverMemoryTurn["observer"];
}>): CreatureObserverMemoryTurn {
  const unsigned = {
    schema: "receiz.wildz.creature_observer_turn.v1" as const,
    ...input,
    observer: input.observer ?? "receiz-twin" as const
  };
  const turn = { ...unsigned, digest: digest(unsigned) };
  validateCreatureObserverTurn(turn, input.previousTurnDigest, input.assetId);
  return turn;
}

function appendCreatureObserverTurn(
  projection: CreatureHistoryProjection,
  turn: CreatureObserverMemoryTurn
): CreatureHistoryProjection {
  const current = projection.observerMemory ?? {
    schema: "receiz.wildz.creature_observer_memory.v1" as const,
    turns: [],
    headDigest: null
  };
  validateCreatureObserverMemory(current, projection.assetId);
  if (turn.assetId !== projection.assetId
    || turn.previousTurnDigest !== current.headDigest) throw new Error("creature_observer_memory_invalid");
  const observerMemory = {
    schema: "receiz.wildz.creature_observer_memory.v1" as const,
    turns: [...current.turns, turn],
    headDigest: turn.digest
  };
  // applyEffects checks the complete resulting projection before returning.
  return { ...projection, observerMemory };
}

const CONTINUITY_ACTIONS = new Set(["explore", "meet", "bond", "discover", "barter-keepsake"]);
const CONTINUITY_KINDS = new Set([...CONTINUITY_ACTIONS, "feed", "comfort", "treat", "neglect", "mandate-activated", "mandate-paused"]);
const MAX_CONTINUITY_EVENTS = 2_048;

function unsignedMandate(mandate: CreatureAutonomyMandate) {
  const { digest: _digest, ...unsigned } = mandate;
  return unsigned;
}

function unsignedContinuityEvent(event: CreatureContinuityEvent) {
  const { digest: _digest, ...unsigned } = event;
  return unsigned;
}

export function validateCreatureAutonomyMandate(mandate: CreatureAutonomyMandate, assetId?: string) {
  if (mandate.schema !== "receiz.wildz.creature_autonomy_mandate.v1"
    || !IDENTITY.test(mandate.mandateId)
    || !IDENTITY.test(mandate.assetId)
    || (assetId !== undefined && mandate.assetId !== assetId)
    || !IDENTITY.test(mandate.ownerReceizId)
    || !["active", "paused"].includes(mandate.status)
    || !mandate.allowedActions.length
    || mandate.allowedActions.length > CONTINUITY_ACTIONS.size
    || new Set(mandate.allowedActions).size !== mandate.allowedActions.length
    || mandate.allowedActions.some((action) => !CONTINUITY_ACTIONS.has(action))
    || !Number.isSafeInteger(mandate.maxActionsPerDay)
    || mandate.maxActionsPerDay < 1
    || mandate.maxActionsPerDay > 24
    || !Number.isSafeInteger(mandate.maxAwayHours)
    || mandate.maxAwayHours < 1
    || mandate.maxAwayHours > 168
    || !canonicalTime(mandate.issuedAt)
    || !canonicalTime(mandate.changedAt)
    || Date.parse(mandate.changedAt) < Date.parse(mandate.issuedAt)
    || (mandate.previousMandateDigest !== null && !DIGEST.test(mandate.previousMandateDigest))
    || !DIGEST.test(mandate.digest)
    || mandate.digest !== digest(unsignedMandate(mandate))) throw new Error("creature_continuity_mandate_invalid");
  return mandate;
}

function validateCreatureContinuityEvent(event: CreatureContinuityEvent, expectedPrevious: string | null, assetId: string) {
  if (event.schema !== "receiz.wildz.creature_continuity_event.v1"
    || !IDENTITY.test(event.eventId)
    || !IDENTITY.test(event.commandId)
    || !IDENTITY.test(event.attemptId)
    || (event.transactionId !== null && !IDENTITY.test(event.transactionId))
    || event.assetId !== assetId
    || !IDENTITY.test(event.ownerReceizId)
    || !DIGEST.test(event.mandateDigest)
    || event.previousEventDigest !== expectedPrevious
    || !CONTINUITY_KINDS.has(event.kind)
    || !canonicalTime(event.occurredAt)
    || !IDENTITY.test(event.locationId)
    || (event.counterpartyId !== null && !IDENTITY.test(event.counterpartyId))
    || (event.counterpartyName !== null && (!event.counterpartyName.trim() || event.counterpartyName.length > 120))
    || !event.summary.trim()
    || event.summary.length > 600
    || !Number.isSafeInteger(event.relationshipDelta)
    || event.relationshipDelta < 0
    || event.relationshipDelta > 10
    || (event.keepsakeGiven !== null && !IDENTITY.test(event.keepsakeGiven))
    || (event.keepsakeReceived !== null && !IDENTITY.test(event.keepsakeReceived))
    || (event.discoveryId !== null && !IDENTITY.test(event.discoveryId))
    || !DIGEST.test(event.digest)
    || event.digest !== digest(unsignedContinuityEvent(event))) throw new Error("creature_continuity_event_invalid");
}

export function validateCreatureContinuityProjection(continuity: CreatureContinuityProjection, assetId: string) {
  if (continuity.schema !== "receiz.wildz.creature_continuity.v1"
    || continuity.events.length > MAX_CONTINUITY_EVENTS
    || (continuity.lastSettledAt !== null && !canonicalTime(continuity.lastSettledAt))
    || !IDENTITY.test(continuity.locationId)
    || continuity.relationships.length > 512
    || continuity.keepsakes.length > 512
    || continuity.discoveries.length > 512) throw new Error("creature_continuity_projection_invalid");
  if (continuity.mandate) validateCreatureAutonomyMandate(continuity.mandate, assetId);
  validateTextList(continuity.keepsakes, "creature_continuity_projection_invalid");
  validateTextList(continuity.discoveries, "creature_continuity_projection_invalid");
  let head: string | null = null;
  const eventIds = new Set<string>();
  for (const event of continuity.events) {
    validateCreatureContinuityEvent(event, head, assetId);
    if (eventIds.has(event.eventId)) throw new Error("creature_continuity_event_duplicate");
    eventIds.add(event.eventId);
    head = event.digest;
  }
  if (continuity.headDigest !== head) throw new Error("creature_continuity_projection_invalid");
  const relationshipIds = new Set<string>();
  for (const relationship of continuity.relationships) {
    if (!IDENTITY.test(relationship.subjectId)
      || relationshipIds.has(relationship.subjectId)
      || !relationship.name.trim()
      || relationship.name.length > 120
      || !Number.isSafeInteger(relationship.affinity)
      || relationship.affinity < 0
      || relationship.affinity > 1_000_000
      || !Number.isSafeInteger(relationship.meetings)
      || relationship.meetings < 1
      || !canonicalTime(relationship.lastMetAt)) throw new Error("creature_continuity_relationship_invalid");
    relationshipIds.add(relationship.subjectId);
  }
  return continuity;
}

function appendContinuityMandate(projection: CreatureHistoryProjection, mandate: CreatureAutonomyMandate) {
  validateCreatureAutonomyMandate(mandate, projection.assetId);
  const current = projection.continuity;
  if (mandate.previousMandateDigest !== (current?.mandate?.digest ?? null)) throw new Error("creature_continuity_mandate_parent_invalid");
  const continuity: CreatureContinuityProjection = current
    ? { ...current, mandate }
    : {
        schema: "receiz.wildz.creature_continuity.v1",
        mandate,
        headDigest: null,
        lastSettledAt: mandate.changedAt,
        events: [],
        relationships: [],
        keepsakes: [],
        discoveries: [],
        locationId: "wayfinder-hollow"
      };
  validateCreatureContinuityProjection(continuity, projection.assetId);
  return { ...projection, continuity };
}

function appendContinuityEvent(projection: CreatureHistoryProjection, event: CreatureContinuityEvent) {
  const current = projection.continuity;
  if (!current?.mandate || current.mandate.status !== "active" || event.mandateDigest !== current.mandate.digest) {
    throw new Error("creature_continuity_authority_denied");
  }
  validateCreatureContinuityEvent(event, current.headDigest, projection.assetId);
  if (current.events.some((candidate) => candidate.commandId === event.commandId || candidate.attemptId === event.attemptId)) {
    throw new Error("creature_continuity_command_duplicate");
  }
  const relationships = [...current.relationships];
  if (event.counterpartyId && event.counterpartyName && event.relationshipDelta) {
    const index = relationships.findIndex((relationship) => relationship.subjectId === event.counterpartyId);
    const prior = relationships[index];
    const next = {
      subjectId: event.counterpartyId,
      name: event.counterpartyName,
      affinity: Math.min(1_000_000, (prior?.affinity ?? 0) + event.relationshipDelta),
      meetings: (prior?.meetings ?? 0) + 1,
      lastMetAt: event.occurredAt
    };
    if (index >= 0) relationships[index] = next;
    else relationships.push(next);
  }
  const keepsakes = current.keepsakes.filter((item) => item !== event.keepsakeGiven);
  if (event.keepsakeReceived) keepsakes.push(event.keepsakeReceived);
  const continuity: CreatureContinuityProjection = {
    ...current,
    headDigest: event.digest,
    lastSettledAt: event.occurredAt,
    events: [...current.events, event],
    relationships,
    keepsakes: unique(keepsakes),
    discoveries: event.discoveryId ? unique([...current.discoveries, event.discoveryId]) : current.discoveries,
    locationId: event.locationId
  };
  validateCreatureContinuityProjection(continuity, projection.assetId);
  return { ...projection, continuity };
}

export function validateCreatureHistoryProjection(projection: CreatureHistoryProjection) {
  return checkProjection(projection);
}

function checkProjection(projection: CreatureHistoryProjection, checkReferences?: CheckGrowthReferences) {
  if (projection.schema !== "receiz.wildz.creature_history_projection.v1"
    || !IDENTITY.test(projection.assetId)
    || !IDENTITY.test(projection.formId)
    || !DIGEST.test(projection.livingRevisionDigest)
    || !Number.isSafeInteger(projection.level)
    || projection.level < 1
    || projection.level > 10
    || !Number.isSafeInteger(projection.xp)
    || projection.xp < 0
    || projection.xp > 99
    || !Number.isSafeInteger(projection.bond)
    || projection.bond < 0
    || projection.bond > 1_000_000
    || !Number.isSafeInteger(projection.stage)
    || projection.stage < 1
    || projection.stage > 3
    || !Number.isSafeInteger(projection.ascensionRank)
    || projection.ascensionRank < 0
    || projection.ascensionRank > 1_000_000) throw new Error("creature_history_projection_invalid");
  validateGrowth(projection, checkReferences);
  validateAdventureCondition(projection.condition);
  if (projection.condition.assetId !== projection.assetId
    || projection.bond !== projection.growth.bond
    || canonicalPortableCardJson(projection.mastery) !== canonicalPortableCardJson(projection.condition.mastery)) {
    throw new Error("creature_history_projection_invalid");
  }
  validateRecord(projection.record);
  validateTextList(projection.achievements, "creature_history_projection_invalid");
  validateTextList(projection.relationships, "creature_history_projection_invalid");
  validateTextList(projection.scars, "creature_history_projection_invalid");
  validateTextList(projection.upgrades, "creature_history_projection_invalid");
  if (projection.observerMemory) validateCreatureObserverMemory(projection.observerMemory, projection.assetId);
  if (projection.continuity) validateCreatureContinuityProjection(projection.continuity, projection.assetId);
  return projection;
}

function projectionDigest(projection: CreatureHistoryProjection) {
  validateCreatureHistoryProjection(projection);
  return longMemory(projection) ? digestCarriedHistory(projection) : digest(projection);
}

function unique(values: readonly string[]) {
  return [...new Set(values)];
}

function applyProgress(projection: CreatureHistoryProjection, effect: Extract<CreatureHistoryEffect, { kind: "progress" }>) {
  if (!Number.isSafeInteger(effect.xpDelta) || effect.xpDelta < 0 || effect.xpDelta > 1_000_000 || effect.growthEvents.length > 64) {
    throw new Error("creature_history_progress_invalid");
  }
  const totalXp = projection.xp + effect.xpDelta;
  const levels = Math.min(10 - projection.level, Math.floor(totalXp / 100));
  let growth = projection.growth;
  for (const event of effect.growthEvents) growth = applyGrowthEvent(growth, event);
  return {
    ...projection,
    level: projection.level + levels,
    xp: projection.level + levels >= 10 ? Math.min(99, totalXp % 100) : totalXp % 100,
    bond: growth.bond,
    growth,
    achievements: unique([...projection.achievements, ...growth.achievementIds])
  } satisfies CreatureHistoryProjection;
}

function applyRecord(projection: CreatureHistoryProjection, effect: Extract<CreatureHistoryEffect, { kind: "record" }>) {
  const record = { ...projection.record };
  for (const [key, amount] of Object.entries(effect.counters) as Array<[keyof CreatureHistoryRecord, number]>) {
    if (!(key in record) || !Number.isSafeInteger(amount) || amount < 0 || amount > 1_000_000) throw new Error("creature_history_record_invalid");
    record[key] = Math.min(1_000_000, record[key] + amount);
  }
  return {
    ...projection,
    record,
    achievements: unique([...projection.achievements, ...effect.achievementIds]),
    relationships: unique([...projection.relationships, ...effect.relationshipIds]),
    scars: unique([...projection.scars, ...effect.scarIds]),
    upgrades: unique([...projection.upgrades, ...effect.upgradeIds])
  } satisfies CreatureHistoryProjection;
}

function historyContains(parent: readonly string[], child: readonly string[]) {
  if (parent.length<16) return parent.every(value=>child.includes(value));
  const present=new Set(child);
  return parent.every(value=>present.has(value));
}

function carriesDialogue(prior: CreatureHistoryProjection, next: CreatureHistoryProjection) {
  // Both turn chains have already passed predecessor and head checks.
  // A retained prefix must match at each ordinal, including on migration.
  const before = prior.observerMemory?.turns;
  const after = next.observerMemory?.turns;
  return !before?.length || (!!after && before.length <= after.length &&
    before.every((turn,i)=>turn.digest===after[i]!.digest));
}

function assertCheckpointDoesNotRegress(prior: CreatureHistoryProjection, next: CreatureHistoryProjection) {
  if (prior.condition.life === "dead" && next.condition.life !== "dead") throw new Error("creature_history_mortality_irreversible");
  if ((next.level - 1) * 100 + next.xp < (prior.level - 1) * 100 + prior.xp
    || next.bond < prior.bond
    || !historyContains(prior.achievements, next.achievements)
    || !historyContains(prior.relationships, next.relationships)
    || !historyContains(prior.scars, next.scars)
    || !historyContains(prior.upgrades, next.upgrades)
    || !carriesDialogue(prior,next) || !historyContains(
      prior.continuity?.events.map((event) => event.digest) ?? [],
      next.continuity?.events.map((event) => event.digest) ?? []
    )) throw new Error("creature_history_projection_regression");
}

export function applyEffects(prior: CreatureHistoryProjection | null, effects: readonly CreatureHistoryEffect[], event?: CreatureHistoryEventDraft) {
  return applyHistoryEffects(prior, effects, event);
}

function applyHistoryEffects(prior: CreatureHistoryProjection | null, effects: readonly CreatureHistoryEffect[],
  event?: CreatureHistoryEventDraft, checkReferences?: CheckGrowthReferences) {
  if (!effects.length || effects.length > MAX_EFFECTS) throw new Error("creature_history_effects_invalid");
  let projection = prior;
  for (const effect of effects) {
    if (effect.kind === "legacy-checkpoint") {
      validateCreatureHistoryProjection(effect.projection);
      if (projection) assertCheckpointDoesNotRegress(projection, effect.projection);
      // On cooperative reopen the whole checkpoint is already immutable.
      // Retain those verified turns instead of copying the full transcript.
      const memory = effect.projection.observerMemory;
      projection = memory && longMemory(effect.projection) && isDeeplyFrozenPlainProofData(memory)
        ? {...structuredClone({...effect.projection,observerMemory:undefined}),observerMemory:memory}
        : structuredClone(effect.projection);
      continue;
    }
    if (!projection) throw new Error("creature_history_genesis_checkpoint_required");
    if (effect.kind === "progress") {
      projection = applyProgress(projection, effect);
      // A single local milestone already carries its exact id in the
      // causal event and its evidence. Keep the original inline references
      // just as growthReferences does for checkpoints. An unbound overflow
      // must still fail ordinary projection validation.
      if (projection.growth.eventIds.length === MAX_REFERENCES + 1 && effects.length === 1
        && effect.growthEvents.length === 1 && event?.effects === effects
        && event.rulesetVersion === "wildz.gameplay.v4-alpha" && event.source.authority === "local") {
        const id = effect.growthEvents[0]!.eventId;
        if (event.source.activityId === id && event.eventId === "history:" + id
          && event.evidence.sourceEventIds?.includes(id) && projection.growth.eventIds.at(-1) === id) {
          projection = {...projection, growth:growthReferences(projection.growth)};
        }
      }
    }
    if (effect.kind === "condition") {
      const condition = applyAdventureConditionDelta(projection.condition, effect.delta);
      projection = { ...projection, condition, mastery: { ...condition.mastery }, upgrades: unique([...projection.upgrades, ...condition.upgradeIds]) };
    }
    if (effect.kind === "record") projection = applyRecord(projection, effect);
    if (effect.kind === "observer-memory") projection = appendCreatureObserverTurn(projection, effect.turn);
    if (effect.kind === "continuity-mandate") projection = appendContinuityMandate(projection, effect.mandate);
    if (effect.kind === "continuity-event") projection = appendContinuityEvent(projection, effect.event);
    if (effect.kind === "transformation") {
      if (effect.fromRevisionDigest !== projection.livingRevisionDigest
        || !DIGEST.test(effect.toRevisionDigest)
        || !IDENTITY.test(effect.formId)
        || !Number.isSafeInteger(effect.stage)
        || effect.stage < projection.stage
        || effect.stage > 3
        || !Number.isSafeInteger(effect.ascensionRank)
        || effect.ascensionRank < projection.ascensionRank) throw new Error("creature_history_transformation_invalid");
      projection = {
        ...projection,
        formId: effect.formId,
        stage: effect.stage,
        ascensionRank: effect.ascensionRank,
        livingRevisionDigest: effect.toRevisionDigest
      };
    }
  }
  if (!projection) throw new Error("creature_history_genesis_checkpoint_required");
  return checkProjection(projection, checkReferences);
}

function isAdmittedAuthority(authority: CreatureHistoryEventDraft["source"]["authority"]): authority is CreatureHistoryAdmittedAuthority {
  return ADMITTED_AUTHORITIES.has(authority as CreatureHistoryAdmittedAuthority);
}

function admissionUnsigned(envelope: CreatureHistoryAdmissionEnvelope) {
  const { digest: _digest, ...unsigned } = envelope;
  return unsigned;
}

function validateAdmissionShape(envelope: CreatureHistoryAdmissionEnvelope) {
  const node = envelope.node;
  if (envelope.schema !== "receiz.wildz.creature_history_admission.v1"
    || node.schema !== "receiz.wildz.creature_history_admission_node.v1"
    || !ADMITTED_AUTHORITIES.has(node.authority)
    || !IDENTITY.test(node.issuerId)
    || !IDENTITY.test(node.assetId)
    || !IDENTITY.test(node.eventId)
    || !IDENTITY.test(node.rulesetVersion)
    || !DIGEST.test(node.verificationDigest)
    || !DIGEST.test(node.rootProofDigest)
    || !DIGEST.test(node.rootDigest)
    || !DIGEST.test(node.parentDigest)
    || !DIGEST.test(node.sourceDigest)
    || !DIGEST.test(node.evidenceDigest)
    || !DIGEST.test(node.effectsDigest)
    || !DIGEST.test(node.resultingProjectionDigest)
    || !DIGEST.test(node.receiptDigest)
    || !DIGEST.test(node.replayDigest)
    || !DIGEST.test(envelope.digest)
    || !canonicalTime(node.occurredAt)) throw new Error("creature_history_authority_admission_invalid");
  validateKai(node.kai);
  if (digest(admissionUnsigned(envelope)) !== envelope.digest) throw new Error("creature_history_authority_admission_invalid");
}

function validateDraft(draft: CreatureHistoryEventDraft, requireAdmission = true) {
  if (!IDENTITY.test(draft.eventId)
    || !IDENTITY.test(draft.rulesetVersion)
    || !canonicalTime(draft.occurredAt)
    || !IDENTITY.test(draft.source.activityId)
    || !IDENTITY.test(draft.source.actorId)
    || !["local", "admitted", "verified-receipt", "canonical", "legacy-migration"].includes(draft.source.authority)) {
    throw new Error("creature_history_event_invalid");
  }
  validateKai(kaiForDraft(draft));
  for (const value of [draft.evidence.receiptDigest, draft.evidence.replayDigest, draft.evidence.sourceEventDigest]) {
    if (value !== undefined && !DIGEST.test(value)) throw new Error("creature_history_evidence_invalid");
  }
  if (isAdmittedAuthority(draft.source.authority)) {
    if (!draft.kai || !draft.evidence.receiptDigest || !draft.evidence.replayDigest) {
      throw new Error("creature_history_authority_evidence_required");
    }
    if (requireAdmission && !draft.evidence.admission) throw new Error("creature_history_authority_admission_required");
    if (draft.evidence.admission) validateAdmissionShape(draft.evidence.admission);
  } else if (draft.evidence.admission) {
    throw new Error("creature_history_authority_admission_invalid");
  }
  validateTextList(draft.evidence.sourceEventIds ?? [], "creature_history_evidence_invalid");
  if (draft.effects.length > MAX_EFFECTS) throw new Error("creature_history_effects_invalid");
}

function expectedAdmissionNode(input: {
  chain: Pick<CreatureHistoryChain, "assetId" | "rootProofDigest" | "rootDigest">;
  parentDigest: string;
  draft: CreatureHistoryEventDraft;
  issuerId: string;
  verificationDigest: string;
  resultingProjectionDigest: string;
}): CreatureHistoryAdmissionNode {
  const receiptDigest = input.draft.evidence.receiptDigest;
  const replayDigest = input.draft.evidence.replayDigest;
  if (!isAdmittedAuthority(input.draft.source.authority)
    || !input.draft.kai
    || !receiptDigest
    || !replayDigest) throw new Error("creature_history_authority_evidence_required");
  return {
    schema: "receiz.wildz.creature_history_admission_node.v1",
    authority: input.draft.source.authority,
    issuerId: input.issuerId,
    verificationDigest: input.verificationDigest,
    assetId: input.chain.assetId,
    rootProofDigest: input.chain.rootProofDigest,
    rootDigest: input.chain.rootDigest,
    parentDigest: input.parentDigest,
    eventId: input.draft.eventId,
    rulesetVersion: input.draft.rulesetVersion,
    occurredAt: input.draft.occurredAt,
    kai: structuredClone(input.draft.kai),
    sourceDigest: digest(input.draft.source),
    evidenceDigest: digest({
      receiptDigest: input.draft.evidence.receiptDigest,
      replayDigest: input.draft.evidence.replayDigest,
      sourceEventDigest: input.draft.evidence.sourceEventDigest,
      sourceEventIds: input.draft.evidence.sourceEventIds
    }),
    effectsDigest: digest(input.draft.effects),
    resultingProjectionDigest: input.resultingProjectionDigest,
    receiptDigest,
    replayDigest
  };
}

function admissionMatches(input: {
  chain: Pick<CreatureHistoryChain, "assetId" | "rootProofDigest" | "rootDigest">;
  parentDigest: string;
  draft: CreatureHistoryEventDraft;
  resultingProjectionDigest: string;
}) {
  const admission = input.draft.evidence.admission;
  if (!admission) return false;
  try {
    validateAdmissionShape(admission);
    const expected = expectedAdmissionNode({
      ...input,
      issuerId: admission.node.issuerId,
      verificationDigest: admission.node.verificationDigest
    });
    return canonicalPortableCardJson(admission.node) === canonicalPortableCardJson(expected);
  } catch {
    return false;
  }
}

export function createCreatureHistoryAdmission(input: CreateCreatureHistoryAdmissionInput): CreatureHistoryAdmissionEnvelope {
  if (!verifyCreatureHistory(input.chain).ok) throw new Error("creature_history_previous_invalid");
  validateDraft(input.event, false);
  if (!IDENTITY.test(input.issuerId) || !DIGEST.test(input.verificationDigest)) {
    throw new Error("creature_history_authority_admission_invalid");
  }
  const projection = applyEffects(input.chain.projection, input.event.effects, input.event);
  const node = expectedAdmissionNode({
    chain: input.chain,
    parentDigest: input.chain.headDigest,
    draft: input.event,
    issuerId: input.issuerId,
    verificationDigest: input.verificationDigest,
    resultingProjectionDigest: projectionDigest(projection)
  });
  const unsigned = { schema: "receiz.wildz.creature_history_admission.v1" as const, node };
  return { ...unsigned, digest: digest(unsigned) };
}

export function verifyCreatureHistoryAdmission(chain: CreatureHistoryChain, event: CreatureHistoryEventDraft) {
  if (!verifyCreatureHistory(chain).ok) return false;
  try {
    validateDraft(event);
    const projection = applyEffects(chain.projection, event.effects, event);
    return admissionMatches({
      chain,
      parentDigest: chain.headDigest,
      draft: event,
      resultingProjectionDigest: projectionDigest(projection)
    });
  } catch {
    return false;
  }
}

function rootDigest(input: Pick<CreatureHistoryChain, "assetId" | "rootProofDigest">) {
  return digest({ namespace: CREATURE_HISTORY_NAMESPACE, assetId: input.assetId, rootProofDigest: input.rootProofDigest });
}

function hasLongCheckpoint(event: Omit<CreatureHistoryEvent, "digest">) {
  return event.effects.some(effect=>effect.kind==="legacy-checkpoint" && longMemory(effect.projection));
}

function draftBasis(draft: CreatureHistoryEventDraft) {
  return canonicalPortableCardJson({ ...draft, kai: kaiForDraft(draft) });
}

function eventDraftBasis(event: CreatureHistoryEvent) {
  return canonicalPortableCardJson({
    eventId: event.eventId,
    rulesetVersion: event.rulesetVersion,
    occurredAt: event.occurredAt,
    kai: event.kai,
    source: event.source,
    evidence: event.evidence,
    effects: event.effects
  });
}

// Dialogue has its own causal chain. Only a single, bound observation
// is exempt from the gameplay budget, never a checkpoint or mixed action.
function conversationEvent(event:CreatureHistoryEventDraft) {
  const effect=event.effects[0];
  return event.source.mode==="conversation" && event.source.authority==="local"
    && event.rulesetVersion==="wildz.creature-observer.v1"
    && event.effects.length===1 && effect?.kind==="observer-memory"
    && event.eventId==="conversation:"+effect.turn.turnId && event.source.actorId===effect.turn.ownerActorId
    && event.source.activityId==="creature:"+effect.turn.turnId && event.occurredAt===effect.turn.observedAt
    && event.evidence.sourceEventDigest===effect.turn.contextDigest;
}

function gameplayWithinBudget(events:readonly CreatureHistoryEvent[], adding?:CreatureHistoryEventDraft) {
  if (events.length+(adding ? 1 : 0)<=MAX_GAMEPLAY_EVENTS) return true;
  let remaining=MAX_GAMEPLAY_EVENTS-(adding && !conversationEvent(adding) ? 1 : 0);
  for(const event of events) if(!conversationEvent(event) && --remaining<0) return false;
  return true;
}

export function appendCreatureHistoryEvent(chain: CreatureHistoryChain, draft: CreatureHistoryEventDraft): CreatureHistoryChain {
  const verified = verifyCreatureHistory(chain);
  if (!verified.ok) throw new Error("creature_history_previous_invalid");
  validateDraft(draft);
  const duplicate = chain.events.find((event) => event.eventId === draft.eventId);
  if (duplicate) {
    if (eventDraftBasis(duplicate) === draftBasis(draft)) return chain;
    throw new Error("creature_history_event_conflict");
  }
  if (!gameplayWithinBudget(chain.events,draft)) throw new Error("creature_history_capacity_exceeded");
  const kai = kaiForDraft(draft);
  const prior = chain.events.at(-1)!;
  if (kai.uPulse < prior.kai.uPulse) throw new Error("creature_history_kai_regression");
  const projection = applyEffects(chain.projection, draft.effects, draft);
  if (projection.assetId !== chain.assetId) throw new Error("creature_history_asset_invalid");
  const resultingProjectionDigest = longMemory(projection) ? digestCarriedHistory(projection) : digest(projection);
  if (isAdmittedAuthority(draft.source.authority) && !admissionMatches({
    chain,
    parentDigest: chain.headDigest,
    draft,
    resultingProjectionDigest
  })) throw new Error("creature_history_authority_admission_invalid");
  const unsigned: Omit<CreatureHistoryEvent, "digest"> = {
    schema: "receiz.wildz.creature_history_event.v1",
    namespace: CREATURE_HISTORY_NAMESPACE,
    rulesetVersion: draft.rulesetVersion,
    sequence: chain.events.length + 1,
    eventId: draft.eventId,
    assetId: chain.assetId,
    rootProofDigest: chain.rootProofDigest,
    parentDigest: chain.headDigest,
    occurredAt: draft.occurredAt,
    kai,
    source: structuredClone(draft.source),
    evidence: structuredClone(draft.evidence),
    effects: isDeeplyFrozenPlainProofData(draft.effects) && draft.effects.some(effect=>
      effect.kind==="legacy-checkpoint" && longMemory(effect.projection))
      ? draft.effects : structuredClone(draft.effects),
    resultingProjectionDigest
  };
  const event = { ...unsigned, digest: hasLongCheckpoint(unsigned) ? digestCarriedHistory(unsigned) : digest(unsigned) };
  // Keep the verified frozen prefix intact for a single conversation
  // append. Only the new turn belongs to the caller and needs copying.
  const only = unsigned.effects.length === 1 ? unsigned.effects[0] : undefined;
  const carried = verifiedImmutableHistories.has(chain) && only?.kind === "observer-memory" && projection.observerMemory
    ? { ...projection, observerMemory: { ...projection.observerMemory,
        turns: [...(chain.projection.observerMemory?.turns ?? []), only.turn] } }
    : verifiedImmutableHistories.has(chain) && projection.observerMemory
      && (projection.observerMemory === chain.projection.observerMemory
        || (longMemory(projection) && isDeeplyFrozenPlainProofData(projection.observerMemory)))
      ? { ...structuredClone({ ...projection, observerMemory: undefined }), observerMemory: projection.observerMemory }
      : structuredClone(projection);
  const successor: CreatureHistoryChain = {
    ...chain,
    events: [...chain.events, event],
    headDigest: event.digest,
    projection: carried,
    projectionDigest: resultingProjectionDigest
  };
  if (verifiedImmutableHistories.has(chain)) {
    freezeProofData(successor);
    // The same canonical checks validate the new suffix; its exact immutable
    // predecessor already passed every check and cannot change beneath it.
    for (const step of creatureHistoryVerificationSteps(successor, chain)) void step;
    if (isDeeplyFrozenPlainProofData(successor)) verifiedImmutableHistories.add(successor);
  }
  return successor;
}

export function createCreatureHistory(input: CreateCreatureHistoryInput): CreatureHistoryChain {
  if (!IDENTITY.test(input.assetId) || !DIGEST.test(input.rootProofDigest)) throw new Error("creature_history_root_invalid");
  validateCreatureHistoryProjection(input.projection);
  if (input.projection.assetId !== input.assetId) throw new Error("creature_history_asset_invalid");
  const root = rootDigest(input);
  const completeness = input.completeness ?? "complete";
  const draft: CreatureHistoryEventDraft = {
    eventId: `${completeness === "complete" ? "birth" : "migration"}:${input.assetId}`,
    rulesetVersion: input.rulesetVersion,
    occurredAt: input.occurredAt,
    ...(input.kai ? { kai: input.kai } : {}),
    source: {
      mode: completeness === "complete" ? "birth" : "migration",
      activityId: `${completeness === "complete" ? "birth" : "migration"}:${input.assetId}`,
      actorId: input.actorId,
      authority: completeness === "complete" ? "local" : "legacy-migration"
    },
    evidence: {},
    effects: [{ kind: "legacy-checkpoint", projection: structuredClone(input.projection) }]
  };
  validateDraft(draft);
  const kai = kaiForDraft(draft);
  const resultDigest = projectionDigest(input.projection);
  const unsigned: Omit<CreatureHistoryEvent, "digest"> = {
    schema: "receiz.wildz.creature_history_event.v1",
    namespace: CREATURE_HISTORY_NAMESPACE,
    rulesetVersion: draft.rulesetVersion,
    sequence: 1,
    eventId: draft.eventId,
    assetId: input.assetId,
    rootProofDigest: input.rootProofDigest,
    parentDigest: root,
    occurredAt: draft.occurredAt,
    kai,
    source: draft.source,
    evidence: draft.evidence,
    effects: draft.effects,
    resultingProjectionDigest: resultDigest
  };
  const event = { ...unsigned, digest: hasLongCheckpoint(unsigned) ? digestCarriedHistory(unsigned) : digest(unsigned) };
  return {
    schema: "receiz.wildz.creature_history.v1",
    namespace: CREATURE_HISTORY_NAMESPACE,
    assetId: input.assetId,
    rootProofDigest: input.rootProofDigest,
    rootDigest: root,
    completeness,
    events: [event],
    headDigest: event.digest,
    projection: structuredClone(input.projection),
    projectionDigest: resultDigest
  };
}

const verifiedImmutableHistories = new WeakSet<CreatureHistoryChain>();

// Only the inventory reader can return histories that previously passed
// this verifier and still match every authenticated byte. Keep the same
// private provenance as normal verification for the first causal append.
export async function resumeCreatureHistoryVerification(
  memory: Parameters<typeof import("../identity/wildz-inventory-memory").authenticatedInventoryHistories>[0],
  inventory: readonly import("./portable-card").PortableCardAsset[]
) {
  const { authenticatedInventoryHistories } = await import("../identity/wildz-inventory-memory");
  const histories = await authenticatedInventoryHistories(memory, inventory);
  if (!histories) return false;
  for (const chain of histories) verifiedImmutableHistories.add(chain);
  return true;
}

// A conversation changes the head before the turn array in canonical JSON.
// Every projection therefore still requires a complete SHA-256. Reuse only
// the encoding of the exact same frozen turns, scoped to this single replay.
function replayEncoder() {
  let prior: readonly CreatureObserverMemoryTurn[] = [];
  let body = "";
  return (projection: CreatureHistoryProjection) => {
    const memory = projection.observerMemory;
    if (!memory || memory.turns.length < 16) return canonicalPortableCardJson(projection);
    const turns = memory.turns;
    if (turns.length < prior.length || prior.some((turn,i) => turns[i] !== turn)) {
      prior = [];
      body = "";
    }
    for (let i = prior.length; i < turns.length; i++) {
      if (!checkedImmutableTurns.has(turns[i]!)) return canonicalPortableCardJson(projection);
    }
    const shell = canonicalPortableCardJson({...projection, observerMemory:{...memory,turns:[]}});
    const marker = '"turns":[]';
    const index = shell.indexOf(marker);
    if (index < 0 || index !== shell.lastIndexOf(marker)) return canonicalPortableCardJson(projection);
    if (turns.length > prior.length) {
      body += (prior.length ? "," : "") + canonicalPortableCardJson(turns.slice(prior.length)).slice(1,-1);
      prior = turns;
    }
    const at = index + marker.length - 1;
    return shell.slice(0,at) + body + shell.slice(at);
  };
}

// The native operation is available offline. Keep only one digest in flight,
// with the same portable algorithm if Web Crypto is unavailable or rejected.
async function backgroundDigest(json: string) {
  try {
    const hash = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(json));
    return "sha256:" + Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2,"0")).join("");
  } catch {
    return sha256PortableBasis(json);
  }
}

/** Both restore and synchronous admission consume these same exact checks. */
function* creatureHistoryVerificationSteps(chain: CreatureHistoryChain, predecessor?: CreatureHistoryChain,
  cooperative = false): Generator<Promise<string> | undefined, void, string | undefined> {
  if (chain.schema !== "receiz.wildz.creature_history.v1"
    || chain.namespace !== CREATURE_HISTORY_NAMESPACE
    || !IDENTITY.test(chain.assetId)
    || !DIGEST.test(chain.rootProofDigest)
    || chain.rootDigest !== rootDigest(chain)
    || (chain.completeness !== "complete" && chain.completeness !== "legacy-checkpoint")
    || !chain.events.length
    || !Array.isArray(chain.events) || !gameplayWithinBudget(chain.events)) throw new Error("creature_history_root_invalid");
  if (predecessor && (!verifiedImmutableHistories.has(predecessor)
    || chain.schema !== predecessor.schema || chain.namespace !== predecessor.namespace
    || chain.assetId !== predecessor.assetId || chain.rootProofDigest !== predecessor.rootProofDigest
    || chain.rootDigest !== predecessor.rootDigest || chain.completeness !== predecessor.completeness
    || chain.events.length !== predecessor.events.length + 1
    || predecessor.events.some((event, index) => chain.events[index] !== event))) {
    throw new Error("creature_history_previous_invalid");
  }
  const pinnedReplay = !predecessor && chain.events.length >= 16 && isDeeplyFrozenPlainProofData(chain);
  const encode = pinnedReplay ? replayEncoder() : canonicalPortableCardJson;
  const checkReferences = pinnedReplay ? growthReferenceValidator() : undefined;
  let projection: CreatureHistoryProjection | null = predecessor?.projection ?? null;
  let lastProjectionDigest: string | undefined;
  let parentDigest = predecessor?.headDigest ?? chain.rootDigest;
  let priorUPulse: number | null = predecessor?.events.at(-1)?.kai.uPulse ?? null;
  const eventIds = new Set(predecessor?.events.map((event) => event.eventId));
  for (let index = predecessor?.events.length ?? 0; index < chain.events.length; index++) {
    const event = chain.events[index]!;
    validateDraft({
      eventId: event.eventId,
      rulesetVersion: event.rulesetVersion,
      occurredAt: event.occurredAt,
      kai: event.kai,
      source: event.source,
      evidence: event.evidence,
      effects: event.effects
    });
    if (event.schema !== "receiz.wildz.creature_history_event.v1"
      || event.namespace !== CREATURE_HISTORY_NAMESPACE
      || event.sequence !== index + 1
      || event.assetId !== chain.assetId
      || event.rootProofDigest !== chain.rootProofDigest
      || event.parentDigest !== parentDigest
      || eventIds.has(event.eventId)
      || (priorUPulse !== null && event.kai.uPulse < priorUPulse)) throw new Error("creature_history_chain_invalid");
    projection = applyHistoryEffects(projection, event.effects, event, checkReferences);
    // applyEffects already validated the exact resulting projection.
    const json = longMemory(projection) ? undefined : encode(projection);
    const native = cooperative && json && json.length >= 16384 && globalThis.crypto?.subtle;
    const expectedProjectionDigest = json === undefined ? yield* carriedHistoryDigestSteps(projection)
      : (native ? yield backgroundDigest(json) : undefined) ?? sha256PortableBasis(json);
    lastProjectionDigest = expectedProjectionDigest;
    if (isAdmittedAuthority(event.source.authority) && !admissionMatches({
      chain,
      parentDigest,
      draft: event,
      resultingProjectionDigest: expectedProjectionDigest
    })) throw new Error("creature_history_authority_admission_invalid");
    const { digest: storedDigest, ...unsigned } = event;
    const expectedEventDigest = hasLongCheckpoint(unsigned) ? yield* carriedHistoryDigestSteps(unsigned) : digest(unsigned);
    if (event.resultingProjectionDigest !== expectedProjectionDigest || storedDigest !== expectedEventDigest) {
      throw new Error("creature_history_digest_invalid");
    }
    eventIds.add(event.eventId);
    parentDigest = event.digest;
    priorUPulse = event.kai.uPulse;
    yield;
  }
  if (!projection
    || chain.headDigest !== parentDigest
    || chain.projectionDigest !== lastProjectionDigest
    || !(yield* sameProjection(chain.projection, projection))) {
    throw new Error("creature_history_projection_invalid");
  }
}

export function verifyCreatureHistory(chain: CreatureHistoryChain): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  try {
    if (!verifiedImmutableHistories.has(chain)) {
      for (const step of creatureHistoryVerificationSteps(chain)) void step;
      if (isDeeplyFrozenPlainProofData(chain)) verifiedImmutableHistories.add(chain);
    }
  } catch (error) {
    errors.push(error instanceof Error ? error.message : "creature_history_invalid");
  }
  return { ok: errors.length === 0, errors };
}

/** Replay every history event in short slices. Only this exact deeply frozen
 * history may reuse the result; persisted digests and verified flags cannot. */
export async function verifyCreatureHistoryCooperatively(chain: CreatureHistoryChain, environment: {
  now: () => number; yield: () => Promise<void>;
}): Promise<{ ok: boolean; errors: string[] }> {
  if (verifiedImmutableHistories.has(chain)) return { ok: true, errors: [] };
  try {
    // Prevent another task from changing source bytes between verification slices.
    freezeProofData(chain);
    let started = environment.now();
    const steps = creatureHistoryVerificationSteps(chain, undefined, true);
    let next = steps.next();
    while (!next.done) {
      const hash = next.value ? await next.value : undefined;
      if (environment.now() - started >= 4) {
        await environment.yield();
        started = environment.now();
      }
      next = steps.next(hash);
    }
    if (isDeeplyFrozenPlainProofData(chain)) verifiedImmutableHistories.add(chain);
    return { ok: true, errors: [] };
  } catch (error) {
    return { ok: false, errors: [error instanceof Error ? error.message : "creature_history_invalid"] };
  }
}

export function isCreatureHistoryDescendant(ancestor: CreatureHistoryChain, descendant: CreatureHistoryChain) {
  if (!verifyCreatureHistory(ancestor).ok || !verifyCreatureHistory(descendant).ok
    || ancestor.assetId !== descendant.assetId
    || ancestor.rootProofDigest !== descendant.rootProofDigest
    || descendant.events.length <= ancestor.events.length) return false;
  return ancestor.events.every((event, index) => descendant.events[index]?.digest === event.digest);
}

function latestAdmittedEvent(chain: CreatureHistoryChain) {
  for (let index = chain.events.length - 1; index >= 0; index -= 1) {
    const event = chain.events[index]!;
    if (isAdmittedAuthority(event.source.authority)) return event;
  }
  return null;
}

function trustedAdmittedEvent(chain: CreatureHistoryChain, verifier?: CreatureHistoryAuthorityVerifier) {
  const event = latestAdmittedEvent(chain);
  if (!event) return { event: null, trusted: false } as const;
  const envelope = event.evidence.admission;
  if (!envelope || !verifier) return { event, trusted: false } as const;
  try {
    return { event, trusted: verifier.verifyAdmission({ envelope, event, chain }) === true } as const;
  } catch {
    return { event, trusted: false } as const;
  }
}

function descendantSuffixIsTrusted(
  ancestor: CreatureHistoryChain,
  descendant: CreatureHistoryChain,
  verifier?: CreatureHistoryAuthorityVerifier
) {
  for (let index = ancestor.events.length; index < descendant.events.length; index += 1) {
    const event = descendant.events[index]!;
    if (!isAdmittedAuthority(event.source.authority)) continue;
    const envelope = event.evidence.admission;
    if (!envelope || !verifier) return false;
    try {
      if (verifier.verifyAdmission({ envelope, event, chain: descendant }) !== true) return false;
    } catch {
      return false;
    }
  }
  return true;
}

export function compareCreatureHistoryHeads(
  left: CreatureHistoryChain,
  right: CreatureHistoryChain,
  verifier?: CreatureHistoryAuthorityVerifier
): "left" | "right" | "equal" {
  if (!verifyCreatureHistory(left).ok || !verifyCreatureHistory(right).ok) throw new Error("creature_history_invalid");
  if (left.assetId !== right.assetId || left.rootProofDigest !== right.rootProofDigest || left.rootDigest !== right.rootDigest) {
    throw new Error("creature_history_root_conflict");
  }
  if (left.headDigest === right.headDigest) return "equal";
  if (isCreatureHistoryDescendant(left, right)) {
    if (!descendantSuffixIsTrusted(left, right, verifier)) throw new Error("creature_history_authority_untrusted");
    return "right";
  }
  if (isCreatureHistoryDescendant(right, left)) {
    if (!descendantSuffixIsTrusted(right, left, verifier)) throw new Error("creature_history_authority_untrusted");
    return "left";
  }
  const leftAdmission = trustedAdmittedEvent(left, verifier);
  const rightAdmission = trustedAdmittedEvent(right, verifier);
  if ((leftAdmission.event && !leftAdmission.trusted) || (rightAdmission.event && !rightAdmission.trusted)) {
    throw new Error("creature_history_authority_untrusted");
  }
  const leftAuthority = leftAdmission.event;
  const rightAuthority = rightAdmission.event;
  if (leftAuthority && !rightAuthority) return "left";
  if (rightAuthority && !leftAuthority) return "right";
  if (!leftAuthority || !rightAuthority) throw new Error("creature_history_unadmitted_branch_conflict");
  const leftUPulse = leftAuthority.kai.uPulse;
  const rightUPulse = rightAuthority.kai.uPulse;
  if (leftUPulse > rightUPulse) return "left";
  if (rightUPulse > leftUPulse) return "right";
  throw new Error("creature_history_authority_slot_conflict");
}

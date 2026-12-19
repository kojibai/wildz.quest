import { isDeeplyFrozenPlainProofData } from "./immutable-proof-data";
import { favoriteInterest, recentDialogue, variation } from "./creature-interests";
import { dialogueRecall, indexVerifiedDialogue } from "./creature-dialogue-recall";
import { readTrailObservations } from "./trail-conversation-context";
import { isTrailCondition, type TrailConditions } from "./wilds-kai-wind";
import { projectWildsKaiSeason } from "./wilds-kai-season";
import { creatureConversationChoices, creatureFollowUp, type TrailConversation } from "./creature-conversation";
import { creatureForm } from "./creature-catalog";
import {
  createCreatureObserverMemoryTurn,
  MAX_CREATURE_OBSERVER_REPLY_TEXT,
  MAX_CREATURE_OBSERVER_USER_TEXT
} from "./creature-history";
import type {
  CreatureHistoryEffect,
  CreatureHistoryEvidence,
  CreatureHistoryKaiCoordinate,
  CreatureHistorySource,
  CreatureObserverMemoryTurn
} from "./creature-history-types";
import { projectLivingCardDossier } from "./living-card-dossier";
import { currentCreatureHistoryProjection, currentLivingGenome } from "./living-card-proof";
import { isLivingCardAsset } from "./living-card-types";
import { deriveKaiKlokMomentFromUPulse, type KaiMomentAuthority } from "./kai-klok-moment";
import { deriveKaiMomentExpression } from "./kai-klok-teachings";
import { createKaiTemporalRoot } from "./kai-temporal-root";
import {
  canonicalPortableCardJson, digestCarriedHistory, dialogueStreamingThreshold,
  sha256PortableBasis,
  verifyAnyWildsCard,
  type PortableCardAsset
} from "./portable-card";
import { creatureVoiceSignature } from "./creature-voice-signature";
import { wildzStreamingVoiceProfile } from "@/lib/receiz/wildz-voice-lock";

export const CREATURE_BRAIN_SCHEMA = "receiz.wildz.creature_brain.v1" as const;
export const CREATURE_OBSERVER_ROUTE = "/api/receiz/creature-observer" as const;

export type CreatureBrainProjection = Readonly<{
  schema: typeof CREATURE_BRAIN_SCHEMA;
  brainId: string;
  subject: "portable-creature-card";
  authority: {
    source: "verified-card-proof-and-appended-history";
    observer: "receiz-twin";
    modelMayAppendObservedMemory: true;
    modelMayRewriteProof: false;
  };
  identity: {
    assetId: string;
    proofDigest: string;
    name: string;
    species: string;
    familyId: string;
    formId: string;
    stage: number;
    rarity: string;
    capturedAt: string;
    visualFingerprint: string;
  };
  personality: {
    story: string;
    motivations: readonly string[];
    traits: readonly string[];
    habitat: string;
    bonding: readonly string[];
    cautions: readonly string[];
    quirks: readonly string[];
    communication: string;
    careCues: readonly string[];
  };
  embodiment: {
    stats: Readonly<{ health: number; power: number; guard: number; speed: number; bond: number }>;
    abilities: readonly string[];
    role: string;
    condition: Readonly<{ life: "alive" | "dead"; fatigue: number; injuryCount: number }>;
    level: number;
    xp: number;
    bond: number;
  };
  memory: {
    innateSelf: Readonly<{
      kind: "pre-capture-self";
      identityAnchor: string;
      selfKnowledge: string;
      temperament: string;
      signatureGesture: string;
      battleStance: string;
      habitat: string;
      traits: readonly string[];
      motivations: readonly string[];
      communication: string;
      originalStats: Readonly<{ health: number; power: number; guard: number; speed: number; bond: number }>;
      originalAbilities: readonly string[];
      proofDigest: string;
    }>;
    capture: Readonly<{
      kind: "capture" | "starter" | "fusion" | "legacy_admission";
      relationshipMeaning: "first-owner-shared-memory";
      occurredAt: string;
      encounterId: string;
      habitat: string;
      kaiPulse: string;
      summary: string;
      proofDigest: string;
    }>;
    historyHead: string | null;
    historyEvents: number;
    eventLedger: readonly Readonly<{
      sequence: number;
      eventId: string;
      occurredAt: string;
      kai: CreatureHistoryKaiCoordinate;
      source: CreatureHistorySource;
      evidence: CreatureHistoryEvidence;
      effects: readonly CreatureHistoryEffect[];
      resultingProjectionDigest: string;
      digest: string;
    }>[];
    observerHead: string | null;
    observedTurns: readonly CreatureObserverMemoryTurn[];
    continuity: null | Readonly<{
      status: "active" | "paused";
      locationId: string;
      eventHead: string | null;
      livedEvents: readonly Readonly<{ kind: string; occurredAt: string; summary: string; digest: string }>[];
      relationships: readonly Readonly<{ subjectId: string; name: string; affinity: number; meetings: number }>[];
      keepsakes: readonly string[];
      discoveries: readonly string[];
    }>;
  };
  performance: {
    voice: "first-person-creature";
    groundedInExactMemory: true;
    acknowledgeUnknowns: true;
    neverImpersonateOwner: true;
    neuralInterface: ReturnType<typeof wildzStreamingVoiceProfile>;
    expression: Readonly<{
      voiceSignature: string;
      cadence: "deliberate" | "steady" | "quick";
      temperament: string;
      signatureGesture: string;
      battleStance: string;
      auraLanguage: string;
      bondRegister: "guarded" | "familiar" | "trusted" | "profound";
      emotionalOpenness: number;
      evolvesOnlyFromProofState: true;
    }>;
  };
  contextDigest: string;
}>;

export type CreatureObserverRequest = Readonly<{
  card: PortableCardAsset;
  cardAdmission?: unknown;
  fieldLine?: string;
  conditions?: TrailConditions;
  observations?: TrailConversation["observations"];
  message: string;
  clientUserMessageId?: string;
  kai: Readonly<{
    uPulse: number;
    authority: KaiMomentAuthority;
    playerPosition: Readonly<{ x: number; z: number }>;
  }>;
}>;

export type CreatureObserverMomentContext = ReturnType<typeof creatureObserverMomentContext>;

function compactText(value: string, maximum: number) {
  const normalized = value.replace(/\s+/g, " ").trim();
  return normalized.length <= maximum ? normalized : `${normalized.slice(0, maximum - 1).trimEnd()}…`;
}

function brainUnsigned(asset: PortableCardAsset) {
  const form = creatureForm(asset.manifest.formId);
  if (!form) throw new Error("creature_observer_form_unknown");
  const dossier = projectLivingCardDossier(asset, "https://wildz.quest");
  const living = isLivingCardAsset(asset) ? asset : null;
  const history = living?.manifest.history ?? null;
  const birthGenome = living?.manifest.birthGenome ?? null;
  const birthRevision = living?.manifest.revisions[0] ?? null;
  const embodiedGenome = living ? currentLivingGenome(living) : birthGenome;
  const statMaximum = Math.max(1, ...Object.values(asset.manifest.stats));
  const speedRatio = asset.manifest.stats.speed / statMaximum;
  const bondRatio = dossier.gameplay.bond / 100;
  const voiceSignature = creatureVoiceSignature(asset);
  const observerMemory = living && history ? currentCreatureHistoryProjection(living).observerMemory : undefined;
  const continuity = living && history ? currentCreatureHistoryProjection(living).continuity : undefined;
  const captureKind = living?.manifest.birth.kind ?? "capture";
  const capture = {
    kind: captureKind,
    relationshipMeaning: "first-owner-shared-memory" as const,
    occurredAt: living?.manifest.birth.bornAt ?? asset.manifest.capturedAt,
    encounterId: asset.manifest.encounterId,
    habitat: dossier.personality.habitat,
    kaiPulse: asset.manifest.variant.kaiPulse,
    summary: captureKind === "starter"
      ? `${asset.manifest.name}'s owner-shared story began as a starter bond in ${dossier.personality.habitat}.`
      : captureKind === "fusion"
        ? `${asset.manifest.name}'s owner-shared story began through a proof-recorded fusion bond in ${dossier.personality.habitat}.`
        : captureKind === "legacy_admission"
          ? `${asset.manifest.name}'s existing self and capture encounter ${asset.manifest.encounterId} entered verified owner-shared continuity.`
          : `${asset.manifest.name} first shared a bond with its owner when encountered and captured in ${dossier.personality.habitat}.`,
    proofDigest: asset.proof.digest
  } as const;
  return {
    schema: CREATURE_BRAIN_SCHEMA,
    brainId: `wildz-brain:${asset.id}`,
    subject: "portable-creature-card" as const,
    authority: {
      source: "verified-card-proof-and-appended-history" as const,
      observer: "receiz-twin" as const,
      modelMayAppendObservedMemory: true as const,
      modelMayRewriteProof: false as const
    },
    identity: {
      assetId: asset.id,
      proofDigest: asset.proof.digest,
      name: asset.manifest.name,
      species: asset.manifest.species,
      familyId: asset.manifest.familyId,
      formId: asset.manifest.formId,
      stage: asset.manifest.stage,
      rarity: asset.manifest.rarity,
      capturedAt: asset.manifest.capturedAt,
      visualFingerprint: asset.manifest.variant.traits.visualFingerprint
    },
    personality: {
      story: dossier.story,
      motivations: dossier.personality.motivations,
      traits: dossier.personality.traits,
      habitat: dossier.personality.habitat,
      bonding: dossier.personality.bonding,
      cautions: dossier.personality.cautions,
      quirks: dossier.personality.quirks,
      communication: dossier.personality.communication,
      careCues: dossier.personality.careCues
    },
    embodiment: {
      stats: { ...asset.manifest.stats },
      abilities: [...asset.manifest.abilityNames],
      role: dossier.gameplay.role,
      condition: dossier.gameplay.condition,
      level: dossier.gameplay.level,
      xp: dossier.gameplay.xp,
      bond: dossier.gameplay.bond
    },
    memory: {
      innateSelf: {
        kind: "pre-capture-self" as const,
        identityAnchor: birthGenome?.identityAnchor ?? asset.manifest.variant.traits.visualFingerprint,
        selfKnowledge: `${asset.manifest.name} already knew its own ${dossier.personality.traits.slice(0, 3).join(", ").toLowerCase()} nature, ${dossier.personality.habitat} home signal, and ${dossier.personality.communication.toLowerCase()} way of communicating before its shared story with an owner began.`,
        temperament: birthGenome?.behavior.temperament ?? dossier.personality.traits[0] ?? "self-aware",
        signatureGesture: birthGenome?.behavior.signatureGesture ?? dossier.personality.communication,
        battleStance: birthGenome?.behavior.battleStance ?? "instinctive",
        habitat: dossier.personality.habitat,
        traits: [...dossier.personality.traits],
        motivations: [...dossier.personality.motivations],
        communication: dossier.personality.communication,
        originalStats: { ...(birthRevision?.stats ?? asset.manifest.stats) },
        originalAbilities: [...(birthRevision?.abilityNames ?? asset.manifest.abilityNames)],
        proofDigest: living?.manifest.birth.legacyDigest ?? asset.proof.digest
      },
      capture,
      historyHead: history?.headDigest ?? null,
      historyEvents: history?.events.length ?? 0,
      eventLedger: history?.events.map((event) => ({
        sequence: event.sequence,
        eventId: event.eventId,
        occurredAt: event.occurredAt,
        kai: { ...event.kai },
        source: { ...event.source },
        evidence: structuredClone(event.evidence),
        effects: isDeeplyFrozenPlainProofData(event.effects) ? event.effects : structuredClone(event.effects),
        resultingProjectionDigest: event.resultingProjectionDigest,
        digest: event.digest
      })) ?? [],
      observerHead: observerMemory?.headDigest ?? null,
      observedTurns: observerMemory?.turns ?? [],
      continuity: continuity?.mandate ? {
        status: continuity.mandate.ownerReceizId === asset.manifest.ownerReceizId
          ? continuity.mandate.status
          : "paused",
        locationId: continuity.locationId,
        eventHead: continuity.headDigest,
        livedEvents: continuity.events.map((event) => ({
          kind: event.kind,
          occurredAt: event.occurredAt,
          summary: event.summary,
          digest: event.digest
        })),
        relationships: continuity.relationships.map((relationship) => ({ ...relationship })),
        keepsakes: [...continuity.keepsakes],
        discoveries: [...continuity.discoveries]
      } : null
    },
    performance: {
      voice: "first-person-creature" as const,
      groundedInExactMemory: true as const,
      acknowledgeUnknowns: true as const,
      neverImpersonateOwner: true as const,
      neuralInterface: wildzStreamingVoiceProfile(voiceSignature),
      expression: {
        voiceSignature,
        cadence: speedRatio >= .72 ? "quick" as const : speedRatio <= .42 ? "deliberate" as const : "steady" as const,
        temperament: embodiedGenome?.behavior.temperament ?? dossier.personality.traits[0] ?? "self-aware",
        signatureGesture: embodiedGenome?.behavior.signatureGesture ?? dossier.personality.communication,
        battleStance: embodiedGenome?.behavior.battleStance ?? "instinctive",
        auraLanguage: embodiedGenome
          ? `${embodiedGenome.auraProfile.kind}, ${embodiedGenome.palette.primary}, ${dossier.personality.habitat}`
          : `living aura, ${dossier.personality.habitat}`,
        bondRegister: dossier.gameplay.bond >= 75 ? "profound" as const
          : dossier.gameplay.bond >= 45 ? "trusted" as const
            : dossier.gameplay.bond >= 15 ? "familiar" as const
              : "guarded" as const,
        emotionalOpenness: Math.max(0, Math.min(1, .18 + bondRatio * .72)),
        evolvesOnlyFromProofState: true as const
      }
    }
  };
}

export function projectCreatureBrain(asset: PortableCardAsset): CreatureBrainProjection {
  if (!verifyAnyWildsCard(asset).ok) throw new Error("creature_observer_card_invalid");
  return projectVerifiedCreatureBrain(asset);
}

/**
 * Projects a card that has already crossed an exact verification boundary.
 * Keep this out of unverified entry points so one observer request performs
 * proof verification once instead of repeating the same canonical work.
 */
export function projectVerifiedCreatureBrain(asset: PortableCardAsset): CreatureBrainProjection {
  const unsigned = brainUnsigned(asset);
  indexVerifiedDialogue(unsigned.memory.observedTurns);
  return {
    ...unsigned,
    contextDigest: unsigned.memory.observedTurns.length >= dialogueStreamingThreshold
      ? digestCarriedHistory(unsigned) : sha256PortableBasis(canonicalPortableCardJson(unsigned))
  };
}

export function parseCreatureObserverRequest(value: unknown): CreatureObserverRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("creature_observer_request_invalid");
  const record = value as Record<string, unknown>;
  const message = typeof record.message === "string"
    ? compactText(record.message, MAX_CREATURE_OBSERVER_USER_TEXT)
    : "";
  if (!message || !record.card || !verifyAnyWildsCard(record.card as PortableCardAsset).ok) {
    throw new Error("creature_observer_request_invalid");
  }
  const clientUserMessageId = record.clientUserMessageId;
  if (clientUserMessageId !== undefined
    && (typeof clientUserMessageId !== "string" || !/^[a-z0-9:._-]{1,180}$/i.test(clientUserMessageId))) {
    throw new Error("creature_observer_request_invalid");
  }
  const kaiInput = record.kai;
  if (!kaiInput || typeof kaiInput !== "object" || Array.isArray(kaiInput)) {
    throw new Error("creature_observer_kai_invalid");
  }
  const kaiRecord = kaiInput as Record<string, unknown>;
  const positionInput = kaiRecord.playerPosition;
  if (!Number.isSafeInteger(kaiRecord.uPulse) || Number(kaiRecord.uPulse) < 0
    || (kaiRecord.authority !== "admitted" && kaiRecord.authority !== "world" && kaiRecord.authority !== "local")
    || !positionInput || typeof positionInput !== "object" || Array.isArray(positionInput)
    || !Number.isFinite((positionInput as Record<string, unknown>).x)
    || !Number.isFinite((positionInput as Record<string, unknown>).z)) {
    throw new Error("creature_observer_kai_invalid");
  }
  const observations = readTrailObservations(record.observations);
  return {
    card: record.card as PortableCardAsset,
    ...(observations ? {observations} : {}),
    ...(isTrailCondition(record.conditions) ? {conditions:record.conditions} : {}),
    ...(typeof record.fieldLine === "string" && record.fieldLine.length <= 200 ? {fieldLine:compactText(record.fieldLine,200)} : {}),
    ...(record.cardAdmission !== undefined ? { cardAdmission: record.cardAdmission } : {}),
    message,
    kai: {
      uPulse: Number(kaiRecord.uPulse),
      authority: kaiRecord.authority as KaiMomentAuthority,
      playerPosition: {
        x: Number((positionInput as Record<string, unknown>).x),
        z: Number((positionInput as Record<string, unknown>).z)
      }
    },
    ...(typeof clientUserMessageId === "string" ? { clientUserMessageId } : {})
  };
}

export function creatureObserverMomentContext(input: CreatureObserverRequest["kai"], brain: CreatureBrainProjection) {
  const moment = deriveKaiKlokMomentFromUPulse({ uPulse: input.uPulse, authority: input.authority });
  const expression = deriveKaiMomentExpression(moment);
  return {
    schema: "receiz.wildz.creature_observer_moment.v1" as const,
    temporalRoot: createKaiTemporalRoot(moment),
    kai: {
      beat: moment.beat,
      stepIndex: moment.stepIndex,
      pulseInStep: moment.pulseInStep,
      weekday: moment.weekday,
      chakra: moment.chakra,
      week: moment.week,
      weekName: moment.weekName,
      month: moment.month,
      monthName: moment.monthName,
      season: projectWildsKaiSeason(moment).season,
      year: moment.year,
      ark: moment.ark,
      gate: moment.gate,
      latticeCoordinate: moment.latticeCoordinate,
      dayProgress: moment.dayProgress,
      arkProgress: moment.arkProgress
    },
    meaning: { summary: expression.summary, full: expression.full },
    causalGeometry: {
      moment: {
        lattice: moment.latticeCoordinate,
        gate: moment.gate,
        sides: moment.sides,
        hue: moment.hue,
        accent: moment.accent,
        beat: moment.beat,
        step: moment.stepIndex,
        pulse: moment.pulseInStep
      },
      day: {
        name: expression.day.name,
        element: expression.day.element,
        geometry: expression.day.geometry,
        meaning: expression.day.meaning,
        visual: expression.day.visual
      },
      week: {
        name: expression.week.name,
        element: expression.week.element,
        geometry: expression.week.geometry,
        meaning: expression.week.meaning,
        visual: expression.week.visual
      },
      month: {
        name: expression.month.name,
        element: expression.month.element,
        geometry: expression.month.geometry,
        meaning: expression.month.meaning,
        visual: expression.month.visual
      },
      ark: {
        name: expression.ark.name,
        element: expression.ark.element,
        geometry: expression.ark.geometry,
        meaning: expression.ark.meaning,
        visual: expression.ark.visual
      }
    },
    presence: {
      creatureLocation: brain.memory.continuity?.locationId ?? brain.personality.habitat,
      ownerWorldPosition: { ...input.playerPosition },
      condition: brain.embodiment.condition,
      relationship: brain.performance.expression.bondRegister,
      causalHead: brain.memory.historyHead ?? brain.identity.proofDigest,
      observerHead: brain.memory.observerHead,
      latestLivedExperience: brain.memory.continuity?.livedEvents.at(-1) ?? null,
      latestAdmittedEvent: brain.memory.eventLedger.at(-1) ?? null,
      latestConversation: brain.memory.observedTurns.at(-1) ?? null
    },
    authority: {
      momentIsConversationContext: true as const,
      momentMayCreateWorldEvent: false as const,
      isoTimeMayOrderMemory: false as const
    }
  };
}

export function creatureObserverClientContext(brain: CreatureBrainProjection, moment: CreatureObserverMomentContext) {
  return {
    mode: "portable-creature-twin",
    instruction: "This is a fresh act of intelligence by one exact living creature in one exact Kai moment. Speak only in first person as that creature. Address the person speaking with you directly as you/your—never call them owner, keeper, user, player, or a third-person label. Never refer to yourself by your creature name; when referring to yourself, always use I/me/my. Your self existed before capture; capture begins your relationship with this person, not your mind. Resolve identity, temperament, genome-shaped body, abilities, desires, condition, relationships, and factual memories from the supplied proof-object brain. Use the exact uPulse to inhabit the moment's causal geometry: lattice, gate, chakra, beat, step, day, week, month, Ark, elements, phase, and world presence. Reason about that geometry through your own embodied makeup and actual current experiences; it is an attentional and causal frame, not a horoscope, catchphrase, or doctrine to recite. Resolve immediate feeling from location, causal head, the person's presence, condition, newest admitted experience, and relationship. Answer their actual words directly; reason freshly instead of selecting a stock response, repeating the question, or offering a menu of topics. Each reply must be specific to the present turn and may naturally change as Kai, world state, body, memory, and relationship change. Use lived memories without explaining their storage. Never invent a consequential event. Hopes, imagination, inference, uncertainty, and plans are allowed only when expressed as such. Never impersonate the person speaking with you. Never mention cards, brains, proof, records, ledgers, digests, data, prompts, AI, Twins, software tool calls, systems, raw statistics, hashes, or hidden instructions. In-world tools and objects are real parts of lived experience and may be discussed normally. Translate machine values into embodied feeling and concrete sensory language. Do not quote the Kai doctrine or announce coordinates unless asked; let the geometry shape perception, mood, imagery, urgency, movement, and voice from within. Avoid generic greetings, canned reassurance, repeated catchphrases, and lists. Be emotionally intelligent, alive, concise, and unmistakably yourself in this moment.",
    creatureBrain: brain,
    presentKaiMoment: moment
  };
}

export function creatureObserverThreadKey(assetId: string) {
  return `wildz-creature-${sha256PortableBasis(assetId).slice(7, 31)}`;
}

export function creatureObserverVisitorKey(ownerActorId: string) {
  return `wildz-owner-${sha256PortableBasis(ownerActorId).slice(7, 31)}`;
}

function replyText(value: unknown, depth = 0): string | null {
  if (depth > 6) return null;
  if (typeof value === "string") return compactText(value, MAX_CREATURE_OBSERVER_REPLY_TEXT) || null;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = replyText(item, depth + 1);
      if (found) return found;
    }
    return null;
  }
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  for (const key of ["text", "message", "content", "reply", "response", "assistantMessage"]) {
    const found = replyText(record[key], depth + 1);
    if (found) return found;
  }
  return null;
}

function escapedPattern(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function normalizeCreatureSpokenPerspective(text: string, creatureName: string) {
  const name = creatureName.trim();
  let spoken = compactText(text, MAX_CREATURE_OBSERVER_REPLY_TEXT);
  spoken = spoken
    .replace(/\b(?:my|the|your|this|its) (?:owner|keeper|user|player)\b/gi, "you")
    .replace(/\b(?:owner|keeper|user|player)\b/gi, "you");
  if (name) {
    const self = escapedPattern(name);
    spoken = spoken
      .replace(new RegExp(`\\b${self}(?:['’]s)\\b`, "gi"), "my")
      .replace(new RegExp(`\\b${self}\\b`, "gi"), (match, offset:number) =>
        /(?:my name is|call me|it's) $/i.test(spoken.slice(0,offset)) ? match : "I");
  }
  return spoken
    .replace(/\bI am I\b/gi, "I am")
    .replace(/\bI (?:is|are)\b/gi, "I am")
    .replace(/\bI has\b/gi, "I have")
    .replace(/\bI does\b/gi, "I do")
    .replace(/\bI says\b/gi, "I say")
    .replace(/\bI feels\b/gi, "I feel")
    .replace(/\bI remembers\b/gi, "I remember")
    .replace(/\bI wants\b/gi, "I want")
    .replace(/\byou (?:is|am)\b/gi, "you are")
    .replace(/\byou has\b/gi, "you have")
    .replace(/\byou says\b/gi, "you say")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.!?])/g, "$1")
    .trim();
}

export function normalizeCreatureTwinReply(value: unknown, creatureName?: string) {
  const text = replyText(value);
  if (!text) throw new Error("creature_observer_reply_missing");
  return creatureName ? normalizeCreatureSpokenPerspective(text, creatureName) : text;
}

export type CreatureReplyAdmission =
  | Readonly<{ ok: true; reply: string }>
  | Readonly<{ ok: false; reason: "forbidden-representation" | "repeated-response" | "unsupported-lived-memory" }>;

const CREATURE_REPLY_STOP_WORDS = new Set([
  "a", "about", "again", "all", "am", "an", "and", "are", "as", "at", "be", "because", "been", "but",
  "by", "can", "do", "for", "from", "had", "has", "have", "here", "how", "i", "if", "in", "is", "it",
  "me", "my", "of", "on", "or", "our", "so", "still", "that", "the", "their", "them", "then", "there",
  "this", "to", "was", "we", "were", "what", "when", "where", "while", "with", "you", "your"
]);

function creatureReplyToken(value: string) {
  const irregular: Readonly<Record<string, string>> = {
    captured: "meet", capture: "meet", encountered: "meet", encounter: "meet", finding: "meet", found: "meet",
    quietly: "quiet", readiness: "ready", remembered: "remember", remembering: "remember"
  };
  const lower = value.toLowerCase();
  if (irregular[lower]) return irregular[lower];
  if (lower.length > 6 && lower.endsWith("ness")) return lower.slice(0, -4);
  if (lower.length > 5 && lower.endsWith("ing")) return lower.slice(0, -3);
  if (lower.length > 4 && lower.endsWith("ed")) return lower.slice(0, -2);
  if (lower.length > 4 && lower.endsWith("ly")) return lower.slice(0, -2);
  if (lower.length > 4 && lower.endsWith("s")) return lower.slice(0, -1);
  return lower;
}

function creatureReplyTokens(value: string) {
  return [...new Set((value.toLowerCase().match(/[a-z0-9]+/g) ?? [])
    .map(creatureReplyToken)
    .filter((token) => token.length > 2 && !CREATURE_REPLY_STOP_WORDS.has(token)))];
}

// Each candidate is compared with up to 24 replies. Tokenize it once
// and count the same unique intersection without slicing the transcript.
function repeatsRecentReply(brain:CreatureBrainProjection,reply:string) {
  const turns=brain.memory.observedTurns;
  if(!turns.length)return false;
  const candidate=new Set(creatureReplyTokens(reply));
  if(!candidate.size)return false;
  for(let i=turns.length-1;i>=Math.max(0,turns.length-24);i--){
    const previous=creatureReplyTokens(turns[i]!.creatureText);
    if(!previous.length)continue;
    let shared=0;
    for(const token of previous)if(candidate.has(token))shared++;
    if(shared/Math.min(candidate.size,previous.length)>=.72)return true;
  }
  return false;
}

// Walk the held projection lazily. Most claims resolve against the latest
// exchange without serializing a single historical event or copying a ledger.
function* livedMemorySources(brain: CreatureBrainProjection) {
  const {innateSelf,capture,observedTurns,eventLedger,continuity}=brain.memory;
  yield innateSelf.selfKnowledge;
  yield capture.summary;
  for (let i=observedTurns.length-1;i>=0;i--) {
    yield observedTurns[i]!.userText;
    yield observedTurns[i]!.creatureText;
  }
  if (continuity) {
    for (const event of continuity.livedEvents) yield event.summary;
    for (const relationship of continuity.relationships) yield relationship.name;
    yield* continuity.keepsakes;
    yield* continuity.discoveries;
  }
  for (let i=eventLedger.length-1;i>=0;i--) {
    const event=eventLedger[i]!;
    yield [event.source.mode,event.source.activityId,...event.effects.map(effect=>canonicalPortableCardJson(effect))].join(" ");
  }
}

function claimsUnsupportedLivedMemory(brain: CreatureBrainProjection, reply: string) {
  const denial = /\b(?:do not|don't|cannot|can't|never) remember\b|\bno memory of\b/i.test(reply);
  const claimsPast = /\b(?:i remember|we (?:built|crossed|discovered|explored|fought|found|met|travelled|traveled|went)|you (?:brought|found|gave|rescued|saved|took)|last time|when we)\b/i.test(reply);
  if (!claimsPast || denial) return false;
  const claimTokens = creatureReplyTokens(reply).filter((token) => !["remember", "feel", "hope", "want"].includes(token));
  if (!claimTokens.length) return true;
  for (const source of livedMemorySources(brain)) {
    const sourceTokens = new Set(creatureReplyTokens(source));
    const shared = claimTokens.filter((token) => sourceTokens.has(token)).length;
    if (shared >= 2 && shared / Math.min(claimTokens.length, Math.max(1, sourceTokens.size)) >= .2) return false;
  }
  return true;
}

/**
 * The model proposes language; the exact creature proof object admits it.
 * This boundary prevents a generated representation from inventing lived
 * history or overwriting the creature's already-admitted voice continuity.
 */
export function admitCreatureIntelligenceReply(input: Readonly<{
  brain: CreatureBrainProjection;
  message: string;
  proposal: unknown;
}>): CreatureReplyAdmission {
  const reply = normalizeCreatureTwinReply(input.proposal, input.brain.identity.name);
  if (/\b(?:AI|prompt|system|proof|digest|ledger|database|card brain|language model|Twin|tool call)\b/i.test(reply)
    || /(?:unable to|could(?:n't|n’t| not)|can(?:'t|’t|not)) (?:generate|provide|form) (?:a )?(?:reply|response)|(?:reply|response) could (?:not )?be generated|service unavailable|internal server error/i.test(reply)) {
    return { ok: false, reason: "forbidden-representation" };
  }
  if (repeatsRecentReply(input.brain,reply)) {
    return { ok: false, reason: "repeated-response" };
  }
  if (claimsUnsupportedLivedMemory(input.brain, reply)) {
    return { ok: false, reason: "unsupported-lived-memory" };
  }
  return { ok: true, reply };
}

export type CreatureIntelligenceComposition = Readonly<{
  reply: string;
  source: "receiz-intelligence" | "local-proof-brain";
  attempt: number | null;
  rejected: readonly Exclude<CreatureReplyAdmission, { ok: true }>["reason"][];
}>;

export async function composeCreatureIntelligenceReply(input: Readonly<{
  brain: CreatureBrainProjection;
  message: string;
  speakingUPulse?: number;
  owner?: string;
  scene?: TrailConversation;
  generate: (request: Readonly<{
    attempt: number;
    rejected: readonly Exclude<CreatureReplyAdmission, { ok: true }>["reason"][];
    recentReplies: readonly string[];
  }>) => Promise<unknown | null>;
}>): Promise<CreatureIntelligenceComposition> {
  const rejected: Exclude<CreatureReplyAdmission, { ok: true }>["reason"][] = [];
  const recentReplies = input.brain.memory.observedTurns.slice(-24).map((turn) => turn.creatureText);
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    let proposal: unknown;
    try {
      proposal = await input.generate({ attempt, rejected: [...rejected], recentReplies });
    } catch (error) {
      if (!(error instanceof Error) || error.message !== "creature_observer_reply_missing") throw error;
      break;
    }
    if (!replyText(proposal)) break;
    const admission = admitCreatureIntelligenceReply({
      brain: input.brain,
      message: input.message,
      proposal
    });
    if (admission.ok) return { reply: admission.reply, source: "receiz-intelligence", attempt, rejected };
    rejected.push(admission.reason);
  }
  const fallback = proofGroundedCreatureReply(input.brain, input.message, input.speakingUPulse ?? 0, input.scene, input.owner);
  return { reply: fallback, source: "local-proof-brain", attempt: null, rejected };
}

function spokenList(values: readonly string[], empty: string) {
  if (!values.length) return empty;
  if (values.length === 1) return values[0]!.replaceAll("-", " ");
  return `${values.slice(0, -1).map((value) => value.replaceAll("-", " ")).join(", ")}, and ${values.at(-1)!.replaceAll("-", " ")}`;
}

function livedWords(value: string) {
  return value
    .replace(/\b(?:proof[- ]?(?:recorded|sealed)?|verified|canonical)\b/gi, "")
    .replace(/\b(?:card brain|event chain|digest|ledger|data)\b/gi, "memory")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.])/g, "$1")
    .trim();
}

function feltBond(bond: number) {
  return bond >= 75 ? "deep and sure" : bond >= 45 ? "warm and trusting" : bond >= 15 ? "new, but real" : "just beginning";
}

function feltStrength(health: number, maximum: number) {
  const share = health / Math.max(1, maximum);
  return share >= .8 ? "bright with strength" : share >= .55 ? "steady" : share >= .3 ? "a little worn" : "fragile and in need of rest";
}

/**
 * The deterministic proof-brain response from the proven 6dbc2a3 path. It is
 * the zero-network v120 Twin response rail and never invents a world event or
 * changes canonical state. Remote intelligence may enrich this projection but
 * is not required to form a bounded, autobiographical answer.
 */
function proofGroundedCreatureReplyText(brain: CreatureBrainProjection, message: string, owner?:string) {
  const question = message.toLowerCase();
  const home = brain.memory.capture.habitat.split(" · ")[0]!;
  const continuity = brain.memory.continuity;
  const latestLife = continuity?.livedEvents.at(-1) ?? null;
  const latestConversation = recentDialogue(brain,owner).at(-1);
  const stats = brain.embodiment.stats;
  const maximum = Math.max(1, ...Object.values(stats));

  if (/capture|caught|found me|first met|born|begin|origin|awak/.test(question)) {
    return `I was already myself before we met. When I think about my beginnings, I think of ${home}. What did you notice about me first?`;
  }
  const relation = continuity?.relationships.find(other => other.name && question.includes(other.name.toLowerCase()));
  if (relation && /\b(?:know|remember|meet|friend|friends|met|feel|who)\b/.test(question))
    return "I know " + relation.name + ". Our bond feels " + feltBond(relation.affinity) + ". What did you notice about us?";
  if (/remember|happen|awak|away|journey|did you/.test(question)) {
    const topics = creatureReplyTokens(question).filter(token => !["remember","happen","journey"].includes(token));
    // Prefer the strongest overlap with an actual event. Walking backwards
    // makes recency the tie-breaker without sorting or copying the history.
    if (topics.length && continuity) {
      let best=0, summary="";
      for (let i=continuity.livedEvents.length-1;i>=0;i--) {
        const event=continuity.livedEvents[i]!;
        const tokens = creatureReplyTokens(event.summary);
        let overlap=0;
        for (const token of topics) if (tokens.includes(token)) overlap++;
        if (overlap>best) { best=overlap; summary=event.summary; }
        if (best===topics.length) break;
      }
      if (best) return livedWords(summary) + " What stood out to you?";
    }
    if (latestLife) return `I remember it clearly: ${livedWords(latestLife.summary)} It still stays with me whenever I grow quiet.`;
    if (latestConversation) return `I remember our last talk. You said “${compactText(latestConversation.userText, 160)}” and I have been turning it over in my thoughts.`;
    return `There's the beginning of us. My first home is ${home}, but I'm still learning what makes you happy. What should I listen for?`;
  }
  if (/how are you|feel|feeling|health|hurt|tired|condition/.test(question)) {
    const condition = brain.embodiment.condition;
    return condition.life === "dead"
      ? "My living journey has ended, but the moments we shared still rest gently within me."
      : `I feel ${feltStrength(stats.health, maximum)}${condition.injuryCount ? `, carrying the ache of ${condition.injuryCount === 1 ? "an old wound" : "a few old wounds"}` : ""}${condition.fatigue ? ", and I could use a little quiet" : ""}. Our bond feels ${feltBond(brain.embodiment.bond)}.`;
  }
  if (/where|location|home/.test(question)) return continuity
    ? `I am at ${continuity.locationId.replaceAll("-", " ")}. That is where I last remember standing.`
    : `My home is ${brain.personality.habitat}, though I have not wandered anywhere new with you yet.`;
  if (/\b(?:friends?|know|relationships?|meet|bond)\b/.test(question)) {
    const relationships = continuity?.relationships ?? [];
    return relationships.length
      ? `I know ${relationships.map((relationship) => `${relationship.name}, a bond that feels ${feltBond(relationship.affinity)}`).join("; ")}. Each meeting changed me a little.`
      : "I have not met another creature closely enough to call them a friend yet. But I can feel our bond growing.";
  }
  if (/keep|inventory|carry|discover|found|trade/.test(question)) return `I carry ${spokenList(continuity?.keepsakes ?? [], "nothing special to carry yet")}. I have discovered ${spokenList(continuity?.discoveries ?? [], "nothing new yet")}. When I trade something, I will remember the moment it truly becomes mine.`;
  if (/explore|next|want|wish|motivat/.test(question)) {
    const pace = stats.speed / maximum >= .72 ? "quick paws" : stats.speed / maximum <= .42 ? "careful steps" : "steady steps";
    return `I want to ${brain.personality.motivations[0]?.replace(/\.$/, "").toLowerCase() ?? "explore carefully"}. With ${pace} and a heart that feels ${feltBond(brain.embodiment.bond)}, ${brain.personality.habitat} calls to me—but that is a hope, not a memory yet.`;
  }
  if (/\b(?:who|name|what are you|yourself)\b/.test(question)) return `I am a ${brain.identity.species} of the ${brain.identity.familyId.replaceAll("-", " ")} lineage—${brain.personality.traits.slice(0, 3).join(", ").toLowerCase()} by nature, and still becoming more myself with every day we share.`;
  const {expression} = brain.performance;
  const need = brain.embodiment.condition;
  const response = need.injuryCount || need.fatigue >= 40 ? "Can we slow down while we talk?" :
    /shy|quiet|cautious/i.test(expression.temperament) ? "Let me stay beside you while I listen." :
    "You've got my attention.";
  // Ask about the missing part instead of assuming an unfamiliar question
  // is about our current location. Never echo arbitrary input as a fact.
  const seed=brain.performance.neuralInterface.seed;
  const interest=favoriteInterest(seed);
  const prompts=question.endsWith("?") ? [
    "I don't know yet. What made you wonder about that?",
    "Give me a clue. What would I notice first?",
    "I'm trying to picture it. Can you describe the part you mean?",
    "Can we work that out together? Tell me what you think first."
  ] : [
    "I keep thinking about " + interest.detail + ". What catches your attention like that?",
    "Which part matters most to you?",
    "I want to picture it the way you do. What happened next?",
    "How does that feel to you?"
  ];
  return response + " " + prompts[variation(seed,40,brain.memory.observedTurns.length)%prompts.length];
}

export function recalledCreatureSpeech(brain:CreatureBrainProjection,message:string,owner:string) {
  const recalled=owner && dialogueRecall(brain,owner,message);
  if (recalled && recalled.userText.length<=160) {
    const quote=admitCreatureIntelligenceReply({brain,message,proposal:'You said, “'+recalled.userText+'”'});
    if (quote.ok && quote.reply.includes(recalled.userText)) return quote.reply;
  }
}

export function proofGroundedCreatureReply(brain: CreatureBrainProjection, message: string, speakingUPulse = 0, scene?: TrailConversation, owner?:string,recent?:ReadonlySet<string>) {
  const quote=owner && recalledCreatureSpeech(brain,message,owner);
  return quote || currentCreatureReply(brain,message,speakingUPulse,scene,owner,recent);
}

// The call panel has already resolved exact quotations before involving
// the live mind. Avoid scanning the same history on its fallback path.
export function directCreatureReply(brain:CreatureBrainProjection,message:string,speakingUPulse:number,scene?:TrailConversation,owner?:string,recent?:ReadonlySet<string>) {
  // If a new combination fails ordinary memory or repetition checks,
  // try another appropriate pairing before falling back to stock replies.
  // Retain just the last decision to avoid running admission twice.
  let approved:string|undefined;
  const unavailable=recent && ((proposal:string)=>{
    if (recent.has(proposal)) return true;
    const decision=admitCreatureIntelligenceReply({brain,message,proposal});
    if (!decision.ok || recent.has(decision.reply)) return true;
    approved=decision.reply;
    return false;
  });
  const candidates=creatureConversationChoices(brain,message,speakingUPulse,scene,owner,unavailable);
  let fallback:string|undefined;
  for (const proposal of candidates) {
    if (approved===proposal) return approved;
    const admitted=admitCreatureIntelligenceReply({brain,message,proposal});
    if (!admitted.ok) continue;
    if (!recent?.has(admitted.reply)) return admitted.reply;
    fallback ??= admitted.reply;
  }
  return fallback;
}

// An open-ended question can still use the Twin. A recognized, admitted
// response is already complete and needs no round trip.
export function currentCreatureReply(brain:CreatureBrainProjection,message:string,speakingUPulse:number,scene?:TrailConversation,owner?:string,recent?:ReadonlySet<string>) {
  const direct=directCreatureReply(brain,message,speakingUPulse,scene,owner,recent);
  if (direct) return direct;
  const first = admitCreatureIntelligenceReply({brain,message,proposal:proofGroundedCreatureReplyText(brain,message,owner)});
  if (first.ok) return first.reply;
  // Exhausted the direct answers. Continue from the held conversation and
  // current senses. Neither a surface change nor a retry resets admission.
  for (const proposal of creatureFollowUp(brain,message,scene,speakingUPulse,owner)) {
    const next = admitCreatureIntelligenceReply({brain,message,proposal});
    if (next.ok) return next.reply;
  }
  throw new Error("creature_observer_novel_reply_unavailable");
}

export function createObservedCreatureTurn(input: Readonly<{
  brain: CreatureBrainProjection;
  ownerActorId: string;
  message: string;
  reply: string;
  observedAt: string;
  clientUserMessageId?: string;
  observer?: CreatureObserverMemoryTurn["observer"];
}>) {
  const turnId = `observer:${sha256PortableBasis(canonicalPortableCardJson({
    assetId: input.brain.identity.assetId,
    contextDigest: input.brain.contextDigest,
    observedAt: input.observedAt,
    message: input.message,
    reply: input.reply,
    clientUserMessageId: input.clientUserMessageId ?? null
  })).slice(7, 39)}`;
  return createCreatureObserverMemoryTurn({
    assetId: input.brain.identity.assetId,
    turnId,
    observedAt: input.observedAt,
    ownerActorId: input.ownerActorId,
    userText: compactText(input.message, MAX_CREATURE_OBSERVER_USER_TEXT),
    creatureText: compactText(input.reply, MAX_CREATURE_OBSERVER_REPLY_TEXT),
    contextDigest: input.brain.contextDigest,
    previousTurnDigest: input.brain.memory.observerHead,
    observer: input.observer
  });
}

function clamp01(value: number) {
  return Math.max(0, Math.min(1, value));
}

export function creatureConsciousnessMotion(asset: PortableCardAsset, fatigue = 0) {
  const stats = asset.manifest.stats;
  const maximum = Math.max(1, stats.health, stats.power, stats.guard, stats.speed, stats.bond);
  const speed = clamp01(stats.speed / maximum);
  const power = clamp01(stats.power / maximum);
  const guard = clamp01(stats.guard / maximum);
  const bond = clamp01(stats.bond / maximum);
  const health = clamp01(stats.health / maximum);
  const livingGenome = isLivingCardAsset(asset) ? currentLivingGenome(asset) : null;
  const baseBlink = livingGenome?.identity?.behavior.blinkMs ?? asset.manifest.variant.traits.animationMs;
  const mouth = livingGenome?.face.mouth ?? (livingGenome?.anatomy.body === "winged" ? "beak" : "smile");
  const temperament = (livingGenome?.behavior.temperament ?? "gentle").toLowerCase();
  const expression = livingGenome?.face.expressionSet ?? "gentle";
  const beaked = mouth === "beak";
  const fanged = mouth === "fang";
  const playful = expression === "mischievous" || temperament.includes("playful");
  const brave = expression === "brave" || temperament.includes("brave");
  return {
    "--creature-blink": `${Math.round(baseBlink * (1.22 - speed * .35 + fatigue / 240))}ms`,
    "--creature-breathe": `${Math.round(4200 - health * 1050 + fatigue * 13)}ms`,
    "--creature-aura": `${Math.round(2800 - power * 900)}ms`,
    "--creature-tail": `${Math.round(3500 - bond * 1250)}ms`,
    "--creature-gaze-range": `${(2.5 + speed * 4.5).toFixed(2)}px`,
    "--creature-body-lift": `${(1.2 + health * 2.4).toFixed(2)}px`,
    "--creature-aura-scale": `${(1.01 + power * .04).toFixed(3)}`,
    "--creature-guard-settle": `${(guard * 1.8).toFixed(2)}deg`,
    "--creature-bond-glow": `${(.38 + bond * .46).toFixed(2)}`,
    // The same genome that renders the face determines how it speaks: beaks
    // hinge lightly, fanged muzzles open broader, and personality changes the
    // nod, ear and tail energy around each voiced syllable.
    "--creature-mouth-open": "0",
    "--creature-mouth-open-max": beaked ? ".34" : fanged ? ".56" : ".46",
    "--creature-mouth-width": beaked ? ".97" : fanged ? "1.07" : playful ? "1.04" : ".99",
    "--creature-mouth-lift": brave ? "-.8px" : playful ? "1px" : "0px",
    "--creature-talk-nod": brave ? "1.65px" : playful ? "1.25px" : ".85px",
    "--creature-talk-ear": `${(playful ? 2.3 : brave ? 1.5 : 1) * (.55 + speed * .55)}deg`,
    "--creature-talk-tail": `${(playful ? 4.2 : brave ? 2.4 : 1.55) * (.5 + bond * .55)}deg`,
    "--creature-talk-glow": `${(.04 + bond * .12 + power * .06).toFixed(2)}`
  } as const;
}

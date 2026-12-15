import {
  RECEIZ_LIVING_SUBJECT_REDUCER_DIGEST,
  RECEIZ_V120_REGISTRY_DIGEST,
  createReceizLivingSubjectRuntime,
  createReceizSubjectPrimaryProofObjectV1,
  encodeReceizSubjectNamespaceBytes,
  type ReceizLivingSubjectModel,
  type ReceizSubjectProofContextV1,
  type ReceizSubjectTwinResultV1
} from "@receiz/sdk";
import type { CreatureBrainProjection } from "./creature-consciousness";
import {
  canonicalPortableCardJson,
  sha256PortableBasis,
  type PortableCardAsset
} from "./portable-card";

const encoder = new TextEncoder();

export const WILDZ_V120_SUBJECT_TYPE = "wildz.creature" as const;

type CreatureSubjectSpeech = Readonly<{
  speech: string;
  provider: string;
  model: string;
  version: string;
  performance?: Readonly<Record<string, unknown>>;
}>;

export type CreatureSubjectV120Observation = Readonly<{
  brain: CreatureBrainProjection;
  artifactDigest: string;
  subjectHead: string;
  brainHead: string;
  objectMerkleRoot: string;
  objectCount: string;
  registryDigest: string;
  reducerDigest: string;
  twin: ReceizSubjectTwinResultV1;
}>;

function exactBytes(value: unknown) {
  return encoder.encode(canonicalPortableCardJson(value));
}

function proofObject(input: Readonly<{
  asset: PortableCardAsset;
  suffix: string;
  kai: string;
  eventIds?: readonly string[];
  value: unknown;
  text: string;
  kind?: "claim" | "long-form" | "conversation" | "event" | "relationship" | "inventory" | "other";
}>) {
  return createReceizSubjectPrimaryProofObjectV1({
    subjectId: input.asset.id,
    proofObjectId: `wildz-proof:${sha256PortableBasis(`${input.asset.id}:${input.suffix}`).slice(7, 39)}`,
    kai: input.kai,
    eventIds: input.eventIds ?? [],
    exactBytes: exactBytes(input.value),
    text: [{ kind: input.kind ?? "event", text: input.text }]
  });
}

function primaryObjects(asset: PortableCardAsset, brain: CreatureBrainProjection) {
  const objects = [
    proofObject({
      asset,
      suffix: "innate-self",
      kai: asset.manifest.variant.kaiPulse,
      value: brain.memory.innateSelf,
      text: brain.memory.innateSelf.selfKnowledge,
      kind: "long-form"
    }),
    proofObject({
      asset,
      suffix: "capture",
      kai: asset.manifest.variant.kaiPulse,
      value: brain.memory.capture,
      text: brain.memory.capture.summary,
      kind: "event"
    })
  ];
  for (const event of brain.memory.eventLedger) {
    objects.push(proofObject({
      asset,
      suffix: `history:${event.eventId}`,
      kai: String(event.kai.uPulse),
      eventIds: [event.eventId],
      value: event,
      text: `A lived ${event.source.mode} moment changed this creature's continuing state.`,
      kind: event.source.mode === "conversation" ? "conversation" : "event"
    }));
  }
  for (const turn of brain.memory.observedTurns) {
    objects.push(proofObject({
      asset,
      suffix: `conversation:${turn.turnId}`,
      kai: asset.manifest.variant.kaiPulse,
      eventIds: [turn.turnId],
      value: turn,
      text: `Owner: ${turn.userText}\n${brain.identity.name}: ${turn.creatureText}`,
      kind: "conversation"
    }));
  }
  for (const event of brain.memory.continuity?.livedEvents ?? []) {
    objects.push(proofObject({
      asset,
      suffix: `continuity:${event.digest}`,
      kai: asset.manifest.variant.kaiPulse,
      eventIds: [event.digest],
      value: event,
      text: event.summary,
      kind: "event"
    }));
  }
  return objects;
}

function namespaces(brain: CreatureBrainProjection) {
  return {
    identity: encodeReceizSubjectNamespaceBytes(brain.identity),
    canonicalState: encodeReceizSubjectNamespaceBytes(brain.embodiment),
    selfModel: encodeReceizSubjectNamespaceBytes({
      innateSelf: brain.memory.innateSelf,
      personality: brain.personality,
      performance: brain.performance
    }),
    memory: encodeReceizSubjectNamespaceBytes(brain.memory),
    relationships: encodeReceizSubjectNamespaceBytes(brain.memory.continuity?.relationships ?? []),
    inventory: encodeReceizSubjectNamespaceBytes({ keepsakes: brain.memory.continuity?.keepsakes ?? [] }),
    abilities: encodeReceizSubjectNamespaceBytes(brain.embodiment.abilities),
    condition: encodeReceizSubjectNamespaceBytes(brain.embodiment.condition),
    worldPosition: encodeReceizSubjectNamespaceBytes({ locationId: brain.memory.continuity?.locationId ?? null }),
    mandates: encodeReceizSubjectNamespaceBytes(brain.memory.continuity?.status ?? null),
    eventHistory: encodeReceizSubjectNamespaceBytes(brain.memory.eventLedger),
    projections: encodeReceizSubjectNamespaceBytes({ contextDigest: brain.contextDigest }),
    applicationNamespaces: encodeReceizSubjectNamespaceBytes({
      "wildz.quest/creature-brain": brain,
      "wildz.quest/card-proof-digest": brain.identity.proofDigest
    })
  };
}

type ObservationInput = Readonly<{
  asset: PortableCardAsset;
  brain: CreatureBrainProjection;
  ownerReceizId: string;
  message: string;
  clientMessageId: string;
  speak: (context: Readonly<{
    brain: CreatureBrainProjection;
    proofContext: ReceizSubjectProofContextV1;
  }>) => Promise<CreatureSubjectSpeech>;
}>;

// An isolated mind worker may reuse one admission for repeated questions
// against the very same verified projection. Server calls stay request-local.
export function openCreatureSubject({asset,brain,ownerReceizId}:Pick<ObservationInput,"asset"|"brain"|"ownerReceizId">) {
  if (brain.identity.assetId !== asset.id || brain.identity.proofDigest !== asset.proof.digest) {
    throw new Error("creature_observer_brain_mismatch");
  }
  const speakers = new Map<string,ObservationInput["speak"]>();
  const model: ReceizLivingSubjectModel = async ({ message, proofContext }) => {
    const speak = message.clientMessageId && speakers.get(message.clientMessageId);
    if (!speak) throw Error("creature_observer_request_invalid");
    const response = await speak({ brain, proofContext });
    return {
      provider: response.provider,
      model: response.model,
      version: response.version,
      speech: response.speech,
      proposedIntents: [],
      performance: response.performance ?? {
        voiceSignature: brain.performance.expression.voiceSignature,
        temperament: brain.performance.expression.temperament,
        gesture: brain.performance.expression.signatureGesture,
        authoritative: false
      }
    };
  };
  const runtime = createReceizLivingSubjectRuntime({
    registryDigest: RECEIZ_V120_REGISTRY_DIGEST,
    reducerDigest: RECEIZ_LIVING_SUBJECT_REDUCER_DIGEST,
    initialKai: asset.manifest.variant.kaiPulse,
    model
  });
  const artifact = runtime.admitSubject({
    subjectId: asset.id,
    proofObjectId: asset.id,
    subjectType: WILDZ_V120_SUBJECT_TYPE,
    ownerReceizId,
    createdAtKai: asset.manifest.variant.kaiPulse,
    identityDigest: asset.proof.digest.replace(/^sha256:/, ""),
    namespaces: namespaces(brain),
    primaryObjects: primaryObjects(asset, brain)
  });
  return async (input: Pick<ObservationInput,"message"|"clientMessageId"|"speak">):Promise<CreatureSubjectV120Observation> => {
    if (speakers.has(input.clientMessageId)) throw Error("creature_observer_request_invalid");
    speakers.set(input.clientMessageId,input.speak);
    try {
      const twin = await runtime.subjects.twin.message(asset.id, {
        message: input.message,
        ownerReceizId,
        threadKey: `wildz:${asset.id}`,
        contextHead: artifact.subject.head,
        expectedSubjectDigest: artifact.artifactDigest,
        responseMode: "performance",
        clientMessageId: input.clientMessageId
      });
      const head = runtime.subjects.brain.head(asset.id);
      return {
        brain,
        artifactDigest: artifact.artifactDigest,
        subjectHead: artifact.subject.head,
        brainHead: head.subjectHead,
        objectMerkleRoot: head.objectMerkleRoot,
        objectCount: head.objectCount,
        registryDigest: RECEIZ_V120_REGISTRY_DIGEST,
        reducerDigest: RECEIZ_LIVING_SUBJECT_REDUCER_DIGEST,
        twin
      };
    } finally {
      speakers.delete(input.clientMessageId);
    }
  };
}

export async function observeCreatureThroughReceizV120(input: ObservationInput) {
  return openCreatureSubject(input)(input);
}

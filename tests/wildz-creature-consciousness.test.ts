import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  admitCreatureIntelligenceReply,
  composeCreatureIntelligenceReply,
  createObservedCreatureTurn,
  creatureConsciousnessMotion,
  creatureObserverClientContext,
  creatureObserverMomentContext,
  normalizeCreatureSpokenPerspective,
  normalizeCreatureTwinReply,
  parseCreatureObserverRequest,
  proofGroundedCreatureReply,
  projectCreatureBrain
} from "../src/features/play/creature-consciousness";
import { admitLegacyCard, appendLivingCardHistory, currentCreatureHistoryProjection } from "../src/features/play/living-card-proof";
import { isLivingCardAsset } from "../src/features/play/living-card-types";
import {
  applyWildsInput,
  createOwnerBoundInitialPlayState,
  initialPlayState,
  restorePlayState,
  serializePlayState
} from "../src/features/play/game-state";
import { verifyAnyWildsCard } from "../src/features/play/portable-card";
import { observeCreatureThroughReceizV120 } from "../src/features/play/receiz-v120-creature-subject";
import { wildzStreamingVoiceProfile } from "../src/lib/receiz/wildz-voice-lock";

test("proof signatures select stable unique streaming neural voice profiles", () => {
  const firstSignature = "expression:0123456789abcdef";
  const secondSignature = "expression:fedcba9876543210";
  assert.deepEqual(wildzStreamingVoiceProfile(firstSignature), wildzStreamingVoiceProfile(firstSignature));
  assert.notDeepEqual(wildzStreamingVoiceProfile(firstSignature), wildzStreamingVoiceProfile(secondSignature));
});

test("the verified proof brain always forms a real creature response when both live rails fail", () => {
  const brain = projectCreatureBrain(initialPlayState.inventory[0]!);
  const prompts = ["How are you feeling?", "What do you remember about us?", "What should we explore next?"];
  for (const prompt of prompts) {
    const first = proofGroundedCreatureReply(brain, prompt);
    assert.equal(first, proofGroundedCreatureReply(brain, prompt));
    assert.ok(first.length > 24);
    assert.doesNotMatch(first, /could not form a response|no world event was created|try once more/i);
  }
});

test("a fresh AI reply is admitted only when its lived-memory claim comes from the creature source", () => {
  const brain = projectCreatureBrain(initialPlayState.inventory[0]!);
  const admitted = admitCreatureIntelligenceReply({
    brain,
    message: "What do you remember about meeting me?",
    proposal: `I remember you finding me in ${brain.personality.habitat}. The quiet of that beginning still steadies me. `
      + "I want our next path to give us room to notice something new."
  });

  assert.equal(admitted.ok, true);
  if (admitted.ok) assert.match(admitted.reply, /I remember you finding me/i);

  const invented = admitCreatureIntelligenceReply({
    brain,
    message: "What do you remember?",
    proposal: "I remember crossing a silver bridge with you while thunder broke over the valley."
  });
  assert.deepEqual(invented, { ok: false, reason: "unsupported-lived-memory" });
});

test("the admission boundary rejects a semantically repeated creature reply", () => {
  const original = initialPlayState.inventory[0]!;
  const firstBrain = projectCreatureBrain(original);
  const first = createObservedCreatureTurn({
    brain: firstBrain,
    ownerActorId: original.manifest.ownerReceizId,
    message: "How do you feel?",
    reply: "I feel steady beside you, with a warm bond and a quiet readiness to explore.",
    observedAt: new Date(Date.parse(original.proof.sealedAt) + 1_000).toISOString()
  });
  const rememberedState = applyWildsInput(structuredClone(initialPlayState), {
    type: "record-creature-observation",
    turn: first
  });
  const remembered = rememberedState.inventory.find((asset) => asset.id === original.id)!;
  const brain = projectCreatureBrain(remembered);

  assert.deepEqual(admitCreatureIntelligenceReply({
    brain,
    message: "And now?",
    proposal: "Beside you I feel steady, quietly ready to explore, and our bond feels warm."
  }), { ok: false, reason: "repeated-response" });

  const fresh = admitCreatureIntelligenceReply({
    brain,
    message: "And now?",
    proposal: `Right now, my attention keeps returning to ${brain.personality.habitat}. `
      + "I hope we choose a patient route and listen before moving."
  });
  assert.equal(fresh.ok, true);
});

test("AI composition retries a rejected repetition and returns the first newly admitted thought", async () => {
  const original = initialPlayState.inventory[0]!;
  const firstBrain = projectCreatureBrain(original);
  const priorReply = "I feel steady beside you, with a warm bond and a quiet readiness to explore.";
  const first = createObservedCreatureTurn({
    brain: firstBrain,
    ownerActorId: original.manifest.ownerReceizId,
    message: "How do you feel?",
    reply: priorReply,
    observedAt: new Date(Date.parse(original.proof.sealedAt) + 1_000).toISOString()
  });
  const state = applyWildsInput(structuredClone(initialPlayState), { type: "record-creature-observation", turn: first });
  const brain = projectCreatureBrain(state.inventory.find((asset) => asset.id === original.id)!);
  const proposals = [
    "Beside you I feel steady, quietly ready to explore, and our bond feels warm.",
    `The air of ${brain.personality.habitat} is on my mind now. I hope we move slowly enough to notice what changed.`
  ];
  const attempts: number[] = [];

  const result = await composeCreatureIntelligenceReply({
    brain,
    message: "Tell me something real right now.",
    speakingUPulse: 42,
    generate: async ({ attempt }) => {
      attempts.push(attempt);
      return proposals[attempt - 1];
    }
  });

  assert.deepEqual(attempts, [1, 2]);
  assert.equal(result.source, "receiz-intelligence");
  assert.equal(result.attempt, 2);
  assert.match(result.reply, /on my mind now/i);
  assert.deepEqual(result.rejected, ["repeated-response"]);
});

test("a Receiz Twin observation appends to the exact portable card brain", () => {
  const original = initialPlayState.inventory[0]!;
  const brain = projectCreatureBrain(original);
  const observedAt = new Date(Math.max(Date.parse(original.proof.sealedAt), Date.parse(original.manifest.capturedAt)) + 1_000).toISOString();
  const turn = createObservedCreatureTurn({
    brain,
    ownerActorId: original.manifest.ownerReceizId,
    message: "What do you remember about us?",
    reply: `I remember the exact proof moment when you found me in ${brain.personality.habitat}.`,
    observedAt,
    clientUserMessageId: "creature-message:test-1"
  });
  const next = applyWildsInput(structuredClone(initialPlayState), { type: "record-creature-observation", turn });
  const remembered = next.inventory.find((asset) => asset.id === original.id)!;

  assert.equal(isLivingCardAsset(remembered), true);
  assert.equal(verifyAnyWildsCard(remembered).ok, true);
  if (!isLivingCardAsset(remembered)) return;
  const memory = currentCreatureHistoryProjection(remembered).observerMemory;
  assert.equal(memory?.turns.length, 1);
  assert.equal(memory?.headDigest, turn.digest);
  assert.equal(memory?.turns[0]?.creatureText, turn.creatureText);
  assert.equal(next.pendingSyncAssetIds.includes(remembered.id), true);

  const restored = restorePlayState(serializePlayState(next), original.manifest.ownerReceizId);
  const restoredCard = restored.inventory.find((asset) => asset.id === original.id)!;
  assert.equal(verifyAnyWildsCard(restoredCard).ok, true);
  assert.equal(isLivingCardAsset(restoredCard) && currentCreatureHistoryProjection(restoredCard).observerMemory?.headDigest, turn.digest);
});

test("Receiz v120 observes the exact creature through a proof brain without creating a world event", async () => {
  const asset = initialPlayState.inventory[0]!;
  const brain = projectCreatureBrain(asset);
  const observation = await observeCreatureThroughReceizV120({
    asset,
    brain,
    ownerReceizId: asset.manifest.ownerReceizId,
    message: "What do you remember about meeting me?",
    clientMessageId: "wildz:test:v120:message",
    speak: async ({ brain, proofContext }) => ({
      provider: "wildz-test",
      model: "deterministic",
      version: "120.0.0",
      speech: `${brain.memory.capture.summary} I still carry that beginning with me.`,
      performance: { emotion: "remembering", contextObjects: proofContext.primaryObjects.length }
    })
  });

  assert.equal(observation.registryDigest, "0728651789b26e1d10c1991ec1c06c1ea4a576f0c6520537b250b171f8857073");
  assert.equal(observation.twin.schema, "receiz.subject.twin_result.v1");
  assert.equal(observation.twin.authority.modelOutputIsWorldEvent, false);
  assert.equal(observation.twin.authority.deterministicAdmissionRequired, true);
  assert.deepEqual(observation.twin.worldEventIds, []);
  assert.ok(Number(observation.objectCount) >= 3);
  assert.ok(observation.twin.proofContext.primaryObjects.some((object) => object.text.some((text) => text.kind === "event")));
  assert.match(observation.twin.spokenResponse, /carry that beginning/i);
});

test("creature observer memory is chained and tamper evident", () => {
  const original = initialPlayState.inventory[0]!;
  const firstBrain = projectCreatureBrain(original);
  const first = createObservedCreatureTurn({
    brain: firstBrain,
    ownerActorId: original.manifest.ownerReceizId,
    message: "How are you feeling?",
    reply: "My guard is steady, and my bond makes my aura feel bright.",
    observedAt: new Date(Date.parse(original.proof.sealedAt) + 1_000).toISOString()
  });
  const once = applyWildsInput(structuredClone(initialPlayState), { type: "record-creature-observation", turn: first });
  const living = once.inventory.find((asset) => asset.id === original.id)!;
  const secondBrain = projectCreatureBrain(living);
  const second = createObservedCreatureTurn({
    brain: secondBrain,
    ownerActorId: original.manifest.ownerReceizId,
    message: "What should we explore next?",
    reply: "Let us choose a path that fits my speed and gives us room to build trust.",
    observedAt: new Date(Date.parse(first.observedAt) + 1_000).toISOString()
  });
  const twice = applyWildsInput(once, { type: "record-creature-observation", turn: second });
  const twiceCard = twice.inventory.find((asset) => asset.id === original.id)!;
  assert.equal(verifyAnyWildsCard(twiceCard).ok, true);
  assert.equal(second.previousTurnDigest, first.digest);
  assert.equal(isLivingCardAsset(twiceCard) && currentCreatureHistoryProjection(twiceCard).observerMemory?.turns.length, 2);

  const tampered = structuredClone(twiceCard);
  if (!isLivingCardAsset(tampered) || !tampered.manifest.history?.projection.observerMemory) return;
  (tampered.manifest.history.projection.observerMemory.turns[1] as { creatureText: string }).creatureText = "Rewritten by UI state";
  assert.equal(verifyAnyWildsCard(tampered).ok, false);
});

test("the creature brain gives the Twin exact proof context and model boundaries", () => {
  const asset = initialPlayState.inventory[0]!;
  const brain = projectCreatureBrain(asset);
  const kai = { uPulse: 1_000_000, authority: "local" as const, playerPosition: { x: 4, z: -2 } };
  const moment = creatureObserverMomentContext(kai, brain);
  const context = creatureObserverClientContext(brain, moment);

  assert.equal(brain.identity.assetId, asset.id);
  assert.equal(brain.identity.proofDigest, asset.proof.digest);
  assert.deepEqual(brain.embodiment.stats, asset.manifest.stats);
  assert.equal(brain.authority.observer, "receiz-twin");
  assert.equal(brain.authority.modelMayRewriteProof, false);
  assert.equal(brain.memory.capture.occurredAt, asset.manifest.capturedAt);
  assert.equal(brain.memory.capture.encounterId, asset.manifest.encounterId);
  assert.equal(brain.memory.capture.proofDigest, asset.proof.digest);
  assert.equal(brain.memory.capture.relationshipMeaning, "first-owner-shared-memory");
  assert.equal(brain.memory.innateSelf.kind, "pre-capture-self");
  assert.equal(brain.memory.innateSelf.communication.length > 0, true);
  assert.deepEqual(
    brain.memory.innateSelf.originalStats,
    isLivingCardAsset(asset) ? asset.manifest.revisions[0]?.stats ?? asset.manifest.stats : asset.manifest.stats
  );
  assert.match(brain.performance.expression.voiceSignature, /^expression:[a-f0-9]{16}$/);
  assert.equal(brain.performance.neuralInterface.signature, brain.performance.expression.voiceSignature);
  assert.equal(brain.performance.neuralInterface.engine, "receiz-v120-neural");
  assert.equal(brain.performance.expression.evolvesOnlyFromProofState, true);
  assert.ok(brain.performance.expression.emotionalOpenness >= 0 && brain.performance.expression.emotionalOpenness <= 1);
  if (isLivingCardAsset(asset) && asset.manifest.history) {
    assert.equal(brain.memory.eventLedger.length, asset.manifest.history.events.length);
    assert.deepEqual(
      brain.memory.eventLedger.map((event) => ({
        eventId: event.eventId,
        source: event.source,
        evidence: event.evidence,
        effects: event.effects,
        digest: event.digest
      })),
      asset.manifest.history.events.map((event) => ({
        eventId: event.eventId,
        source: event.source,
        evidence: event.evidence,
        effects: event.effects,
        digest: event.digest
      }))
    );
  }
  assert.equal(context.creatureBrain.contextDigest, brain.contextDigest);
  assert.equal(context.presentKaiMoment.temporalRoot.uPulse, kai.uPulse);
  assert.equal(context.presentKaiMoment.presence.ownerWorldPosition.x, 4);
  assert.match(context.instruction, /never invent a consequential event/i);
  assert.match(context.instruction, /self existed before capture/i);
  assert.match(context.instruction, /never mention cards, brains, proof/i);
  assert.match(context.instruction, /exact Kai moment/i);
  assert.equal(parseCreatureObserverRequest({ card: asset, message: "  Hello   there  ", kai }).message, "Hello there");
  assert.throws(() => parseCreatureObserverRequest({ card: asset, message: "", kai }), /creature_observer_request_invalid/);
  assert.throws(() => parseCreatureObserverRequest({ card: asset, message: "hello" }), /creature_observer_kai_invalid/);
  assert.equal(normalizeCreatureTwinReply({ content: [{ text: "I am here." }] }), "I am here.");
  assert.equal(
    normalizeCreatureTwinReply({ content: [{ text: `${brain.identity.name} remembers its owner and ${brain.identity.name}'s first trail.` }] }, brain.identity.name),
    "I remember you and my first trail."
  );
  assert.equal(
    normalizeCreatureSpokenPerspective(`My owner says ${brain.identity.name} feels ready.`, brain.identity.name),
    "you say I feel ready."
  );
  assert.throws(() => normalizeCreatureTwinReply({ metadata: "no assistant text" }), /creature_observer_reply_missing/);

  const motion = creatureConsciousnessMotion(asset, 0);
  assert.match(motion["--creature-blink"], /^\d+ms$/);
  assert.match(motion["--creature-gaze-range"], /^\d+(?:\.\d+)?px$/);
});

test("training becomes exact autobiographical memory without replacing capture", () => {
  const state = createOwnerBoundInitialPlayState("autobiography_keeper", "2026-08-11T11:00:00.000Z");
  const source = state.inventory[0]!;
  const before = isLivingCardAsset(source) ? source : admitLegacyCard(source, source.manifest.capturedAt);
  const occurredAt = new Date(Date.parse(before.proof.sealedAt) + 60_000).toISOString();
  const after = appendLivingCardHistory({
    asset: before,
    event: {
      eventId: `training:${before.id}:memory-test`,
      rulesetVersion: "wildz.training.v1",
      occurredAt,
      source: { mode: "training", activityId: "training:memory-test", actorId: before.manifest.ownerReceizId, authority: "local" },
      evidence: {},
      effects: [{
        kind: "progress",
        xpDelta: 40,
        growthEvents: [{ eventId: `bond:${before.id}:memory-test`, kind: "bond_moment", path: "bond", amount: 1, occurredAt }]
      }]
    }
  });
  const brain = projectCreatureBrain(after);
  assert.equal(brain.memory.capture.occurredAt, before.manifest.capturedAt);
  assert.equal(brain.memory.eventLedger.some((event) => event.source.mode === "training"), true);
  assert.equal(brain.memory.eventLedger.length, isLivingCardAsset(after) ? after.manifest.history?.events.length : 0);
});

test("Vault consciousness keeps the local subject Twin immediate and adds qualified V124 enrichment", () => {
  const route = readFileSync("app/api/receiz/creature-observer/route.ts", "utf8");
  const panel = readFileSync("src/features/play/CreatureConsciousnessPanel.tsx", "utf8");
  const inventory = readFileSync("src/features/play/WildsInventory.tsx", "utf8");
  const voicePlayback = readFileSync("src/features/play/creature-voice-playback.ts", "utf8");
  const localVoice = readFileSync("src/features/play/local-neural-voice.ts", "utf8");
  const localVoiceWorker = readFileSync("src/features/play/local-neural-voice.worker.ts", "utf8");
  const cookieActor = readFileSync("src/lib/receiz/wildz-cookie-actor.ts", "utf8");
  const card = readFileSync("src/features/play/WildsCard.tsx", "utf8");
  const css = readFileSync("app/globals.css", "utf8");

  assert.match(route, /resolveWildzGameplayCookieActor\(request\)/);
  assert.match(route, /createReceizClient/);
  assert.match(route, /actor\.accessToken \? \{ accessToken: actor\.accessToken \} : \{\}/);
  assert.doesNotMatch(route, /if \(!actor\.accessToken\) throw new Error\("receiz_authority_required"\)/);
  assert.doesNotMatch(route, /RECEIZ_CREATURE_TWIN_HANDLE|receiz\.world\.streamProfile/);
  assert.match(route, /observeCreatureThroughReceizV120/);
  assert.match(route, /composeCreatureIntelligenceReply/);
  assert.match(route, /generatedAttempts\.get\(admittedResult\.attempt\)/);
  assert.match(route, /recentReplies/);
  assert.match(route, /normalizeCreatureTwinReply\(worldResponse\.reply, subjectBrain\.identity\.name\)/);
  assert.doesNotMatch(route, /Perform this exact proof-derived response without changing its words/);
  assert.match(route, /Present Kai causal context/);
  assert.match(route, /clientUserMessageId: `\$\{clientOperationId\.slice\(0, 150\)\}:ai:\$\{attempt\}`/);
  assert.match(route, /text\/event-stream/);
  assert.match(route, /type: "reply_reset"/);
  assert.match(route, /type: "reply_done"/);
  assert.match(route, /type: "audio_chunk"/);
  assert.match(route, /voiceSignature: subjectBrain\.performance\.expression\.voiceSignature/);
  assert.match(route, /receiz-v124-qualified-proof-performance/);
  assert.doesNotMatch(route, /Promise\.any|generateWildzCreatureVoice|audioDataUrl/);
  assert.doesNotMatch(route, /RECEIZ_CONNECT_ACCESS_TOKEN/);
  assert.match(route, /creature_observer_owner_mismatch/);
  assert.match(route, /clientOperationId/);
  assert.match(route, /receiz\.world\.message\(WILDZ_RECEIZ_APPLICATION_ID/);
  assert.match(route, /receiz\.runtime\.qualifyV124/);
  assert.match(route, /receiz\.subjects\.twin\.memorySummary/);
  assert.match(route, /responseRail: admittedResult\.source/);
  assert.match(route, /proof-grounded-creature-twin/);
  assert.match(route, /type: "reply_reset"/);
  assert.match(route, /finalPerformanceAudio/);
  assert.match(route, /audioAsset/);
  assert.doesNotMatch(route, /if \(!audioSent\) throw/);
  assert.match(route, /PERFORMANCE_ENRICHMENT_BUDGET_MS/);
  assert.match(route, /genuine: observer === "receiz-twin"/);
  assert.match(panel, /Receiz Twin · proof-bound intelligence/);
  assert.doesNotMatch(panel, /proof-grounded local/);
  assert.match(route, /observeCreatureThroughReceizV120/);
  assert.match(route, /creatureObserverClientContext\(subjectBrain, presentKaiMoment\)/);
  assert.match(route, /creatureObserverMomentContext\(input\.kai, brain\)/);
  assert.match(route, /modelOutputIsWorldEvent/);
  assert.match(route, /createObservedCreatureTurn/);
  assert.match(route, /normalizeCreatureTwinReply\(subjectObservation\.twin\.spokenResponse, brain\.identity\.name\)/);
  assert.match(route, /allowBrowserVoiceFallback: false/);
  assert.doesNotMatch(route, /reply_preview/);
  assert.match(route, /export const maxDuration = 90/);
  assert.match(panel, /record-creature-observation|onObserved/);
  assert.doesNotMatch(panel, /speechSynthesis|native character voice/i);
  assert.match(panel, /unlockCreatureVoice\(\)/);
  assert.match(panel, /beginCreatureVoiceStream\(asset\.id, brain\.performance\.neuralInterface, \{/);
  assert.match(panel, /birthMomentMs: Date\.parse\(asset\.manifest\.capturedAt\)/);
  assert.match(panel, /voiceStream\?\.pushText\(event\.delta\)/);
  assert.match(panel, /neuralOnly: true,\s*conversation: true/);
  assert.doesNotMatch(panel,/quickVoice|Quick voice/);
  assert.match(panel, /voiceStream\?\.pushAudio\(event\)/);
  assert.match(panel, /event\.type === "reply_reset"/);
  assert.match(panel, /voiceStream\.completed\.then\(\(played\)/);
  assert.match(panel, /code === "receiz_authority_required"/);
  assert.doesNotMatch(panel, /proofTwinCanRecover[\s\S]{0,320}creature_observer_owner_mismatch/);
  assert.match(panel, /onObserved\(result\.turn\)/);
  assert.match(panel, /setStreamingExchange/);
  assert.doesNotMatch(panel, /unique neural voice could not play|No substitute voice|enrichment unavailable/i);
  assert.match(panel, /Unique proof voice · ready locally/);
  assert.match(inventory, /selectedSpeakingId = selected\?\.id/);
  assert.doesNotMatch(inventory, /setSelectedCreatureSpeaking[\s\S]{0,180}\}, \[selected\]\)/);
  assert.match(panel, /wildz-creature-mouth/);
  assert.match(voicePlayback, /decodeAudioData\(bytes\.slice\(0\)\)/);
  assert.match(voicePlayback, /source\.playbackRate\.value = 1/);
  assert.match(voicePlayback, /Math\.log2\(neural\.pitch\)/);
  assert.match(voicePlayback, /remote waveform is not played|never replaces the creature's audible proof voice/i);
  assert.match(voicePlayback, /getByteTimeDomainData/);
  assert.match(voicePlayback, /wildz-creature-voice-latency/);
  assert.match(voicePlayback, /targetMs: 300/);
  assert.match(voicePlayback, /synthesizeProofVoice/);
  assert.match(voicePlayback, /VOWEL_FORMANTS/);
  assert.match(voicePlayback, /birthMomentMs/);
  assert.match(voicePlayback, /speakingMoment\.uPulse/);
  assert.match(voicePlayback, /KAI_PULSE_DURATION_MS/);
  assert.match(voicePlayback, /KAI_BREATH_INHALE_SHARE/);
  assert.match(voicePlayback, /one complete Golden breath/i);
  assert.match(voicePlayback, /receiz-proof-source-filter/);
  assert.match(voicePlayback, /requestAnimationFrame\(animate\)/);
  assert.doesNotMatch(voicePlayback, /projectCreatureBrain|kokoro|onnx|transformers|speechSynthesis|WebSocket|elevenlabs/i);
  assert.match(localVoice, /new Worker\(new URL\(/);
  assert.match(localVoice, /momentCadence/);
  assert.match(localVoiceWorker, /allowRemoteModels = false/);
  assert.match(localVoiceWorker, /numThreads = 1/);
  assert.match(localVoiceWorker, /device: "wasm"/);
  assert.doesNotMatch(localVoiceWorker, /fetch\(["'`]https?:\/\//);
  assert.match(cookieActor, /Read-only gameplay uses the already authenticated proof session directly/);
  const nextConfig = readFileSync("next.config.mjs", "utf8");
  assert.match(nextConfig, /script-src 'self' blob:/);
  assert.match(nextConfig, /'wasm-unsafe-eval'/);
  assert.doesNotMatch(nextConfig, /kokoro|onnxruntime/i);
  assert.match(card, /wildz-creature-mouth/);
  assert.match(css, /--creature-mouth-open/);
  assert.match(css, /--creature-talk-tail/);
  assert.match(card, /data-speaking/);
  assert.match(css, /wilds-creature-blink/);
  assert.match(css, /wilds-creature-consciousness/);
});

test("the proof Twin streams its full brain-grounded reply before committing memory", () => {
  const route = readFileSync("app/api/receiz/creature-observer/route.ts", "utf8");
  const brain = readFileSync("src/features/play/creature-consciousness.ts", "utf8");
  assert.match(route, /streamProofReply\(speech, send, request\.signal\)/);
  assert.match(route, /type: "reply_delta"/);
  assert.match(route, /creatureObserverClientContext\(subjectBrain, presentKaiMoment\)/);
  assert.match(brain, /creatureBrain:\s*brain/);
  assert.match(route, /historyHead:\s*brain\.memory\.historyHead/);
  assert.match(route, /observerHead:\s*brain\.memory\.observerHead/);
  assert.match(route, /type: "reply_done"/);
});

test("an individual greeting belongs to the creature and the admitted conversation", () => {
  const original = initialPlayState.inventory[0]!;
  const brain = projectCreatureBrain(original);
  const message = "Can we make a secret hello?";
  const reply = proofGroundedCreatureReply(brain,message);
  assert.match(reply,/secret hello/i);
  const turn = createObservedCreatureTurn({brain, message, reply, ownerActorId: original.manifest.ownerReceizId,
    observedAt:new Date(Date.parse(original.proof.sealedAt)+10000).toISOString(),observer:"receiz-twin-local"});
  const state = applyWildsInput(structuredClone(initialPlayState), {type:"record-creature-observation",turn});
  const reopened = projectCreatureBrain(JSON.parse(JSON.stringify(state.inventory.find(card=>card.id===original.id))));
  const answer = proofGroundedCreatureReply(reopened,"yes!");
  assert.match(answer,/ours|know that one/i);
  assert.ok(answer.includes(reply.split("answer with ")[1]!.replace(/\.$/, "")));
  assert.doesNotMatch(proofGroundedCreatureReply(brain,"yes!"),/ours|know that one/i);
  assert.notEqual(proofGroundedCreatureReply(reopened,"yes!"),proofGroundedCreatureReply(reopened,"no thanks"));
  assert.match(proofGroundedCreatureReply(reopened,"why?"),/crowd/);
  assert.equal(brain.memory.observedTurns.length,0);
});

test("a greeting follows the actual bonding gesture, fatigue and tone of the question", () => {
  const brain = projectCreatureBrain(initialPlayState.inventory[0]!);
  const withGesture = (signatureGesture:string) => ({...brain,performance:{...brain.performance,expression:{...brain.performance.expression,signatureGesture}}});
  assert.match(proofGroundedCreatureReply(withGesture("ear-flick"), "Hey!"),/ears/);
  assert.match(proofGroundedCreatureReply(withGesture("paw wave"), "Hey!"),/paw/);
  const hurt = {...brain,embodiment:{...brain.embodiment,condition:{...brain.embodiment.condition,injuryCount:1}}};
  assert.match(proofGroundedCreatureReply(hurt, "Want to race?"), /sore/);
  assert.doesNotMatch(proofGroundedCreatureReply(brain, "I'm sad"), /race/i);
});

test("a conversation survives repeated mic checks, missing model text and cold reopen without recycling turns",async()=>{
  let state=structuredClone(initialPlayState);
  const replies:string[]=[];
  const questions=["Hello","How are you?","Can you hear me?","Can you hear me now?","Are you there?",
    "Can you hear me?","How are you?","How are you?","Are you there?","What are you thinking about?",
    "What do you think of this place?","why?","Tell me more","Can you hear me?","Do you want to play?",
    "What is your name?","do you remember me?", "How are you feeling?", "I love you", "What should we do next?", "Are you there?"];
  for(let i=0;i<48;i++){
    const message=questions[i%questions.length]!;
    const card=state.inventory[0]!;
    const brain=projectCreatureBrain(card);
    const scene={conditions:"snow" as const};
    const {reply}=await composeCreatureIntelligenceReply({brain,message,scene,generate:async()=>i===4?{text:" "}:null});
    assert.equal(admitCreatureIntelligenceReply({brain,message,proposal:reply}).ok,true);
    assert.equal(proofGroundedCreatureReply(brain,message,0,scene),reply);
    assert.ok(!replies.slice(-24).includes(reply));
    assert.doesNotMatch(reply,/gesture [0-9a-f]{4}|I'm I\b/i);
    if(message==="What is your name?") assert.ok(reply.includes(card.manifest.name),reply);
    replies.push(reply);
    const turn=createObservedCreatureTurn({brain,ownerActorId:card.manifest.ownerReceizId,message,reply,
      observedAt:new Date(Date.parse(card.proof.sealedAt)+(i+1)*1000).toISOString(),observer:"receiz-twin-local"});
    state=applyWildsInput(state,{type:"record-creature-observation",turn});
    if(i===3) state=restorePlayState(serializePlayState(state),card.manifest.ownerReceizId);
    assert.equal(projectCreatureBrain(state.inventory[0]!).memory.observedTurns.at(-1)?.creatureText,reply);
    assert.ok(verifyAnyWildsCard(state.inventory[0]!).ok);
  }
});

test("service failure text never becomes the creature's voice or memory", async()=>{
  const brain=projectCreatureBrain(initialPlayState.inventory[0]!);
  for(const text of ["I couldn't generate a response right now.","No response could be generated.","Service unavailable."]){
    const result=await composeCreatureIntelligenceReply({brain,message:"Can you hear me?",generate:async()=>({text})});
    assert.equal(result.source,"local-proof-brain");
    assert.match(result.reply,/hear you/i);
    assert.doesNotMatch(result.reply,/response|service|generate/i);
  }
});

test("an immutable observed turn still requires its exact predecessor and creature on replay",async()=>{
  const {validateCreatureObserverMemory}=await import("../src/features/play/creature-history");
  const card=initialPlayState.inventory[0]!;
  const brain=projectCreatureBrain(card);
  const turn=Object.freeze(createObservedCreatureTurn({brain,ownerActorId:card.manifest.ownerReceizId,
    message:"Can you hear me?",reply:proofGroundedCreatureReply(brain,"Can you hear me?"),
    observedAt:new Date(Date.parse(card.proof.sealedAt)+1000).toISOString(),observer:"receiz-twin-local"}));
  const memory={schema:"receiz.wildz.creature_observer_memory.v1" as const,turns:[turn],headDigest:turn.digest};
  assert.equal(validateCreatureObserverMemory(memory,card.id),memory);
  assert.throws(()=>validateCreatureObserverMemory(memory,"other:creature"),/memory_invalid/);
  assert.throws(()=>validateCreatureObserverMemory({...memory,turns:[turn,turn]},card.id),/memory_invalid/);
  const copy=structuredClone(memory);
  validateCreatureObserverMemory(copy,card.id);
  Object.assign(copy.turns[0]!,{creatureText:"changed"});
  assert.throws(()=>validateCreatureObserverMemory(copy,card.id),/memory_invalid/);
});

test("card dialogue finds exact prior words across a full page, respects identity, and sees the new tail", async () => {
  const { createCreatureObserverMemoryTurn, validateCreatureObserverMemory } = await import("../src/features/play/creature-history");
  const { dialogueRecall, indexVerifiedDialogue } = await import("../src/features/play/creature-dialogue-recall");
  const { pinPlainProofData } = await import("../src/features/play/immutable-proof-data");
  const card = initialPlayState.inventory[0]!;
  const owner = card.manifest.ownerReceizId;
  const brain = projectCreatureBrain(card);
  const turns: ReturnType<typeof createCreatureObserverMemoryTurn>[] = [];
  function add(userText: string, ownerActorId = owner) {
    turns.push(createCreatureObserverMemoryTurn({
      assetId: card.id, turnId: "recall:" + turns.length, ownerActorId, userText,
      creatureText: "I like that spot.", contextDigest: brain.contextDigest,
      observedAt: new Date(Date.parse(card.proof.sealedAt) + turns.length * 60000).toISOString(),
      previousTurnDigest: turns.at(-1)?.digest ?? null
    }));
  }
  function reopen() {
    const memory = { schema: "receiz.wildz.creature_observer_memory.v1" as const,
      turns: turns.slice(), headDigest: turns.at(-1)!.digest };
    assert.ok(pinPlainProofData(memory));
    validateCreatureObserverMemory(memory, card.id);
    indexVerifiedDialogue(memory.turns);
    return { ...brain, memory: { ...brain.memory, observedTurns: memory.turns } };
  }
  add("We called the garden Café Moonfern.");
  while (turns.length < 1023) add("I like the path.");
  add("I called it Café Moonfern too.", "other.player");
  const before = reopen();
  const ask = "What did I say about CAFE\u0301 moonfern?";
  assert.equal(dialogueRecall(before, owner, ask), turns[0]);
  assert.equal(dialogueRecall(before, owner, "What did I say about Moon?"), undefined);
  assert.equal(dialogueRecall(before, "another.player", ask), undefined);
  add("Café Moonfern has a fountain now.");
  add(ask);
  const after = reopen();
  assert.equal(dialogueRecall(after, owner, ask), turns[1024]);
  assert.equal(dialogueRecall(before, owner, ask), turns[0]);
});

test("a shared hello survives later adventures and offline reopen without crossing owners",()=>{
  const starter=initialPlayState.inventory[0]!;
  const owner=starter.manifest.ownerReceizId;
  let state=structuredClone(initialPlayState);
  function record(message:string,step:number) {
    const brain=projectCreatureBrain(state.inventory.find(card=>card.id===starter.id)!);
    const reply=proofGroundedCreatureReply(brain,message,0,undefined,owner);
    const turn=createObservedCreatureTurn({brain,message,reply,ownerActorId:owner,
      observedAt:new Date(Date.parse(starter.proof.sealedAt)+(step+1)*10000).toISOString(),observer:"receiz-twin-local"});
    state=applyWildsInput(state,{type:"record-creature-observation",turn});
    return reply;
  }
  const offer=record("Can we make a secret hello?",0);
  const gesture=offer.split("answer with ")[1]!.replace(/\.$/,"");
  record("yes!",1);
  const questions=["Can you hear me?","How are you?","Let's play","What do you see?","What are you thinking?","Tell me more","What is your name?","What do you remember?","What can we build?","Thanks"];
  for(let i=0;i<20;i++)record(questions[i%questions.length]!,i+2);
  const restored=restorePlayState(serializePlayState(state));
  const brain=projectCreatureBrain(restored.inventory.find(card=>card.id===starter.id)!);
  assert.equal(brain.memory.observedTurns.length,22);
  const reply=proofGroundedCreatureReply(brain,"What's our signal?",0,undefined,owner);
  assert.ok(reply.includes(gesture),reply);
  assert.doesNotMatch(reply,/How about a secret hello/);
  assert.match(proofGroundedCreatureReply(brain,"What's our signal?",0,undefined,"another.keeper"),/How about a secret hello/);
});

test("only a same-owner acceptance across a verified dialogue page boundary recalls the offered gesture",async()=>{
  const {indexVerifiedDialogue}=await import("../src/features/play/creature-dialogue-recall");
  const {freezeProofData}=await import("../src/features/play/immutable-proof-data");
  const original=initialPlayState.inventory[0]!;
  const brain=projectCreatureBrain(original);
  const owner=original.manifest.ownerReceizId;
  const message="Can we make a secret hello?";
  const offer=proofGroundedCreatureReply(brain,message);
  const first=createObservedCreatureTurn({brain,message,reply:offer,ownerActorId:owner,
    observedAt:new Date(Date.parse(original.proof.sealedAt)+10000).toISOString(),observer:"receiz-twin-local"});
  for(const [answer,speaker,agreed] of [["yes!",owner,true],["no thanks",owner,false],["yes!","someone_else",false]] as const){
    // Projection fixture isolates the page offsets. The round-trip above
    // exercises real turn creation, admission and restore separately.
    const observedTurns=Array.from({length:2050},(_,i)=>i===1023?{...first}:{...first,
      ownerActorId:i===1024?speaker:owner,userText:i===1024?answer:"The trail",creatureText:"I see the water."});
    freezeProofData(observedTurns);
    indexVerifiedDialogue(observedTurns);
    const subject={...brain,memory:{...brain.memory,observedTurns}};
    const response=proofGroundedCreatureReply(subject,"What's our signal?",0,undefined,owner);
    assert.equal(response.includes("That's ours!"),agreed,response);
  }
});

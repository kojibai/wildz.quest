"use client";

import { spokenInterest } from "./creature-interests";
import { isDialogueRecallRequest } from "./creature-dialogue-recall";
import talkStyles from "./WildsTrailTalk.module.css";
import { createThought, localMind, warmCompanionMind } from "./creature-mind-runtime";
import { WildsTrailTalk } from "./WildsTrailTalk";
import type { TrailSensor } from "./wilds-kai-wind";
import { creatureListeningCue, invitationCue, stormInvitation, type TrailConversation } from "./creature-conversation";
import { packedCallEnd } from "./field-voice-pack";
import { nameQuestion, trailAddress, type TrailName } from "./trail-name";
import { personalAddress } from "./wilds-field-reaction";

import {companionTemperament} from "./companion-collection";
import {creatureVoiceExpression, trailDelivery} from "./creature-voice-expression";
import {creatureJourney} from "./creature-journey";
import type { WorldPoint } from "./wilds-world-frame";
import { conversationTopic, isTrailGuidance, previewJourneyKind, sharedTrailNote, trailQuestion, type TrailObservation } from "./trail-conversation-context";
import { journeyScene, describeJourneyMemory, selectJourneyMemory, type WildsJourneyMemory } from "./wilds-journey";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icons } from "@/components/icons";
import {
  CREATURE_OBSERVER_ROUTE,
  createObservedCreatureTurn,
  currentCreatureReply, directCreatureReply, recalledCreatureSpeech,
  projectCreatureBrain
} from "./creature-consciousness";
import type { CreatureObserverMemoryTurn } from "./creature-history-types";
import { currentCreatureHistoryProjection } from "./living-card-proof";
import { isLivingCardAsset } from "./living-card-types";
import type { PortableCardAsset } from "./portable-card";
import { creatureVoiceResonance } from "./creature-voice-signature";
import type { KaiKlokMoment } from "./kai-klok-moment";
import type { WildzVaultCardMembershipProof } from "@/lib/receiz/wildz-vault-card-admission";
import {
  beginCreatureVoiceStream, nextConversationPhraseEnd, createVoicePhraseCache, createConversationOpening, creatureVoiceBusy,
  cancelCreatureVoice,
  unlockCreatureVoice,
  type CreatureVoiceChunk
} from "./creature-voice-playback";
import { prepareInstalledCallVoice, prepareLocalNeuralVoice, warmLocalNeuralVoice } from "./local-neural-voice";

type ObserverResponse = {
  ok?: boolean;
  error?: string;
  observer?: "receiz-twin" | "receiz-twin-local";
  turn?: CreatureObserverMemoryTurn;
};

type ObserverStreamEvent = ObserverResponse & CreatureVoiceChunk & { type?: string; delta?: string };

async function* observerEvents(response: Response) {
  if (!response.body) throw new Error("creature_observer_unavailable");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done }).replace(/\r\n/g, "\n");
      let boundary = buffer.indexOf("\n\n");
      while (boundary >= 0) {
        const raw = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const data = raw.split("\n").filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).trimStart()).join("\n");
        if (data) yield JSON.parse(data) as ObserverStreamEvent;
        boundary = buffer.indexOf("\n\n");
      }
      if (done) break;
    }
  } finally { reader.releaseLock(); }
}

function clientMessageId() {
  const token = typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `creature-message:${token}`;
}

function emitCreatureMouthMotion(assetId: string, openness: number) {
  window.dispatchEvent(new CustomEvent("wildz-creature-mouth", {
    detail: { assetId, openness: Math.max(0, Math.min(1, openness)) }
  }));
}

function observerError(error: string) {
  if (error === "creature_observer_owner_mismatch") return "Only this creature’s current companion can speak with them.";
  if (error === "creature_observer_card_invalid" || error === "creature_observer_brain_mismatch")
    return "Open this creature’s verified card in the Vault.";
  return "Try a shorter message.";
}

export function CreatureConsciousnessPanel({
  asset,
  ownerReceizId, firstName, trailName,
  kaiMoment,
  playerPosition,
  journeyMemories = [],
  cardAdmission = null,
  disabled = false,
  onObserved: appendObservation,
  onSpeakingChange, field
}: {
  asset: PortableCardAsset;
  ownerReceizId: string;
  firstName?: string;
  trailName?: TrailName;
  kaiMoment: KaiKlokMoment;
  playerPosition: Readonly<WorldPoint>;
  journeyMemories?: readonly WildsJourneyMemory[];
  cardAdmission?: WildzVaultCardMembershipProof | null;
  disabled?: boolean;
  onObserved: (turn: CreatureObserverMemoryTurn) => void;
  field?: {observe?:(question:ReturnType<typeof trailQuestion>,place?:string)=>TrailObservation[]|undefined;
    setCallCoversWorld?:(covered:boolean)=>void; finishMini:()=>void; portrait:React.ReactNode; mini:boolean; resize:(mini:boolean)=>void; transmission?:string; sensor?:TrailSensor; fatigue?:number; volume:number; quote?:string; close:()=>void;
    radioOpening?:ReturnType<typeof createConversationOpening>;
    phrases:ReturnType<typeof createVoicePhraseCache>; voiceContext:()=>AudioContext|null};
  onSpeakingChange?: (speaking: boolean) => void;
}) {
  const [journalRecollection, setJournalRecollection] = useState<string | null>(null);
  const [address, setAddress] = useState<{ user:string; words:string; direct:boolean } | null>(null);
  const lastAddress = useRef(-Infinity);
  useEffect(() => { setAddress(null); lastAddress.current = -Infinity; }, [asset.id, trailName, ownerReceizId]);
  const [draft, setDraft] = useState("");
  const [liveDraft,setLiveDraft]=useState<string|null>(null);
  const callGeneration=useRef(0);
  const settledDraft=useRef<string|null>(null);
  const pendingPreview=useRef<(()=>void)|null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [quickVoice, setQuickVoice] = useState(false);
  const [voiceOn, setVoiceEnabled] = useState(true);
  const voiceEnabled = voiceOn && (!field || field.volume > 0);
  const [answered,setAnswered] = useState(false);
  const [ephemeralTurn, setEphemeralTurn] = useState<CreatureObserverMemoryTurn | null>(null);
  const [streamingExchange, setStreamingExchange] = useState<{ user: string; reply: string } | null>(null);
  const sealed = useMemo(() => isLivingCardAsset(asset)
    ? currentCreatureHistoryProjection(asset).observerMemory?.turns ?? [] : [], [asset]);
  // Only project a pending reply at the head it actually extends. Once
  // admitted, the card supplies that exchange without a history scan.
  const pending = ephemeralTurn?.assetId === asset.id && ephemeralTurn.ownerActorId===ownerReceizId &&
    ephemeralTurn.previousTurnDigest === (sealed.at(-1)?.digest ?? null) ? ephemeralTurn : null;
  const transcript = useMemo(() => pending ? [...sealed.slice(-5), pending] : sealed, [sealed,pending]);
  const brain = useMemo(() => projectCreatureBrain(asset), [asset]);
  const thought = useMemo(createThought,[asset,ownerReceizId]);
  const fieldPhrases = field?.phrases;
  const opening = useMemo(()=>createConversationOpening(fieldPhrases),[fieldPhrases]);
  useEffect(()=>warmCompanionMind(),[]);
  const mounted = useRef(true);
  const phrases = useRef<ReturnType<typeof createVoicePhraseCache> | null>(null);
  const observerRequest = useRef<AbortController | null>(null);
  const voiceRun = useRef(0);
  const voicePlayback = useRef<AbortController | null>(null);

  useEffect(() => {
    mounted.current = true;
    callGeneration.current++;
    // Browsing keeps the acoustic model unallocated. An enabled conversation
    // starts its existing preparation in beginCreatureVoiceStream; the compact
    // proof instrument still speaks immediately while neural voice prepares.
    return () => {
      mounted.current = false;
      observerRequest.current?.abort();
      phrases.current = null;
      voiceRun.current += 1;
      voicePlayback.current?.abort();
      cancelCreatureVoice();
      emitCreatureMouthMotion(asset.id, 0);
    };
  }, [asset.id]);

  useEffect(() => {
    setDraft("");
    setLoading(false);
    setJournalRecollection(null);
    setError("");
    setEphemeralTurn(null);
    setStreamingExchange(null);
    voiceRun.current += 1;
    voicePlayback.current?.abort();
    // Mounting chat can adopt the current field line. Its controller still
    // owns cancellation on an actual speaker change or dismissal.
    onSpeakingChange?.(false);
  }, [asset.id, onSpeakingChange]);

  const finishSpeaking = useCallback(() => {
    if (typeof window !== "undefined") emitCreatureMouthMotion(asset.id, 0);
    if (mounted.current) onSpeakingChange?.(false);
  }, [asset.id, onSpeakingChange]);

  const interrupt = useCallback(() => {
    voicePlayback.current?.abort();
    cancelCreatureVoice();
    finishSpeaking();
  }, [finishSpeaking]);
  const prepareSpokenReply = () => {
    if (!quickVoice && !disabled && (voiceEnabled || field?.volume)) {
      warmLocalNeuralVoice();
      if (!field?.voiceContext()) void unlockCreatureVoice().catch(()=>false);
    }
  };

  // Dictation only enters draft after the explorer has finished speaking.
  // Never send a draft to the network or make a speculative observed turn.
  const sensor = field?.sensor;
  const quote = answered ? undefined : field?.quote;
  const {uPulse,authority} = kaiMoment;
  const {x,z,origin} = playerPosition;
  const pulseRef=useRef(uPulse);
  useEffect(()=>{pulseRef.current=uPulse;},[uPulse]);
  const period=[kaiMoment.year,kaiMoment.month,kaiMoment.day,kaiMoment.ark,kaiMoment.beat].join("/");
  const observe = useRef(field?.observe);
  useEffect(()=>{ observe.current=field?.observe; },[field?.observe]);
  const readScene = useCallback((message:string, place?:string):TrailConversation => {
    const question=conversationTopic(message,brain,ownerReceizId);
    const observations=question && observe.current?.(question,place);
    // A field greeting may end with a private vocative. Keep it out of
    // the scene sent with any subsequent proof-backed observer request.
    const address=trailName?.name;
    const fieldLine=address && quote?.slice(0,-1).endsWith(", "+address)
      ? quote.slice(0,-address.length-3)+quote.slice(-1) : quote;
    const turnCue=!fieldLine ? invitationCue(pending?.creatureText) : undefined;
    return {mayAskName:trailName?.canAsk, fieldLine, turnCue, conditions:sensor?.current?.(asset.id,ownerReceizId),
      ...(observations?.length ? {observations} : {})};
  },[asset.id,brain,ownerReceizId,sensor,quote,trailName,pending]);
  // Keep the listening timer independent of movement updates. Refit the
  // actual scene and history again at submit, including after a minimization.
  const pose=useRef({x,z,origin,authority});
  useEffect(()=>{pose.current={x,z,origin,authority};},[x,z,origin,authority]);
  const thoughtKey=useCallback((words:string,scene:TrailConversation,place?:string)=>
    JSON.stringify([brain.memory.observerHead,words,period,pose.current.x,pose.current.z,pose.current.origin,
      scene.mayAskName,scene.fieldLine,scene.turnCue,scene.conditions,scene.observations,place]),[brain,period]);
  useEffect(()=>opening.clear,[opening,asset,ownerReceizId,firstName]);
  const callLeads=voiceEnabled && !disabled && !quickVoice && !field?.transmission ? fieldPhrases?.leads : undefined;
  const callMood=fieldPhrases ? companionTemperament(asset) ?? "" : undefined;
  const callProfile=brain.performance.neuralInterface;
  const [calling,setCalling]=useState(false);
  const lastTurn=transcript.at(-1);
  const lastSpeech=lastTurn?.ownerActorId===ownerReceizId ? lastTurn?.creatureText : undefined;
  const activeOffer=spokenInterest(lastSpeech);
  const shelter=stormInvitation(lastSpeech);
  const mayAskName=trailName?.canAsk;
  useEffect(()=>()=>callLeads?.clear(),[callLeads]);
  useEffect(()=>{
    if (!callLeads || answered || document.hidden) return;
    // Start common public openings together when Talk opens. A
    // phone can deliver a final result as soon as the call canvas mounts.
    const conditions=sensor?.current?.(asset.id,ownerReceizId);
    const storm=conditions==="storm" || conditions==="snowstorm";
    for (const question of ["Can you hear me?","Hello","How are you?",...(storm ? ["Let's play"] : [])]) {
      const answer=directCreatureReply(brain,question,pulseRef.current,{conditions,mayAskName},ownerReceizId);
      if (answer) void callLeads.prime(callProfile,callMood,answer);
    }
  },[answered,asset.id,brain,callProfile,callMood,callLeads,sensor,ownerReceizId,mayAskName]);
  useEffect(()=>{
    if (!calling || !callLeads || document.hidden) return;
    // Only prime additional clips for a live call. Recompose at submit
    // and reuse just the exact public words in this creature's voice.
    let canceled=false;
    const warm=async()=>{
      if (shelter) {
        await callLeads.prime(callProfile,callMood,shelter.why);
        if (!canceled) await callLeads.prime(callProfile,callMood,shelter.wait);
        return;
      }
      if (activeOffer) {
        await callLeads.prime(callProfile,callMood,activeOffer.why);
        if (!canceled) await callLeads.prime(callProfile,callMood,activeOffer.yes);
        return;
      }
      const conditions=sensor?.current?.(asset.id,ownerReceizId);
      for (const question of ["Tell me about yourself","Let's play"]) {
        if (canceled || document.hidden) return;
        const answer=directCreatureReply(brain,question,pulseRef.current,{conditions},ownerReceizId);
        if (answer) await callLeads.prime(callProfile,callMood,answer);
      }
    };
    void warm().catch(()=>undefined);
    return ()=>{ canceled=true; };
  },[calling,activeOffer,shelter,callLeads,brain,callProfile,callMood,sensor,asset.id,ownerReceizId]);
  useEffect(()=>{
    // An open mic can anticipate a response to the last invitation. No
    // model, fetch or invented observation for a history-only prediction.
    const listening=liveDraft==="";
    const last=brain.memory.observedTurns.at(-1);
    const invitation=listening && last?.ownerActorId===ownerReceizId &&
      /(?:secret hello|shall we|can we|want to|race you|can you hear me)/i.test(last.creatureText);
    // While the mic opens, decode only already-held public speech. An
    // invitation has a likely answer, an unfamiliar topic has none.
    const prediction=shelter || spokenInterest(pending?.creatureText) ? "why?" : invitation ? "yes" : !last ? "Can you hear me?" :
      last.ownerActorId===ownerReceizId && /[?]/.test(last.creatureText) ? "why?" : "";
    const message = (listening ? prediction : liveDraft ?? draft).replace(/\s+/g," ").trim();
    const mind = localMind();
    const introduction=trailName?.preview(asset.id,message);
    const privateLine = introduction ? {direct:true,words:introduction} : personalAddress(firstName ?? "",message,false);
    const offline = typeof navigator!=="undefined" && navigator.onLine===false;
    // During a call a stable hypothesis can be voiced privately even
    // online. Submission still selects the reply with fresh scene data.
    const audible = fieldPhrases && !quickVoice && voiceEnabled;
    // An exact question about held history is answered here even online.
    // Only an already-running voice worker can preview its private words.
    const typedLocal=audible && liveDraft===null && /[?!.]$/.test(message);
    const typedTopic=audible && liveDraft===null ? conversationTopic(message,brain,ownerReceizId) : undefined;
    const typedRecall=typedLocal && isDialogueRecallRequest(message);
    const localTopic=isTrailGuidance(typedTopic) || typedLocal && (typedTopic==="visit" || typedTopic==="travel");
    if (loading || disabled || !message || (!mind && !(audible && (liveDraft!==null || offline || privateLine?.direct || typedLocal || localTopic)))) {
      opening.clear();
      return;
    }
    const prepareDraft=()=>{
      pendingPreview.current=null;
      if (document.hidden) return;
      if (listening && (!audible || creatureVoiceBusy())) return;
      const prepare = (text:string) => {
        if (!audible || document.hidden || creatureVoiceBusy()) return;
        if (listening) {
          const end=packedCallEnd(text,0);
          if (!end) return;
          // A prediction must not occupy the worker for an unheard suffix.
          text=text.slice(0,end);
        }
        opening.prepare(text,brain.performance.neuralInterface,companionTemperament(asset) ?? "");
      };
      if (privateLine?.direct) { prepare(privateLine.words); return; }
      const quote=recalledCreatureSpeech(brain,message,ownerReceizId);
      if (quote) {prepare(quote);return;}
      if (typedRecall && !localTopic && !mind && !offline) return;
      const question=typedTopic ?? conversationTopic(message,brain,ownerReceizId);
      const location=sensor?.location?.(asset.id,ownerReceizId);
      const scene = readScene(message,location);
      if (isTrailGuidance(question)) {
        if (audible && !privateLine && !creatureVoiceBusy()) {
          try { prepare(currentCreatureReply(brain,message,pulseRef.current,scene,ownerReceizId)); }
          catch { /* A partial transcript may still change before submit. */ }
        }
        return;
      }
      if (question==="visit" || question==="travel") {
        if (audible && !privateLine && (liveDraft!==null || /[?!.]$/.test(message))) {
          try {
            const sharedNote=previewJourneyKind(question,message,journeyMemories,asset.id,pose.current,location);
            prepare(currentCreatureReply(brain,message,pulseRef.current,{...scene,sharedNote},ownerReceizId));
          } catch { /* Re-evaluate the final scene on submission. */ }
        }
        return;
      }
      if (listening || !mind || scene.mayAskName && /^(?:hello|hi|hey|hiya)[.! ]*$/i.test(message)) {
        if (!privateLine && (liveDraft!==null || /[?!.]$/.test(message))) {
          try {
            const words=typedLocal && !offline
              ? directCreatureReply(brain,message,pulseRef.current,scene,ownerReceizId)
              : currentCreatureReply(brain,message,pulseRef.current,scene,ownerReceizId);
            if (words) prepare(words);
          }
          catch { /* The submitted turn still resolves through the regular observer. */ }
        }
        return;
      }
      // Preview the exact same short reply a submit will use. Don't occupy
      // the model worker with a question the carried creature can answer.
      const direct=fieldPhrases && directCreatureReply(brain,message,pulseRef.current,scene,ownerReceizId);
      if (direct) {
        if (!privateLine) prepare(direct);
        return;
      }
      const {x,z,origin,authority}=pose.current;
      thought.prepare(mind,thoughtKey(message,scene,location),
        {asset,owner:ownerReceizId,message,scene,location,kai:{uPulse:pulseRef.current,authority,playerPosition:{x,z}}},4500,
        decision=>{ if (!privateLine && "speech" in decision) prepare(decision.speech); },
        audible && !privateLine ? partial=>{
          // Never send or display a partial. Only pre-render a whole sentence
          // whose boundary is already stable under the playback splitter.
          const end=nextConversationPhraseEnd(partial,0,false);
          if (end>=36 && end<partial.trimEnd().length && /[.!?]$/.test(partial.slice(0,end)))
            prepare(partial.slice(0,end));
        } : undefined);
    };
    // Recognition can settle while iOS still owns the mic. Use that
    // interval for private work, leaving the native handoff untouched.
    const ready=liveDraft && settledDraft.current===liveDraft;
    // A provisional one-word name is frequently revised. Wait out the
    // first short partial before spending the sole non-preemptible WASM slot.
    const delay=ready || listening ? 0 : liveDraft!==null ? (introduction ? 320 : 90) : 160;
    const timer=window.setTimeout(prepareDraft,delay);
    if (liveDraft) pendingPreview.current=()=>{window.clearTimeout(timer);prepareDraft();};
    // Keep a matching acoustic opening through small transcript revisions.
    // No pending speech survives a closed, muted or empty conversation.
    return ()=>{ pendingPreview.current=null; window.clearTimeout(timer); thought.clear(); };
  },[asset,ownerReceizId,draft,liveDraft,thought,opening,fieldPhrases,voiceEnabled,quickVoice,brain,pending,shelter,quote,sensor,disabled,loading,readScene,thoughtKey,firstName,trailName,journeyMemories]);

  // Show the current exchange while the normal verified append settles.
  const onObserved = (turn: CreatureObserverMemoryTurn) => {
    if (turn.creatureText.endsWith(nameQuestion)) {
      trailName?.invited(asset.id);
      // A spoken invitation needs an arbitrary name next. Use the same
      // single acoustic worker while the question plays, never during browsing.
      if (trailName && field && field.volume > 0 && voiceEnabled && !quickVoice && !document.hidden) {
        prepareLocalNeuralVoice();
      }
    }
    setEphemeralTurn(turn);
    appendObservation(turn);
  };

  const completeFromLocalProofTwin = async (message: string, run: number, scene: TrailConversation, voiceStream: ReturnType<typeof beginCreatureVoiceStream> | null, prepared?:string) => {
    const reply = prepared ?? currentCreatureReply(brain, message, kaiMoment.uPulse, scene,ownerReceizId);
    if (!mounted.current || run !== voiceRun.current) return;
    const latestProofTime = Math.max(Date.parse(asset.proof.sealedAt), Date.parse(asset.manifest.capturedAt));
    const turn = createObservedCreatureTurn({
      brain,
      ownerActorId: ownerReceizId,
      message,
      reply,
      observedAt: new Date(Math.max(Date.now(), latestProofTime + 1)).toISOString(),
      clientUserMessageId: clientMessageId(),
      observer: "receiz-twin-local"
    });
    voiceStream?.pushText(reply);
    voiceStream?.finish();
    onObserved(turn);
    if (message === draft && liveDraft === null) setDraft("");
    setStreamingExchange(null);
    if (!voiceStream) finishSpeaking();
  };

  const submit = async (message = draft, handsFree=false) => {
    const normalized = message.replace(/\s+/g, " ").trim();
    if (!normalized || loading || disabled) return;
    const question=conversationTopic(normalized,brain,ownerReceizId);
    const journalNote=isTrailGuidance(question) ? null : selectJourneyMemory(journeyMemories,asset.id,normalized,playerPosition);
    setJournalRecollection(describeJourneyMemory(journalNote, playerPosition));
    const fieldContext = voiceEnabled ? field?.voiceContext() ?? undefined : undefined;
    if (voiceEnabled && !fieldContext) void unlockCreatureVoice().catch(() => false);
    setLoading(true);
    setError("");
    setStreamingExchange({ user: normalized, reply: "" });
    voiceRun.current += 1;
    const run = voiceRun.current;
    voicePlayback.current?.abort();
    const controller = new AbortController();
    voicePlayback.current = controller;
    const delivery = !voiceEnabled ? undefined : field
      ? trailDelivery(field.fatigue ?? brain.embodiment.condition.fatigue, field.volume, undefined, callProfile.seed)
      : creatureVoiceExpression(brain, creatureJourney(asset), normalized);
    const voiceStream = voiceEnabled
      ? beginCreatureVoiceStream(asset.id, brain.performance.neuralInterface, {
          uPulse: kaiMoment.uPulse,
          resonance: creatureVoiceResonance(asset),
          birthMomentMs: Date.parse(asset.manifest.capturedAt),
          quickVoice,
          neuralOnly: Boolean(field),
          conversation: Boolean(field),
          fieldContext,
          phrases: quickVoice ? undefined : fieldPhrases ? (field?.radioOpening ?? opening).take(fieldPhrases,controller.signal)
            : (phrases.current ??= createVoicePhraseCache()),
          performance: delivery,
          temperament: field ? companionTemperament(asset) ?? "" : brain.memory.innateSelf.temperament
        }, controller.signal, () => {
          if (mounted.current && run === voiceRun.current) finishSpeaking();
        }, () => {
          if (mounted.current && run === voiceRun.current) onSpeakingChange?.(true);
        })
      : null;
    // A private form of address stays outside the portable, signed transcript.
    const local = trailAddress(trailName,asset.id,firstName ?? "", normalized, performance.now() - lastAddress.current < 180000);
    setAddress(local ? {user:normalized,...local} : null);
    if (local) {
      lastAddress.current = performance.now();
      voiceStream?.pushText(local.words);
      if (local.direct) {
        voiceStream?.finish();
        if (message === draft && liveDraft === null) setDraft("");
        setStreamingExchange(null);
        setLoading(false);
        if (!voiceStream) finishSpeaking();
        if (handsFree) await voiceStream?.completed;
        return;
      }
    }
    const location = sensor?.location?.(asset.id,ownerReceizId);
    const scene = readScene(normalized,location);
    const prepared = thought.take(thoughtKey(normalized,scene,location));
    let committed = false;
    let receivedText = false;
    let spokenPrefix = "";
    let externalFailure = false;
    let attemptedLocal = false;
    let deadline: ReturnType<typeof setTimeout> | undefined;
    try {
      const recall=recalledCreatureSpeech(brain,normalized,ownerReceizId);
      if (recall) {
        attemptedLocal=true;
        await completeFromLocalProofTwin(normalized,run,scene,voiceStream,recall);
        return;
      }
      // Keep the explorer's journal on this device. It is a personal note,
      // never evidence for an event or a change in the creature's proof.
      if (isTrailGuidance(question)) {
        attemptedLocal=true;
        await completeFromLocalProofTwin(normalized,run,scene,voiceStream);
        return;
      }
      if (question==="visit" || question==="travel") {
        attemptedLocal=true;
        const sharedNote=question==="travel"
          ? (journalNote ? journeyScene(journalNote) : undefined)
          : sharedTrailNote(journeyMemories,asset.id,playerPosition,location);
        await completeFromLocalProofTwin(normalized,run,{...scene,sharedNote},voiceStream);
        return;
      }
      // Name invitations use the local brain. No nickname or invitation
      // preference leaves this device, even when remote speech is available.
      if (/\b(?:your name|what do i call you|who are you)\b/i.test(normalized) ||
          (scene.mayAskName && /^(?:hello|hi|hey|hiya)[.! ]*$/i.test(normalized))) {
        attemptedLocal=true;
        await completeFromLocalProofTwin(normalized,run,scene,voiceStream);
        return;
      }
      // Trail calls use the active companion immediately. Keep the Vault's
      // existing observer rejection and custody handling for online sends.
      const direct = field && directCreatureReply(brain,normalized,kaiMoment.uPulse,scene,ownerReceizId);
      if (direct) {
        attemptedLocal=true;
        await completeFromLocalProofTwin(normalized,run,scene,voiceStream,direct);
        return;
      }
      if (prepared && "speech" in prepared) {
        attemptedLocal=true;
        await completeFromLocalProofTwin(normalized,run,scene,voiceStream,prepared.speech);
        return;
      }
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        attemptedLocal=true;
        await completeFromLocalProofTwin(normalized, run, scene, voiceStream);
        return;
      }
      observerRequest.current?.abort();
      const request = new AbortController();
      observerRequest.current = request;
      // Bound the wait for the reply even if the transport stalls mid-stream.
      // A cancelled call must never submit a second turn on the local path.
      deadline = setTimeout(()=>{
        if (!committed && run===voiceRun.current) {
          externalFailure=true;
          request.abort();
        }
      },field ? 800 : 1200);
      const response = await fetch(CREATURE_OBSERVER_ROUTE, {
        signal: request.signal,
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          card: asset,
          ...(cardAdmission ? { cardAdmission } : {}),
          message: normalized,
          fieldLine:scene.fieldLine, conditions:scene.conditions, observations:scene.observations,
          clientUserMessageId: clientMessageId(),
          kai: {
            uPulse: kaiMoment.uPulse,
            authority: kaiMoment.authority,
            playerPosition
          }
        })
      }).catch((cause: unknown) => {
        // Some network bridges reject with a plain Error. This is still a
        // transport failure, independent of the length of the player's words.
        externalFailure = true;
        throw cause;
      });
      if (!response.ok) {
        externalFailure=response.status>=500 || response.status===429 || response.status===413 || response.status===408;
        const failure = await response.json().catch(() => null) as ObserverResponse | null;
        throw new Error(failure?.error || "creature_observer_unavailable");
      }
      let result: ObserverResponse | null = null;
      externalFailure=true;
      for await (const event of observerEvents(response)) {
        if (!mounted.current || run !== voiceRun.current) return;
        if (event.type === "reply_delta" && event.delta) {
          setStreamingExchange((current) => current ? { ...current, reply: current.reply + event.delta } : current);
          receivedText ||= !!event.delta.trim();
          spokenPrefix += event.delta;
          voiceStream?.pushText(event.delta);
        } else if (event.type === "reply_reset" && typeof (event as { text?: unknown }).text === "string") {
          const text = (event as { text: string }).text;
          setStreamingExchange((current) => current ? { ...current, reply: text } : current);
          receivedText = !!text.trim();
          if (text.startsWith(spokenPrefix)) {
            voiceStream?.pushText(text.slice(spokenPrefix.length));
            spokenPrefix = text;
          }
        } else if (event.type === "audio_chunk") voiceStream?.pushAudio(event);
        else if (event.type === "reply_done") {
          result = event;
          if (result.ok === true && result.turn) {
            // Proof memory commits at the reply boundary. It never waits for
            // stream closure or optional performance enrichment.
            committed = true;
            const finalText = result.turn.creatureText;
            if (finalText.startsWith(spokenPrefix)) voiceStream?.pushText(finalText.slice(spokenPrefix.length));
            voiceStream?.finish();
            onObserved(result.turn);
            if (message === draft && liveDraft === null) setDraft("");
            setStreamingExchange(null);
            // V124 memory/audio enrichment may continue on the same stream,
            // but the proof reply is complete and the player can speak again.
            setLoading(false);
            break;
          }
        }
        else if (event.type === "error") {
          throw new Error(event.error || "creature_observer_unavailable");
        }
      }
      if (result?.ok !== true || !result.turn) throw new Error(result?.error || "creature_observer_reply_missing");
      if (voiceStream) void voiceStream.completed.then((played) => {
        if (!played && mounted.current && run === voiceRun.current && !controller.signal.aborted) finishSpeaking();
      });
      else finishSpeaking();
    } catch (cause) {
      // A late transport error after reply_done cannot mint another local turn.
      if (committed || !mounted.current || run !== voiceRun.current) return;
      const code = cause instanceof Error ? cause.message : "creature_observer_unavailable";
      const invalidSource = ["creature_observer_owner_mismatch","creature_observer_card_invalid",
        "creature_observer_brain_mismatch","creature_observer_request_invalid","creature_observer_kai_invalid"].includes(code);
      // If the line arrived but the stream ended before the signed turn,
      // finish that line once. No invented turn and no second speaker.
      if (receivedText && !invalidSource) {
        voiceStream?.finish();
        if (!voiceStream) finishSpeaking();
        return;
      }
      const proofTwinCanRecover = !invalidSource && (attemptedLocal || externalFailure
        || code === "creature_observer_reply_missing"
        || code === "creature_observer_novel_reply_unavailable"
        || code === "creature_observer_unavailable"
        || code === "creature_observer_intelligence_unavailable"
        || code === "creature_observer_timeout"
        || code === "receiz_authority_required"
        || code === "receiz_profile_required"
        || code === "receiz_identity_key_required"
        || cause instanceof TypeError || cause instanceof SyntaxError || (cause instanceof Error && cause.name==="AbortError"));
      if (proofTwinCanRecover && !attemptedLocal) {
        try {
          await completeFromLocalProofTwin(normalized, run, scene, voiceStream);
          return;
        } catch {
          // No text was sent before local turn validation. A private
          // acknowledgement is not an observation or a new memory.
        }
      }
      if (mounted.current && run===voiceRun.current && !invalidSource && proofTwinCanRecover) {
        const response=creatureListeningCue(brain,normalized,scene);
        setStreamingExchange({user:normalized,reply:response});
        voiceStream?.pushText(response);
        voiceStream?.finish();
        if (!voiceStream) finishSpeaking();
        return;
      }
      voiceStream?.abort();
      finishSpeaking();
      setStreamingExchange(null);
      setError(observerError(code));
    } finally {
      if (deadline !== undefined) clearTimeout(deadline);
      if (handsFree) await voiceStream?.completed;
      if (mounted.current && run === voiceRun.current) setLoading(false);
    }
  };

  const transmission=field?.transmission;
  const sendNow=useRef(submit);
  const closeRadio=useRef(field?.close);
  useEffect(()=>{sendNow.current=submit;closeRadio.current=field?.close;});
  useEffect(()=>{
    if (!transmission) return;
    let cancelled=false;
    let timer=window.setTimeout(()=>{
      const sent=sendNow.current(transmission,true);
      setAnswered(true);
      void sent.finally(()=>{
        if (!cancelled) timer=window.setTimeout(()=>closeRadio.current?.(),3000);
      });
    },0);
    return ()=>{cancelled=true;window.clearTimeout(timer);};
  },[transmission]);

  if (field) {
    const last = transcript.at(-1);
    const exchange = streamingExchange ? {user:streamingExchange.user,reply:(address?.words ?? "")+streamingExchange.reply}
      : address?.direct ? {user:address.user,reply:address.words}
      : last ? {user:last.userText,reply:(address?.user===last.userText ? address.words : "")+last.creatureText} : undefined;
    if (transmission) return <output className={talkStyles.transmission}>{error ||
      (exchange?.user===transmission && exchange.reply) || transmission}</output>;
    const currentQuote = answered ? undefined : field.quote;
    const showingLast = !currentQuote && !streamingExchange && !address?.direct && !pending && !!last;
    return <WildsTrailTalk history={sealed} olderCount={sealed.length - Number(showingLast)}
      setCallCoversWorld={field.setCallCoversWorld} mini={field.mini} resize={field.resize} portrait={field.portrait} callPreview={(words,listening,settled)=>{
      settledDraft.current=settled ? words : null;
      if (settled && words===liveDraft) pendingPreview.current?.();
      setLiveDraft(listening ? "" : words || null);
    }} callTurn={async words=>{
      const done=submit(words,true);
      setAnswered(true);
      await done;
    }} hangUp={()=>{
      setCalling(false);
      callGeneration.current++;
      observerRequest.current?.abort();
      voiceRun.current++;
      interrupt();
      setLoading(false);
      setStreamingExchange(null);
      setError("");
      setLiveDraft(null);
    }} asset={asset} draft={draft} edit={setDraft} send={()=>{
      void submit();
      setAnswered(true);
    }} close={field.mini ? field.finishMini : field.close} busy={loading || disabled} error={error} journal={journalRecollection}
      voice={voiceEnabled} interrupt={interrupt} prepare={calling=>{
        prepareSpokenReply();
        if (calling && field.volume > 0 && !disabled && !quickVoice) {
          const generation=++callGeneration.current;
          void prepareInstalledCallVoice(()=>mounted.current && generation===callGeneration.current);
          setCalling(true);
        }
      }}
      toggleVoice={field.volume>0 ? ()=>{ if (voiceEnabled) interrupt(); setVoiceEnabled(!voiceOn); } : undefined}
      exchange={exchange} quote={currentQuote}/>;
  }

  const suggestions = ["How are you feeling?", "What do you remember about us?", "What should we explore next?"];

  return (
    <section className="wilds-creature-consciousness" aria-label={`Talk with ${asset.manifest.name}`}>
      <header>
        <div>
          <span><i aria-hidden="true" /> Live creature Twin</span>
          <strong>{asset.manifest.name}&apos;s brain</strong>
          <small>Innate self · capture bond · {brain.memory.eventLedger.length} proof event{brain.memory.eventLedger.length === 1 ? "" : "s"}</small>
        </div>
        <button
          aria-label={`${voiceEnabled ? "Turn off" : "Turn on"} creature voice`}
          aria-pressed={voiceEnabled}
          className="wilds-creature-voice-toggle"
          onClick={() => {
            const next = !voiceEnabled;
            setVoiceEnabled(next);
            if (!next) phrases.current = null;
            if (!next) {
              voicePlayback.current?.abort();
              cancelCreatureVoice();
              emitCreatureMouthMotion(asset.id, 0);
              finishSpeaking();
            }
          }}
          type="button"
        >{voiceEnabled ? "Voice on" : "Voice off"}</button>
      </header>

      {voiceEnabled && <label className="wilds-creature-quick-voice">
        <input type="checkbox" checked={quickVoice} onChange={event => setQuickVoice(event.currentTarget.checked)} />
        <span>Quick voice <small>Faster replies with a simpler sound</small></span>
      </label>}
      {journalRecollection ? <aside className="wilds-creature-journal" aria-label="Explorer journal recollection" aria-live="polite"><strong>Shared journey</strong><p>{journalRecollection}</p><small>Explorer notes carried in your Identity Seal; separate from verified creature memory.</small></aside> : null}

      <div className="wilds-creature-transcript" aria-live="polite">
        {transcript.length ? transcript.slice(-6).map((turn) => (
          <div className="wilds-creature-exchange" key={turn.digest}>
            <p className="from-owner"><span>You</span>{turn.userText}</p>
            <p className="from-creature"><span>{asset.manifest.name}</span>{!streamingExchange && address && !address.direct && turn === transcript.at(-1) && address.user === turn.userText ? address.words : ""}{turn.creatureText}</p>
          </div>
        )) : (
          <div className="wilds-creature-awakening">
            <span aria-hidden="true">◉</span>
            <p><strong>{asset.manifest.name} is listening.</strong> Its real stats, lineage, condition, personality, and lived proof history are loaded as its brain.</p>
          </div>
        )}
        {address?.direct && <div className="wilds-creature-exchange">
          <p className="from-owner"><span>You</span>{address.user}</p>
          <p className="from-creature"><span>{asset.manifest.name}</span>{address.words}</p>
        </div>}
        {streamingExchange ? <div className="wilds-creature-exchange" aria-live="polite">
          <p className="from-owner"><span>You</span>{streamingExchange.user}</p>
          <p className="from-creature"><span>{asset.manifest.name}</span>{address?.words}{streamingExchange.reply || "…"}</p>
        </div> : null}
        {loading ? <p className="wilds-creature-thinking"><i /><i /><i /> {asset.manifest.name} is forming a memory…</p> : null}
      </div>

      {!transcript.length ? <div className="wilds-creature-prompts">{suggestions.map((suggestion) => (
        <button disabled={disabled || loading} key={suggestion} onPointerDown={prepareSpokenReply} onClick={() => { setDraft(suggestion); void submit(suggestion); }} type="button">{suggestion}</button>
      ))}</div> : null}

      <form onSubmit={(event) => {
        event.preventDefault();
        event.currentTarget.querySelector("textarea")?.blur();
        void submit();
      }}>
        <label htmlFor={`creature-chat-${asset.id}`}>Talk to {asset.manifest.name}</label>
        <div>
          <textarea
            disabled={disabled || loading}
            enterKeyHint="send"
            id={`creature-chat-${asset.id}`}
            maxLength={600}
            onChange={(event) => setDraft(event.target.value)}
            onFocus={prepareSpokenReply}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                event.currentTarget.blur();
                void submit();
              }
            }}
            placeholder={`Say something to ${asset.manifest.name}…`}
            rows={2}
            value={draft}
          />
          <button aria-label={`Send message to ${asset.manifest.name}`} disabled={disabled || loading || !draft.trim()} type="submit">
            <Icons.send aria-hidden="true" size={18} />
          </button>
        </div>
      </form>
      {disabled ? <p className="wilds-creature-observer-note">Memorial cards keep their complete mind, but retired creatures no longer answer.</p> : null}
      {error ? <p className="wilds-creature-observer-error" role="alert">{error}</p> : null}
      <footer>
        <span>Brain {brain.contextDigest.slice(7, 18)}</span>
        <span>Receiz Twin · proof-bound intelligence</span>
        <span>Unique proof voice · ready locally</span>
      </footer>
    </section>
  );
}

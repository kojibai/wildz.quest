"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import { projectWorldPoint } from "./wilds-world-frame";
import { createThought, localMind } from "./creature-mind-runtime";
import { Html } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { wildzStreamingVoiceProfile } from "@/lib/receiz/wildz-voice-lock";
import { localNeuralVoiceStarted } from "./local-neural-voice";
import { createFieldOpening, prepareFieldOpening, speakFieldLine, creatureVoiceBusy, createVoicePhraseCache } from "./creature-voice-playback";
import { trailDelivery } from "./creature-voice-expression";
import { creatureVoiceResonance, creatureVoiceSignature } from "./creature-voice-signature";
import { useWildsReadability } from "./WildsReadabilityContext";
import { creatureForm } from "./creature-catalog";
import type { TrailLight } from "./wilds-trail-light";
import type { TrailWeatherPose } from "./wilds-fauna-weather";
import { creatureCue, type CreatureCue } from "./wilds-creature-cue";
import { kaiCanopyDay, trailCalendar } from "./wilds-kai-season";
import { trailInterests, type TrailCharacter } from "./companion-presence";
import { projectWildsDiscoveryAccess } from "./wilds-discovery-story";
import type { PlayState } from "./game-state";
import type { PortableCardAsset } from "./portable-card";
import type { AdventureCardCondition } from "./adventure/card-condition";
import type { WildsWorldProjection } from "./wilds-world-state";
import type { WildsPresenceMotion } from "./wilds-presence-motion";
import { recentTrailContact, waterBesideContact } from "./wilds-trail-guidance";
import { projectWildsTraversalCapabilities } from "./wilds-traversal-capabilities";
import type { DiveSample } from "./wilds-dive";
import { createSummitVisit, type WildsJourneyInput } from "./wilds-journey";
import type { WildsVerticalTraversalState } from "./wilds-vertical-traversal";
import { wildsSummitAt, type WildsSiteRuntimeProjection } from "./wilds-site-runtime";
import { nearbyWildsEcologySites } from "./wilds-nearby-ecology";
import { isDiscoveryPhase } from "./encounter-state";
import { projectWildsDiscoveryHint } from "./wilds-discovery-hint";
import { recentTrailStory } from "./creature-continuity";
import { createWildsKaiWeatherSample, trailConditions, type TrailSensor, wildsEcologyLoad, writeWildsKaiWeather } from "./wilds-kai-wind";
import { queryWildsObstacles, type WildsObstacleIndex } from "./wilds-terrain-obstacles";
import { writeWildsWeatherExposure } from "./wilds-weather-exposure";
import { type createWorkReply, type createBondResponse, type createFieldSession, createFieldAttention, createFieldTrails, noticeField, type FieldObservation, type FieldReaction } from "./wilds-field-reaction";
import { wildsFieldForScene } from "./use-wilds-foliage-breeze";
import styles from "./WildsFieldCompanion.module.css";

export type FieldInput = {
  sensor?: TrailSensor;
  phrases?: ReturnType<typeof createVoicePhraseCache>;
  session?: ReturnType<typeof createFieldSession>;
  workReply?: ReturnType<typeof createWorkReply>;
  bondResponse?: ReturnType<typeof createBondResponse>;
  dive?: DiveSample;
  talking?:boolean;
  onCall?:import("./call-pose").CallPose;
  onCaption?:(assetId:string,text:string,until:number)=>void;
  feet?: RefObject<WildsVerticalTraversalState>;
  remember?: (note: WildsJourneyInput) => void;
  fire?:TrailLight["fire"]; hand?:TrailLight["hand"]; activeLight?:boolean;
  packFriend?:FieldObservation["packFriend"]; meetDistance?:number; illuminate?:()=>void;
  destination?: import("./wilds-world-frame").WorldPoint | null;
  track?: (destination: NonNullable<FieldReaction["route"]>) => void;
  owner: string; enabled: boolean; firstName: string; volume: number; voiceContext: () => AudioContext | null;
  memories: FieldObservation["shared"]; capabilities: FieldObservation["capabilities"]; home?: FieldObservation["home"];
};
export const FieldContext = createContext<FieldInput | undefined>(undefined);
export type FieldExpression = {
  call?: import('./call-expression').CallExpression;
  listening?: ReturnType<typeof import('./call-expression').createListeningPose>;
  weather?: TrailWeatherPose;
  recognition?:number;
  cue?:CreatureCue;
  audioEndedAt?:number;
  settle?:number; mouth: number; start: number; end: number; tone?: FieldReaction["tone"]; target?: FieldReaction["target"];
};

function createFieldVisit() {
  return { observe:createSummitVisit(), next:0, current:undefined as FieldObservation["summit"] };
}

// The actor, its private speech and directional attention all read this one
// short-lived performance. No writes to the shared world or creature history.
export function WildsFieldCompanion({asset, condition, actor, motion, world, state, presence, travel, runtime,
  terrainY, cover, uPulse, blocked, label, accent, hideLabel, character}: {
  character?: TrailCharacter; asset?: PortableCardAsset; condition?: AdventureCardCondition; actor: RefObject<THREE.Group | null>;
  motion: FieldExpression; world?: WildsWorldProjection | null; state: PlayState; presence?: WildsPresenceMotion;
  travel: FieldObservation["travel"]; runtime: WildsSiteRuntimeProjection; terrainY: number;
  cover?: WildsObstacleIndex; uPulse:number; blocked:boolean; label:string; accent:string; hideLabel:boolean;
}) {
  const field = useContext(FieldContext);
  const {darkness}=useWildsReadability();
  const closeFire=field?.fire && Math.abs(field.fire.y-terrainY)<1.5 &&
    Math.hypot(field.fire.x-state.player.x,field.fire.z-state.player.z)<4 ? field.fire : undefined;
  const offerLight=activeLightOffer();
  function activeLightOffer(){
    return darkness>.46 && !field?.hand && !field?.activeLight && !closeFire &&
      travel==="ground" && !blocked && field?.enabled ? field.illuminate : undefined;
  }
  const session = field?.session;
  const memory = useMemo(createFieldAttention, [field?.owner, asset?.id]);
  const [caption,setLine] = useState<{memory: typeof memory; reaction: FieldReaction} | null>(null);
  const line = caption?.memory === memory ? caption.reaction : null;
  useEffect(() => {
    if (session && asset?.id) return session(asset.id, memory);
  }, [memory, session, asset?.id]);
  const admitted = !!condition;
  const speaker = useMemo(() => asset && admitted ? wildzStreamingVoiceProfile(creatureVoiceSignature(asset)) : null,
    [asset, admitted]);
  // Scope the same bounded raw phrase reuse as chat to this active leader.
  // Changing the leader, owner or private form of address drops it.
  const localPhrases = useMemo(createVoicePhraseCache, [memory, field?.firstName, field?.phrases]);
  const phrases = field?.phrases ?? localPhrases;
  const temperament = character?.temperament ?? "";
  const shared = useMemo(() => field?.memories.filter(m => m.companionId === asset?.id) ?? [], [field?.memories,asset?.id]);
  const interests = useMemo(() => asset && admitted && field?.owner ? trailInterests(asset,field.owner,shared) : undefined,
    [asset, admitted, field?.owner, shared]);
  const day = kaiCanopyDay(uPulse);
  const calendar = useMemo(() => trailCalendar(day), [day]);
  const story = useMemo(() => asset && admitted && field?.owner ? recentTrailStory(asset, field.owner) : undefined,
    [asset, admitted, field?.owner]);
  const trails = useMemo(() => createFieldTrails(runtime.sites), [runtime.sites]);
  const known = useMemo(() => new Set(state.explorationAtlas.siteKeys), [state.explorationAtlas.siteKeys]);
  const fallbackWeather = useMemo(createWildsKaiWeatherSample, []);
  const scene = useThree(store => store.scene);
  const sense = useMemo(() => (onSubmit = false) => {
    const { x, z } = state.player;
    // Opening Talk can pause the canvas. Sample the actual submit pulse in
    // that case, leaving the rendered sample and animation clock untouched.
    const sample = wildsFieldForScene(scene);
    const weather = !sample || (onSubmit && sample.visualPulse < uPulse) ? fallbackWeather : sample.weather;
    if (weather === fallbackWeather) writeWildsKaiWeather(weather,uPulse,x,z,terrainY);
    const roof = travel === "ground" && (weather.snow || weather.precipitation > .22) && cover &&
      writeWildsWeatherExposure({rain:0,wind:1,sheltered:false},weather,{x,y:terrainY,z},
        queryWildsObstacles(cover,{minX:x-1,maxX:x+1,minZ:z-1,maxZ:z+1})).sheltered;
    return { weather, conditions: trailConditions(weather, !!roof) };
  }, [scene, state.player, fallbackWeather, uPulse, terrainY, cover, travel]);
  // Talk may open before the first caption. Sample on submit, with no
  // subscription to frame changes and no cached weather after a leader swap.
  const sensor = field?.sensor;
  const feet = field?.feet;
  const owner = field?.owner;
  const outside = state.siteSpace.spaceId === "wildz.space.outer.v1";
  useLayoutEffect(() => {
    if (!sensor || !asset || !owner || !outside || !admitted) return;
    const read: NonNullable<TrailSensor["current"]> = (id, explorer) =>
      id !== asset.id || explorer !== owner ? undefined : travel === "swim" ? "underwater" : sense(true).conditions;
    sensor.current = read;
    sensor.location=(id,explorer)=>{
      if (id!==asset.id || explorer!==owner) return;
      if (travel==="swim") return "underwater";
      if (travel==="air") return "in flight";
      if (feet && wildsSummitAt(runtime,state.siteSpace.spaceId,state.player,feet.current)) return "mountain summit";
      return "on land";
    };
    return () => { if (sensor.current === read) {sensor.current = null; delete sensor.location;} };
  }, [sensor, asset, owner, outside, admitted, travel, sense, feet, runtime, state.siteSpace.spaceId,state.player]);
  const visit = useMemo(createFieldVisit, [memory]);
  const next = useRef(0);
  const lineTravel = useRef(travel);
  const voice = useRef<AbortController | null>(null);
  const anchor = useRef<HTMLDivElement>(null);
  const vector = useMemo(() => new THREE.Vector3(), []);
  const active = !!(field?.enabled && !blocked && condition && !condition.retiredAt && condition.life !== "dead" &&
    asset && speaker && state.siteSpace.spaceId === "wildz.space.outer.v1" &&
    isDiscoveryPhase(state.encounter.phase));
  const volume = field?.volume ?? 0;
  const nextPreview = useRef(0);
  // A progress append replaces the card, not the speaker. Invalidate
  // speculative decisions on a new proof without aborting delivered audio.
  const thought = useMemo(createThought,[memory,field?.firstName]);
  useEffect(() => { thought.clear(); }, [thought,asset]);
  const pendingBond = useRef<{moment:number; until:number} | undefined>(undefined);
  useLayoutEffect(() => {
    next.current = nextPreview.current = 0;
    pendingBond.current = undefined;
    return () => {
      voice.current?.abort();
      voice.current = null;
    };
  }, [memory]);
  const response = field?.bondResponse;
  const id = asset?.id;
  const cooldown = id ? state.bondCooldowns[id] : undefined;
  useLayoutEffect(() => {
    if (!id || !response) return;
    const bond = response.claim(id, cooldown, performance.now());
    if (bond) {
      pendingBond.current = bond;
      next.current = 0;
    }
  }, [response, id, cooldown]);
  const opening = useMemo(() => createFieldOpening(phrases, field?.firstName ?? ""), [phrases, field?.firstName]);
  useEffect(()=>()=>opening.clear(),[opening,volume,temperament]);

  useEffect(() => {
    const clear = () => {
      if (document.hidden) pendingBond.current = undefined;
      thought.clear();
      opening.clear();
      voice.current?.abort();
      motion.mouth = motion.end = 0;
      motion.target = undefined;
      setLine(null);
    };
    if (!active) { clear(); return; }
    const hide = () => { if (document.hidden) clear(); };
    document.addEventListener("visibilitychange",hide);
    return () => {
      document.removeEventListener("visibilitychange",hide);
      thought.clear();
      opening.clear();
      voice.current?.abort();
      motion.mouth = motion.end = 0;
      motion.target = undefined;
    };
  }, [active,motion,opening,thought]);
  useEffect(() => { voice.current?.abort(); }, [volume]);
  useEffect(()=>{
    if (!field?.talking || !asset?.id) return;
    const animate=(event:Event)=>{
      const detail=(event as CustomEvent<{assetId:string;openness:number}>).detail;
      if (detail?.assetId!==asset.id) return;
      const now=performance.now();
      if (motion.end<now) { motion.start=now; motion.cue=undefined; motion.recognition=0; motion.tone="soft"; }
      motion.mouth=detail.openness;
      motion.end=now+180;
    };
    window.addEventListener("wildz-creature-mouth",animate);
    return ()=>{window.removeEventListener("wildz-creature-mouth",animate);motion.mouth=motion.end=0;};
  },[field?.talking,asset?.id,motion]);
  useFrame(({camera},delta) => {
    const settle=active && closeFire && travel==="ground" ? 1 : 0;
    if(settle || motion.settle) {
      motion.settle=THREE.MathUtils.damp(motion.settle??0,settle,settle?1.8:6,Math.min(delta,.1));
      if(!settle && motion.settle<.001) motion.settle=0;
    }
    if (!active || !field || !asset || !condition || !speaker || document.hidden) return;
    const now = performance.now();
    const sleeping = state.playerBreaths?.mode === "sleep";
    const contact=travel!=="air" && recentTrailContact(state.player,asset.id,uPulse);
    const lesson=contact && ("guide:"+(travel==="swim"?"wall":contact.kind));
    const needsHelp=lesson && now-(memory.spoken.get(lesson) ?? -Infinity)>=240000;
    if (field.feet && field.remember && now >= visit.next) {
      visit.next = now + 300;
      const follower = actor.current;
      const id = travel === "ground" && follower?.visible
        ? wildsSummitAt(runtime,state.siteSpace.spaceId,state.player,field.feet.current) : undefined;
      visit.current = visit.observe(id,follower?.position,sleeping,shared,(kind,subjectId) => {
        field.remember?.({ kind,subjectId,companionId:asset.id,companionName:asset.manifest.name,
          position:state.player,label:kind==="summit" ? "Reached the summit together" : "Fell asleep above the trails" });
      });
    }
    if (sleeping && !line) { thought.clear(); return; }
    // An acknowledged Bond may use the first breath after a spoken line.
    // Never shorten silent reading time or guess the end of a playing clip.
    if (pendingBond.current && line && motion.audioEndedAt !== undefined) {
      motion.end = Math.min(motion.end, motion.audioEndedAt + 90);
    }
    // A tap can unlock audio between observations. Start the visible line
    // on that frame without increasing the frequency of scene decisions.
    if (now < next.current && (line || !field.workReply?.pending()) && !(needsHelp && next.current-now>300) && (!line || (lineTravel.current === travel && now < motion.end))) {
      if (!line || voice.current || volume <= 0 || !field.voiceContext()) return;
    }
    next.current = now + 300;
    const group = actor.current;
    const close = group?.visible && group.position.lengthSq() < 81;
    if (line) {
      if (sleeping || !close || lineTravel.current !== travel || (line.offerLight && !offerLight) || (line.key==="campfire" && !closeFire) || now >= motion.end || motion.end <= 0) {
        opening.clear();
        voice.current?.abort();
        voice.current = null;
        motion.end = motion.mouth = 0;
        motion.target = undefined;
        if (pendingBond.current) next.current = now;
        setLine(null);
      } else if (!voice.current && volume > 0) {
        // Sound can unlock after the greeting appeared on a cold PWA open.
        const context = field.voiceContext();
        if (!context) return;
        const controller = new AbortController();
        voice.current = controller;
        speakFieldLine(asset.id, speaker, line.text, {
          uPulse, resonance: creatureVoiceResonance(asset), birthMomentMs: Date.parse(asset.manifest.capturedAt), fieldContext: context, temperament, phrases,
          fieldPosition: out => {
            const follower = actor.current;
            if (!follower) return;
            // Use the already rendered camera and follower transforms.
            vector.setFromMatrixPosition(follower.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
            out.pan = .55 * vector.x / Math.max(1, Math.hypot(vector.x, vector.z));
            out.distance = follower.position.length();
          },
          onMouth: amount => { motion.mouth = Math.min(1, amount / Math.max(.15, volume)); },
          performance: trailDelivery(condition.fatigue, volume, line.tone, speaker.seed)
        }, controller.signal, motion, opening);
      }
      return;
    }
    if (!close || creatureVoiceBusy()) { thought.clear(); opening.clear(); return; }
    const bond = pendingBond.current;
    pendingBond.current = undefined;
    const bondMoment = bond && now < bond.until ? bond.moment : undefined;
    const work = bondMoment === undefined ? field.workReply?.take(asset.id, now, memory) : undefined;
    if (!work && bondMoment === undefined && !needsHelp && now < memory.next - 15000) {
      next.current = memory.next - 15000;
      return;
    }
    const player = state.player;
    const {x,z} = player;
    const source=needsHelp && projectWildsTraversalCapabilities(asset,condition).source;
    const barrier=contact && source ? {
      kind:contact.kind, potential:contact.kind==="swim"?source.aquatic:source.climbing,
      water:travel==="swim"
        ? waterBesideContact(player,contact,runtime,state.siteSpace.spaceId,state.siteSpace.position.y) : undefined
    } : undefined;
    const hint = projectWildsDiscoveryHint(state.encounter);
    const attention = presence?.attention;
    const animal = travel === "ground" && attention?.animalId && attention.spaceId === state.siteSpace.spaceId
      && now >= attention.atMs && now-attention.atMs < 1100 && Math.abs(terrainY-attention.y) < 3
      && Math.hypot(x-attention.x,z-attention.z) <= 8 ? {id:attention.animalId,x:attention.x,z:attention.z,species:attention.species} : undefined;
    const { weather, conditions } = sense();
    const observation: FieldObservation = {
      interests, calendar, exposure:wildsEcologyLoad(weather), freezing:weather.snow,
      player, firstName:field.firstName, seed:speaker.seed, quiet:character?.quiet ?? false, companion:character, tracking:!field.track,
      fatigue:condition.fatigue, injuries:character?.injuries ?? condition.injuries.length, stage:asset.manifest.stage,
      thermal: conditions === "frost" || conditions === "heat" ? conditions : undefined,
      weather: conditions === "snowstorm" ? "storm" : conditions === "frost" || conditions === "heat" ? "dry" : conditions,
      learning:state.inventory.length===1 && !state.completedMissionIds.length && !state.capturedHotspotIds.length && state.siteSpace.spaceId==="wildz.space.outer.v1",
      signal:hint ? {key:hint.medium,medium:hint.medium,point:hint.point} : undefined,
      fire:closeFire,torch:field.hand==="torch",canIlluminate:!!offerLight,
      packFriend:field.packFriend,meetDistance:field.meetDistance,element:creatureForm(asset.manifest.formId)?.element,
      travel, barrier, summit:visit.current, dive: travel === "swim" ? field.dive : undefined, animal, home:field.home, shared, returning:shared.length>0,
      nearby:travel === "swim" ? [] : nearbyWildsEcologySites(world?.ecologySites,player).map(item=>item.site),
      story, trails, visited:known, capabilities:field.capabilities
    };
    const reaction = work ?? noticeField(memory,observation,now,bondMoment);
    const mind = localMind();
    const mindKey = (r:FieldReaction) => JSON.stringify([r.key,r.tone,r.named,day,travel,conditions,
      animal?.id,visit.current?.id,!!closeFire,condition.injuries.length,character?.tired]);
    const addressed = (r:FieldReaction,words:string)=>r.named
      ? words.replace(/([.!?])$/,end=>", "+field.firstName+end) : words;
    if (!reaction) {
      // Look ahead during the normal pause, at most once a second until a
      // candidate exists. Never advance the actual observation or cooldown.
      // Round the preview forward so a fractional clock cannot put
      // the copied observation just inside the 1200 ms quiet period.
      const eligible = Math.ceil(Math.max(memory.next,memory.metAt+1200));
      if (now < eligible && eligible-now <= 8000 && now >= nextPreview.current &&
          (mind || (!opening.primed() && volume > 0))) {
        const unlocked = volume > 0 && field.voiceContext()?.state === "running";
        if (!mind && !unlocked && (!field.firstName || memory.greeted || now >= memory.metAt + 1200 || !localNeuralVoiceStarted())) return;
        nextPreview.current = now + 1000;
        const preview = noticeField({...memory,spoken:new Map(memory.spoken)},observation,eligible);
        if (!preview) return;
        const warm = (text:string) => {
          if (volume <= 0 || (!unlocked && !opening.addressedBase(text))) return;
          prepareFieldOpening(opening,asset.id,speaker,temperament,text,phrases,
            () => field.voiceContext()?.state === "running", eligible - performance.now());
        };
        // Protect urgent signals, wayfinding and offers. A speculative
        // thought never advances the encounter or changes the speaking slot.
        if (mind && !preview.route && !preview.offerLight && preview.tone !== "alert" && eligible-now>500) {
          const focus = preview.key.split(":")[0]!;
          thought.prepare(mind,mindKey(preview),{
            asset,owner:field.owner,kai:{uPulse,authority:"local",playerPosition:{x,z}},
            scene:{conditions:travel==="swim"?"underwater":conditions},
            attention:{travel,focus,summit:!!visit.current,animal:animal?.species,fire:!!closeFire,last:memory.last},
            message:[focus,travel,conditions,animal?.species].filter(Boolean).join(" ")
          },eligible-now,decision=>{ if ("speech" in decision) warm(addressed(preview,decision.speech)); });
        }
        if (!opening.primed()) warm(preview.text);
      }
      return;
    }
    const decision = thought.take(mindKey(reaction));
    if (!work && decision && bondMoment === undefined && !reaction.route && !reaction.offerLight && reaction.tone !== "alert") {
      if ("quiet" in decision) { opening.clear(); return; }
      memory.last = decision.speech;
      reaction.text = addressed(reaction,decision.speech);
    }
    voice.current = null;
    lineTravel.current = travel;
    motion.audioEndedAt = undefined;
    motion.start = now;
    motion.cue = !work && travel==="ground" && !sleeping && !character?.tired
      ? creatureCue(reaction.key,reaction.tone,uPulse,now) : undefined;
    motion.end = now + Math.max(3500, 1500 + reaction.text.length * 67);
    // A remembered place gets a glance back and a small nod. A new
    // discovery keeps its original celebratory pose and pointing time.
    motion.recognition = reaction.key==="bond" ? 1 : reaction.tone==="soft" && reaction.key.startsWith("place:")
      ? .45 + .55*(character?.confidence ?? 0) : 0;
    motion.tone = reaction.tone;
    motion.target = reaction.target;
    // The local name inserted for delivery stays private.
    field.onCaption?.(asset.id,memory.last,motion.end+12000);
    setLine({memory, reaction});
    // The next frame can pick up a freshly unlocked game context.
    next.current = now;
  });

  // The caption lives in a separate DOM root. Retire its actions on the
  // same frame as a companion swap, even before that root unmounts.
  useLayoutEffect(() => {
    if (anchor.current) anchor.current.hidden = true;
  }, [memory]);
  if (hideLabel || !line || !active) return null;
  const speechWidth = line.text.length > 58 ? 202 : line.text.length > 28 ? 182 : 164;
  const route = line.route;
  const offer = route && field?.track && !known.has(route.companionSite);
  return <Html position={[0,1.86,0]} zIndexRange={[18,12]} style={{pointerEvents:"none"}}
    calculatePosition={(node,camera,size)=>{
      vector.setFromMatrixPosition(node.matrixWorld).project(camera);
      const x = (vector.x+1)*size.width/2;
      const y = (1-vector.y)*size.height/2;
      const wide = size.height <= 500 && size.width > size.height;
      const narrow = !wide && size.width <= 360;
      const half = Math.min(speechWidth/2,size.width*.28);
      // Leave space for the top instruments. In short landscapes the gap
      // between the two instrument clusters is the only clear sight line.
      const inset = wide ? Math.min(166, size.width/2 - half) : 9;
      // The swim camera projects the companion high behind the shutter.
      // Leave that button's column clear without reading layout per frame.
      const swimming = travel === "swim";
      const left = !swimming ? inset : size.height > size.width && size.width <= 640
        ? 62 : Math.min(224, size.width/2 - half);
      const center = THREE.MathUtils.clamp(x, half+left, size.width-half-inset);
      const tail = Math.round(THREE.MathUtils.clamp(x-center,17-half,half-17))+"px";
      const style = anchor.current?.style;
      if (style && style.getPropertyValue("--tail")!==tail) style.setProperty("--tail",tail);
      // A follower below the camera can project into the joystick, toast or
      // action cluster. Keep the whole bubble above those tap targets.
      const top = narrow ? 237 : size.width < 641 ? 254 : 106;
      const ceiling = swimming ? Math.max(narrow ? 216 : top, Math.min(size.height * .32, size.width < 641 ? 300 : 270)) : top;
      const bottom = Math.max(ceiling,size.height - (size.width < 641 ? 224 : 194));
      return [center, wide ? 153 : THREE.MathUtils.clamp(y,ceiling,bottom)];
    }}>
    <div key={id} ref={anchor} style={{"--accent": accent, "--speech-width": speechWidth+"px"} as CSSProperties} className={styles.balloon} data-swimming={travel === "swim" || undefined} role="status" data-tone={line.tone}>
      <strong>{label}{line.offerLight && offerLight && <button type="button" className={styles.track}
        aria-label={`Use Living Light with ${label}`} onPointerDown={event=>event.stopPropagation()}
        onClick={event=>{
          event.stopPropagation();
          if(!active || performance.now()>=motion.end) return;
          motion.end=motion.mouth=0;
          voice.current?.abort();
          setLine(null);
          offerLight();
        }}>Light up</button>}{offer && <button type="button" className={`${styles.track} ${styles.trailAction}`}
        aria-label={`Track ${route.label} with ${label}`}
        onPointerDown={event=>{
          event.stopPropagation();
          if (event.isPrimary && event.button === 0) event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onClick={event=>{
          event.stopPropagation();
          if (!active || !field.track || performance.now() >= motion.end) return;
          // The discovery search radius applies when offering a trail. A
          // moving player can cross that radius before lifting their thumb.
          // Revalidate the same entrance in the current admitted scene.
          const site = runtime.sites.find(item=>item.key===route.companionSite);
          const local = projectWorldPoint(route,state.player.origin);
          if (!site || !local || known.has(site.key) || Math.abs(site.entrance.x-local.x)>.000001 || Math.abs(site.entrance.z-local.z)>.000001 ||
              !projectWildsDiscoveryAccess(site,field.capabilities).ready) return;
          memory.suggestedSite = route.companionSite;
          field.track(route);
        }}>Track ↗</button>}</strong><span>{line.text}</span>
    </div>
  </Html>;
}

"use client";

import { memo, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { WildsCreatureActor } from "./WildsCreatureActor";
import { useWildsBattleActor, WildsBattleMotion, type WildsBattleActorMount } from "./WildsBattleMotion";
import { FieldContext, type FieldExpression } from "./WildsFieldCompanion";
import { creatureVoiceBusy, speakFieldLine } from "./creature-voice-playback";
import { creatureVoiceResonance, creatureVoiceSignature } from "./creature-voice-signature";
import { trailDelivery } from "./creature-voice-expression";
import { wildzStreamingVoiceProfile } from "@/lib/receiz/wildz-voice-lock";
import type { PortableCardAsset } from "./portable-card";
import { DUEL_OFFSET, duelReaction, projectFieldDuel, type FieldDuel } from "./wilds-duel";

function DuelActor({ fighter, mount, x, y, guarded, expression }: {
  fighter: ReturnType<typeof projectFieldDuel>["player"]; mount: WildsBattleActorMount;
  x: number; y: number; guarded: boolean; expression?: FieldExpression;
}) {
  const {look, form, actor} = fighter;
  const palette = look?.palette ?? form?.palette;
  const tint = x < 0 ? "#73efc3" : "#ffbc7d";
  return <group name={x < 0 ? "duel-companion" : "duel-rival"} position={[x,y,0]}
    rotation={[0,x < 0 ? 1.12 : -1.12,0]}>
    <group ref={mount.node}>
      <WildsCreatureActor grounded battleAnchors={mount} poseRef={mount.pose}
        familyId={form?.familyId ?? actor.id} formId={form?.id ?? actor.id} identityToken={look?.fingerprint}
        primary={palette?.primary ?? tint} secondary={look?.palette.secondary ?? palette?.primary ?? tint}
        accent={palette?.accent ?? tint} glow={palette?.glow ?? tint}
        face={look?.face} anatomy={look?.anatomy} morphology={look?.morphology} cadenceMs={look?.cadenceMs}
        fieldExpression={expression} injuryCount={Math.floor((1-actor.hpRatio)*4)}
        pose={actor.hpRatio <= .3 ? "weakened" : guarded ? "brace" : "curious"} />
    </group>
  </group>;
}

type Props = { stick?:import("./wilds-footwork").BattleStick; duel: FieldDuel; reducedMotion: boolean; suspended: boolean; onImpact?: () => void;
  place?: () => {yaw:number; leftY:number; rightY:number; offset?:number}; asset?: PortableCardAsset; uPulse?: number };

function useDuelSpeech(duel: FieldDuel, asset: PortableCardAsset | undefined, temperament: string, uPulse: number, suspended: boolean) {
  const field = useContext(FieldContext);
  const expression = useMemo<FieldExpression>(() => ({mouth:0, start:0, end:0}), []);
  const current = useRef({field, uPulse});
  useEffect(() => { current.current = {field, uPulse}; }, [field, uPulse]);
  const {battle, selfId} = duel;
  const card = battle.players[selfId]!.card;
  const line = duelReaction(battle, selfId);
  const text = line?.text, tone = line?.tone;
  const key = battle.transcript.at(-1)?.digest ?? battle.id;
  const volume = field?.volume ?? 0;
  const blocked = suspended || !!field?.talking || !!field?.onCall || !volume;
  const fatigue = Math.round(100*(1-battle.players[selfId]!.hp/battle.players[selfId]!.maxHp));
  useEffect(() => {
    if (blocked || !text || !tone || !asset || asset.id !== card.assetId || asset.proof.digest !== card.proofDigest ||
        document.hidden || creatureVoiceBusy()) return;
    const {field, uPulse} = current.current;
    const context = field?.voiceContext();
    if (!context) return;
    const controller = new AbortController();
    const start = performance.now();
    Object.assign(expression, {start, end:start + 3200, tone, mouth:0, audioEndedAt:undefined});
    const speaker=wildzStreamingVoiceProfile(creatureVoiceSignature(asset));
    speakFieldLine(asset.id, speaker, text, {
      fieldContext:context, uPulse, resonance:creatureVoiceResonance(asset), birthMomentMs:Date.parse(asset.manifest.capturedAt),
      temperament, phrases:field?.phrases, performance:trailDelivery(fatigue, volume, tone, speaker.seed),
      onMouth: amount => { if (!controller.signal.aborted) expression.mouth = Math.min(1, amount / Math.max(.15, volume)); }
    }, controller.signal, expression);
    return () => { controller.abort(); expression.mouth = expression.end = 0; };
  }, [asset, blocked, card.assetId, card.proofDigest, expression, fatigue, key, temperament, text, tone, volume]);
  return expression;
}

// Render inside the live field. CameraRig retains the player's orbit, which
// resumes on the first frame after the duel. No second canvas or game loop.
export const WildsFieldDuel = memo(function WildsFieldDuel({duel, stick, reducedMotion, suspended, onImpact, place, asset, uPulse = 0}: Props) {
  const [{yaw,leftY,rightY,offset=DUEL_OFFSET}] = useState(() => place?.() ?? {yaw:0,leftY:0,rightY:0,offset:DUEL_OFFSET});
  const player = useWildsBattleActor(), wild = useWildsBattleActor();
  const scene = useMemo(() => projectFieldDuel(duel, asset), [duel, asset]);
  const expression = useDuelSpeech(duel, asset, scene.player.form?.temperament ?? "", uPulse, suspended);
  const height = (leftY + rightY) * .5 + .58;
  useFrame(({camera, size}) => {
    if (suspended) return;
    const compact = size.height <= 520;
    const halfHeight = (compact ? 1.94 : 1.55) + Math.abs(leftY-rightY)*.5;
    const scale = Math.max((offset + .84) * camera.projectionMatrix.elements[0]!, halfHeight * camera.projectionMatrix.elements[5]!);
    const focus = height - (compact ? .16 : 0);
    camera.position.set(scale * Math.sin(yaw), focus + scale * .35, scale * Math.cos(yaw));
    camera.lookAt(0, focus, 0);
  }, -.21);
  return <>
    <group rotation={[0,yaw,0]}>
      <DuelActor fighter={scene.player} mount={player} x={-offset} y={leftY} expression={expression} guarded={scene.guards.player}/>
      <DuelActor fighter={scene.wild} mount={wild} x={offset} y={rightY} guarded={scene.guards.wild}/>
    </group>
    <WildsBattleMotion battle={scene.frame} player={player} wild={wild}
      playerFormId={scene.player.form?.id} wildFormId={scene.wild.form?.id}
      stick={stick} duel={scene} onDuelImpact={onImpact} reducedMotion={reducedMotion} suspended={suspended}/>
  </>;
}, (a,b) => a.duel.battle.id === b.duel.battle.id && a.duel.selfId === b.duel.selfId
  && a.duel.battle.transcript.at(-1)?.digest === b.duel.battle.transcript.at(-1)?.digest
  && a.duel.challenge?.challengerLook === b.duel.challenge?.challengerLook
  && a.duel.challenge?.opponentLook === b.duel.challenge?.opponentLook
  && a.stick === b.stick && a.asset === b.asset && a.reducedMotion === b.reducedMotion
  && a.suspended === b.suspended && a.onImpact === b.onImpact);

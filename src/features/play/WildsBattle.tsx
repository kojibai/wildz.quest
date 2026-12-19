"use client";

import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { creatureForm } from "./creature-catalog";
import type { BattleAction, BattleState } from "./battle-engine";
import type { PortableCardAsset } from "./portable-card";
import type { WildsLayeredEncounterProjection } from "./wilds-layered-encounters";
import { emptyWildsBattleFeedback, type WildsBattleFeedback } from "./wilds-battle-motion";
import { BattlePad, useBattleButtons } from "./BattlePad";
import { useFieldCombat } from "./use-field-combat";
import { createBattleStick, type BattleStick } from "./wilds-footwork";
import { BattleGlyph } from "./BattleGlyph";
import { wildsBattleMoveForForm, wildsBattleMoveName } from "./wilds-battle-moves";
import { readWildsBattle } from "./wilds-battle-reading";
import styles from "./WildsBattle.module.css";
import { WildsBattleSwitch } from "./WildsBattleSwitch";

export function WildsBattle({
  battle, stick: providedStick,
  feedback = emptyWildsBattleFeedback,
  motionActive = false,
  throwing = false,
  encounterPhase,
  encounterPlacement,
  inventory,
  onAction,
  onDismiss
}: {
  battle: BattleState; stick?:BattleStick;
  feedback?: WildsBattleFeedback;
  motionActive?: boolean;
  throwing?: boolean;
  encounterPhase: string;
  encounterPlacement?: WildsLayeredEncounterProjection;
  inventory: PortableCardAsset[];
  onAction: (action: BattleAction) => void;
  onDismiss: () => void;
}) {
  const stick = useMemo(()=>providedStick ?? createBattleStick(),[providedStick]);
  const buttons = useBattleButtons(stick);
  const dialogRef = useRef<HTMLElement | null>(null);
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;
  const playerAssetId = battle.player.id;
  const active = useMemo(() => inventory.find((asset) => asset.id === playerAssetId), [inventory, playerAssetId]);
  const form = active ? creatureForm(active.manifest.formId) : null;
  const reading = readWildsBattle(battle);
  const ended = battle.phase === "fled" || battle.phase === "defeated";
  const display = useSyncExternalStore(feedback.subscribe, feedback.getSnapshot, feedback.getSnapshot);
  const message = ended
    ? `${battle.transcript.length} contacts · ${battle.player.name} vs ${battle.wild.name}`
    : (display.battle === battle ? display.message : battle.transcript.at(-1)?.detail)
      ?? "Capture opens at 30% HP.";
  const last = battle.transcript.at(-1);
  const strikeLabel = last?.action === "ability" && last.slot !== undefined && !ended && message === last.detail
    ? message.replace("ability dealt", wildsBattleMoveName(form?.id ?? "",last.slot) + " ·") : message;
  const battleInputEnabled = encounterPhase === "player_turn" || encounterPhase === "capture_ready";
  const controlsActive = battleInputEnabled && !ended && !throwing;
  const live=useFieldCombat(stick,controlsActive?{wild:battle,dispatch:onAction}:null);
  const energy=live.hud?.energy??battle.player.energy;
  const focus=live.hud?.focus??battle.player.focus;
  const threat=live.hud?.threat;
  const fighting=!ended && battle.phase==="player_turn";
  const act=(action:BattleAction)=>{
    if(action.type==="focus" || action.type==="guard")live.press(action.type);
    else { live.flush();onAction(action); }
  };
  const captureLocked = battle.wild.hpRatio > 0.3 || battle.wild.hp <= 0;
  const captureReady = controlsActive && !captureLocked;
  const captureTransitioning = !ended && !controlsActive;
  // Contact feedback updates during the animation. Rebuild the card choices only
  // when the roster, its active card, or the availability of the controls changes.
  const reserves = useMemo(() => inventory.filter((asset) => asset.id !== playerAssetId), [inventory, playerAssetId]);
  const acknowledgePress = (target: EventTarget) => {
    const button = target instanceof Element ? target.closest<HTMLButtonElement>("button:enabled") : null;
    if (button) button.dataset.pressFeedback = "";
  };

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const focusable = () => Array.from(dialog.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
    ));
    const frame = window.requestAnimationFrame(() => dialog.focus({preventScroll:true}));
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (ended) dismissRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusable();
      if (!items.length) { event.preventDefault(); dialog.focus(); return; }
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
    };
    const containFocus = (event: FocusEvent) => {
      if (event.target instanceof Node && !dialog.contains(event.target)) (focusable()[0] ?? dialog).focus();
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("focusin", containFocus);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("focusin", containFocus);
    };
  }, [ended]);

  return (
    <section aria-label="Wild creature battle" aria-modal="true" className={`wilds-battle phase-${battle.phase} ${styles.battle}`} data-battle-motion={motionActive ? "active" : "idle"} data-encounter-layer={encounterPlacement?.layer ?? "ground"} data-encounter-world-y={encounterPlacement?.worldY} ref={dialogRef} role="dialog" tabIndex={-1}>
      <header className={styles.heading}>
        <div className={`wilds-battle-turn ${styles.turn}`}><span>{ended?"Result":"Live"}</span><small>Wild {battle.wild.name}{encounterPlacement ? ` · ${encounterPlacement.layer.replace("-", " ")}` : ""}</small></div>
        {!throwing && encounterPhase !== "sealed" && <div className={`wilds-battle-intent intent-${battle.intent.kind} ${styles.cue}`}
          data-mood={ended ? battle.phase : reading.option ?? battle.intent.kind}>
          <strong>{captureReady ? "Capture ready" : fighting ? threat || "In pursuit" : reading.title}</strong><span>{captureReady ? reading.cue : fighting ? threat==="Guarding"?"Circle around":threat?"Step back or sideways · Flick to dodge":"Push up as you strike for power" : reading.cue}</span>
        </div>}
      </header>
      <div className={`wilds-battle-console ${styles.console}`}>
        {!captureTransitioning && <p className={styles.result} aria-live="polite" aria-atomic="true">
          <span>{strikeLabel}</span>
          {reading.impact && <b key={battle.turn} aria-label={`${battle.player.name}${reading.impact}`}>{reading.impact}</b>}
        </p>}
        {!captureTransitioning && !ended && battle.wild.conditions.length ? <div className="wilds-battle-conditions" aria-label="Wild creature conditions">
          {battle.wild.conditions.map((condition) => <span className={`wilds-battle-condition ${styles.condition}`} data-state={condition.kind} key={condition.kind}>{condition.kind.replace("_", " ")} · {condition.turns}</span>)}
        </div> : null}
        {ended ? (
          <button className="wilds-battle-primary" onClick={onDismiss} type="button">Return to discovery</button>
        ) : throwing ? (
          <div className={styles.locked} role="status">Hold steady…</div>
        ) : battle.phase === "captured" && encounterPhase === "sealed" ? (
          <div className={styles.locked} role="status">Captured</div>
        ) : captureTransitioning ? (
          <div aria-live="assertive" className="wilds-battle-capture-transition" data-capture-phase={encounterPhase} role="status">
            <small>{encounterPhase === "battle_intro" ? "Encounter admission" : "Receiz capture sequence"}</small>
            <strong>{encounterPhase === "battle_intro" ? "Entering the encounter" : encounterPhase === "emerging" ? "Capture locked" : encounterPhase === "capsule" ? "Sealing portable card" : "Verifying captured companion"}</strong>
            <span>{encounterPhase === "battle_intro" ? "Reading the wild creature's intent…" : "Identity, stats, and custody are being sealed into the portable card."}</span>
            {encounterPhase !== "battle_intro" ? <div aria-label="Capture proof progress" className="wilds-battle-capture-progress">
              <i className="is-complete"><b>1</b><span>Locked</span></i>
              <i className={encounterPhase === "capsule" || encounterPhase === "sealed" ? "is-complete" : ""}><b>2</b><span>Sealed</span></i>
              <i className={encounterPhase === "sealed" ? "is-complete" : ""}><b>3</b><span>Verified</span></i>
            </div> : null}
          </div>
        ) : (
          <>
            <div className={styles.controls}>
              <BattlePad stick={stick} enabled={live.hud?.dodge??energy>=12} onDodge={direction=>live.press("dodge",direction)}
                hint={energy<12?"Need 12 energy":live.hud?.dodge===false?"Recovering":"Flick to dodge"}/>
            <div {...buttons} className={`wilds-battle-actions ${styles.actions}`}
              onPointerDown={(event) => { if (event.button === 0) acknowledgePress(event.target); }}
              onClickCapture={(event) => { buttons.onClickCapture(event); if (!event.defaultPrevented) acknowledgePress(event.target); }}
              onAnimationEnd={(event) => {
                if (event.animationName === "wilds-battle-press" && event.target instanceof HTMLButtonElement) {
                  delete event.target.dataset.pressFeedback;
                }
              }}>
              <button disabled={energy < 12} onClick={() => live.press("quick")} type="button"><BattleGlyph move={form ? wildsBattleMoveForForm(form, 0)[1] : "strike"} /><strong>{wildsBattleMoveName(form?.id ?? "", 0)}</strong><span>12 energy</span></button>
              <button data-ready={focus>=2 && energy >= 18 || undefined} disabled={energy < 18} onClick={() => live.press("heavy")} type="button"><BattleGlyph move={form ? wildsBattleMoveForForm(form, 1)[1] : "skill"} /><strong>{wildsBattleMoveName(form?.id ?? "", 1)}</strong><span>{focus>=2 ? "18 · Break guard" : battle.transcript.at(-1)?.slot===0 ? "Flash · 18" : "18 energy"}</span></button>
              <button {...live.guard} data-counter={!!threat || undefined} onClick={() => act({ type: "guard" })} type="button"><BattleGlyph move="guard" /><strong>Guard</strong><span>Hold · Parry</span></button>
              <button data-counter={focus>=2 || undefined} onClick={() => act({ type: "focus" })} type="button"><BattleGlyph move="focus" /><strong>Focus</strong><span>{focus}/3 · {focus>=2 ? "Charged" : "Combo"}</span></button>
              <button
                aria-label="Capture weakened creature"
                className="wilds-battle-primary"
                data-ready={captureReady || undefined}
                disabled={!captureReady}
                onClick={() => act({ type: "capture" })}
                type="button"
              ><BattleGlyph move="capture" /><strong>Capture</strong><span role="status">{captureReady ? "Ready" : "At 30% HP"}</span></button>
            </div>
            </div>
            <div className={`wilds-battle-meta ${styles.meta}`}>
              <span className={styles.energy} data-low={reading.close || undefined}>
                <b>{energy}/50 energy · {live.hud?.combo??battle.player.combo}×</b>
                <small>{battle.player.element} vs {battle.wild.element} · {reading.match}</small>
              </span>
              <WildsBattleSwitch opponent={battle.wild.element} fighter={battle.player} reserves={reserves} onSwitch={(asset) => {
                act({ type: "switch", player: { assetId: asset.id, formId:asset.manifest.formId, name: asset.manifest.name, element: creatureForm(asset.manifest.formId)?.element, ...asset.manifest.stats, health: asset.manifest.stats.health * 2 } });
              }} />
            </div>
          </>
        )}
      </div>
    </section>
  );
}

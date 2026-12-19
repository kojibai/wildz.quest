"use client";

import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { creatureForm } from "./creature-catalog";
import type { BattleAction, BattleState } from "./battle-engine";
import type { PortableCardAsset } from "./portable-card";
import type { WildsLayeredEncounterProjection } from "./wilds-layered-encounters";
import { emptyWildsBattleFeedback, type WildsBattleFeedback } from "./wilds-battle-motion";
import { BattlePad, useBattleButtons } from "./BattlePad";
import { aimAbility, createBattleStick, type BattleStick } from "./wilds-footwork";
import { canDodgeWild, wildClearSide } from "./battle-engine";
import { BattleGlyph } from "./BattleGlyph";
import { wildsBattleMoveForForm, wildsBattleMoveName } from "./wilds-battle-moves";
import { readWildsBattle } from "./wilds-battle-reading";
import styles from "./WildsBattle.module.css";
import { WildsBattleSwitch } from "./WildsBattleSwitch";

export function WildsBattle({
  battle, stick: providedStick,
  feedback = emptyWildsBattleFeedback,
  motionActive = false,
  encounterPhase,
  encounterPlacement,
  inventory,
  onAction,
  onDismiss
}: {
  battle: BattleState; stick?:BattleStick;
  feedback?: WildsBattleFeedback;
  motionActive?: boolean;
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
    ? `${battle.transcript.length} ${battle.transcript.length === 1 ? "turn" : "turns"} · ${battle.player.name} vs ${battle.wild.name}`
    : (display.battle === battle ? display.message : battle.transcript.at(-1)?.detail)
      ?? "Capture opens at 30% HP.";
  const last = battle.transcript.at(-1);
  const strikeLabel = last?.action === "ability" && last.slot !== undefined && !ended && message === last.detail
    ? message.replace("ability dealt", wildsBattleMoveName(form?.id ?? "",last.slot) + " ·") : message;
  const battleInputEnabled = encounterPhase === "player_turn" || encounterPhase === "capture_ready";
  const captureTransitioning = !ended && !battleInputEnabled;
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
        <div className={`wilds-battle-turn ${styles.turn}`}><span>Turn {battle.turn}</span><small>Wild {battle.wild.name}{encounterPlacement ? ` · ${encounterPlacement.layer.replace("-", " ")}` : ""}</small></div>
        <div className={`wilds-battle-intent intent-${battle.intent.kind} ${styles.cue}`}
          data-mood={ended ? battle.phase : reading.option ?? battle.intent.kind}>
          <strong>{reading.title}</strong><span>{reading.cue}</span>
        </div>
      </header>
      <div className={`wilds-battle-console ${styles.console}`}>
        <p className={styles.result} aria-live="polite" aria-atomic="true">
          <span>{strikeLabel}</span>
          {reading.impact && <b key={battle.turn} aria-label={`${battle.player.name}${reading.impact}`}>{reading.impact}</b>}
        </p>
        {!ended && battle.wild.conditions.length ? <div className="wilds-battle-conditions" aria-label="Wild creature conditions">
          {battle.wild.conditions.map((condition) => <span className={`wilds-battle-condition ${styles.condition}`} data-state={condition.kind} key={condition.kind}>{condition.kind.replace("_", " ")} · {condition.turns}</span>)}
        </div> : null}
        {ended ? (
          <button className="wilds-battle-primary" onClick={onDismiss} type="button">Return to discovery</button>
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
              <BattlePad stick={stick} enabled={canDodgeWild(battle)} onDodge={direction=>onAction({type:"dodge",direction})}
                hint={canDodgeWild(battle) ? (wildClearSide(battle)<0 ? "← Dodge · 12" : "Dodge · 12 →") : battle.player.energy<12 ? "Need 12 energy" : "Recovering"}/>
            <div {...buttons} className={`wilds-battle-actions ${styles.actions}`}
              onPointerDown={(event) => { if (event.button === 0) acknowledgePress(event.target); }}
              onClickCapture={(event) => { buttons.onClickCapture(event); if (!event.defaultPrevented) acknowledgePress(event.target); }}
              onAnimationEnd={(event) => {
                if (event.animationName === "wilds-battle-press" && event.target instanceof HTMLButtonElement) {
                  delete event.target.dataset.pressFeedback;
                }
              }}>
              <button disabled={battle.player.energy < 12} onClick={() => onAction(aimAbility(stick,0))} type="button"><BattleGlyph move={form ? wildsBattleMoveForForm(form, 0)[1] : "strike"} /><strong>{wildsBattleMoveName(form?.id ?? "", 0)}</strong><span>12 energy</span></button>
              <button data-ready={reading.charged && battle.player.energy >= 18 || undefined} disabled={battle.player.energy < 18} onClick={() => onAction(aimAbility(stick,1,battle.encounterSeed,battle.turn))} type="button"><BattleGlyph move={form ? wildsBattleMoveForForm(form, 1)[1] : "skill"} /><strong>{wildsBattleMoveName(form?.id ?? "", 1)}</strong><span>{reading.charged ? "18 · Break guard" : battle.transcript.at(-1)?.slot===0 ? "Flash · 18" : "18 energy"}</span></button>
              <button data-counter={reading.option === "guard" || undefined} onClick={() => onAction({ type: "guard" })} type="button"><BattleGlyph move="guard" /><strong>Guard</strong><span>{battle.player.energy < 50 ? `+${Math.min(16, 50 - battle.player.energy)} energy` : "Block"}</span></button>
              <button data-counter={reading.option === "focus" || undefined} onClick={() => onAction({ type: "focus" })} type="button"><BattleGlyph move="focus" /><strong>Focus</strong><span>{battle.player.focus}/3 · {reading.charged ? "Charged" : "Combo"}</span></button>
              <button
                aria-label="Capture weakened creature"
                className="wilds-battle-primary"
                data-ready={reading.option === "capture" || undefined}
                disabled={battle.wild.hpRatio > 0.3}
                onClick={() => onAction({ type: "capture" })}
                type="button"
              ><BattleGlyph move="capture" /><strong>Capture</strong><span>{battle.wild.hpRatio <= .3 ? "Ready" : "At 30% HP"}</span></button>
            </div>
            </div>
            <div className={`wilds-battle-meta ${styles.meta}`}>
              <span className={styles.energy} data-low={reading.close || undefined}>
                <b>{battle.player.energy}/50 energy · {battle.player.combo}×</b>
                <small>{battle.player.element} vs {battle.wild.element} · {reading.match}</small>
              </span>
              <WildsBattleSwitch opponent={battle.wild.element} fighter={battle.player} reserves={reserves} onSwitch={(asset) => {
                onAction({ type: "switch", player: { assetId: asset.id, name: asset.manifest.name, element: creatureForm(asset.manifest.formId)?.element, ...asset.manifest.stats, health: asset.manifest.stats.health * 2 } });
              }} />
            </div>
          </>
        )}
      </div>
    </section>
  );
}

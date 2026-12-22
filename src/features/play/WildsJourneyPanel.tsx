"use client";

import type { WildsNextStep, WildsNextStepAction } from "./wilds-next-step";
import { worldCoordinate, type WorldPoint } from "./wilds-world-frame";
import styles from "./WildsJourneyPanel.module.css";

export type WildsJourneyPanelMemory = Readonly<{
  id: string;
  kind: string;
  label: string;
  companionName?: string;
  position: Readonly<WorldPoint>;
  bestLapMs?: readonly number[];
  timestamp: number;
}>;

export type WildsJourneyPanelProps = Readonly<{
  visit?: {
    label: string;
    detail: string;
    actions: readonly {label: string; run: () => void}[];
  };
  vision?:{title:string;prompt:string;hint?:string;onTrack?:()=>void;onBuild:()=>void};
  step: WildsNextStep;
  companionName?: string;
  memories: readonly WildsJourneyPanelMemory[];
  home?: Readonly<{ label: string; distance: number }>;
  onAction: (action: WildsNextStepAction) => void;
  onReturnHome?: () => void;
  onRest?: () => void;
  canRest?: boolean;
}>;

export function WildsJourneyPanel({ visit, vision,step, companionName, memories, home, onAction, onReturnHome, onRest, canRest = false }: WildsJourneyPanelProps) {
  const recent = [...memories].sort((a, b) => b.timestamp - a.timestamp).slice(0, 5);
  return <section className={styles.journey} aria-label="Your shared journey">
    {vision && <section className={styles.home} aria-label="Dream inspiration">
      <div><span className={styles.eyebrow}>From your dream</span><h4>{vision.title}</h4>
        {vision.hint && <p>{vision.hint}</p>}<p>{vision.prompt}</p></div>
      <div className={styles.actions}>
        {vision.onTrack && <button type="button" onClick={vision.onTrack}>Track dream trail</button>}
        <button type="button" onClick={vision.onBuild}>Preview idea</button>
      </div>
    </section>}
    {visit && <section className={styles.visit} aria-label="My home">
      <span className={styles.eyebrow}>Home</span>
      <h4>{visit.label}</h4>
      <p>{visit.detail}</p>
      <div className={styles.actions}>{visit.actions.map(action =>
        <button key={action.label} type="button" onClick={action.run}>{action.label}</button>)}</div>
    </section>}
    <span className={styles.eyebrow}>Your next adventure</span>
    <h3 className={styles.title}>{step.title}</h3>
    <p className={styles.reason}>{step.reason}</p>
    <button className={styles.primary} type="button" onClick={() => onAction(step.action)}>{step.actionLabel}<span aria-hidden="true">↗</span></button>

    {step.action !== "explore" && <div className={styles.actions}><button type="button" onClick={() => onAction("explore")}>Find a discovery instead</button></div>}

    {home && <section className={styles.home} aria-label="Your home">
      <div><span className={styles.eyebrow}>{visit ? "Rest stop" : "A place to return to"}</span><h4>{home.label}</h4>
        <p>{Number.isFinite(home.distance) ? `${Math.round(Math.max(0, home.distance))} m away` : "Beyond the local map"}{canRest ? " · Close enough to rest" : " · Rest when you arrive"}</p></div>
      <div className={styles.actions}>
        {onReturnHome && <button type="button" onClick={onReturnHome}>{visit ? "Find shelter" : "Find home"}</button>}
        {onRest && <button type="button" onClick={onRest} disabled={!canRest}>Rest together</button>}
      </div>
    </section>}

    <section className={styles.memories} aria-label="Shared memories">
      <span className={styles.eyebrow}>{companionName ? `On the trail with ${companionName}` : "Your trail journal"}</span>
      <h4>What you have shared</h4>
      <p className={styles.empty}>Explorer notes travel with your next saved Identity Record.</p>
      {recent.length ? <ol>{recent.map((memory) => <li key={memory.id}>
        <span className={styles.marker} aria-hidden="true" />
        <div><p>{memory.label}</p>{memory.companionName && <span className={styles.with}>With {memory.companionName}</span>}
          {memory.bestLapMs && <span className={styles.with}>Best together · {(memory.bestLapMs[4]! / 1000).toFixed(2)} s</span>}
          <span className={styles.with}>X {worldCoordinate(memory.position,"x")} · Z {worldCoordinate(memory.position,"z")}</span></div>
      </li>)}</ol> : <p className={styles.empty}>Your shared story starts with what you do next. Discover a place, gather materials, or build together to remember it here.</p>}
    </section>
  </section>;
}

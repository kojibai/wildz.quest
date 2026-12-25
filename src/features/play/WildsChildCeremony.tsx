"use client";

import { useEffect, useState } from "react";
import type { PlayState, WildsInput } from "./game-state";
import { WildsCardScene } from "./WildsCardScene";
import { isLivingCardAsset } from "./living-card-types";
import { WILDZ_PRODUCT } from "../../lib/wildz/product";

export function WildsChildCeremony({ state, onInput }: { state: PlayState; onInput: (input: WildsInput) => void }) {
  const [phase, setPhase] = useState<"forming" | "cracking" | "revealed">("forming");
  const revealId = state.lineageReveal?.eventId ?? null;
  useEffect(() => {
    if (!revealId) return;
    setPhase("forming");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const crackTimer = window.setTimeout(() => setPhase(current => current === "revealed" ? current : "cracking"), reducedMotion ? 40 : 620);
    const revealTimer = window.setTimeout(() => setPhase("revealed"), reducedMotion ? 90 : 1_480);
    return () => {
      window.clearTimeout(crackTimer);
      window.clearTimeout(revealTimer);
    };
  }, [revealId]);
  if (!state.lineageReveal) return null;
  const child = state.inventory.find((asset) => asset.id === state.lineageReveal?.childId);
  const parents = state.lineageReveal.parentIds.map((id) => state.inventory.find((asset) => asset.id === id)).filter(Boolean);
  if (!child) return null;
  const genome = isLivingCardAsset(child) ? child.manifest.birthGenome : null;
  const identity = child.manifest.variant.generatorVersion === 3 ? child.manifest.variant.traits.identity : null;
  const parentNames = parents.map(parent => parent?.manifest.name).join(" and ");
  const revealed = phase === "revealed";
  return (
    <div className="wilds-ceremony-backdrop lineage" role="presentation">
      <section aria-label="Living child ceremony" aria-live="assertive" aria-modal="true" className={`wilds-ceremony is-${phase}`} role="dialog">
        <div className="wilds-ceremony-copy">
          <span>{revealed ? "First moments · Stage 1" : "A new life is forming"}</span>
          <h2>{revealed ? `${child.manifest.name} is born` : phase === "cracking" ? "The shell is opening…" : "A living egg awakens"}</h2>
          <p>{parentNames} passed on their colors and markings.</p>
          {revealed && genome && <p className="wilds-birth-traits">
            <i aria-hidden="true" style={{background:genome.palette.primary}}/>
            <i aria-hidden="true" style={{background:genome.palette.accent}}/>
            {genome.behavior.temperament}{identity && ` · ${identity.motion.bondingGesture}`}
          </p>}
          <strong>Both parents remain yours.</strong>
        </div>
        <div className="wilds-hatch-stage" data-phase={phase} style={{ "--egg-primary": child.manifest.variant.traits.palette.primary, "--egg-accent": child.manifest.variant.traits.palette.accent, "--egg-glow": child.manifest.variant.traits.palette.glow } as React.CSSProperties}>
          <div aria-label={phase === "revealed" ? "Cracked lineage egg" : "Living lineage egg"} className="wilds-lineage-egg" role="img">
            <i className="wilds-egg-top" /><i className="wilds-egg-bottom" /><i className="wilds-egg-crack" />
          </div>
          <div className="wilds-hatched-card" inert={!revealed}>
            {/* Reserve the final dimensions while the egg forms. A skipped
                ceremony mounts the same held child immediately. */}
            {phase === "forming" ? <div className="wilds-card-scene" aria-hidden="true" /> :
              <WildsCardScene asset={child} origin={WILDZ_PRODUCT.origin} qr="" tapToFlip deferBack />}
          </div>
        </div>
        {revealed ? <button autoFocus className="button button-primary" onClick={() => onInput({ type: "finish-lineage-reveal" })} type="button">
          Welcome {child.manifest.name}
        </button> : <button type="button" className="button button-outline" onClick={()=>setPhase("revealed")}>Meet your child now</button>}
      </section>
    </div>
  );
}

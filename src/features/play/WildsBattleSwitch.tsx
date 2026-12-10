"use client";

import { ArrowLeftRight, ChevronUp, Flame, Gem, Leaf, Mountain, Sparkles, Waves, X, Zap } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { creatureForm } from "./creature-catalog";
import type { BattleFighter } from "./battle-engine";
import type { PortableCardAsset } from "./portable-card";

const elementIcons = { Grove: Leaf, Spark: Zap, Tide: Waves, Ember: Flame, Prism: Sparkles, Stone: Mountain };
const elementAccents = { Grove: "#a5e795", Spark: "#f5d46f", Tide: "#7be1f3", Ember: "#ffab82", Prism: "#dbb5ff", Stone: "#e3bda0" };

function ElementMark({ element }: { element: string }) {
  const Icon = elementIcons[element as keyof typeof elementIcons] ?? Gem;
  const accent = elementAccents[element as keyof typeof elementAccents] ?? "#a9dfc8";
  return <span className="wilds-switch-mark" style={{ "--switch-accent": accent } as CSSProperties}><Icon size={16} aria-hidden="true" /></span>;
}

export function WildsBattleSwitch({ fighter, reserves, onSwitch }: {
  fighter: BattleFighter;
  reserves: readonly PortableCardAsset[];
  onSwitch: (asset: PortableCardAsset) => void;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const firstOption = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    if (open) firstOption.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const dismissOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismissOutside);
    return () => document.removeEventListener("pointerdown", dismissOutside);
  }, [open]);

  const close = () => {
    setOpen(false);
    toggle.current?.focus();
  };

  return <div className="wilds-switch" ref={root} onKeyDown={(event) => {
    if (open && event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(); }
  }}>
    {open && reserves.length > 0 ? <section aria-label="Battle reserves" className="wilds-switch-panel" id={panelId}>
      <header><div><small>Battle roster</small><strong>Choose your next creature</strong></div>
        <button className="wilds-switch-close" type="button" aria-label="Close battle reserves" onClick={close}><X aria-hidden="true" size={17} /></button>
      </header>
      <div className="wilds-switch-options">
        {reserves.map((asset, index) => {
          const element = creatureForm(asset.manifest.formId)?.element ?? "Companion";
          return <button className="wilds-switch-option" key={asset.id} type="button" ref={index === 0 ? firstOption : undefined}
            onClick={() => { close(); onSwitch(asset); }}>
            <ElementMark element={element} />
            <span><strong>{asset.manifest.name}</strong><small>{element} · Stage {asset.manifest.stage}</small></span>
            <ArrowLeftRight aria-hidden="true" size={15} />
          </button>;
        })}
      </div>
    </section> : null}
    <button className="wilds-switch-toggle" type="button" ref={toggle} disabled={!reserves.length}
      aria-label={reserves.length ? `Switch active card, ${fighter.name}, ${reserves.length} available` : `Switch active card, ${fighter.name}, no reserves`}
      aria-expanded={open && reserves.length > 0} aria-controls={open && reserves.length ? panelId : undefined}
      onClick={() => setOpen(!open)}>
      <ElementMark element={fighter.element} />
      <span><small>{reserves.length ? "Switch card" : "No reserves"}</small><strong>{fighter.name}</strong></span>
      <ChevronUp aria-hidden="true" size={15} />
    </button>
  </div>;
}

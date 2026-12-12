"use client";

import { ArrowLeftRight, ChevronUp, Flame, Gem, Leaf, Mountain, Sparkles, Waves, X, Zap } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { creatureForm } from "./creature-catalog";
import { elementEffectiveness, type BattleFighter } from "./battle-engine";
import { WildsPageJump } from "./WildsPageJump";
import { currentRevision } from "./living-card-proof";
import { isLivingCardAsset } from "./living-card-types";
import styles from "./WildsBattle.module.css";
import type { PortableCardAsset } from "./portable-card";

const elementIcons = { Grove: Leaf, Spark: Zap, Tide: Waves, Ember: Flame, Prism: Sparkles, Stone: Mountain };
const elementAccents = { Grove: "#a5e795", Spark: "#f5d46f", Tide: "#7be1f3", Ember: "#ffab82", Prism: "#dbb5ff", Stone: "#e3bda0" };

function ElementMark({ element }: { element: string }) {
  const Icon = elementIcons[element as keyof typeof elementIcons] ?? Gem;
  const accent = elementAccents[element as keyof typeof elementAccents] ?? "#a9dfc8";
  return <span className="wilds-switch-mark" style={{ "--switch-accent": accent } as CSSProperties}><Icon size={16} aria-hidden="true" /></span>;
}

const pageSize = 24;
export function WildsBattleSwitch({ fighter, opponent, reserves, onSwitch }: {
  opponent?: BattleFighter["element"];
  fighter: BattleFighter;
  reserves: readonly PortableCardAsset[];
  onSwitch: (asset: PortableCardAsset) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [pageIndex, setPageIndex] = useState(0);
  const term = reserves.length > 6 ? query.trim().toLowerCase() : "";
  const matches = useMemo(() => !open || !term ? reserves : reserves.filter(asset =>
    asset.manifest.name.toLowerCase().includes(term)
      || creatureForm(asset.manifest.formId)?.element.toLowerCase().includes(term)), [open, term, reserves]);
  const pages = Math.ceil(matches.length / pageSize);
  const page = Math.max(0, Math.min(pageIndex, pages - 1));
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
    {open && reserves.length > 0 ? <section aria-label="Battle reserves" className={`wilds-switch-panel ${styles.reserves}`} id={panelId}>
      <header><div><small>Battle roster</small><strong>Choose your next creature</strong></div>
        <button className="wilds-switch-close" type="button" aria-label="Close battle reserves" onClick={close}><X aria-hidden="true" size={17} /></button>
      </header>
      {reserves.length > 6 && <input type="search" className={styles.search}
        placeholder="Name or element" aria-label="Search battle reserves"
        value={query} onChange={event => { setQuery(event.target.value); setPageIndex(0); }} />}
      {pages > 1 && <nav className={styles.pages} aria-label="Battle reserve pages">
        <button type="button" disabled={!page} onClick={() => setPageIndex(page - 1)}>Back</button>
        <WildsPageJump page={page} pages={pages} label="Battle reserve page" onPage={setPageIndex}/>
        <button type="button" disabled={page + 1 === pages} onClick={() => setPageIndex(page + 1)}>Next</button>
      </nav>}
      <div className="wilds-switch-options" key={`${page}-${term}`}>
        {!matches.length && <span>No match. Try a name or element.</span>}
        {matches.slice(page * pageSize, (page + 1) * pageSize).map((asset, index) => {
          const element = creatureForm(asset.manifest.formId)?.element;
          const life = isLivingCardAsset(asset) ? currentRevision(asset).growth.life : undefined;
          const edge = element && opponent && Object.hasOwn(elementIcons, element)
            && elementEffectiveness(element as keyof typeof elementIcons, opponent) > 1;
          return <button className="wilds-switch-option" key={asset.id} type="button" ref={index === 0 ? firstOption : undefined}
            onClick={() => { close(); onSwitch(asset); }}>
            <ElementMark element={element ?? "Companion"} />
            <span><strong>{asset.manifest.name}</strong><small>{element ?? "Companion"} · Stage {asset.manifest.stage}{life && ` · ${life.vitality}/${life.maxVitality} HP`}{edge && <b className={styles.advantage}> · Advantage</b>}</small></span>
            <ArrowLeftRight aria-hidden="true" size={15} />
          </button>;
        })}
      </div>
    </section> : null}
    <button className="wilds-switch-toggle" type="button" ref={toggle} disabled={!reserves.length}
      aria-label={reserves.length ? `Switch active card, ${fighter.name}, ${reserves.length} available` : `Switch active card, ${fighter.name}, no reserves`}
      aria-expanded={open && reserves.length > 0} aria-controls={open && reserves.length ? panelId : undefined}
      onClick={() => { setQuery(""); setPageIndex(0); setOpen(!open); }}>
      <ElementMark element={fighter.element} />
      <span><small>{reserves.length ? "Switch card" : "No reserves"}</small><strong>{fighter.name}</strong></span>
      <ChevronUp aria-hidden="true" size={15} />
    </button>
  </div>;
}

"use client";

import React, { memo, useEffect, useMemo, useRef } from "react";
import { creatureForm } from "./creature-catalog";
import { inheritedCreatureColor } from "./wilds-inherited-color";
import { wildsCardMilestones } from "./wilds-card-milestones";
import styles from "./WildsCardMilestones.module.css";
import { cardOrigin, oddsLabel } from "./wilds-rarity";
import { cardStock, cardSurface, wildsCardFoil } from "./wilds-card-foil";
import { projectWildsCardFinish } from "./wilds-collectible-art";
import { wildsCardArtwork, wildsCardArtworkForDisplay } from "./wilds-card-artwork";
import { currentCreatureHistoryProjection, currentRevision } from "./living-card-proof";
import { isLivingCardAsset } from "./living-card-types";
import { cardDeathRecord } from "./card-death-record";
import type { AdventureCardCondition } from "./adventure/card-condition";
import { emptyAdventureCondition } from "./adventure/card-condition";
import { portableCardStatusLabel, type PortableCardAsset } from "./portable-card";
import { creatureConsciousnessMotion } from "./creature-consciousness";
import { projectCreatureCapabilityIdentity, projectCreatureRuntimeCapabilities } from "./creature-capability-identity";
import { projectLivingCardStory } from "./living-card-dossier";

// A still preview uses the same generated layers as the interactive card.
// Decode them as images like the Vault, outside the page's SVG/style tree.
function PreviewLayer({ svg }: { svg: string }) {
  const src = useMemo(() => `data:image/svg+xml,${encodeURIComponent(svg)}`, [svg]);
  // eslint-disable-next-line @next/next/no-img-element
  return <img alt="" decoding="async" draggable={false} src={src} />;
}

export const WildsCard = memo(function WildsCard({ asset, previousPortrait, replay = 0, compact = false, condition, speaking = false, interactive = true }: { asset: PortableCardAsset; previousPortrait?: PortableCardAsset; replay?: number; compact?: boolean; condition?: AdventureCardCondition | null; speaking?: boolean; interactive?: boolean }) {
  const card = useRef<HTMLElement>(null);
  const form = creatureForm(asset.manifest.formId);
  const variant = asset.manifest.variant.traits;
  const preview = compact && !interactive && !previousPortrait;
  const creatureSvg = useMemo(() => wildsCardArtworkForDisplay(asset, !preview), [asset, preview]);
  const story = useMemo(() => compact ? null : projectLivingCardStory(asset), [asset, compact]);
  const death = cardDeathRecord(asset, condition);
  const fusionBorn = isLivingCardAsset(asset) && asset.manifest.birth.kind === "fusion";
  const livedAppearance = useMemo(() => projectWildsCardFinish(asset), [asset]);
  const foil = useMemo(() => form ? wildsCardFoil(asset.proof.digest, form, livedAppearance.events, "front") : "",
    [asset.proof.digest, form, livedAppearance.events]);
  const showMilestones = interactive && !death;
  const visibleRevision = useRef<{ id: string; digest: string } | null>(null);
  useEffect(() => {
    if (!interactive) return;
    const node = card.current;
    const chapter = showMilestones ? wildsCardMilestones(asset) : null;
    const before = visibleRevision.current;
    const digest = isLivingCardAsset(asset) ? currentRevision(asset).digest : asset.proof.digest;
    visibleRevision.current = { id: asset.id, digest };
    if (!node || !chapter?.moment || before?.id !== asset.id || before.digest !== chapter.previous) return;
    node.dataset.moment = chapter.moment;
    return () => { delete node.dataset.moment; };
  }, [asset, interactive, showMilestones]);
  const sheen = useRef<HTMLDivElement>(null);
  const bounds = useRef<DOMRect | null>(null);
  const light = (event: React.PointerEvent<HTMLElement>) => {
    if (!sheen.current) return;
    const box = bounds.current ??= event.currentTarget.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const position = .75*(event.clientX-box.left)/box.width + .25*(event.clientY-box.top)/box.height;
    sheen.current.style.setProperty("--foil-shift", (Math.min(1,Math.max(0,position))*50-25).toFixed(1)+"%");
  };
  const rest = () => {
    bounds.current = null;
    sheen.current?.style.removeProperty("--foil-shift");
  };
  const progress = isLivingCardAsset(asset) ? currentCreatureHistoryProjection(asset) : null;
  const level = progress?.level ?? 1;
  const stats = [
    ["Health", asset.manifest.stats.health],
    ["Power", asset.manifest.stats.power],
    ["Guard", asset.manifest.stats.guard],
    ["Speed", asset.manifest.stats.speed],
    ["Bond", progress?.bond ?? asset.manifest.stats.bond]
  ] as const;
  const capabilityRuntime = useMemo(() => projectCreatureRuntimeCapabilities(
    projectCreatureCapabilityIdentity(asset),
    condition ?? emptyAdventureCondition(asset.id)
  ), [asset, condition]);
  useEffect(() => {
    if (!interactive) return;
    const reset = () => card.current?.style.setProperty("--creature-mouth-open", "0");
    const onMouthMotion = (event: Event) => {
      const detail = (event as CustomEvent<{ assetId?: string; openness?: number }>).detail;
      if (detail?.assetId !== asset.id) return;
      card.current?.style.setProperty("--creature-mouth-open", String(Math.max(0, Math.min(1, detail.openness ?? 0))));
    };
    window.addEventListener("wildz-creature-mouth", onMouthMotion);
    if (!speaking) reset();
    return () => {
      window.removeEventListener("wildz-creature-mouth", onMouthMotion);
      reset();
    };
  }, [asset.id, interactive, speaking]);
  if (!form) return null;
  const stock = cardStock(form);
  const origin = cardOrigin(asset);
  const odds = oddsLabel(form.rarity);
  const reactive = interactive && form.foil !== "standard";
  return (
    <article
      aria-label={`${asset.manifest.name}, Level ${level}, Stage ${form.stage}, ${form.rarity} Wilds card, one of one`}
      className={`wilds-collectible-card foil-${form.foil} ${styles.surface}${compact ? " compact" : ""}${death ? " is-dead" : ""}`}
      data-finish={stock.key}
      data-holo={stock.holographic}
      data-conscious={interactive ? "true" : "false"}
      data-care-memory={livedAppearance.care}
      data-lived={livedAppearance.events > 0 ? "true" : "false"}
      data-speaking={speaking ? "true" : "false"}
      ref={card}
      onPointerMove={reactive ? light : undefined}
      onPointerDown={reactive ? light : undefined}
      onPointerLeave={reactive ? rest : undefined}
      onPointerCancel={reactive ? rest : undefined}
      onPointerUp={reactive ? rest : undefined}
      style={{
        ...cardSurface(stock),
        "--card-primary": inheritedCreatureColor(variant.palette.primary),
        "--card-accent": inheritedCreatureColor(variant.palette.accent),
        "--card-glow": inheritedCreatureColor(variant.palette.glow),
        "--card-body-scale": variant.bodyScale,
        "--card-motion": `${variant.animationMs}ms`,
        "--lived-saturation": String(livedAppearance.saturation),
        "--lived-hue": `${livedAppearance.hue}deg`,
        ...creatureConsciousnessMotion(asset, condition?.fatigue ?? 0)
      } as React.CSSProperties}
    >
      {preview ? <div className="wilds-card-foil" aria-hidden="true"><PreviewLayer svg={foil} /></div>
        : <div className="wilds-card-foil" ref={sheen} aria-hidden="true" dangerouslySetInnerHTML={{ __html: foil }} />}
      <header>
        <div><strong>{asset.manifest.name}</strong><span>{form.species}</span></div>
        <div>{fusionBorn ? <span aria-label="Hatched from a lineage egg" className="wilds-card-hatched-mark"><i /><i /></span> : null}<b>Lv. {level} · STAGE {form.stage}</b><small>{form.cardNumber} <em className={styles.edition} title="In the whole universe, there’s only one me!" aria-label="One of one">1/1</em></small></div>
      </header>
      {preview ? <div className="wilds-card-art heartbound-card-art"><PreviewLayer svg={creatureSvg} /></div>
      : previousPortrait ? <div className={`wilds-card-art heartbound-card-art ${styles.change}`} aria-label={`${asset.manifest.name} transformed`}>
        <div className="heartbound-card-art" dangerouslySetInnerHTML={{__html: creatureSvg}} />
        <div key={replay} className={styles.before} aria-hidden="true"
          dangerouslySetInnerHTML={{__html: wildsCardArtwork(previousPortrait)}} />
      </div> : (
        <div aria-label={`${asset.manifest.name} is alive on the card face${speaking ? " and speaking" : ""}`} className="wilds-card-art heartbound-card-art" dangerouslySetInnerHTML={{ __html: creatureSvg }} />
      )}
      {death ? <div className="wilds-card-death-mark"><span>Memorial</span><strong>Deceased</strong></div> : null}
      <div className="wilds-card-rarity">
        <span><svg aria-hidden="true" viewBox="0 0 24 24"><path d={stock.crest}/></svg>{form.rarity}</span>
        <small title="Current odds for this tier per eligible find or evolution opportunity">{odds}</small>
        <b>{origin} · {form.foil === "eternal" ? "Holo" : form.foil}</b>
      </div>
      {story ? <p className="wilds-card-front-story" title={story.full}>{story.excerpt}</p> : null}
      <dl className="wilds-card-stats">
        {stats.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      <div className="wilds-card-abilities">
        {capabilityRuntime.abilities.map((ability) => <div key={ability.descriptor.id}><strong>{ability.descriptor.name}</strong><b>{ability.currentPower}</b><p>{ability.descriptor.action}</p></div>)}
      </div>
      <footer>
        <span>{portableCardStatusLabel(asset.status)}</span>
        <code title={asset.proof.digest}>{asset.proof.digest.slice(7, 19)}</code>
      </footer>
    </article>
  );
});

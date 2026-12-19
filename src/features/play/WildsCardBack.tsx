"use client";

import Image from "next/image.js";
import Link from "next/link.js";
import React, { useMemo, useState } from "react";
import type { PortableCardPngProof } from "./card-export";
import { compactProofFingerprint, projectLivingCardDossier } from "./living-card-dossier";
import { knowsHighlandTrails } from "./wilds-highland-guide";
import { cardDeathRecord } from "./card-death-record";
import type { AdventureCardCondition } from "./adventure/card-condition";
import { wildsCardMilestones } from "./wilds-card-milestones";
import { WildsRarityGuide } from "./WildsRarityGuide";
import { cardOrigin, oddsLabel } from "./wilds-rarity";
import { cardStock, cardSurface, wildsCardFoil } from "./wilds-card-foil";
import { projectWildsCardFinish } from "./wilds-collectible-art";
import { creatureForm } from "./creature-catalog";
import styles from "./WildsCardMilestones.module.css";
import type { PortableCardAsset } from "./portable-card";

function label(value: string) {
  return value.replaceAll("_", " ").replaceAll("-", " ");
}

export function WildsCardBack({ asset, origin, qr, condition, onSaveProof }: { asset: PortableCardAsset; origin: string; qr: string; condition?: AdventureCardCondition | null; onSaveProof?: () => Promise<void> }) {
  const dossier = useMemo(() => projectLivingCardDossier(asset, origin), [asset, origin]);
  const death = useMemo(() => cardDeathRecord(asset, condition), [asset, condition]);
  const chapter = death ? null : wildsCardMilestones(asset);
  const life = chapter?.life;
  const [copyStatus, setCopyStatus] = useState("");
  const [proofDetailsOpen, setProofDetailsOpen] = useState(false);
  const [pngProof, setPngProof] = useState<PortableCardPngProof | null>(null);
  const [generatingPngProof, setGeneratingPngProof] = useState(false);

  const form = creatureForm(asset.manifest.formId);
  const foil = useMemo(() => form ? wildsCardFoil(asset.proof.digest, form, projectWildsCardFinish(asset).events, "back") : "", [asset,form]);
  if (!form) return null;
  const stock = cardStock(form);
  const turn = parseInt(asset.proof.digest.slice(7,11),16) % 90;
  return (
    <article aria-label="Living card back" className="wilds-card-back" data-finish={stock.key}
      data-holo={stock.holographic} style={cardSurface(stock) as React.CSSProperties}>
      <div className="wilds-card-foil" aria-hidden="true" dangerouslySetInnerHTML={{__html:foil}}/>
      <div className="wilds-card-back-scroll">
        <header>
          <svg className="wilds-card-crest" aria-hidden="true" viewBox="0 0 48 48">
            <circle cx="24" cy="24" r="22" strokeDasharray="1 3.32" transform={`rotate(${turn} 24 24)`}/>
            <circle cx="24" cy="24" r="18.5" opacity=".6"/>
            <path transform="translate(12 12)" d={stock.crest}/>
          </svg>
          <div><span>{form.rarity} · {form.foil === "eternal" ? "Celestial foil" : form.foil}</span><strong>{asset.manifest.name}</strong>
            <small>{cardOrigin(asset)} · Level {dossier.gameplay.level} · Stage {asset.manifest.stage}</small></div>
          <b>Tier odds<br/>{oddsLabel(form.rarity)}</b>
        </header>

        <section className="wilds-card-back-story" aria-label="Character story">
          <span>Living companion dossier</span>
          <p>{dossier.story}</p>
          {!death && dossier.verification.ok && knowsHighlandTrails(asset) && <p>
            On the high ridges, {asset.manifest.name} learned to hear a pebble turn under a paw.
            Let {asset.manifest.name} lead to pick up distant trails in the heights.
          </p>}
        </section>

        <p className={styles.editionNote}><em className={styles.edition}>1/1</em> <strong>In the whole universe, there’s only one me!</strong></p>
        <WildsRarityGuide name={asset.manifest.name} gesture={dossier.personality.gesture} />
        {death ? <section className="wilds-card-back-death" aria-label="Permanent death record">
          <span>Permanent life event</span>
          <h2>Death recorded</h2>
          <p>This card remains complete and viewable as a memorial. Its creature can never return to play.</p>
          <dl>
            <div><dt>Occurred</dt><dd>{Number.isFinite(Date.parse(death.occurredAt)) ? new Date(death.occurredAt).toLocaleString() : death.occurredAt}</dd></div>
            <div><dt>Cause</dt><dd>{label(death.cause)}</dd></div>
            <div><dt>Outcome</dt><dd>{label(death.outcome)} · {label(death.honor)}</dd></div>
            <div><dt>Death event</dt><dd><code>{death.eventId}</code></dd></div>
            <div><dt>Source receipt</dt><dd><code>{death.sourceReceiptDigest}</code></dd></div>
          </dl>
        </section> : null}

        {chapter && <section className={styles.chapter} aria-label="Companion milestones">
          <span>{asset.manifest.name} · Milestones</span>
          {chapter.origin && <div className={styles.line}>
            <small>Stage {chapter.origin.stage} → {chapter.stage}</small>
            {chapter.rank > 0 && <strong>Ascension {chapter.rank}</strong>}
          </div>}
          {chapter.memory && chapter.memory.kind !== "evolved" && <div className={styles.line}>
            <strong>{chapter.memory.label}</strong><small>{chapter.memory.track}</small>
          </div>}
          {chapter.memory?.kind === "evolved" && chapter.memory.gained.length > 0 &&
            <p>Learned {chapter.memory.gained.join(" · ")}</p>}
          {life && <>
            <div className={styles.line}>
              <strong>Vitality · {life.vitality}/{life.maxVitality}</strong>
              {chapter.campGain > 0 && <b>+{chapter.campGain} at camp</b>}
            </div>
            <div className={styles.meter} aria-hidden="true" data-low={life.vitality <= life.maxVitality * .3 || undefined}>
              <i style={{ width: `${100 * life.vitality / Math.max(1, life.maxVitality)}%` }} />
            </div>
            <div className={styles.line}>
              <small>{life.victories} {life.victories === 1 ? "win" : "wins"}</small>
              {life.repairedScars.length > 0 && <small>{life.repairedScars.length} {life.repairedScars.length === 1 ? "mark" : "marks"} healed</small>}
              {life.injuries.length > 0 && <small>{life.injuries.length} {life.injuries.length === 1 ? "injury" : "injuries"}</small>}
            </div>
            {life.vitality < life.maxVitality && <p>Lead with {asset.manifest.name} and rest at camp to restore vitality. A bed speeds up recovery.</p>}
          </>}
        </section>}

        <section className="wilds-card-back-birth">
          <span>{dossier.birth.pulse}</span>
          <h2>{dossier.birth.title}</h2>
          <p>{dossier.birth.passage}</p>
          <dl>
            <div><dt aria-label="Caduceus KAI">☤ KAI</dt><dd>{dossier.birth.cadueusKai}</dd></div>
            <div><dt>Living geometry</dt><dd>{dossier.birth.geometry.length ? dossier.birth.geometry.join(" · ") : "Legacy profile"}</dd></div>
            <div><dt>Moment teachings</dt><dd>{dossier.birth.teachings.join(" ")}</dd></div>
            <div><dt>Balanced powers</dt><dd>{dossier.birth.statShift.length ? dossier.birth.statShift.join(" · ") : "Original catalog balance"}</dd></div>
          </dl>
        </section>

        <section>
          <h2>Personality</h2>
          <div className="wilds-dossier-tags">{dossier.personality.traits.map((trait) => <span key={trait}>{trait}</span>)}</div>
          <dl>
            <div><dt>Home signal</dt><dd>{dossier.personality.habitat}</dd></div>
            <div><dt>Communication</dt><dd>{dossier.personality.communication}</dd></div>
            <div><dt>Motivations</dt><dd>{dossier.personality.motivations.join(" ")}</dd></div>
            <div><dt>Bonding</dt><dd>{dossier.personality.bonding.join(" ")}</dd></div>
            <div><dt>Care cues</dt><dd>{dossier.personality.careCues.join(" ")}</dd></div>
            <div><dt>Quirks</dt><dd>{dossier.personality.quirks.join(" ")}</dd></div>
          </dl>
        </section>

        <section>
          <h2>Gameplay intelligence</h2>
          <strong className="wilds-dossier-role">{dossier.gameplay.role}</strong>
          <div className="wilds-dossier-stat-grid">{Object.entries(dossier.gameplay.stats).map(([name, value]) => <span key={name}><small>{label(name)}</small><b>{value}</b></span>)}</div>
          <dl>
            <div><dt>Abilities</dt><dd>{dossier.gameplay.abilities.map((ability) => `${ability.name}: ${ability.action}`).join(" · ")}</dd></div>
            <div><dt>Can do now</dt><dd>{dossier.gameplay.worldCapabilities.length ? dossier.gameplay.worldCapabilities.map((capability) => `${capability.name}: ${capability.availableNow}`).join(" · ") : "Its proof-sealed abilities are active now; discover their uses through the living world."}</dd></div>
            <div><dt>Evolution horizon</dt><dd>{dossier.gameplay.worldCapabilities.length ? dossier.gameplay.worldCapabilities.map((capability) => `${capability.name}: ${capability.evolution}`).join(" · ") : "Evolution strengthens control, endurance, and power without withholding its core nature."}</dd></div>
            <div><dt>Strengths</dt><dd>{dossier.gameplay.strengths.join(" · ")}</dd></div>
            <div><dt>Needs support</dt><dd>{dossier.gameplay.vulnerabilities.join(" · ")}</dd></div>
            <div><dt>Team fit</dt><dd>{dossier.gameplay.teammates.join(" ")}</dd></div>
            <div><dt>Next growth</dt><dd>{dossier.gameplay.nextRequirements.join(" ")}</dd></div>
          </dl>
        </section>

        <section className="wilds-card-dna">
          <h2>Full visual DNA</h2>
          <div className="wilds-dna-fingerprint">
            <span>Visual genome seal</span>
            <code title={dossier.dna.identityFingerprint}>{compactProofFingerprint(dossier.dna.identityFingerprint)}</code>
          </div>
          <dl>
            <div><dt>Face</dt><dd>{dossier.dna.face.join(" · ")}</dd></div>
            <div><dt>Body</dt><dd>{dossier.dna.body.join(" · ")}</dd></div>
            <div><dt>Appendages</dt><dd>{dossier.dna.appendages.join(" · ")}</dd></div>
            <div><dt>Markings</dt><dd>{dossier.dna.markings.join(" · ")}</dd></div>
            <div><dt>Aura</dt><dd>{dossier.dna.aura.join(" · ")}</dd></div>
            <div><dt>Behavior</dt><dd>{dossier.dna.behavior.join(" · ")}</dd></div>
            <div><dt>Versions</dt><dd>Genome {dossier.dna.generatorVersion} · Renderer {dossier.dna.rendererVersion}</dd></div>
          </dl>
        </section>

        <section>
          <h2>Lineage</h2>
          <dl>
            <div><dt>Root</dt><dd>{dossier.lineage.root}</dd></div>
            <div><dt>Parents</dt><dd>{dossier.lineage.parents.length ? dossier.lineage.parents.join(" + ") : "Original sealed companion"}</dd></div>
            {dossier.lineage.parents.length === 2 && ([
              ["parent_a", "First parent"], ["parent_b", "Second parent"], ["blended", "Both parents"]
            ] as const).map(([source, relation]) => {
              const traits = Object.keys(dossier.dna.provenance).filter(key => dossier.dna.provenance[key] === source);
              return traits.length ? <div key={source}><dt>{relation}</dt><dd>{traits.join(" · ")}</dd></div> : null;
            })}
            <div><dt>Children</dt><dd>{dossier.lineage.children.length ? dossier.lineage.children.join(" · ") : "No recorded descendants yet"}</dd></div>
          </dl>
        </section>

        <details className="wilds-card-proof-dossier" onToggle={(event) => setProofDetailsOpen(event.currentTarget.open)}>
          <summary>Complete offline proof <span>{dossier.verification.ok ? "All checks pass" : "Review errors"}</span></summary>
          <div className="wilds-proof-layers" aria-label="Card and Receiz carrier proof layers">
            <div><span>Card seal</span><strong>{dossier.proofLayers.card.suite}</strong><code title={dossier.proofLayers.card.digest}>{compactProofFingerprint(dossier.proofLayers.card.digest)}</code></div>
            <div><span>Groth16 carrier</span><strong>{dossier.proofLayers.carrier.suite}</strong><small>{dossier.proofLayers.carrier.state}</small></div>
          </div>
          <p className="wilds-proof-layer-note">Exact Groth16 proof data belongs to the SDK-sealed outer Receiz Proof Object and is shown by its Receiz verifier. It is not copied into this immutable card seal.</p>
          {asset.manifest.variant.generatorVersion === 3 && <dl>
            <div><dt>Kai micro-pulse</dt><dd>{asset.manifest.variant.traits.identity.discovery.kaiPulse}</dd></div>
            <div><dt>Birth gate</dt><dd>{asset.manifest.variant.traits.identity.discovery.geometry}</dd></div>
            <div><dt>Encounter</dt><dd>{asset.manifest.variant.traits.identity.encounterId}</dd></div>
          </dl>}
          {"revisions" in asset.manifest && asset.manifest.revisions[0] && <dl>
            <div><dt>Birth name</dt><dd>{asset.manifest.revisions[0].title}</dd></div>
            <div><dt>Birth genome</dt><dd><code>{asset.manifest.revisions[0].genomeDigest}</code></dd></div>
            <div><dt>Current genome</dt><dd><code>{dossier.dna.genomeDigest}</code></dd></div>
          </dl>}
          <div className="wilds-proof-checks">{dossier.verification.checks.map((check) => <div key={check.label} data-status={check.status}><b>{check.status === "pass" ? "✓" : "!"}</b><span><strong>{check.label}</strong><small>{check.detail}</small></span></div>)}</div>
          <dl>
            <div><dt>Verification route</dt><dd>{dossier.verification.route}</dd></div>
            <div><dt>Proof kind</dt><dd>{asset.proof.kind}</dd></div>
            <div><dt>Canonicalization</dt><dd>{asset.proof.canonicalization}</dd></div>
            <div><dt>Sealed</dt><dd>{asset.proof.sealedAt}</dd></div>
          </dl>
          {proofDetailsOpen ? <pre aria-label="Complete canonical card proof">{dossier.canonicalProofJson}</pre> : null}
          {pngProof ? <dl className="wilds-png-proof-meta"><div><dt>PNG schema</dt><dd>{pngProof.schema}</dd></div><div><dt>PNG image digest</dt><dd>{pngProof.imageDigest}</dd></div></dl> : null}
          <div className="wilds-card-proof-actions">
            <button onClick={async () => {
              try {
                await navigator.clipboard.writeText(dossier.canonicalProofJson);
                setCopyStatus("Canonical proof copied.");
              } catch {
                setCopyStatus("Copy was blocked. Use Download canonical proof instead.");
              }
            }} type="button">Copy canonical proof</button>
            <button onClick={() => { void (onSaveProof ? onSaveProof() : import("./card-export").then(({downloadPortableCard})=>downloadPortableCard(asset))).catch(error => setCopyStatus(error instanceof Error ? error.message : "Could not save the verified proof.")); }} type="button">Download canonical proof</button>
            <button disabled={generatingPngProof} onClick={async () => {
              setGeneratingPngProof(true);
              try {
                const {portableCardPngBlob,readPortableCardFromPng}=await import("./card-export");
                const blob = await portableCardPngBlob(asset);
                setPngProof(readPortableCardFromPng(new Uint8Array(await blob.arrayBuffer())));
                setCopyStatus("Exact PNG proof metadata generated from the rendered pixels.");
              } catch {
                setCopyStatus("PNG proof metadata could not be generated on this device.");
              } finally {
                setGeneratingPngProof(false);
              }
            }} type="button">{generatingPngProof ? "Generating…" : "Generate exact PNG proof metadata"}</button>
          </div>
          <p aria-live="polite">{copyStatus}</p>
        </details>

        <footer>
          <div><span>Proof-sealed living character</span><code>{asset.proof.digest}</code></div>
          {qr ? <Link aria-label="Open this exact standalone card page" className="wilds-card-back-qr" href={dossier.verification.route}><Image alt="QR code for this exact standalone card page" height={60} src={qr} unoptimized width={60} /></Link> : null}
        </footer>
      </div>
    </article>
  );
}

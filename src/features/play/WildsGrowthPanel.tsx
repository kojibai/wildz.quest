"use client";

import {useState} from "react";
import {WildsPageJump} from "./WildsPageJump";
import styles from "./WildsInventory.module.css";
import {ascensionValueUnits,growthPercentLabel} from "./ascension-value";
import {growthMoment} from "./wilds-growth-moment";
import momentStyles from "./WildsCardMilestones.module.css";
import {creatureJourney} from "./creature-journey";
import {oddsLabel} from "./wilds-rarity";
import {creatureForm} from "./creature-catalog";
import { growthReadiness, questProgress } from "./growth-engine";
import { currentCreatureHistoryProjection, currentRevision } from "./living-card-proof";
import { isLivingCardAsset, type GrowthPath, type LivingGrowthSnapshot } from "./living-card-types";
import type { PortableCardAsset } from "./portable-card";

const PATH_LABELS: Record<GrowthPath, string> = {
  bond: "Bond",
  battle: "Battle",
  exploration: "Explore",
  legacy: "Legacy",
  community: "Community",
  character: "Character"
};

const MISSING_LABELS = {
  bond: "Build bond by training or exploring new ground.",
  achievement: "Earn an unused qualifying achievement.",
  character_quest: "Complete this companion's character quest.",
  catalyst: "Lead a victory against a Mythic or Eternal creature.",
  recovery: "Let this companion finish its recovery period."
} as const;

export function WildsGrowthPanel({
  asset,
  progress,
  catalystIds,
  now,
  energy, lastAction, onAscend, onTrain, onRest, onLead, onEvolve, resting, retired, cooldown
}: {
  asset: PortableCardAsset;
  progress: LivingGrowthSnapshot | null;
  catalystIds: string[];
  now: string;
  onAscend: () => void;
  energy?: number;
  lastAction?: {id: string; title: string; detail: string};
  onTrain: () => void;
  onRest: () => void;
  onLead?: () => void;
  onEvolve?: () => void;
  resting: boolean;
  retired: boolean;
  cooldown?: string;
}) {
  const [historyIndex, setHistoryIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const name = asset.manifest.name;
  const cooling = cooldown && Date.parse(cooldown) > Date.parse(now);
  const [attempt, setAttempt] = useState<{previous?: string} | null>(null);
  const tired = energy !== undefined && energy < 20;
  const result = attempt && lastAction?.title === "train" && lastAction.id !== attempt.previous
    ? lastAction.detail : null;
  const train = <>
    <button type="button" className="button button-primary" disabled={!!cooling || tired} onClick={() => {
      setAttempt({previous: lastAction?.id});
      onTrain();
    }}>
      {cooling ? `Resting · ${Math.ceil((Date.parse(cooldown) - Date.parse(now))/60000)} min`
        : tired ? `Train at 20 energy · ${Math.floor(energy)}/20` : `Train with ${name}`}
    </button>
    <div role="status">
      {result && <p>{result}</p>}
      {tired && <p>{resting ? "Resting at camp. Training unlocks at 20 energy." : "Rest at camp to recover energy."}</p>}
    </div>
    {tired && !resting && <button className="button button-outline" type="button" onClick={onRest}>Rest at camp</button>}
  </>;
  if (!isLivingCardAsset(asset)) {
    return <section className="wilds-growth-panel">
      <p className="wilds-growth-legacy">This verified legacy card becomes living when its next earned action is sealed.</p>
      {!retired && (onLead ? <button type="button" className="button button-primary" onClick={onLead}>Travel with {name}</button> : train)}
    </section>;
  }

  const revisions = asset.manifest.revisions;
  const perPage = 8;
  const pages = Math.ceil(revisions.length / perPage);
  const page = Math.min(historyIndex, pages - 1);
  const end = revisions.length - page * perPage;
  const projection = currentCreatureHistoryProjection(asset);
  const revision = currentRevision(asset);
  const {level, xp, bond} = projection;
  const {life} = projection.growth;
  const paths = projection.growth.paths;
  const next = revision.stage < 3 ? creatureForm(`${asset.manifest.familyId}-${revision.stage+1}`) : null;
  const readiness = !next && !retired ? growthReadiness(asset, { progress:progress ?? projection.growth, catalystIds }, now) : null;
  const requirements = readiness?.requirements;
  const journey = creatureJourney(asset);
  const latest = retired ? null : growthMoment(asset);
  const recovering = life && life.vitality < life.maxVitality && !retired;
  return (
    <section className="wilds-growth-panel" aria-label="Living card growth">
      <header aria-live="polite">
        <div><span>{name} · Stage {revision.stage}{revision.ascensionRank ? ` · Ascension ${revision.ascensionRank}` : ""}</span>
          <strong>Level {level} · {level >= 10 ? revision.stage===3 ? "Ascension path" : "Ready for growth" : `${xp} / 100 XP`}</strong></div>
        <b>{bond} bond</b>
      </header>
      <progress aria-label="Experience toward next level" value={level >= 10 ? 100 : xp} max={100} />
      {!retired && level < 10 && <p>{100 - xp} XP to Level {level+1} · Train +40 · New trail cell +1 · New habitat signal +6 · Battle win +18 or +24</p>}
      {journey?.bond ? <p>{journey.bond === 1 ? `A first light appeared on ${name}’s coat after your first milestone together.`
        : `${journey.bond === 63 ? "63+" : journey.bond} shared milestones. The lights on ${name}’s coat grow with your bond.`}</p> : null}
      {latest && <div key={latest.current.digest} className={momentStyles.memory} role="status" data-kind={latest.kind}>
        <strong>{latest.label}</strong>
        {latest.kind === "evolved" ? <span>{latest.current.reason.label}</span>
          : <span>{latest.track}</span>}
        {latest.kind === "rested" && latest.repaired > 0 &&
          <small>{latest.repaired === 1 ? "A new gold thread" : `${latest.repaired} new gold threads`} on {name}’s coat.</small>}
      </div>}
      {recovering ? <div className="wilds-recovery" aria-live="polite">
        <strong>Vitality · {life.vitality} / {life.maxVitality}</strong>
        <progress aria-label="Vitality" value={life.vitality} max={life.maxVitality} />
        <p>{onLead ? `Bring ${name} along as leader to heal together at camp.` : resting ?
          `${name} is resting beside you. Stay a little longer to recover vitality.` :
          `Rest together to help ${name} heal. A fine gold line will remain where the mark was.`}</p>
      </div> : journey?.mending ? <p>{name} is back at full vitality. The gold on {journey.side > 0 ? "the right" : "the left"} marks a wound that healed.</p> : null}
      {!retired && (onLead ? <button className="button button-primary" type="button" onClick={onLead}>Travel with {name}</button>
        : recovering ? (!resting && <button className="button button-primary" type="button" onClick={onRest}>Rest with {name}</button>) : train)}
      {next && !retired && <div className="wilds-growth-next">
        <span>Stage {next.stage} · {next.rarity} · {oddsLabel(next.rarity)}</span><strong>{next.name}</strong>
        <p>{level>=next.evolution.level ? "Level ready" : `Level ${level} / ${next.evolution.level}`} · {bond>=next.evolution.bond ? "Bond ready" : `Bond ${bond} / ${next.evolution.bond}`}</p>
        {onEvolve ? <button type="button" className="button button-primary" onClick={onEvolve}>Evolve into {next.name}</button>
          : <p>With level and bond ready, each new growth milestone gives one chance to evolve, even at Level 10.</p>}
      </div>}
      <div className="wilds-growth-paths">
        {(Object.entries(paths) as Array<[GrowthPath, number]>).map(([path, value]) => (
          <span key={path}><small>{PATH_LABELS[path]}</small><strong>{value}</strong></span>
        ))}
      </div>
      {requirements && readiness && <>
      <div className="wilds-growth-next">
        <span>What remains</span>
        <strong>{requirements.mode === "ascension" ? `Ascension ${requirements.ascensionRank}` : "Next evolution"}</strong>
        {requirements.mode === "ascension" && <p>Next rank adds {growthPercentLabel(ascensionValueUnits(requirements.ascensionRank) - ascensionValueUnits(requirements.ascensionRank - 1))} of the rarity-adjusted base to the Wildz estimate.</p>}
        <p>{questProgress(asset, requirements.quest)} / {requirements.quest.label}</p>
        <p>Bond {bond} / {requirements.bond} · Tier {requirements.catalystTier} Catalyst</p>
        {readiness.missing.includes("recovery") && readiness.progress.recoveryUntil && <p>Recovering until {new Date(readiness.progress.recoveryUntil).toLocaleString()}</p>}
        {readiness.missing.length ? (
          <ul>{readiness.missing.map((missing) => <li key={missing}>{MISSING_LABELS[missing]}</li>)}</ul>
        ) : <p className="wilds-growth-ready">Every gate is earned. The next form is ready to seal.</p>}
      </div>
      {requirements.mode === "ascension" ? (
        <button className="button button-primary" disabled={!readiness.ready} onClick={onAscend} type="button">
          {readiness.ready ? `Begin Ascension ${requirements.ascensionRank}` : `Ascension ${requirements.ascensionRank} locked`}
        </button>
      ) : null}
      </>}
      <details onToggle={e => setOpen(e.currentTarget.open)}>
        <summary>Growth history <span>{asset.manifest.revisions.length} sealed {asset.manifest.revisions.length === 1 ? "moment" : "moments"}</span></summary>
        {open && pages > 1 && <nav className={styles.historyPages} aria-label="Growth history pages">
          <button type="button" disabled={page === 0} onClick={() => setHistoryIndex(page - 1)}>Newer</button>
          <WildsPageJump label="Growth page" page={page} pages={pages} onPage={setHistoryIndex} />
          <button type="button" disabled={page + 1 >= pages} onClick={() => setHistoryIndex(page + 1)}>Older</button>
        </nav>}
        {open && <ol className={momentStyles.history}>{revisions.slice(Math.max(0,end-perPage),end).reverse().map(entry => {
          const memory = growthMoment(asset, entry.revision);
          return <li key={entry.digest}><b>#{entry.revision + 1}</b><span>{memory?.label ?? entry.reason.label}
            {memory && <small>{memory.kind === "evolved" ? entry.reason.label : memory.track}</small>}
          </span><time dateTime={entry.sealedAt}>{new Date(entry.sealedAt).toLocaleDateString()}</time></li>;
        })}</ol>}
      </details>
      <small className="wilds-growth-proof">Earlier sealed moments stay unchanged · {revision.digest.slice(0, 14)}…</small>
    </section>
  );
}

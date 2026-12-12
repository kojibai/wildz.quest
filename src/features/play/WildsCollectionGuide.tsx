"use client";

import {useState} from "react";
import {Icons} from "@/components/icons";
import {formsForFamily} from "./creature-catalog";
import type {VaultCollection} from "./wilds-collection-guide";
import {WildsCreatureThumbnail} from "./WildsCreatureThumbnail";
import {WildsPageJump} from "./WildsPageJump";
import styles from "./WildsInventory.module.css";

const filters = [["families", "All families"], ["oneAway", "One away"], ["complete", "Complete"]] as const;

export function WildsCollectionGuide({guide, onInspect}: {guide: VaultCollection; onInspect: (id:string) => void}) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<(typeof filters)[number][0]>("families");
  const [page, setPage] = useState(0);
  const groups = guide[filter];
  const current = Math.min(page, Math.max(0, groups.length - 1));
  const family = groups[current];
  const count = guide.families.length;
  if (!count) return null;
  return <section className={styles.guide}>
    <button className={styles.guideToggle} type="button" aria-label="Collection milestones" aria-expanded={open} onClick={() => setOpen(!open)}>
      <span>Collection milestones</span>
      <small>{count} / {guide.totalFamilies} families</small>
      <Icons.chevronDown size={16} aria-hidden="true" />
    </button>
    {open && <div className={styles.guideBody}>
      <div className={styles.guideStats}>
        <span><strong>{guide.firstByForm.size} / {guide.totalForms}</strong> forms held</span>
        <span><strong>{guide.complete.length}</strong> full sets</span>
      </div>
      <progress max={guide.totalForms} value={guide.firstByForm.size} aria-label="Distinct forms held" />
      <div className={styles.guideFilters} role="group" aria-label="Browse catalog families">
        {filters.map(([value,label]) => <button key={value} type="button" aria-pressed={filter === value}
          onClick={() => { setFilter(value); setPage(0); }}>{label}</button>)}
      </div>
      {family ? <>
        <div className={styles.guideFamily}>
          <strong>{family.name}</strong><span>{family.habitat}</span>
        </div>
        <div className={styles.guideStages}>
          {formsForFamily(family.id).map(form => {
            const card = guide.firstByForm.get(form.id);
            return card ? <button type="button" key={form.id}
              aria-label={`View stage ${form.stage} · ${card.manifest.name}`}
              onClick={() => { setOpen(false); onInspect(card.id); }}>
              <WildsCreatureThumbnail asset={card} className={styles.guidePortrait} />
              <small>Stage {form.stage}</small>
              <strong>{card.manifest.name}</strong>
            </button> : <div key={form.id}>
              <span aria-hidden="true">?</span>
              <small>Stage {form.stage}</small>
              <strong>Missing</strong>
            </div>;
          })}
        </div>
        {groups.length > 1 && <nav aria-label="Catalog family pages">
          <button aria-label="Previous family" type="button" disabled={!current} onClick={() => setPage(current - 1)}><Icons.chevronLeft size={18} /></button>
          <WildsPageJump label="Family number" page={current} pages={groups.length} onPage={setPage} />
          <button aria-label="Next family" type="button" disabled={current + 1 === groups.length} onClick={() => setPage(current + 1)}><Icons.chevronRight size={18} /></button>
        </nav>}
      </> : <p>{filter === "complete" ? "Hold all three stages of a family at once to complete a set." : "Families missing just one stage will appear here."}</p>}
    </div>}
  </section>;
}

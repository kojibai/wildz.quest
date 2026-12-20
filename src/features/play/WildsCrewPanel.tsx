"use client";
import { useWildsPageTurn } from "./use-wilds-page-turn";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import {Icons} from "@/components/icons";
import {crewExperiences, type CrewExperience, type HeldConditions} from "./companion-collection";
import {projectWildsTraversalCapabilities} from "./wilds-traversal-capabilities";
import {emptyAdventureCondition} from "./adventure/card-condition";
import {currentCreatureHistoryProjection} from "./living-card-proof";
import {isLivingCardAsset} from "./living-card-types";
import type { PortableCardAsset } from "./portable-card";
import type { WildsCrewMode } from "./wilds-crew-preferences";
import type { WildsCrewTravelHistory } from "./WildsCrewTravelJournal";
import { WildsCrewCreatureControls } from "./WildsCrewCreatureControls";
import {pageWildsCrewCards,selectWildsCrewCards,indexWildsCrewCards,type WildsCrewFilter,type WildsCrewSort} from "./wilds-crew-browser";
import {MAX_PAGE_OPTIONS, WildsPageJump} from "./WildsPageJump";
import styles from "./WildsCrewPanel.module.css";

// A bookmark for this campaign only. Always resolve it against the current admitted roster.
export type WildsCrewView = {
  owner: string;
  page: number;
  query: string;
  habitat?: string;
  experience?: CrewExperience;
  filter: WildsCrewFilter;
  sort: WildsCrewSort;
};

export function WildsCrewPanel({ owner, viewRef, cards, modes, leaderId, cardConditions, accompanyingAssetIds, reports = {}, onOpenCard, onModeChange, readHistory }: {
  owner?: string;
  leaderId?: string;
  cardConditions?: HeldConditions;
  viewRef?: RefObject<WildsCrewView | null>;
  cards: readonly PortableCardAsset[];
  reports?: Readonly<Record<string, string>>;
  modes: Readonly<Record<string, WildsCrewMode>>;
  accompanyingAssetIds: readonly string[];
  onOpenCard?: (id: string) => void;
  onModeChange: (assetId: string, mode: WildsCrewMode) => void;
  readHistory?: WildsCrewTravelHistory;
}) {
  const [initial] = useState(() => owner && viewRef?.current?.owner === owner ? viewRef.current : null);
  const [page, setPage] = useState(initial?.page ?? 0);
  const [query, setQuery] = useState(initial?.query ?? "");
  const [filter, setFilter] = useState<WildsCrewFilter>(initial?.filter ?? "all");
  const [sort, setSort] = useState<WildsCrewSort>(initial?.sort ?? "collection");
  const searchRef = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const entries = useMemo(() => indexWildsCrewCards(cards, cardConditions), [cards, cardConditions]);
  const leader = useMemo(() => {
    if (!leaderId) return null;
    const card = cards.find(asset => asset.id === leaderId);
    if (!card) return null;
    const condition = isLivingCardAsset(card) ? currentCreatureHistoryProjection(card).condition
      : cardConditions?.[card.id] ?? emptyAdventureCondition(card.id);
    return {id: card.id, capabilities: projectWildsTraversalCapabilities(card,condition).capabilities};
  }, [leaderId, cards, cardConditions]);
  const [experience, setExperience] = useState<CrewExperience | undefined>(initial?.experience);
  useEffect(() => {
    if (!experience) return;
    const selected = panel.current?.querySelector<HTMLElement>(`.${styles.shortcuts} button[aria-pressed="true"]`);
    const strip = selected?.parentElement;
    if (!selected || !strip || strip.scrollWidth <= strip.clientWidth) return;
    const button = selected.getBoundingClientRect(), bounds = strip.getBoundingClientRect();
    if (button.right > bounds.right) strip.scrollLeft += button.right - bounds.right + 2;
    else if (button.left < bounds.left) strip.scrollLeft -= bounds.left - button.left + 2;
  }, [experience]);
  const [region, setRegion] = useState(initial?.habitat ?? "");
  const habitat = entries.habitats.has(region) ? region : "";
  const matches = useMemo(() => selectWildsCrewCards({entries, query, habitat, experience, filter, sort, modes, accompanyingAssetIds}),
    [entries, query, habitat, experience, filter, sort, modes, accompanyingAssetIds]);
  const browse = pageWildsCrewCards(matches, page);
  useEffect(() => {
    if (owner && viewRef) viewRef.current = {owner, page: browse.page, query, habitat, experience, filter, sort};
  }, [owner, viewRef, browse.page, query, habitat, experience, filter, sort]);
  const accompanying = useMemo(() => new Set(accompanyingAssetIds), [accompanyingAssetIds]);
  const goToPage = (next: number) => {
    setPage(next);
    panel.current?.closest(".wilds-command-sheet-content")?.scrollTo(0, 0);
  };
  const pageTurn = useWildsPageTurn(browse.page, browse.pageCount, goToPage);
  const reset = () => {
    setQuery("");
    setFilter("all");
    setRegion("");
    setExperience(undefined);
    goToPage(0);
    searchRef.current?.focus();
  };
  return <div ref={panel} className={`wilds-command-content wilds-expedition-panel ${styles.panel}`}>
    {cards.length ? <div className={styles.browser}>
      <div className={styles.tools}>
        <div className={styles.search}>
          <Icons.search size={18} aria-hidden="true" />
          <input ref={searchRef} type="search" aria-label="Search creature crew" placeholder="Name, ability, stage 2…" value={query}
            onChange={event => {setQuery(event.target.value); goToPage(0);}} />
          {query ? <button type="button" aria-label="Clear creature search" onClick={() => {setQuery(""); goToPage(0); searchRef.current?.focus();}}><Icons.close size={16} aria-hidden="true" /></button> : null}
        </div>
        <label className={styles.sort}>
          <Icons.sliders size={17} aria-hidden="true" />
          <span aria-hidden="true">{sort === "collection" ? "Sort" : sort === "name" ? "A–Z" : sort === "rarity" ? "Rarity" : sort === "bond" ? "Bond" : "Newest"}</span>
          <select aria-label="Sort creature crew" value={sort} onChange={event => {setSort(event.target.value as WildsCrewSort); goToPage(0);}}>
            <option value="collection">Collection order</option><option value="name">Name A–Z</option><option value="newest">Newest</option><option value="rarity">Rarest first</option><option value="bond">Strongest bond</option>
          </select>
        </label>
      </div>
      <div className={styles.filters} data-regions={entries.habitats.size > 1} role="group" aria-label="Filter creature crew">
        {([["all","All"],["with-you","With you"],["roaming","Roam mode"]] as const).map(([value,label]) =>
          <button type="button" key={value} aria-pressed={filter === value}
            onClick={() => {setFilter(value); goToPage(0);}}>{label}</button>)}
        {entries.habitats.size > 1 && <label className={styles.region} data-active={!!habitat}>
          <span>{habitat || "Habitat"}</span><Icons.chevronDown size={13} aria-hidden="true" />
          <select aria-label="Filter by habitat" value={habitat} onChange={e => {setRegion(e.target.value); goToPage(0);}}>
            <option value="">All habitats · {entries.habitats.size}</option>
            {Array.from(entries.habitats, ([name, count]) => <option key={name} value={name}>{name} · {count}</option>)}
          </select>
        </label>}
      </div>
      <div className={styles.results}>
        <span role="status" aria-live="polite">{browse.total?`${browse.first}–${browse.last} of ${browse.total}`:"0"} creature{browse.total===1?"":"s"}{browse.total!==cards.length?` · ${cards.length} in crew`:""}</span>
        {browse.pageCount>1 ? <nav aria-label="Crew pages" className={styles.pagination}>
          <button type="button" aria-label="Previous crew page" disabled={browse.page===0} onClick={()=>goToPage(browse.page-1)}><Icons.chevronLeft size={18} aria-hidden="true" /></button>
          {browse.pageCount > MAX_PAGE_OPTIONS ? <WildsPageJump label="Crew page" page={browse.page} pages={browse.pageCount} onPage={goToPage} /> :
          <label><span aria-hidden="true">{browse.page + 1} / {browse.pageCount}</span><Icons.chevronDown size={14} aria-hidden="true" /><select aria-label="Crew page" value={browse.page} onChange={event=>goToPage(Number(event.target.value))}>
            {Array.from({length:browse.pageCount},(_,index)=><option key={index} value={index}>{index+1} / {browse.pageCount}</option>)}
          </select></label>}
          <button type="button" aria-label="Next crew page" disabled={browse.page===browse.pageCount-1} onClick={()=>goToPage(browse.page+1)}><Icons.chevronRight size={18} aria-hidden="true" /></button>
        </nav> : null}
      </div>
    </div> : null}
    {cards.length > 1 && <div className={styles.shortcuts} role="group" aria-label="Find companions by experience">
      {crewExperiences.map(term =>
        <button key={term} type="button" aria-pressed={experience === term}
          onClick={() => { setExperience(experience === term ? undefined : term); goToPage(0); }}>{term}</button>)}
    </div>}
    {cards.length === 0 ? <p className="wilds-expedition-empty">Your next companion begins the story. Find a creature to start your crew.</p> : browse.total===0 ? <div className={styles.empty}><Icons.search size={25} aria-hidden="true" /><strong>No creatures found.</strong><p>Try another name or switch back to all creatures.</p><button type="button" onClick={reset}>Show all creatures</button></div> : <div className={`wilds-expedition-list ${styles.grid}`} {...pageTurn}>
      {browse.cards.map(card => <WildsCrewCreatureControls compactPortrait key={card.id} leader={leader} condition={cardConditions?.[card.id]} card={card} mode={modes[card.id]}
        accompanying={accompanying.has(card.id)} report={reports[card.id]}
        onOpenCard={onOpenCard} onModeChange={onModeChange} readHistory={readHistory} />)}
    </div>}
    {browse.total > 0 ? <p className="wilds-expedition-footnote">Exploring companions record places in their travel journals and pause when they need care.</p> : null}
  </div>;
}

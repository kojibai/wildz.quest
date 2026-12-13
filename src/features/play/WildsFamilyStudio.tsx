"use client";

import {useMemo, useState} from "react";
import {canParentInWildzCrew} from "./living-lineage";
import type {WildzCrewCustody} from "../../lib/receiz/wildz-artifact-codec";
import type {FusionInheritance} from "./card-fusion";
import {fusionPlan, recoveryTime, REST_BEANS, SPARK_BEANS, type FusionReview} from "./fusion-plan";
import {isPlayableAsset, type PlayState} from "./game-state";
import {trailCard} from "./trail-roster";
import {companionQuery, companionSearch} from "./companion-collection";
import {isLivingCardAsset} from "./living-card-types";
import {currentCreatureHistoryProjection} from "./living-card-proof";
import {WildsCreatureThumbnail} from "./WildsCreatureThumbnail";
import {WildsPageJump} from "./WildsPageJump";
import styles from "./WildsInventory.module.css";

type Card = PlayState["inventory"][number];
type Pair = {parentAId:string; parentBId:string; inheritance:FusionInheritance; review:FusionReview};

export function WildsFamilyStudio({state,first,now,chooseFirst,create,buyBeans,owner,custody}:{
  owner:string;
  custody?:WildzCrewCustody|null;
  buyBeans?:(quantity:number)=>void;
  state:PlayState; first:Card; now:number; chooseFirst:(id:string)=>void; create:(pair:Pair)=>void;
}) {
  const [showFirst,setShowFirst]=useState(false);
  const [partner,setPartner]=useState("");
  const [inheritance,setInheritance]=useState<FusionInheritance>("balanced");
  const [confirmed,setConfirmed]=useState("");
  const [attempt,setAttempt]=useState<string|null>(null);
  const {inventory,adventureConditions}=state;
  const second=partner===first.id ? undefined : trailCard(inventory,partner);
  const playable=useMemo(()=>isPlayableAsset({inventory,adventureConditions},first.id)
    && (!second || isPlayableAsset({inventory,adventureConditions},second.id)),
    [inventory,adventureConditions,first,second]);
  const plan=second && fusionPlan(state,first,second,now);
  const issue=!playable ? "Choose two active creatures with vitality. Retired cards stay in your family tree."
    : !second ? "Choose a second parent. Any two species can pair."
    : !canParentInWildzCrew(first,owner,custody) ? `Choose a first parent in your care. This Vault can’t verify custody of ${first.manifest.name}.`
    : !canParentInWildzCrew(second,owner,custody) ? `Choose a partner in your care. This Vault can’t verify custody of ${second.manifest.name}.`
    : !plan?.valid ? "Check your Trail Bean and Spark balances." : "";
  const key=JSON.stringify([owner,plan?.review,inheritance,state.beans,state.fusionSparks]);
  const reviewing=confirmed===key;
  const last=state.actionHistory?.at(-1);
  const remaining=100-state.missionProgress;
  const until=Math.max(plan?.a??0,plan?.b??0);
  const cost=plan ? [!plan.spark?"1 Spark":"", plan.beans ? `${plan.beans} Trail Beans` : ""].filter(Boolean).join(" + ") : "";
  return <section className={styles.nest} aria-label="Create a fusion child">
    <header><strong>Grow your family</strong><span>{state.fusionSparks} {state.fusionSparks===1?"Spark":"Sparks"} · {state.beans} Trail Beans</span></header>
    <p>Earn 6 beans per capture and 4 per training session.</p>
    <div className={styles.progress}>
      <strong>Next free Spark</strong><span>{state.missionProgress} / 100</span>
      <progress max={100} value={state.missionProgress} aria-label="Expedition progress toward a free Spark"/>
      <p>{remaining} {remaining===1?"point":"points"} left. Capture +5 · Battle win +3 · Level up +2</p>
    </div>
    <div className={styles.pair}>
      {[first,second].map((card,i)=>{
        const growth=card && isLivingCardAsset(card) ? currentCreatureHistoryProjection(card) : null;
        const rest=card && Date.parse(state.fusionCooldowns[card.id] ?? "");
        return <div key={i}>
          {card ? <WildsCreatureThumbnail asset={card} className={styles.portrait}/> : <b aria-hidden="true">+</b>}
          <strong>{card?.manifest.name ?? "Choose a partner"}</strong>
          {growth && <small>Lv. {growth.level} · Bond {growth.bond}</small>}
          <small>{card ? rest && rest>now ? "Resting · "+recoveryTime(rest,now) : `Stage ${card.manifest.stage} · ${card.manifest.rarity}` : "Parent B"}</small>
        </div>;
      })}
    </div>
    <details onToggle={event=>{if(event.currentTarget.open)setShowFirst(true);}}><summary>Change first parent</summary>
      {showFirst && <FusionPicker cards={inventory} chosen={first} exclude={second?.id} choose={id=>{if(id)chooseFirst(id);}} first/>}
    </details>
    <FusionPicker cards={inventory} chosen={second} exclude={first.id} choose={setPartner}/>
    {issue ? <p role="status">{issue}</p> : plan && second && <>
      <label>Family influence
        <select value={inheritance} onChange={e=>setInheritance(e.target.value as FusionInheritance)}>
          <option value="balanced">Balanced</option>
          <option value="parent_a">{first.manifest.name}’s family</option>
          <option value="parent_b">{second.manifest.name}’s family</option>
        </select>
      </label>
      <p>{inheritance==="balanced" ? "The child takes one family line" : `The child follows ${(inheritance==="parent_a"?first:second).manifest.name}’s family`} and blends both parents’ colors and markings.</p>
      <div className={styles.review}>
        <strong>{reviewing ? "Confirm birth" : "Birth cost"} · {cost}</strong>
        {plan.spark>0 && <p>1 Spark costs {SPARK_BEANS} Trail Beans. Finish your expedition for a free Spark.</p>}
        {until>0 && <p>Early return · {REST_BEANS} per resting parent. Free in {recoveryTime(until,now)}.</p>}
        <p>Both parents stay with you and rest for 24 hours.</p>
        {plan.missing>0 ? <>
          <p role="status">Earn {plan.missing} more Trail Beans or complete the free requirements above.</p>
          {buyBeans ? <button type="button" className="button button-primary" onClick={()=>buyBeans(plan.missing)}>
            Get {plan.missing} Trail Bean{plan.missing===1?"":"s"} · ${(plan.shortfallCents/100).toFixed(2)}
          </button> : <small>Connect your wallet to buy the missing Beans.</small>}
        </> :
          reviewing && <p>After this birth · {Math.max(0,state.fusionSparks-1)} Sparks · {state.beans-plan.beans} Trail Beans</p>}
      </div>
      {!plan.missing && <button className="button button-primary" type="button" onClick={()=>{
        if(!reviewing){setConfirmed(key);return;}
        setAttempt(last?.id??"");
        setConfirmed("");
        create({parentAId:first.id,parentBId:second.id,inheritance,review:plan.review});
      }}>{reviewing ? "Confirm birth · "+cost : plan.spark ? "Review birth · Use "+cost : "Review birth"}</button>}
      {reviewing && <button type="button" className="button button-outline" onClick={()=>setConfirmed("")}>Edit pair</button>}
      {attempt!==null && last?.title==="fuse cards" && last.id!==attempt && <p role="status">{last.detail}</p>}
    </>}
  </section>;
}

function FusionPicker({cards, exclude, chosen, choose, first=false}: {
  first?:boolean; cards: PlayState["inventory"]; exclude?: string; chosen?: PlayState["inventory"][number]; choose: (id:string) => void;
}) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const search = useMemo(() => companionSearch(cards), [cards]);
  const candidates = useMemo(() => {
    const tokens = companionQuery(query);
    if (!tokens.length && !exclude) return cards;
    return cards.filter((card,i) => card.id !== exclude && (!tokens.length || search.matches(i,tokens)));
  }, [cards, exclude, query, search]);
  const size = 32, pages = Math.ceil(candidates.length / size), index = Math.max(0, Math.min(page, pages - 1));
  const visible = candidates.slice(index * size, (index+1) * size);
  return <div className={styles.fusionPicker}>
    <label>{first?"Parent A":"Parent B"}{cards.length > size && <input type="search" value={query} aria-label={first?"Find first parent":"Find a fusion parent"} placeholder="Name, species, level or stage"
      onChange={e => {setQuery(e.target.value); setPage(0); choose("");}} />}</label>
    {query.trim() && <small role="status">{candidates.length} {candidates.length===1?"match":"matches"}</small>}
    <select aria-label={first?"First fusion parent":"Second fusion parent"} value={chosen?.id ?? ""} onChange={e => choose(e.target.value)}>
      <option value="">{candidates.length ? "Choose a different card…" : "No matches"}</option>
      {(chosen && !visible.includes(chosen) ? [chosen, ...visible] : visible).map(card => <option key={card.id} value={card.id}>
        {card.manifest.name} · Stage {card.manifest.stage} · #{card.manifest.variant.traits.visualFingerprint.slice(-5)}</option>)}
    </select>
    {pages > 1 && <div className="wilds-vault-page-controls">
      <button type="button" aria-label="Previous parents" disabled={!index} onClick={() => setPage(index-1)}>‹</button>
      <WildsPageJump label="Fusion page" page={index} pages={pages} onPage={setPage} />
      <button type="button" aria-label="Next parents" disabled={index+1>=pages} onClick={() => setPage(index+1)}>›</button>
    </div>}
  </div>;
}

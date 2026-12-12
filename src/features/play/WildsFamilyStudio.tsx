"use client";

import {useMemo, useState} from "react";
import type {FusionInheritance} from "./card-fusion";
import {fusionPlan, recoveryTime, REST_BEANS, SPARK_BEANS, type FusionReview} from "./fusion-plan";
import {isPlayableAsset, type PlayState} from "./game-state";
import {trailCard} from "./trail-roster";
import {WildsCreatureThumbnail} from "./WildsCreatureThumbnail";
import {WildsPageJump} from "./WildsPageJump";
import styles from "./WildsInventory.module.css";

type Card = PlayState["inventory"][number];
type Pair = {parentAId:string; parentBId:string; inheritance:FusionInheritance; review:FusionReview};

export function WildsFamilyStudio({state,first,now,chooseFirst,create}:{
  state:PlayState; first:Card; now:number; chooseFirst:(id:string)=>void; create:(pair:Pair)=>void;
}) {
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
    : first.manifest.ownerReceizId!==second.manifest.ownerReceizId ? "These cards carry different original owners. Choose two with the same recorded owner."
    : !plan?.valid ? "Check your Trail Bean and Spark balances." : "";
  const key=JSON.stringify([plan?.review,inheritance,state.beans,state.fusionSparks]);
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
      <p>{remaining} points left. Capture +5 · Battle win +3 · Level up +2</p>
    </div>
    <div className={styles.pair}>
      {[first,second].map((card,i)=>{
        const rest=card && Date.parse(state.fusionCooldowns[card.id] ?? "");
        return <div key={i}>
          {card ? <WildsCreatureThumbnail asset={card} className={styles.portrait}/> : <b aria-hidden="true">+</b>}
          <strong>{card?.manifest.name ?? "Choose a partner"}</strong>
          <small>{card ? rest && rest>now ? "Resting · "+recoveryTime(rest,now) : `Stage ${card.manifest.stage} · ${card.manifest.rarity}` : "Parent B"}</small>
        </div>;
      })}
    </div>
    <details><summary>Change first parent</summary>
      <FusionPicker cards={inventory} chosen={first} exclude={second?.id} choose={id=>{if(id)chooseFirst(id);}} first/>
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
        {plan.spark>0 && <p>{until ? `Spark · ${SPARK_BEANS} beans. ` : ""}Finish your expedition for a free Spark.</p>}
        {until>0 && <p>Early return · {REST_BEANS} per resting parent. Free in {recoveryTime(until,now)}.</p>}
        <p>Both parents stay with you and rest for 24 hours.</p>
        {plan.missing>0 ? <p role="status">Earn {plan.missing} more beans or complete the free requirements above. <small>Card preview · ${(plan.shortfallCents/100).toFixed(2)} shortfall · Checkout unavailable</small></p> :
          reviewing && <p>After this birth · {Math.max(0,state.fusionSparks-1)} Sparks · {state.beans-plan.beans} Trail Beans</p>}
      </div>
      {!plan.missing && <button className="button button-primary" type="button" onClick={()=>{
        if(!reviewing){setConfirmed(key);return;}
        setAttempt(last?.id??"");
        setConfirmed("");
        create({parentAId:first.id,parentBId:second.id,inheritance,review:plan.review});
      }}>{reviewing ? "Confirm · "+cost : "Review birth"}</button>}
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
  const candidates = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return cards.filter(({id, manifest}) => id !== exclude && (!needle ||
      manifest.name.toLowerCase().includes(needle) || manifest.species.toLowerCase().includes(needle)
      || manifest.variant.traits.visualFingerprint.toLowerCase().includes(needle)));
  }, [cards, exclude, query]);
  const size = 32, pages = Math.ceil(candidates.length / size), index = Math.max(0, Math.min(page, pages - 1));
  const visible = candidates.slice(index * size, (index+1) * size);
  return <div className={styles.fusionPicker}>
    <label>{first?"Parent A":"Parent B"}{cards.length > size && <input type="search" value={query} aria-label={first?"Find first parent":"Find a fusion parent"} placeholder="Name, species or fingerprint"
      onChange={e => {setQuery(e.target.value); setPage(0); choose("");}} />}</label>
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

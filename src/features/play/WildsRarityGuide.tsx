"use client";

import { useState } from "react";
import { encounterOdds } from "./kai-encounter-affinity";
import type { HotspotCover } from "./hidden-hotspots";
import { oddsLabel, wildsOdds, wildsTiers } from "./wilds-rarity";
import styles from "./WildsInventory.module.css";

const covers:HotspotCover[] = ["grass","flowers","tree","rock","cave","water","energy"];
export function WildsRarityGuide() {
  const [area,setArea] = useState("");
  const [layer,cover] = area.split("/");
  const odds = cover ? encounterOdds({cover:cover as HotspotCover,layer:layer === "air" ? "air" : "ground"}) : wildsOdds;
  return <details className={styles.rarityGuide}>
    <summary>Find &amp; evolution odds</summary>
    <select aria-label="View odds by habitat" value={area} onChange={e=>setArea(e.target.value)}>
      <option value="">All tiers · base odds</option>
      {["ground","air"].map(place=><optgroup key={place} label={place==="air" ? "Sky" : "Land & water"}>
        {covers.filter(name=>place!=="air" || name!=="water").map(name=>
          <option key={name} value={place+"/"+name}>{place==="air" ? "Sky · " : ""}{name[0]!.toUpperCase()+name.slice(1)}</option>)}
      </optgroup>)}
    </select>
    <dl>{wildsTiers.map(tier=><div key={tier}><dt>{tier}</dt>
      <dd>{!odds[tier] ? "Unavailable" : tier==="trail" ? (odds[tier]/10000).toFixed(4)+"%" : oddsLabel(tier)}</dd>
    </div>)}</dl>
    <p>1/1 means one of a kind. Even two Trail creatures have their own stories. These odds show how often you can find each tier.</p>
    <p>Each new wild site gives one tier draw per explorer. Returning or changing the time won’t reroll it. Unavailable tiers go to Trail. The odds cover all finishes within a tier.</p>
    <p>After level and bond requirements are met, each new growth milestone gives one chance at the next form’s base tier odds. A successful unlock stays ready.</p>
    <p>These are current chances, not historical counts or guarantees. Earlier cards keep their original rarity.</p>
  </details>;
}

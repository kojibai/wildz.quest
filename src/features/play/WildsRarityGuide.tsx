"use client";

import { useState } from "react";
import { encounterOdds } from "./kai-encounter-affinity";
import type { HotspotCover } from "./hidden-hotspots";
import { oddsLabel, wildsOdds, wildsTiers } from "./wilds-rarity";
import styles from "./WildsInventory.module.css";

const covers:HotspotCover[] = ["grass","flowers","tree","rock","cave","water","energy"];
export function WildsRarityGuide({name, gesture}: {name?: string; gesture?: string}) {
  const [area,setArea] = useState("");
  const [layer,cover] = area.split("/");
  const odds = cover ? encounterOdds({cover:cover as HotspotCover,layer:layer === "air" ? "air" : "ground"}) : wildsOdds;
  return <details className={styles.rarityGuide}>
    <summary>Find &amp; evolution odds</summary>
    <p className={styles.identity}><strong>One of one, from Trail to Eternal</strong>
      {name ? <>You might meet another {name}. You’ll never meet another me. My Kai Pulse came just once. It helped shape my genome, from my markings to my {gesture || "little quirks"}.</>
        : <>Every creature is 1/1. The Kai Pulse that shaped its genome comes just once. Even creatures with the same name have a mix of traits all their own.</>}</p>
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
    <p><strong>Out in the wild</strong>These odds tell you how often you’ll meet a creature of each tier. Each new spot gives you one roll. Visiting again or changing the clock keeps the same result.</p>
    <p><strong>Growing together</strong>Reach the level and bond your creature needs. Each new growth milestone gives you a shot at evolution using the next form’s base odds. Once unlocked, it stays ready.</p>
    <p>All finishes count toward their tier. If a tier can’t appear here, its share goes to Trail. Earlier cards keep their original rarity.</p>
  </details>;
}

"use client";

import {useMemo, useState} from "react";
import {Icons} from "@/components/icons";
import {heldFamily} from "./companion-collection";
import type {PortableCardAsset} from "./portable-card";
import {isLivingCardAsset} from "./living-card-types";
import {WildsCreatureThumbnail} from "./WildsCreatureThumbnail";
import {WildsPageJump} from "./WildsPageJump";
import styles from "./WildsInventory.module.css";

const pageSize = 4;

export function WildsCardFamily({card, inventory, onInspect}: {
  card: PortableCardAsset;
  inventory: readonly PortableCardAsset[];
  onInspect: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const family = useMemo(() => open ? heldFamily(card, inventory) : [], [open, card, inventory]);
  const parents = card.manifest.lineage.parentAssetIds?.length ?? 0;
  const children = isLivingCardAsset(card) ? card.manifest.lineage.childAssetIds.length : 0;
  if (!parents && !children) return null;
  const pages = Math.ceil(family.length / pageSize);
  const page = Math.max(0,Math.min(index,pages-1));
  const missing = parents + children - family.filter(link => link.relation === "Child" || link.relation === "Parent").length;
  return <details className={styles.family} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Family tree <span>{[parents ? `${parents} parents` : "", children ? `${children} ${children === 1 ? "child" : "children"}` : ""].filter(Boolean).join(" · ")}</span></summary>
    {open && <>
      {family.slice(page*pageSize, (page+1)*pageSize).map(({asset,relation}) =>
        <button className={styles.relative} type="button" key={asset.id} onClick={() => onInspect(asset.id)}>
          <WildsCreatureThumbnail asset={asset} className={styles.relativeArt}/>
          <span><small>{relation} · Stage {asset.manifest.stage}</small><strong>{asset.manifest.name}</strong></span>
          <Icons.chevronRight size={16} aria-hidden="true"/>
        </button>)}
      {missing > 0 && <p>{missing === 1 ? "One relative is" : `${missing} relatives are`} outside this Vault.</p>}
      {pages > 1 && <nav aria-label="Family pages">
        <button type="button" aria-label="Previous family page" disabled={!page} onClick={() => setIndex(page - 1)}><Icons.chevronLeft size={16}/></button>
        <WildsPageJump label="Family page" page={page} pages={pages} onPage={setIndex}/>
        <button type="button" aria-label="Next family page" disabled={page+1 === pages} onClick={() => setIndex(page + 1)}><Icons.chevronRight size={16}/></button>
      </nav>}
    </>}
  </details>;
}

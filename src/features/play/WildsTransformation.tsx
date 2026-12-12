"use client";

import { useMemo, useState, type CSSProperties } from "react";
import type { PlayState, WildsInput } from "./game-state";
import { WildsCard } from "./WildsCard";
import { growthMoment, previousGrowthPortrait } from "./wilds-growth-moment";
import { isLivingCardAsset } from "./living-card-types";
import type { PortableCardAsset } from "./portable-card";
import { inheritedCreatureColor } from "./wilds-inherited-color";
import styles from "./WildsTransformation.module.css";

export function WildsTransformation({ state, onInput, previousInventory }: {
  state: PlayState;
  onInput: (input: WildsInput) => void;
  previousInventory?: readonly PortableCardAsset[];
}) {
  const request = state.transformation;
  const [replay, setReplay] = useState(0);
  const asset = useMemo(() => request && state.inventory.find(candidate => candidate.id === request.assetId),
    [request, state.inventory]);
  const change = useMemo(() => {
    if (!asset || !request || !isLivingCardAsset(asset)) return null;
    const moment = growthMoment(asset);
    if (moment?.kind !== "evolved" || moment.current.revision !== request.toRevision ||
        moment.prior.revision !== request.fromRevision) return null;
    return {...moment, previous: previousGrowthPortrait(asset, previousInventory)};
  }, [asset, request, previousInventory]);
  if (!request) return null;
  const finish = () => onInput({ type: "finish-transformation" });
  const palette = asset?.manifest.variant.traits.palette;
  return (
    <div className={`wilds-ceremony-backdrop ${styles.backdrop}`} role="presentation">
      <section aria-label="Living card transformation" aria-live="assertive" aria-modal="true"
        className={`wilds-ceremony ${styles.ceremony}`} role="dialog"
        style={palette ? {"--aura": inheritedCreatureColor(palette.glow)} as CSSProperties : undefined}>
        <div className={styles.copy}>
          <span>{change?.label ?? "Your collection"}</span>
          <h2>{asset?.manifest.name ?? "Companion unavailable"}</h2>
          {change && <>
            <p>{change.current.reason.label}</p>
            {change.changes.length > 0 && <dl aria-label="Changes in strength">
              {change.changes.map(({stat, delta}) => <div key={stat}>
                <dt>{stat}</dt><dd>{delta > 0 ? "+" : ""}{delta}</dd>
              </div>)}
            </dl>}
            {change.gained.length > 0 && <p>Learned <strong>{change.gained.join(" · ")}</strong></p>}
          </>}
        </div>
        {asset && <div className={styles.showcase}>
          <WildsCard asset={asset} previousPortrait={change?.previous} replay={replay} />
        </div>}
        <div className={styles.controls}>
          {change?.previous && <button className={styles.replay} type="button" aria-label="Replay transformation"
            onClick={() => setReplay(value => value+1)}>↻</button>}
          <button autoFocus className="button button-primary" onClick={finish} type="button">Continue the journey</button>
        </div>
      </section>
    </div>
  );
}

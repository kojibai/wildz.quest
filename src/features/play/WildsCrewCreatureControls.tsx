"use client";
import { Icons } from "@/components/icons";
import type { PortableCardAsset } from "./portable-card";
import type { WildsCrewMode } from "./wilds-crew-preferences";
import { WildsCrewTravelJournal, type WildsCrewTravelHistory } from "./WildsCrewTravelJournal";
import {WildsCreatureThumbnail} from "./WildsCreatureThumbnail";
import {isLivingCardAsset} from "./living-card-types";
import {currentCreatureHistoryProjection} from "./living-card-proof";
import styles from "./WildsCrewPanel.module.css";

/** Both Vault and the HUD issue commands to the campaign's expedition controller. */
export function WildsCrewCreatureControls({ card, mode, accompanying, report, disabled = false, onOpenCard, onModeChange, readHistory }: {
  card: PortableCardAsset;
  mode?: WildsCrewMode;
  accompanying: boolean;
  report?: string;
  disabled?: boolean;
  onOpenCard?: (id: string) => void;
  onModeChange: (assetId: string, mode: WildsCrewMode) => void;
  readHistory?: WildsCrewTravelHistory;
}) {
  const progress = isLivingCardAsset(card) ? currentCreatureHistoryProjection(card) : null;
  const { name, species, rarity } = card.manifest;
  return <fieldset className={`wilds-expedition-card ${styles.card}`} data-accompanying={accompanying} aria-label={name}>
    <div className={styles.identity}>
      <WildsCreatureThumbnail asset={card} className={styles.portrait} />
      <div>
        <small>{accompanying ? "With you" : mode === "roam" ? "Roam mode" : "Trail companion"}</small>
        <strong>{name}</strong>
        <span>{species} <b>{rarity}</b></span>
        {onOpenCard && <span className={styles.progress}>Lv. {progress?.level ?? 1} · Stage {card.manifest.stage}{progress ? ` · Bond ${progress.bond}` : ""}</span>}
      </div>
      {onOpenCard && <button className={styles.cardLink} type="button" aria-label={`Open ${name} in Vault`}
        onClick={() => onOpenCard(card.id)}><Icons.chevronRight size={19} aria-hidden="true" /></button>}
    </div>
    <div role="group" aria-label={`${card.manifest.name} movement`} className="wilds-expedition-actions">
      {(["follow", "roam"] as const).map(value => <button key={value} disabled={disabled} type="button" aria-pressed={mode === value}
        onClick={() => onModeChange(card.id, value)}>
        {value === "follow" ? <Icons.home size={17} aria-hidden="true" /> : <Icons.map size={17} aria-hidden="true" />}
        <span>{value === "follow" ? "Follow / recall" : "Roam & explore"}</span>
      </button>)}
    </div>
    <small className="wilds-expedition-status" role="status"><i aria-hidden="true" />{report ?? (disabled ? "This creature’s living journey has ended." : mode === "roam" ? "Preparing this creature’s exploration journey." : !accompanying ? "Ready to set out from your location." : mode === "follow" ? "Returning to travel beside you." : "Travelling beside you.")}</small>
    {readHistory ? <WildsCrewTravelJournal key={`${card.manifest.ownerReceizId}:${card.id}:${card.proof.digest}`} assetId={card.id} name={card.manifest.name} readHistory={readHistory} /> : null}
  </fieldset>;
}

"use client";
import type { WildsHomeAction, WildsHomeLife as HomeLife } from "./wilds-home-life";
import {companionCare, companionTemperament} from "./companion-collection";
import {WildsCreatureThumbnail} from "./WildsCreatureThumbnail";
import {creatureForm} from "./creature-catalog";
import styles from "./WildsWorldStories.module.css";

export function WildsHomeLife({ home, onAction }: { home: HomeLife; onAction: (action: WildsHomeAction, structureId: string, companionId?: string) => void }) {
  const guest = home.companion?.card;
  const card = guest && guest.id === home.companion?.id ? guest : null;
  const care = card && companionCare(card);
  const habitat = card && creatureForm(card.manifest.formId)?.habitat;
  return <section className={styles.story} aria-label="Home activities">
    <span className={styles.eyebrow}>Today at home</span>
    <h4>{home.title}</h4><p>{home.routine}</p>
    {card ? <div className={styles.guest}>
      <WildsCreatureThumbnail asset={card} className={styles.guestPortrait}/>
      <div><strong>{card.manifest.name}</strong>
        <p className={styles.note}>{companionTemperament(card)} · {care ? `${care} · Plan a quiet rest together.` : habitat}</p>
      </div>
    </div> : home.companion && <p className={styles.note}>Today’s companion · {home.companion.name}</p>}
    <div className={styles.actions}>{home.activities.map(activity => <button key={activity.action} type="button" onClick={() => onAction(activity.action, activity.structureId, home.companion?.id)}>
      <strong>{activity.label}</strong><span>{activity.reason}</span>
    </button>)}</div>
  </section>;
}

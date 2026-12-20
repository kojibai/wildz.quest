import { Flame, FlameKindling, Droplets, X } from "lucide-react";
import styles from "./WildsCampControls.module.css";
import {WildzCommandInsight} from "./WildzCommandInsight";
import {trailStatus,type CampAction,type CampKit,type TrailConditions} from "./wilds-trail-light";

export function WildsCampControls({timber,lighting,kit,conditions,act,notice,track}:{
  track?:()=>void; timber:boolean; lighting:boolean; kit:CampKit; conditions:TrailConditions; act:(action:CampAction)=>void; notice:string;
}) {
  const {near,fire,dry,torch,flashlight}=trailStatus(kit,conditions);
  const ready=dry && conditions.handsFree;
  const title=torch?"Torch lit":flashlight?"Flashlight equipped":fire?"Bonfire burning":kit.kindling?"Kindling ready":"Fire & light";
  const help=!conditions.handsFree?"Free your hands to carry a light."
    :torch?"Your torch burns for 48 pulses. Swimming puts it out."
    :fire?(near?"Light a stick in the flames to take the fire with you.":"Return to the bonfire to light a stick.")
    :!dry?"Find dry ground outdoors to build a bonfire."
    :kit.kindling?"Build a bonfire here, then light a stick to carry.":"Gather fallen sticks for a bonfire. Your building wood stays in your satchel.";
  return <WildzCommandInsight label="Trail lights" value={title} detail={help}>
    {!fire && <button type="button" disabled={!ready} onClick={()=>act(kit.kindling?"build":"gather")}>
      {kit.kindling?"Build bonfire":"Gather kindling"}</button>}
    {fire && !near && track && <button type="button" onClick={track}>Find bonfire</button>}
    {near && !torch && <button type="button" disabled={!ready || !timber || lighting} onClick={()=>act("light")}>{lighting?"Lighting…":timber?"Light a stick · 1 timber":"Need 1 timber"}</button>}
    {near && <button type="button" onClick={()=>act("douse")}>Put out bonfire</button>}
    {torch || flashlight ? <button type="button" onClick={()=>act("stow")}>{torch?"Put out torch":"Stow flashlight"}</button>
      : conditions.earned ? <button type="button" disabled={!conditions.handsFree} onClick={()=>act("equip")}>Equip flashlight</button>
      : <small>Finish your first Living Expedition to earn the First Light flashlight.</small>}
    {notice && <small role="status">{notice}</small>}
  </WildzCommandInsight>;
}

// The satchel starts the sequence. Project the next step from the live kit
// so movement, water and expiry cannot leave an old action on screen.
export function WildsCampHud({timber,lighting,kit,conditions,act,notice,close}:{
  timber:boolean; lighting:boolean; kit:CampKit; conditions:TrailConditions; act:(action:CampAction)=>void; notice:string; close:()=>void;
}) {
  const {near,fire,dry,torch}=trailStatus(kit,conditions);
  if (fire ? !near : !kit.kindling) return null;
  const action = !fire ? "build" : torch ? "stow" : "light";
  const label = action==="build" ? "Build bonfire" : action==="stow" ? "Put out torch" :lighting?"Lighting…":timber?"Light a stick · 1 timber":"Need 1 timber";
  const ActionIcon = action==="build" ? FlameKindling : Flame;
  const reason = action==="stow" ? "" : !conditions.handsFree ? "Free your hands first."
    : !dry ? "Move to dry ground." : notice;
  return <div className={styles.actions} role="group" aria-label="Trail lights">
    <button type="button" className={styles.primary} disabled={lighting || (action==="light" && !timber) || (action!=="stow" && (!conditions.handsFree || !dry))}
      onClick={()=>act(action)}>
      <ActionIcon size={18} aria-hidden="true"/>{label}
    </button>
    {near && <button type="button" aria-label="Put out bonfire" title="Put out bonfire" onClick={()=>act("douse")}>
      <Droplets size={18} aria-hidden="true"/>
    </button>}
    <button type="button" aria-label="Close trail lights" onClick={close}><X size={18} aria-hidden="true"/></button>
    {reason && <small role="status">{reason}</small>}
  </div>;
}

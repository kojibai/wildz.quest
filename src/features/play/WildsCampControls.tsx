import {WildzCommandInsight} from "./WildzCommandInsight";
import {trailStatus,type CampAction,type CampKit,type TrailConditions} from "./wilds-trail-light";

export function WildsCampControls({kit,conditions,act,notice,track}:{
  track?:()=>void; kit:CampKit; conditions:TrailConditions; act:(action:CampAction)=>void; notice:string;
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
    {near && !torch && <button type="button" disabled={!ready} onClick={()=>act("light")}>Light a stick</button>}
    {near && <button type="button" onClick={()=>act("douse")}>Put out bonfire</button>}
    {torch || flashlight ? <button type="button" onClick={()=>act("stow")}>{torch?"Put out torch":"Stow flashlight"}</button>
      : conditions.earned ? <button type="button" disabled={!conditions.handsFree} onClick={()=>act("equip")}>Equip flashlight</button>
      : <small>Finish your first Living Expedition to earn the First Light flashlight.</small>}
    {notice && <small role="status">{notice}</small>}
  </WildzCommandInsight>;
}

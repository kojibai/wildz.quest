"use client";
import {useEffect,useState} from "react";
import {isFaceFit,type FaceFit} from "./face-fit";
import {fitPortrait} from "./fit-portrait";
import {WildzPrice} from "../market/WildzPrice";
import {ArrowLeft} from "lucide-react";
import type {StudioProps} from "./ExplorerStudio";
import {StudioPurchase,readPhotoPass,studioRequest} from "./StudioPurchase";
import {PHOTO_FACE_CENTS,type StudioCart} from "./primary";
import {defaultContinuityDatabase as db} from "../../lib/receiz/wildz-active-identity";
import {authorizeWildsWalletReadWithIdentity} from "../play/wallet/wilds-wallet-read-authorization";
import css from "./studio.module.css";

export const portraitKey=(scope:string)=>"wildz:studio:portrait:"+scope;
type Member={premium:boolean;picture?:string};
async function membership(cart:StudioCart,owner:string,keyId:string):Promise<Member>{
  if(!await authorizeWildsWalletReadWithIdentity(keyId))throw Error("Reconnect your wallet to check Premium.");
  return studioRequest(owner,keyId,cart,"portrait");
}
export async function reopenPortrait(image:unknown,owner:string,keyId:string,character:StudioProps["character"]){
  const legacy=typeof image==="string" && image.startsWith("data:image/jpeg;base64,") && image.length<=220000;
  if(!legacy && !isFaceFit(image))return;
  if(!await readPhotoPass(keyId,owner)){
    const member=await membership({character,ids:[],photo:true,cents:PHOTO_FACE_CENTS},owner,keyId);
    if(!member.premium)return;
  }
  if(isFaceFit(image))return image;
  if(legacy)return (await fitPortrait(image))??undefined;
}

export function PhotoFace({avatar,character,keyId,ownerHandle,scope,busy,onBusy,onPreview,onApply,back,equipped,resuming}:StudioProps & {
  resuming?:boolean;busy:boolean;onBusy(value:boolean):void;onPreview(value?:FaceFit):void;onApply(value?:FaceFit):void;back():void;
}) {
  const cart:StudioCart={character,ids:[],photo:true,cents:PHOTO_FACE_CENTS};
  const [member,setMember]=useState<Member>();
  const [owned,setOwned]=useState<boolean>();
  const [notice,setNotice]=useState("");
  const [src,setSrc]=useState(avatar??"");
  const [fitted,setFitted]=useState<FaceFit>();
  const [fitStatus,setFitStatus]=useState("");
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    let active=true;
    void readPhotoPass(keyId,ownerHandle).then(pass=>{if(active)setOwned(pass);}).catch(()=>{if(active)setNotice("Couldn’t open the saved upgrade.");});
    void membership({character,ids:[],photo:true,cents:PHOTO_FACE_CENTS},ownerHandle,keyId)
      .then(result=>{if(active)setMember(result);}).catch(()=>{if(active)setNotice("Couldn’t check Receiz Premium. Reconnect before purchasing.");});
    return ()=>{active=false;};
  },[ownerHandle,keyId,character,retry]);
  useEffect(()=>{
    setFitted(undefined);
    onPreview(undefined);
    if(!src)return;
    const controller=new AbortController();
    setFitStatus("Fitting your 3D features on this device…");
    void fitPortrait(src,controller.signal).then(fit=>{
      if(controller.signal.aborted)return;
      if(!fit){setFitStatus("Choose a clear photo with one face looking forward.");return;}
      setFitted(fit);
      onPreview(fit);
      setFitStatus("Face fitted. Rotate your explorer to see the profile.");
    }).catch(()=>{if(!controller.signal.aborted)setFitStatus("Couldn’t fit this photo. Try again or choose another portrait.");});
    return ()=>controller.abort();
  },[src,onPreview,retry]);
  async function apply(value?:FaceFit){
    onBusy(true);
    try{
      await db.transaction(["meta"],"readwrite",tx=>value?tx.put("meta",value,portraitKey(scope)):tx.delete("meta",portraitKey(scope)));
      onApply(value);
    } catch {setNotice("Couldn’t save this fit. Your current face is unchanged.");}
    finally{onBusy(false);}
  }
  return <><div className={css.house}>
    <button className={css.back} disabled={busy} onClick={back}><ArrowLeft size={18}/> Back to studio</button>
    <strong>{owned?"Owned":member?.premium?"Included with Receiz Premium":<><WildzPrice phiFirst cents={PHOTO_FACE_CENTS}/> once · Free with Receiz Premium</>}</strong>
    <small>Choose a front-facing photo. Your 3D face is shaped on this device. You can change it anytime.</small>
    <div className={css.photos}>
      <button disabled={busy||!avatar||src===avatar} aria-pressed={src===avatar} onClick={()=>{setFitted(undefined);setSrc(avatar!);}}>Wildz</button>
      <button disabled={busy||!member?.picture||src===member.picture} aria-pressed={src===member?.picture} onClick={()=>{setFitted(undefined);setSrc(member!.picture!);}}>Receiz</button>
    </div>
    {!src && <p>Choose a Receiz photo or add a picture in Edit profile.</p>}
    {src && <p role="status">{fitStatus}</p>}
    {src && !fitted && fitStatus.includes("Couldn’t") && <button disabled={busy} onClick={()=>setRetry(retry+1)}>Retry face fit</button>}
    {notice&&<p role="status">{notice}</p>}
    {equipped?.portrait&&<button disabled={busy} onClick={()=>apply()}>Restore original face</button>}
  </div>
  {owned||member?.premium ? <footer><div><button className={css.primary} disabled={busy||!fitted} onClick={()=>apply(fitted)}>Wear this face</button></div></footer>
    : owned===false && member && (fitted || resuming) ? <StudioPurchase resuming={resuming} cart={cart} selection={{}} owner={ownerHandle} scope={scope} keyId={keyId} busy={busy} onBusy={onBusy}
      onComplete={()=>{setOwned(true);setNotice("Photo Face is yours. Apply your fit below.");}}/>
    : <footer><div><button className={css.primary} disabled={busy||!!member&&owned!==undefined||!notice} onClick={()=>{setNotice("");setRetry(retry+1);}}>{member&&owned!==undefined?"Choose a photo":notice?"Retry":"Checking Premium…"}</button></div></footer>}
  </>;
}

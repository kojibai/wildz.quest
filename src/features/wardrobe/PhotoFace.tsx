"use client";
import {useEffect,useState} from "react";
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
  if(typeof image!=="string"||!image.startsWith("data:image/jpeg;base64,")||image.length>220000)return;
  if(await readPhotoPass(keyId,owner))return image;
  const member=await membership({character,ids:[],photo:true,cents:PHOTO_FACE_CENTS},owner,keyId);
  return member.premium ? image : undefined;
}

type FaceDetector = new(options:object)=>{detect(image:HTMLImageElement):Promise<{boundingBox:DOMRect}[]>};
export function PhotoFace({avatar,character,keyId,ownerHandle,scope,busy,onBusy,onPreview,onApply,back,equipped}:StudioProps & {
  busy:boolean;onBusy(value:boolean):void;onPreview(value?:string):void;onApply(value?:string):void;back():void;
}) {
  const cart:StudioCart={character,ids:[],photo:true,cents:PHOTO_FACE_CENTS};
  const [member,setMember]=useState<Member>();
  const [owned,setOwned]=useState<boolean>();
  const [notice,setNotice]=useState("");
  const [src,setSrc]=useState(avatar??"");
  const [image,setImage]=useState<HTMLImageElement>();
  const [crop,setCrop]=useState({x:.5,y:.48,size:.76});
  const [fitted,setFitted]=useState<string>();
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    let active=true;
    void readPhotoPass(keyId,ownerHandle).then(pass=>{if(active)setOwned(pass);}).catch(()=>{if(active)setNotice("Couldn’t open the saved upgrade.");});
    void membership({character,ids:[],photo:true,cents:PHOTO_FACE_CENTS},ownerHandle,keyId)
      .then(result=>{if(active)setMember(result);}).catch(()=>{if(active)setNotice("Couldn’t check Receiz Premium. Reconnect before purchasing.");});
    return ()=>{active=false;};
  },[ownerHandle,keyId,character,retry]);
  useEffect(()=>{
    setImage(undefined);setFitted(undefined);onPreview(undefined);
    if(!src)return;
    let active=true;
    const photo=new Image();
    photo.crossOrigin="anonymous"; photo.referrerPolicy="no-referrer";
    photo.src=src;
    void photo.decode().then(async()=>{
      if(!active)return;
      const Detector=(window as typeof window & {FaceDetector?:FaceDetector}).FaceDetector;
      const boxes=Detector ? await new Detector({maxDetectedFaces:2}).detect(photo).catch(()=>undefined) : undefined;
      if(!active)return;
      if(boxes && boxes.length!==1){setNotice("Choose a picture with one face looking forward.");return;}
      const box=boxes?.[0]?.boundingBox;
      setCrop(box?{x:(box.x+box.width/2)/photo.width,y:(box.y+box.height/2)/photo.height,
        size:Math.min(1,box.height*1.12/Math.min(photo.width,photo.height))}:{x:.5,y:.48,size:.76});
      setImage(photo);
    }).catch(()=>{if(active)setNotice("Couldn’t open that photo. Try uploading it in Profile.");});
    return ()=>{active=false;};
  },[src,onPreview]);
  useEffect(()=>{
    if(!image)return;
    const timer=setTimeout(()=>{
      const canvas=document.createElement("canvas");canvas.width=canvas.height=320;
      const ctx=canvas.getContext("2d"); if(!ctx)return;
      const size=Math.min(image.width,image.height)*crop.size;
      ctx.drawImage(image,Math.max(0,Math.min(image.width-size,image.width*crop.x-size/2)),
        Math.max(0,Math.min(image.height-size,image.height*crop.y-size/2)),size,size,0,0,320,320);
      const result=canvas.toDataURL("image/jpeg",.88);
      setFitted(result);onPreview(result);
    },70);
    return ()=>clearTimeout(timer);
  },[image,crop,onPreview]);
  async function apply(value?:string){
    onBusy(true);
    try{
      await db.transaction(["meta"],"readwrite",tx=>value?tx.put("meta",value,portraitKey(scope)):tx.delete("meta",portraitKey(scope)));
      onApply(value);
    } catch {setNotice("Couldn’t save this fit. Your current face is unchanged.");}
    finally{onBusy(false);}
  }
  return <><div className={css.house}>
    <button className={css.back} disabled={busy} onClick={back}><ArrowLeft size={18}/> Back to studio</button>
    <strong>{owned?"Owned":member?.premium?"Included with Receiz Premium":<><WildzPrice cents={PHOTO_FACE_CENTS}/> once · Free with Receiz Premium</>}</strong>
    <small>Use your own front-facing portrait. The fit stays on this device. Change photos anytime.</small>
    <div className={css.photos}>
      <button disabled={busy||!avatar} aria-pressed={src===avatar} onClick={()=>setSrc(avatar!)}>Wildz</button>
      <button disabled={busy||!member?.picture} aria-pressed={src===member?.picture} onClick={()=>setSrc(member!.picture!)}>Receiz</button>
    </div>
    {!src && <p>Choose a Receiz photo or add a picture in Edit profile.</p>}
    {image && (["size","x","y"] as const).map(k=><label key={k}>{k==="size"?"Fit":k==="x"?"Horizontal":"Vertical"}
      <input type="range" disabled={busy} min={k==="size"?.24:0} max={1} step={.01} value={crop[k]}
        onChange={e=>setCrop({...crop,[k]:Number(e.currentTarget.value)})}/></label>)}
    {notice&&<p role="status">{notice}</p>}
    {equipped?.portrait&&<button disabled={busy} onClick={()=>apply()}>Restore original face</button>}
  </div>
  {owned||member?.premium ? <footer><div><button className={css.primary} disabled={busy||!fitted} onClick={()=>apply(fitted)}>Wear this face</button></div></footer>
    : owned===false && member && fitted ? <StudioPurchase cart={cart} selection={{}} owner={ownerHandle} scope={scope} keyId={keyId} busy={busy} onBusy={onBusy}
      onComplete={()=>{setOwned(true);setNotice("Photo Face is yours. Apply your fit below.");}}/>
    : <footer><div><button className={css.primary} disabled={busy||!!member&&owned!==undefined||!notice} onClick={()=>{setNotice("");setRetry(retry+1);}}>{member&&owned!==undefined?"Choose a photo":notice?"Retry":"Checking Premium…"}</button></div></footer>}
  </>;
}

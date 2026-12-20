import {defaultContinuityDatabase as db} from "../../lib/receiz/wildz-active-identity";
import {publicPrints,type WildzPrintPreview} from "./public-profile";

const key=(owner:string)=>"wildz:featured-prints:v1:"+encodeURIComponent(owner);
export const featuredChanged="wildz:featured-prints";

export async function readFeaturedPrints(owner:string){
  return publicPrints(await db.read("meta",key(owner)));
}

export async function changeFeaturedPrint(owner:string,digest:string,feature?:WildzPrintPreview){
  if(!owner)throw Error("Missing explorer.");
  const prints=await db.transaction(["meta"],"readwrite",async tx=>{
    const current=publicPrints(await tx.get("meta",key(owner))).filter(p=>p.digest!==digest);
    if(feature){
      if(current.length>=3)throw Error("Your gallery is full. Remove a print from your profile first.");
      if(feature.digest!==digest || !publicPrints([feature]).length)throw Error("This print needs a shorter title or smaller preview.");
      current.unshift(feature);
    }
    await tx.put("meta",current,key(owner));
    return current;
  });
  window.dispatchEvent(new CustomEvent(featuredChanged,{detail:owner}));
  return prints;
}

// Rasterize only the visible frame. Never put held bytes or payload metadata
// on the public profile, even when the recipient has the signing device.
export async function previewPrint(file:Blob){
  const url=URL.createObjectURL(file),canvas=document.createElement("canvas");
  try{
    const frame=new Image();frame.src=url;await frame.decode();
    const scale=Math.min(1,416/Math.max(frame.naturalWidth,frame.naturalHeight));
    canvas.width=Math.round(frame.naturalWidth*scale);
    canvas.height=Math.round(frame.naturalHeight*scale);
    const ctx=canvas.getContext("2d")!;
    ctx.imageSmoothingQuality="high";
    ctx.drawImage(frame,0,0,canvas.width,canvas.height);
    const jpeg=canvas.toDataURL("image/jpeg",.8);
    return jpeg.length<=55000?jpeg:canvas.toDataURL("image/jpeg",.55);
  }finally{URL.revokeObjectURL(url);canvas.width=canvas.height=0;}
}


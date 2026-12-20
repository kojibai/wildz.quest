import { renderWildsCollectibleArt } from "./wilds-collectible-art";
import { journalMedia, type JournalBook } from "./wilds-journal-book";
import { pageTitles } from "./wilds-journal";
import type { PortableCardAsset } from "./portable-card";

export type Jacket = {author:string; title:string; count:number; companion?:PortableCardAsset; date:number; memory?:JournalBook['pages'][number]};

async function portrait(card:PortableCardAsset) {
  const svg=renderWildsCollectibleArt(card,{width:560,height:440,habitat:"transparent"});
  const url=URL.createObjectURL(new Blob([svg],{type:"image/svg+xml"}));
  const image=new Image();
  try {image.src=url; await image.decode();return image;}
  finally {URL.revokeObjectURL(url);}
}

// The thumb and printable cover use the same landscape and the actual held
// portrait. Only the pixels are published, never the card or the identity.
export async function drawJournalCover(canvas:HTMLCanvasElement, jacket:Jacket) {
  const face=jacket.companion && await portrait(jacket.companion);
  const ctx=canvas.getContext("2d")!;
  let seed=7;
  for(const ch of jacket.author+jacket.title+jacket.date+(jacket.companion?.id??""))seed=Math.imul(31,seed)+ch.charCodeAt(0);
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  ctx.setTransform(canvas.width/1080,0,0,canvas.height/1440,0,0);
  const gold=ctx.createLinearGradient(0,0,1050,1370);
  ["#b08041","#ffe4a0","#fff5c8","#b78038","#ffe9a4","#d5a35d"].forEach((c,i)=>gold.addColorStop(i/5,c));
  function star(x:number,y:number,r:number){
    ctx.beginPath();ctx.moveTo(x,y-r);
    for(let i=0;i<4;i++){
      const a=Math.PI*i/2;
      ctx.quadraticCurveTo(x,y,x+Math.cos(a)*r*.72,y+Math.sin(a)*r);
    }
    ctx.fill();
  }
  function type(words:string,y:number,font:string,color:string|CanvasGradient=gold,width=890){
    ctx.textAlign="center";ctx.font=font;ctx.fillStyle=color;ctx.fillText(words,540,y,width);
  }
  const night=jacket.memory && (new Date(jacket.date).getHours()<6 || new Date(jacket.date).getHours()>=18);
  const sky=ctx.createLinearGradient(0,0,0,1440);
  for(const [at,color] of [[0,"#08151d"],[.28,"#0d303a"],[.46,"#318177"],[.565,"#ffcf86"],[.66,"#0d5058"],[.84,"#0b2628"],[1,"#06171c"]] as const)
    sky.addColorStop(at,color);
  if(night){
    sky.addColorStop(.21,"#141c3a");sky.addColorStop(.42,"#353268");sky.addColorStop(.54,"#dc9795");
  }
  ctx.fillStyle=sky;ctx.fillRect(0,0,1080,1440);
  for(let i=0;i<480;i++){
    ctx.fillStyle="rgba(255,241,180,"+(.1+random()*.72)+")";
    const x=random()*1080,y=random()*735;
    if(y<405 && x>160 && x<920)continue;
    if(i%17===0)star(x,y,5+random()*8);else ctx.fillRect(x,y,2,2);
  }
  const glow=ctx.createRadialGradient(540,649,65,540,649,470);
  glow.addColorStop(0,"#fffbcebb");glow.addColorStop(.56,"#e8ee9d2e");glow.addColorStop(1,"#8effdb00");
  ctx.fillStyle=glow;ctx.fillRect(0,175,1080,850);
  ctx.fillStyle="#fff3bf";ctx.beginPath();ctx.arc(540,650,154,0,Math.PI*2);ctx.fill();
  ctx.strokeStyle="#ffd986aa";
  for(const r of [178,185,246,348]){
    ctx.beginPath();ctx.arc(540,650,r,Math.PI*.9,Math.PI*2.1);ctx.lineWidth=r===178?3:1;ctx.stroke();
  }
  ctx.fillStyle=gold;
  for(let i=0;i<=16;i++){
    const a=i*Math.PI/16;star(540+246*Math.cos(a),650-246*Math.sin(a),i===8?21:i%2?5:9);
  }
  const pine=(x:number,y:number,h:number)=>{
    ctx.beginPath();ctx.moveTo(x,y-h);
    for(let j=1;j<=9;j++){
      const dy=y-h+h*j/10,w=h*(.025+j*.017);
      ctx.lineTo(x-w,dy);ctx.lineTo(x-w*.43,dy-h*.026);
    }
    ctx.lineTo(x,y);
    for(let j=9;j>0;j--){
      const dy=y-h+h*j/10,w=h*(.025+j*.017);
      ctx.lineTo(x+w,dy);ctx.lineTo(x+w*.43,dy-h*.046);
    }
    ctx.fill();
  };
  for(const [i,color] of ["#73978c","#497e77","#2c6865","#124547","#06292e"].entries()){
    const phase=random()*6, height=(x:number)=>610+i*59+Math.sin(x*.016+phase)*35+
      Math.sin(x*.067+phase)*9+Math.sin(x*.143)*3+135*Math.sin(Math.PI*x/1080);
    ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(0,1440);
    for(let x=0;x<=1080;x+=3)ctx.lineTo(x,height(x)+random()*4);
    ctx.lineTo(1080,1440);ctx.fill();
    if(i>=2)for(let j=0;j<180;j++){
      const x=random()*1080;
      pine(x,height(x)+20,(25+random()*16)*(i-1));
    }
  }
  const lake=ctx.createLinearGradient(0,815,0,1150);
  lake.addColorStop(0,"#b1d3a1");lake.addColorStop(.18,"#418c81");lake.addColorStop(1,"#09282c");
  ctx.fillStyle=lake;ctx.fillRect(0,815,1080,345);
  for(let i=0;i<660;i++){
    const x=random()*1080,y=random()*290;
    ctx.fillStyle=Math.abs(x-515)<50+y*.62?"#fff3b677":"#09363755";
    ctx.fillRect(x,815+y,random()*56,1+random()*3);
  }
  ctx.fillStyle="#071e24";
  for(let j=0;j<60;j++){
    const d=random()*265,x=j%2?d:1080-d;
    pine(x,920+random()*190,(335-d)*(.6+random()*1.42));
  }
  ctx.beginPath();ctx.moveTo(0,1440);
  for(let x=0;x<=1080;x+=6)ctx.lineTo(x,1000-87*Math.cos(x*.012)+Math.sin(x*.048)*7+random()*4);
  ctx.lineTo(1080,1440);ctx.fill();
  ctx.fillStyle="#03171c99";ctx.beginPath();ctx.ellipse(540,966,213,25,0,0,Math.PI*2);ctx.fill();
  if(face)ctx.drawImage(face,170,458,740,581);
  ctx.fillStyle="#ffdf84";
  for(let j=0;j<55;j++){
    const x=random()*1080;if(Math.abs(x-540)>164)star(x,780+random()*355,2+random()*7);
  }
  for(const margin of [26,40]){
    ctx.strokeStyle=gold;ctx.lineWidth=margin===26?4:1.6;
    ctx.beginPath();ctx.roundRect(margin,margin,1080-margin*2,1440-margin*2,42);ctx.stroke();
  }
  for(const x of [85,995])for(const y of [91,1349]){
    ctx.save();ctx.translate(x,y);ctx.scale(x===85?1:-1,y===91?1:-1);
    ctx.fillStyle=gold;star(0,0,24);ctx.lineWidth=2.4;
    ctx.beginPath();ctx.moveTo(-43,97);ctx.quadraticCurveTo(35,35,96,-49);ctx.stroke();
    for(let i=0;i<5;i++){
      ctx.beginPath();ctx.ellipse(12+i*19,-28,12,3.5,-.38,0,Math.PI*2);ctx.fill();
      ctx.beginPath();ctx.ellipse(-26,12+i*19,12,3.5,1.97,0,Math.PI*2);ctx.fill();
    }
    ctx.restore();
  }
  type("W   I   L   D   Z      ✦      F   I   E   L   D     N   O   T   E   S",154,"600 24px system-ui");
  const title=jacket.title;
  type(title,283,"italic 114px Georgia, serif","#fff4ca",866);
  type("@"+jacket.author,359,"600 46px system-ui","#ade5cd",760);
  if(jacket.memory){
    const p=jacket.memory;
    const lines:string[]=[];
    ctx.font="italic 46px Georgia, serif";
    let line="";
    for(const word of p.text.trim().split(/\s+/)){
      const next=line?line+" "+word:word;
      if(line && ctx.measureText(next).width>720){
        lines.push(line);line="";
        if(lines.length===3){lines[2]+="…";break;}
      }
      line=line?next:word.slice(0,55)+(word.length>55?"…":"");
    }
    if(line)lines.push(line);
    const h=lines.length*58+72;
    ctx.fillStyle="#071d23ee";ctx.strokeStyle=gold;ctx.lineWidth=1.5;
    ctx.beginPath();ctx.roundRect(142,905-h/2,796,h,32);ctx.fill();ctx.stroke();
    lines.forEach((text,i)=>type(text,920+58*(i-(lines.length-1)/2),"italic 46px Georgia, serif","#ffefc3",724));
    type(pageTitles[p.kind],1152,"italic 62px Georgia, serif");
    type(new Date(p.at).toLocaleString("en-US",{month:"long",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit"}),1220,"500 33px system-ui","#a9d1c2");
  }else{
  type(jacket.companion?.manifest.name??"The wilds",1152,"italic 62px Georgia, serif","#ffedb7");
  type(jacket.count+" "+(jacket.count===1?"memory":"memories")+"     ·     "+new Date(jacket.date).toLocaleDateString("en-US",{month:"long",year:"numeric"}),1220,"500 33px system-ui","#a9d1c2");
  }
  ctx.fillStyle=gold;star(540,1301,27);
  for(const x of [355,580])ctx.fillRect(x,1300,145,2);
}

export async function journalJacket(jacket:Jacket){
  const canvas=document.createElement("canvas");
  canvas.width=1080;canvas.height=1440;
  try {
    await drawJournalCover(canvas,jacket);
    const image=await new Promise<Blob>((ok,fail)=>canvas.toBlob(b=>b?ok(b):fail(Error("Cover unavailable.")),"image/png"));
    return new Uint8Array(await image.arrayBuffer());
  }finally{canvas.width=canvas.height=0;}
}

// Preserve the camera's entire field of view, including ultra-wide and portrait shots.
export function drawJournalPrint(canvas:HTMLCanvasElement, photo:HTMLImageElement, author:string, title:string, date:number, companion?:string) {
  const ratio=photo.naturalWidth/photo.naturalHeight;
  const width=Math.min(1512,Math.round(1640*ratio));
  const height=Math.round(width/ratio);
  const W=canvas.width=width+120,H=canvas.height=height+305;
  const ctx=canvas.getContext("2d")!;
  const gold=ctx.createLinearGradient(0,0,W,H);
  ["#906732","#ffefad","#b68845","#fff0ae","#bd8847"].forEach((c,i)=>gold.addColorStop(i/4,c));
  const paper=ctx.createLinearGradient(0,0,W*.8,H);
  paper.addColorStop(0,"#183a34");paper.addColorStop(.52,"#071e23");paper.addColorStop(1,"#0d302e");
  ctx.fillStyle=paper;ctx.fillRect(0,0,W,H);
  ctx.strokeStyle=gold;
  for(const inset of [17,24]){
    ctx.lineWidth=inset===17?3:1;
    ctx.strokeRect(inset,inset,W-2*inset,H-2*inset);
  }
  ctx.lineWidth=2;
  ctx.strokeRect(53,73,width+14,height+14);
  ctx.imageSmoothingQuality="high";
  ctx.drawImage(photo,60,80,width,height);
  ctx.textAlign="center";
  ctx.fillStyle=gold;ctx.font="600 18px system-ui";
  ctx.fillText("W  I  L  D  Z     /     F  I  E  L  D    P  R  I  N  T",W/2,55,width-80);
  ctx.font="italic 54px Georgia, serif";ctx.fillStyle="#fff3d0";
  ctx.fillText(title,W/2,H-150,width-20);
  const stamp=new Date(date).toLocaleDateString("en-US",{month:"long",day:"numeric",year:"numeric"});
  ctx.font="500 24px system-ui";ctx.fillStyle="#c2dbc8";
  ctx.fillText((companion?"With "+companion+"    ·    ":"")+stamp,W/2,H-107,width-60);
  ctx.fillStyle=gold;ctx.font="italic 33px Georgia, serif";
  ctx.fillText("@"+author,W/2,H-54,width*.62);
  for(const side of [1,-1]){
    ctx.save();ctx.translate(W/2+side*width*.42,H-67);
    ctx.scale(-side,1);
    ctx.fillRect(19,0,width*.064,1.6);
    ctx.fillRect(-width*.052,0,width*.052-17,1.6);
    ctx.beginPath();ctx.moveTo(0,-19);
    for(let i=0;i<4;i++)ctx.quadraticCurveTo(0,0,Math.cos(i*Math.PI/2)*13,Math.sin(i*Math.PI/2)*19);
    ctx.fill();ctx.restore();
  }
}


export async function memoryCover(book:JournalBook){
  const page=book.pages[0]!;
  if(page.kind!=="photo")return journalJacket({
    author:book.author,title:book.title,count:book.pages.length,date:page.at,memory:page
  });
  const url=URL.createObjectURL(journalMedia(page)!);
  const canvas=document.createElement("canvas");
  try{
    const image=new Image();
    image.src=url;
    await image.decode();
    drawJournalPrint(canvas,image,book.author,book.title,page.at,page.name);
    const imageFile=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error("Photo unavailable.")),"image/png"));
    return new Uint8Array(await imageFile.arrayBuffer());
  }finally{
    URL.revokeObjectURL(url);canvas.width=canvas.height=0;
  }
}


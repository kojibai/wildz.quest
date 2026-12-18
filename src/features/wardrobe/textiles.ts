import { Color, Float32BufferAttribute, type BufferGeometry } from "three";
import { firstPattern, luxury, shapeOf, signatureCut } from "./atelier";
import type { Piece } from "./styles";

// Weave the design into a private copy of the fitted surface. Preserve the
// UVs, skin weights and all contact points. Both sides share one geometry.
export function textile<T extends BufferGeometry>(source:T,item?:Piece,base?:string) {
  if(!item || item.pattern<firstPattern)return source;
  const geometry=source.clone(),p=geometry.getAttribute("position"),prior=geometry.getAttribute("color");
  const tone=new Color(base??item.color),edge=new Color(item.contrast);
  const inset=tone.clone().multiplyScalar(.29);
  const tier=luxury(item.pattern),shape=shapeOf(item.pattern);
  const thread=tier?edge:new Color("#fff4ce").lerp(edge,.36);
  const colors=new Float32Array(p.count*3);
  const phase=parseInt(item.id.slice(12,14),16)%6;
  const cut=signatureCut(item.pattern,item.id);
  const panel=cut?tone.clone().lerp(edge,.12+.32*cut.depth):tone;
  for(let i=0;i<p.count;i++){
    const x=Math.abs(p.getX(i)),y=p.getY(i),z=p.getZ(i);
    let color=tone, shade=prior?.getX(i)??1;
    switch(item.category){
      case "outfit":{
        const row=i%20;
        const band=Math.abs(x-.11);
        const lapel=Math.abs(x-(.045+Math.max(-.02,y)*.54));
        const trim=[band<.025,Math.abs(y-.065+x*.62)<.033,x>.184 && y>.06,
          Math.abs(y+.04-p.getX(i)*.72)<.033,lapel<.03,Math.abs(y-.014)<.035][shape];
        if(cut){
          const cross=p.getX(i)*cut.sweep;
          const distance=[y+x*.85, y-cross, x-.12, Math.abs(y)+x-.13,
            y-x*.74, x-Math.abs(y)*.65][cut.motif]-.09*(cut.rise-.5);
          if(distance<0)color=panel;
          if(Math.abs(distance)<.012+.025*cut.span)color=edge;
        }
        if(y<-.17 || y>.164 || x<.024)color=inset;
        if(trim || (tier && lapel<.026) || (y>.118 && y<.133))color=edge;
        if((x<.01 && y>.02) || (x>.19 && y>.122) || y<-.21 || (tier && trim))color=thread;
        if(tier===2 && !cut && (row+phase)%5===0 && x>.105)color=thread;
        shade=Math.min(1.4,shade);
        break;
      }
      case "cut":
      case "dye":{
        const lock=Math.floor((Math.atan2(p.getX(i),z)+Math.PI)*5);
        const ribbon=(lock+phase)%[6,5,4,7,3,5][shape]===0;
        const tips=y<(cut ? -.08+.15*cut.rise : -.015) || (y<.16 && ribbon);
        if(cut && (lock+phase)%(3+cut.motif)===0)color=panel;
        if(tips || (tier && ribbon))color=edge;
        if(tier===2 && (lock+phase)%7===0)color=thread;
        if(y>.23)shade*=1.25;
        break;
      }
      case "boots":{
        const sole=y<-.21, toe=z<-.63,ankle=y>.53;
        if(sole || toe || ankle)color=inset;
        if((y<0 && !sole) || (z<-.34 && !toe && y>0) || (tier && x>.78))color=edge;
        if((y>.49 && !ankle) || (tier && toe && y>.1))color=thread;
        if(!sole && ankle)p.setY(i,y*(1.16+shape*.088+tier*.14+(cut?.sweep??0)*.22));
        break;
      }
      case "sleeves":
      case "pants":{
        const hem=y<-.23, cap=y>.14;
        if(hem || cap)color=inset;
        if(Math.abs(y+.26)<.05 || Math.abs(y-.18)<.05 || (x>.82 && tier))color=edge;
        if(Math.abs(y+.4)<.045 || (tier && Math.abs(y-.32)<.05))color=thread;
        if(cut && !hem && !cap && y+cut.sweep*x*.24<cut.rise*.27-.14)color=panel;
        const flare=1+(cap?.07+shape*.02:0)+(hem?.08:0)+(cut && (cap || hem)?cut.flare*.22:0);
        p.setXYZ(i,p.getX(i)*flare,y,z*flare);
        break;
      }
    }
    colors.set([color.r*shade,color.g*shade,color.b*shade],i*3);
  }
  geometry.setAttribute("color",new Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

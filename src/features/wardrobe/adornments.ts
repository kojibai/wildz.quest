import { BufferGeometry, Color, Float32BufferAttribute } from "three";
import { luxury, shapeOf, signatureCut } from "./atelier";
import type { Piece } from "./styles";
import type { WildsExplorerAnatomy } from "../play/wilds-explorer-anatomy";

// One indexed surface per moving anchor. No accessory textures, per-frame
// rebuilds or individual draw calls for stones, feathers and fine wire.
type Point = [number,number,number];
const tau=Math.PI*2;
class Inlay {
  points:number[]=[];
  colors:number[]=[];
  indices:number[]=[];
  vertex(x:number,y:number,z:number,tint:Color,light=1) {
    this.colors.push(tint.r*light,tint.g*light,tint.b*light);
    return this.points.push(x,y,z)/3-1;
  }
  join(a:number,b:number,count:number) {
    for(let j=0;j<count;j++){
      const k=(j+1)%count;
      this.indices.push(a+j,b+j,a+k,a+k,b+j,b+k);
    }
  }
  // Elliptical metalwork, in the frontal or horizontal plane.
  rim([x,y,z]:Point,w:number,h:number,r:number,tint:Color,flat=false,count=16,star=0,tilt=0) {
    const start=this.points.length/3;
    for(let i=0;i<count;i++){
      const a=tau*i/count, c=Math.cos(a), s=Math.sin(a), f=i%2?1-star:1;
      for(let j=0;j<5;j++){
        const b=tau*j/5, u=c*(w*f+r*Math.cos(b)), v=s*(h*f+(flat?0:r*Math.cos(b))), t=r*Math.sin(b);
        this.vertex(x+u,y+(flat?t:v)+tilt*u,z+(flat?v+s*r*Math.cos(b):t),tint);
      }
      this.join(start+i*5,start+(i+1)%count*5,5);
    }
  }
  // Faceted stones and tapered plumes with contrasting tips.
  stone([x,y,z]:Point,w:number,h:number,d:number,tint:Color,angle=0,tip=tint,facets=6) {
    const c=Math.cos(angle),s=Math.sin(angle);
    const a=this.vertex(x-h*s,y+h*c,z,tip,1.4), b=this.vertex(x+h*s,y-h*c,z,tint,.6);
    for(let j=0;j<facets;j++){
      const u=w*Math.cos(tau*j/facets);
      this.vertex(x+u*c,y+u*s,z+d*Math.sin(tau*j/facets),tint,1+(j%2)*.24);
      const i=b+1+j,k=b+1+(j+1)%facets;
      this.indices.push(a,k,i,b,i,k);
    }
  }
  // Curved vanes share a raised spine, an inset stripe and a bright tip.
  plume(side:number,angle:number,length:number,width:number,z:number,base:Color,edge:Color,shape:number) {
    const c=Math.cos(angle),s=Math.sin(angle), start=this.points.length/3;
    for(let j=0;j<=7;j++){
      const t=j/7;
      const curve=shape===5?0:shape===1?.06*Math.sin(t*Math.PI):.19*t*t*t-.1*t;
      const span=shape===5?1-Math.abs(t*2-1):Math.pow(Math.sin(t*Math.PI),shape===1?.43:.79);
      for(let k=0;k<5;k++){
        const u=(k-2)*.5;
        const v=curve+width*u*span;
        const x=.115+length*t*c-v*s,y=.24+length*t*s+v*c;
        const pigment=j===7 || k===2 || (k===4 && t>.45)?edge:base;
        this.vertex(side*x,y,z+.08*t-.044*span*(1-Math.abs(u)),pigment,.62+t*.6);
        if(j && k){
          const i=start+j*5+k;
          this.indices.push(i-6,i-5,i,i-6,i,i-1);
        }
      }
    }
  }
  finish(){
    const geometry=new BufferGeometry();
    geometry.setAttribute("position",new Float32BufferAttribute(this.points,3));
    geometry.setAttribute("color",new Float32BufferAttribute(this.colors,3));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    return geometry;
  }
}
function metal(item:Piece) {
  const normal=new Color(item.color), edge=new Color(item.contrast);
  const scale=.89+parseInt(item.id.slice(10,14),16)/65535*.22;
  return {normal,edge,scale,form:shapeOf(item.pattern),cut:signatureCut(item.pattern,item.id)};
}
export function headGeometry(anatomy:WildsExplorerAnatomy,head?:Piece,frames?:Piece,ears?:Piece) {
  const g=new Inlay();
  if(head){
    const {normal,edge,scale,form,cut}=metal(head);
    const y=form===2?.36:.146;
    const tier=luxury(head.pattern);
    if(tier){
      g.rim([0,.068,.16],.334,.334,.008,edge,false,32,cut?cut.flare*.16:0);
      if(tier===2)g.rim([0,.068,.16],.36,.36,.005,edge,false,32);
      for(let i=-5;i<=5;i++){
        const a=i*(cut ? .19+cut.span*.12:.286);
        const ray=cut ? .44+cut.rise*.8+.38*Math.cos(i*(1+cut.motif)) : 1;
        g.stone([.35*Math.sin(a),.068+.35*Math.cos(a),.16],.019,(i%2?.032:.05)*tier*ray,.023,edge,-a,normal,4);
      }
    }
    g.rim([0,y,0],.252,.254,.014,normal,true,24);
    g.rim([0,y+.017,0],.251,.254,.006,edge,true,24);
    if(form===0 || form===4 || form===2){
      const n=form===4?12:8;
      for(let i=0;i<n;i++){
        const a=i*tau/n, x=Math.sin(a)*.25,z=-Math.cos(a)*.254;
        const h=(form===2?.031:form===4?.094:.037)*(i%2?.65:1)*scale*(cut ? .56+cut.rise:1);
        g.stone([x,y+h*.68,z],.032,h,.025,normal,-x*.75,edge);
      }
      g.stone([0,y-.015,-.266],.034,.052,.015,edge);
    }else for(const side of [-1,1]){
      if(form===1){
        g.stone([side*.188,.256,0],.094,.16*scale,.062,normal,-side*.26,edge,4);
        g.stone([side*.19,.274,-.032],.056,.098*scale,.04,edge,-side*.26,edge,4);
      }else{
        for(let j=0;j<4;j++){
          const t=j/3, x=.216+.084*Math.sin(t*2.5);
          g.stone([side*x,.17+t*.21*scale,-.01+t*.08],.048-.025*t,.083,.041-.023*t,normal,side*(t-.45)*1.45,edge);
          if(form===3 && j<3)g.stone([side*(x+.059),.21+t*.21*scale,0],.021,.092,.018,edge,-side*.8);
        }
      }
    }
  }
  if(frames){
    const {normal,edge,scale,form,cut}=metal(frames);
    const x=anatomy.eyeSpacing,z=-.225*anatomy.detail.depth-.023;
    const width=Math.min(x-.009,.064*scale);
    g.stone([0,.031,z],x-width+.012,.008,.008,edge);
    for(const side of [-1,1]){
      const tilt=(form===5?.35:0)+(cut?.sweep??0)*.19;
      g.rim([side*x,.018,z],width,(form===2?.033:.048)*(cut ? .74+cut.rise*.55:1),.007,normal,false,[20,6,10,10,4,8][form],form===3?.31:0,side*tilt);
      if(luxury(frames.pattern))g.stone([side*(x+width+.026),.055,z],.015,.057,.012,edge,-side*.85,normal);
      g.stone([side*(x+width),.024,z],.011,.012,.011,edge);
      g.stone([side*((x+width+.217)/2),.024,z/2],.01,.009,-z*.56,normal,-side*.2);
    }
  }
  if(ears){
    const {normal,edge,scale,form,cut}=metal(ears);
    for(const side of [-1,1]){
      const x=side*.243;
      if(luxury(ears.pattern))g.rim([x,-.12,-.04],.052,.075,.005,edge,false,12,cut?cut.flare*.48:.38);
      g.stone([x,-.055,-.02],.022,.023,.023,edge);
      if(form%2 || form===4)g.rim([x,-.097,-.02],.036,.045,.007,normal);
      if(form!==1)for(let j=0;j<(form===3?3:1);j++){
        const h=[.049,.03,.024,.044,.024,.064][form]*(cut ? .62+cut.rise:1);
        g.stone([x+(j-1)*(form===3?.024:0),-.077-(form%2?.071:.015)-j*.012,-.023],form===3?.012:.025,h*scale,.017,normal,0,edge);
      }
    }
  }
  return g.finish();
}

function addWings(g:Inlay,wings:Piece,hinged:boolean) {
  const {normal,edge,form,scale,cut}=metal(wings);
  const count=[7,3,5,9,4,6][form],tier=luxury(wings.pattern);
  // In flight the rig mirrors one indexed wing around the two plume roots.
  for(const side of hinged?[1]:[-1,1]){
    for(let i=0;i<count;i++){
      const t=i/(count-1);
      let angle=(t-.5)*[1.54,1.82,2,1,1.4,1.8][form]+[.29,.15,.21,-.14,.4,.24][form];
      let length=scale*(1+tier*.16)*(.62-.21*t+.085*Math.sin(i*3+form));
      let width=[.093,.222,.134,.066,.134,.081][form]*(1-.33*t);
      if(cut){
        // Fan, swept, scalloped, forked, trailing and ascending outlines.
        // Transform the same vanes on the display and the hinged flight rig.
        const outline=[Math.sin(Math.PI*t),1-t,i%2?0:1,Math.abs(2*t-1),1-t*t,t*t][cut.motif];
        angle=Math.max(-1.32,Math.min(1.36,angle*(.68+cut.span*.49)+cut.sweep*.36));
        length=Math.min(.89,length*(.72+.48*outline+.14*cut.rise));
        width*=.76+cut.flare*.7;
      }
      const x=side*(.13+Math.cos(angle)*length*.52),y=.26+Math.sin(angle)*length*.52,z=.24+t*.094;
      const a=side*(angle-Math.PI/2);
      g.plume(side,angle,length,width,z,normal,edge,form);
      if(tier){
        g.plume(side,angle-(cut ? .11+.28*cut.depth:.27),length*(cut ? .48+.35*cut.rise:.7),width*.67,z-.077,edge,normal,form);
        if(tier===2)g.stone([x*1.42,(y-.26)*1.42+.3,z-.087],.026,.063,.022,edge,a,normal);
      }
      if(form===1 || form===2)g.stone([x*1.31,y*1.31-.08,z-.039],width*.41,.063,.015,edge,a,normal);
    }
    g.stone([side*.17,.255,.26],.072,.146,.059,edge,-side*.36,normal);
  }
}

export function flightWingGeometry(wings:Piece){
  const g=new Inlay();
  addWings(g,wings,true);
  return g.finish().translate(-.115,-.24,-.24);
}

export function bodyGeometry(slim:boolean,wings?:Piece,neck?:Piece,belt?:Piece,trim?:Piece,outfit?:Piece) {
  const g=new Inlay();
  if(trim){
    const {normal,edge,cut}=metal(trim);
    const z=slim?-.147:-.156;
    g.rim([0,.27,z],.067,.069,.006,edge,false,8,cut?cut.flare*.32:0);
    for(const side of [-1,1]){
      g.stone([side*.076,.27,z],.014,.036,.011,normal,side*.4,edge);
      if(luxury(trim.pattern))g.stone([side*.105,.281,z+.01],.011,.045,.012,edge,-side*.56);
    }
  }
  if(outfit){
    const {normal,edge,form,cut}=metal(outfit);
    const tier=luxury(outfit.pattern);
    for(const side of [-1,1]){
      for(let i=0;i<=tier;i++){
        const reach=cut ? .72+cut.span*.58:1, rise=cut ? .56+cut.rise*.85:1;
        const tilt=side*(.12-i*.24+(cut?.sweep??0)*.53);
        g.stone([side*(.226+i*.034*reach),.407-i*.027,.007],.109*reach,(.051+form*.005)*rise,.121,normal,tilt,edge,8);
        g.stone([side*(.23+i*.034*reach),.413-i*.027,-.096],.081*reach,.02,.021,edge,tilt);
        if(tier)g.stone([side*(.264+i*.042*reach),.47-i*.034,.01],.043,.092*rise,.042,edge,-side*(cut ? .24+cut.flare: .59),normal);
      }
    }
  }
  if(wings)addWings(g,wings,false);
  if(neck){
    const {normal,edge,form,scale,cut}=metal(neck);
    g.rim([0,.409,0],.185,.145,[.028,.033,.019,.014,.044,.009][form],normal,true,20);
    g.rim([0,.385,0],.197,.151,.009,edge,true,20);
    if(form<=2)for(let i=-3;i<=3;i++){
      const a=i*.39;
      g.stone([Math.sin(a)*.2,.398,-Math.cos(a)*.154],.047,[.066,.04,.083][form]*scale,.022,normal,-a*.48,edge);
    }
    if(luxury(neck.pattern))g.rim([0,.432,0],.23,.17,.012,edge,true,24,.14);
    g.stone([0,.362,-.164],.032*(cut ? .65+cut.span:1),.044*scale*(cut ? .65+cut.rise:1),.018,edge);
    if(form===4)g.stone([.109,.279,-.129],.045,.157,.022,normal,.28,edge);
  }
  if(belt){
    const {normal,edge,form,scale,cut}=metal(belt);
    const x=slim?.172:.189;
    g.rim([0,.037,0],x,.115,form===3?.036:.024,normal,true,24,0,form===3?.21:0);
    g.rim([0,.012,0],x,.121,.009,edge,true,24,0,form===1?.24:0);
    if(form===2 || form===4)for(let i=0;i<14;i++){
      const a=tau*i/14;
      g.stone([Math.sin(a)*(x+.02),.038,-Math.cos(a)*.139],.016,.021,.013,edge);
    }
    if(luxury(belt.pattern))for(const side of [-1,1]){
      for(let j=0;j<4;j++)g.stone([side*(.055+j*.031),-.014-j*.013,-.119+j*.013],.022,.058,.014,edge,side*.33,normal);
    }
    g.rim([0,.037,-.146],.048*(cut ? .9+cut.span*.62:1),.039,.009,edge,false,form===5?4:8,cut?cut.flare*.34:0);
    g.stone([0,.037,-.149],.033,.033*scale,.016,normal,0,edge);
  }
  return g.finish();
}

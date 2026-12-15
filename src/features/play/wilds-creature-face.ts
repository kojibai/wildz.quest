import * as THREE from "three";
import { deriveHeartboundIdentity } from "./heartbound-identity";
import { sha256PortableBasis } from "./portable-card";
import { coatPattern, discoveryPigment } from "./wilds-creature-coat";
import type { CreatureCoat, CreatureVisualFace } from "./creature-visual-identity";
import { WildsFaceGeometryBuilder, addWildsFaceEye, radialPatch } from "./wilds-face-geometry";
import { createWildsFaceSurface } from "./wilds-face-surface";
import { wildsFaceUnit } from "./wilds-face-motion";

/** Catalog-only actors get stable traits; admitted actors always supply the sealed face. */
export function fallbackWildsCreatureFace(token: string, familyId: string): CreatureVisualFace {
  const identity = deriveHeartboundIdentity(sha256PortableBasis(`wildz.creature.actor-face:${token}`), {familyId,locomotion:"biped",signatureDetail:"face"});
  return {geometry:identity.faceGeometry,eye:"round",mouth:"smile",blinkMs:identity.behavior.blinkMs};
}

export function createWildsCreatureFace(face: CreatureVisualFace, primary: string, accent: string, iris: string, token: string, coat?: CreatureCoat, surfaceKind?: string, portrait=false) {
  const builder = new WildsFaceGeometryBuilder(), add = builder.add.bind(builder);
  const f = face.geometry, seed = wildsFaceUnit(token, 97);
  const tint = new THREE.Color(primary), marking = new THREE.Color(accent);
  const head = new THREE.SphereGeometry(.34,portrait?32:20,portrait?22:14), p = head.getAttribute("position");
  for(let i=0;i<p.count;i++) {
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const jaw=THREE.MathUtils.smoothstep(-y,0,.34),top=THREE.MathUtils.smoothstep(y,0,.34);
    const tapered=f.head==="tapered"||f.head==="heart"?1-jaw*.1:f.head==="broad"?1.1:1;
    const muzzle=z>0?Math.exp(-Math.pow(x/.19,2)-Math.pow((y+.07)/.14,2))*.027*f.muzzle:0;
    p.setXYZ(i,x*.82*(f.cheek*(1-jaw)+f.jaw*jaw)*tapered,y*.72*(1+top*(f.forehead-1))*(f.head==="long"?1.1:1),z*.6+muzzle);
  }
  const surface = createWildsFaceSurface(head);
  const motif = coat && coatPattern(coat);
  const ink = discoveryPigment(coat), placement = coat?.discovery?.placement;
  const forehead = placement?.includes("forehead") || placement?.includes("brow");
  const cheeks = placement?.includes("cheeks"), eyes = placement?.includes("eyes");
  const blush = new THREE.Color("#ff9983");
  const down = surfaceKind === "fur" && face.mouth !== "beak" ? new THREE.Color("#ffe4bd") : null;
  add(head,(x,y,z)=>{
    const cheek=z>.1?Math.exp(-Math.pow((Math.abs(x)-.15)/.085,2)-Math.pow((y+.04)/.06,2)):0;
    const stripe=z>.12&&y>.11?Math.exp(-Math.pow((x-(seed-.5)*.04)/.045,2)):0;
    if (!coat || !motif) return tint.clone().lerp(marking,cheek*.2+stripe*.26);
    const socket = z > .06 ? Math.exp(-(((Math.abs(x)-.125*f.eyeSpacing)/.079)**2) - (((y-.049)/.069)**2)) : 0;
    const blaze = z > 0 ? Math.exp(-((x/.118)**2)-(((y-.155)/.09)**2)) : 0;
    const mask = Math.max(coat.cheek ? cheek : 0, coat.eye ? socket : 0, coat.forehead ? blaze : 0);
    const color = tint.clone();
    if (down && z > .09 && y < 0) {
      const distance = Math.hypot((Math.abs(x)-.047)/(.092*f.muzzle), (y+.101)/.072);
      color.lerp(down, .82 * (1 - THREE.MathUtils.smoothstep(distance, .48, 1.45)));
    }
    if (ink && z > 0) {
      const site = forehead ? blaze : cheeks ? cheek : eyes ? socket : 0;
      if (site > 0) color.lerp(marking, site * ink(x/.26, y/.23));
    }
    if (face.blush) color.lerp(blush, cheek * face.blush * (face.hybrid ? 1.15 : .55));
    if (face.hybrid && coat.forehead && coat.topology === "mask" && z > 0) {
      const arch = Math.abs(y - .151 - .036 * (x / .145) ** 2);
      color.lerp(marking, .96 * (1 - THREE.MathUtils.smoothstep(arch, .012, .048))
        * (1 - THREE.MathUtils.smoothstep(Math.abs(x), .10, .16)));
    }
    return color.lerp(marking, mask * (.16 + .59 * motif(x/.26, y/.23)))
      .multiplyScalar(1 - socket * .22 - .19 * THREE.MathUtils.smoothstep(-y, .06, .21));
  });
  if (face.hybrid && coat?.forehead && coat.topology === "mask") {
    // Fit the crescent to the actual skull and merge it with the face batch.
    for (const [y, width, shade] of [[.153, .108, accent], [.18, .052, iris]] as const) {
      const curve = new THREE.CatmullRomCurve3(Array.from({length: 13}, (_, i) => {
        const t = i / 6 - 1, x = width * t, v = y + .016 * t * t;
        return new THREE.Vector3(x, v, surface(x, v) + .003);
      }));
      if (curve.points.every(point => Number.isFinite(point.z))) {
        add(new THREE.TubeGeometry(curve, 12, .009, 5, false), shade, undefined, undefined, undefined, false, true);
      }
    }
  }
  // Bound each socket by the actual skull, including malformed legacy heights.
  const eyeWidth=(face.irisScale ? .071 : .06)*f.eyeSize,eyeHeight=eyeWidth*(face.hybrid && face.eye==="round" ? .99 : face.eye==="almond"?.59:face.eye==="crescent"?.5:.78)*THREE.MathUtils.clamp(Number.isFinite(f.eyeHeight)?f.eyeHeight:1,.7,1.2);
  for(const side of [-1,1]) {
    const y=.045+(side*(seed-.5)*.009),tilt=side*f.eyeTilt*Math.PI/180;
    let fit=1;
    for(let attempt=0;attempt<12;attempt++) {
      let inside=true;
      for(let i=0;i<32;i++) {
        const angle=i/32*Math.PI*2,dx=Math.cos(angle)*eyeWidth*1.42*fit;
        if(!Number.isFinite(surface(side*.125*f.eyeSpacing*fit+dx,y+Math.sin(angle)*eyeHeight*1.42*fit+dx*tilt))) {inside=false;break;}
      }
      for(const dx of [-eyeWidth*.8,0,eyeWidth*.8]) if(!Number.isFinite(surface(side*.125*f.eyeSpacing*fit+dx*fit,y+eyeHeight*fit*1.5+.02)))inside=false;
      if(inside)break;
      fit*=.94;
    }
    const x=side*.125*f.eyeSpacing*fit,w=eyeWidth*fit,h=eyeHeight*fit;
    addWildsFaceEye(builder,{center:[x,y,0],width:w,height:h,depth:.009,tilt,skin:primary,iris,upperIris:face.hybrid ? accent : undefined,seed:seed+side*.11,segments:portrait ? 40 : face.hybrid ? 24 : 16,irisScale:face.irisScale,catchlights:face.catchlights,pupil:f.pupil,highlight:f.highlight,surface});
    const browY=y+h*1.5,browTilt=f.brow==="heroic"?-.013:f.brow==="curious"?.016:f.brow==="mischievous"?side*.013:0;
    const brow=new THREE.CatmullRomCurve3([[-w*.8,-browTilt],[0,.012],[w*.8,browTilt]].map(([dx,dy])=>new THREE.Vector3(x+dx,browY+dy,surface(x+dx,browY+dy)+.002)));
    // Portrait brows use the existing second pose for a raised arch.
    // Keep each vertex at its original relief above this creature's skin.
    add(new THREE.TubeGeometry(brow,portrait?10:5,.004,portrait?6:3,false),tint.clone().multiplyScalar(.58).getStyle(),
      undefined,undefined,portrait ? (bx,by,bz)=>{
        const raised=by+.014-.005*side*(bx-x)/w;
        const depth=bz+surface(bx,raised)-surface(bx,by);
        return Number.isFinite(depth) ? [bx,raised,depth] : [bx,by,bz];
      } : undefined,false,false,portrait ? ()=>1 : undefined);
  }
  let mouthSurface=surface;
  if(face.mouth==="beak") {
    const beak=new THREE.ConeGeometry(.041,.085,8);beak.rotateX(Math.PI/2);
    add(beak,accent,[0,-.055,.247],[1,.72,1]);
    const beakSurface=createWildsFaceSurface(beak);
    mouthSurface=(x,y)=>Math.max(surface(x,y),beakSurface(x,y)||-Infinity);
  } else {
    add(new THREE.SphereGeometry(1,portrait?20:8,portrait?14:6),(x,y)=>(face.hybrid ? marking : tint).clone().multiplyScalar((face.hybrid ? .84 : .3)+Math.max(0,y+.055)*2),[0,-.055,surface(0,-.055)+.008],[.035*f.muzzle,.027,.025]);
  }
  const beaked=face.mouth==="beak",smiling=face.portraitSmile || face.mouth==="smile";
  const mouthWidth=(beaked?.047:face.mouth==="muzzle"?.078:.066)*f.muzzle;
  const mouthY=beaked?-.055:-.121, mouthHeight=beaked?.015:portrait?.010:face.portraitSmile?.014:.024;
  // A dark opening with a skin lip that intersects the skull around its entire root.
  // The beak split follows the existing cone's front envelope instead of the cheek.
  const smileAt = (x: number) => {
    const t = Math.abs(x / mouthWidth);
    return mouthY + (face.portraitSmile ? .06 * (t - .48) ** 2 : smiling ? .021 * t * t : 0);
  };
  const mouth=radialPatch([0,.55,.78,1,1.18],32,(r,angle)=>{
    const x=Math.cos(angle)*mouthWidth*r,y=smileAt(x)+Math.sin(angle)*mouthHeight*r;
    return [x,y,mouthSurface(x,y)+(r<=.78?(beaked?.01:.006):r<=1?.008:-.003)];
  });
  const mouthTint=new THREE.Color(Math.max(tint.r,tint.g,tint.b)<.15?"#955d73":"#24131d");
  const lipTint=face.portraitSmile ? new THREE.Color("#fff4c9") : tint.clone().lerp(new THREE.Color("#b38e99"), Math.max(tint.r,tint.g,tint.b)<.15?.6:.24);
  add(mouth,(x,y)=>{
    const centerY=smileAt(x);
    const r=Math.hypot(x/mouthWidth,(y-centerY)/mouthHeight);
    return face.portraitSmile ? (r < .45 ? mouthTint : lipTint) : r < .65 ? mouthTint : lipTint;
  },undefined,undefined,portrait ? (x,y,z)=>{
    // The lower lip rides the actual muzzle instead of leaving the skull.
    const dy=(y-smileAt(x))*(beaked ? 1.08 : 3.4)-.011;
    const depth=z+mouthSurface(x,y+dy)-mouthSurface(x,y);
    return Number.isFinite(depth) ? [x,y+dy,depth] : [x,y,z];
  } : undefined,false,true,(x,y)=>{
    if (portrait) return -1;
    const center = smileAt(x);
    return (y-center)*(beaked ? 1.12 : 1.38) - .008;
  });
  if(face.mouth==="fang") for(const side of [-1,1]) {
    const x=side*mouthWidth*.62,y=mouthY+.002;
    const fang=new THREE.ConeGeometry(.009,.026,5);fang.rotateZ(Math.PI);
    add(fang,"#eee7d4",[x,y,mouthSurface(x,y)+.012]);
  }
  return builder.finish();
}

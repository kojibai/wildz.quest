import * as THREE from "three";
import { deriveHeartboundIdentity } from "./heartbound-identity";
import { sha256PortableBasis } from "./portable-card";
import { coatPattern, discoveryPigment } from "./wilds-creature-coat";
import type { CreatureCoat, CreatureVisualFace } from "./creature-visual-identity";
import { WildsFaceGeometryBuilder, addWildsFaceEye, radialPatch } from "./wilds-face-geometry";
import { createWildsFaceSurface } from "./wilds-face-surface";
import { creatureIrisScale, wildsFaceUnit } from "./wilds-face-motion";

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
  const down = (surfaceKind === "fur" || !surfaceKind) && face.mouth !== "beak" ? new THREE.Color("#ffe4bd") : null;
  const coatAt = (x:number, y:number, z:number) => {
    const cheek=z>.1?Math.exp(-Math.pow((Math.abs(x)-.15)/.085,2)-Math.pow((y+.04)/.06,2)):0;
    const stripe=z>.12&&y>.11?Math.exp(-Math.pow((x-(seed-.5)*.04)/.045,2)):0;

    const socket = z > .06 ? Math.exp(-(((Math.abs(x)-.125*f.eyeSpacing)/.079)**2) - (((y-.049)/.069)**2)) : 0;
    const blaze = z > 0 ? Math.exp(-((x/.118)**2)-(((y-.155)/.09)**2)) : 0;
    const color = tint.clone();
    if (down && z > .09 && y < 0) {
      const distance = Math.hypot((Math.abs(x)-.047)/(.104*f.muzzle), (y+.101)/.086);
      color.lerp(down, 1 - THREE.MathUtils.smoothstep(distance, .87, 1.18));
    }
    const warmth = cheek * (face.blush ?? .32);
    color.lerp(blush, warmth * (face.hybrid ? 1.18 : .92));
    if (!coat || !motif) return color.lerp(marking, stripe * .26).multiplyScalar(1 - socket * .21);
    const mask = Math.max(coat.cheek ? cheek : 0, coat.eye ? socket : 0, coat.forehead ? blaze : 0);
    if (ink && z > 0) {
      const site = forehead ? blaze : cheeks ? cheek : eyes ? socket : 0;
      if (site > 0) color.lerp(marking, site * ink(x/.26, y/.23));
    }
    if (face.hybrid && coat.forehead && coat.topology === "mask" && z > 0) {
      const arch = Math.abs(y - .151 - .036 * (x / .145) ** 2);
      color.lerp(marking, .96 * (1 - THREE.MathUtils.smoothstep(arch, .012, .048))
        * (1 - THREE.MathUtils.smoothstep(Math.abs(x), .10, .16)));
    }
    return color.lerp(marking, mask * (.16 + .59 * motif(x/.26, y/.23)))
      .multiplyScalar(1 - socket * .22 - .19 * THREE.MathUtils.smoothstep(-y, .06, .21));
  };
  add(head,coatAt);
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
  // Sweep two locks out from each cheek. The roots sit within this
  // individual skull, and all four locks stay in the single face batch.
  if (surfaceKind === "fur" && face.irisScale) {
    for (const side of [-1,1]) for (const lower of [false,true]) {
      const lock = new THREE.ConeGeometry(1,1,6,1);
      const y = lower ? -.121 : -.082;
      const x = .185 * (f.cheek + f.jaw) / 2;
      lock.scale(.062,lower ? .115 : .15,.08);
      lock.rotateZ(-side * (lower ? 2.16 : 1.79));
      add(lock, (x, y) => tint.clone().multiplyScalar(.84 + (y+.12)*2),
        [side * (x + (lower ? .022 : .044)), y, .042]);
    }
  }
  // Bound each socket by the actual skull, including malformed legacy heights.
  const eyeWidth=(face.irisScale ? .071 : .072)*f.eyeSize,eyeHeight=eyeWidth*(face.irisScale && face.eye==="round" ? 1.14 : face.eye==="almond"?.78:face.eye==="crescent"?.7:.96)*THREE.MathUtils.clamp(Number.isFinite(f.eyeHeight)?f.eyeHeight:1,.7,1.2);
  for(const side of [-1,1]) {
    const y=.026+(side*(seed-.5)*.009),tilt=side*f.eyeTilt*Math.PI/180;
    let fit=1;
    for(let attempt=0;attempt<12;attempt++) {
      let inside=true;
      for(let i=0;i<32;i++) {
        const angle=i/32*Math.PI*2,dx=Math.cos(angle)*eyeWidth*1.42*fit;
        if(!Number.isFinite(surface(side*.119*f.eyeSpacing*fit+dx,y+Math.sin(angle)*eyeHeight*1.42*fit+dx*tilt))) {inside=false;break;}
      }
      for(const dx of [-eyeWidth*.8,0,eyeWidth*.8]) if(!Number.isFinite(surface(side*.119*f.eyeSpacing*fit+dx*fit,y+eyeHeight*fit*1.5+.02)))inside=false;
      if(inside)break;
      fit*=.94;
    }
    const x=side*.119*f.eyeSpacing*fit,w=eyeWidth*fit,h=eyeHeight*fit;
    addWildsFaceEye(builder,{center:[x,y,0],width:w,height:h,depth:.009,tilt,skin:primary,iris,upperIris:face.hybrid ? accent : undefined,seed:seed+side*.11,segments:portrait ? 40 : face.irisScale ? 18 : 16,irisScale:creatureIrisScale(face.irisScale),catchlights:face.catchlights,pupil:f.pupil,highlight:f.highlight,surface,coatAt});
    const browY=y+h*1.36,browTilt=f.brow==="heroic"?-.013:f.brow==="curious"?.016:f.brow==="mischievous"?side*.013:0;
    const brow=new THREE.CatmullRomCurve3([[-w*.8,-browTilt],[0,.012],[w*.8,browTilt]].map(([dx,dy])=>new THREE.Vector3(x+dx,browY+dy,surface(x+dx,browY+dy)+.002)));
    // Portrait brows use the existing second pose for a raised arch.
    // Keep each vertex at its original relief above this creature's skin.
    add(new THREE.TubeGeometry(brow,portrait?10:5,.004,portrait?6:3,false),tint.clone().multiplyScalar(.55).getStyle(),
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
    add(new THREE.SphereGeometry(1,portrait?20:10,portrait?14:6),(x,y)=>(face.irisScale ? marking : tint).clone().multiplyScalar((face.irisScale ? .76 : .25)+Math.max(0,y+.055)*6),[0,-.055,surface(0,-.055)+.008],[.032*f.muzzle,.02,.022]);
  }
  const beaked=face.mouth==="beak",smiling=face.portraitSmile || face.mouth==="smile";
  const mouthWidth=(beaked?.047:face.portraitSmile?.074:face.irisScale?.046:face.mouth==="muzzle"?.078:.066)*f.muzzle;
  const mouthY=beaked?-.055:-.121, mouthHeight=beaked?.015:portrait?.010:face.portraitSmile?.012:face.irisScale?.017:.024;
  // A dark opening with a skin lip that intersects the skull around its entire root.
  // The beak split follows the existing cone's front envelope instead of the cheek.
  const smileAt = (x: number) => {
    const t = Math.abs(x / mouthWidth);
    return mouthY + (face.portraitSmile ? .06 * (t - .48) ** 2 : smiling ? .029 * t * t : face.irisScale && !beaked ? .017 * t * t : 0);
  };
  const mouth=radialPatch([0,.55,.78,1,1.18],32,(r,angle)=>{
    const x=Math.cos(angle)*mouthWidth*r,y=smileAt(x)+Math.sin(angle)*mouthHeight*r;
    return [x,y,mouthSurface(x,y)+(r<=.78?(beaked?.01:.006):r<=1?.008:-.003)];
  });
  const mouthTint=new THREE.Color(Math.max(tint.r,tint.g,tint.b)<.15?"#955d73":"#24131d");
  const lipTint=down && face.irisScale ? new THREE.Color("#bc7469") : tint.clone().lerp(new THREE.Color("#b38e99"), Math.max(tint.r,tint.g,tint.b)<.15?.6:.24);
  add(mouth,(x,y)=>{
    const centerY=smileAt(x);
    const r=Math.hypot(x/mouthWidth,(y-centerY)/mouthHeight);
    return face.portraitSmile ? (r < .78 ? mouthTint : lipTint) : r < .65 ? mouthTint : lipTint;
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
  const result = builder.finish();
  // Give the continuous cornea one smooth normal field across the separately
  // triangulated pupil, iris, glints and sclera. The lids retain skin normals.
  const normal = result.getAttribute("normal"), ocular = result.getAttribute("faceOcular");
  const position = result.getAttribute("position"), n = new THREE.Vector3();
  for (let i = 0; i < ocular.count; i++) {
    if (!ocular.getX(i)) continue;
    const x = position.getX(i), y = position.getY(i);
    const cx = Math.sign(x) * .119 * f.eyeSpacing;
    n.set(x * 1.25 + (x - cx) * 4.1, (y - .026) * 4.8, 1).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  return result;
}

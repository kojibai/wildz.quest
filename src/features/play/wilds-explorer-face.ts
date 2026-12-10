import * as THREE from "three";
import type {WildsExplorerAnatomy} from "./wilds-explorer-anatomy";
import { WildsFaceGeometryBuilder, addWildsFaceEye, radialPatch } from "./wilds-face-geometry";

/** Match the authored skull surface so identity-dependent lips never sink into it. */
export function wildsExplorerFaceFrontDepth(anatomy: WildsExplorerAnatomy, x: number, y: number) {
  const detail = anatomy.detail, skullY = y / anatomy.faceHeight;
  const jaw = THREE.MathUtils.smoothstep(-skullY, 0, .225);
  const temple = skullY > .06 ? THREE.MathUtils.lerp(1, detail.temple, THREE.MathUtils.smoothstep(skullY, .06, .18)) : 1;
  const skullX = x / ((anatomy.cheek * (1 - jaw) + anatomy.jaw * jaw) * temple);
  const cheek = Math.exp(-Math.pow((Math.abs(skullX) - .11) / .07, 2) - Math.pow((skullY - detail.cheekHeight + .065) / .08, 2));
  const chin = Math.exp(-Math.pow(skullX / .085, 2) - Math.pow((skullY + .17) / .05, 2));
  return -Math.sqrt(Math.max(0, .225 ** 2 - skullX ** 2 - skullY ** 2)) * detail.depth - cheek * .009 - chin * detail.chin;
}

/** Face, eyes, lips, brows and ears share one vertex-colored mesh and one material. */
export function createWildsExplorerFace(anatomy:WildsExplorerAnatomy,skin:string,hair:string,remote=false) {
  const builder = new WildsFaceGeometryBuilder();
  const add = builder.add.bind(builder);
  const detail = anatomy.detail;
  const skinTint = new THREE.Color(skin), warmTint = new THREE.Color("#a86959");
  const noseRelief = (x: number, y: number) => {
    const bridge = Math.exp(-((x / (anatomy.noseWidth * detail.noseBridge * .58)) ** 2) - (((y - .006) / .053) ** 2));
    const tip = Math.exp(-((x / (anatomy.noseWidth * .83)) ** 2) - (((y + .037) / .027) ** 2));
    return anatomy.noseLength * (bridge * .47 + tip * detail.noseTip * .72);
  };
  const head=new THREE.SphereGeometry(.225,remote?16:24,remote?12:20),positions=head.getAttribute("position");
  for(let i=0;i<positions.count;i++){
    const x=positions.getX(i),y=positions.getY(i),z=positions.getZ(i),jaw=THREE.MathUtils.smoothstep(-y,0,.225);
    const cheek = Math.exp(-Math.pow((Math.abs(x)-.11)/.07,2)-Math.pow((y-detail.cheekHeight+.065)/.08,2));
    const chin = Math.exp(-Math.pow(x/.085,2)-Math.pow((y+.17)/.05,2));
    const temple = y > .06 ? THREE.MathUtils.lerp(1,detail.temple,THREE.MathUtils.smoothstep(y,.06,.18)) : 1;
    positions.setXYZ(i,x*(anatomy.cheek*(1-jaw)+anatomy.jaw*jaw)*temple,y*anatomy.faceHeight,z*detail.depth-(z<0?cheek*.009+chin*detail.chin:0));
  }
  head.computeVertexNormals();
  add(new THREE.CylinderGeometry(.076, .092, .16, remote ? 8 : 12), (_x, _y, z) =>
    skinTint.clone().multiplyScalar(z < 0 ? .91 : .95), [0, -.225, .015]);
  add(head,(x,y,z)=>{
    const cheeks = z < -.08 ? Math.exp(-Math.pow((Math.abs(x)-.11)/.055,2)-Math.pow((y+.045)/.065,2)) : 0;
    const jawShade = THREE.MathUtils.smoothstep(-y, .08, .23) * .12;
    return skinTint.clone().lerp(warmTint,cheeks*.2).multiplyScalar(1 - jawShade + Math.sin(x*75+y*59)*detail.skinVariation);
  });
  const nose = radialPatch([0, .26, .47, .68, .84, 1], remote ? 10 : 15, (radius, angle) => {
    const x = Math.cos(angle) * anatomy.noseWidth * 1.75 * radius;
    const y = -.011 + Math.sin(angle) * .09 * radius;
    const blend = 1 - THREE.MathUtils.smoothstep(radius, .65, 1);
    return [x, y, wildsExplorerFaceFrontDepth(anatomy, x, y) - noseRelief(x, y) * blend + .005 * (1 - blend)];
  }, -1);
  add(nose, (_x, y) => skinTint.clone().lerp(warmTint, .17 * Math.exp(-(((y + .037) / .03) ** 2))));
  const lip=new THREE.Color(skin).lerp(new THREE.Color("#9f4e4a"),.28).getStyle();
  for(const side of [-1,1]) {
    const eyeY = .018 + side * detail.asymmetry;
    add(new THREE.SphereGeometry(anatomy.earSize,8,6),(x,y,z)=>skinTint.clone().lerp(warmTint,z<.01&&Math.abs(y+.02)<.027?.23:0),[side*.217,-.02,.01],[.7,1.35,.65+detail.earAngle]);
    addWildsFaceEye(builder, {center:[side*anatomy.eyeSpacing,eyeY,-.205],width:anatomy.eyeSize,height:anatomy.eyeSize*detail.eyeHeight,depth:-.012,tilt:side*detail.eyeTilt,skin,iris:anatomy.iris,seed:detail.irisSeed+side*.07,segments:remote?12:16,lidFold:remote?undefined:detail.lidFold});
    const brow=new THREE.CatmullRomCurve3([new THREE.Vector3(side*(anatomy.eyeSpacing-.032),.062,-.188),new THREE.Vector3(side*anatomy.eyeSpacing,.071+anatomy.browTilt*.04,-.201),new THREE.Vector3(side*(anatomy.eyeSpacing+.035),.06,-.18)]);
    add(new THREE.TubeGeometry(brow,6,.006,3,false),hair,[0,0,0]);
    const nostrilX = side * anatomy.noseWidth * .57;
    const nostrilY = -.05;
    const nostrilZ = wildsExplorerFaceFrontDepth(anatomy, nostrilX, nostrilY) - noseRelief(nostrilX, nostrilY);
    add(new THREE.SphereGeometry(.006,6,4), skinTint.clone().multiplyScalar(.29).getStyle(), [nostrilX, nostrilY, nostrilZ], [1, .42, .35]);
  }
  const lipPoint = (x: number, y: number, relief: number) => new THREE.Vector3(x, y, wildsExplorerFaceFrontDepth(anatomy, x, y) - relief);
  const w = anatomy.mouthWidth;
  const upperLip = new THREE.CatmullRomCurve3([
    lipPoint(-w, -.106, .003), lipPoint(-w * .42, -.099 - detail.cupidBow, .007),
    lipPoint(0, -.103, .008), lipPoint(w * .42, -.099 - detail.cupidBow, .007), lipPoint(w, -.106, .003)
  ]);
  add(new THREE.TubeGeometry(upperLip,8,anatomy.lipFullness*.58,5,false),lip);
  const lowerLip = new THREE.CatmullRomCurve3([lipPoint(-w, -.107, .003),lipPoint(0, -.115, .008),lipPoint(w, -.107, .003)]);
  add(new THREE.TubeGeometry(lowerLip,8,anatomy.lipFullness*detail.lowerLip*.63,5,false),new THREE.Color(lip).multiplyScalar(1.08).getStyle());
  const mouth=new THREE.CatmullRomCurve3([lipPoint(-w,-.106,.008),lipPoint(0,-.108,.014),lipPoint(w,-.106,.008)]);
  add(new THREE.TubeGeometry(mouth,6,.0018,3,false),new THREE.Color(lip).multiplyScalar(.55).getStyle());
  if(anatomy.freckles&&!remote)for(let i=0;i<6;i++) {
    const side=i%2?1:-1;
    add(new THREE.SphereGeometry(.002,4,3),"#81513b",[side*(.08+(i%4)*.012),-.025-(i%3)*.01,-.205+(i%4)*.005],[1,1,.2]);
  }
  return builder.finish();
}

export function createWildsExplorerTorso(anatomy:WildsExplorerAnatomy) {
  const rings=[new THREE.Vector2(.17*anatomy.waist,-.25),new THREE.Vector2(.18*anatomy.waist,-.18),new THREE.Vector2(.2,-.05),new THREE.Vector2(.265*anatomy.shoulders,.16),new THREE.Vector2(.27*anatomy.shoulders,.23),new THREE.Vector2(.19,.3),new THREE.Vector2(.085,.34),new THREE.Vector2(.08,.39)];
  const geometry=new THREE.LatheGeometry(rings,16);geometry.scale(1,1,.72);return geometry;
}

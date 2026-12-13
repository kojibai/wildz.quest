import * as THREE from "three";
import type {WildsExplorerAnatomy} from "./wilds-explorer-anatomy";
import { wildsExplorerWaist } from "./wilds-explorer-trousers";
import { WildsFaceGeometryBuilder, addWildsFaceEye } from "./wilds-face-geometry";

/** Shared by the face, fitted features and scalp, in unscaled skull coordinates. */
export function wildsExplorerSkullWidth(anatomy: WildsExplorerAnatomy, y: number) {
  const jaw = THREE.MathUtils.smoothstep(-y, 0, .225);
  const temple = THREE.MathUtils.lerp(1, anatomy.detail.temple, THREE.MathUtils.smoothstep(y, .06, .18));
  return (anatomy.cheek * (1 - jaw) + anatomy.jaw * jaw) * temple;
}

/** Match the authored skull surface so identity-dependent lips never sink into it. */
export function wildsExplorerFaceFrontDepth(anatomy: WildsExplorerAnatomy, x: number, y: number) {
  const detail = anatomy.detail, skullY = y / anatomy.faceHeight;
  const skullX = x / wildsExplorerSkullWidth(anatomy, skullY);
  const cheek = Math.exp(-Math.pow((Math.abs(skullX) - .11) / .07, 2) - Math.pow((skullY - detail.cheekHeight + .065) / .08, 2));
  const chin = Math.exp(-Math.pow(skullX / .085, 2) - Math.pow((skullY + .17) / .05, 2));
  return -Math.sqrt(Math.max(0, .225 ** 2 - skullX ** 2 - skullY ** 2)) * detail.depth - cheek * .009 - chin * detail.chin;
}

// Each row runs from the centre line to the cheek. More samples sit at the
// turn under the tip, where the alar rim folds into the nostril and septum.
// Values are fractions of this explorer's projection, in skull coordinates.
const noseSections = [
  // height, centre, inner, nostril, wing, crease, cheek
  [ .077, -.12, -.12, -.12, -.12, -.12, -.12],
  [ .051,  .10,  .08,  .04,  .01, -.03, -.12],
  [ .026,  .24,  .20,  .12,  .05, -.01, -.12],
  [ .001,  .45,  .37,  .22,  .10,  .02, -.12],
  [-.019,  .71,  .61,  .40,  .22,  .07, -.12],
  [-.033,  .91,  .85,  .62,  .43,  .22, -.12],
  [-.043,  .94,  .89,  .69,  .58,  .32, -.12],
  [-.051,  .79,  .73,  .57,  .54,  .29, -.12],
  [-.058,  .59,  .42,  .22,  .41,  .19, -.12],
  [-.066,  .31,  .24,  .19,  .18,  .05, -.12],
  [-.082, -.12, -.12, -.12, -.12, -.12, -.12]
] as const;
const noseOffsets = [0,.23,.50,.79,1.04,1.59] as const;

export function createWildsExplorerNose(anatomy:WildsExplorerAnatomy, remote=false) {
  const positions:number[]=[], indices:number[]=[], uv:number[]=[];
  const {noseWidth,noseLength,detail}=anatomy;
  const lengthScale=.86 + .14*noseLength/.0475;
  const columns=remote ? 9 : 11;
  const half=(columns-1)/2;
  for(let row=0;row<noseSections.length;row++){
    if(remote && (row===1 || row===5)) continue;
    const section=noseSections[row]!;
    const start=positions.length/3;
    for(let i=-half;i<=half;i++){
      const col=Math.abs(i)+(remote && Math.abs(i)===4 ? 1 : 0);
      const offset=noseOffsets[col]!;
      const bridge=1-THREE.MathUtils.smoothstep(row,2,6);
      const x=Math.sign(i)*offset*noseWidth*(1+bridge*(detail.noseBridge-1));
      // Lift the wings above the central columella. Keep a continuous
      // skin rim beneath each inset so the opening reads from below.
      const wing=THREE.MathUtils.smoothstep(offset,0,1);
      const base=THREE.MathUtils.smoothstep(row,5,8);
      const y=section[0]*lengthScale + wing*base*.009;
      const tip=1-THREE.MathUtils.smoothstep(offset,.15,.9);
      const amount=section[col+1]!*(1+tip*(1-bridge)*(detail.noseTip-1));
      const z=wildsExplorerFaceFrontDepth(anatomy,x,y)-amount*noseLength;
      positions.push(x,y,z);
      uv.push(col,row);
      if(start && i>-half){
        const d=start+i+half, a=d-columns-1;
        // Mirrored diagonals keep light and silhouette symmetric.
        if(i<=0) indices.push(a,a+1,d,a,d,d-1);
        else indices.push(a,a+1,d-1,a+1,d,d-1);
      }
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Face, eyes, lips, brows and ears share one vertex-colored mesh and one material. */
export function createWildsExplorerFace(anatomy:WildsExplorerAnatomy,skin:string,hair:string,remote=false) {
  const builder = new WildsFaceGeometryBuilder();
  const add = builder.add.bind(builder);
  const detail = anatomy.detail;
  const skinTint = new THREE.Color(skin), warmTint = new THREE.Color("#a86959");
  const head=new THREE.SphereGeometry(.225,remote?16:24,remote?12:20),positions=head.getAttribute("position");
  for(let i=0;i<positions.count;i++){
    const x=positions.getX(i),y=positions.getY(i),z=positions.getZ(i);
    const cheek = Math.exp(-Math.pow((Math.abs(x)-.11)/.07,2)-Math.pow((y-detail.cheekHeight+.065)/.08,2));
    const chin = Math.exp(-Math.pow(x/.085,2)-Math.pow((y+.17)/.05,2));
    positions.setXYZ(i,x*wildsExplorerSkullWidth(anatomy,y),y*anatomy.faceHeight,z*detail.depth-(z<0?cheek*.009+chin*detail.chin:0));
  }
  head.computeVertexNormals();
  add(new THREE.CylinderGeometry(.09, .109, .23, remote ? 8 : 12), (_x, _y, z) =>
    skinTint.clone().multiplyScalar(z < 0 ? .91 : .95), [0, -.218, .015]);
  add(head,(x,y,z)=>{
    const cheeks = z < -.08 ? Math.exp(-Math.pow((Math.abs(x)-.11)/.055,2)-Math.pow((y+.045)/.065,2)) : 0;
    const jawShade = THREE.MathUtils.smoothstep(-y, .08, .23) * .12;
    const socket = z < -.08 ? Math.exp(-(((Math.abs(x)-anatomy.eyeSpacing)/.05)**2)-(((y-.024)/.038)**2)) : 0;
    const chinFold = z < -.08 ? Math.exp(-((x/.052)**2)-(((y+.13)/.023)**2)) : 0;
    return skinTint.clone().lerp(warmTint,cheeks*.22).multiplyScalar(1 - jawShade - .24*socket - .14*chinFold
      + Math.sin(x*75+y*59)*detail.skinVariation);
  });
  const nose=createWildsExplorerNose(anatomy,remote);
  const section=nose.getAttribute("uv");
  add(nose,(_x,_y,_z,i)=>{
    const row=section.getY(i), col=section.getX(i);
    const aperture=row===8 && col===2;
    const shade=aperture ? .14 : row===8 && (col===1 || col===3) ? .63
      : row===9 && col<4 ? .79 : col===4 && row>=5 && row<=8 ? .86 : 1;
    return skinTint.clone().lerp(warmTint,row>=5 && row<=8 && col<4 ? .115 : 0).multiplyScalar(shade);
  });
  const lip=new THREE.Color(skin).lerp(new THREE.Color("#9f4e4a"),.44).getStyle();
  for(const side of [-1,1]) {
    const eyeY = .018 + side * detail.asymmetry;
    add(new THREE.SphereGeometry(anatomy.earSize,8,6),(x,y,z)=>skinTint.clone().lerp(warmTint,z<.01&&Math.abs(y+.02)<.027?.23:0),[side*.217,-.02,.01],[.7,1.35,.65+detail.earAngle]);
    const surface = (x: number, y: number) => wildsExplorerFaceFrontDepth(anatomy, x, y);
    addWildsFaceEye(builder, {center:[side*anatomy.eyeSpacing,eyeY,0],width:anatomy.eyeSize,height:anatomy.eyeSize*detail.eyeHeight*.86,depth:-.0048,tilt:side*detail.eyeTilt,skin,iris:anatomy.iris,seed:detail.irisSeed+side*.07,segments:remote?12:16,lidFold:remote?undefined:detail.lidFold,surface});
    const browPoint = (x: number, y: number) => new THREE.Vector3(side * x, y, surface(side * x, y) - .002);
    const brow=new THREE.CatmullRomCurve3([browPoint(anatomy.eyeSpacing-.033,.055),browPoint(anatomy.eyeSpacing+.007,.065+anatomy.browTilt*.04),browPoint(anatomy.eyeSpacing+.039,.054)]);
    const eyebrow = new THREE.TubeGeometry(brow,6,.005,3,false);
    const points = eyebrow.getAttribute("position");
    for (let i=0;i<points.count;i++) {
      const u=eyebrow.getAttribute("uv").getX(i);
      const taper = .66 + .51*Math.sin(Math.PI*u) - .44*u;
      const center = brow.getPointAt(u);
      points.setY(i, center.y+(points.getY(i)-center.y)*taper);
    }
    add(eyebrow,hair);
  }
  const lipPoint = (x: number, y: number, relief: number) => new THREE.Vector3(x, y, wildsExplorerFaceFrontDepth(anatomy, x, y) - relief);
  const w = anatomy.mouthWidth;
  const upperLip = new THREE.CatmullRomCurve3([
    lipPoint(-w, -.102, .003), lipPoint(-w * .42, -.099 - detail.cupidBow, .007),
    lipPoint(0, -.103, .008), lipPoint(w * .42, -.099 - detail.cupidBow, .007), lipPoint(w, -.102, .003)
  ]);
  add(new THREE.TubeGeometry(upperLip,8,anatomy.lipFullness*.58,5,false),lip);
  const lowerLip = new THREE.CatmullRomCurve3([lipPoint(-w, -.107, .003),lipPoint(0, -.115, .008),lipPoint(w, -.107, .003)]);
  add(new THREE.TubeGeometry(lowerLip,8,anatomy.lipFullness*detail.lowerLip*.63,5,false),new THREE.Color(lip).multiplyScalar(1.08).getStyle());
  const mouth=new THREE.CatmullRomCurve3([lipPoint(-w,-.106,.008),lipPoint(0,-.108,.014),lipPoint(w,-.106,.008)]);
  add(new THREE.TubeGeometry(mouth,6,.0018,3,false),new THREE.Color(lip).multiplyScalar(.55).getStyle());
  if(anatomy.freckles&&!remote)for(let i=0;i<6;i++) {
    const side=i%2?1:-1;
    const x = side*(.08+(i%4)*.012), y = -.025-(i%3)*.01;
    add(new THREE.SphereGeometry(.002,4,3),skinTint.clone().multiplyScalar(.52).getStyle(),
      [x,y,wildsExplorerFaceFrontDepth(anatomy,x,y)-.0006],[1,1,.2]);
  }
  return builder.finish();
}

export function createWildsExplorerTorso(anatomy:WildsExplorerAnatomy, scaleX = 1, scaleZ = .76, slim = false, edition?:string, rank=0) {
  const waist = wildsExplorerWaist(slim);
  // Fit width and depth independently. The chest turns toward the neck
  // before the shoulders, so light rolls over the clavicles without a shelf.
  const w = anatomy.waist, s = anatomy.shoulders;
  const waistX = (waist.width + .016) / scaleX;
  const waistZ = (waist.front + .016) / scaleZ;
  // height, half width, chest depth. The first four rows form the rolled hem.
  const profile = [
    [-.212, waistX, waistZ], [-.216, waistX, waistZ], [-.211, waistX, waistZ], [-.198, waistX, waistZ],
    [-.155, waistX, waistZ], [-.115, .55*waistX + .45*.186*w, waistZ+.002],
    [-.070, .187*w, .141], [-.020, .194*w, .151], [.035, .209, .164],
    [.085, .229*s, .179], [.125, .244*s, .187], [.155, .251*s, .187],
    [.180, .252*s, .182], [.203, .246*s, .171], [.224, .232*s, .155],
    [.242, .209*s, .135], [.258, .176*s, .112], [.271, .139, .092],
    [.283, .104, .075], [.289, .065, .056]
  ];
  const rows = profile.map(([y, radius]) => new THREE.Vector2(radius, y));
  // Fold the lower edge back into the waistband. Both pieces follow the
  // spine here, so this fit only needs to be calculated at outfit creation.
  const hem = [
    { y: -.212, ease: -.017 },
    { y: -.216, ease: .011 },
    { y: -.211, ease: .016 },
    { y: -.198, ease: .016 }
  ];
  const torso = new THREE.LatheGeometry(rows, 24);
  const vertices = torso.getAttribute('position'), uv = torso.getAttribute('uv');
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i), y = vertices.getY(i), z = vertices.getZ(i);
    const row = i % rows.length;
    const edge = hem[row];
    const radius = rows[row].x;
    const front = Math.max(0, -z / radius);
    // Texture follows the length of the fabric, including the short hem rows.
    uv.setXY(i, uv.getX(i)*2, (y+.216)*2.5);
    if (edge) {
      const depth = z < 0 ? waist.front : waist.back;
      vertices.setXYZ(i, x / radius * (waist.width + edge.ease) / scaleX,
        edge.y, z / radius * (depth + edge.ease) / scaleZ);
      continue;
    }
    const neckline = .024 * front * THREE.MathUtils.smoothstep(y, .16, .29);
    const depth = profile[row][2];
    const back = THREE.MathUtils.lerp(.97, .88, THREE.MathUtils.smoothstep(y, -.16, .12));
    const fabric = .003 * Math.cos(6 * Math.atan2(x,z) + y*7) * Math.exp(-(((y+.09)/.084)**2));
    vertices.setXYZ(i, x, y - neckline, z / radius * (depth + fabric) * (z < 0 ? 1 : back));
  }
  // Weave the edition into the existing vertices, including a darker collar
  // and hem. Duplicate the first column at the side seam. No extra draw pass.
  if (edition) {
    const colors = new Float32Array(vertices.count * 3);
    for (let i = 0; i < vertices.count; i++) {
      const row = i % rows.length, column = Math.floor(i / rows.length) % 24;
      const bit = (column * rows.length + row) % 256;
      const thread = (parseInt(edition[Math.floor(bit/4)],16) >> (bit%4)) & 1;
      const band = row < 4 || row > 16 ? .45 : row === 4 || row === 16 ? 1.25 : 1;
      const light = band * (thread ? 1.09 : .86);
      const piping = row === 4 || row === 16 || (rank >= 3 && row === 14 && column%2===0);
      const accent = rank && (piping || (rank===4 && thread && row%3===0)) ? rank*.24 : 0;
      colors[i*3] = light + accent * (rank===2 ? 2 : .8);
      colors[i*3+1] = light + accent;
      colors[i*3+2] = light + accent * (rank===2 ? .1 : 1.7);
    }
    torso.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  }
  torso.computeVertexNormals();
  return torso;
}

// A single continuous stitch per genesis mark, in shirt-local coordinates.
const patterns: Record<string, [number, number][]> = {
  sprout: [[0,-1],[0,-.12],[-.58,.02],[-1,.74],[-.32,.57],[0,-.12],[.3,.69],[1,.99],[.78,.26],[0,-.12]],
  crescent: [[.5,.92],[-.24,1],[-.9,.55],[-1,-.22],[-.45,-.91],[.3,-1],[.88,-.55],[.08,-.46],[-.22,.27],[.5,.92]],
  river: [[-.95,.82],[-.3,.53],[.93,.63],[.48,.04],[-.81,-.31],[-.19,-.74],[.91,-.83]],
  "star-seed": [[0,1],[.29,.31],[1,0],[.29,-.31],[0,-1],[-.29,-.31],[-1,0],[-.29,.31],[0,1]],
  mountain: [[-1,-.65],[-.24,.95],[.19,.12],[.52,.48],[1,-.65],[0,-.77],[-1,-.65]],
  spiral: [[0,0],[.21,.15],[.14,.42],[-.28,.45],[-.58,.02],[-.38,-.58],[.32,-.74],[.91,-.21],[.78,.56],[.19,1],[-.68,.86],[-1,.34]]
};

/** Fit only the stitch centerline to the cloth, instead of raycasting each thread vertex. */
export function createWildsExplorerChestMark(torso: THREE.BufferGeometry, scaleX: number, scaleZ: number, seed: number, mark: string) {
  const path = patterns[mark] ?? patterns.sprout;
  const tilt = (seed - .5) * .38;
  const curve = new THREE.CatmullRomCurve3(path.map(([x,y]) =>
    new THREE.Vector3(.047*(x + tilt*y), .27 + .047*y, 0)));
  const points = curve.getSpacedPoints(28);
  const material = new THREE.MeshBasicMaterial();
  const collar = new THREE.Mesh(torso, material);
  collar.position.y = .2;
  collar.scale.set(scaleX, 1, scaleZ);
  collar.updateMatrixWorld();
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, 0, 1));
  const hits: THREE.Intersection[] = [];
  for (const point of points) {
    ray.ray.origin.set(point.x, point.y, -1);
    hits.length = 0;
    ray.intersectObject(collar, false, hits);
    point.z = (hits[0]?.point.z ?? -.13) - .002;
  }
  material.dispose();
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 28, .0045, 5);
}

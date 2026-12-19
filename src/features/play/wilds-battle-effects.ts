import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, DynamicDrawUsage,
  Group, Mesh, MeshBasicMaterial, Sprite, SpriteMaterial, SRGBColorSpace, Vector3, type Camera
} from "three";
import type { WildsBattleGesture, WildsBattleSide } from "./wilds-battle-motion";

const white = new Color("#fffde5"), shield = new Color("#7dffec"), focus = new Color("#acbfff");
const hot = new Color("#ffcc43"), ice = new Color("#58ffff"), violet = new Color("#f462ff");
const edge = {
  Grove: new Color("#1a935b"), Tide: new Color("#1682ed"), Stone: new Color("#734332"),
  Prism: new Color("#9845ff"), Spark: new Color("#ffab1c"), Ember: new Color("#ef3b16")
};

// One dynamic draw for both strikes, even when a counter overlaps a burst.
// Each segment uses two triangles. No particle objects, timers or frame state in React.
function createStrokes() {
  const budget = 768 * 6;
  const position = new BufferAttribute(new Float32Array(budget * 3), 3).setUsage(DynamicDrawUsage);
  const color = new BufferAttribute(new Float32Array(budget * 4), 4).setUsage(DynamicDrawUsage);
  const geometry = new BufferGeometry().setAttribute("position", position).setAttribute("color", color);
  const material = new MeshBasicMaterial({ vertexColors:true, transparent:true, depthWrite:false,
    side:DoubleSide, toneMapped:false, fog:false });
  material.forceSinglePass = true;
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = mesh.visible = false;
  mesh.renderOrder = 20;
  mesh.raycast = () => {};
  const right = new Vector3(), up = new Vector3(), forward = new Vector3(), base = new Vector3();
  let count = 0;
  function vertex(x:number, y:number, z:number, tint:Color, alpha:number) {
    position.setXYZ(count, base.x + right.x*x + up.x*y + forward.x*z,
      base.y + right.y*x + up.y*y + forward.y*z, base.z + right.z*x + up.z*y + forward.z*z);
    color.setXYZW(count++, tint.r, tint.g, tint.b, alpha);
  }
  function stroke(x:number,y:number,u:number,v:number,width:number,end:number,tint:Color,alpha:number,z=0,w=z) {
    const length = Math.hypot(v-y,u-x);
    if (length < .00001 || alpha <= 0) return;
    const dx = (v-y)/length, dy = (x-u)/length;
    vertex(x+width*dx,y+width*dy,z,tint,alpha);
    vertex(x-width*dx,y-width*dy,z,tint,alpha);
    vertex(u+end*dx,v+end*dy,w,tint,alpha);
    vertex(u+end*dx,v+end*dy,w,tint,alpha);
    vertex(x-width*dx,y-width*dy,z,tint,alpha);
    vertex(u-end*dx,v-end*dy,w,tint,alpha);
  }
  return {
    mesh, right, up, forward, base, stroke,
    glow(x:number,y:number,radius:number,tint:Color,alpha:number,z=0) {
      let u=x+radius, v=y;
      for (let i=1; i<=16; i++) {
        const dx=x+Math.cos(i*Math.PI/8)*radius, dy=y+Math.sin(i*Math.PI/8)*radius;
        vertex(x,y,z,tint,alpha);
        vertex(u,v,z,tint,0);
        vertex(dx,dy,z,tint,0);
        u=dx; v=dy;
      }
    },
    begin(camera:Camera) {
      count = 0;
      right.setFromMatrixColumn(camera.matrixWorld,0);
      up.setFromMatrixColumn(camera.matrixWorld,1);
      forward.setFromMatrixColumn(camera.matrixWorld,2);
    },
    finish() {
      mesh.visible = count > 0;
      geometry.setDrawRange(0,count);
      if (!count) return;
      for (const attribute of [position,color]) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0,count*attribute.itemSize);
        attribute.needsUpdate = true;
      }
    },
    dispose() { material.dispose(); geometry.dispose(); }
  };
}

function createStrike(showDamage: boolean) {
  const canvas = showDamage && typeof document !== "undefined" ? document.createElement("canvas") : undefined;
  if (canvas) { canvas.width = 256; canvas.height = 112; }
  const ctx = canvas?.getContext("2d");
  const texture = ctx && new CanvasTexture(ctx.canvas);
  if (texture) { texture.colorSpace = SRGBColorSpace; texture.generateMipmaps = false; }
  const label = new Sprite(new SpriteMaterial({map:texture ?? null, depthTest:false, depthWrite:false, toneMapped:false, fog:false}));
  label.raycast = () => {};
  label.renderOrder = 22;
  label.visible = false;
  return {
    label, tint:new Color(), start:new Vector3(), tip:new Vector3(), point:new Vector3(),
    gesture:null as WildsBattleGesture | null, elapsed:0, phase:0, force:1, guarded:false, focused:false, landed:false,
    print(damage:number) {
      if (!ctx || !texture || !(damage > 0)) return;
      ctx.clearRect(0,0,256,112);
      ctx.font = "italic 900 82px system-ui, sans-serif";
      ctx.lineJoin = "round";
      ctx.textAlign = "center";
      ctx.lineWidth = 14;
      ctx.strokeStyle = "#122231";
      const text = "−"+damage;
      ctx.strokeText(text,128,89,230);
      ctx.fillStyle = this.guarded ? "#82ffea" : this.focused ? "#c4d6ff" : "#fff5be";
      ctx.fillText(text,128,85,230);
      texture.needsUpdate = true;
      label.visible = true;
    },
    dispose() { texture?.dispose(); label.material.dispose(); }
  };
}

export function createBattleEffects(showDamage = true) {
  const group = new Group();
  group.name = "wilds-elemental-strikes";
  const batch = createStrokes();
  const { base, stroke, right, up, forward } = batch;
  const slots = { player:createStrike(showDamage), wild:createStrike(showDamage) };
  const both = [slots.player,slots.wild];
  group.add(batch.mesh,slots.player.label,slots.wild.label);
  const vector = new Vector3();

  function trail(hit:ReturnType<typeof createStrike>, g:WildsBattleGesture, fade:number) {
    base.copy(hit.start);
    vector.subVectors(hit.tip,base);
    const tx = vector.dot(right), ty = vector.dot(up), tz = vector.dot(forward);
    const distance = Math.hypot(tx,ty);
    if (distance < .035) return;
    const nx = -ty/distance, ny = tx/distance;
    const ranged = g.kind === "throw" || g.kind === "dart";
    const laser=g.element==="Prism", lightning=g.element==="Spark", fire=g.element==="Ember";
    const strands = g.kind === "pounce" || laser || fire ? 3 : lightning ? 1 : 2;
    const flicker = Math.floor((hit.phase+Math.max(0,hit.elapsed)*8)*5);
    // Refraction along the beam and an incandescent tip at the actual projectile.
    batch.glow(tx,ty,.26*hit.force,hit.tint,.72*fade,tz);
    batch.glow(tx,ty,.115*hit.force,white,.96*fade,tz);
    if (laser) {
      stroke(0,0,tx,ty,.15,.09,violet,fade*.24,0,tz);
      stroke(tx-.35,ty,tx+.35,ty,.005,.005,ice,fade,tz);
    }
    for (let lane=0; lane<strands; lane++) {
      const flank = lane === 0 ? 0 : lane === 1 ? 1 : -1;
      let x=0, y=0, z=0;
      for (let i=1; i<=14; i++) {
        const t=i/14, bow=Math.sin(Math.PI*t);
        const curl = g.kind === "coil" ? Math.sin(t*g.spin*2)*.2 :
          g.kind === "sweep" ? .3 : g.kind === "dive" || g.kind === "slam" ? .36 : .06;
        const wave = lightning ? Math.sin(i*26.7 + g.spin + flicker)*.145*g.shape :
          g.element === "Tide" ? .085*Math.sin(t*9 + hit.phase*4) :
          fire ? .064*Math.sin(t*19 + lane*5 + hit.phase*7) : 0;
        const offset = laser ? flank*.059*bow : bow*(flank*.115*g.shape + wave + (ranged ? 0 : curl*g.bank));
        const lift = !laser && g.kind === "throw" ? (Math.sin(Math.PI*t*hit.phase)-t*Math.sin(Math.PI*hit.phase))*g.lift*g.weight*g.arcScale : 0;
        const u=tx*t+nx*offset, v=ty*t+ny*offset+lift, w=tz*t;
        const width=hit.force*(laser ? (lane ? .009 : .033) : fire ? (.012+t*.082)*(lane ? .55 : 1)
          : (lane ? .016 : .042)*(.17+bow));
        const tint=laser && lane ? (lane===1 ? violet : ice) : lane ? hit.tint : edge[g.element];
        stroke(x,y,u,v,width*1.15,width,tint,fade*.84,z,w);
        if (!lane) {
          stroke(x,y,u,v,width*2,width*2,hit.tint,fade*.19,z,w);
          stroke(x,y,u,v,width*.44,width*.46,white,fade,z,w);
          if (lightning && i%3===1) {
            const sign = i%2 ? 1 : -1;
            const a=u+nx*sign*.17, b=v+ny*sign*.17;
            stroke(u,v,a,b,.021,.012,white,fade,w);
            stroke(a,b,a+.08*ny+nx*sign*.14,b-.08*nx+ny*sign*.14,.012,0,hit.tint,fade,w);
          }
          if (fire && i%2===0) {
            batch.glow(u,v,.19*t,hot,fade*.82,w);
            const height = .12+.19*Math.abs(Math.sin(i+hit.phase*6));
            stroke(u,v,u-.09*ny,v+height,.067*t,0,edge.Ember,.88*fade,w);
            stroke(u,v,u-.07*ny,v+height*.76,.034*t,0,hot,fade,w);
          }
        }
        x=u; y=v; z=w;
      }
    }
  }

  function burst(hit:ReturnType<typeof createStrike>, g:WildsBattleGesture, t:number) {
    base.copy(hit.point).addScaledVector(forward,.25);
    const ease = 1-(1-t)**3, alpha = 1-t*t;
    const defense = hit.guarded || hit.focused;
    const tint = hit.guarded ? shield : hit.focused ? focus : hit.tint;
    const spread = hit.force * (defense ? .65 : 1);
    // Bent shield plates, a coiling crescent, or a flattened fault wave.
    const heavy = g.kind === "slam" || g.kind === "charge";
    const radius = (.16+.47*ease)*spread;
    batch.glow(0,0,.56*spread,tint,(1-t)**3*.92);
    batch.glow(0,0,.31*spread,white,(1-t)**4);
    if (!defense && g.element === "Prism") {
      for (let i=0; i<6; i++) {
        const a=g.bank+i*Math.PI/3;
        stroke(0,0,Math.cos(a)*radius*1.52,Math.sin(a)*radius*1.52,.043*(1-t),0,
          i%2 ? ice : violet, alpha);
      }
    }
    const sweep = g.kind === "sweep" || g.kind === "coil";
    const count = defense ? 6 : 28;
    let x=0, y=0;
    for (let i=0; i<=count; i++) {
      const a=i/count * Math.PI*(sweep && !defense ? 1.45 : 2) + (defense ? Math.PI/6 : g.bank+t*g.spin*.24);
      const u=radius*Math.cos(a), v=radius*Math.sin(a)*(defense ? 1.24 : heavy ? .37 : .86) + (sweep ? u*g.bank*.42 : 0);
      if (i) {
        const width=(defense ? .045 : .029)*alpha*(sweep ? i/count*2 : 1);
        stroke(x,y,u,v,width,width,tint,.84*alpha);
        stroke(x,y,u,v,width*.32,width*.32,white,alpha);
      }
      x=u; y=v;
    }
    for (let i=0; i<(defense ? 8 : 14); i++) {
      const a=i*2.39996+g.spin + (g.element==="Grove" ? t*g.bank : 0);
      const speed=.58+.42*Math.sin(i*27+g.shape);
      const r=spread*(.18+ease*(.24+speed*.47));
      const dx=Math.cos(a), dy=Math.sin(a);
      const u=dx*r, v=dy*r + (g.element==="Ember" ? t*.42 : -t*t*(g.element==="Stone" ? .61 : .22));
      const length=spread*(.09+.21*speed)*(1-t);
      const startX=u-dx*length, startY=v-dy*length;
      if (defense) {
        stroke(startX,startY,u,v,.018,0,tint,alpha);
      } else if (g.element==="Spark") {
        const kinkX=(startX+u)*.5-.065*dy, kinkY=(startY+v)*.5+.065*dx;
        stroke(startX,startY,kinkX,kinkY,.023,.017,tint,alpha);
        stroke(kinkX,kinkY,u,v,.017,.002,white,alpha);
      } else if (g.element==="Ember") {
        batch.glow(u,v,.13*(1-t),edge.Ember,alpha);
        stroke(startX,startY,u,v,.006,.041*(1-t),edge.Ember,alpha);
        stroke(u,v,u+Math.cos(a+t*5)*.08,v+.19*(1-t),.032*(1-t),0,hot,alpha);
      } else {
        // Faceted leaves and crystals, falling rock chips, spray and hot cinders.
        const stone=g.element==="Stone", leaf=g.element==="Grove";
        const width=(stone ? .059 : leaf ? .043 : g.element==="Prism" ? .032 : .023)*spread*(1-t);
        const twist=leaf ? g.bank*.035 : 0;
        const midX=(startX+u)*.5-dy*twist, midY=(startY+v)*.5+dx*twist;
        stroke(startX,startY,midX,midY,stone ? width*.7 : 0,width,edge[g.element],alpha);
        stroke(midX,midY,u,v,width,stone ? width*.45 : g.element==="Tide" ? width*.74 : 0,tint,alpha);
        stroke(midX,midY,u,v,width*.34,0,white,alpha);
      }
    }
  }

  return {
    group,
    reset() {
      batch.mesh.visible=false;
      for (const hit of both) { hit.gesture=null; hit.label.visible=false; }
    },
    miss(side:WildsBattleSide) {
      const hit=slots[side];
      // Let the moving tip dissipate through follow-through. Only a
      // confirmed contact may produce a burst or a damage number.
      if(hit.elapsed<0)hit.elapsed=0;
    },
    launch(side:WildsBattleSide, gesture:WildsBattleGesture, position:Vector3, force:number) {
      const hit=slots[side];
      hit.start.copy(position);
      hit.tip.copy(position);
      hit.tint.set(gesture.color);
      hit.gesture=gesture;
      hit.force=force;
      hit.phase=0;
      hit.elapsed=-1;
      hit.landed=false;
      hit.label.visible=false;
    },
    trace(side:WildsBattleSide, tip:Vector3, phase:number) {
      slots[side].tip.copy(tip);
      slots[side].phase=phase;
    },
    contact(side:WildsBattleSide, point:Vector3, damage:number, guarded:boolean, focused:boolean) {
      const hit=slots[side];
      hit.point.copy(point);
      hit.landed=true;
      hit.elapsed=0;
      hit.guarded=guarded;
      hit.focused=focused;
      hit.print(damage);
    },
    frame(camera:Camera, delta:number, reduced:boolean, height=800) {
      if (!slots.player.gesture && !slots.wild.gesture) return;
      batch.begin(camera);
      for (const hit of both) {
        const g=hit.gesture;
        if (!g) continue;
        const age=hit.elapsed;
        if (!reduced && age<.16) trail(hit,g,1-Math.max(0,age)/.16);
        if (age<0) continue;
        if (!hit.landed) {
          hit.elapsed+=delta;
          if(hit.elapsed>=.16)hit.gesture=null;
          continue;
        }
        if (!reduced && age<.38) burst(hit,g,age/.38);
        if (hit.label.visible) {
          const label=hit.label;
          const depth=vector.subVectors(camera.position,hit.point).dot(forward);
          const pixel=2*depth/(Math.max(1,height)*camera.projectionMatrix.elements[5]!);
          const size=Math.max(.29,pixel*32)*(reduced ? 1 : 1+.22*Math.sin(Math.min(1,age/.17)*Math.PI))*Math.sqrt(hit.force);
          // Offset toward the defender, so counter hits read separately.
          // Clamp the billboard within the camera on narrow displays.
          const horizontal = -vector.dot(right);
          const limit = Math.max(0,depth/camera.projectionMatrix.elements[0]! - size*1.15);
          const outward = Math.sign(vector.subVectors(hit.point,hit.start).dot(right));
          const x = Math.min(limit,Math.max(-limit,horizontal+outward*size));
          label.position.copy(hit.point).addScaledVector(right,x-horizontal)
            .addScaledVector(up,.46+size*.48+(reduced ? 0 : Math.min(.13,age*.48)));
          label.scale.set(size*256/112,size,1);
          label.material.opacity=Math.min(1,(.72-age)*6);
        }
        hit.elapsed+=delta;
        if (hit.elapsed>=.72) { hit.gesture=null; hit.label.visible=false; }
      }
      batch.finish();
    },
    dispose() { batch.dispose(); for (const hit of both) hit.dispose(); }
  };
}

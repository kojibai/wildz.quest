import { driveStrike, softenHit, stepFootwork, type Footwork } from "./timed-footwork";

// A field fight has two independent clocks for recovery, one shared physics
// step and no alternating initiative. Only controls enter the simulation.
export type FieldMove = "quick" | "heavy" | "dodge" | "guard" | "focus";
export type FieldInput = { x:number; z:number; guard:boolean; move?:FieldMove };
export type FieldEvent = {
  tick:number; side:0|1; slot:0|1; damage:number;
  result:"hit"|"cross"|"miss"|"guard"|"parry"|"dodge";
};
export type FieldStats = {
  hp:number; power:number; guard:number; speed:number; id:string;
  scale?:number; ranged?:boolean; light?:number; heavy?:number;
};
export const NEUTRAL:FieldInput = {x:0,z:0,guard:false};
export const FIELD_HZ = 60;
export const STEP_MS = 1000/FIELD_HZ;
const clamp = (v:number,n:number) => Math.max(-n,Math.min(n,v));
function variation(seed:string) {
  let hash=17;
  for(let i=0;i<seed.length;i++) hash=(Math.imul(hash,31)+seed.charCodeAt(i))>>>0;
  return hash;
}

export function fieldFighter(stats:FieldStats,side:0|1) {
  const style=variation(stats.id);
  return {
    ...stats, x:side ? 1 : -1, z:0, vx:0,vz:0, dx:side ? -1 : 1,dz:0,
    stride: .036+Math.min(100,stats.speed)*.00035, reach:.98+(style%10)*.023,
    attacks:0, energy:50, focus:0, combo:0, lastLight:-100, lastHit:-100, hurt:-100,
    action:"idle" as FieldMove|"idle", start:-100, impact:-100, ready:0,
    nextDash:0, hold:false, queued:null as FieldMove|null, expires:0,
    shot:null as {x:number;z:number;vx:number;vz:number;until:number;power:number;cross:boolean}|null,
    powerAtStart:0,cross:false
  };
}
export type FieldBody = ReturnType<typeof fieldFighter> & { footwork?: Footwork };
export function createField(seed:string,a:FieldStats,b:FieldStats,ai=false) {
  const h=variation(seed);
  return {tick:0,rng:h,ai,nextThink:70+h%28,side:h%2 ? 1 : -1,
    actors:[fieldFighter(a,0),fieldFighter(b,1)] as [FieldBody,FieldBody]};
}
export type FieldState=ReturnType<typeof createField>;
export function copyField(state:FieldState):FieldState {
  const copy=(a:FieldBody)=>({...a,shot:a.shot && {...a.shot}});
  return {...state,actors:[copy(state.actors[0]),copy(state.actors[1])]};
}
export function parseFieldInput(raw:unknown):FieldInput {
  const v=raw as FieldInput;
  if(!v || !Number.isFinite(v.x)||!Number.isFinite(v.z)||Math.abs(v.x)>1||Math.abs(v.z)>1||
    typeof v.guard!=="boolean" || (v.move!==undefined && !["quick","heavy","dodge","guard","focus"].includes(v.move)))
    throw Error("wilds_pvp_intent_invalid");
  return {x:v.x,z:v.z,guard:v.guard,...(v.move ? {move:v.move} : {})};
}

function think(s:FieldState):FieldInput {
  const [foe,a]=s.actors;
  const dx=foe.x-a.x,dz=foe.z-a.z,d=Math.max(.01,Math.hypot(dx,dz));
  // Read the committed animation, never the opponent's queued input.
  // A tired fighter retreats. Ranged fighters try to keep a longer pocket.
  const tired=a.energy<12;
  const distance=a.ranged?1.7:1.1;
  const approach=d>distance+.25 && !tired ? .72 : d<distance-.25 || tired ? -.38 : 0;
  const circle=s.side*(d<1.5 ? .49 : .19);
  const input:FieldInput={x:(dx*approach-dz*circle)/d,z:(dz*approach+dx*circle)/d,guard:false};
  if(s.tick>=a.ready && s.tick>=s.nextThink){
    // A committed swing gives one chance to react after a visible windup.
    // Sidestep across the attack line toward open space, away from the rail.
    if(foe.action==="heavy" && s.tick-foe.start>=6 && foe.impact>=s.tick &&
        foe.impact-s.tick<8 && d<foe.reach+.85 && dx*foe.dx+dz*foe.dz<0){
      const side=a.x*dz-a.z*dx>=0?1:-1;
      const canSlip=!tired && s.tick>=a.nextDash;
      s.nextThink=s.tick+19;
      return {x:-side*dz/d,z:side*dx/d,guard:!canSlip,move:canSlip?"dodge":"guard"};
    }
    if(tired){
      s.nextThink=s.tick+24;
      return {...input,move:d>1.5?"focus":"guard"};
    }
    s.rng=(Math.imul(s.rng,1664525)+1013904223)>>>0;
    if(s.rng&4)s.side=-s.side;
    const pressure=foe.impact>=s.tick && foe.impact-s.tick<10;
    input.move=pressure && (s.rng&3)===0 ? "guard" : (d>1.85 || s.rng%5<2) && a.energy>=18 ? "heavy" : "quick";
    s.nextThink=s.tick+Math.max(46,91-Math.round(a.speed*.31))+(s.rng>>>8)%36;
  }
  return input;
}

function steer(s:FieldState,i:0|1,input:FieldInput){
  const a=s.actors[i],b=s.actors[1-i]!,t=s.tick;
  const len=Math.max(1,Math.hypot(input.x,input.z));
  const x=input.x/len,z=input.z/len;
  if(t>=a.ready) a.action="idle";
  if(t-a.lastHit>48) a.combo=0;
  a.energy=Math.min(50,a.energy+(a.action==="idle" ? .285 : .13));
  if(input.move) { a.queued=input.move; a.expires=t+(a.action==="quick" && input.move==="heavy" ? 20 : 8); }
  if(t>a.expires) a.queued=null;
  const move=a.queued ?? (input.guard ? "guard" : null);
  const hold=input.guard && a.hold;
  a.hold=input.guard;
  if(a.action==="guard" && !input.guard && t-a.start>=7) a.action="idle";
  if(move && (a.action==="idle" || (a.action==="guard" && move!=="guard"))){
    const cost=move==="heavy"?18:move==="guard"||move==="focus"?0:12;
    if(a.energy>=cost && (move!=="dodge"||t>=a.nextDash)){
      const dist=Math.max(.001,Math.hypot(b.x-a.x,b.z-a.z));
      a.dx=(b.x-a.x)/dist; a.dz=(b.z-a.z)/dist;
      a.action=move; a.queued=null; a.start=t; a.energy-=cost;
      if(move==="dodge"){
        const n=Math.hypot(x,z);
        if(n>.1){a.dx=x/n;a.dz=z/n;}else{const dx=a.dx;a.dx=-a.dz;a.dz=dx;}
        a.ready=t+15; a.nextDash=t+32;
      } else if(move==="guard"){
        if(hold) a.start=t-7;
        a.ready=t+16;
      } else if(move==="focus"){
        a.focus=Math.min(3,a.focus+1); a.energy=Math.min(50,a.energy+9); a.ready=t+24;
      } else {
        a.attacks++;
        const heavy=move==="heavy";
        const wind=Math.max(6,(heavy?17:10)-Math.floor(Math.min(100,a.speed)/19))
          +(s.ai ? i===1?14:0 : heavy?5:1);
        a.impact=t+wind; a.ready=a.impact+(heavy?17:9);
        a.cross=heavy && t-a.lastLight<=28;
        const raw=(heavy ? a.heavy : a.light) ?? (heavy ? 8+a.power*.21 : 6+a.power*.145);
        a.powerAtStart=Math.max(2,Math.round((raw-b.guard*.064)*(a.scale??1)*(a.cross?1.25:1)*(heavy?1+a.focus*.13:1)));
        if(heavy){ a.focus=0; a.lastLight=-100; }
      }
    }
  }
  // Both seats play from the left. Convert room coordinates back to
  // their own pad before evaluating a step, including on prediction replay.
  if (!s.ai || i===0) {
    const sign = i ? -1 : 1;
    const next = stepFootwork(a.footwork, x*sign, z*sign, t);
    if (next && next !== a.footwork) a.footwork = next;
  }
  const dash=a.action==="dodge" && t-a.start<9;
  const lunge=(a.action==="quick"||a.action==="heavy"&&!a.ranged) && t<a.impact;
  const step=a.footwork;
  const stride=step && step.held===step.direction && t-step.tick<6 && a.action!=="guard" ? 1.24 : 1;
  const run=dash?0:a.stride*stride*(a.action==="guard"?.46:lunge?.32:1);
  const push=dash?.118:lunge && Math.hypot(a.x-b.x,a.z-b.z)>.72?1.06/(a.impact-a.start):0;
  a.x=clamp(a.x+x*run+a.dx*push+a.vx,1.72);
  a.z=clamp(a.z+z*run+a.dz*push+a.vz,1.18);
  a.vx*=.71; a.vz*=.71;
}

function contact(s:FieldState,side:0|1,slot:0|1,landed:boolean,power:number,cross:boolean,out:FieldEvent[]){
  const a=s.actors[side],b=s.actors[1-side]!,t=s.tick;
  const slip=b.action==="dodge" && t-b.start<9;
  const guard=b.action==="guard",parry=guard && t-b.start<=4;
  const weight=guard ? .29 : softenHit(b.footwork,t);
  const damage=!landed||slip||parry ? 0 : Math.min(b.hp,Math.max(1,Math.round(power*weight)));
  if(damage){
    b.hp-=damage; b.hurt=t;
    const force=(guard?.025:(slot?.112:.06)*weight)/Math.max(.1,Math.hypot(b.x-a.x,b.z-a.z));
    b.vx+=(b.x-a.x)*force;b.vz+=(b.z-a.z)*force;
    a.combo=Math.min(9,a.combo+1);a.lastHit=t;
    if(!slot) a.lastLight=t;
  }else if(landed && parry && !slip){
    b.energy=Math.min(50,b.energy+7); a.ready=Math.max(a.ready,t+19);
  }
  out.push({side,tick:t,slot,damage,result:slip?"dodge":!landed?"miss":parry?"parry":guard?"guard":cross?"cross":"hit"});
}

function resolve(s:FieldState,i:0|1,out:FieldEvent[]){
  const a=s.actors[i],b=s.actors[1-i]!,t=s.tick;
  if(a.impact===t && (a.action==="quick"||a.action==="heavy")){
    const slot=a.action==="quick"?0:1;
    // Lock power at release. Footwork during flight only affects the defender.
    const power=driveStrike(a.footwork,a.start,t) ? a.powerAtStart*1.2 : a.powerAtStart;
    if(slot && a.ranged){
      a.shot={x:a.x,z:a.z,vx:a.dx*.138,vz:a.dz*.138,until:t+31,power,cross:a.cross};
    }else{
      const x=b.x-a.x,z=b.z-a.z,d=Math.hypot(x,z);
      contact(s,i,slot,d<=a.reach+slot*.17 && x*a.dx+z*a.dz>=.39*d,power,a.cross,out);
    }
  }
  const shot=a.shot;
  if(shot){
    const dx=b.x-shot.x,dz=b.z-shot.z;
    const r=Math.max(0,Math.min(1,(dx*shot.vx+dz*shot.vz)/(.138*.138)));
    const hit=Math.hypot(dx-shot.vx*r,dz-shot.vz*r)<.37;
    shot.x+=shot.vx;shot.z+=shot.vz;
    if(hit || t>=shot.until || Math.abs(shot.x)>2.25 || Math.abs(shot.z)>1.72){
      contact(s,i,1,hit,shot.power,shot.cross,out); a.shot=null;
    }
  }
}

// Both fighters move before either hit resolves, including simultaneous knockouts.
export function stepField(s:FieldState,left:FieldInput,right:FieldInput,out:FieldEvent[]){
  const [a,b]=s.actors;
  if(!a.hp||!b.hp)return;
  s.tick++;
  const rival=s.ai?think(s):right;
  steer(s,0,left);steer(s,1,rival);
  const dx=b.x-a.x,dz=b.z-a.z,d=Math.hypot(dx,dz);
  if(d<.97){
    const push=(.97-d)*.5/(d||1), x=d?dx*push:.485,z=dz*push;
    const sx=clamp(a.x-x,1.72)-(a.x-x)+clamp(b.x+x,1.72)-(b.x+x);
    const sz=clamp(a.z-z,1.18)-(a.z-z)+clamp(b.z+z,1.18)-(b.z+z);
    a.x+=sx-x;b.x+=sx+x;
    a.z+=sz-z;b.z+=sz+z;
  }
  resolve(s,0,out); resolve(s,1,out);
}

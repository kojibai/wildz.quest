import { dreamSeed, createWildsDreamTrial, WILDS_DREAM_ECHO_UPULSES, WILDS_DREAM_PREVIEW_UPULSES, type WildsDreamTrial, type WildsDreamTap } from "./wilds-dream-trial";
import {deriveKaiKlokMomentFromUPulse,KAI_BREATH_INHALE_SHARE} from "./kai-klok-moment";
import {deriveKaiMomentExpression} from "./kai-klok-teachings";

export const dreamRealms=["The Opal Sea","Emberfall","The Violet Crown","Jade Aurora","Rose Eclipse","The Sunken Sun"] as const;
export const dreamColors=["#80ffba","#68eaff","#ff995f","#ffea96"];
export function dreamAtmosphere(now:number){
  const moment=deriveKaiKlokMomentFromUPulse({uPulse:now,authority:"local"});
  const expression=deriveKaiMomentExpression(moment);
  return {moment,light:expression.day.visual[1],color:expression.ark.visual[0]};
}
export function startFlight(trial:WildsDreamTrial) {
  const seed=dreamSeed(trial.id);
  return {trial, route:trial.rounds.flat(), taps:[] as WildsDreamTap[], x:0,y:-.36,aimX:0,aimY:-.36,
    vx:0,vy:0,gateX:0,gateY:0,approach:0,misses:0,burst:0,shield:0,charge:1,
    elapsed:0,leg:0,realm:seed%6,seed,streak:0,phase:"flying" as "flying"|"lost",
    sky:dreamAtmosphere(trial.enteredUPulse),breath:0,total:0,shards:0,foes:0,
    shardX:0,shardY:0,collected:false,enemy:false,locked:false,damage:0,hit:0,
    lastCheckpoint:0,lastShard:0,level:0};
}
export type Flight=ReturnType<typeof startFlight>;
export const clampAim=(v:number)=>Math.min(.82,Math.max(-.82,v));
export function callCompanion(f:Flight){
  if(f.phase==="flying" && f.charge>=1){f.shield=5.1;f.charge=0;}
}

function newPattern(f:Flight,now:number){
  f.trial=createWildsDreamTrial(f.trial.assetId,now);
  f.route=f.trial.rounds.flat();f.taps=[];
}
function cross(f:Flight,now:number){
  f.seed=dreamSeed([f.trial.id,now,f.streak,f.shards,f.foes,f.misses].join("/"));
  f.sky=dreamAtmosphere(now);
  if(f.total && f.total%3===0)f.realm=(f.realm+1+f.seed%5)%6;
  f.enemy=f.total>=2 && (f.total%3===2 || (f.seed%7===0 && !f.enemy));
  f.leg=0;f.approach=0;f.damage=0;f.locked=false;f.collected=false;f.shield=0;
}

// Gate positions use normalized camera coordinates. Contacts use the shorter
// side of the viewport so a round gate remains round at every aspect ratio.
export function stepFlight(f:Flight,delta:number,aspect:number,now:number) {
  if(f.phase!=="flying")return;
  // Only the reward proof has a time window. Returning from a suspended tab
  // continues the same flight without minting an expired reward or taking a life.
  if(now>f.trial.enteredUPulse+WILDS_DREAM_ECHO_UPULSES){
    newPattern(f,now);cross(f,now);
  }
  const index=f.taps.length,rune=f.route[index];
  const t=Math.min(delta,.1);
  f.elapsed+=t; f.leg+=t;
  f.shield=Math.max(0,f.shield-t); f.charge=Math.min(1,f.charge+t/8);
  f.burst=Math.max(0,f.burst-t);f.hit=Math.max(0,f.hit-t);
  // Day, Ark and gate geometry follow the same Kai read used for play.
  // Refresh the full projection only when the integral pulse changes.
  if(Math.floor(now/1e6)!==f.sky.moment.pulse)f.sky=dreamAtmosphere(now);
  const pulse=(now%1e6)/1e6;
  f.breath=.5-.5*Math.cos(Math.PI*(pulse<KAI_BREATH_INHALE_SHARE?pulse/KAI_BREATH_INHALE_SHARE:
    1+(pulse-KAI_BREATH_INHALE_SHARE)/(1-KAI_BREATH_INHALE_SHARE)));
  const intensity=Math.min(1,f.total/30);
  const duration=(f.total===0?4.6:f.enemy?4.3:3.5)-intensity*.9+(f.seed%13)*.033;
  f.approach=Math.min(1,f.leg/duration);
  const angle=rune*Math.PI*.5+(f.seed%997)*.0063;
  const drift=(.06+intensity*.23+(f.enemy?.11:0))*Math.sin(f.elapsed*(1+f.realm*.19));
  const twist=f.realm%3;
  const current=f.sky.moment.arkIndex;
  const swell=f.breath-.5;
  f.gateX=Math.cos(angle+drift)*.55+(twist===0?drift*.38:0);
  f.gateY=Math.sin(angle+drift)*.37+.055+(twist===1?drift*.27:twist===2?.11*f.breath:0);
  // The six Arks turn the same breath into distinct paths through a realm.
  if(current===0)f.gateY+=.21*swell;
  else if(current===1)f.gateX*=1-.34*swell;
  else if(current===2)f.gateY+=.14*swell*Math.cos(angle);
  else if(current===3)f.gateX+=.25*swell;
  else if(current===4)f.gateY*=1-.36*swell;
  else {f.gateX+=.16*swell*Math.sin(angle);f.gateY+=.16*swell*Math.cos(angle);}
  f.gateX=clampAim(f.gateX);f.gateY=clampAim(f.gateY);
  f.shardX=clampAim(-.54*f.gateX+.19*Math.sin(angle+f.leg));
  f.shardY=-.47*f.gateY+.11*Math.cos(f.leg*1.4);
  const guide=f.shield>0 || (f.enemy && f.damage>=1);
  const targetX=guide?f.gateX:f.aimX,targetY=guide?f.gateY:f.aimY;
  const blend=1-Math.exp(-t*12);
  f.vx+=((targetX-f.x)*6-f.vx)*blend; f.vy+=((targetY-f.y)*6-f.vy)*blend;
  f.x=clampAim(f.x+f.vx*t); f.y=clampAim(f.y+f.vy*t);
  const sx=Math.max(1,aspect),sy=Math.max(1,1/aspect);
  const distance=Math.hypot((f.x-f.gateX)*sx,(f.y-f.gateY)*sy);
  if(!f.collected && f.approach<.76 && Math.hypot((f.x-f.shardX)*sx,(f.y-f.shardY)*sy)<.2){
    f.collected=true;f.shards++;f.lastShard=f.elapsed;f.charge=Math.min(1,f.charge+.35);
    if(f.shards%3===0)f.misses=Math.max(0,f.misses-1);
  }
  f.locked=f.enemy && f.damage<1 && distance<.34;
  if(f.locked){
    f.damage=Math.min(1,f.damage+t*(f.shield?2.7:1.15));
    if(f.damage===1){f.burst=.75;f.foes++;}
  }
  if(f.approach<1)return;
  const prior=f.taps.at(-1)?.uPulse??f.trial.enteredUPulse;
  if(now<=prior || ((index===0||index===2||index===5) && now<prior+WILDS_DREAM_PREVIEW_UPULSES))return;
  let completed;
  if(distance<.29 && (!f.enemy || f.damage>=1)){
    f.taps.push({rune,uPulse:now}); f.burst=.9; f.streak++; f.total++;
    if(f.taps.length===f.route.length){
      completed={trial:f.trial,taps:f.taps};
      f.lastCheckpoint=f.elapsed;f.level++;
      newPattern(f,now);
    }
  }else {
    f.streak=0;f.hit=.85;
    if(++f.misses>=3)f.phase="lost";
  }
  cross(f,now);
  return completed;
}

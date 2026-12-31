import { driveStrike, stepWeight, strikeCompression, strikeLoadFraction } from "./timed-footwork";
import {Vector3,type Camera} from "three";
import type { WildsBattleActorMount } from "./WildsBattleMotion";
import type { FieldDriver } from "./field-driver";
import type { BattleState } from "./battle-engine";
import type { createBattleEffects } from "./wilds-battle-effects";
import {projectWildsBattleGesture} from "./wilds-battle-motion";
import { playHapticPattern, wildsReceivedHitPattern } from "./wilds-haptics";

function channel(){
  return {position:new Vector3(), lastAttack:-1, phase:0, trail:false, pose:{head:0,tuck:0,bank:0,wings:0},
    gesture:null as ReturnType<typeof projectWildsBattleGesture>|null};
}

// Both seats see their own companion on the left. Only the presentation
// interpolates corrections. Hit tests always use the simulated positions.
export function fieldMotion(){
  const center=new Vector3(),right=new Vector3(),back=new Vector3(),point=new Vector3(),target=new Vector3();
  const ours=channel(), theirs=channel();
  let previous:FieldDriver|null=null;
  return function render(driver:FieldDriver,battle:BattleState,player:WildsBattleActorMount,wild:WildsBattleActorMount,
    playerForm:string|undefined,wildForm:string|undefined,camera:Camera,delta:number,reduced:boolean,
    effects:ReturnType<typeof createBattleEffects>,onImpact?:()=>void,flash?:null|(()=>void)){
    const state=driver.advance(delta,undefined,battle);
    const l=player.node.current?.parent,r=wild.node.current?.parent;
    if(!l||!r)return;
    const first=driver!==previous;
    previous=driver;
    if(first){effects.reset();ours.lastAttack=theirs.lastAttack=-1;ours.trail=theirs.trail=false;}
    const sign=driver.me?-1:1;
    const a=l.getWorldPosition(center).y,b=r.getWorldPosition(point).y;
    center.lerp(point,.5);
    camera.getWorldDirection(back);
    back.y=0;back.normalize().negate();
    right.set(back.z,0,-back.x);
    const unit=driver.duel?.94:.89;
    const tick=state.tick;
    for(const own of [true,false]){
      const c=own?ours:theirs;
      const body=state.actors[own?driver.me:1-driver.me]!;
      const x=body.x*sign,z=body.z*sign;
      point.copy(center).addScaledVector(right,x*unit).addScaledVector(back,z*unit);
      point.y+=(b-a)*Math.max(-.5,Math.min(.5,x/2));
      const smooth=!own?32:55;
      c.position.lerp(point,first||!driver.duel?1:1-Math.exp(-smooth*delta));
    }
    for(const own of [true,false]){
      const c=own?ours:theirs,side=own?"player":"wild",actor=own?player:wild;
      const node=actor.node.current!,parent=node.parent!;
      const body=state.actors[own?driver.me:1-driver.me]!;
      const attacking=body.action==="quick"||body.action==="heavy";
      const age=Math.max(0,tick-body.start);
      // Server corrections can move the estimated start tick. The attack
      // count identifies a single swing, so it never rewinds on an echo.
      const fresh=c.lastAttack!==body.attacks;
      if(fresh)c.phase=0;
      if(attacking)c.phase=Math.max(c.phase,Math.min(1,age/Math.max(1,body.impact-body.start)));
      const wind=attacking?c.phase:0;
      const recoil=Math.max(0,1-(tick-body.hurt)/11);
      const dash=body.action==="dodge"?Math.sin(Math.PI*Math.min(1,age/12)):0;
      if((attacking || body.shot) && fresh){
        c.lastAttack=body.attacks;
        c.gesture=projectWildsBattleGesture(battle[side],body.action==="quick"?0:1,battle.encounterSeed+"/"+body.attacks,own?playerForm:wildForm);
        effects.launch(side,c.gesture,actor.strike.current?.getWorldPosition(point)??c.position,c.gesture.weight);
        c.trail=true;
      }
      const g=c.gesture;
      const heavy=body.action==="heavy";
      const load=strikeLoadFraction(g?.windup??.25,heavy,body.cross);
      const coil=strikeCompression(wind,load)*(heavy?1:.62);
      const travel=Math.max(0,(wind-load)/(1-load));
      const arc=Math.sin(travel*Math.PI);
      const follow=attacking && wind===1?Math.max(0,1-(tick-body.impact)/Math.max(1,body.ready-body.impact)):0;
      const reach=wind<1?travel:follow*follow;
      const step=body.footwork;
      const weight=reduced || dash ? 0 : stepWeight(step,tick);
      const bank=step?.direction==="left" ? -weight : step?.direction==="right" ? weight : 0;
      const retreat=step?.direction==="back" ? weight : 0;
      const drive=attacking && !reduced && driveStrike(step,body.start,body.impact) ? 1 : 0;
      const lift=reduced?0:drive*arc*.11-weight*.055+arc*(g?.lift??0)*(g?.arcScale??1)*.78+dash*.11-coil*.06;
      point.copy(c.position);point.y+=lift;
      node.position.copy(parent.worldToLocal(point));
      target.copy(own?theirs.position:ours.position);
      parent.worldToLocal(target).sub(node.position);
      const lean=reduced?0:(arc*.22-coil*.09)*(g?.bank??0)+dash*body.dx*sign*.36-bank*.33;
      const pitch=drive*(arc*.27-coil*.21)-retreat*.31+reach*(g?.reachPitch??0)-coil*.25-recoil*.31;
      const sweep=g?.kind==="sweep" || g?.kind==="coil";
      // Turn against the strike before release. The cross carries the
      // previous light hit through the torso, never moving the hit volume.
      const twist=heavy && body.cross ? arc*.26 : 0;
      const turn=reduced?0:((sweep?arc*.5:0)+twist-coil*(heavy?.25:.12))*(g?.bank??0);
      node.rotation.set(reduced?0:pitch,Math.atan2(target.x,target.z)+turn,lean);
      actor.pose.current=!body.hp?"weakened":recoil>.55?"impact":body.action==="guard"?"brace":body.action==="focus"?"coil":
        attacking?wind<(reduced?.48:load)?"coil":"attack":dash?"attack":null;
      c.pose.head=-arc*.21+reach*.13;c.pose.tuck=weight*.22+coil*.36+arc*.18+dash*.34;c.pose.bank=lean;c.pose.wings=dash*.3;
      actor.attack.current=reduced?null:c.pose;
      if(body.shot){
        point.copy(center).addScaledVector(right,body.shot.x*sign*unit).addScaledVector(back,body.shot.z*sign*unit);
        const flight=1-(body.shot.until-tick)/31;
        point.y+=.62+(reduced || g?.element==="Prism"?0:Math.sin(Math.PI*flight)*(g?.lift??0)*.5);
        effects.trace(side,point,flight);
      }else if(attacking && tick<=body.impact && actor.strike.current){
        effects.trace(side,actor.strike.current.getWorldPosition(point),wind);
      }else if(c.trail){
        effects.miss(side);c.trail=false;
      }
    }
    for(const event of driver.events){
      const own=event.side===driver.me;
      const side=own?"player":"wild",c=own?ours:theirs;
      const defender=own?wild:player;
      c.trail=false;
      if(event.result==="miss"||event.result==="dodge"){effects.miss(side);continue;}
      if(!defender.target.current)continue;
      defender.target.current.getWorldPosition(target);
      const guarded=event.result==="guard"||event.result==="parry";
      const g=c.gesture??projectWildsBattleGesture(battle[side],event.slot,battle.encounterSeed,own?playerForm:wildForm);
      point.copy(c.position);point.y+=.58;
      effects.launch(side,g,point,g.weight*(event.result==="cross"?1.35:1));
      effects.trace(side,target,1);
      effects.contact(side,target,event.damage,guarded,event.result==="parry");
      if(!own&&!reduced){
        const pattern=wildsReceivedHitPattern(event.damage,battle.player.maxHp,guarded,!state.actors[driver.me].hp);
        if(pattern)playHapticPattern(pattern);
      }
      if(own&&!event.slot&&event.damage)flash?.();
      onImpact?.();
    }
    driver.events.length=0;
  };
}

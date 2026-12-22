import { wildField, type BattleAction, type BattleState } from "./battle-engine";
import { copyField, NEUTRAL, STEP_MS, stepField, type FieldEvent, type FieldInput, type FieldMove } from "./field-combat";
import { openDuel, type Command, type DuelPacket, type LiveDuel } from "./field-duel-simulation";
import type { PvpBattle } from "./pvp-battle-engine";

export type CombatSource =
  | {wild:BattleState; dispatch:(action:BattleAction)=>void}
  | {battle:PvpBattle; selfId:string; watch?:import("./field-feed").WatchField; send:(id:string,packet:DuelPacket)=>Promise<LiveDuel>};
export type FieldReadout={energy:number; combo:number; focus:number; dodge:boolean; threat:string; delayed:boolean};
export type FieldDriver=ReturnType<typeof createFieldDriver>;

const axis=(n:number)=>Math.round(Math.max(-1,Math.min(1,n))*32)/32;
const release=(c:FieldInput):FieldInput=>c.move?{x:c.x,z:c.z,guard:c.guard}:c;

// The renderer owns this disposable projection. Only the reducer or the
// accepted room snapshot writes damage, progress or a result.
export function createFieldDriver(source:CombatSource,stick:{x:number;z:number},update:(value:FieldReadout)=>void){
  const duel="battle" in source;
  const me=duel && source.battle.playerOrder[1]===source.selfId?1:0;
  const them=me===1?0:1;
  const sign=me===1?-1:1;
  const initial=duel ? source.battle.live??openDuel(source.battle,0) : null;
  let sim="wild" in source?wildField(source.wild):copyField(initial!.field);
  let finished=false;
  let frames:FieldInput[]=[];
  let behindSince:number|undefined;
  const events:FieldEvent[]=[], discarded:FieldEvent[]=[];
  const outstanding:(Command & {sent:number})[]=[];
  const pulses:FieldInput[]=[];
  let seq=initial?.seats[me].seq??0, ack=seq, acceptedTick=sim.tick;
  let acceptedCombo=sim.actors[me].combo;
  let peerAck=initial?.seats[them].seq??0;
  let lastEvent=sim.tick, elapsed=0, lastSend=-Infinity, lastRead=-Infinity;
  let lastReply=0, active=true, inFlight=0, remote=NEUTRAL, remoteUntil=0, sent=NEUTRAL;
  let guard=false, streamed=0, latency=48;
  const watcher=new AbortController();
  let retry:ReturnType<typeof setTimeout>|undefined;
  function watch(){
    if(!active || !("battle" in source) || !source.watch)return;
    const start=performance.now();
    source.watch(source.battle.id,live=>{
      const now=performance.now();
      streamed=now;
      reconcile(live,now-latency,now);
    },watcher.signal).catch(()=>{}).finally(()=>{
      streamed=0;
      if(active)retry=setTimeout(watch,performance.now()-start>10000?0:3000);
    });
  }
  watch();
  let read:FieldReadout|undefined;
  const keys=new Set<string>();
  function control():FieldInput{
    const x=axis(stick.x+Number(keys.has("right"))-Number(keys.has("left")))*sign;
    const z=axis(stick.z+Number(keys.has("down"))-Number(keys.has("up")))*sign;
    const held=guard||keys.has("guard");
    return !x&&!z&&!held?NEUTRAL:{x,z,guard:held};
  }
  function flush(){
    if(!frames.length || !("wild" in source))return;
    const batch=frames;
    frames=[];
    source.dispatch({type:"field",from:sim.tick-batch.length,frames:batch,seed:source.wild.encounterSeed});
  }
  // Never infer another player's press. Continue only their admitted direction
  // and animation, for at most the remaining lease. Replay our pending inputs
  // against the newest acknowledged pair of fighters.
  function predict(mine:FieldInput,other:FieldInput){
    discarded.length=0;
    const [a,b]=sim.actors;
    const left=a.hp,right=b.hp;
    stepField(sim,me?other:mine,me?mine:other,discarded);
    a.hp=left;b.hp=right;
  }
  function reconcile(live:LiveDuel,start:number,now:number){
    if(!active||!live)return;
    const accepted=live.seats[me].seq;
    const opponent=live.seats[them].seq;
    if(accepted<ack || opponent<peerAck || (accepted===ack && opponent===peerAck) || live.field.tick<acceptedTick)return;
    peerAck=opponent;
    ack=accepted;seq=Math.max(seq,ack);
    acceptedTick=live.field.tick;
    lastReply=now;
    while(outstanding.length && (outstanding[0]!.seq<=ack||outstanding[0]!.sent<now-500))outstanding.shift();
    for(const e of live.events) if(e.tick>lastEvent)events.push(e);
    lastEvent=live.field.tick;
    // Any input already sent is covered by the snapshot or replayed below.
    pulses.length=0;
    sim=copyField(live.field);
    acceptedCombo=sim.actors[me].combo;
    const own=live.seats[me], peer=live.seats[them];
    const ahead=Math.max(1,Math.min(12,Math.round((now-start)/2/STEP_MS)));
    remoteUntil=now+peer.until-live.at-ahead*STEP_MS;
    let mine=own.input;
    remote=peer.input;
    let index=0;
    for(let i=0;i<ahead;i++){
      const queued=outstanding[index];
      if(i>0 && queued && (i>=ahead-outstanding.length+index || queued.sent<=now-(ahead-i)*STEP_MS)){
        mine=queued.control;index++;
      }
      predict(mine,live.at+i*STEP_MS>peer.until?NEUTRAL:remote);
      remote=(i===0 && peer.next)||release(remote);
      mine=(i===0 && own.next)||release(mine);
    }
    // A reply to an older heartbeat must never cancel a fresh windup.
    for(;index<outstanding.length;index++)predict(outstanding[index]!.control,remote);
  }
  function transmit(c:FieldInput,now:number,contact=false){
    if(!("battle" in source))return;
    const changed=c.x!==sent.x||c.z!==sent.z||c.guard!==sent.guard;
    const pushed=streamed>0 && now-streamed<750;
    const fighting=sim.actors.some(a=>a.shot || a.impact>=sim.tick-5);
    // Send the onset of a timed step on its first simulation frame, under
    // the existing in-flight cap. Continued steering keeps its normal cadence.
    const step=changed && sim.actors[me].footwork?.tick===sim.tick;
    const interval=changed?33:fighting?72:pushed?(c===NEUTRAL?340:145):105;
    // Sample the room on contact instead of waiting for the next movement
    // sample. This is an ordinary control packet, never a client hit claim.
    if(!c.move && (inFlight>=((changed||contact)?2:1)||(!step && now-lastSend<(contact?24:interval))))return;
    while(outstanding.length && outstanding[0]!.sent<now-500)outstanding.shift();
    if(inFlight>=3){
      if(c.move){
        if(outstanding.length>=2)outstanding.shift();
        outstanding.push({seq:++seq,control:c,sent:now});
      }
      return;
    }
    const prior=outstanding.map(({seq,control})=>({seq,control}));
    const packet={seq:++seq,control:c,prior,seen:source.battle.transcript.length};
    if(c.move){
      outstanding.push({seq,control:c,sent:now});
      if(outstanding.length>2)outstanding.shift();
    }
    if(!lastReply)lastReply=now;
    lastSend=now;sent=c;inFlight++;
    source.send(source.battle.id,packet).then(live=>{
      const end=performance.now();
      latency=Math.min(240,latency*.75+(end-now)*.25);
      reconcile(live,now,end);
    }).catch(()=>{/* The next sample carries recent unconfirmed presses. */}).finally(()=>{inFlight--;});
  }
  function press(move:FieldMove,direction?:number){
    const c={...control(),move};
    if(direction){c.x=direction*sign;c.z=0;}
    // A frame hitch must not delay the network send. Rendering still uses
    // fixed steps, and a reply arriving before paint consumes the pulse.
    if(duel)transmit(c,performance.now());
    if(pulses.length===2)pulses.pop();
    pulses.push(c);
  }
  function advance(delta:number,now=performance.now(),battle?:BattleState){
    if(finished)return sim;
    // A dropped input batch breaks the predecessor chain for every subsequent
    // batch, even if prediction has already reached a knockout. Allow a normal
    // React commit, then rebuild only the disposable view from the reducer.
    if ("wild" in source && battle && battle.encounterSeed===source.wild.encounterSeed &&
        battle.player.id===source.wild.player.id) {
      const admitted=battle.field?.tick??0;
      const sentThrough=sim.tick-frames.length;
      if(admitted===sentThrough) behindSince=undefined;
      else if(admitted>sentThrough || now-(behindSince??=now)>=250){
        sim=wildField(battle);
        frames.length=events.length=0;
        elapsed=0;
        lastRead=-Infinity;
        behindSince=undefined;
      }
    }
    // A streamed KO can arrive without the matching room transcript. While
    // the HUD still holds an active battle, sample for the final snapshot
    // even though the simulation has stopped. Never replay a move here.
    if(duel && (!sim.actors[0].hp || !sim.actors[1].hp)){
      if(!inFlight && now-lastSend>=350){
        outstanding.length=0;
        transmit(NEUTRAL,now);
      }
      return sim;
    }
    elapsed+=Math.min(delta*1000,100);
    const held=control();
    while(elapsed+1e-6>=STEP_MS && sim.actors[0].hp && sim.actors[1].hp){
      elapsed-=STEP_MS;
      const c=pulses.shift()??held;
      if(duel){
        predict(c,now<remoteUntil?remote:NEUTRAL);
        if(!c.move)transmit(c,now,discarded.length>0);
        remote=release(remote);
      }else{
        stepField(sim,c,NEUTRAL,events);
        frames.push(c);
        if(events.length||frames.length>=90)flush();
      }
    }
    if(now-lastRead>=65 || (!!read?.threat !== !!(sim.actors[them].shot || sim.actors[them].impact>sim.tick || sim.actors[them].action==="guard"))){
      lastRead=now;
      const a=sim.actors[me],b=sim.actors[them];
      const threat=b.shot?"Incoming":b.impact>sim.tick?b.action==="heavy"?"Heavy strike":"Quick strike":b.action==="guard"?"Guarding":"";
      const combo=duel?acceptedCombo:a.combo;
      const energy=Math.floor(a.energy),dodge=energy>=12&&sim.tick>=a.nextDash;
      const lost=duel&&now-lastReply>900;
      if(!read||read.energy!==energy||read.combo!==combo||read.focus!==a.focus||read.dodge!==dodge||read.threat!==threat||read.delayed!==lost){
        read={energy,combo,focus:a.focus,dodge,threat,delayed:lost};update(read);
      }
    }
    return sim;
  }
  return {advance,me,duel,events,press,flush,keys,
    hold(value:boolean){guard=value;},
    reset(){
      guard=false;keys.clear();pulses.length=0;elapsed=0;
      stick.x=stick.z=0;
      if(duel && (sent.x||sent.z||sent.guard)) {
        lastSend=-Infinity;
        transmit(NEUTRAL,performance.now());
      }
    },
    finish(live?:LiveDuel){
      if(finished)return;
      finished=true;
      if(live){
        sim=copyField(live.field);
        for(const e of live.events)if(e.tick>lastEvent)events.push(e);
      }
      for(const actor of sim.actors){actor.action="idle";actor.shot=null;}
    },
    close(){active=false;watcher.abort();clearTimeout(retry);}
  };
}

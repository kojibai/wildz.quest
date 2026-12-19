import {copyField,createField,NEUTRAL,parseFieldInput,stepField,STEP_MS,type FieldInput,type FieldEvent,type FieldState} from "./field-combat";
import type {PvpBattle} from "./pvp-battle-engine";
import {canonicalPortableCardJson,sha256PortableBasis} from "./portable-card";

export type Command={seq:number; control:FieldInput};
export type DuelPacket=Command & {prior?:Command[]; seen?:number};
export type LiveDuel={
  field:FieldState; at:number; events:FieldEvent[];
  seats:[Seat,Seat];
};
type Seat={seq:number; until:number; input:FieldInput; next?:FieldInput};
export function openDuel(battle:PvpBattle,now:number):LiveDuel {
  const stats=(id:string)=>{
    const {card,hp}=battle.players[id]!;
    return {id:card.assetId,hp,power:card.stats.power,guard:card.stats.guard,speed:card.stats.speed,ranged:true,
      light:card.abilities[0].power*.31+card.stats.power*.053,
      heavy:card.abilities[1].power*.36+card.stats.power*.079};
  };
  const seat=(id:string):Seat=>{
    const intent=battle.pendingIntents[id]?.intent;
    return {seq:0,until:now+300,input:!intent ? NEUTRAL : intent.type==="ability" ?
      {...NEUTRAL,move:intent.slot?"heavy":"quick"} : intent.type==="dodge" ?
      {...NEUTRAL,move:"dodge",z:intent.direction} : {...NEUTRAL,move:"guard"}};
  };
  const [a,b]=battle.playerOrder;
  return {field:createField(battle.seed,stats(a),stats(b)),at:now,events:[],seats:[seat(a),seat(b)]};
}

// Advance on the room clock only. Silence releases movement and guard. A
// disconnected peer never stalls an attack or authorizes a fabricated input.
export function runDuel(battle:PvpBattle,actorId:string,packet:DuelPacket,now:number):PvpBattle {
  const i=battle.playerOrder.indexOf(actorId);
  if(i<0) throw Error("wilds_pvp_actor_invalid");
  if(battle.phase!=="active") return battle;
  const input=parseFieldInput(packet.control);
  if(!Number.isSafeInteger(packet.seq)||packet.seq<1) throw Error("wilds_pvp_intent_invalid");
  const prior=battle.live??openDuel(battle,now);
  if(packet.seq<=prior.seats[i]!.seq) return battle;
  const previous=prior.seats[i]!;
  if(packet.seq>previous.seq+4096) throw Error("wilds_pvp_intent_invalid");
  const field=copyField(prior.field);
  const seats:[Seat,Seat]=[{...prior.seats[0]},{...prior.seats[1]}];
  const events:FieldEvent[]=[];
  const elapsed=Math.max(0,now-prior.at);
  const steps=Math.min(90,Math.floor((elapsed+.001)/STEP_MS));
  const start=Math.max(prior.at,now-90*STEP_MS);
  const at=start+steps*STEP_MS;
  for(let frame=0;frame<steps;frame++){
    const frameTime=start+(frame+1)*STEP_MS;
    for(const seat of seats) if(frameTime>seat.until && !seat.input.move)seat.input=NEUTRAL;
    stepField(field,seats[0].input,seats[1].input,events);
    for(const seat of seats) if(seat.input.move) {
      seat.input=seat.next??{x:seat.input.x,z:seat.input.z,guard:seat.input.guard};
      delete seat.next;
    }
  }
  // The next packet also carries outstanding presses. A faster heartbeat can
  // overtake a press without deleting it or executing a retransmit twice.
  const seat=seats[i]!;
  const presses:FieldInput[]=seat.input.move?[seat.input]:[];
  if(seat.next?.move) presses.push(seat.next);
  let seen=seat.seq;
  if(Array.isArray(packet.prior)) for(const cmd of packet.prior.slice(0,2)){
    if(!cmd || !Number.isSafeInteger(cmd.seq)||cmd.seq<=seen||cmd.seq>=packet.seq)continue;
    const c=parseFieldInput(cmd.control);
    if(c.move) presses.push(c);
    seen=cmd.seq;
  }
  if(input.move) presses.push(input);
  const first=presses[0],next=presses.at(-1);
  const held={x:input.x,z:input.z,guard:input.guard};
  seats[i]={seq:packet.seq,until:now+360,input:first??held,
    ...(first?{next:presses.length>1?next:held}:{})};
  const live={field,seats,at,events:events.length?[...prior.events,...events].slice(-8):prior.events};
  const updatedAt=new Date(now).toISOString();
  if(!events.length)return {...battle,live,pendingIntents:{},updatedAt};
  const [a,b]=battle.playerOrder;
  const players={...battle.players,[a]:{...battle.players[a]!,hp:field.actors[0].hp},[b]:{...battle.players[b]!,hp:field.actors[1].hp}};
  const actions:PvpBattle["transcript"][number]["actions"]=[];
  for(const e of events){
    const playerId=battle.playerOrder[e.side],other=e.side===0?b:a;
    const name=players[playerId]!.card.abilities[e.slot].name;
    if(e.result==="parry"||e.result==="guard"||e.result==="dodge"){
      actions.push({playerId:other,type:e.result==="dodge"?"dodge":"guard",damage:0,detail:e.result==="parry"?"Perfect parry.":e.result==="dodge"?"Clean dodge.":"Blocked."});
    }
    actions.push({playerId,type:"ability",slot:e.slot,damage:e.damage,
      detail:e.damage?(e.result==="cross"?"Cross combo · ":"")+name+" · "+e.damage+".":name+" missed."});
  }
  const turn=battle.turn;
  const digest=sha256PortableBasis(canonicalPortableCardJson({turn,actions,players}));
  const ended=!players[a]!.hp||!players[b]!.hp;
  const winnerId=!ended?null:players[a]!.hp?a:players[b]!.hp?b:null;
  return {...battle,players,live,updatedAt,phase:ended?"settled":"active",winnerId,
    resultReason:ended?winnerId?"knockout":"draw":null,pendingIntents:{},turn:ended?turn:turn+1,
    transcript:[...battle.transcript,{turn,actions,digest}]};
}

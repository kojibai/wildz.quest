import assert from "node:assert/strict";
import { test } from "node:test";
import { createField, NEUTRAL, stepField, STEP_MS, type FieldEvent, type FieldInput } from "../src/features/play/field-combat";
import { runDuel, type DuelPacket, type LiveDuel } from "../src/features/play/field-duel-simulation";
import { createFieldDriver } from "../src/features/play/field-driver";
import { createPvpBattle } from "../src/features/play/pvp-battle-engine";
import { pvpCardFromAsset } from "../src/features/play/multiplayer-card";
import { sealCollectedCard } from "../src/features/play/portable-card";
import { applyBattleAction, startWildBattle, wildField } from "../src/features/play/battle-engine";

const quick:FieldInput={...NEUTRAL,move:"quick"};
const heavy:FieldInput={...NEUTRAL,move:"heavy"};
const stats={id:"spark",power:50,guard:10,speed:40,hp:100,ranged:true};
const acceptedAt="2026-09-13T12:00:00.000Z";
function player(playerId:string,formId:string) {
  return {playerId,card:pvpCardFromAsset(sealCollectedCard({formId,ownerReceizId:playerId,encounterId:playerId,capturedAt:acceptedAt}))};
}
const battle=createPvpBattle({challengeId:"live",playerA:player("one","mintcub-1"),playerB:player("two","voltray-1"),acceptedAt});
const [a,b]=battle.playerOrder;

test("field contact samples space, simultaneous attacks, dash immunity and guard timing",()=>{
  function fight(right:FieldInput,delay=0,attack=quick,hp=100){
    const s=createField("fight",{...stats,hp},{...stats,hp});
    const events:FieldEvent[]=[];
    for(let i=0;i<55;i++)stepField(s,i===0?attack:NEUTRAL,i===delay?right:i>delay?{...right,move:undefined}:NEUTRAL,events);
    return {events,s};
  }
  assert.deepEqual(fight(quick,0,quick,1).s.actors.map(f=>f.hp),[0,0]);
  assert.equal(fight({...NEUTRAL,move:"dodge",z:1},4).events[0]?.result,"dodge");
  assert.equal(fight({...NEUTRAL,guard:true},5).events[0]?.result,"parry");
  assert.equal(fight({...NEUTRAL,guard:true}).events[0]?.result,"guard");
  assert.equal(fight({...NEUTRAL,z:1},0,heavy).events[0]?.result,"miss");
  assert.ok(fight(NEUTRAL,0,heavy).events[0]!.damage>0);
});

test("a silent rival never gates repeated attacks and equal or stale sequences cannot change them",()=>{
  const first=runDuel(battle,a,{seq:1,control:quick},1000);
  const second=runDuel(first,a,{seq:2,control:heavy},1335);
  assert.ok(second.players[b]!.hp<battle.players[b]!.hp);
  const result=runDuel(second,a,{seq:3,control:NEUTRAL},1980);
  assert.ok(result.players[b]!.hp<second.players[b]!.hp);
  assert.equal(result.live!.events.at(-1)?.result,"cross");
  assert.equal(runDuel(result,a,{seq:2,control:quick},2030),result);
  assert.equal(result.live!.seats[1].seq,0);
  assert.throws(()=>runDuel(result,"third",{seq:4,control:quick},2040));
  assert.throws(()=>runDuel(result,a,{seq:4,control:{...quick,x:NaN}},2040));
  assert.throws(()=>runDuel(result,a,{seq:Number.MAX_SAFE_INTEGER,control:quick},2040));
  assert.equal(battle.transcript.length,0);
});

test("an overtaking heartbeat delivers the missed opener and buffered finisher once, including after cold reopen",()=>{
  const first=runDuel(battle,a,{seq:3,control:NEUTRAL,prior:[{seq:1,control:quick},{seq:2,control:heavy}]},1000);
  const later=runDuel(first,a,{seq:2,control:heavy},1005);
  assert.equal(first,later);
  const final=runDuel(JSON.parse(JSON.stringify(later)),b,{seq:1,control:NEUTRAL},1920);
  assert.deepEqual(final.live!.events.map(e=>e.result),["hit","cross"]);
  assert.deepEqual(final,runDuel(first,b,{seq:1,control:NEUTRAL},1920));
});

test("a missed wild input batch cannot strand a fight at a predicted knockout",()=>{
  let accepted=startWildBattle({encounterSeed:"ai",player:{...stats,assetId:"one",name:"One",health:100},wild:{...stats,formId:"voltray-1",name:"Ray",health:100}});
  let batches=0;
  const driver=createFieldDriver({wild:accepted,dispatch(action){
    if(++batches===2)return;
    accepted=applyBattleAction(accepted,action);
  }},NEUTRAL,()=>{});
  for(let i=0;i<6000 && accepted.player.hp;i++){
    driver.advance(STEP_MS/1000,i*STEP_MS,accepted);
    driver.events.length=0;
  }
  assert.equal(accepted.phase,"defeated");
  assert.deepEqual(driver.advance(0,100001,accepted),accepted.field);
  driver.close();
});

test("wild pursuit runs without a tap and the reducer replays controls from its own predecessor",()=>{
  const initial=startWildBattle({encounterSeed:"ai",player:{...stats,assetId:"one",name:"One",health:100},wild:{...stats,formId:"voltray-1",name:"Ray",health:100}});
  let accepted=initial;
  const driver=createFieldDriver({wild:initial,dispatch(action){accepted=applyBattleAction(accepted,action);}},NEUTRAL,()=>{});
  for(let i=0;i<240;i++)driver.advance(STEP_MS/1000,i*STEP_MS);
  driver.flush();
  assert.ok(accepted.player.hp<initial.player.hp);
  const held=JSON.parse(JSON.stringify(accepted));
  assert.deepEqual(wildField(held),accepted.field);
  assert.equal(applyBattleAction(accepted,{type:"field",seed:"ai",from:0,frames:[quick]}),accepted);
  assert.equal(accepted.wild.hp,initial.wild.hp);
  driver.close();
});

test("both seats predict immediately while disconnected, reconcile newest first and retain a fresh windup", async()=>{
  for(const selfId of [a,b]){
    const pending:{packet:DuelPacket;reply:(live:LiveDuel)=>void}[]=[];
    const driver=createFieldDriver({battle,selfId,send:(_id,packet)=>new Promise(reply=>pending.push({packet,reply}))},NEUTRAL,()=>{});
    const now=performance.now();
    driver.advance(STEP_MS/1000,now);
    driver.press("quick");
    assert.equal(pending[1]?.packet.control.move,"quick");
    assert.equal(driver.advance(STEP_MS/1000,now+17).actors[driver.me].action,"quick");
    const older=runDuel(battle,selfId,pending[0]!.packet,1000);
    pending[0]!.reply(older.live!);
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(driver.advance(0,now+22).actors[driver.me].action,"quick");
    const current=runDuel(older,selfId,pending[1]!.packet,1020);
    const newer=runDuel(current,selfId,{seq:3,control:NEUTRAL},1340);
    driver.press("guard");
    driver.advance(STEP_MS/1000,now+130);
    driver.press("heavy");
    driver.advance(STEP_MS/1000,now+250);
    pending[3]!.reply(runDuel(newer,selfId,{seq:4,control:NEUTRAL},1450).live!);
    pending[2]!.reply(newer.live!);
    await new Promise(resolve=>setImmediate(resolve));
    assert.ok(driver.advance(0,now+251).tick>newer.live!.field.tick);
    assert.equal(driver.events.length,1);
    driver.close();
  }
});

test("a KO pushed without its transcript keeps sampling until the HUD receives the result",async()=>{
  let end=battle;
  for(let i=1;i<30 && end.phase==="active";i++)end=runDuel(end,a,{seq:i,control:heavy},1000+i*1200);
  assert.equal(end.phase,"settled");
  const packets:DuelPacket[]=[];
  const driver=createFieldDriver({battle,selfId:b,
    watch:async (_id,receive)=>receive(end.live!),
    send:async (_id,packet)=>{ packets.push(packet);return end.live!; }
  },NEUTRAL,()=>{});
  const now=performance.now();
  driver.advance(.02,now);
  await new Promise(resolve=>setImmediate(resolve));
  driver.advance(.02,now+200);
  assert.equal(packets.length,1);
  assert.deepEqual(packets[0]?.control,NEUTRAL);
  assert.deepEqual(packets[0]?.prior,[]);
  driver.advance(.02,now+400);
  assert.equal(packets.length,2);
  driver.finish(end.live);
  driver.advance(.02,now+900);
  assert.equal(packets.length,2);
  driver.close();
});

test("room pushes reach both seats, preserve simultaneous events and release cancelled readers",async()=>{
  const {fieldFeed,notifyField}=await import("../src/features/play/field-feed-server");
  const {readFieldFeed}=await import("../src/features/play/field-feed");
  const abort=new AbortController(),other=new AbortController();
  const packets:LiveDuel[][]=[[],[]];
  const work=[abort,other].map((controller,i)=>readFieldFeed(fieldFeed("test",battle.id,{},controller.signal),value=>{
    if(value.live)packets[i]!.push(value.live);
  }));
  const start=runDuel(battle,a,{seq:1,control:quick},100);
  const result=runDuel(runDuel(start,b,{seq:1,control:quick},100),a,{seq:2,control:NEUTRAL},450);
  notifyField("another",battle.id,{live:start.live});
  notifyField("test",battle.id,{live:result.live});
  abort.abort();
  other.abort();
  await Promise.all(work);
  assert.deepEqual(packets,[[result.live],[result.live]]);
  assert.equal(packets[0]![0]!.events.length,2);
  const cancel=fieldFeed("test",battle.id,{},new AbortController().signal).getReader();
  await cancel.cancel();
  notifyField("test",battle.id,{live:result.live});
});

test("server motion expires on disconnect, never accepts a client hit, and both fighters can end the match",()=>{
  const forged={seq:1,control:{...NEUTRAL,x:1,damage:999,hp:0},tick:9999};
  const moving=runDuel(battle,a,forged,1000);
  const idle=runDuel(moving,b,{seq:1,control:NEUTRAL},1500);
  const released=runDuel(idle,b,{seq:2,control:NEUTRAL},2800);
  assert.equal(released.live!.field.actors[0].x,idle.live!.field.actors[0].x);
  assert.equal(released.live!.field.tick,108);
  assert.deepEqual(released.players,battle.players);
  for(const player of [a,b]){
    let current=battle;
    for(let i=1;i<30 && current.phase==="active";i++){
      current=runDuel(current,player,{seq:i,control:heavy},1000+i*1200);
    }
    assert.equal(current.winnerId,player);
    assert.equal(current.phase,"settled");
    assert.equal(runDuel(current,player,{seq:100,control:quick},90000),current);
  }
});

test("one player keeps control against a silent seat through a lost press, then readers catch up at the same result",async()=>{
  const {restoreWildsMultiplayerRoom,advanceFieldDuel,fieldDuelView}=await import("../src/features/play/multiplayer-ledger");
  const roomKey="invite:1002100210021002";
  restoreWildsMultiplayerRoom({schema:"receiz.wilds_multiplayer_room.v1",roomKey,revision:1,updatedAt:acceptedAt,
    players:[],challenges:[],messages:[],battles:[battle]});
  const start=advanceFieldDuel(roomKey,battle.id,a,{seq:2,control:NEUTRAL,prior:[{seq:1,control:quick}],seen:0},1000);
  assert.equal(start.snapshot,null);
  const contact=advanceFieldDuel(roomKey,battle.id,a,{seq:3,control:NEUTRAL,seen:0},1400);
  assert.equal(contact.changed,true);
  assert.equal(contact.snapshot!.battles[0]!.transcript.length,1);
  const peer=advanceFieldDuel(roomKey,battle.id,b,{seq:1,control:NEUTRAL,seen:0},1450);
  assert.equal(peer.changed,false);
  assert.deepEqual(peer.snapshot!.battles[0]!.transcript,contact.battle.transcript);
  assert.equal(advanceFieldDuel(roomKey,battle.id,b,{seq:2,control:NEUTRAL,seen:1},1470).snapshot,null);
  assert.throws(()=>fieldDuelView(roomKey,battle.id,"other"));
  assert.deepEqual(fieldDuelView(roomKey,battle.id,a),fieldDuelView(roomKey,battle.id,b));
});

test("timed pad movement drives strikes and softens contact equally from either seat", () => {
  function hit(side:0|1, step:number, x:number, z:number, defend=false, held=false) {
    const s=createField("feet",stats,stats);
    // Keep even a long drift in reach so this compares landed hits only.
    s.actors[0].x=-.8;
    s.actors[1].x=.8;
    const events:FieldEvent[]=[];
    const sign=(side ? -1 : 1)*(defend ? -1 : 1);
    for(let tick=1;tick<=26;tick++) {
      const moving=tick===step || (held && tick>step);
      const pad=moving ? {x:x*sign,z:z*sign,guard:false} : NEUTRAL;
      const attack={...(!defend?pad:NEUTRAL),...(tick===10?{move:"quick" as const}:{})};
      const target=defend ? pad : NEUTRAL;
      stepField(s,side?target:attack,side?attack:target,events);
    }
    assert.equal(events.length,1);
    assert.equal(events[0]!.tick,19);
    assert.ok(events[0]!.damage>0);
    return events[0]!.damage;
  }
  for(const side of [0,1] as const){
    const base=hit(side,0,0,0);
    assert.ok(hit(side,10,0,-1)>base);
    assert.ok(hit(side,19,0,-1)>base);
    assert.equal(hit(side,20,0,-1),base);
    assert.equal(hit(side,1,0,-1,false,true),base);
    for (const [x,z] of [[0,1],[1,0],[-1,0]] as const) {
      assert.ok(hit(side,17,x,z,true)<base);
      assert.equal(hit(side,13,x,z,true),base);
      assert.equal(hit(side,20,x,z,true),base);
    }
  }
});

test("a direction must be deliberate and cannot auto-repeat on a held stick or a rapid reversal", async () => {
  const {stepFootwork,stepWeight,softenHit,driveStrike}=await import("../src/features/play/timed-footwork");
  assert.equal(stepFootwork(undefined,.2,.3,1),undefined);
  const up=stepFootwork(undefined,0,-1,2)!;
  assert.equal(stepFootwork(up,0,-1,90),up);
  assert.equal(driveStrike(up,8,16),false);
  assert.ok(stepWeight(up,4)>0);
  assert.equal(stepWeight(up,14),0);
  const back=stepFootwork(up,0,1,6)!;
  assert.equal(softenHit(back,6),1);
  assert.equal(stepFootwork(back,0,1,25),back);
  const reset=stepFootwork(back,0,0,26);
  const side=stepFootwork(reset,-1,0,27)!;
  assert.equal(softenHit(side,32),.78);
  assert.equal(softenHit(side,33),1);
});

test("a step and strike travel together once and replay from the accepted room snapshot",()=>{
  for(const self of [a,b]){
    const rival=self===a?b:a;
    const land=(z:number)=>{
      const first=runDuel(battle,self,{seq:1,control:{...quick,z}},1000);
      const world=runDuel(first,rival,{seq:1,control:NEUTRAL},1050);
      const held=JSON.parse(JSON.stringify(world));
      const resolve=(source:typeof world)=>runDuel(source,self,{seq:2,control:NEUTRAL},1320);
      const end=resolve(held);
      assert.deepEqual(end,resolve(world));
      assert.equal(end.live!.events.length,1);
      assert.equal(end.live!.events[0]!.damage,battle.players[rival]!.hp-end.players[rival]!.hp);
      return end.live!.events[0]!.damage;
    };
    assert.ok(land(self===a?-1:1)>land(0));
  }
});

test("a quick hit, a chained cross and a standalone heavy load differently and release by contact", async () => {
  const { strikeLoadFraction, strikeCompression } = await import("../src/features/play/timed-footwork");
  for (const windup of [.13, .25, .32]) {
    const light = strikeLoadFraction(windup, false, false);
    const cross = strikeLoadFraction(windup, true, true);
    const heavy = strikeLoadFraction(windup, true, false);
    assert.ok(light < cross && cross < heavy);
    for (const load of [light, cross, heavy]) {
      assert.equal(strikeCompression(0, load), 0);
      assert.equal(strikeCompression(load / 2, load), 1);
      assert.equal(strikeCompression(load, load), 0);
      assert.equal(strikeCompression(1, load), 0);
      assert.ok(strikeCompression(load * .99, load) < .002);
    }
  }
});

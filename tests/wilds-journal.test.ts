import { test } from "node:test";
import assert from "node:assert/strict";
import { createOwnerBoundInitialPlayState } from "../src/features/play/game-state";
import { createMemoryWildzContinuityDatabase } from "./support/memory-wildz-continuity-database";
import { journalRequest, journalTimeline, type JournalPage } from "../src/features/play/wilds-journal";
import { rememberWildsJourney } from "../src/features/play/wilds-journey";
import { journalLibrary } from "../src/features/play/wilds-journal-library";
import { embedJournal, journalMedia, makeJournalBook, readJournalPng } from "../src/features/play/wilds-journal-book";
import { sealWildzCardLocally } from "../src/lib/receiz/local-seal/seal-card";
import { withWildzPngPayloadChunk } from "../src/features/play/card-export";
import { createReceizNodeOfflineSealer } from "@receiz/sdk/offline/node";

const png=Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=","base64"));
const photo=new Blob([png.slice().buffer],{type:"image/png"});
const page:JournalPage={id:"private-id",at:1234,kind:"photo",name:"Ember",companion:"only-my-card",text:"A moonlit walk."};
const edition=()=>makeJournalBook("keeper","Moonrise",[page],async()=>photo);
test("personal memories preserve the original companion and never replay their progress",()=>{
  const state=createOwnerBoundInitialPlayState("keeper","2026-10-10T00:00:00.000Z");
  const before=JSON.stringify(state);
  const first=state.inventory[0]!;
  const memories=rememberWildsJourney([],{kind:"met",companionId:first.id,subjectId:"here",label:"In the clearing",position:{x:0,z:0}},1234);
  const journal=journalTimeline(state.inventory,memories,"keeper");
  assert.equal(new Set(journal.map(p=>p.companion)).size,state.inventory.length);
  assert.equal(journal.filter(p=>p.kind==="arrival" && p.companion===first.id).length,1);
  assert.equal(JSON.stringify(state),before);
  assert.equal(journalRequest("Please save this to my journal."),"");
  assert.equal(journalRequest("Add to my journal: Our first flight!"),"Our first flight!");
  assert.equal(journalRequest("Do you have a journal?"),undefined);
});
test("drafts and original media reopen on this device without network or cross-player disclosure",async()=>{
  const database=createMemoryWildzContinuityDatabase();
  const library=journalLibrary("keeper",database);
  await library.note(page,photo);
  await library.note(page,photo);
  await library.star(page.id);
  const reopened=journalLibrary("keeper",database);
  assert.deepEqual((await reopened.read()).notes,[page]);
  assert.deepEqual((await reopened.read()).stars,[page.id]);
  assert.deepEqual(new Uint8Array(await (await reopened.readMedia(page.id))!.arrayBuffer()),png);
  assert.deepEqual((await journalLibrary("friend",database).read()).notes,[]);
  assert.equal(await journalLibrary("friend",database).readMedia(page.id),null);
  database.failNextTransactionAfterPuts(1);
  await assert.rejects(library.note({...page,id:"interrupted"},photo));
  assert.equal(await library.readMedia("interrupted"),null);
  assert.deepEqual((await reopened.read()).notes,[page]);
});
test("editions carry chosen content and exact media only, rejecting unsealed, malformed and mixed inputs",async()=>{
  const book=await edition(), bytes=embedJournal(png,book), read=readJournalPng(bytes);
  assert.deepEqual(read,book);
  assert.doesNotMatch(JSON.stringify(read),/private-id|only-my-card/);
  assert.deepEqual(new Uint8Array(await journalMedia(read.pages[0]!)!.arrayBuffer()),png);
  const db=createMemoryWildzContinuityDatabase(),shelf=journalLibrary("friend",db);
  await assert.rejects(shelf.collect(new Blob([bytes.slice().buffer])));
  assert.deepEqual(db.dump().artifacts,[]);
  assert.deepEqual(db.dump().meta,[]);
  for(const bad of [{...book,pages:[page]}, {...book,pages:[{...book.pages[0],media:{type:"text/html",data:"Wg"}}]}]){
    assert.throws(()=>readJournalPng(withWildzPngPayloadChunk(png,"wildz.journal.v1",JSON.stringify(bad))));
  }
  await assert.rejects(makeJournalBook("keeper","Missing",[page],async()=>null));
  let called=false;
  await assert.rejects(sealWildzCardLocally({kind:"journal",payload:bytes,filename:"book.png",mapOwner:"friend",
    sealer:{async seal(){called=true;throw Error();}}}),/owner_mismatch/);
  assert.equal(called,false);
});

test("offline SDK journal sealing, collection, exact re-share and cold verification",{
  skip:!process.env.WILDZ_TEST_SEAL_DIRECTORY
},async()=>{
  const sealer=await createReceizNodeOfflineSealer({directory:process.env.WILDZ_TEST_SEAL_DIRECTORY!,fetch:async()=>{throw Error("network_disabled");}});
  const db=createMemoryWildzContinuityDatabase(),recipient=journalLibrary("friend",db);
  const book=await edition();
  for(const title of ["Dawn","Dusk"]){
    const payload=embedJournal(png,{...book,title});
    const {bytes}=await sealWildzCardLocally({kind:"journal",payload,filename:"field.png",mapOwner:"keeper",sealer});
    const file=new Blob([bytes.slice().buffer],{type:"image/png"});
    const id=await recipient.collect(file);
    assert.equal(await recipient.collect(file),id);
    const reopened=await journalLibrary("friend",db).open(id);
    assert.deepEqual(reopened.book,{...book,title});
    assert.deepEqual(new Uint8Array(await reopened.file.arrayBuffer()),bytes);
    await assert.rejects(journalLibrary("stranger",db).open(id));
    await assert.rejects(recipient.collect(new Blob([bytes.slice(0,-15).buffer])));
  }
  assert.equal((await recipient.read()).books.length,2);
  assert.deepEqual((await recipient.read()).notes,[]);
});

test("a moment keeps its private voice and navigation together, a field print carries only its visible credit",async()=>{
  const db=createMemoryWildzContinuityDatabase(),lib=journalLibrary("keeper",db);
  const voice=new Blob(["private recording"],{type:"audio/mp4"});
  const input={...page,position:{x:781,z:917},place:"A secret ridge"};
  db.failNextTransactionAfterPuts(2);
  await assert.rejects(lib.note(input,photo,voice));
  assert.equal(await lib.readMedia(page.id),null);
  assert.equal(await lib.readMedia(page.id+":voice"),null);
  assert.deepEqual((await lib.read()).notes,[]);
  await lib.note(input,photo,voice);
  await lib.rememberPrintTitle(page.id,"Moonrise");
  const reopened=journalLibrary("keeper",db);
  const [saved]=(await reopened.read()).notes;
  assert.deepEqual(saved,{...input,hasVoice:true,printTitle:"Moonrise"});
  assert.equal(await (await reopened.readMedia(page.id+":voice"))?.text(),"private recording");
  assert.equal(await journalLibrary("guest",db).readMedia(page.id+":voice"),null);
  const print=await makeJournalBook("keeper","Moonrise",[saved!],async()=>{throw Error("private");},"print");
  const copy=readJournalPng(embedJournal(png,print));
  assert.deepEqual(copy.pages,[{at:page.at,kind:"photo",name:"Ember",text:"Moonrise"}]);
  assert.equal(copy.edition,"print");
  assert.throws(()=>embedJournal(png,{...copy,pages:[...copy.pages,...copy.pages]}));
  assert.throws(()=>embedJournal(png,{...copy,pages:[{...copy.pages[0]!,media:{type:"image/jpeg",data:"AAAA"}}]}));
  const book=await makeJournalBook("keeper","Trip",[saved!],reopened.readMedia);
  assert.equal(book.pages[0]?.media?.type,"image/png");
  assert.doesNotMatch(JSON.stringify(book),/voice|secret ridge|position|Moonrise/i);
});


test("personal keepsakes seal each page and its original media, including both tracks of a narrated photograph",{
  skip:!process.env.WILDZ_TEST_SEAL_DIRECTORY
},async()=>{
  const {makeMemoryBook}=await import("../src/features/play/wilds-journal-book");
  const sealer=await createReceizNodeOfflineSealer({directory:process.env.WILDZ_TEST_SEAL_DIRECTORY!,fetch:async()=>{throw Error("network_disabled");}});
  const db=createMemoryWildzContinuityDatabase(),lib=journalLibrary("keeper",db);
  const voice=new Blob(["private voice"],{type:"audio/mp4"});
  const clip=new Blob(["private film"],{type:"video/webm"});
  for(const kind of ["photo","clip","voice","note","conversation"] as const){
    const item={...page,kind,id:"private-"+kind,...(kind==="photo"||kind==="clip"?
      {song:{id:"field-1",artist:"Artist",title:"Field song",second:76}}:{})};
    const media=kind==="photo"?photo:kind==="clip"?clip:kind==="voice"?voice:undefined;
    const draft=(await lib.note(item,media,kind==="photo"?voice:undefined)).notes[0]!;
    const memory=await makeMemoryBook("keeper",draft,lib.readMedia);
    const {bytes}=await sealWildzCardLocally({kind:"journal",payload:embedJournal(png,memory),filename:"memory.png",mapOwner:"keeper",sealer});
    const bad=bytes.slice();bad[40]^=1;
    await assert.rejects(lib.retainMemory(item.id,bad));
    assert.equal((await lib.read()).notes[0]?.originalDigest,undefined);
    const digest=await lib.retainMemory(item.id,bytes);
    const cold=journalLibrary("keeper",db);
    assert.equal((await cold.read()).notes[0]?.originalDigest,digest);
    const opened=await cold.open(digest);
    assert.deepEqual(new Uint8Array(await opened.file.arrayBuffer()),bytes);
    assert.deepEqual(opened.book,memory);
    if(media)assert.deepEqual(await journalMedia(opened.book.pages[0]!)!.arrayBuffer(),await media.arrayBuffer());
    if(kind==="photo")assert.equal(await journalMedia(opened.book.pages[1]!)!.text(),"private voice");
    assert.equal((await cold.read()).books.length,0);
    await assert.rejects(journalLibrary("someone",db).open(digest));
  }
});


test("a private photograph keeps the song and playback time offline without publishing listening history", async()=>{
  const {makeMemoryBook}=await import("../src/features/play/wilds-journal-book");
  const song={id:"field-1",artist:"Artist",title:"Field song",second:76};
  const input={...page,song};
  const database=createMemoryWildzContinuityDatabase();
  await journalLibrary("one",database).note(input,photo);
  const reopened=journalLibrary("one",database);
  const draft=(await reopened.read()).notes[0]!;
  const book=await makeMemoryBook("one",draft,reopened.readMedia);
  assert.deepEqual(readJournalPng(embedJournal(png,book)).pages[0]?.song,song);
  assert.deepEqual(new Uint8Array(await (await reopened.readMedia(input.id))!.arrayBuffer()),png);
  assert.equal((await journalLibrary("two",database).read()).notes.length,0);
  const selected=await makeJournalBook("one","Selected",[input],reopened.readMedia);
  const print=await makeJournalBook("one","Art",[input],reopened.readMedia,"print");
  assert.equal(selected.pages[0]?.song,undefined);
  assert.equal(print.pages[0]?.song,undefined);
  assert.throws(()=>embedJournal(png,{...print,pages:[{...print.pages[0]!,song}]}));
  assert.throws(()=>embedJournal(png,{...book,pages:[{...book.pages[0]!,song:{...song,second:-1}}]}));
});

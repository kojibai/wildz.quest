import type { WildzContinuityDatabase } from "../../lib/storage/wildz-indexed-db";
import { defaultContinuityDatabase } from "../../lib/receiz/wildz-active-identity";
import { createWildzSealedDocumentStore } from "../../lib/receiz/wildz-sealed-document-store";
import { journalMediaLimit, readJournalPng } from "./wilds-journal-book";
import type { JournalPage } from "./wilds-journal";

export const journalChanged="wildz:journal-changed";
export type ShelfEntry={madeHere?:boolean;digest:string; author:string; title:string; count:number; edition?:'print'};
type Shelf={notes:JournalPage[]; stars:string[]; books:ShelfEntry[]};
const empty=():Shelf=>({notes:[],stars:[],books:[]});

// The private notebook belongs to the local player. Its shelf only locates
// exact admitted documents. Neither controls a creature or a player save.
export function journalLibrary(owner:string, database:WildzContinuityDatabase=defaultContinuityDatabase){
  if (!owner) throw Error("Choose an explorer first.");
  const key="wildz:journal:v1:"+encodeURIComponent(owner);
  const documents=createWildzSealedDocumentStore(database);
  const mediaKey=(id:string)=>key+":media:"+id;
  const read=async()=>await database.read<Shelf>("meta",key) ?? empty();
  return {
    read,
    async readMedia(id:string){
      const media=await database.read<{bytes:ArrayBuffer;type:string}>("meta",mediaKey(id));
      return media ? new Blob([media.bytes],{type:media.type}) : null;
    },
    async note(page:JournalPage, media?:Blob, voice?:Blob) {
      if (voice && (page.kind!=="photo" || !media || !voice.size || voice.size>journalMediaLimit ||
          !voice.type.startsWith("audio/"))) throw Error("Try a shorter voice note.");
      if (media && (!media.size || media.size>journalMediaLimit)) throw Error("Try a shorter recording.");
      // WebKit private stores can reject Blob/File values. Snapshot the
      // original bytes before opening the atomic note + attachment write.
      const [imageBytes,voiceBytes]=await Promise.all([media?.arrayBuffer(),voice?.arrayBuffer()]);
      return database.transaction(["meta"],"readwrite",async tx=>{
        const shelf=await tx.get<Shelf>("meta",key) ?? empty();
        if(shelf.notes.some(n=>n.id===page.id))return shelf;
        if(media && imageBytes)await tx.put("meta",{bytes:imageBytes,type:media.type},mediaKey(page.id));
        if(voice && voiceBytes)await tx.put("meta",{bytes:voiceBytes,type:voice.type},mediaKey(page.id+":voice"));
        shelf.notes.unshift(voice ? {...page,hasVoice:true} : page);
        await tx.put("meta",shelf,key);
        return shelf;
      });
    },
    // Persist the draft first. The queue holds only small locators, never
    // canvas buffers, captured frames, or sound while another proof is running.
    async keep(page:JournalPage,media?:Blob,voice?:Blob){
      const shelf=await this.note(page,media,voice);
      void this.sign(page.id).catch(()=>{ /* Retry remains on the private page. */ });
      return shelf;
    },
    sign(id:string){
      return signMemory(owner,id);
    },
    async retainMemory(id:string,bytes:Uint8Array){
      const result=await documents.retain({bytes,filename:"wildz-memory.png",mimeType:"image/png"},opened=>{
        const book=readJournalPng(opened.payloadBytes);
        return async tx=>{
          const shelf=await tx.get<Shelf>("meta",key);
          const note=shelf?.notes.find(n=>n.id===id);
          const first=book.pages[0]!;
          if(!note || !shelf || book.edition || first.at!==note.at || first.kind!==note.kind ||
            first.song?.id!==note.song?.id || first.song?.title!==note.song?.title ||
            first.song?.artist!==note.song?.artist || first.song?.second!==note.song?.second ||
            first.text!==note.text || first.name!==note.name || book.pages.length!==(note.hasVoice?2:1) ||
            (note.hasVoice && book.pages[1]?.kind!=="voice"))throw Error("wildz_memory_mismatch");
          if(note.originalDigest && note.originalDigest!==opened.sealedArtifactSha256)throw Error("wildz_memory_already_signed");
          note.originalDigest=opened.sealedArtifactSha256;
          await tx.put("meta",shelf,key);
        };
      });
      return result.artifactSha256;
    },
    async rememberPrintTitle(id:string,title:string) {
      return database.transaction(["meta"],"readwrite",async tx=>{
        const shelf=await tx.get<Shelf>("meta",key) ?? empty();
        const note=shelf.notes.find(p=>p.id===id && p.kind==="photo");
        if(!note)throw Error("This page is missing its photograph.");
        if(note.printTitle!==title){
          note.printTitle=title;
          await tx.put("meta",shelf,key);
        }
        return shelf;
      });
    },
    async star(id:string) {
      return database.transaction(["meta"],"readwrite",async tx=>{
        const shelf=await tx.get<Shelf>("meta",key) ?? empty();
        shelf.stars=shelf.stars.includes(id)?shelf.stars.filter(s=>s!==id):[id,...shelf.stars];
        await tx.put("meta",shelf,key);
        return shelf;
      });
    },
    async collect(file:Blob,madeHere=false){
      if(file.size>64*1024*1024)throw Error("This edition is too large to open. Ask for a shorter volume.");
      const bytes=new Uint8Array(await file.arrayBuffer());
      const result=await documents.retain({bytes,filename:"wildz-journal.png",mimeType:"image/png"},opened=>{
        const {author,title,pages,edition}=readJournalPng(opened.payloadBytes);
        const digest=opened.sealedArtifactSha256;
        return async tx=>{
          const shelf=await tx.get<Shelf>("meta",key) ?? empty();
          if(shelf.books.some(b=>b.digest===digest))return;
          shelf.books.unshift({digest,author,title,count:pages.length,edition,...(madeHere?{madeHere:true}:{})});
          await tx.put("meta",shelf,key);
        };
      });
      return result.artifactSha256;
    },
    async open(digest:string){
      const shelf=await read();
      if(!shelf.books.some(b=>b.digest===digest) && !shelf.notes.some(p=>p.originalDigest===digest))throw Error("This book is not on your shelf.");
      const held=await documents.reopen(digest);
      return {digest,book:readJournalPng(held.payloadBytes),
        file:new Blob([held.exactSealedArtifactBytes.slice().buffer],{type:"image/png"})};
    }
  };
}

const signing=new Map<string,Promise<string>>();
let tail=Promise.resolve();
function signMemory(owner:string,id:string){
  const key=JSON.stringify([owner,id]);
  const current=signing.get(key);
  if(current)return current;
  const task=tail.then(async()=>{
    const {wildzGameplayBackground}=await import("../../lib/performance/wildz-gameplay-background");
    return wildzGameplayBackground.run(async()=>{
      const {defaultIdentityRepository}=await import("../../lib/receiz/wildz-active-identity");
      const identity=await defaultIdentityRepository.active();
      if(!identity?.username || identity.keyId!==owner)throw Error("wildz_proof_object_owner_mismatch");
      const library=journalLibrary(owner);
      const page=(await library.read()).notes.find(p=>p.id===id);
      if(!page)throw Error("wildz_memory_missing");
      if(page.originalDigest)return page.originalDigest;
      const [{makeMemoryBook,embedJournal},{memoryCover},{signJournal}]=await Promise.all([
        import("./wilds-journal-book"),import("./wilds-journal-cover"),import("./wilds-journal-recovery")
      ]);
      const author=identity.username.replace(/^@/,"").replace(/\.receiz\.id$/,"");
      const book=await makeMemoryBook(author,page,library.readMedia);
      const cover=await memoryCover(book);
      const artifact=await signJournal(owner,embedJournal(cover,book),book.title,id);
      return library.retainMemory(id,artifact.bytes);
    });
  }).finally(()=>{
    signing.delete(key);
    window.dispatchEvent(new CustomEvent(journalChanged,{detail:owner}));
  });
  signing.set(key,task);
  tail=task.then(()=>{},()=>{});
  return task;
}


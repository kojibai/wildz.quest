import { validSong } from "./wildz-radio";
import { receizBase64UrlDecode, receizBase64UrlEncode } from "@receiz/sdk";
import { readWildzPngPayloadChunks, withWildzPngPayloadChunk } from "./card-export";
import { splitWildzPngEnvelope } from "../../lib/receiz/wildz-png-envelope";
import { pageTitles, pageKinds, type JournalPage } from "./wilds-journal";

export type BookPage=Pick<JournalPage,"at"|"kind"|"name"|"text"|"song"> & {media?:{type:string; data:string}};
export type JournalBook={schema:"wildz.journal.v1"; author:string; title:string; pages:BookPage[]; edition?:"print"};
const keyword="wildz.journal.v1";
export const journalMediaLimit=8*1024*1024;
const tooLarge="This edition is too large. Select fewer memories to make a volume.";
const invalid="Choose an original Wildz field journal.";
function validString(value:unknown,max:number) {
  return typeof value==="string" && !!value.trim() && value.length<=max;
}

function checkBook(book:JournalBook){
  if(book?.schema!==keyword || Object.keys(book).some(k=>!["schema","author","title","pages","edition"].includes(k)) || !validString(book.author,100) || !validString(book.title,70) ||
    !Array.isArray(book.pages) || book.pages.length===0) throw Error(invalid);
  if(book.edition!==undefined && (book.edition!=="print" || book.pages.length!==1 || book.pages[0]?.kind!=="photo"))throw Error(invalid);
  if(book.pages.length>5000)throw Error(tooLarge);
  let size=0;
  for(const p of book.pages){
    if(!p || typeof p!=="object" || Object.keys(p).some(k=>!["at","kind","name","text","media","song"].includes(k)) || !pageKinds.includes(p.kind) || !Number.isSafeInteger(p.at) || p.at<0 || p.at>8640000000000000 ||
      !validString(p.text,8192) || (p.name!==undefined && !validString(p.name,160)))throw Error(invalid);
    if(p.song!==undefined && (book.edition || !["photo","clip"].includes(p.kind) || !validSong(p.song)))throw Error(invalid);
    const media = p.media;
    // The visible PNG itself is the print. Never embed the private negative,
    // voice note, full caption, coordinates or another copy of the frame.
    if(book.edition==="print"){
      if(media!==undefined || p.text!==book.title)throw Error(invalid);
      continue;
    }
    const format=p.kind==="photo"?/^image\/(?:jpeg|png)$/ : p.kind==="clip"?/^video\/(?:mp4|webm)$/ :
      p.kind==="voice"?/^audio\/(?:mp4|webm|ogg)$/ : undefined;
    if(!format){ if(media!==undefined)throw Error(invalid); continue; }
    if(!media || Object.keys(media).sort().join(",")!=="data,type" || typeof media.type!=="string" || !format.test(media.type) || typeof media.data!=="string" ||
      !/^[\w-]+$/.test(media.data) || media.data.length%4===1)throw Error(invalid);
    size+=Math.floor(media.data.length*3/4);
    if(size>journalMediaLimit) throw Error(tooLarge);
  }
  return book;
}

// A publication contains only the chosen pages. Never serialize a game card,
// account, transcript collection, position, draft key, or another held book.
export async function makeJournalBook(author:string,title:string,selection:readonly JournalPage[],read:(id:string)=>Promise<Blob|null>,edition?:"print",privateMemory=false){
  const pages:BookPage[]=[];
  let size=0;
  for(const p of selection){
    if(edition==="print"){
      pages.push({at:p.at,kind:p.kind,name:p.name,text:title});
      continue;
    }
    const page:BookPage={at:p.at,kind:p.kind,name:p.name,text:p.text};
    if(privateMemory && p.song)page.song=p.song;
    if(p.kind==="photo"||p.kind==="voice"||p.kind==="clip"){
      const blob=await read(p.id);
      if(!blob?.size)throw Error("This page is missing its recording or photograph.");
      size+=blob.size;
      if(size>journalMediaLimit)throw Error(tooLarge);
      page.media={type:blob.type.split(";")[0]!.toLowerCase(),data:receizBase64UrlEncode(new Uint8Array(await blob.arrayBuffer()))};
    }
    pages.push(page);
  }
  return checkBook({schema:keyword,author,title,pages,...(edition?{edition}:{})});
}

// A private keepsake includes the photographer's voice. A public print or
// selected anthology never gains that extra page implicitly.
export function makeMemoryBook(author:string, page:JournalPage, read:(id:string)=>Promise<Blob|null>){
  const pages=[page];
  if(page.hasVoice && page.kind==="photo")pages.push({
    kind:"voice",id:page.id+":voice",text:"Voice caption",at:page.at,name:page.name
  });
  return makeJournalBook(author,page.printTitle || page.name || pageTitles[page.kind],pages,read,undefined,true);
}

export function journalMedia(page:Pick<BookPage,'media'>){
  if(!page.media)return null;
  return new Blob([receizBase64UrlDecode(page.media.data).slice().buffer],{type:page.media.type});
}
export function embedJournal(cover:Uint8Array, book:JournalBook){
  const body=JSON.stringify(checkBook(book));
  if(body.length>13*1024*1024)throw Error(tooLarge);
  return withWildzPngPayloadChunk(cover,keyword,body);
}
// Domain decoder. Imports must first pass openWildzSealedDocument.
export function readJournalPng(bytes:Uint8Array){
  if(splitWildzPngEnvelope(bytes).trailer.length)throw Error(invalid);
  const rows=readWildzPngPayloadChunks(bytes,keyword);
  if(rows.length!==1 || rows[0]!.length>13*1024*1024)throw Error(invalid);
  return checkBook(JSON.parse(rows[0]!) as JournalBook);
}

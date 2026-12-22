export type SongMemory = { id:string; title:string; artist:string; second:number };
export type Track = Omit<SongMemory,"second"> & {album:string; mix?:number[]; genre?:string; alsoOn?:string; lyrics:boolean; catalogKey?:string};
export type Lines = [number,string][];

// Wildz rotation only. Keep historical song credits valid. Both the API and
// player check IDs so an older cached catalog cannot reintroduce a recording.
const excluded=new Set([
  "948204aa-373a-4eed-af3f-bde312854281", // Love With Order shares Mercy Under Pressure's recording
  "1560128830","1560129277", // Equity
  "1560104121","1560103701","1560104120", // Ingenuity
  "1569458680","1569458676", // Kelestial
  "1560097925","1560098360","1560098363","1560098361","1560098348", // Calling to Say
  "1584409561","1579067875","1559887732" // Singles
]);
export function inRotation(id:string){return !excluded.has(id);}

// Transport only. Never pass a catalog-supplied URL to the player, or put
// delivery details in the explorer's private SongMemory.
export const RADIO_CATALOG = "https://m4s3cyatbgcduvfo.public.blob.vercel-storage.com/catalog/v1/";

export function publicRecording(key?:string) {
  return key && /^[a-f0-9]{64}$/.test(key) ? RADIO_CATALOG+key+".mp3" : undefined;
}

export function validSong(song:SongMemory) {
  return song && typeof song==="object" && Object.keys(song).sort().join(",")==="artist,id,second,title"
    && typeof song.id==="string" && /^[a-zA-Z0-9_-]{1,128}$/.test(song.id)
    && typeof song.title==="string" && !!song.title.trim() && song.title.length<=160
    && typeof song.artist==="string" && !!song.artist.trim() && song.artist.length<=100
    && Number.isSafeInteger(song.second) && song.second>=0 && song.second<86400;
}

// Fractional playback progress stays local. Journal credits keep whole seconds.
export function radioBookmark(value:unknown) {
  if(!value || typeof value!=="object")return;
  const {position,...song}=value as SongMemory & {position?:number};
  if(!validSong(song))return;
  return {id:song.id,position:typeof position==="number" && Math.floor(position)===song.second ? position : song.second};
}

export function songTime(seconds:number) {
  const value=Math.floor(Math.max(0,seconds));
  return Math.floor(value/60)+":"+String(value%60).padStart(2,"0");
}

// Cue times are milliseconds in the artist's catalog. Seek and resume use
// the media clock directly, so a stalled connection can't advance the words.
export function lyricEnd(lines:Lines,ms:number) {
  let lo=0,hi=lines.length;
  while(lo<hi) {
    const mid=(lo+hi)>>>1;
    if(lines[mid]![0]<=ms)lo=mid+1;
    else hi=mid;
  }
  return lo;
}
export function lyricAt(lines:Lines,ms:number) {
  const line=lines[lyricEnd(lines,ms)-1];
  return line && ms-line[0]<6500 ? line[1] : "";
}

export function radioUrl(id:string,part:"audio"|"cover"|"lyrics") {
  return "/api/wildz/radio?"+part+"="+encodeURIComponent(id);
}

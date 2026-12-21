import points from "./mix-points.json" with {type:"json"};
import { releaseGenre } from "./genres";
import { inRotation, publicRecording, RADIO_CATALOG, validSong, type Lines, type Track } from "../../../../src/features/play/wildz-radio";

const origin="https://bjklock.com";
type Entry={track:Track; audio:URL; cover:URL|null; lyrics:Lines};
type Catalog=Map<string,Entry>;

// Only the published catalog selects media. Clients can request an ID and
// a byte range, never a URL, credentials or arbitrary upstream headers.
function media(value:unknown,cover=false) {
  if(typeof value!=="string")return null;
  try {
    const url=new URL(value,origin);
    if(url.username || url.password)return null;
    if(url.origin===origin && cover && url.pathname.startsWith("/song-art/"))return url;
    if(url.href.startsWith(RADIO_CATALOG))return url;
    if(url.origin==="https://receiz.com" && /^\/api\/(storage\/object|profile\/(showcase\/imported-source|originals\/media)|proof-material\/packages\/[a-f0-9]{64}\/artifact)$/.test(url.pathname))return url;
  } catch { /* Ignore an individual malformed asset. */ }
  return null;
}

async function readCatalog() {
  const response=await fetch(origin+"/music.json",{cache:"no-store",redirect:"error",signal:AbortSignal.timeout(9000)});
  if(!response.ok)throw Error("catalog");
  const catalog:Catalog=new Map();
  for(const row of await response.json()) {
    if(!row)continue;
    const {id,title,artist,album}=row;
    const audio=media(row.src);
    if(!audio || !inRotation(id) || !validSong({id,title,artist,second:0}) || typeof album!=="string" || catalog.has(id))continue;
    const lyrics:Lines=[];
    if(Array.isArray(row.lyrics))for(const line of row.lyrics) {
      if(Array.isArray(line) && Number.isSafeInteger(line[0]) && line[0]>=(lyrics.at(-1)?.[0]??0)
        && typeof line[1]==="string" && line[1].length<=512)lyrics.push([line[0],line[1]]);
    }
    const track:Track={id,title,artist,album,lyrics:lyrics.length>0};
    const genre=releaseGenre(row);
    if(genre)track.genre=genre;
    if(typeof row.albumTrack?.album==="string" && row.albumTrack.album.length<=160)track.alsoOn=row.albumTrack.album;
    // Only exact public catalog files can stream directly. Receiz originals
    // and signed/query-bearing URLs stay behind the ID-based range reader.
    const key=audio.href.slice(RADIO_CATALOG.length,-4);
    if(publicRecording(key)===audio.href)track.catalogKey=key;
    const digest=track.catalogKey??(typeof row.record?.media==="string"?row.record.media.toLowerCase():"");
    const measured=id+":"+digest;
    if(Object.hasOwn(points,measured))track.mix=points[measured as keyof typeof points];
    catalog.set(id,{track,audio,cover:media(row.cover,true),lyrics});
  }
  if(!catalog.size)throw Error("catalog");
  return catalog;
}

// One bounded snapshot per server, shared across concurrent opens and seeks.
// No player data, song bytes or pictures are kept here.
let current:Catalog|undefined, refresh:Promise<Catalog>|undefined, expires=0;
async function library(){
  if(current && Date.now()<expires)return current;
  return refresh??=readCatalog().then(catalog=>{
    expires=Date.now()+300_000;
    return current=catalog;
  }).catch(error=>{
    if(!current)throw error;
    expires=Date.now()+30_000;
    return current;
  }).finally(()=>{refresh=undefined;});
}

export async function GET(request:Request) {
  const params=new URL(request.url).searchParams;
  const part=params.keys().next().value;
  if(params.size && (params.size!==1 || (part!=="audio" && part!=="cover" && part!=="lyrics")))return new Response(null,{status:400});
  const range=request.headers.get("range");
  if(range && !/^bytes=(?:\d{1,14}-\d{0,14}|-\d{1,14})$/.test(range))return new Response(null,{status:416});
  try {
    const catalog=await library();
    const headers=new Headers({"Cache-Control":"public, max-age=300","X-Content-Type-Options":"nosniff"});
    if(!part)return Response.json(Array.from(catalog.values(),x=>x.track),{headers});
    const entry=catalog.get(params.get(part)!);
    if(!entry)return new Response(null,{status:404});
    if(part==="lyrics")return Response.json(entry.lyrics,{headers});
    const url=part==="audio"?entry.audio:entry.cover;
    if(!url)return new Response(null,{status:404});
    const upstream=await fetch(url,{cache:"no-store",redirect:"error",signal:request.signal,
      headers:{"Accept-Encoding":"identity",...(range?{Range:range}:{})}});
    const type=upstream.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase()??"";
    if(![200,206].includes(upstream.status) || !(part==="audio"?/^audio\//:/^image\/(png|jpe?g|webp|avif)$/).test(type)) {
      await upstream.body?.cancel();
      return new Response(null,{status:upstream.status===416?416:502});
    }
    for(const key of ["content-range","content-length","accept-ranges","content-type","etag","last-modified"]) {
      const value=upstream.headers.get(key);
      if(value)headers.set(key,value);
    }
    if(part==="audio")headers.set("Cache-Control","private, no-store");
    return new Response(upstream.body,{headers,status:upstream.status});
  }catch{return new Response(null,{status:503});}
}

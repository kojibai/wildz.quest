import type { WildsAudioScene } from "./wilds-audio-scene";
import type { KaiDayPhase } from "./kai-moment-expression";
import type { KaiWeekday } from "./kai-klok-moment";
import {themes} from "./wildz-radio-themes";
import { inRotation, lyricEnd, type Lines, type Track } from "./wildz-radio";

export const moods=["Open skies","Campfire","Heart to heart","After dark","Battle cry","Golden hour"] as const;
type Mood=typeof moods[number];
const character:Record<Mood,string>={
  "Open skies":"Bright · Expansive",Campfire:"Warm · Unhurried","Heart to heart":"Soulful · Intimate",
  "After dark":"Dreamy · Reflective","Battle cry":"Bold · Driving","Golden hour":"Playful · Dance"
};
export function isMood(mix:string):mix is Mood{return Object.hasOwn(character,mix);}
export function stationDescription(mix:string,cue:string){
  return mix==="world"?cue:isMood(mix)?character[mix]:"Change station";
}
export type Playlist={name:string; ids:string[]};
export type LibraryState={mix:string; favorites:string[]; playlists:Playlist[]};

export function sceneMood(scene?:WildsAudioScene):Mood {
  if(!scene)return "Open skies";
  if(scene.memorial || scene.activity==="recovery" || scene.combatPhase==="defeat")return "Campfire";
  if(scene.combatPhase==="victory" || scene.activity==="discovery")return "Golden hour";
  if(scene.activity==="combat" || scene.threat>=.6)return "Battle cry";
  if(scene.activity==="ritual")return "Heart to heart";
  if(scene.underRoof)return "Campfire";
  if(scene.time==="night")return "After dark";
  return "Open skies";
}

// Editorial Wildz stations, independent of the network order or recording URL.
// Songs without a placement remain searchable and playable in the full catalog.
const albums=new Map<string,Mood>();
function group(mood:Mood,...names:string[]){
  for(const name of names)albums.set(name,mood);
}
group("Open skies","Odyssey of Light","The Eternal Skroll","The Light Remembers","Ingenuity","Blueprint of God");
group("Campfire","Where Silence Speaks","Come Whole","Eternal Echoes","The Breath Between Worlds");
group("Heart to heart","Kairos Love","Sovereign Love","The Return","Calling to Say");
group("After dark","Remembered Itself","The Seal Remains","Children of Light","Kelestial");
group("Battle cry","Sons of the Flame","Eternal Flex","Klock","Rah Veh Yah Dah");
group("Golden hour","Eclipse","Harmonia","Equity");

function editorialStation(track:Track):Mood {
  const title=track.title.toLowerCase();
  if(title==="mercy under pressure")return "Campfire";
  if(/war outside|to war|blade|pressure|thunder|missiles|force of will|fearless|no more cages|backing down|no escape|fight/.test(title))return "Battle cry";
  if(/sleep|mercy moves|campfire|little flame|breath first|water my garden|come in soft|build me a garden|clean my heart/.test(title))return "Campfire";
  if(/night|eclipse|ghosts|lights go|shadows|dark|moon|dream|every night/.test(title))return "After dark";
  if(/love|wife|my chest|your skin|squeeze|vow|hold me|be there|my lips|my name|with you|your eyes|more than a body/.test(title))return "Heart to heart";
  if(/dance|funk|jump|we got today|coconut|glow|gold|blessed|move |drum|pulse|rhythm/.test(title))return "Golden hour";
  return albums.get(track.album)??"Open skies";
}

// A word in the title can describe what the singer is leaving behind.
// Override a title/album placement only when the recording disagrees.
function station(track:Track):Mood {
  const base=editorialStation(track);
  if(!track.mix)return base;
  const [tempo,energy]=track.mix;
  const motifs=track.mix[7]??0;
  if(base==="Battle cry" && energy<85 && (motifs&(quiet|care|heart)))return "Heart to heart";
  if((base==="After dark" || base==="Campfire") && tempo>120 && energy>128)return "Golden hour";
  return base;
}

export function indexMusic(tracks:Track[]){
  tracks=tracks.filter(t=>inRotation(t.id));
  const byId=new Map<string,Track>();
  const groups=new Map<string,Track[]>([["all",tracks],["lyrics",[]]]);
  const albums=new Set<string>(),genres=new Set<string>();
  for(const track of tracks){
    byId.set(track.id,track);
    albums.add(track.album);
    if(track.lyrics)groups.get("lyrics")!.push(track);
    const keys=[station(track),"album:"+track.album];
    const motifs=track.mix?.[7]??0;
    for(const place of places)if(motifs&vibes[place].theme)keys.push(place);
    if(track.genre){
      genres.add(track.genre);
      keys.push("genre:"+track.genre);
    }
    if(track.alsoOn && track.alsoOn!==track.album){
      albums.add(track.alsoOn);
      keys.push("album:"+track.alsoOn);
    }
    for(const key of keys){
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key)!.push(track);
    }
  }
  const stations=["world",...moods.filter(m=>groups.has(m)),"all"];
  return {byId,groups,stations,albums:[...albums].sort(),genres:[...genres].sort()};
}
export type MusicIndex=ReturnType<typeof indexMusic>;

export function songsFor(index:MusicIndex,prefs:LibraryState,mix:string,scene?:WildsAudioScene):Track[]{
  if(mix==="world")return index.groups.get(sceneMood(scene))??index.groups.get("all")!;
  const ids=mix==="favorites"?prefs.favorites:mix.startsWith("list:")?
    prefs.playlists.find(list=>"list:"+list.name===mix)?.ids:undefined;
  if(ids)return ids.map(id=>index.byId.get(id)).filter((t):t is Track=>!!t);
  return index.groups.get(mix)??[];
}
export function mixName(mix:string){
  return mix==="world"?"Follow the world":mix==="all"?"All songs":mix==="lyrics"?"With lyrics":
    mix==="favorites"?"Favorites":mix.replace(/^(album|genre|list):/,"");
}

export function nextTrack(list:Track[],current:Track|undefined,history:Track[],shuffle:boolean,direction=1){
  if(list.length<2)return list[0];
  if(!shuffle || direction<0){
    const i=current?list.indexOf(current):-1;
    return list[i<0?(direction<0?list.length-1:0):(i+direction+list.length)%list.length];
  }
  // Exclude recent picks without copying or sorting the queue. A small
  // playlist always has at least one eligible song, including a single.
  const recent=new Set(history.slice(-Math.min(8,list.length-1)));
  let pick:Track|undefined,count=0;
  for(const item of list){
    if(item===current || recent.has(item))continue;
    count++;
    if(Math.random()*count<1)pick=item;
  }
  return pick??list.find(item=>item!==current)??list[0];
}

export function savedPlaylists(raw:unknown):Playlist[]{
  if(!Array.isArray(raw))return [];
  const names=new Set<string>(),result:Playlist[]=[];
  for(const item of raw){
    if(typeof item?.name!=="string" || !Array.isArray(item.ids))continue;
    const name=item.name.trim();
    if(!name || name.length>48 || names.has(name.toLowerCase()))continue;
    names.add(name.toLowerCase());
    const ids=new Set<string>();
    for(const id of item.ids)if(typeof id==="string" && /^[a-zA-Z0-9_-]{1,128}$/.test(id))ids.add(id);
    result.push({name,ids:[...ids]});
  }
  return result;
}

// Match the flags measured from the actual timed words in prepare-radio-mix.
// Each setting has more than one possible sound and a song can fit many places.
const sky=1,water=2,fire=4,garden=8,light=16,night=32,heart=64,home=128,quiet=256,dance=512;
const strength=1024,echo=2048,renewal=4096,care=8192;
const vibes={
  "In flight":{theme:sky,related:"Open skies",density:114},
  "Below the waves":{theme:water,related:"Campfire",density:95},
  "Cavern echoes":{theme:echo,related:"After dark",density:98},
  "Hearttree Sanctum":{theme:garden,related:"Heart to heart",density:93},
  "Arena of Echoes":{theme:strength,related:"Battle cry",density:116},
  "Prism Arcade":{theme:dance,related:"Golden hour",density:117},
  "Wayfinder Hollow":{theme:home,related:"Campfire",density:85},
  "Still waters":{theme:care,related:"Campfire",density:78},
  "New beginnings":{theme:renewal,related:"Golden hour",density:106}
} as const;
export type Place=keyof typeof vibes;
const places=Object.keys(vibes) as Place[];
type Cue=Mood|Place;
const moodThemes:Record<Mood,number>={
  "Open skies":sky|light,"Battle cry":strength|fire,"Heart to heart":heart,
  "After dark":night|quiet,"Golden hour":dance|light,"Campfire":home|quiet|care
};

export function worldCue(scene?:WildsAudioScene,place?:Place):Cue{
  if(place==="Still waters" || scene?.memorial || scene?.activity==="recovery" || scene?.combatPhase==="defeat")return "Still waters";
  if(scene?.combatPhase==="victory" || scene?.activity==="ritual")return sceneMood(scene);
  if(scene?.activity==="combat" || (scene?.threat??0)>=.6){
    if(scene?.vitalityBand==="critical")return "Still waters";
    return place==="Arena of Echoes"?place:"Battle cry";
  }
  return place??sceneMood(scene);
}

// The day colors a choice at a musical handoff. A change in light by itself
// never cuts a verse. Use the exact same projected day and beat as the world.
const phases:Record<KaiDayPhase,[number,number]>={
  sunrise:[light,80],morning:[garden|sky,102],midday:[dance|fire,122],
  afternoon:[sky|water,110],twilight:[home|heart,95],night:[night|quiet,88]
};
const weekdays:Record<KaiWeekday,number>={
  Solhara:garden|home,Aquaris:water,Flamora:fire,Verdari:heart,Sonari:dance,Kaelith:sky|quiet
};
// Never scan the whole song on a handoff. If the lyric layer hasn't
// loaded or the passage is instrumental, the catalog still has an ending.
export function passageThemes(lines:Lines,seconds:number){
  const ms=seconds*1000;
  const end=lyricEnd(lines,ms);
  if(!end || ms-lines[end-1]![0]>12000)return;
  const from=Math.max(end-16,lyricEnd(lines,ms-45000));
  return themes(lines.slice(from,end)) || undefined;
}

type Moment={passage?:number;cue:Cue;phase?:KaiDayPhase;weekday?:KaiWeekday;beatKey?:string;sides?:number};
function variation(text:string,seed:number){
  for(let i=0;i<text.length;i++)seed=Math.imul(seed^text.charCodeAt(i),16777619);
  return seed>>>0;
}

export function worldTrack(list:Track[],current:Track|undefined,history:Track[],moment:Moment){
  const prior=current?.mix;
  const previous=history.at(-1)?.mix?.[1];
  const movement=prior && previous!==undefined ? prior[1]!-previous : 0;
  const {cue,phase,weekday,beatKey}=moment;
  const [theme,density]=phase?phases[phase]:[0,100];
  const day=weekday?weekdays[weekday]:0;
  const place=Object.hasOwn(vibes,cue)?vibes[cue as Place]:undefined;
  const mood=place?.related??cue as Mood;
  const focus=place?.theme??moodThemes[mood];
  const target=place?(place.density*2+density)/3:mood==="Battle cry"?115:mood==="Campfire"?85:density;
  const seed=beatKey?variation(beatKey,2166136261):0;
  const cycle=moment.sides?1<<moment.sides:0;
  let best:Track|undefined,lowest=Infinity;
  for(const item of list){
    if(item===current && list.length>1)continue;
    const mix=item.mix;
    const bpm=mix?.[0],from=prior?.[0];
    const distance=bpm && from?Math.min(Math.abs(bpm-from),Math.abs(2*bpm-from),Math.abs(bpm-2*from)):0;
    const recent=history.lastIndexOf(item);
    const shared=(moment.passage??prior?.[6]??0)&(mix?.[5]??0);
    const motifs=mix?.[7]??0;
    const songMood=station(item);
    const clash=(mood==="Campfire" || mood==="After dark") && songMood==="Battle cry";
    const reflective=(motifs&(quiet|care)) && (mix?.[1]??100)<85;
    const relaxed=mood==="Campfire" || mood==="After dark";
    const contrast=mood==="Battle cry" && reflective ? 24 :
      relaxed && (bpm??0)>120 ? Math.max(0,(mix?.[1]??100)-120)*.85 : 0;
    const affinity=(motifs&focus?(prior?36:28):0)+(songMood===mood?7:0)+(motifs&theme?10:0)+
      (motifs&day?4:0)+((mix?.[8]??0)&cycle?5:0)-(clash?30:0);
    // Vary close matches across Kai beats, without letting variety overwhelm
    // the setting or letting an unmatched tempo appear to be a perfect fit.
    const variety=seed?(variation(item.id,seed)%1000)/65:0;
    // Density is measured from the recording's 25 Hz envelope. Let small
    // changes breathe. A large leap followed by a large reversal is costly
    // in either direction, even when both songs match the new location.
    const energy=mix?.[1]??100;
    const change=energy-(prior?.[1]??energy);
    const gap=Math.abs(change);
    const reversal=movement*change<0 ? Math.min(gap,Math.abs(movement)) : 0;
    // Give quieter and louder outliers a chance while their neighbours are
    // still available, instead of stranding them together at the very end.
    const arc=prior && mix ? Math.max(0,gap-22)*.8+Math.max(0,reversal-12)*.65
      -Math.max(0,Math.abs(energy-104)-24)*.35 : 0;
    const cost=arc+contrast+(from && !bpm?10:Math.min(20,distance)*1.3)-(shared?9:0)-affinity-variety+
      Math.abs(energy-target)*.38+gap*.26+
      (prior?Math.max(0,5-(mix?.[4]??125)/25)*2:0)+
      (recent<0?0:Math.max(0,9-(history.length-recent))*80);
    if(cost<lowest){best=item;lowest=cost;}
  }
  return best;
}

// Called from media timeupdate, only for an active world mix. A quick border
// crossing cancels itself. The deck still handles natural endings separately.
export function worldTransitions(){
  let current:Cue|undefined, pending:Cue|undefined, since=0, started:number|undefined, pinned=false;
  return {
    begin(cue:Cue,manual:boolean){
      current=cue;pending=undefined;started=undefined;pinned=manual;
    },
    ready(cue:Cue,now:number,position:number,track:Track){
      started??=now;
      if(pinned || cue===current){pending=undefined;return false;}
      if(pending!==cue){pending=cue;since=now;return false;}
      const urgent=cue==="Battle cry" || cue==="Arena of Echoes";
      const wait=Math.max(since+(urgent?2:6),started+(urgent?12:40));
      if(now<wait)return false;
      // If there is no measured break left, let the song play out.
      const mix=track.mix;
      if(mix)for(let i=9;i<mix.length;i++){
        const delta=mix[i]!/25-position;
        if(delta>1.25)break;
        if(delta>=-.25)return true;
      }
      return false;
    }
  };
}

// Keep one copy of each heard ID, oldest first. The two sets partition
// that order at the start of the current rotation. Legacy saves carry only
// the current rotation. A failed start never moves either boundary.
export function rotation(index:MusicIndex,stored:unknown){
  const saved=stored as {previous?:unknown;heard?:unknown}|null;
  const previous=new Set<string>(),heard=new Set<string>();
  if(Array.isArray(saved?.previous))for(const id of saved.previous){
    if(index.byId.has(id))previous.add(id);
  }
  const currentRound=Array.isArray(stored)?stored:saved?.heard;
  let last:string|undefined;
  if(Array.isArray(currentRound))for(const id of currentRound)if(index.byId.has(id)){
    previous.delete(id);
    heard.add(id);
    last=id;
  }
  function remember(id:string){
    if(!index.byId.has(id) || id===last)return;
    last=id;
    if(heard.size===index.byId.size){
      for(const song of heard)previous.add(song);
      heard.clear();
    }
    previous.delete(id);
    heard.delete(id);
    heard.add(id);
    return {previous:[...previous],heard:[...heard]};
  }
  function available(list:Track[],current?:Track){
    if(list.length<2)return list;
    const fresh=list.filter(t=>t!==current && !heard.has(t.id) && !previous.has(t.id));
    if(fresh.length)return fresh;
    // Reopen just the oldest fifth at a time. The DJ can choose a musical
    // match without reaching into the recent end of the last rotation.
    const ids=new Set(list.map(t=>t.id));
    const oldest:Track[]=[];
    for(const round of [previous,heard]){
      for(const id of round){
        if(ids.has(id) && id!==current?.id)oldest.push(index.byId.get(id)!);
        if(oldest.length>=Math.ceil(list.length/5))break;
      }
      if(oldest.length)return oldest;
    }
    return list;
  }
  return {remember,available,world:(current?:Track)=>available(index.groups.get("all")!,current)};
}

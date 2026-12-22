"use client";

import {changeFeaturedPrint,previewPrint} from "../profile/featured-prints";
import { Attachment, MemoryMedia, Moment, PrintStudio } from "./WildsMoments";
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode, type HTMLAttributes } from "react";
import { BookOpen, Camera, ChevronLeft, ChevronRight, Feather, Library, Mic, Radio, Share2, Square, Star, Upload, Video as VideoMark } from "lucide-react";
import { canShareNearby, useOfflineShare } from "./use-nearby-share";
import { saveBlobToDevice } from "./card-export";
import {journalRecovery,signJournal,type JournalNotice} from "./wilds-journal-recovery";
import type { PortableCardAsset } from "./portable-card";
import type { WildsJourneyMemory } from "./wilds-journey";

import { songTime } from "./wildz-radio";
import { companionCredit, journalTimeline, pageTitles, type JournalPage } from "./wilds-journal";
import { journalLibrary, journalChanged } from "./wilds-journal-library";
import { makeJournalBook, embedJournal, type BookPage } from "./wilds-journal-book";
import { drawJournalCover, journalJacket, type Jacket } from "./wilds-journal-cover";
import { useJournalRecorder } from "./WildsJournalCamera";
import styles from "./WildsJournal.module.css";

type Shelf=Awaited<ReturnType<ReturnType<typeof journalLibrary>["read"]>>;
type Volume=Awaited<ReturnType<ReturnType<typeof journalLibrary>["open"]>>;
type View="moments"|"print"|"home"|"write"|"library"|"edition"|"read"|"volume";
const chapter=new Intl.DateTimeFormat("en",{month:"long",year:"numeric"});
const day=new Intl.DateTimeFormat("en",{month:"short",day:"numeric",year:"numeric"});
const empty:Shelf={notes:[],stars:[],books:[]};
const privatePage=(p:JournalPage)=>["conversation","note","voice","photo","clip"].includes(p.kind);

function Cover({jacket}:{jacket:Jacket}){
  const canvas=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const target=canvas.current!;
    const frame=requestAnimationFrame(()=>{void drawJournalCover(target,jacket).catch(()=>drawJournalCover(target,{...jacket,companion:undefined}));});
    return ()=>cancelAnimationFrame(frame);
  },[jacket]);
  return <canvas ref={canvas} width={540} height={720} aria-label={"Field journal by @"+jacket.author}/>;
}

function Reader({page,load,gesture}:{page:BookPage & {id?:string};load:(id:string)=>Promise<Blob|null>;gesture:HTMLAttributes<HTMLElement>}){
  return <article className={styles.paper} {...gesture}>
    <small>{day.format(page.at)}　·　{pageTitles[page.kind]}</small>
    {page.name && <h4>{page.name}</h4>}
    <MemoryMedia page={page} load={load}/>
    <p>{page.text}</p>
    {page.song && <small className={styles.soundtrack}>♫　{page.song.title} · {page.song.artist}　{songTime(page.song.second)}</small>}

    <div aria-hidden="true">✦</div>
  </article>;
}

function Write({card,keep,busy}:{card?:PortableCardAsset;keep:(text:string,voice?:Blob)=>Promise<void>;busy:boolean}){
  const [text,setText]=useState(""),[voice,setVoice]=useState<Blob>();
  const audio=useJournalRecorder();
  return <section className={styles.write}>
    <small>{day.format(Date.now())}　·　{card?.manifest.name??"My travels"}</small>
    <textarea maxLength={4000} rows={6} aria-label="Journal note" placeholder="What do you want to remember?" value={text} onChange={e=>setText(e.target.value)}/>
    {voice && <Attachment kind="voice" blob={voice}/>}
    <div className={styles.row}>
      <button disabled={audio.pending||busy} onClick={()=>audio.recording?audio.stop():void audio.start(null,setVoice)}>
        {audio.recording?<><Square size={15}/> Stop</>:<><Mic size={17}/>{voice?"Record again":"Voice note"}</>}
      </button>
      <button className={styles.primary} disabled={busy||audio.recording||audio.pending||(!text.trim()&&!voice)}
        onClick={()=>void keep(text.trim(),voice)}>Keep memory</button>
    </div>
    <small role="status">{audio.error || (audio.recording?"Recording · up to one minute":"Private on this device until you include it in a book.")}</small>
  </section>;
}

export function WildsJournal({scope,owner,cards,lead,memories,onCamera,locate,portrait,bookmark}:{
  portrait?:ReactNode;scope:string;owner:string;cards:readonly PortableCardAsset[];lead?:PortableCardAsset;memories:readonly WildsJourneyMemory[];onCamera:()=>void;
  bookmark?:(position:WildsJourneyMemory["position"], label:string)=>ReactNode;
  locate?:(memory:Pick<WildsJourneyMemory,"position"|"label"|"kind">)=>void;
}){
  const library=useMemo(()=>journalLibrary(scope),[scope]);
  const [view,setView]=useState<View>("home"),[shelf,setShelf]=useState<Shelf>(empty),[volume,setVolume]=useState<Volume>();
  const [offset,setOffset]=useState(0);
  const [print,setPrint]=useState<JournalPage>();
  const [filter,setFilter]=useState(""),[starred,setStarred]=useState(false),[page,setPage]=useState(0);
  const [query,setQuery]=useState(""),[limit,setLimit]=useState(16),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
  const [title,setTitle]=useState("Field Journal"),[chosen,setChosen]=useState(new Set<string>());
  const upload=useRef<HTMLInputElement>(null),root=useRef<HTMLDivElement>(null);
  const active=useRef(false);
  const [pending,setPending]=useState<JournalNotice[]>([]);
  const recovery=useMemo(()=>journalRecovery(scope,setPending,setNotice),[scope]);
  useEffect(()=>{
    const stop=recovery.start();
    const wake=(event:Event)=>{if((event as CustomEvent).detail===scope)recovery.wake();};
    window.addEventListener(journalChanged,wake);
    return ()=>{stop();window.removeEventListener(journalChanged,wake);};
  },[recovery,scope]);
  useEffect(()=>{
    let live=true;
    const ready=pending.find(row=>row.phase==="ready" && row.output);
    if(ready)void recovery.retain(ready).then(()=>{
      if(live)setNotice("Signed and kept in your journal.");
    }).catch(()=>{if(live)setNotice("Your signed original is waiting. Make room on this device to keep it.");});
    return ()=>{live=false;};
  },[pending,recovery]);
  const author=owner.replace(/^@/,"").replace(/\.receiz\.id$/,"");
  useEffect(()=>{
    active.current=true;
    let live=true;
    const refresh=(event?:Event)=>{
      if(event && (event as CustomEvent).detail!==scope)return;
      void library.read().then(saved=>{if(live)setShelf(saved);}).catch(()=>{if(live)setNotice("Your shelf couldn’t open. Your trail is still here.");});
    };
    refresh();
    window.addEventListener(journalChanged,refresh);
    return ()=>{active.current=false;live=false;window.removeEventListener(journalChanged,refresh);};
  },[library,scope]);
  const timeline=useMemo(()=>journalTimeline(cards,memories,owner),[cards,memories,owner]);
  const favorites=useMemo(()=>new Set(shelf.stars),[shelf.stars]);
  const entries=useMemo(()=>[...shelf.notes,...timeline].sort((a,b)=>b.at-a.at),[shelf.notes,timeline]);
  const companions=useMemo(()=>{
    const names=new Map(cards.map(card=>[card.id,card.manifest.name]));
    for(const p of entries)if(p.companion && p.name && !names.has(p.companion))names.set(p.companion,p.name);
    return names;
  },[cards,entries]);
  const card=filter?cards.find(c=>c.id===filter):lead;
  const hits=(text:string)=>text.toLowerCase().includes(query.toLowerCase().trim());
  const shown=useMemo(()=>{
    const find=query.trim().toLowerCase();
    return entries.filter(p=>(!filter||p.companion===filter)&&(!starred||favorites.has(p.id))&&
      (!find || [p.name,p.text,p.place,pageTitles[p.kind]].join(" ").toLowerCase().includes(find)));
  },[entries,filter,starred,favorites,query]);
  const moments=useMemo(()=>shelf.notes.filter(p=>p.kind==="photo" || p.kind==="clip"),[shelf.notes]);
  const books=shelf.books.filter(b=>hits(b.author+" "+b.title));
  const jacket=useMemo(()=>({author,title:"Field Journal",count:shown.length,companion:card,date:shown[0]?.at??Date.now()}),[shown,card,author]);
  const go=(next:View)=>{
    setNotice("");setView(next);setLimit(16);
    if(next!=="volume")setVolume(undefined);
    root.current?.closest(".wilds-command-sheet-content, .wildz-profile-pages")?.scrollTo(0,0);
  };
  const run=async(action:()=>Promise<void>)=>{
    if(busy)return;
    setNotice("");setBusy(true);
    try{await action();}catch(error){
      const reason=error instanceof Error?error.message:"";
      setNotice(reason==="wildz_journal_waiting"?"Saved privately. Signing will finish when your connection returns.":
        reason==="wilds_native_save_cancelled"?"Your original stays in the library.":
        /^(Your gallery|This print needs|This (edition|page|file)|Choose an original|Try a shorter)/.test(reason)?reason:
        reason==="offline_seal_certificate_invalid"?"Couldn’t sign this keepsake yet. Your memories are safe here. Try again when connected.":
        reason==="wildz_proof_object_owner_mismatch"?"Return to your own profile to sign this keepsake.":
        view==="read" || view==="moments"?"Your private draft is safe. Couldn't open a signed original. Try again when connected.":
        view==="print"?"Couldn’t sign this print yet. Your photograph is safe in Moments.":
        view==="edition"?"Couldn’t bind this book yet. Your memories are still here. Try again when connected.":
        view==="library"?"Couldn’t open this keepsake. Choose the original book or print, or try again when connected.":"Couldn’t keep this memory. Make a little room and try again.");
    }finally{setBusy(false);}
  };
  const open=async(digest:string)=>{
    const next=await library.open(digest);
    if(active.current){setVolume(next);setPage(-1);go("volume");}
  };
  const publish=(art?:{page:JournalPage;title:string;canvas:HTMLCanvasElement})=>run(async()=>{
    if(art)setShelf(await library.rememberPrintTitle(art.page.id,art.title));
    const selected=art?[art.page]:shown.filter(p=>chosen.has(p.id));
    const book=await makeJournalBook(author,art?.title??title.trim(),selected,library.readMedia,art?"print":undefined);
    const hero=card && selected.some(p=>p.companion===card.id)?card:cards.find(c=>c.id===selected.find(p=>p.companion)?.companion);
    const cover=art?new Uint8Array(await (await new Promise<Blob>((ok,fail)=>
      art.canvas.toBlob(blob=>blob?ok(blob):fail(Error("Print unavailable.")),"image/png"))).arrayBuffer()):
      await journalJacket({author,title:book.title,count:selected.length,companion:hero,date:selected[0]!.at});
    if(!active.current)return;
    const artifact=await signJournal(scope,embedJournal(cover,book),book.title);
    const digest=await library.collect(artifact.blob,true);
    if(!active.current)return;
    setShelf(await library.read());await open(digest);
    setNotice("On your shelf. Send a copy whenever you like.");
  });
  const held=view==="volume" && volume;
  const filename=held ? "wildz-"+held.book.author.replace(/[^a-z\d_-]/gi,"").slice(0,40)+(held.book.edition?"-print.png":"-journal.png") : "";
  const offline=useOfflineShare(!!held);
  // An opened private memory may include a recording. Only editions and
  // prints on the shared shelf get the nearby hint.
  const nearby=useMemo(()=>offline && held && shelf.books.some(item=>item.digest===held.digest)
    && canShareNearby(held.file,filename),[offline,held,shelf.books,filename]);
  const reading=held?held.book.pages:shown;
  const current=reading[page];
  const place=view==="read" && locate ? memories.find(m=>"trail:"+m.id===shown[page]?.id) : undefined;
  const back=view==="volume"?"library":view==="print"?"moments":"home";
  const guide=(p:JournalPage)=>locate && p.position && <button onClick={()=>locate({
    position:p.position!,label:p.place||"Photograph",kind:"discovered"
  })}>Guide me back</button>;
  const original=(entry:JournalPage)=>privatePage(entry) && !pending.some(row=>row.id===JSON.stringify([scope,entry.id])) && <button disabled={busy} onClick={()=>void run(async()=>{
    const digest=entry.originalDigest ?? await library.sign(entry.id);
    await open(digest);
    setNotice("Private original · Sharing includes the full memory and its recordings.");
  })}>{entry.originalDigest?"Open original":"Sign memory"}</button>;
  const studio=(p:JournalPage)=>{setPrint(p);go("print");};
  const swipe=useRef<{pointer:number;x:number;y:number}|null>(null);
  const [backward,setBackward]=useState(false);
  function turn(next:number){
    if(busy || next < (held ? -1 : 0) || next >= reading.length || next===page)return;
    setBackward(next < page);
    setPage(next);
    root.current?.closest(".wilds-command-sheet-content, .wildz-profile-pages")?.scrollTo(0,0);
  }
  const gesture:HTMLAttributes<HTMLElement> & {"data-backward"?:boolean}=held && held.book.edition ? {} : {
    "data-backward":backward || undefined,
    onPointerDown(event){
      swipe.current=null;
      if(!event.isPrimary || event.button!==0 || busy ||
        (event.target as Element).closest("button,a,audio,video,input,textarea,select,[contenteditable]"))return;
      event.currentTarget.setPointerCapture(event.pointerId);
      swipe.current={pointer:event.pointerId,x:event.clientX,y:event.clientY};
    },
    onPointerCancel(){swipe.current=null;},
    onLostPointerCapture(){swipe.current=null;},
    onDragStart(event){event.preventDefault();},
    onPointerUp(event){
      const start=swipe.current;
      swipe.current=null;
      if(!start || start.pointer!==event.pointerId)return;
      const dx=event.clientX-start.x,dy=event.clientY-start.y;
      if(Math.abs(dx)>=40 && Math.abs(dx)>1.5*Math.abs(dy))turn(page+(dx<0?1:-1));
    }
  };
  const home=view==="home",listing=home||view==="edition";
  const star=(id:string)=>void run(async()=>setShelf(await library.star(id)));
  return <div className={styles.journal} ref={root}>
    {home||view==="moments"||view==="library"?<nav className={styles.tabs} aria-label="Journal shelf">
      <button disabled={busy} aria-pressed={home} onClick={()=>{setQuery("");go("home");}}><BookOpen size={17}/> My journal</button>
      <button disabled={busy} aria-pressed={view==="moments"} onClick={()=>{setOffset(0);go("moments");}}><Camera size={16}/> Moments</button>
      <button disabled={busy} aria-pressed={view==="library"} onClick={()=>{setQuery("");go("library");}}><Library size={17}/> Library · {shelf.books.length}</button>
    </nav>:<div className={styles.row}>
      <button disabled={busy} onClick={()=>go(back)}><ChevronLeft size={16}/>{back==="library"?"Library":back==="moments"?"Moments":"My journal"}</button>
      {held && <button disabled={busy} onClick={()=>void run(async()=>{await saveBlobToDevice(held.file,filename,"share");})}>
        {nearby ? <><Radio size={17} color="#80ebca" aria-hidden="true"/> Save / share nearby</> : <><Share2 size={16}/> Save / share</>}
      </button>}
    </div>}
    {pending.map(item=><div key={item.id} className={styles.row}>
      <small role="status">{item.label} · {item.phase==="waiting"?"Kept here until you reconnect":item.phase==="signing"?"Signing…":item.phase==="ready"?"Signed · Keeping original":"Check your saved files before trying again"}</small>
      {(item.phase==="waiting" || item.phase==="review") && <button disabled={busy} onClick={()=>void run(()=>recovery.remove(item.id,item.phase))}>
        {item.phase==="waiting"?"Cancel signing":"Dismiss"}
      </button>}
      {item.output && <button onClick={()=>void run(async()=>{await saveBlobToDevice(new Blob([item.output!.bytes.slice().buffer],{type:"image/png"}),"wildz-keepsake.png","share");})}>Save original</button>}
    </div>)}
    {(busy||notice) && <p role="status" className={styles.notice}>{busy?(view==="print"?"Signing your print…":view==="edition"?"Binding your journal…":"Opening the page…"):notice}</p>}
    {view==="moments" && <>
      <div className={styles.row}>
        <small>{moments.length} {moments.length===1?"moment":"moments"} · Private on this device</small>
        <button onClick={onCamera}><Camera size={17}/> Camera</button>
      </div>
      {!moments.length && <p>Tap the camera out on the trail to keep your first moment here.</p>}
      {moments.slice(offset,offset+3).map(p=><Moment key={p.id} page={p} author={author} load={library.readMedia} portrait={portrait}
        starred={favorites.has(p.id)} star={()=>star(p.id)} print={()=>studio(p)}>{guide(p)}{original(p)}</Moment>)}
      {moments.length>3 && <div className={styles.row}>
        <button disabled={!offset} onClick={()=>{setOffset(offset-3);go("moments");}}>Newer</button>
        <button disabled={offset+3>=moments.length} onClick={()=>{setOffset(offset+3);go("moments");}}>Earlier</button>
      </div>}
    </>}
    {view==="print" && print && <PrintStudio page={print} author={author} busy={busy} load={library.readMedia}
      seal={(name,canvas)=>void publish({page:print,title:name,canvas})}/>}
    {home && <section className={styles.hero}>
      <button className={styles.cover} disabled={!shown.length} aria-label="Read my journal" onClick={()=>{setPage(0);go("read");}}><Cover jacket={jacket}/></button>
      <div>
        <small>@{author}</small>
        <h4>{shown.length} {shown.length===1?"memory":"memories"}</h4>
        <button onClick={()=>go("write")}><Feather size={16}/> Write or speak</button>
        <button onClick={onCamera}><Camera size={16}/> Photo / clip</button>
        <button disabled={!shown.length} onClick={()=>{setChosen(new Set(shown.filter(p=>!privatePage(p)).map(p=>p.id)));go("edition");}}><Share2 size={16}/> Make a book</button>
      </div>
    </section>}
    {view==="write" && <Write card={card} busy={busy} keep={(text,voice)=>run(async()=>{
      setShelf(await library.keep({kind:voice?"voice":"note",id:crypto.randomUUID(),text:text||"A voice note",at:Date.now(),...companionCredit(card)},voice));
      setStarred(false);setQuery("");if(!card)setFilter("");go("home");setNotice("Kept in your journal.");
    })}/>}
    {view==="library" && <>
      <div className={styles.row}><input type="search" aria-label="Search my library" placeholder="Book or explorer" value={query} onChange={e=>setQuery(e.target.value)}/>
        <button className={styles.primary} disabled={busy} onClick={()=>upload.current?.click()}><Upload size={16}/> Collect</button>
        <input ref={upload} type="file" hidden accept="image/png,.png" aria-label="Choose a journal or print" onChange={e=>{
          const file=e.target.files?.[0];e.target.value="";
          if(file)void run(async()=>{const id=await library.collect(file);setShelf(await library.read());setQuery("");await open(id);});
        }}/></div>
      {!books.length && <p>{query?"No matching books.":"When a friend sends you a book or print, choose Collect to keep it on this shelf."}</p>}
      <section className={styles.shelf}>{books.slice(0,limit).map(b=><button key={b.digest} disabled={busy} style={{"--hue":parseInt(b.digest.slice(0,4),16)%360} as React.CSSProperties} onClick={()=>void run(()=>open(b.digest))}>
        <small>W I L D Z　✦</small><strong>{b.title}</strong><span>@{b.author}</span><small>{b.edition?"Field print":b.count+" pages"}</small>
      </button>)}</section>
      {books.length>limit && <button onClick={()=>setLimit(limit+16)}>More books</button>}
    </>}
    {home && <>
      <div className={styles.row}><select aria-label="Journal companion" value={filter} onChange={e=>{setFilter(e.target.value);setLimit(16);}}>
        <option value="">All companions · {companions.size}</option>
        {Array.from(companions,([id,name])=><option key={id} value={id}>{name}</option>)}
      </select>
      <button aria-label="Favorite memories" aria-pressed={starred} onClick={()=>setStarred(!starred)}><Star size={17} fill={starred?"currentColor":"none"}/></button></div>
      <input type="search" aria-label="Search memories" placeholder="Find a moment…" value={query} onChange={e=>setQuery(e.target.value)}/>
    </>}
    {view==="edition" && <>
      <h4>Bind a keepsake</h4>
      <input aria-label="Book title" maxLength={70} value={title} onChange={e=>setTitle(e.target.value)}/>
      <p>Anyone with this book can read the pages you choose. Notes, chats and recordings start private. Voice captions on photos always stay with you.</p>
      <div className={styles.row}><button onClick={()=>setChosen(new Set())}>Clear</button>
        <button className={styles.primary} disabled={busy||!title.trim()||!chosen.size} onClick={()=>void publish()}>Save book · {chosen.size}</button></div>
    </>}
    {listing && <div className={styles.list}>
      {!shown.length && <p>{entries.length?"No memories match this view.":"A blank first page. Write about your companion or take a photo together."}</p>}
      {shown.slice(0,limit).map((p,index)=><Fragment key={p.id}>
        {home && (!index || chapter.format(p.at)!==chapter.format(shown[index-1]!.at)) &&
          <h5 className={styles.chapter}>{chapter.format(p.at)}</h5>}
        <div className={styles.entry}>
        <button disabled={busy} aria-pressed={home?undefined:chosen.has(p.id)} onClick={()=>{
          if(home){setPage(index);go("read");return;}
          setChosen(previous=>{const next=new Set(previous);if(!next.delete(p.id))next.add(p.id);return next;});
        }}>
          {home?<span aria-hidden="true">{p.kind==="photo"?<Camera/>:p.kind==="voice"?<Mic/>:p.kind==="clip"?<VideoMark/>:"✦"}</span>:<span>{chosen.has(p.id)?"✓":"○"}</span>}
          <span><small>{day.format(p.at)} · {pageTitles[p.kind]}</small><strong>{p.text}</strong>{p.name && <em>{p.name}</em>}</span>
        </button>
        {home && <button disabled={busy} aria-label={"Favorite "+p.text.slice(0,30)} aria-pressed={favorites.has(p.id)} onClick={()=>star(p.id)}><Star size={16} fill={favorites.has(p.id)?"currentColor":"none"}/></button>}
      </div></Fragment>)}
      {shown.length>limit && <button onClick={()=>setLimit(limit+16)}>Earlier memories</button>}
    </div>}
    {(view==="read"||held) && <>
      {held && <small>{held.book.title}　·　@{held.book.author}</small>}
      {held && page===-1 && <div className={styles.original} {...gesture}><Attachment blob={held.file} kind="cover"/></div>}
      {held && <small>Verified offline with Receiz</small>}
      {held && held.book.edition==="print" && held.book.author===author && shelf.books.some(item=>item.digest===held.digest && item.madeHere) && <>
        <small>Show this framed preview and title publicly. Visitors can offer to buy a signed copy. Your original stays private.</small>
        <button disabled={busy} onClick={()=>void run(async()=>{
          const image=await previewPrint(held.file);
          await changeFeaturedPrint(scope,held.digest,{digest:held.digest,title:held.book.title,image});
          setNotice("Added to your profile. Visitors can see it after your profile syncs.");
        })}>Show on profile</button>
      </>}
      {!held && shown[page] && original(shown[page]!)}
      {current && <Reader key={page} page={current} gesture={gesture} load={library.readMedia}/>}
      {!held && shown[page]?.kind==="photo" && <div className={styles.row}>
        {guide(shown[page]!)}
        {shown[page]?.position && bookmark?.(shown[page]!.position!, shown[page]!.place || shown[page]!.printTitle || "Photograph")}
        <button onClick={()=>studio(shown[page]!)}>Art print</button>
      </div>}
      {!held && place && locate && <div className={styles.row}>
        <button type="button" onClick={()=>locate(place)}>Guide me back</button>
        {bookmark?.(place.position, place.label)}
      </div>}
      {held && held.book.edition?<small>Field print · {day.format(held.book.pages[0]!.at)}</small>:<div className={styles.row}>
        <button disabled={page<=(held?-1:0)} aria-label="Previous page" onClick={()=>turn(page-1)}><ChevronLeft/></button>
        <small aria-live="polite">{page===-1?"Cover":"Page "+(page+1)+" of "+reading.length}</small>
        <button disabled={page>=reading.length-1} aria-label="Next page" onClick={()=>turn(page+1)}><ChevronRight/></button>
      </div>}
    </>}
  </div>;
}

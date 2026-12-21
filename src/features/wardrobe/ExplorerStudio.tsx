"use client";

import { useStudioRevision } from "./use-studio-revision";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Bird, Crown, Glasses, Orbit, Ribbon, Tangent, Columns2, Bandage, Lock, LockOpen, WandSparkles, ChevronLeft, ArrowLeft, Check, ChevronRight, Dices, Droplet, Footprints, Gem, Upload, Bookmark, RotateCcw, Scissors, Shirt, X } from "lucide-react";
import type { WildzCharacterGenesis } from "../identity/wildz-genesis";
import type { PortableCardAsset } from "../play/portable-card";
import { useWildsPageTurn } from "../play/use-wilds-page-turn";
import { WildsPageJump } from "../play/WildsPageJump";
import { inspiration, themes, luxury, patternsPerSource } from "./atelier";
import { browseEditions, pageSize, previewDesigns, sortEditions, styleSet, type Sort } from "./studio-catalog";
import { styleSlots, extendedCodes, collection, designCode, labels, priceLook, craftsmanship, randomLook, resolveLook, reviewPrimary, selectedIds, tailor, type Selection, type Category, type Look, type Piece } from "./styles";
import { readStyleFile } from "../../lib/receiz/wildz-wardrobe";
import { backupOriginal, generate, loadCloset, pendingDesign, saveEquipped, retain, saveDraft } from "./custody";
import { HousePanel } from "./HousePanel";
import { StudioPurchase, readStudioOrder, type StudioDelivery } from "./StudioPurchase";
import { PhotoFace } from "./PhotoFace";
import { WildzPrice } from "../market/WildzPrice";
import { StudioPreview } from "./StudioPreview";
import css from "./studio.module.css";

// A wardrobe refresh can observe our own pending write before the funding
// response arrives. Remounting here would cancel the only active checkout.
export function studioPanelKey(scope:string,owner:string,selection:Selection,saved?:string,submitted?:string) {
  return JSON.stringify([scope,owner,saved && saved!==submitted ? saved : selection]);
}

export type StudioProps = {
  onStudioVisible?(visible:boolean):void;
  delivering?:boolean;
  deliveryStatus?:string;
  onDeliveryStatus?(status:string):void;
  onSettled?(preview:Look):StudioDelivery;
  creatures?: readonly PortableCardAsset[];
  onAcquired?(pieces:Piece[]):void;
  character: WildzCharacterGenesis; identityKey: string; ownerHandle: string; keyId: string;
  returning?():void; avatar?: string|null; scope: string; equipped?: Look; onEquip(look: Look): void;
};
const Preview=memo(StudioPreview);
const ShelfPrice=memo(WildzPrice);
const icons = { outfit: Shirt, cut: Scissors, dye: Droplet, trim: Gem, boots: Footprints,
  wings:Bird, head:Crown, frames:Glasses, ears:Orbit, neck:Ribbon, sleeves:Bandage, pants:Columns2, belt:Tangent };
const edition = (item: Piece) => "#" + item.id.slice(0,8).toUpperCase();

export default function ExplorerStudio(props: StudioProps & {onClose():void}) {
  const {character, identityKey, scope, ownerHandle, onEquip, onClose} = props;
  const studioRevision=useStudioRevision(props.keyId);
  const modal = useRef<HTMLDialogElement>(null);
  const [original, setOriginal] = useState<Look>(props.equipped ?? {});
  const [look, setLook] = useState<Look>(original);
  const [shelf,setShelf]=useState<Awaited<ReturnType<typeof loadCloset>>["shelf"]>(null);
  const [owned, setOwned] = useState<Piece[]>([]);
  const [issued, setIssued] = useState(new Set<string>());
  const [draft, setDraft] = useState<{ids:Selection;designs?:string[]}|null>(null);
  const importer = useRef<HTMLInputElement>(null);
  const [slot, setSlot] = useState<Category>("outfit");
  const [photo,setPhoto]=useState(false);
  const [portrait,setPortrait]=useState(props.equipped?.portrait);
  const [reviewRate,setReviewRate]=useState<string>();
  const [resumeOrder,setResumeOrder]=useState<Awaited<ReturnType<typeof readStudioOrder>>>();
  const [submittedPreview,setSubmittedPreview]=useState<string>();
  const [review, setReview] = useState(false);
  const resuming=!!resumeOrder && (review || photo);
  const browsingDelivery=useRef(!!props.delivering);
  const [closet, setCloset] = useState(!!props.delivering);
  const [allSlots,setAllSlots]=useState(true);
  const allOwned=closet && allSlots;
  const [readIssue,setReadIssue]=useState("");
  const [retry,setRetry]=useState(0);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState("");
  const [house,setHouse] = useState<Piece|null>(null);
  const [pending,setPending] = useState<Piece|null>(null);
  const changed = useRef(false);
  const [sourceId,setSourceId]=useState("");
  const [firstSeries,setFirstSeries]=useState(false);
  const [locked,setLocked]=useState(new Set<Category>());
  const [sort,setSort]=useState<Sort>("featured");
  const [theme,setTheme]=useState(-1);
  const [page,setPage]=useState(0);
  const [full,setFull]=useState(false);
  const vault=useMemo(()=>props.creatures?.filter(card=>card.status!=="revoked" && card.status!=="suspended")??[],[props.creatures]);
  const muse=useMemo(()=>vault.find(card=>card.id===sourceId),[vault,sourceId]);
  const inspirations=useMemo(()=>["","first:"].map(prefix=>
    <optgroup key={prefix} label={prefix?"First series":"Signature series"}>
      <option value={prefix}>{prefix?"Original genome":"My genome"}</option>
      {vault.map((card,i)=><option key={card.id} value={prefix+card.id}>{card.manifest.name} · {i+1}{prefix?" · Original":""}</option>)}
    </optgroup>),[vault]);
  const fitted=useMemo(()=>({...look,...(house?{[house.category]:house}:{}),portrait}),[look,house,portrait]);
  const source=useMemo(()=>inspiration(character,muse,firstSeries),[character,muse,firstSeries]);
  // Reprojecting the same explorer during gameplay must not restart an open wardrobe.
  const {digest,traits:{hair}}=character;
  const catalog = useMemo(() => collection({digest,traits:{hair}}), [digest,hair]);
  const fresh = useMemo(()=>catalog.filter(piece => !issued.has(piece.id)),[catalog,issued]);
  const shelfSlot=shelf && closet && !allOwned ? slot : undefined;
  const shelfPage=shelf && closet ? page : 0;
  const shelfSort=shelf && closet ? sort : "featured";
  const query=useMemo(()=>({slot:shelfSlot,page:shelfPage,sort:shelfSort,source}),[shelfSlot,shelfPage,shelfSort,source]);
  const previewIds=useRef<string[]>([]);
  useLayoutEffect(()=>{previewIds.current=Object.values(selectedIds(look));},[look]);
  const ownedCount=shelf?.total??owned.length;
  const {visible,count,currentPage,pages}=useMemo(()=>{
    if(closet && shelf){
      const pages=Math.max(1,Math.ceil(shelf.filtered/pageSize));
      const visible=owned.filter(item=>shelf.ids.includes(item.id));
      return {visible,count:shelf.filtered,currentPage:Math.min(page,pages-1),pages};
    }
    const paged=!closet && sort==="featured" && theme<0 && !issued.size;
    const classic=muse?[]:catalog;
    const choices=sortEditions(closet?(allOwned?owned:owned.filter(item=>item.category===slot)):
      browseEditions(character.digest,source,slot,classic,issued,theme,paged?page:undefined),sort);
    const count=paged?patternsPerSource+classic.filter(item=>item.category===slot).length:choices.length;
    const pages=Math.max(1,Math.ceil(count/pageSize));
    const currentPage=Math.min(page,pages-1);
    const visible=paged?choices:choices.slice(currentPage*pageSize,(currentPage+1)*pageSize);
    return {visible,count,currentPage,pages};
  },[closet,shelf,allOwned,owned,slot,character.digest,source,muse,catalog,issued,theme,sort,page]);
  const rack=useRef<HTMLElement>(null);
  const grid=useRef<HTMLDivElement>(null);
  const pageTurn=useWildsPageTurn(currentPage,pages,setPage);
  // Keep the ledger's animation target mounted. Short phones scroll the whole rack.
  useLayoutEffect(()=>{
    const list=grid.current;
    if(!list)return;
    list.scrollTop=0;
    const parent=list.parentElement;
    if(parent?.scrollTop){
      const offset=list.getBoundingClientRect().top-parent.getBoundingClientRect().top;
      if(offset<0)parent.scrollTop+=offset;
    }
  },[currentPage]);
  function chooseSlot(key:Category){
    setPage(0); setSlot(key); setAllSlots(false); setFull(false);
  }
  useEffect(()=>{
    const button=rack.current?.querySelector<HTMLElement>('[aria-pressed=true]');
    button?.scrollIntoView({block:"nearest",inline:"nearest"});
  },[slot,allOwned,review,photo,house]);
  const {total,items} = priceLook(look, owned);
  const reserved = items.some(item => issued.has(item.id));
  const selected = house ?? look[slot];
  const grade = selected && craftsmanship(selected);
  const dirty = styleSlots.some(key => original[key]?.id !== look[key]?.id);
  const tiles=useMemo(()=>allOwned || (closet && !ready) ? visible : [undefined,...visible],[allOwned,closet,ready,visible]);
  const samples=useMemo(()=>{
    return tiles.map(item=>{
      const Icon=icons[item?.category ?? slot];
      const finish=item && craftsmanship(item);
      return <>
        <span className={css.sample} data-finish={item?luxury(item.pattern):0}><Icon size={24}/></span>
        <span>{item?.name ?? "Original"}
          {finish && <small style={{color:finish.tone}}>{finish.name} · {finish.score}</small>}
          {!!finish?.flightBonusPercent && <small style={{color:"var(--mint)"}}>+{finish.flightBonusPercent}% flight time</small>}
          <small>{finish && !closet ? <ShelfPrice phiFirst cents={finish.cents}/> : item ? edition(item) : "Free"}</small>
        </span>
      </>;
    });
  },[slot,tiles,closet]);

  // Close while still mounted so the browser can return focus to the profile trigger.
  const { onStudioVisible } = props;
  useLayoutEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    onStudioVisible?.(true);
    return () => { dialog.close(); onStudioVisible?.(false); };
  }, [onStudioVisible]);

  useEffect(() => {
    const controller=new AbortController();
    const {signal}=controller;
    void Promise.allSettled([loadCloset(scope, ownerHandle,signal,{...query,include:previewIds.current}), ownerHandle === tailor ? pendingDesign(scope) : null,readStudioOrder(scope)])
      .then(([held, pendingRead, orderRead]) => {
      if (signal.aborted) return;
      if (held.status==="rejected") {
        setReady(false);
        setReadIssue("Couldn’t open your wardrobe. Your saved look is unchanged.");
        return;
      }
      const {pieces,equipped,issued,draft,designs,unavailable,incompleteLook}=held.value;
      setShelf(held.value.shelf);
      setOwned(pieces);
      setIssued(issued);
      setDraft(draft?{ids:draft,designs}:null);
      if (incompleteLook || pendingRead.status==="rejected" || orderRead.status==="rejected") {
        setReadIssue("Some pieces are still being checked. Your saved look is unchanged.");
        setReady(false);
        return;
      }
      setReadIssue(unavailable.size ? "Some pieces couldn’t be opened." : "");
      const order=orderRead.value;
      setPending(pendingRead.value);
      setOriginal(equipped);
      setResumeOrder(order);
      if (!changed.current) {
        setLook(equipped);
        if (order?.cart.photo) setPhoto(true);
        else if (order && !browsingDelivery.current) {
          setLook(resolveLook(order.selection,[...pieces,...catalog,...previewDesigns(character.digest,order.cart.designs,issued)]));
          setReview(true);
        }
      }
      setReady(true);
    }).catch(() => { if (!signal.aborted) setReadIssue("Couldn’t open your wardrobe. Your saved look is unchanged."); });
    return () => controller.abort();
  }, [scope, ownerHandle,catalog,studioRevision,character.digest,props.delivering,retry,query]);

  async function issue() {
    if (ownerHandle !== tailor || !house || busy || !ready || issued.has(house.id)) return;
    setBusy(true);
    setNotice("");
    try {
      await generate(scope,ownerHandle,house,async request => {
        const response = await fetch("/api/wilds/wardrobe/issue",{
          method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify(request),
          cache:"no-store", signal:AbortSignal.timeout(65000)
        });
        if (response.status === 403) throw Error("house_session_required");
        if (!response.ok) throw Error("seal_failed");
        return (await response.json()).original;
      });
      setPending(null);
      setIssued(prev=>new Set(prev).add(house.id));
      setOwned(prev=>[house,...prev.filter(entry=>entry.id!==house.id)]);
      setCloset(true);
      setRetry(n=>n+1);
      chooseSlot(house.category);
      preview({...look,[house.category]:house});
      setNotice(house.name+" · Original verified and saved for @wildz.");
      setHouse(null);
    } catch (error) {
      setPending(await pendingDesign(scope).catch(()=>house));
      setNotice(error instanceof Error && error.message === "house_session_required"
        ? "Connect @wildz with Record and Seal access to issue this design."
        : "Original unconfirmed. Reopen or retry the same edition.");
    } finally { setBusy(false); }
  }

  function preview(next: Look) {
    if (ready) setNotice("");
    setSubmittedPreview(undefined);
    changed.current = true;
    setLook(next);
  }
  async function restore(file: File) {
    setBusy(true);
    try {
      const item = await retain(scope,ownerHandle,await readStyleFile(file));
      const saved = await loadCloset(scope,ownerHandle,undefined,{...query,slot:item.category,page:0,include:[...previewIds.current,item.id]});
      setShelf(saved.shelf);
      setOwned(saved.pieces);
      setIssued(saved.issued);
      if (saved.incompleteLook) {
        setReadIssue("Some pieces couldn’t be opened. Your saved look is unchanged.");
        return;
      }
      setOriginal(saved.equipped);
      onEquip({...saved.equipped,portrait:props.equipped?.portrait});
      chooseSlot(item.category);
      preview(resolveLook(selectedIds(look), [...saved.pieces,...catalog.filter(p => !saved.issued.has(p.id)),...previewDesigns(character.digest,extendedCodes(items),saved.issued)]));
      setNotice(saved.pieces.some(p => p.id === item.id) ? item.name+" restored." : item.name+" was transferred.");
    } catch {
      setNotice("Choose a verified wardrobe original for this account. Older copies can’t replace a later transfer.");
    } finally { setBusy(false); }
  }
  async function reviewOrSave() {
    if (!ready || busy) return;
    if(resumeOrder && !review){
      if(resumeOrder.cart.photo)setPhoto(true);
      else{
        setLook(resolveLook(resumeOrder.selection,[...owned,...fresh,...previewDesigns(character.digest,resumeOrder.cart.designs,issued)]));
        setReview(true);
      }
      return;
    }
    try {
      reviewPrimary(character,items.map(item => item.id),issued,extendedCodes(items));
      if (!review) { setReview(true); return; }
      setBusy(true);
      const ids=selectedIds(look), designs=extendedCodes(items);
      await saveDraft(scope,ids,designs);
      setDraft({ids,designs});
      setReview(false);
      setNotice("Look saved on this device. Nothing charged or equipped.");
    } catch { setNotice("This look is unavailable. Review your collection again."); }
    finally { setBusy(false); }
  }
  async function apply() {
    if (busy || !ready || total) return;
    setBusy(true);
    try {
      const saved = await saveEquipped(scope,ownerHandle,selectedIds(look));
      onEquip({...saved,portrait:props.equipped?.portrait});
      onClose();
    } catch { setNotice("Couldn’t verify all pieces. Reopen your wardrobe to try again."); }
    finally { setBusy(false); }
  }

  async function coordinate(anchor?:Piece) {
    if(closet && shelf){
      if(busy)return;
      setBusy(true);
      try{
        const result=await loadCloset(scope,ownerHandle,undefined,{...query,include:previewIds.current,shuffle:true});
        const picks=result.pieces.filter(item=>!result.shelf || result.shelf.random.includes(item.id));
        const next=randomLook(picks,look);
        for(const key of locked)next[key]=look[key];
        setOwned(result.pieces);
        setIssued(result.issued);
        preview(next);
        setFull(true);
      }catch{setNotice("Couldn’t open your wardrobe. Your saved look is unchanged.");}
      finally{setBusy(false);}
      return;
    }
    const next=closet?randomLook(owned,look):styleSet(character.digest,source,look,locked,issued,theme,anchor);
    if(closet)for(const key of locked)next[key]=look[key];
    preview(next);
    setFull(true);
  }

  function back() {
    if (busy) return;
    if (photo) { setPhoto(false); setPortrait(props.equipped?.portrait); }
    else if (house) { setHouse(null); setNotice(""); }
    else if (review) setReview(false);
    else onClose();
  }

  return <dialog ref={modal} className={css.studio} data-wardrobe="" aria-labelledby="studio-title"
    onKeyDown={event => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) back();
    }}
    onCancel={event => {event.preventDefault(); back();}}
    onClose={event => {if (!event.currentTarget.open) onClose();}}>
    <header>
      <div><small>WILDZ &nbsp; / &nbsp; PERSONAL COLLECTION</small><h2 id="studio-title">{photo ? "Photo Face" : house ? "House edition" : review ? "Review look" : "Explorer studio"}</h2></div>
      <button disabled={busy} aria-label="Close studio" onClick={onClose}><X/></button>
    </header>
    <section className={css.hero} data-finish={selected && !photo && !review ? luxury(selected.pattern):0}>
      <Preview character={character} identityKey={identityKey} look={fitted} focus={photo ? "cut" : house?.category ?? (review || full ? "outfit" : slot)}/>
      {selected && grade && !review && !photo && <div className={css.tag} style={{color:grade.tone}}>
        <strong>{selected.name}</strong>
        <b>{grade.name} · {grade.score}</b>
        <span>{grade.flightBonusPercent ? "+"+grade.flightBonusPercent+"% flight time" : grade.perk}</span><span>1 OF 1 · {edition(selected)}</span>
      </div>}
      {!photo && !review && !house && <div className={css.tools}>
        <div>{draft && <button title="Load saved look" aria-label="Load saved look" onClick={() => {
          preview(resolveLook(draft.ids,[...owned,...fresh,...previewDesigns(character.digest,draft.designs,issued)])); chooseSlot("outfit");
        }}><Bookmark size={18}/></button>}
        <button title="Reset to current look" aria-label="Reset to current look" disabled={!dirty} onClick={() => preview(original)}><RotateCcw size={18}/></button></div>
        {selected && !closet && <button data-wildz-press disabled={busy} onClick={()=>coordinate(selected)}><WandSparkles size={17}/> Try set</button>}
        <button disabled={busy || (closet && !ownedCount)} onClick={()=>coordinate()}><Dices size={18}/> Shuffle</button>
      </div>}
    </section>
    <div className={house || photo ? css.houseWrap : css.rack}>
      {photo ? <PhotoFace {...props} resuming={resuming} busy={busy} onBusy={setBusy} back={back} onPreview={setPortrait}
        onApply={next=>{onEquip({...original,portrait:next}); onClose();}}/> : house ? <HousePanel item={house} busy={busy} notice={notice} pending={!!pending} issued={issued.has(house.id)}
        onBack={back} onPreview={setHouse} onIssue={()=>void issue()}/> : review ? <>
        <button disabled={busy} className={css.back} onClick={() => setReview(false)}><ArrowLeft size={18}/> Keep styling</button>
        <div className={css.lines} tabIndex={0}>
          {styleSlots.map(key => {
            const item = look[key], Symbol = icons[key];
            if (original[key]?.id === item?.id) return null;
            const finish=item && craftsmanship(item);
            return <div key={key}><Symbol size={21} color={item?.color}/><div>{item?.name ?? "Original"}<small>{labels[key]} {item && finish && " · " + finish.name+" "+finish.score+" · "+edition(item)}</small>
              {!!finish?.flightBonusPercent && <small>+{finish.flightBonusPercent}% powered flight with a flyer</small>}</div>
              <strong>{item && finish && items.includes(item) ? <WildzPrice phiFirst cents={finish.cents} rate={reviewRate}/> : "Free"}</strong></div>;
          })}
        </div>
      </> : <>
        <div className={css.tabs}>
          <button aria-pressed={!closet} onClick={() => {setCloset(false);setPage(0);}}>For you</button>
          <button disabled={!ready || props.delivering} onClick={()=>setPhoto(true)}>Photo Face</button>
          <button aria-pressed={closet} onClick={() => {setCloset(true);setAllSlots(true);setPage(0);}}>Owned · {ready || ownedCount?ownedCount:'…'}</button>
        </div>
        <div className={css.rail}>
          <label className={css.jump} title="Browse all categories">
            <span>All<br/>{styleSlots.length}</span>
            <select aria-label="Browse all categories" value={allOwned?"all":slot} onChange={e=>{
              if(e.target.value==="all"){setAllSlots(true);setPage(0);}
              else chooseSlot(e.target.value as Category);
            }}>
              {closet && <option value="all">All owned pieces</option>}
              {styleSlots.map(key=><option key={key} value={key}>{labels[key]}{look[key]?" · ✓":""}</option>)}
            </select>
          </label>
          <nav ref={rack} aria-label="Style categories">{styleSlots.map(key => {
            const Symbol = icons[key];
            return <button key={key} aria-pressed={!allOwned && slot===key} onClick={() => chooseSlot(key)}>
              <Symbol size={18}/>{labels[key]}{look[key] && <i style={{background:look[key]?.color}}/>}
              {locked.has(key) && <Lock size={11}/>}
            </button>;
          })}</nav>
          <button className={css.lock} title="Keep this slot when shuffling" aria-pressed={locked.has(slot)}
            aria-label={"Lock "+labels[slot]+" during shuffle"} onClick={()=>{
              const next=new Set(locked);
              if(!next.delete(slot))next.add(slot);
              setLocked(next);
            }}>{locked.has(slot)?<Lock size={17}/>:<LockOpen size={17}/>}</button>
        </div>
        <div className={css.filters}>
          {!closet && <>
            <select aria-label="Collection inspiration" value={(firstSeries?"first:":"")+(muse?.id??"")} onChange={e=>{
              setFirstSeries(e.target.value.startsWith("first:"));setSourceId(e.target.value.replace(/^first:/,""));setPage(0);
            }}>
              {inspirations}
            </select>
            <select aria-label="Color story" value={theme} onChange={e=>{setTheme(Number(e.target.value));setPage(0);}}>
              <option value={-1}>All collections</option>
              {themes.map((name,i)=><option key={name} value={i}>{name}</option>)}
            </select>
          </>}
          <select aria-label="Sort pieces" value={sort} onChange={e=>{setSort(e.target.value as Sort);setPage(0);}}>
            <option value="featured">Featured</option><option value="price">Low price</option><option value="rare">Rarest</option>
          </select>
        </div>
        <div ref={grid} className={css.grid} key={[allOwned?"all":slot,closet,source,theme,sort].join("-")}>
          {readIssue && <div className={css.stories}><span role="status">{readIssue}</span>
            <button onClick={()=>setRetry(n=>n+1)}>Try again</button></div>}
          {closet && !ready && !readIssue && <p role="status">Opening your wardrobe…</p>}
          {!closet && <div className={css.stories}>
            <span>{count} pieces{pages>1 && <small className={css.folio}>Page {currentPage+1}/{pages}</small>}</span>
            {[16,17].map(i=><button key={i} aria-pressed={theme===i} onClick={()=>{setTheme(theme===i?-1:i);setPage(0);}}>
              <span>{i===17?<Crown size={13}/>:<Orbit size={13}/>}{themes[i]}</span>
            </button>)}
          </div>}
          {ownerHandle === tailor && !closet && <button className={css.operator} disabled={!ready || busy || !(pending || selected || visible.length)}
            onClick={()=>{
              setNotice("");
              setHouse(pending ?? selected ?? visible[0]);
            }}>{pending ? "Resume house edition" : "Create house edition"}</button>}
          <div className={css.pieces} {...pageTurn}>
            {closet && <button data-wildz-press disabled={!ready || busy || props.delivering} onClick={() => importer.current?.click()}><Upload size={18}/> Restore piece</button>}
            {tiles.map((item,index) => {
              const category=item?.category ?? slot;
              const wearing=item?.id === look[category]?.id;
              return <button key={item?.id ?? "base"} aria-pressed={wearing}
                style={{"--ink":item?.color ?? "#b5cbc4", "--shade":item?.contrast ?? "#192729"} as CSSProperties}
                onClick={() => {setFull(false);setSlot(category);preview({...look,[category]:item});}}>
                {samples[index]}
                {wearing && <Check className={css.tick} size={15}/>}
              </button>;
            })}
          </div>
          {pages>1 && <div className={css.pager} role="navigation" aria-label="Collection pages">
            <button aria-label="Previous pieces" disabled={!currentPage} onClick={()=>setPage(currentPage-1)}><ChevronLeft size={17}/> Back</button>
            <WildsPageJump label="Collection page" page={currentPage} pages={pages} onPage={setPage}/>
            <button aria-label="More pieces" disabled={currentPage===pages-1} onClick={()=>setPage(currentPage+1)}>Next <ChevronRight size={17}/></button>
            <span role="status">{currentPage*pageSize+1}–{currentPage*pageSize+visible.length} of {count} pieces</span>
          </div>}
          {selected && !closet && <details className={css.guide}><summary>Design code</summary>
            <p>This code identifies the design. Ownership comes with the sealed original.</p>
            <code>{designCode(selected)}</code>
          </details>}
          {closet && selected && owned.some(p=>p.id===selected.id) &&
            <details className={css.guide} key={selected.id}><summary>Private backup</summary>
              <p>Keep this file private. Anyone with the original may be able to claim it.</p>
              <button disabled={busy} onClick={async()=>{
                setBusy(true);
                try {
                  await backupOriginal(scope,ownerHandle,selected.id);
                  setNotice("Private download requested. Keep your original safe.");
                } catch { setNotice("Couldn’t download the verified original."); }
                finally { setBusy(false); }
              }}>Download {selected.name}</button>
            </details>}
          <details className={css.guide}><summary>Rarity scores</summary>
            <p>Each edition has a unique ID. Scores set the standard price. Collector finishes have fixed multipliers.</p>
            <p>Equip wings with an active flyer for 5–50% more powered flight time. The bonus follows the wings’ Studio tier. Other styles are cosmetic.</p>
            <p>Trail 1–500 · 1×<br/>Uncommon 501–800 · 1.5×<br/>Rare 801–950 · 3×<br/>Mythic 951–990 · 6×<br/>Eternal 991–1,000 · 12×</p>
            <p>Celestial · 25×<br/>Sovereign · 50×</p>
          </details>
          {closet && ready && !count && !readIssue && <p>{allOwned?"Your pieces will appear here.":"Your "+labels[slot].toLowerCase()+" will appear here."}</p>}
        </div>
      </>}
    </div>
    <input ref={importer} hidden type="file" onChange={event => {
      const file = event.target.files?.[0]; event.target.value = "";
      if (file) void restore(file);
    }}/>
    {props.delivering ? <footer>
      <div><p role="status">{notice || props.deliveryStatus || "Paid · Receiving your look…"}</p>
      <button className={css.primary} onClick={onClose}>Done</button></div>
    </footer> : !house && !photo && ready && ownerHandle!==tailor && (resuming || (!resumeOrder && total>0 && !reserved)) ? <StudioPurchase
      onSettled={props.onSettled && (()=>{
        const host=props.onSettled!({...look,portrait:props.equipped?.portrait});
        props.onDeliveryStatus?.("Paid · Receiving your look…");
        onClose();
        return {
          checkCurrent:host.checkCurrent,
          status:props.onDeliveryStatus,
          finish(saved){
            host.finish(saved);
            if(saved){
              const acquired=items.filter(item=>saved[item.category]?.id===item.id);
              if(acquired.length)props.onAcquired?.(acquired);
            }
          }
        };
      })}
      key={studioPanelKey(scope,ownerHandle,selectedIds(look),resumeOrder?.purchaseId,submittedPreview)} prepareOnOpen resuming={resuming}
      details={review || resuming ? undefined : reviewOrSave} notice={notice}
      held={resumeOrder?.cart.ids.every(id=>owned.some(item=>item.id===id))}
      onRate={setReviewRate} cart={resumeOrder?.cart??{character,ids:items.map(item=>item.id),designs:extendedCodes(items),photo:false,cents:total}} owner={ownerHandle}
      scope={scope} keyId={props.keyId} selection={resumeOrder?.selection??selectedIds(look)} busy={busy}
      onBusy={(value,id)=>{
        setBusy(value);
        if(value){
          if(!resumeOrder)setSubmittedPreview(id);
          setReview(true);
        }
      }}
      onComplete={saved=>{
        if(!saved)return;
        onEquip({...saved,portrait:props.equipped?.portrait});
        const acquired=items.flatMap(item=>saved[item.category]?.id===item.id?[saved[item.category]!]:[]);
        if(acquired.length)props.onAcquired?.(acquired);
        onClose();
      }} save={reviewOrSave}/>
      : !house && !photo && <footer>
      {notice && <p role="status">{notice}</p>}
      {review && ownerHandle===tailor && <p role="status">Create editions from the house panel.</p>}
      <div><span aria-live="polite"><small>{items.length ? items.length+" new" : "Total"}</small><strong><WildzPrice phiFirst cents={total}/></strong></span>
      <button data-wildz-press className={css.primary} disabled={!ready || busy || (!resumeOrder && (!dirty || reserved))} onClick={() => total || resumeOrder ? void reviewOrSave() : void apply()}>
        {busy ? "Working…" : resumeOrder ? "Resume order" : review ? "Save look" : total ? "Review look" : dirty ? "Wear look" : "Current look"}{!review && <ChevronRight size={18}/>}
      </button></div>
    </footer>}
  </dialog>;
}

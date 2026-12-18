"use client";

import { useStudioRevision } from "./use-studio-revision";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ArrowLeft, Check, ChevronRight, Dices, Droplet, Footprints, Gem, Upload, Bookmark, RotateCcw, Scissors, Shirt, X } from "lucide-react";
import type { WildzCharacterGenesis } from "../identity/wildz-genesis";
import { categories, collection, designCode, labels, priceLook, craftsmanship, randomLook, resolveLook, reviewPrimary, selectedIds, tailor, type Selection, type Category, type Look, type Piece } from "./styles";
import { readStyleFile } from "../../lib/receiz/wildz-wardrobe";
import { backupOriginal, generate, loadCloset, pendingDesign, saveEquipped, retain, saveDraft } from "./custody";
import { HousePanel } from "./HousePanel";
import { StudioPurchase, readStudioOrder } from "./StudioPurchase";
import { PhotoFace } from "./PhotoFace";
import { WildzPrice } from "../market/WildzPrice";
import { StudioPreview } from "./StudioPreview";
import css from "./studio.module.css";

export type StudioProps = {
  character: WildzCharacterGenesis; identityKey: string; ownerHandle: string; keyId: string;
  returning?():void; avatar?: string|null; scope: string; equipped?: Look; onEquip(look: Look): void;
};
const icons = { outfit: Shirt, cut: Scissors, dye: Droplet, trim: Gem, boots: Footprints };
const edition = (item: Piece) => "#" + item.id.slice(0,8).toUpperCase();

export default function ExplorerStudio(props: StudioProps & {onClose():void}) {
  const {character, identityKey, scope, ownerHandle, onEquip, onClose} = props;
  const studioRevision=useStudioRevision(props.keyId);
  const modal = useRef<HTMLDialogElement>(null);
  const [original, setOriginal] = useState<Look>(props.equipped ?? {});
  const [look, setLook] = useState<Look>(original);
  const [owned, setOwned] = useState<Piece[]>([]);
  const [issued, setIssued] = useState(new Set<string>());
  const [draft, setDraft] = useState<Selection|null>(null);
  const importer = useRef<HTMLInputElement>(null);
  const [slot, setSlot] = useState<Category>("outfit");
  const [photo,setPhoto]=useState(false);
  const [portrait,setPortrait]=useState(props.equipped?.portrait);
  const [reviewRate,setReviewRate]=useState<string>();
  const [resuming,setResuming]=useState(false);
  const [review, setReview] = useState(false);
  const [closet, setCloset] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState("");
  const [house,setHouse] = useState<Piece|null>(null);
  const [pending,setPending] = useState<Piece|null>(null);
  const changed = useRef(false);
  const catalog = useMemo(() => collection(character), [character]);
  const fresh = catalog.filter(piece => !issued.has(piece.id));
  const choices = (closet ? owned : fresh).filter(item => item.category === slot);
  const {total,items} = priceLook(look, owned);
  const reserved = items.some(item => issued.has(item.id));
  const selected = house ?? look[slot];
  const grade = selected && craftsmanship(selected);
  const dirty = categories.some(key => original[key]?.id !== look[key]?.id);
  const Icon = icons[slot];

  // Close while still mounted so the browser can return focus to the profile trigger.
  useLayoutEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  useEffect(() => {
    let current = true;
    void Promise.all([loadCloset(scope, ownerHandle), ownerHandle === tailor ? pendingDesign(scope) : null,readStudioOrder(scope)])
      .then(([{pieces, equipped, issued, draft}, unfinished, order]) => {
      if (!current) return;
      setPending(unfinished);
      setOwned(pieces);
      setIssued(issued);
      setDraft(draft);
      setOriginal(equipped);
      if (!changed.current) {
        setLook(equipped);
        setResuming(!!order);
        if (order?.cart.photo) setPhoto(true);
        else if (order) {
          setLook(resolveLook(order.selection,[...pieces,...catalog]));
          setReview(true);
        }
      }
      setReady(true);
    }).catch(() => { if (current) setNotice("Couldn’t open your wardrobe. Your saved look is unchanged."); });
    return () => { current = false; };
  }, [scope, ownerHandle,catalog,studioRevision]);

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
      setSlot(house.category);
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
    changed.current = true;
    setLook(next);
  }
  async function restore(file: File) {
    setBusy(true);
    try {
      const item = await retain(scope,ownerHandle,await readStyleFile(file));
      const saved = await loadCloset(scope,ownerHandle);
      setOwned(saved.pieces);
      setIssued(saved.issued);
      setOriginal(saved.equipped);
      onEquip({...saved.equipped,portrait:props.equipped?.portrait});
      setSlot(item.category);
      preview(resolveLook(selectedIds(look), [...saved.pieces,...catalog.filter(p => !saved.issued.has(p.id))]));
      setNotice(saved.pieces.some(p => p.id === item.id) ? item.name+" restored." : item.name+" was transferred.");
    } catch {
      setNotice("Choose a verified wardrobe original for this account. Older copies can’t replace a later transfer.");
    } finally { setBusy(false); }
  }
  async function reviewOrSave() {
    if (!ready || busy) return;
    try {
      reviewPrimary(character,items.map(item => item.id),issued);
      if (!review) { setReviewRate(undefined); setReview(true); return; }
      setBusy(true);
      await saveDraft(scope,selectedIds(look));
      setDraft(selectedIds(look));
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
    <section className={css.hero}>
      <StudioPreview character={character} identityKey={identityKey} look={{...look,...(house ? {[house.category]:house} : {}),portrait}} focus={photo ? "cut" : house?.category ?? (review ? "outfit" : slot)}/>
      {selected && grade && !review && !photo && <div className={css.tag} style={{color:grade.tone}}>
        <b>{grade.name} · {grade.score}</b>
        <span>{grade.perk}</span><span>1 OF 1 · {edition(selected)}</span>
      </div>}
      {!photo && !review && !house && <div className={css.tools}>
        {draft && <button title="Load saved look" aria-label="Load saved look" onClick={() => {
          preview(resolveLook(draft,[...owned,...fresh])); setSlot("outfit");
        }}><Bookmark size={18}/></button>}
        <button title="Reset to current look" aria-label="Reset to current look" disabled={!dirty} onClick={() => preview(original)}><RotateCcw size={18}/></button>
        <button disabled={busy || (closet ? !owned.length : !fresh.length && !owned.length)} onClick={() => {preview(randomLook(closet ? owned : [...fresh,...owned],look)); setSlot("outfit");}}><Dices size={19}/> Randomize</button>
      </div>}
    </section>
    <div className={house || photo ? css.houseWrap : css.rack}>
      {photo ? <PhotoFace {...props} resuming={resuming} busy={busy} onBusy={setBusy} back={back} onPreview={setPortrait}
        onApply={next=>{onEquip({...original,portrait:next}); onClose();}}/> : house ? <HousePanel item={house} busy={busy} notice={notice} pending={!!pending} issued={issued.has(house.id)}
        onBack={back} onPreview={setHouse} onIssue={()=>void issue()}/> : review ? <>
        <button disabled={busy} className={css.back} onClick={() => setReview(false)}><ArrowLeft size={18}/> Keep styling</button>
        <div className={css.lines} tabIndex={0}>
          {categories.map(key => {
            const item = look[key], Symbol = icons[key];
            if (original[key]?.id === item?.id) return null;
            return <div key={key}><Symbol size={21} color={item?.color}/><div>{item?.name ?? "Original"}<small>{labels[key]} {item && " · " + craftsmanship(item).name+" "+craftsmanship(item).score+" · "+edition(item)}</small></div>
              <strong>{item && items.includes(item) ? <WildzPrice phiFirst cents={craftsmanship(item).cents} rate={reviewRate}/> : "Free"}</strong></div>;
          })}
        </div>
      </> : <>
        <div className={css.tabs}>
          <button aria-pressed={!closet} onClick={() => setCloset(false)}>For you</button>
          <button disabled={!ready} onClick={()=>setPhoto(true)}>Photo Face</button>
          <button aria-pressed={closet} onClick={() => setCloset(true)}>Owned · {owned.length}</button>
        </div>
        <nav aria-label="Style categories">{categories.map(key => {
          const Symbol = icons[key];
          return <button key={key} aria-pressed={slot===key} onClick={() => setSlot(key)}>
            <Symbol size={19}/>{labels[key]}{look[key] && <i style={{background:look[key]?.color}}/>}
          </button>;
        })}</nav>
        <div className={css.grid} key={slot+closet}>
          {ownerHandle === tailor && !closet && <button className={css.operator} disabled={!ready || busy}
            onClick={()=>{
              setNotice("");
              setHouse(pending ?? selected ?? catalog.find(candidate=>candidate.category===slot)!);
            }}>{pending ? "Resume house edition" : "Create house edition"}</button>}
          {closet && <button disabled={!ready || busy} onClick={() => importer.current?.click()}><Upload size={18}/> Restore piece</button>}
          {[undefined,...choices].map(item => {
            const finish = item && craftsmanship(item);
            return <button key={item?.id ?? "base"} aria-pressed={item?.id === selected?.id}
            style={{"--ink":item?.color ?? "#b5cbc4", "--shade":item?.contrast ?? "#192729"} as CSSProperties}
            onClick={() => preview({...look,[slot]:item})}>
            <span className={css.sample}><Icon size={24}/></span>
            <span>{item?.name ?? "Original"}
              {finish && <small style={{color:finish.tone}}>{finish.name} · {finish.score}</small>}
              <small>{finish && !closet ? <WildzPrice phiFirst cents={finish.cents}/> : item ? edition(item) : "Free"}</small>
            </span>
            {item?.id === selected?.id && <Check className={css.tick} size={15}/>}
          </button>;})}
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
            <p>Each design has a unique edition ID. Its score out of 1,000 sets the finish and price. All perks are cosmetic.</p>
            <p>Trail 1–500 · 1×<br/>Uncommon 501–800 · 1.5×<br/>Rare 801–950 · 3×<br/>Mythic 951–990 · 6×<br/>Eternal 991–1,000 · 12×</p>
          </details>
          {closet && choices.length === 0 && <p>Your {labels[slot].toLowerCase()} will appear here.</p>}
        </div>
      </>}
    </div>
    <input ref={importer} hidden type="file" onChange={event => {
      const file = event.target.files?.[0]; event.target.value = "";
      if (file) void restore(file);
    }}/>
    {!house && !photo && review && total>0 && ownerHandle!==tailor ? <StudioPurchase key={JSON.stringify([scope,ownerHandle,selectedIds(look)])} prepareOnOpen resuming={resuming}
      onRate={setReviewRate} cart={{character,ids:items.map(item=>item.id),photo:false,cents:total}} owner={ownerHandle}
      scope={scope} keyId={props.keyId} selection={selectedIds(look)} busy={busy} onBusy={setBusy}
      onComplete={saved=>{if(saved){onEquip({...saved,portrait:props.equipped?.portrait});onClose();}}} save={reviewOrSave}/>
      : !house && !photo && <footer>
      {notice && <p role="status">{notice}</p>}
      {review && ownerHandle===tailor && <p role="status">Create editions from the house panel.</p>}
      <div><span aria-live="polite"><small>{items.length ? items.length+" new" : "Total"}</small><strong><WildzPrice phiFirst cents={total}/></strong></span>
      <button className={css.primary} disabled={!ready || !dirty || busy || reserved} onClick={() => total ? void reviewOrSave() : void apply()}>
        {busy ? "Working…" : review ? "Save look" : total ? "Review look" : dirty ? "Wear look" : "Current look"}{!review && <ChevronRight size={18}/>}
      </button></div>
    </footer>}
  </dialog>;
}

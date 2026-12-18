"use client";

import { useState } from "react";
import { ArrowLeft, Dices } from "lucide-react";
import { craftsmanship, designCode, fromDesignCode, labels, piece, type Piece } from "./styles";
import {WildzPrice} from "../market/WildzPrice";
import css from "./studio.module.css";

export function HousePanel({item, pending, issued, busy, notice, onBack, onPreview, onIssue}: {
  item: Piece; pending: boolean; issued: boolean; busy: boolean; notice: string;
  onBack():void; onPreview(item:Piece):void; onIssue():void;
}) {
  const [code,setCode] = useState("");
  const [error,setError] = useState("");
  const grade = craftsmanship(item);
  function preview(next:Piece) {
    setCode("");
    setError("");
    onPreview(next);
  }
  return <><div className={css.house}>
    <button className={css.back} disabled={busy} onClick={onBack}><ArrowLeft size={18}/> Back to studio</button>
    <div className={css.swatch} style={{borderColor:item.color}}>
      <strong>{item.name} · {labels[item.category]}</strong>
      <span style={{color:grade.tone}}>{grade.name} {grade.score} · {grade.perk}</span>
      <small><WildzPrice phiFirst cents={grade.cents}/></small>
    </div>
    <p>Seal this edition for @wildz and keep the original on this device. No listing, payment or transfer.</p>
    {pending ? <p>Previous request unfinished. Retry this exact design to recover its original.</p> : <>
      <button disabled={busy} onClick={() => {
        const seed = Array.from(crypto.getRandomValues(new Uint8Array(32)), n => n.toString(16).padStart(2,"0")).join("");
        preview(piece(seed,item.category,item.pattern));
      }}><Dices size={18}/> New variation</button>
      <label>Preview another design
        <input autoComplete="off" maxLength={100} value={code} spellCheck={false}
          placeholder="Paste a design code" disabled={busy}
          onChange={e=>{setCode(e.target.value); setError("");}}/>
      </label>
      {code && <button disabled={busy} onClick={()=>{
        try { preview(fromDesignCode(code.trim())); }
        catch { setError("Check the design code and try again."); }
      }}>Load preview</button>}
    </>}
    {error && <p role="alert">{error}</p>}
    <details><summary>Edition ID and design code</summary><code>{item.id}</code><code>{designCode(item)}</code></details>
    {issued && <p>This edition already has a local record.</p>}
  </div>
  <footer>
    {notice && <p role="status">{notice}</p>}
    <div><span><small>{item.name}</small><b>#{item.id.slice(0,8).toUpperCase()}</b></span>
    <button className={css.primary} disabled={busy || issued || !!code} onClick={onIssue}>
      {busy ? "Verifying…" : pending ? "Retry exact edition" : "Seal for @wildz"}
    </button></div>
  </footer></>;
}

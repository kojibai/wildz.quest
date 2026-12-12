"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import styles from "./ProofFields.module.css";

// Mount only the open branch. The original card and replay remain untouched.
export function ProofFold({title,children}:{title:ReactNode;children:ReactNode}) {
  const [open,setOpen]=useState(false);
  return <details className={styles.fold} onToggle={event=>{
    if(event.target===event.currentTarget)setOpen(event.currentTarget.open);
  }}>
    <summary>{title}<ChevronDown size={16}/></summary>
    {open&&<div className={styles.body}>{children}</div>}
  </details>;
}

function fieldLabel(key:string, item:unknown, sequence:boolean) {
  if(!sequence)return key;
  const row=item as {occurredAt?:unknown;sealedAt?:unknown;kaiUPulse?:unknown;label?:unknown;reason?:{label?:unknown};source?:{kind?:unknown}};
  const context=[row?.reason?.label??row?.source?.kind??row?.label,row?.occurredAt??row?.sealedAt??row?.kaiUPulse]
    .filter(value=>typeof value==="string"||typeof value==="number");
  return ["#"+(Number(key)+1),...context].join(" · ");
}

// The SDK serializes omitted optional operands as the literal string
// "undefined". Describe the branch it took without modifying replay bytes.
function fieldText(value:unknown,key?:string,parent?:unknown) {
  if(value===undefined||value==="undefined"){
    const inputs=parent as {kaiPulse?:unknown};
    if(key==="frequencyHz")return "No frequency supplied · SDK neutral resonance 0.5";
    if(key==="pulse"&&/^\d+$/.test(String(inputs?.kaiPulse)))return `Fallback unused · Kai pulse ${inputs.kaiPulse}`;
    return "Not supplied";
  }
  if(value===null)return "None recorded";
  return value===""?'""':String(value);
}

const pageSize=12;
export function ProofFields({value}:{value:unknown}) {
  const [page,setPage]=useState(0);
  if(value===null||typeof value!=="object")return <code className={styles.value}>{fieldText(value)}</code>;
  const sequence=Array.isArray(value);
  const count=sequence?value.length:0;
  const start=Math.min(page,Math.max(0,Math.ceil(count/pageSize)-1))*pageSize;
  const entries=sequence
    ?value.slice(start,start+pageSize).map((item,index)=>[String(start+index),item] as const)
    :Object.entries(value);
  if(!entries.length)return <code className={styles.value}>{sequence?"[]":"{}"}</code>;
  return <div className={styles.fields}>
    {count>pageSize&&<div className={styles.pager}>
      <button type="button" disabled={!start} onClick={()=>setPage(start/pageSize-1)}>Previous</button>
      <span aria-live="polite">{start+1}–{start+entries.length} of {count}</span>
      <button type="button" disabled={start+entries.length>=count} onClick={()=>setPage(start/pageSize+1)}>Next</button>
    </div>}
    {entries.map(([key,item])=>{
      const label=fieldLabel(key,item,sequence);
      return item!==null&&typeof item==="object"
        ?<ProofFold key={key} title={<span>{label}{Array.isArray(item)&&<small> · {item.length}</small>}</span>}><ProofFields value={item}/></ProofFold>
        :<div key={key} className={styles.row}><span>{label}</span><code className={styles.value}>{fieldText(item,key,value)}</code></div>;
    })}
  </div>;
}

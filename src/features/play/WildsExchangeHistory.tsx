"use client";
import {useMemo, useState} from "react";
import {ChevronLeft,ChevronRight,ArrowRight} from "lucide-react";
import {exchangesFor} from "./wilds-exchange-history";
import type {WildsConversation} from "./wilds-messenger-core";
import styles from "./WildsExchangeHistory.module.css";

let dates: Intl.DateTimeFormat | undefined;
function exchangeDate(at: string) {
  dates ??= new Intl.DateTimeFormat("en",{month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit"});
  return dates.format(Date.parse(at));
}
const count=12;
export function WildsExchangeHistory({threads,actor,close}:{threads:readonly WildsConversation[];actor:string;close:()=>void}){
  const entries=useMemo(()=>exchangesFor(threads,actor),[threads,actor]);
  const [query,setQuery]=useState("");
  const [page,setPage]=useState(0);
  const [filter,setFilter]=useState("All");
  const matches=useMemo(()=>entries.filter(row=>{
    if(filter==="Creatures" && !row.creature || filter==="Received" && row.status!=="Received" && row.status!=="Paid" && row.status!=="Claimed")return false;
    return !query.trim() || [row.title,row.status,row.sender,row.recipient,...Object.values(row.fields)].join(" ").toLowerCase().includes(query.toLowerCase().trim());
  }),[entries,filter,query]);
  const max=Math.max(0,Math.ceil(matches.length/count)-1);
  const current=Math.min(max,page);
  return <section className={styles.history} aria-label="Transaction history">
    <header><button onClick={close} type="button"><ChevronLeft size={16}/>Chat</button>
      <strong>Transactions</strong><span>{matches.length}</span></header>
    <div className={styles.search}>
      <input aria-label="Find a transaction" type="search" placeholder="Name or receipt…" value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}}/>
      <select aria-label="Filter exchanges" value={filter} onChange={e=>{setFilter(e.target.value);setPage(0);}}>
        <option>All</option><option>Creatures</option><option value="Received">Completed</option>
      </select>
    </div>
    <div className={styles.rows} key={current+query+filter}>
      {!matches.length && <p>{entries.length?"No matching exchanges.":"Gifts, offers, trades and payments you share will appear here."}</p>}
      {matches.slice(current*count,(current+1)*count).map(row=><details key={row.id}>
        <summary><div><strong>{row.title}</strong>
          <small>{row.sender} <ArrowRight size={13} aria-label="to"/> {row.recipient}</small>
          <time dateTime={row.at}>{exchangeDate(row.at)}</time></div>
          <b>{row.status}</b></summary>
        <dl>{Object.entries(row.fields).map(([name,value])=>value?<div key={name}><dt>{name}</dt><dd>{value}</dd></div>:null)}</dl>
      </details>)}
    </div>
    {max>0 && <footer>
      <button disabled={!current} onClick={()=>setPage(current-1)}><ChevronLeft size={16}/>Newer</button>
      {current+1} / {max+1}
      <button disabled={current>=max} onClick={()=>setPage(current+1)}>Earlier<ChevronRight size={16}/></button>
    </footer>}
  </section>;
}

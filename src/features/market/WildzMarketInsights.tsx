"use client";

import {useEffect,useMemo,useRef,useState} from 'react';
import {ArrowDownToLine,ArrowRightLeft,ChartNoAxesCombined,ChevronDown} from 'lucide-react';
import type {WildzMarketServiceV128} from './wildz-market-service-v128';
import type {WildzMarketSale} from './wildz-market-history';
import type {WildzMarketTransfer} from '../../lib/receiz/wildz-market-collection';
import {formatWildzMarketKai,type WildzMarketValueRead} from './wildz-market-value';
import {growthPercentLabel,unitsPerBps} from '../play/ascension-value';
import {WildzValueChart} from './WildzValueChart';
import type {PortableCardAsset} from '../play/portable-card';
import {millisecondsUntilNextKaiPulse} from '../play/kai-klok-moment';
import {MarketAmount} from './WildzMarketAmount';
import {formatWildsPhiExact,formatWildsUsdCents} from '../play/wallet/wilds-wallet-format';
import {marketHandle} from './WildzMarketDiscovery';
import styles from './WildzMarketSheet.module.css';

export function WildzMarketTradeHistory({sales,transfers,assetId}:{sales:readonly WildzMarketSale[];transfers:readonly WildzMarketTransfer[];assetId?:string}){
 const completed=useMemo(()=>sales.filter(s=>!assetId||s.asset.kind==='creature'&&s.asset.assetId===assetId),[sales,assetId]);
 const moved=useMemo(()=>transfers.filter(t=>!assetId||t.assetId===assetId),[transfers,assetId]);
 const volume=useMemo(()=>completed.reduce((sum,s)=>sum+BigInt(s.priceUsdCents),0n),[completed]);
 const [filter,setFilter]=useState<'all'|'sales'|'transfers'>('all');
 return <section className={styles.history} aria-label="Ownership and trade history"><div className={styles.sectionHeading}><h3>History</h3><span>{completed.length} sales · {moved.length} transfers</span></div>
  {assetId&&completed.length>0?<dl className={styles.metrics}>
   <div><dt>Sales volume</dt><dd><MarketAmount amount={String(volume)} unit="usd"/></dd></div>
   <div><dt>Mean sale</dt><dd><MarketAmount amount={String((volume+BigInt(Math.floor(completed.length/2)))/BigInt(completed.length))} unit="usd"/></dd></div>
   <div><dt>Buyers</dt><dd>{new Set(completed.map(s=>s.buyerHandle)).size}</dd></div>
  </dl>:null}
  <nav className={styles.activityFilters} aria-label="History filters">{(['all','sales','transfers'] as const).map(item=><button type="button" key={item} aria-pressed={filter===item} onClick={()=>setFilter(item)}>{item==='all'?'All events':item==='sales'?'Sales':'Transfers'}</button>)}</nav>
  {!completed.length&&!moved.length?<div className={styles.historyEmpty}><ArrowRightLeft size={25}/><strong>A story waiting to unfold</strong><p>Completed trades and ownership transfers appear here with their proof references.</p></div>:<div className={styles.historyRows}>{filter!=='transfers'?completed.map(s=><article className={styles.historyRow} key={s.id}><span className={styles.eventIcon}><ChartNoAxesCombined size={18}/></span><div><strong>Sale completed</strong>{!assetId?<span>{s.title}</span>:null}<p>{marketHandle(s.sellerHandle)} → {marketHandle(s.buyerHandle)}</p><details><summary>Receipt references</summary><dl><div><dt>Payment</dt><dd>{s.paymentReceiptDigest}</dd></div><div><dt>Delivery</dt><dd>{s.assetReceiptDigest}</dd></div><div><dt>Listing</dt><dd>{s.listingId}</dd></div></dl></details></div><div className={styles.eventAmount}><strong>{formatWildsUsdCents(s.priceUsdCents)}</strong><small>{formatWildsPhiExact(s.amountPhiMicro)} Φ</small></div></article>):null}{filter!=='sales'?moved.map(t=><article className={styles.historyRow} key={t.id}><span className={styles.eventIcon}><ArrowRightLeft size={18}/></span><div><strong>Ownership transferred</strong><p>{marketHandle(t.fromHandle)} → {marketHandle(t.toHandle)}</p>{t.kaiUPulse?<small>{formatWildzMarketKai(t.kaiUPulse)}</small>:null}<details><summary>Claim reference</summary><p>{t.headReference}</p></details></div><span className={styles.badge}>Transfer</span></article>):null}{filter==='sales'&&!completed.length||filter==='transfers'&&!moved.length?<p className={styles.note}>No {filter} recorded yet.</p>:null}</div>}
 </section>;
}

export function WildzMarketAssetInsights({asset,ask,assetId,proofDigest,service,sales,transfers,initialValue,readDetails,active=true}:{ask?:string;asset?:PortableCardAsset;assetId:string;proofDigest:string;service:Pick<WildzMarketServiceV128,'readValue'>|null;sales:readonly WildzMarketSale[];transfers:readonly WildzMarketTransfer[];initialValue?:WildzMarketValueRead;readDetails?():Promise<WildzMarketValueRead>;active?:boolean}){
 const [calculationOpen,setCalculationOpen]=useState(false);
 const [read,setRead]=useState<{assetId:string;service:Pick<WildzMarketServiceV128,'readValue'>;result:WildzMarketValueRead}|null>(null),[unit,setUnit]=useState<'phi'|'usd'>('usd');
 const valuePanel=useRef<HTMLElement>(null);
 useEffect(()=>{
  if(!active||!service?.readValue)return;
  let current=true,pending=false,visible=true,timer:ReturnType<typeof setTimeout>|undefined;
  const refresh=async()=>{
   if(!current||pending||!visible||document.visibilityState==='hidden')return;
   pending=true;
   const retain=(result:WildzMarketValueRead)=>{
    if(!current)return;
    setRead(previous=>{
     const prior=previous?.service===service&&previous.assetId===assetId?previous.result:initialValue;
     if(prior?.status==='ready'&&prior.value.proofDigest===proofDigest&&
       (result.status!=='ready'||result.value.proofDigest!==proofDigest))return previous;
     return {assetId,service,result};
    });
   };
   try{retain(await(calculationOpen&&readDetails?readDetails():service.readValue!(assetId)));}
   catch{retain({status:'unavailable',message:'Value could not refresh. Try reopening this card.'});}
   finally{pending=false;}
  };
  const schedule=()=>{
   clearTimeout(timer);
   if(!visible||!current||document.visibilityState==='hidden')return;
   void refresh();
   timer=setTimeout(schedule,millisecondsUntilNextKaiPulse()+20);
  };
  const observer=new IntersectionObserver(entries=>{
   const next=entries.some(entry=>entry.isIntersecting);
   if(visible!==next){visible=next;schedule();}
  });
  if(valuePanel.current)observer.observe(valuePanel.current);
  schedule();
  document.addEventListener('visibilitychange',schedule);
  return()=>{current=false;observer.disconnect();clearTimeout(timer);document.removeEventListener('visibilitychange',schedule);};
 },[assetId,proofDigest,service,active,calculationOpen,readDetails,initialValue]);
 const result=read?.assetId===assetId&&read.service===service?read.result:initialValue??null;
 const value=result?.status==='ready'&&result.value.assetId===assetId&&result.value.proofDigest===proofDigest?result.value:null;
 const displayUnit=unit==='usd'&&value?.displayUsdCents===null?'phi':unit;
 const held=asset?.id===assetId&&asset.proof.digest===proofDigest?asset:undefined;
 const label=(phi:string,usd:string|null)=>displayUnit==='phi'?<MarketAmount amount={phi} unit="phi"/>:usd===null?'—':<MarketAmount amount={usd} unit="usd"/>;
 const modifiers=value?.valueSource==='local-card-model'?value.modifiers:null;
 const download=()=>{if(!value?.replay)return;const blob=new Blob([value.replay.json],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=value.replay.filename.replace(/[^a-zA-Z0-9._-]/g,'_');link.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);};
 return <div className={styles.insights}>
  <section ref={valuePanel} className={styles.valuePanel} aria-label="Live proof value" tabIndex={-1}><div className={styles.valueHeading}><span><i/>Live proof value</span><nav aria-label="Value currency"><button type="button" aria-pressed={displayUnit==='usd'} disabled={!value||value.displayUsdCents===null} onClick={()=>setUnit('usd')}>USD</button><button type="button" aria-pressed={displayUnit==='phi'} onClick={()=>setUnit('phi')}>Φ</button></nav></div>
   <strong className={styles.liveValue}>{value?label(value.proofValuePhiMicro,value.displayUsdCents):'—'}</strong><p className={styles.valueEquivalent}>{value?(displayUnit==='usd'?<MarketAmount amount={value.proofValuePhiMicro} unit="phi"/>:value.displayUsdCents===null?'USD basis unavailable':<MarketAmount amount={value.displayUsdCents} unit="usd"/>):null}</p>
   {modifiers?<p className={styles.modifiers}><span>{modifiers.rarity} ×{(Number(modifiers.rarityMultiplierBps)/10000).toLocaleString('en-US')}</span><span>Growth +{growthPercentLabel(BigInt(modifiers.growthMultiplierUnits)-10000n*unitsPerBps)}</span></p>:null}
   {ask&&<p className={styles.ask}>Seller asks <MarketAmount unit="usd" amount={ask}/></p>}
   <p className={styles.valueSubline}>{value?formatWildzMarketKai(value.valuationKaiUPulse):result?.status==='unavailable'?result.message:service?.readValue?'Checking proof value…':'No verified valuation is available for this card yet.'}</p>
   {value?<WildzValueChart key={proofDigest} asset={held} value={value} unit={displayUnit}/>:null}
   <details className={styles.valueDetails} onToggle={event=>setCalculationOpen(event.currentTarget.open)}><summary>How this value is calculated<ChevronDown size={17}/></summary>{calculationOpen?(value?<>{modifiers?<p>Lifetime estimates replay the recorded growth and rarity at each moment. The downloadable live snapshot uses the current form across its recent window. Each level above 1 adds 5%, each evolved stage adds 25% and the first ten Ascensions add 10% each. Later ranks keep adding smaller bonuses along the golden ratio curve. Sellers set their own prices.</p>:null}
   <p>{value.algorithm} · Policy {value.policyChecksum}</p><ol className={styles.calculation}>{value.calculation.map(term=><li key={term.id}><strong>{term.label}</strong><code>{term.formula}</code><dl>{Object.entries(term.operands).map(([key,operand])=><div key={key}><dt>{key}</dt><dd>{operand}</dd></div>)}</dl><b>{term.result} {term.unit}</b>{term.sourceReferences.length?<details><summary>Source references</summary>{term.sourceReferences.map(ref=><p key={ref}>{ref}</p>)}</details>:null}</li>)}</ol><dl className={styles.valueProof}><div><dt>Card proof</dt><dd>{value.proofDigest}</dd></div>{value.proofArtifactDigest?<div><dt>Public sealed proof</dt><dd>{value.proofArtifactDigest}</dd></div>:null}<div><dt>{value.valueSource==='local-card-model'?'Sealed discovery moment':'First public proof'}</dt><dd>{value.originKaiUPulse?formatWildzMarketKai(value.originKaiUPulse):value.originKaiPulse?`☤KAI ${BigInt(value.originKaiPulse).toLocaleString('en-US')} · whole-pulse precision`:"Unavailable"}</dd></div><div><dt>History head</dt><dd>{value.historyHead??"No carried history"}</dd></div><div><dt>Projection</dt><dd>{value.projectionDigest}</dd></div>{value.priceBasisDigest?<div><dt>USD basis</dt><dd>{value.priceBasisDigest}</dd></div>:null}</dl>{value.localModel?<details><summary>Local SDK inputs & defaults</summary><p>SDK moment value × the sealed rarity and earned growth multipliers, computed on this device. The complete replay includes both rules and every rounding step.</p><pre className={styles.tableScroll}>{JSON.stringify(value.localModel,null,2)}</pre></details>:null}{value.sdkProjection?<details><summary>Complete SDK inputs & diagnostics</summary><pre className={styles.tableScroll}>{JSON.stringify(value.sdkProjection,null,2)}</pre></details>:null}{value.replay?<button type="button" onClick={download}><ArrowDownToLine size={17}/>Download offline replay</button>:null}</>:<p>The published calculation, complete inputs, policy version and proof references will appear with the verified value.</p>):null}</details>
  </section><WildzMarketTradeHistory assetId={assetId} sales={sales} transfers={transfers}/>
 </div>;
}

'use client';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Ruler, X } from 'lucide-react';
import type { ReviewFiles } from './measured-design.worker';
import type { DesignRequest } from './measured-design';

export function MeasuredDesignButton({request,classes}:{request:DesignRequest;classes:Record<string,string>}) {
  const [review,setReview]=useState<DesignRequest|null>(null);
  return <>
    <button type="button" className={classes.reviewButton} aria-label="Measurements and parts" title="Measurements and parts" onClick={()=>setReview(request)}>
      <Ruler size={16} aria-hidden="true"/> Sizes
    </button>
    {review && review.plan===request.plan && createPortal(<DesignReview request={review} classes={classes} close={()=>setReview(null)}/>,document.body)}
  </>;
}

function DesignReview({request,classes,close}:{request:DesignRequest;classes:Record<string,string>;close:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [sheet,setSheet]=useState<{url:string;html:string;csv?:string;model?:string;workshop?:string;warning?:string}|null>(null);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    dialog.current?.showModal();
    let worker:Worker|undefined,closed=false;
    const links:string[]=[];
    function url(body:BlobPart,type:string) {
      const link=URL.createObjectURL(new Blob([body],{type}));
      links.push(link);
      return link;
    }
    const fail=()=>{if(!closed)setFailed(true);worker?.terminate();};
    try {
      // No worker, geometry clone or document generation during play or
      // placement. The sheet receives a copy only on an explicit request.
      worker=new Worker(new URL('./measured-design.worker.ts',import.meta.url),{type:'module'});
      worker.onerror=fail;
      worker.onmessage=({data}:MessageEvent<ReviewFiles|null>)=>{
        if(closed)return;
        if(!data?.html)return fail();
        try {
          setSheet({html:data.html,url:url(data.html,'text/html;charset=utf-8'),warning:data.warning,
            workshop:data.workshop && url(new Uint8Array(data.workshop),'application/zip'),
            csv:data.csv && url(data.csv,'text/csv;charset=utf-8'),
            model:data.model && url(new Uint8Array(data.model),'model/3mf')});
          worker?.terminate();
        } catch { fail(); }
      };
      worker.postMessage(request);
    }catch{fail();}
    return ()=>{closed=true;worker?.terminate();links.forEach(link=>URL.revokeObjectURL(link));};
  },[request]);
  return <dialog ref={dialog} className={classes.designReview} aria-label="Measured design" onCancel={close}>
    <header><strong>Measured design</strong>
      {sheet && <a href={sheet.url} download="Wildz-measured-design.html">Save plan</a>}
      {sheet?.csv && <a href={sheet.csv} download="Wildz-review-parts.csv">Parts CSV</a>}
      {sheet?.model && <a href={sheet.model} download="Wildz-review-assembly.3mf">3MF</a>}
      {sheet?.workshop && <a href={sheet.workshop} download="Wildz-workshop-review.zip" aria-label="Workshop ZIP" title="Download the plan, assembly, profiles and face contacts">Workshop ZIP</a>}
      <button type="button" onClick={close} aria-label="Close measurements"><X size={20}/></button>
    </header>
    {sheet?.warning && <p role="status">{sheet.warning}</p>}
    {sheet?<iframe title="Dimensions and model parts" sandbox="" srcDoc={sheet.html}/>:<p role="status">{failed?'The measured design could not be prepared. Your draft is unchanged.':'Measuring the design…'}</p>}
  </dialog>;
}

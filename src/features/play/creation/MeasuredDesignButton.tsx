'use client';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Ruler, X } from 'lucide-react';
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
  const [sheet,setSheet]=useState<{url:string;html:string}|null>(null);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    dialog.current?.showModal();
    let worker:Worker|undefined,link:string|undefined,closed=false;
    const fail=()=>{if(!closed)setFailed(true);worker?.terminate();};
    try {
      // No worker, geometry clone or document generation during play or
      // placement. The sheet receives a copy only on an explicit request.
      worker=new Worker(new URL('./measured-design.worker.ts',import.meta.url),{type:'module'});
      worker.onerror=fail;
      worker.onmessage=({data})=>{
        if(closed)return;
        if(typeof data!=='string'||!data)return fail();
        link=URL.createObjectURL(new Blob([data],{type:'text/html;charset=utf-8'}));
        setSheet({url:link,html:data});
        worker?.terminate();
      };
      worker.postMessage(request);
    }catch{fail();}
    return ()=>{closed=true;worker?.terminate();if(link)URL.revokeObjectURL(link);};
  },[request]);
  return <dialog ref={dialog} className={classes.designReview} aria-label="Measured design" onCancel={close}>
    <header><strong>Measured design</strong>
      {sheet && <a href={sheet.url} download="Wildz-measured-design.html">Save plan</a>}
      <button type="button" onClick={close} aria-label="Close measurements"><X size={20}/></button>
    </header>
    {sheet?<iframe title="Dimensions and model parts" sandbox="" srcDoc={sheet.html}/>:<p role="status">{failed?'The measured design could not be prepared. Your draft is unchanged.':'Measuring the design…'}</p>}
  </dialog>;
}

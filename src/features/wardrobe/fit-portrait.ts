import { isFaceFit, type FaceFit } from './face-fit';

export async function fitPortrait(src:string,signal?:AbortSignal):Promise<FaceFit|null>{
  const image=new Image();
  image.crossOrigin='anonymous';
  image.referrerPolicy='no-referrer';
  image.src=src;
  await image.decode();
  signal?.throwIfAborted();
  const scale=Math.min(1,640/Math.max(image.naturalWidth,image.naturalHeight));
  const bitmap=await createImageBitmap(image,{resizeWidth:Math.max(1,Math.round(image.naturalWidth*scale)),
    resizeHeight:Math.max(1,Math.round(image.naturalHeight*scale)),resizeQuality:'high'});
  let worker:Worker|undefined;
  let cancel:(()=>void)|undefined;
  let timer:number|undefined;
  try{
    signal?.throwIfAborted();
    const detector=new Worker(new URL('./face-fit.worker.ts',import.meta.url));
    worker=detector;
    return await new Promise<FaceFit|null>((resolve,reject)=>{
      const fail=()=>reject(Error('face_fit_unavailable'));
      cancel=fail;
      signal?.addEventListener('abort',cancel,{once:true});
      timer=window.setTimeout(cancel,30000);
      detector.onerror=detector.onmessageerror=cancel;
      detector.onmessage=({data})=>data===null||isFaceFit(data)?resolve(data):fail();
      detector.postMessage(bitmap,[bitmap]);
    });
  }finally{
    window.clearTimeout(timer);
    if(cancel)signal?.removeEventListener('abort',cancel);
    worker?.terminate();
    bitmap.close();
  }
}

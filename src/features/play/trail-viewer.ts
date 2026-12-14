// Camera pixels and landmarks stay on device. Only normalized position and
// tilt reach the actor. At most one low-resolution frame is in flight.
import type {Gaze} from "../wardrobe/face-direction";
export function followViewer(video:HTMLVideoElement, update:(gaze:Gaze|null)=>void) {
  if (!window.createImageBitmap || !window.Worker) return;
  const worker=new Worker(new URL("../wardrobe/face-fit.worker.ts",import.meta.url));
  let ended=false;
  let timer=0;
  function stop(){
    if (ended) return;
    ended=true;
    window.clearTimeout(timer);
    worker.terminate();
    update(null);
  }
  const next=()=>{timer=window.setTimeout(sample,160);};
  async function sample(){
    if (ended) return;
    if (document.hidden || video.readyState < 2) {next();return;}
    try {
      const image=await createImageBitmap(video,{resizeWidth:224,resizeHeight:Math.round(224*video.videoHeight/video.videoWidth)});
      if (ended) {image.close();return;}
      worker.postMessage({viewer:image},[image]);
    } catch {stop();}
  }
  worker.onmessage=({data}:MessageEvent<Gaze|null|"unavailable">)=>{
    if (data==="unavailable") {stop();return;}
    update(data);
    next();
  };
  worker.onerror=stop;
  next();
  return stop;
}

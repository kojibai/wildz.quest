// One tap starts one utterance. Browser recognition may use its own service.
// Regular dictation is a draft. Calls accept only finalized speech.
type Recognition = {
  continuous: boolean; interimResults: boolean; lang: string;
  onresult: ((event: { results: SpeechRecognitionResultList }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void; abort(): void; stop(): void;
};
export type Recognizer = new () => Recognition;
export function trailRecognizer(): Recognizer | undefined {
  if (typeof window === "undefined") return;
  const browser = window as Window & { SpeechRecognition?: Recognizer; webkitSpeechRecognition?: Recognizer };
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
}

// One browser speech service across hold, draft and hands-free. Keep only
// the idle recognizer, never a live track, transcript, or permission flag.
const sessions = new WeakMap<Recognizer, {
  idle?: Recognition; active?: () => void; closing?: Promise<void>;
}>();

export function startTrailDictation(Recognizer: Recognizer, lang: string, preview:(text:string,settled:boolean)=>void,
  finish:(text:string,error?:string)=>void, call = false) {
  if (!sessions.has(Recognizer)) sessions.set(Recognizer,{});
  const session = sessions.get(Recognizer)!;
  session.active?.();
  let mic: Recognition | undefined;
  let latest = "", closed = false, final = "";
  let timer: ReturnType<typeof setTimeout>;
  function detach() {
    closed = true;
    clearTimeout(timer);
    if (session.active === cancel) session.active = undefined;
    if (mic) mic.onend = mic.onerror = mic.onresult = null;
  }
  function release(native:Recognition, abort = true) {
    // abort() can return while iOS still owns the audio input. A fast
    // tap waits only for native end. Discard a recognizer that never ends.
    let resolve!: () => void;
    session.closing = new Promise<void>(done=>{resolve=done;});
    const timeout=setTimeout(()=>released(false),250);
    function released(reusable:boolean) {
      if (native.onend !== ended) return;
      clearTimeout(timeout);
      native.onend=null;
      session.closing=undefined;
      if (reusable) session.idle=native;
      resolve();
    }
    const ended=()=>released(true);
    native.onend=ended;
    // A recognition error already ends capture. Wait for its native end
    // without sending a second abort into a new owner of the audio route.
    if (abort) {
      try {native.abort();} catch {released(false);}
    }
  }
  function cancel() {
    if (closed) return;
    detach();
    if (mic) release(mic);
  }
  function done() {
    if (closed) return;
    detach();
    if (mic) session.idle=mic;
    if (call) {finish(final); return;}
    finish(latest, latest ? undefined : "I didn’t catch that. Try again or type.");
  }
  function stop() {
    if (closed) return;
    clearTimeout(timer);
    timer = setTimeout(() => { cancel(); finish(call ? final : latest); }, 1400);
    if (!mic) {done();return;}
    try { mic.stop(); } catch { cancel(); finish(call ? final : latest); }
  }
  const result:NonNullable<Recognition["onresult"]> = ({results}) => {
    if (closed) return;
    let words = "";
    // Each result list replaces the prior hypothesis. Never concatenate
    // consecutive interim callbacks into duplicate words on mobile.
    for (let i=0;i<results.length;i++) words += " " + (results[i]?.[0]?.transcript ?? "");
    latest = words.trim().replace(/\s+/g," ");
    const settled=!!latest && Array.from(results).every(result=>result.isFinal);
    preview(latest,settled);
    if (settled) {
      final=latest;
      if (call) stop();
    }
  };
  const failed:NonNullable<Recognition["onerror"]> = ({error}) => {
    if (closed) return;
    detach();
    if (mic) release(mic, false);
    // Some engines report silence or an abort after stop() has already
    // produced the final words. Never promote an interim result or retry
    // permission denial. Explicit cancellation detached this handler.
    if (error==="no-speech" || error==="aborted") {
      if (final) {finish(final);return;}
      if (call && error==="no-speech") {finish("");return;}
    }
    finish("", error==="not-allowed" || error==="service-not-allowed"
      ? "Mic access is off. You can type or use keyboard dictation."
      : "Voice input stopped. Try again or use your keyboard.");
  };
  function begin() {
    if (closed) return;
    mic=session.idle ?? new Recognizer();
    session.idle=undefined;
    mic.lang=lang;
    mic.continuous=false;
    mic.interimResults=true;
    mic.onresult=result;
    mic.onend=done;
    mic.onerror=failed;
    timer=setTimeout(stop,20000);
    mic.start();
  }
  session.active=cancel;
  if (session.closing) {
    void session.closing.then(()=>{
      try {begin();} catch {failed({error:"start"});}
    });
  } else {
    try {begin();} catch (error) {detach();throw error;}
  }
  return {stop,cancel};
}

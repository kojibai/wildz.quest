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

export function startTrailDictation(Recognizer: Recognizer, lang: string, preview:(text:string)=>void,
  finish:(text:string,error?:string)=>void, call = false) {
  const mic = new Recognizer();
  mic.lang = lang;
  mic.continuous = false;
  mic.interimResults = true;
  let latest = "", closed = false, final = "";
  let timer: ReturnType<typeof setTimeout>;
  function detach() {
    closed = true;
    clearTimeout(timer);
    mic.onend = mic.onerror = mic.onresult = null;
  }
  function cancel() {
    if (closed) return;
    detach();
    try { mic.abort(); } catch { /* already ended */ }
  }
  function done() {
    if (closed) return;
    detach();
    if (call) {finish(final); return;}
    finish(latest, latest ? undefined : "I didn’t catch that. Try again or type.");
  }
  function stop() {
    if (closed) return;
    clearTimeout(timer);
    timer = setTimeout(() => { cancel(); finish(call ? final : latest); }, 1400);
    try { mic.stop(); } catch { done(); }
  }
  mic.onresult = ({results}) => {
    if (closed) return;
    let words = "";
    // Each result list replaces the prior hypothesis. Never concatenate
    // consecutive interim callbacks into duplicate words on mobile.
    for (let i=0;i<results.length;i++) words += " " + (results[i]?.[0]?.transcript ?? "");
    latest = words.trim().replace(/\s+/g," ");
    preview(latest);
    if (call && latest && Array.from(results).every(result=>result.isFinal)) {
      final=latest;
      stop();
    }
  };
  mic.onend = done;
  mic.onerror = ({error}) => {
    if (closed) return;
    detach();
    if (call && error==="no-speech") {finish("");return;}
    finish("", error==="not-allowed" || error==="service-not-allowed"
      ? "Mic access is off. You can type or use keyboard dictation."
      : "Voice input stopped. Try again or use your keyboard.");
  };
  timer = setTimeout(stop,20000);
  try { mic.start(); } catch (error) { cancel(); throw error; }
  return {stop,cancel};
}

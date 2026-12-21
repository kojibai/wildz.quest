import type { WildsAudioSettings } from "./wilds-audio";

export function soundtrackKey(scope:string){
  return "wildz:radio:v1:"+encodeURIComponent(scope);
}

// A bookmark records playback progress, never permission to start streaming.
export function radioSelected(modeKey:string){
  try{return localStorage.getItem(modeKey)==="radio";}
  catch{return false;}
}

// Runtime movement checkpoints don't carry player settings. Persist crossing
// into or out of silence without writing a whole Vault for each slider step.
type AudioLevels = Readonly<Record<string, number | boolean>>;
export function audioSilenceChanged(before: AudioLevels | undefined, after: AudioLevels) {
  return before !== after && (
    (before?.muted === true) !== (after.muted === true)
    || (before?.master === 0) !== (after.master === 0)
    || (before?.music === 0) !== (after.music === 0)
  );
}

// A reload may interrupt the asynchronous player save. A local silence
// preference can only quiet the restored mix, never unmute it.
export function quietMix(scope:string, mix:WildsAudioSettings):WildsAudioSettings {
  try{
    const quiet=localStorage.getItem(soundtrackKey(scope)+":quiet");
    if(quiet)return {
      ...mix,
      muted:mix.muted || quiet.includes("mute"),
      master:quiet.includes("master") ? 0 : mix.master,
      music:quiet.includes("music") ? 0 : mix.music
    };
  }catch{ /* Storage is optional. */ }
  return mix;
}

export function rememberSilence(scope:string, before:WildsAudioSettings, next:WildsAudioSettings){
  if(!audioSilenceChanged(before,next))return;
  const quiet=[next.muted && "mute", !next.master && "master", !next.music && "music"].filter(Boolean);
  try{
    const key=soundtrackKey(scope)+":quiet";
    if(quiet.length)localStorage.setItem(key,quiet.join(","));
    else localStorage.removeItem(key);
  }catch{ /* Keep the current mix even if the browser cannot persist it. */ }
}

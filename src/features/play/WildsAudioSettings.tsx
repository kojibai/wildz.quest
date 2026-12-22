"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { WildsAudioSettings as WildsAudioSettingsValue } from "@/features/play/wilds-audio";
import { RadioWave } from "./RadioWave";
import { rememberSilence, radioSelected, soundtrackKey } from "./wildz-soundtrack";

export type RadioOptions={
  scope:string;
  showLine:boolean;
  place?:import("./wildz-radio-mixes").Place;
  beatKey?:string;
  sides?:number;
  phase?:import("./kai-moment-expression").KaiDayPhase;
  weekday?:import("./kai-klok-moment").KaiWeekday;
  scene?:()=>import("./wilds-audio-scene").WildsAudioScene|undefined;
  mixer:()=>Pick<ReturnType<typeof import("./wilds-audio").createWildsAudioRuntime>,"voiceContext"|"setRadio"> | null;
};

const volumeControls = [
  ["master", "Master volume"],
  ["effects", "Effects volume"],
  ["ambience", "Ambience volume"],
  ["music", "Music volume"]
] as const;

export function WildsAudioSettings({
  settings, radio, fieldVoice, setFieldVoice,
  ready,
  onChange,
  onUnlock
}: {
  settings: WildsAudioSettingsValue;
  radio?:RadioOptions;
  fieldVoice?: boolean;
  setFieldVoice?: (enabled: boolean) => void;
  ready: boolean;
  onChange: (settings: WildsAudioSettingsValue) => void;
  onUnlock: () => void;
}) {
  const toggle = useRef<HTMLElement>(null);
  const [open,setOpen]=useState(false);
  const [station,setStation]=useState(false);
  const [Player,setPlayer]=useState<typeof import("./WildzRadio").WildzRadio>();
  const [failure,setFailure]=useState(false);
  const [nowPlaying,setNowPlaying]=useState<string>();
  const [enabled,setEnabled]=useState(false);
  const modeKey=radio && soundtrackKey(radio.scope)+":mode";
  function adjust(next:WildsAudioSettingsValue){
    if(radio)rememberSilence(radio.scope,settings,next);
    onChange(next);
  }
  const musicOn=!settings.muted && settings.master>0 && settings.music>0;
  const audible=ready && musicOn;
  const needsPlayer=!!radio && audible && enabled;
  const mixer=radio?.mixer;
  useEffect(()=>{
    if(!needsPlayer)return;
    const runtime=mixer?.();
    // Only the selected soundtrack controls the score. Pausing, buffering
    // and track changes leave the world ambience playing on its own.
    runtime?.setRadio(true);
    return ()=>runtime?.setRadio(false);
  },[needsPlayer,mixer]);
  // The HUD keys this component by the current explorer's identity.
  useEffect(()=>{
    if(!modeKey)return;
    setEnabled(radioSelected(modeKey));
  },[modeKey]);
  const choose=useCallback((on:boolean)=>{
    setEnabled(on);
    if(!on)setStation(false);
    if(modeKey)try{localStorage.setItem(modeKey,on?"radio":"score");}catch{ /* Session only. */ }
  },[modeKey]);
  useEffect(()=>{
    if(!needsPlayer || Player || failure)return;
    let cancelled=false;
    void import("./WildzRadio").then(m=>{if(!cancelled)setPlayer(()=>m.WildzRadio);})
      .catch(()=>{if(!cancelled)setFailure(true);});
    return ()=>{cancelled=true;};
  },[needsPlayer,Player,failure]);
  const back=useCallback(()=>setStation(false),[]);
  function tune(){
    setStation(true);
    setFailure(false);
    if(!enabled && musicOn)choose(true);
    onUnlock();
  }
  function close() {
    const details = toggle.current?.closest("details");
    if (details) details.open = false;
    toggle.current?.focus({ preventScroll:true });
  }
  useEffect(() => {
    const details = toggle.current?.closest("details");
    if (!details) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !details.contains(event.target)) details.open = false;
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.stopPropagation(); close(); }
    };
    const detach = () => {
      document.removeEventListener("pointerdown",dismiss,true);
      document.removeEventListener("keydown",escape,true);
    };
    const update = () => {
      setOpen(details.open);
      if (!details.open) return detach();
      document.addEventListener("pointerdown",dismiss,true);
      document.addEventListener("keydown",escape,true);
    };
    details.addEventListener("toggle",update);
    return () => { details.removeEventListener("toggle",update); detach(); };
  }, []);
  return (
    <details className="wilds-audio-settings">
      <summary ref={toggle} aria-label="Wilds audio settings" onClick={onUnlock} title="Audio settings" data-playing={!!nowPlaying}>
        <svg aria-hidden="true" viewBox="0 0 24 24">
          <path d="M4 9v6h4l5 4V5L8 9H4Z" />
          <path d="M16 8.2a5 5 0 0 1 0 7.6M18.7 5.5a9 9 0 0 1 0 13" />
        </svg>
      </summary>
      <div className="wilds-audio-sheet" data-radio={station}>
        <div className="wilds-audio-sheet-head">
          {station ? <button className="wildz-radio-back" type="button" onClick={back} aria-label="Back to sound settings">‹　Sound</button> :
          <span><strong>Wilds sound</strong>
            <span aria-live="polite">{settings.muted ? "Muted" : ready ? "Sound ready" : "Tap world for sound"}</span>
          </span>}
          <button type="button" aria-label="Close sound settings" onClick={close}>×</button>
        </div>
        {radio && !station && <button className="wildz-radio-entry" type="button" onClick={tune}
          aria-label={nowPlaying?"Wildz Radio · Now playing "+nowPlaying:"Wildz Radio"} title={nowPlaying}>
          <RadioWave playing={open && !!nowPlaying}/>
          <strong>{nowPlaying || "Wildz Radio"}</strong><span aria-hidden="true">›</span>
        </button>}
        {station && !audible && <button type="button" className="wildz-radio-back" onClick={back}>Turn up music in Sound</button>}
        {station && audible && !Player && (failure?<><button type="button" onClick={tune}>Retry Wildz Radio</button>
          <button type="button" className="wildz-radio-back" onClick={()=>choose(false)}>World Score</button></>:<small role="status">Tuning in…</small>)}
        {Player && radio && needsPlayer && <Player key={radio.scope} {...radio} settings={settings} active={open && station}
          choose={choose}
          showLine={!open && radio.showLine} indicate={setNowPlaying} back={back}/>}
        {!station && <>
        {volumeControls.map(([key, label]) => (
          <label key={key}>
            <span>{label}</span>
            <output>{Math.round(settings[key] * 100)}%</output>
            <input
              aria-label={label}
              max="1"
              min="0"
              onChange={(event) => adjust({ ...settings, [key]: Number(event.currentTarget.value) })}
              step="0.05"
              type="range"
              value={settings[key]}
            />
          </label>
        ))}
        {setFieldVoice && <label className="wilds-audio-mute">
          <input type="checkbox" checked={fieldVoice} onChange={event => { if (event.target.checked) onUnlock(); setFieldVoice(event.target.checked); }}/>
          <span>Companion voice</span>
        </label>}
        <label className="wilds-audio-mute">
          <input
            checked={settings.muted}
            onChange={(event) => adjust({ ...settings, muted: event.currentTarget.checked })}
            type="checkbox"
          />
          <span>Mute Wilds audio</span>
        </label>
        </>}
      </div>
    </details>
  );
}

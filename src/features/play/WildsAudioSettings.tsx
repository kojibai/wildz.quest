"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { WildsAudioSettings as WildsAudioSettingsValue } from "@/features/play/wilds-audio";

export type RadioOptions={
  scope:string;
  showLine:boolean;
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
  const [playing,setPlaying]=useState(false);
  const back=useCallback(()=>setStation(false),[]);
  function tune(){
    setStation(true);
    setFailure(false);
    if(!Player)void import("./WildzRadio").then(m=>setPlayer(()=>m.WildzRadio)).catch(()=>setFailure(true));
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
      <summary ref={toggle} aria-label="Wilds audio settings" onClick={onUnlock} title="Audio settings" data-playing={playing}>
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
        {radio && !station && <button className="wildz-radio-entry" type="button" onClick={tune}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <path d="M3 10v4m4.5-8v12M12 3v18m4.5-14v10M21 10v4"/>
          </svg>
          Wildz Radio <span>{playing?"Playing ":""}›</span>
        </button>}
        {station && !Player && (failure?<button type="button" onClick={tune}>Retry Wildz Radio</button>:<small role="status">Tuning in…</small>)}
        {Player && radio && <Player key={radio.scope} {...radio} settings={settings} active={open && station}
          showLine={!open && radio.showLine} indicate={setPlaying} back={back}/>}
        {!station && <>
        {volumeControls.map(([key, label]) => (
          <label key={key}>
            <span>{label}</span>
            <output>{Math.round(settings[key] * 100)}%</output>
            <input
              aria-label={label}
              max="1"
              min="0"
              onChange={(event) => onChange({ ...settings, [key]: Number(event.currentTarget.value) })}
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
            onChange={(event) => onChange({ ...settings, muted: event.currentTarget.checked })}
            type="checkbox"
          />
          <span>Mute Wilds audio</span>
        </label>
        </>}
      </div>
    </details>
  );
}

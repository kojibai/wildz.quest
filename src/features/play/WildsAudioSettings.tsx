"use client";

import { useEffect, useRef } from "react";
import type { WildsAudioSettings as WildsAudioSettingsValue } from "@/features/play/wilds-audio";

const volumeControls = [
  ["master", "Master volume"],
  ["effects", "Effects volume"],
  ["ambience", "Ambience volume"],
  ["music", "Music volume"]
] as const;

export function WildsAudioSettings({
  settings, fieldVoice, setFieldVoice,
  ready,
  onChange,
  onUnlock
}: {
  settings: WildsAudioSettingsValue;
  fieldVoice?: boolean;
  setFieldVoice?: (enabled: boolean) => void;
  ready: boolean;
  onChange: (settings: WildsAudioSettingsValue) => void;
  onUnlock: () => void;
}) {
  const toggle = useRef<HTMLElement>(null);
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
      if (!details.open) return detach();
      document.addEventListener("pointerdown",dismiss,true);
      document.addEventListener("keydown",escape,true);
    };
    details.addEventListener("toggle",update);
    return () => { details.removeEventListener("toggle",update); detach(); };
  }, []);
  return (
    <details className="wilds-audio-settings">
      <summary ref={toggle} aria-label="Wilds audio settings" onClick={onUnlock} title="Audio settings">
        <svg aria-hidden="true" viewBox="0 0 24 24">
          <path d="M4 9v6h4l5 4V5L8 9H4Z" />
          <path d="M16 8.2a5 5 0 0 1 0 7.6M18.7 5.5a9 9 0 0 1 0 13" />
        </svg>
      </summary>
      <div className="wilds-audio-sheet">
        <div className="wilds-audio-sheet-head">
          <span><strong>Wilds sound</strong>
            <span aria-live="polite">{settings.muted ? "Muted" : ready ? "Sound ready" : "Tap world for sound"}</span>
          </span>
          <button type="button" aria-label="Close sound settings" onClick={close}>×</button>
        </div>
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
      </div>
    </details>
  );
}

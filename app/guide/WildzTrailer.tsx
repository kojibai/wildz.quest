"use client";

import { useRef, useState } from "react";
import styles from "./trailer.module.css";

const films = {
  "why-here": { title: "Why Here?", series: "Wildz 14 / Worldmakers", action: "Watch film", seconds: 81 },
  "the-promise": { title: "The Promise", series: "Wildz / Unbounded", action: "Watch trailer", seconds: 45 },
  "first-steps": { title: "How to Play", series: "Field guide / 20 steps", action: "Watch guide", seconds: 120 },
  "no-last-region": { title: "Beyond the Edge", series: "Wildz 13 / Unbounded", action: "Watch film", seconds: 32 },
};

const chapters = [
  [0, "Move & explore"], [18, "Scan & capture"], [36, "Vault & crew"], [48, "Chat & fly"],
  [60, "Gather & eat"], [72, "Build a home"], [84, "Rest & dream"], [102, "Market"], [108, "Save & restore"],
] as const;

function time(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function WildzTrailer({ film }: { film: keyof typeof films }) {
  const { title, series, action, seconds } = films[film];
  const movie = `/films/${film}.mp4`;
  const video = useRef<HTMLVideoElement>(null);
  const [active, setActive] = useState(false);
  const [failed, setFailed] = useState(false);

  const seek = useRef<number | null>(null);
  const [chapter, setChapter] = useState(0);

  function play(start = 0) {
    const player = video.current;
    if (!player) return;
    // Keep playback inside the original tap, including on iOS.
    if (!player.hasAttribute("src") || player.error) player.src = movie;
    seek.current = start;
    if (player.readyState >= 1) {
      player.currentTime = start;
      seek.current = null;
    }
    setActive(true);
    setFailed(false);
    void player.play().catch(() => {
      if (player.paused) {
        setFailed(true);
        setActive(false);
      }
    });
    player.focus({ preventScroll: true });
  }

  return (
    <figure className={styles.film} id="trailer" data-film={film}>
      <div className={styles.screen}>
        <video ref={video} aria-label={title}
          preload="none" playsInline controls={active} tabIndex={active ? 0 : -1}
          onLoadedMetadata={event => {
            if (seek.current !== null) event.currentTarget.currentTime = seek.current;
            seek.current = null;
          }}
          onTimeUpdate={film === "first-steps" ? event => {
            const position = event.currentTarget.currentTime;
            const current = chapters.filter(([start]) => start <= position).at(-1);
            if (current) setChapter(current[0]);
          } : undefined}
          onEnded={() => setActive(false)}
          onError={() => { setFailed(true); setActive(false); }}>
          <track kind="captions" src={`/films/${film}.en.vtt`} srcLang="en" label="English" />
        </video>
        {!active && (
          <button type="button" className={styles.cover} onClick={() => play()}
            style={{ backgroundImage: `linear-gradient(90deg, #041914 0%, #071c19ed 28%, transparent 67%), url(/films/${film}.webp)` }}
            aria-label={`${action} — ${title}, ${seconds} seconds`}>
            <span className={styles.kicker}>{series}</span>
            <span className={styles.title}>{title}</span>
            <span className={styles.action}>
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M3 2a1 1 0 0 1 1.5-.86l10 6a1 1 0 0 1 0 1.72l-10 6A1 1 0 0 1 3 14Z" /></svg>
              {failed ? "Try again" : action} <span>{time(seconds)}</span>
            </span>
          </button>
        )}
      </div>
      {film === "first-steps" && (
        <div className={styles.chapters} role="group" aria-label="Jump to a chapter">
          {chapters.map(([start, name]) => (
            <button type="button" key={start} aria-current={active && chapter === start ? "time" : undefined}
              onClick={() => play(start)}>
              <span>{time(start)}</span>{name}
            </button>
          ))}
        </div>
      )}
      {failed && <figcaption role="status">The video couldn’t play. <a href={movie}>Open the video directly</a></figcaption>}
      <noscript><a href={movie}>{action} — {title} ({seconds} seconds)</a></noscript>
    </figure>
  );
}

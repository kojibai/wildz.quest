"use client";

import { ArrowDown } from "lucide-react";
import { memo, useLayoutEffect, useRef, useState } from "react";
import type { CreatureObserverMemoryTurn } from "./creature-history-types";
import styles from "./WildsTrailTalk.module.css";

const page = 8;
const windowSize = 3 * page;

const PreviousTurns = memo(function PreviousTurns({ history, start, end }: {
  history: readonly CreatureObserverMemoryTurn[]; start: number; end: number;
}) {
  return history.slice(start, end).map(turn => (
    <div className={styles.turn} key={turn.digest}>
      <p className={styles.you}>{turn.userText}</p>
      <p>{turn.creatureText}</p>
    </div>
  ));
});

// Only the visible part of the held card is mounted. Keep the newest
// exchange separate so screen readers never announce pages of old dialogue.
export function TrailTranscript({ history, olderCount, children, name }: {
  history: readonly CreatureObserverMemoryTurn[]; olderCount: number;
  children: React.ReactNode; name: string;
}) {
  const story = useRef<HTMLDivElement>(null);
  const live = useRef<HTMLDivElement>(null);
  const anchor = useRef<{node:HTMLElement; top:number} | null>(null);
  const [offset, setOffset] = useState<number | null>(null);
  const follow = useRef(true);
  const [away, setAway] = useState(false);
  const tail = Math.max(0, olderCount - windowSize);
  const start = Math.min(offset ?? tail, tail);
  const end = Math.min(olderCount, start + windowSize);
  const latest = end === olderCount;

  function jump() {
    follow.current = true;
    anchor.current = null;
    setAway(false);
    setOffset(null);
    if (story.current && latest) story.current.scrollTop = story.current.scrollHeight;
  }

  useLayoutEffect(() => {
    const box = story.current!;
    const saved = anchor.current;
    anchor.current = null;
    if (saved && box.contains(saved.node)) box.scrollTop += saved.node.offsetTop - saved.top;
    else if (follow.current) box.scrollTop = box.scrollHeight;
  }, [start, end, offset]);

  useLayoutEffect(() => {
    const box = story.current!;
    // The parent opens the native dialog after its children mount. Also
    // account for keyboard and composer resizing while following the tail.
    const resize = new ResizeObserver(() => {
      if (follow.current) box.scrollTop = box.scrollHeight;
    });
    resize.observe(box);
    if (live.current) resize.observe(live.current);
    return () => resize.disconnect();
  }, [latest]);

  function scroll() {
    const box = story.current!;
    if (anchor.current) return;
    const gap = box.scrollHeight - box.clientHeight - box.scrollTop;
    const pinned = latest && gap <= 24;
    if (follow.current !== pinned) {
      follow.current = pinned;
      setAway(!pinned);
      setOffset(pinned ? null : start);
    }
    if (pinned) return;
    // Shift before reaching an edge, keeping a shared DOM row at the same
    // screen position even for multiline bubbles and rapid direction changes.
    const next = box.scrollTop < 260 && start > 0 ? Math.max(0, start - page)
      : gap < 260 && !latest ? Math.min(tail, start + page) : start;
    if (next === start) return;
    const node = box.children.item(Math.max(0, next - start)) as HTMLElement | null;
    if (!node) return;
    anchor.current = {node, top:node.offsetTop};
    setOffset(next);
  }

  return <div className={styles.feed}>
    <div className={styles.story} ref={story} role="region" aria-label={`Conversation with ${name}`}
      tabIndex={0} onScroll={scroll}>
      <PreviousTurns history={history} start={start} end={end}/>
      {latest && <div ref={live} aria-live="polite">{children}</div>}
    </div>
    {away && <button type="button" className={styles.latest} aria-label="Jump to latest message" onClick={jump}>
      <ArrowDown size={18} aria-hidden="true"/>
    </button>}
  </div>;
}

"use client";

import { memo, useRef, useState, type PointerEvent } from "react";
import dynamic from "next/dynamic";
import { GripHorizontal } from "lucide-react";
import type { PublicWildzProfile } from "./public-profile";

// Expose the preview's chunks and sized canvas shell in the public document.
// Fiber creates its actual WebGL renderer only when the canvas mounts.
const Preview = dynamic(() => import("../wardrobe/StudioPreview").then(module => module.StudioPreview), { loading: () => null });

type Props = { explorer: NonNullable<PublicWildzProfile["explorer"]>; username: string };
const emptyLook = {};

// Keep the camera angle and placement across profile refreshes. Only the small
// public explorer projection can change the model, never the card collection.
export const ProfileExplorer = memo(function ProfileExplorer({ explorer, username }: Props) {
  const [left, setLeft] = useState(false);
  const drag = useRef<{ id: number; x: number; travel: number; offset: number } | null>(null);
  const release = (event: PointerEvent<HTMLButtonElement>, drop: boolean) => {
    const held = drag.current;
    if (held?.id !== event.pointerId) return;
    drag.current = null;
    const stage = event.currentTarget.parentElement!;
    stage.style.removeProperty("transform");
    if (drop) setLeft(held.offset < held.travel / 2);
  };
  return <div className="wildz-profile-explorer" data-side={left ? "left" : "right"}>
    <div className="wildz-profile-model">
      <Preview profile character={explorer} look={explorer.look ?? emptyLook} focus="outfit" identityKey={username.replace(/^@/, "")} />
    </div>
    <button type="button" aria-label="Move explorer to the other side" title="Drag to move · Turn the explorer above"
      onClick={event => { if (!event.detail) setLeft(side => !side); }}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return;
        const stage = event.currentTarget.parentElement!;
        const travel = stage.parentElement!.querySelector<HTMLElement>(".wildz-profile-stats")!.offsetWidth - stage.offsetWidth;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { id:event.pointerId, x:event.clientX, travel, offset:left ? 0 : travel };
      }}
      onPointerMove={event => {
        const held = drag.current;
        if (held?.id !== event.pointerId) return;
        const start = left ? 0 : held.travel;
        held.offset = Math.max(0, Math.min(held.travel, start + event.clientX - held.x));
        event.currentTarget.parentElement!.style.transform = `translateX(${held.offset - start}px)`;
      }}
      onPointerUp={event => release(event, true)}
      onLostPointerCapture={event => release(event, false)}
    ><GripHorizontal aria-hidden size={18}/></button>
  </div>;
}, (a, b) => a.username === b.username && a.explorer.digest === b.explorer.digest
  && JSON.stringify(a.explorer) === JSON.stringify(b.explorer));

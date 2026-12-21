"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState, type ComponentProps } from "react";
import type { WildzMarketOwnedCard } from "../../lib/receiz/wildz-market-collection";
import type { PortableCardAsset } from "../play/portable-card";
import { WildsCard } from "../play/WildsCard";
import { DeferredProfileCardPreview } from "./DeferredProfileCardPreview";

type Source = {
  card: WildzMarketOwnedCard;
  readCard(card: WildzMarketOwnedCard, signal?: AbortSignal): Promise<PortableCardAsset>;
  full?: boolean;
};

// The badge, chart and flip already share this exact read. Recover only a
// failed image, releasing offscreen dossiers with the existing preview window.
function VerifiedFront({ card, readCard, full }: Source) {
  const [held, setHeld] = useState<PortableCardAsset>();
  const source = useRef(card);
  const asset = card.asset ?? held;
  useEffect(() => {
    if (asset) return;
    const controller = new AbortController();
    void readCard(source.current, controller.signal).then(setHeld).catch(() => undefined);
    return () => controller.abort();
  }, [asset, readCard]);
  return asset ? <WildsCard asset={asset} compact={!full} interactive={false} /> : null;
}

// Callers key this by exact revision. A changed card gets a fresh image.
export function ProfileCardFront({ card, readCard, full, active, ...image }: Source & {active: boolean} & ComponentProps<typeof Image>) {
  const [status, setStatus] = useState<"pending" | "ready" | "failed">("pending");
  // A source can arrive while the image service is still responding. Never
  // remove a painted image or wait for a timeout to use an available card.
  const mounted = useCallback((node: HTMLImageElement | null) => {
    if (node?.complete) setStatus(node.naturalWidth ? "ready" : "failed");
  }, []);
  if (status === "ready" || (status === "pending" && !card.asset)) {
    return <Image {...image} alt={image.alt} ref={mounted}
      onLoad={() => setStatus("ready")} onErrorCapture={() => setStatus("failed")} />;
  }
  const front = <VerifiedFront card={card} readCard={readCard} full={full} />;
  return full ? front : <DeferredProfileCardPreview eager={image.loading === "eager"} active={active}>{front}</DeferredProfileCardPreview>;
}

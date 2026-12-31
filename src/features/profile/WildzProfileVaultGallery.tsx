"use client";

import { openHeldProfileCards } from "./held-profile-explorer";
import { ProfileCardFront } from "./ProfileCardFront";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PortableCardAsset } from "@/features/play/portable-card";
import { WildsCard } from "@/features/play/WildsCard";
import type { WildzMarketOwnedCard } from "@/lib/receiz/wildz-market-collection";
import type { WildzMarketServiceV128 } from "../market/wildz-market-service-v128";
import { watchValuePulses } from "../market/visible-value-pulses";
import { millisecondsUntilNextKaiPulse } from "../play/kai-klok-moment";
import { CardValue } from "../market/WildzMarketCardValue";
import { createWildzMarketValueBrowserPortV129 } from "../market/wildz-market-value-browser-v129";
import { wildzMarketValueBadge, type WildzMarketValueRead } from "../market/wildz-market-value";
import { DeferredProfileCardPreview } from "./DeferredProfileCardPreview";
import { WildzProfileMarketCard } from "./WildzProfileMarketCard";
import type { PublicWildzCard } from "./public-profile";
import type { WildzProfilePageSeed } from "./profile-page-seed";
import { ownerProfileVaultAssets, parseProfileVaultPublicAsset, profileVaultCardImageUrl } from "./profile-vault-card";
import { readWildzProfileVaultPacketAsync } from "./profile-vault-packet";
import { WILDZ_PROFILE_INITIAL_CARDS } from "./profile-viewport";
import { useProfileCardWindow } from "./use-profile-card-window";
import { calculateWildzMarketLocalSummaryV129 } from "../market/wildz-market-value-local-v129";
import { displayWildzKai, watchWildzKai } from "../../lib/receiz/wildz-kai";

type DisplayValue = Pick<WildzMarketOwnedCard, "value" | "valueUnavailable"> & { digest: string };
const summary = (digest: string, result: WildzMarketValueRead): DisplayValue => ({ digest, ...(result.status === "ready"
  ? { value: wildzMarketValueBadge(result.value) } : { valueUnavailable: result.message }) });
const exactValue = (card: Pick<PublicWildzCard, "id" | "proofDigest">, value?: WildzMarketValueRead) => value?.status === "ready" && value.value.assetId === card.id && value.value.proofDigest === card.proofDigest ? value : undefined;
const closedValue = (): Promise<WildzMarketValueRead> => Promise.resolve({ status: "unavailable", message: "Open the profile to refresh this value." });

const CARD_BATCH = 12;

export type BattleCardReader = {
  held: (id: string) => PortableCardAsset | undefined;
  read: (id: string) => Promise<PortableCardAsset | null>;
};

export const WildzProfileVaultGallery = memo(function WildzProfileVaultGallery({ cards, battleReader, ownerAssets, profileHandle, active = true, initialSeed, marketService = null }: {
  cards: readonly PublicWildzCard[];
  battleReader?: { current: BattleCardReader | null };
  profileHandle?: string;
  ownerAssets?: readonly PortableCardAsset[];
  active?: boolean;
  initialSeed?: WildzProfilePageSeed;
  marketService?: WildzMarketServiceV128 | null;
}) {
  const galleryRef = useRef<HTMLElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const warmPrices = useRef<((id: string) => Promise<void>) | null>(null);
  const badgeObserver = useRef<{ observer: IntersectionObserver; release(id: string): void } | null>(null);
  const [limit, setLimit] = useState(CARD_BATCH);
  // Keep every prepared badge in the document. For a reference-only Vault
  // mount the same window as the owner sheet instead of hydrating hundreds
  // of empty tiles. Deep links still resolve against the whole collection.
  const windowPublic = useMemo(() => !ownerAssets && cards.length > CARD_BATCH &&
    !cards.some((card, i) => i >= CARD_BATCH && (initialSeed?.summaries?.[card.id] || initialSeed?.values[card.id])),
  [cards, initialSeed, ownerAssets]);
  const batch = windowPublic || Boolean(ownerAssets && typeof IntersectionObserver !== "undefined");
  // Two rows give the owner sheet its real row pitch. The measured window
  // takes over on resize. Public pages and non-windowed lists keep their batch.
  const openingCount = ownerAssets && batch && cards.length > 24 && typeof ResizeObserver !== "undefined" ? 4 : CARD_BATCH;
  const originRef = useRef<HTMLElement | null>(null);
  const scrollRef = useRef<{ node: HTMLElement; top: number }[]>([]);
  const ownerAssetsById = useMemo(() => ownerProfileVaultAssets(cards, ownerAssets ?? []), [cards, ownerAssets]);
  const seedAssets = useMemo(() => ownerProfileVaultAssets(cards, initialSeed?.cards ?? []), [cards, initialSeed]);
  const collection = useMemo(() => new Map(cards.map(card => [card.id, {
    assetId: card.id, title: card.name, proofDigest: card.proofDigest, ownerHandle: profileHandle ?? "",
    claimKaiUPulse: null, claimHead: null, asset: ownerAssetsById.get(card.id) ?? seedAssets.get(card.id)
  } satisfies WildzMarketOwnedCard])), [cards, ownerAssetsById, seedAssets, profileHandle]);
  const currentCollection = useRef(collection); currentCollection.current = collection;
  const artworkById = useMemo(() => {
    const images = new Map<string, { digest: string; src: string }>();
    if (initialSeed) for (const card of initialSeed.profile.vault) {
      const src = initialSeed.artwork[card.id];
      if (src) images.set(card.id, { digest: card.proofDigest, src });
    }
    return images;
  }, [initialSeed]);
  const artworkFor = (card: PublicWildzCard) => {
    const image = artworkById.get(card.id);
    return image?.digest === card.proofDigest ? image.src : undefined;
  };
  const initialValues = useMemo(() => {
    const at = displayWildzKai()?.uPulse.toString();
    const first = batch ? cards.slice(0, openingCount) : cards;
    return new Map(first.flatMap(card => {
      const projection = exactValue(card, initialSeed?.values[card.id]);
      if (projection) return [[card.id, summary(card.proofDigest, projection)] as const];
      const carried = initialSeed?.summaries?.[card.id];
      const asset = active ? collection.get(card.id)?.asset : undefined;
      const value = carried?.assetId === card.id && carried.proofDigest === card.proofDigest ? carried : asset && at ? calculateWildzMarketLocalSummaryV129(asset, { valuationKaiUPulse: at }) : null;
      return value ? [[card.id, { digest: card.proofDigest, value }] as const] : [];
    }));
  }, [active, batch, cards, collection, initialSeed, openingCount]);
  const [delivery, setDelivery] = useState<{source: WildzProfilePageSeed; assets: Map<string, PortableCardAsset>}>();
  const recovered = useRef(new Map<string, PortableCardAsset>());
  const projections = useRef(new Map<string, WildzMarketValueRead>());
  const assetReaderRef = useRef<((id: string) => Promise<PortableCardAsset | null>) | null>(null);
  const readPreparedCard = useCallback(async (card: WildzMarketOwnedCard, signal?: AbortSignal) => {
    const asset = card.asset ?? recovered.current.get(`${card.assetId}:${card.proofDigest}`) ?? await assetReaderRef.current?.(card.assetId);
    if (signal?.aborted) throw new DOMException("Card reading was cancelled.", "AbortError");
    if (!asset || asset.id !== card.assetId || asset.proof.digest !== card.proofDigest) throw Error("This exact profile card could not be loaded.");
    return asset;
  }, []);
  const readerRef = useRef<{ readValue(assetId: string, details?: boolean): Promise<WildzMarketValueRead> } | null>(null);
  const reader = useMemo(() => ({ readValue: (id: string) => readerRef.current?.readValue(id) ?? closedValue(), readDetails: (id: string) => readerRef.current?.readValue(id, true) ?? closedValue() }), []);
  const [values, setValues] = useState<ReadonlyMap<string, DisplayValue>>(() => !initialSeed ? new Map() : new Map(cards.flatMap(card => {
    const value = exactValue(card, initialSeed?.values[card.id]);
    return value ? [[card.id, summary(card.proofDigest, value)] as const] : [];
  })));
  const [selected, setSelected] = useState<{ id: string; digest: string; chart: boolean } | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const selectedEntry = selected ? cards.find(card => card.id === selected.id && card.proofDigest === selected.digest) : undefined;
  const showingDetail = active && detailOpen && Boolean(selectedEntry);
  const { grid, range } = useProfileCardWindow(cards.length, active && batch && !!ownerAssets, showingDetail);
  const first = range?.first, end = range?.end;
  useEffect(() => {
    if (first === undefined || end === undefined) return;
    // Keep recent badges for the return swipe without copying every value
    // ever visited on every pulse. Never trim a public page's carried seed.
    setValues(previous => {
      if (previous.size <= 48) return previous;
      const retained = new Map<string, DisplayValue>();
      for (const { id } of cards.slice(first, end)) {
        const value = previous.get(id);
        if (value) retained.set(id, value);
      }
      return retained;
    });
  }, [cards, first, end]);
  const batchLimit = openingCount < CARD_BATCH && limit === CARD_BATCH ? openingCount : limit;
  // Price the same bounded, overscanned window that is about to paint.
  // Keep the last window to avoid verifying overlapping rows twice. The
  // normal pulse reader still owns refreshes while a tile is mounted.
  const lastWindow = useRef(new Map<string, DisplayValue & {until: number}>());
  const windowPrices = useMemo(() => {
    const next = new Map<string, DisplayValue & {until: number}>();
    if (!active || !batch || !ownerAssets) return next;
    const start = first ?? openingCount;
    const stop = end ?? batchLimit;
    const at = displayWildzKai()?.uPulse.toString();
    if (!at) return next;
    const now = Date.now(), until = now + millisecondsUntilNextKaiPulse();
    for (const card of cards.slice(start,stop)) {
      if (initialValues.has(card.id)) continue;
      const asset = collection.get(card.id)?.asset;
      if (!asset) continue;
      const previous = lastWindow.current.get(card.id);
      if (previous?.digest === card.proofDigest && previous.until > now && previous.value
          && BigInt(previous.value.valuationKaiUPulse) / 1_000_000n === BigInt(at) / 1_000_000n) {
        next.set(card.id,previous);
        continue;
      }
      const value = calculateWildzMarketLocalSummaryV129(asset,{valuationKaiUPulse:at});
      if (value?.assetId === card.id && value.proofDigest === card.proofDigest)
        next.set(card.id,{digest:card.proofDigest, value, until});
    }
    return next;
  }, [active, batch, ownerAssets, first, end, batchLimit, openingCount, cards, collection, initialValues]);
  // Closing and measuring both produce an empty range. Keep the last
  // bounded row window across those passes without extending its expiry.
  useEffect(() => {
    if (!ownerAssets) lastWindow.current = new Map();
    else if (active && windowPrices.size) lastWindow.current = windowPrices;
  }, [active, ownerAssets, windowPrices]);
  const hasMore = !range && batch && batchLimit < cards.length;
  useEffect(() => {
    // Only closing the sheet ends the browsing session. Card detail and
    // chart returns keep the exact scroll position within the open gallery.
    if (!active) {
      originRef.current = null;
      scrollRef.current = [];
      if (batch && limit > CARD_BATCH) setLimit(CARD_BATCH);
      return;
    }
    if (showingDetail || !hasMore || !moreRef.current || typeof IntersectionObserver === "undefined") return;
    let disposed = false;
    const observer = new IntersectionObserver(entries => {
      if (!disposed && entries.some(entry => entry.isIntersecting)) {
        observer.disconnect();
        setLimit(limit + CARD_BATCH);
      }
    }, { rootMargin: "900px" });
    observer.observe(moreRef.current);
    return () => { disposed = true; observer.disconnect(); };
  }, [active, batch, hasMore, limit, showingDetail]);
  const observeTile = useCallback((tile: HTMLElement | null) => {
    if (!tile) return;
    const badge = tile.querySelector<HTMLElement>("[data-market-value-asset]");
    if (!badge) return;
    badgeObserver.current?.observer.observe(badge);
    return () => {
      // The observer may have been replaced since this tile mounted.
      badgeObserver.current?.observer.unobserve(badge);
      if (badge.dataset.marketValueAsset) badgeObserver.current?.release(badge.dataset.marketValueAsset);
    };
  }, []);
  const restoreProfile = useCallback(() => {
    setDetailOpen(false);
    const restore = () => {
      for (const { node, top } of scrollRef.current) node.scrollTop = top;
      if (originRef.current?.isConnected) originRef.current.focus({ preventScroll: true });
    };
    if (window.requestAnimationFrame) window.requestAnimationFrame(restore); else restore();
  }, []);
  const backToProfile = useCallback(() => {
    if (window.history?.state?.wildzProfileCard?.profile === profileHandle) window.history.back();
    else {
      if (window.history?.replaceState && new URLSearchParams(window.location.hash?.slice(1) ?? "").has("market-card")) {
        const url = new URL(window.location.href); url.hash = "";
        window.history.replaceState(window.history.state, "", url);
      }
      restoreProfile();
    }
  }, [profileHandle, restoreProfile]);
  const openCard = (card: PublicWildzCard, chart: boolean, origin?: HTMLElement) => {
    originRef.current = origin ?? (typeof HTMLElement !== "undefined" && document.activeElement instanceof HTMLElement ? document.activeElement : null);
    scrollRef.current = [galleryRef.current?.closest<HTMLElement>(".wildz-profile-sheet"), galleryRef.current?.closest<HTMLElement>(".wildz-public-profile-page")]
      .flatMap(node => node ? [{ node, top: node.scrollTop }] : []);
    const selection = { id: card.id, digest: card.proofDigest, chart };
    setSelected(selection); setDetailOpen(true);
    if (window.history?.pushState) {
      const url = new URL(window.location.href); url.hash = `market-card=${encodeURIComponent(card.id)}`;
      window.history.pushState({ ...window.history.state, wildzProfileCard: { profile: profileHandle, ...selection } }, "", url);
    }
  };
  useEffect(() => {
    if (!active) { setDetailOpen(false); return; }
    const pop = () => {
      const entry = window.history?.state?.wildzProfileCard;
      if (entry?.profile === profileHandle && currentCollection.current.get(entry.id)?.proofDigest === entry.digest) {
        setSelected({ id: entry.id, digest: entry.digest, chart: entry.chart }); setDetailOpen(true);
      } else restoreProfile();
    };
    const hash = new URLSearchParams(window.location.hash?.slice(1) ?? "");
    const id = hash.get("market-card"), carried = id ? currentCollection.current.get(id) : undefined;
    if (carried) { setSelected({ id: carried.assetId, digest: carried.proofDigest, chart: hash.has("chart") }); setDetailOpen(true); }
    window.addEventListener?.("popstate", pop);
    return () => window.removeEventListener?.("popstate", pop);
  }, [active, profileHandle, restoreProfile]);

  useEffect(() => {
    if (!active || !galleryRef.current || !collection.size) return;
    const controller = new AbortController();
    const visible = new Set<string>(), pending = new Set<string>();
    const pendingAssets = new Map<string, Promise<PortableCardAsset | null>>();
    let localReader: ReturnType<typeof openHeldProfileCards> | undefined;
    // One complete server-admitted public delivery supplies every later local
    // calculation and flip, including cards outside the first viewport.
    const carriedCards = initialSeed?.vaultPacket
      ? readWildzProfileVaultPacketAsync(initialSeed.vaultPacket).then(value => Array.isArray(value) ? ownerProfileVaultAssets(cards, value) : new Map<string, PortableCardAsset>()).catch(() => new Map<string, PortableCardAsset>())
      : null;
    if (initialSeed && carriedCards) void carriedCards.then(assets => {
      if (assets.size && !controller.signal.aborted) setDelivery({ source: initialSeed, assets });
    });
    const recoverAsset = async (assetId: string) => {
      const card = collection.get(assetId);
      if (!card) return null;
      if (card.asset) return card.asset;
      const key = `${assetId}:${card.proofDigest}`, cached = recovered.current.get(key);
      if (cached) { recovered.current.delete(key); recovered.current.set(key, cached); return cached; }
      const carried = (await carriedCards)?.get(assetId);
      if (controller.signal.aborted) return null;
      if (carried) return carried;
      const path = `/api/cards/${encodeURIComponent(assetId)}`;
      const options = { cache: "no-store", credentials: "omit", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]) } as const;
      const expected = { id: assetId, name: card.title, proofDigest: card.proofDigest, visibility: "public" as const };
      const revision = `digest=${encodeURIComponent(card.proofDigest)}`;
      const request = async (url: string) => {
        const response = await fetch(url, options);
        return response.ok ? parseProfileVaultPublicAsset(expected, await response.json()) : null;
      };
      // A missing first-row preview means the server already tried the
      // collector URL. Go directly to the same public SDK source on recovery.
      const source = async () => {
        if (!profileHandle || options.signal.aborted) return null;
        const { recoverPublishedProfileCard } = await import("../../lib/receiz/wildz-public-card-reader");
        const exact = await recoverPublishedProfileCard(assetId, profileHandle, options.signal);
        return exact?.asset.proof.digest === card.proofDigest && exact.asset.manifest.name === card.title ? exact.asset : null;
      };
      // A signed index can arrive before the separate card publication.
      // On the keeper's own device the exact held proof is already usable.
      // Never put it in the public seed or run a second publisher here.
      let asset: PortableCardAsset | null = null;
      if (profileHandle && !ownerAssets && typeof indexedDB !== "undefined") {
        localReader ??= openHeldProfileCards(profileHandle).catch(() => null);
        const read = await localReader;
        if (read && !controller.signal.aborted) asset = await read(assetId, card.title, card.proofDigest).catch(() => null);
        if (controller.signal.aborted) return null;
      }
      const missingPreview = initialSeed && !initialSeed.artwork[assetId] &&
        initialSeed.profile.vault.slice(0, WILDZ_PROFILE_INITIAL_CARDS).some(row => row.id === assetId && row.proofDigest === card.proofDigest);
      if (!asset && missingPreview) asset = await source().catch(() => null);
      if (!asset && profileHandle && !options.signal.aborted) {
        asset = await request(`${path}?profile=${encodeURIComponent(profileHandle)}&${revision}&view=profile`).catch(() => null);
        if (!asset && !missingPreview) asset = await source().catch(() => null);
      }
      if (!asset && !options.signal.aborted) asset = await request(`${path}?${revision}`).catch(() => null);
      if (!asset || controller.signal.aborted) return null;
      recovered.current.set(key, asset);
      while (recovered.current.size > 48) recovered.current.delete(recovered.current.keys().next().value!);
      return asset;
    };
    const readAsset = (assetId: string): Promise<PortableCardAsset | null> => {
      const pending = pendingAssets.get(assetId);
      if (pending) return pending;
      const operation = recoverAsset(assetId).finally(() => pendingAssets.delete(assetId));
      pendingAssets.set(assetId, operation);
      return operation;
    };
    assetReaderRef.current = readAsset;
    if (battleReader) battleReader.current = {
      held: id => {
        const card = collection.get(id);
        return card?.asset ?? recovered.current.get(`${id}:${card?.proofDigest}`);
      },
      read: readAsset
    };
    const port = createWildzMarketValueBrowserPortV129({ card: readAsset, artwork: false });
    const nextPulse = Date.now() + millisecondsUntilNextKaiPulse();
    const preparedUntil = new Map<string, number>(initialSeed ? cards.filter(card => exactValue(card, initialSeed.values[card.id])).map(card => [card.id, nextPulse]) : []);
    const badgeUntil = new Map([...initialValues.keys()].map(id => [id, nextPulse]));
    const valueReader = { async readValue(assetId: string, details = false) {
      const entry = collection.get(assetId);
      const held = entry ? projections.current.get(`${assetId}:${entry.proofDigest}`) ?? exactValue({ id: assetId, proofDigest: entry.proofDigest }, initialSeed?.values[assetId]) : undefined;
      if (held?.status === "ready" && (preparedUntil.get(assetId) ?? 0) > Date.now() && (!details || !held.value.detailsDeferred)) return held;
      const result = await port.read(assetId), card = collection.get(assetId);
      if (controller.signal.aborted || !card) return result;
      if (result.status === "ready" && (result.value.assetId !== assetId || result.value.proofDigest !== card.proofDigest)) return result;
      // Only successful reads can seed the chart. Passing each transient
      // failure back as a new initialValue restarts its refresh effect.
      badgeUntil.set(assetId, Date.now() + millisecondsUntilNextKaiPulse());
      if (result.status === "ready") {
        projections.current.set(`${assetId}:${card.proofDigest}`, { status: "ready", value: result.value });
        preparedUntil.set(assetId, badgeUntil.get(assetId)!);
        while (projections.current.size > 48) projections.current.delete(projections.current.keys().next().value!);
      } else if (held) return held;
      setValues(previous => {
        const last = previous.get(assetId);
        if (result.status !== "ready" && (initialValues.get(assetId)?.value ||
            (last?.digest === card.proofDigest && (last.value || last.valueUnavailable === result.message)))) return previous;
        return new Map(previous).set(assetId, summary(card.proofDigest, result));
      });
      return result;
    } };
    readerRef.current = valueReader;
    const refresh = async (assetId: string) => {
      if (controller.signal.aborted || pending.has(assetId) || document.visibilityState === "hidden" || (badgeUntil.get(assetId) ?? 0) > Date.now()) return;
      const priced = lastWindow.current.get(assetId);
      if (priced && priced.digest === collection.get(assetId)?.proofDigest && priced.until > Date.now()) return;
      pending.add(assetId);
      try {
        // Refresh a held badge with its small local calculation. Charts and
        // audit replays are read separately when the user opens those views.
        const entry = collection.get(assetId);
        const asset = entry?.asset ?? recovered.current.get(`${assetId}:${entry?.proofDigest}`) ?? (await carriedCards)?.get(assetId);
        const at = displayWildzKai()?.uPulse.toString();
        const value = asset && at ? calculateWildzMarketLocalSummaryV129(asset, { valuationKaiUPulse: at }) : null;
        if (controller.signal.aborted) return;
        if (entry && value?.assetId === assetId && value.proofDigest === entry.proofDigest) {
          badgeUntil.set(assetId, Date.now() + millisecondsUntilNextKaiPulse());
          setValues(previous => new Map(previous).set(assetId, { digest: entry.proofDigest, value }));
        } else await valueReader.readValue(assetId);
      } finally { pending.delete(assetId); }
    };
    warmPrices.current = refresh;
    const refreshVisible = () => { for (const assetId of visible) void refresh(assetId); };
    const stopKai = watchWildzKai(refreshVisible, refreshVisible);
    controller.signal.addEventListener("abort", stopKai, { once: true });
    const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(entries => {
      for (const entry of entries) {
        const assetId = (entry.target as HTMLElement).dataset.marketValueAsset;
        if (!assetId || controller.signal.aborted || entry.target.isConnected === false) continue;
        if (entry.isIntersecting) { visible.add(assetId); void refresh(assetId); } else visible.delete(assetId);
      }
    }, {
      // The sheet clips the viewport's margin. Warm prices against its
      // own edges so a partially visible card already has its badge.
      root: ownerAssets ? galleryRef.current.closest(".wildz-profile-sheet") : null,
      rootMargin: ownerAssets ? "1200px" : "2200px"
    });
    badgeObserver.current = observer ? { observer, release(id) {
      visible.delete(id);
      if (ownerAssets) { badgeUntil.delete(id); preparedUntil.delete(id); }
    } } : null;
    for (const badge of galleryRef.current.querySelectorAll<HTMLElement>("[data-market-value-asset]")) {
      if (observer) observer.observe(badge); else if (badge.dataset.marketValueAsset) visible.add(badge.dataset.marketValueAsset);
    }
    if (!observer) refreshVisible();
    const stop = watchValuePulses(refreshVisible);
    return () => {
      warmPrices.current = null;
      badgeObserver.current = null;
      controller.abort(); observer?.disconnect(); stop();
      if (readerRef.current === valueReader) readerRef.current = null;
      if (battleReader?.current?.read === readAsset) battleReader.current = null;
      if (assetReaderRef.current === readAsset) assetReaderRef.current = null;
      port.dispose?.();
    };
  }, [active, batch, collection, profileHandle, cards, initialSeed, initialValues, ownerAssets, battleReader]);

  // Public indexes without a complete carried packet mount twelve at a
  // time. Start the next batch before its DOM exists, sharing the same
  // pending reads, verification, recovery and abort path as visible prices.
  useEffect(() => {
    const refresh = warmPrices.current;
    if (!refresh || !active || !windowPublic || showingDetail || !hasMore) return;
    let index = batchLimit, cancelled = false;
    const stop = Math.min(cards.length, index + CARD_BATCH);
    async function ahead(read: (id: string) => Promise<void>) {
      while (!cancelled && index < stop) {
        const card = cards[index++];
        await read(card.id);
      }
    }
    for (let i=0; i<3; i++) void ahead(refresh);
    return () => { cancelled = true; };
  }, [active, cards, batchLimit, hasMore, showingDetail, windowPublic, initialSeed, profileHandle, collection, battleReader]);

  const displayCard = (card: PublicWildzCard): WildzMarketOwnedCard => {
    const retained = values.get(card.id);
    const matching = retained?.digest === card.proofDigest ? retained : undefined;
    const read = matching?.value ? matching : initialValues.get(card.id) ?? windowPrices.get(card.id) ?? matching;
    const carried = delivery && delivery.source === initialSeed ? delivery.assets.get(card.id) : undefined;
    const asset = collection.get(card.id)?.asset ?? recovered.current.get(`${card.id}:${card.proofDigest}`)
      ?? (carried?.proof.digest === card.proofDigest && carried.manifest.name === card.name ? carried : undefined);
    return { ...collection.get(card.id)!, ...(asset ? { asset } : {}), ...(read?.digest === card.proofDigest ? { value: read.value, valueUnavailable: read.valueUnavailable } : {}) };
  };
  const renderTiles = (cards: readonly PublicWildzCard[]) => cards.map((card, index) =>
    renderTile(card, (range?.first ?? 0) + index));
  const renderTile = (card: PublicWildzCard, index: number) => {
        const artwork = artworkFor(card), entry = displayCard(card);
        const key = `${card.id}:${card.proofDigest}`;
        const localAsset = ownerAssetsById.get(card.id);
        // Revisions of the same creature carry new inline artwork. Preloading
        // those URLs pins every old SVG in the document head until navigation.
        const eager = index < WILDZ_PROFILE_INITIAL_CARDS;
        return <article ref={observeTile} className="wildz-profile-card-entry" key={card.id} aria-posinset={index + 1} aria-setsize={cards.length}>
          <CardValue card={entry} href={`#market-card=${encodeURIComponent(card.id)}&chart`} onChart={origin => openCard(card, true, origin)} />
          <a href={`#market-card=${encodeURIComponent(card.id)}`} aria-label={`Open ${card.name} market card`} className="wildz-profile-card-tile" onClick={event => { event.preventDefault(); openCard(card, false, event.currentTarget); }}>
            {localAsset && !artwork
              ? <DeferredProfileCardPreview key={key} active={active} eager={index < 2}><WildsCard asset={localAsset} compact interactive={false} /></DeferredProfileCardPreview>
              : <ProfileCardFront key={key} card={entry} readCard={readPreparedCard} active={active} alt={`${card.name} card front`} height={700} loading={eager ? "eager" : "lazy"} priority={eager && !artwork?.startsWith("data:")} src={artwork ?? profileVaultCardImageUrl(card.id, profileHandle)} unoptimized width={500} />}
            <span><strong>{card.name}</strong><small>{card.status ?? "verified"}</small></span>
          </a>
        </article>;
  };
  return <section ref={galleryRef} className="wildz-profile-vault-gallery" data-profile-ready={ready || undefined} aria-label="Companion cards">
    <header className="wildz-profile-vault-heading" hidden={showingDetail}><span>Companion Vault</span><strong>{cards.length} verified card{cards.length === 1 ? "" : "s"}</strong></header>
    <div ref={grid} className="wildz-profile-card-grid" hidden={showingDetail} inert={showingDetail ? true : undefined}
      style={range ? { paddingBlockStart: range.before, paddingBlockEnd: range.after, overflowAnchor: "none" } : undefined}>
      {renderTiles(range ? cards.slice(range.first, range.end) : batch ? cards.slice(0, active ? batchLimit : openingCount) : cards)}
      {hasMore && <button ref={moreRef} type="button" className="wildz-profile-more" onClick={() => setLimit(limit + CARD_BATCH)}>More companions</button>}
    </div>
    {!cards.length ? <p className="wildz-sheet-empty">No companion cards yet.</p> : null}
    {selectedEntry ? <WildzProfileMarketCard key={`${selectedEntry.id}:${selectedEntry.proofDigest}`} card={displayCard(selectedEntry)} active={showingDetail} artwork={artworkFor(selectedEntry)} focusChart={selected?.chart ?? false} onBack={backToProfile} profileHandle={profileHandle} service={marketService} valueReader={reader} readCard={readPreparedCard} initialValue={projections.current.get(`${selectedEntry.id}:${selectedEntry.proofDigest}`) ?? exactValue(selectedEntry, initialSeed?.values[selectedEntry.id])} /> : null}
  </section>;
});

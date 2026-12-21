"use client";

import { defaultIdentityRepository, defaultContinuityDatabase } from "../../lib/receiz/wildz-active-identity";
import { readWildzOwnerPublishedOwnershipClaims } from "../../lib/receiz/wildz-published-ownership";
import { sameWildzPlayerCoordinate } from "../../lib/receiz/wildz-player-coordinate";
import { publishWildzCardWithIdentityProof } from "../../lib/receiz/wildz-card-identity-publication";
import type { WildzCrewCustody } from "../../lib/receiz/wildz-artifact-codec";
import { useEffect, useRef } from "react";
import { wildzGameplayBackground } from "../../lib/performance/wildz-gameplay-background";
import { requireGloballyAvailablePublicWildsCard } from "./public-card-registry";
import { verifyAnyWildsCard, type PortableCardAsset } from "./portable-card";
import { isLivingCardAsset } from "./living-card-types";
import {
  wildzVaultAdmissionCarriesProofObject,
  type WildzAdmittedVaultProofObjects
} from "../../lib/receiz/wildz-vault-card-admission";

const RETRY_AFTER_MS = 30_000;

export function publicCardPublicationCandidates(
  assets: readonly PortableCardAsset[],
  pendingAssetIds: ReadonlySet<string>,
  admittedPins: ReadonlySet<string>
) {
  return assets.filter((asset) =>
    pendingAssetIds.has(asset.id)
    && !admittedPins.has(`${asset.id}:${asset.proof.digest}`));
}

export function publicCardPublicationQueue(
  assets: readonly PortableCardAsset[],
  publishedPins: ReadonlySet<string>
) {
  return assets
    .filter((asset) => {
      try {
        return !publishedPins.has(`${asset.id}:${asset.proof.digest}`) && verifyAnyWildsCard(asset).ok;
      } catch {
        return false;
      }
    })
    .sort((left, right) => left.id.localeCompare(right.id) || left.proof.digest.localeCompare(right.proof.digest));
}

const yieldToBrowser = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export async function publicCardPublicationQueueCooperatively(
  assets: readonly PortableCardAsset[],
  publishedPins: ReadonlySet<string>,
  options: {
    batchSize?: number;
    yieldControl?: () => Promise<void>;
    proofObjects?: WildzAdmittedVaultProofObjects;
    verifyCard?: (asset: PortableCardAsset) => boolean;
  } = {}
) {
  const batchSize = Math.max(1, Math.floor(options.batchSize ?? 1));
  const yieldControl = options.yieldControl ?? yieldToBrowser;
  const verifyCard = options.verifyCard ?? ((asset: PortableCardAsset) => verifyAnyWildsCard(asset).ok);
  const candidates = [...assets].sort((left, right) =>
    left.id.localeCompare(right.id) || left.proof.digest.localeCompare(right.proof.digest));
  const waiting: PortableCardAsset[] = [];
  let verified = 0;
  for (let index = 0; index < candidates.length; index += 1) {
    const asset = candidates[index]!;
    try {
      if (!publishedPins.has(`${asset.id}:${asset.proof.digest}`)) {
        const admitted = wildzVaultAdmissionCarriesProofObject(options.proofObjects, asset);
        if (!admitted) verified++;
        if (admitted || verifyCard(asset)) waiting.push(asset);
      }
    } catch {
      // Invalid cards never enter the public projection.
    }
    if (verified >= batchSize && index + 1 < candidates.length) {
      verified = 0;
      await yieldControl();
    }
  }
  return waiting;
}

export async function ownerCardPublicationOptions(
  asset: PortableCardAsset, profileHandle?: string, custody?: WildzCrewCustody | null,
  proofObjects?: WildzAdmittedVaultProofObjects
) {
  const session = await defaultIdentityRepository.active();
  if (!session || !sameWildzPlayerCoordinate(session.actorId, profileHandle ?? session.actorId)) {
    throw new Error("wildz_card_identity_seal_required");
  }
  const ownershipClaims = await readWildzOwnerPublishedOwnershipClaims(defaultContinuityDatabase, session, [asset], custody);
  return {
    ownershipClaims, proofObjects, profileHandle,
    publishWithIdentityProof: (card: PortableCardAsset, signal?: AbortSignal) =>
      publishWildzCardWithIdentityProof(card, { signal, custody, ownershipClaims, profileHandle })
  };
}

// A cold reopen has no prior digest map. Give the most recently active
// companions an early read even if they were caught long ago. Kai orders
// work only. The exact verified revision still decides publication.
export function recentlyActivePublicCards(assets: readonly PortableCardAsset[]) {
  const recent: { id: string; pulse: number }[] = [];
  for (const asset of assets) {
    if (!isLivingCardAsset(asset)) continue;
    const pulse = asset.manifest.history?.events?.at(-1)?.kai?.uPulse;
    if (pulse === undefined || !Number.isSafeInteger(pulse)) continue;
    const index = recent.findIndex(item => item.pulse < pulse);
    if (index < 0 && recent.length === 4) continue;
    recent.splice(index < 0 ? recent.length : index, 0, { id: asset.id, pulse });
    if (recent.length > 4) recent.pop();
  }
  return new Set(recent.map(item => item.id));
}

/** Captures and fusion children append to inventory. Read the newest first
 * even on cold reopen, without sorting or copying the whole collection. */
export function* publicCardPublicationBatches(assets: readonly PortableCardAsset[], changed?: ReadonlySet<string>) {
  const newest = assets.at(-1);
  if (!newest) return;
  if (changed?.size) {
    // A revision of an older companion can be anywhere in inventory. Start
    // it beside the newest card, without queuing either one a second time.
    yield [newest, ...assets.filter(card => card !== newest && changed.has(card.id))];
  } else yield [newest];
  for (let end = assets.length - 1; end > 0; end -= 32) {
    const batch = assets.slice(Math.max(0, end - 32), end);
    yield changed?.size ? batch.filter(card => !changed.has(card.id)) : batch;
  }
}

// Keep at most two requests active. A slow read for an older card should
// not hold up the rest of the batch. Never run two revisions of one ID together.
export async function publishVaultBatch(
  cards: readonly PortableCardAsset[],
  publish: (asset: PortableCardAsset) => Promise<void>,
  stopped: () => boolean
) {
  const groups = new Map<string, PortableCardAsset[]>();
  for (const card of cards) {
    const group = groups.get(card.id);
    if (group) group.push(card);
    else groups.set(card.id, [card]);
  }
  const jobs = groups.values();
  const worker = async () => {
    for (const group of jobs) {
      for (const card of group) {
        if (stopped()) return;
        await publish(card);
      }
    }
  };
  await Promise.all([worker(), worker()]);
}

// A transient registry outage is not evidence of a missing revision. Stop
// before signing, retain the held proof and retry from the newest revision.
// Two consecutive failures distinguish a service outage from one broken URL.
export function backgroundCardReads(fetcher: typeof fetch, pause: () => void): typeof fetch {
  let failures = 0;
  return async (url, init) => {
    let response: Response;
    try {
      response = await fetcher(url, init);
      if (response.status !== 429 && response.status !== 502 && response.status !== 503 && response.status !== 504) {
        failures = 0;
        return response;
      }
    } catch (error) {
      if (!init?.signal?.aborted && ++failures === 2) pause();
      throw error;
    }
    if (++failures === 2) pause();
    void response.body?.cancel().catch(() => undefined);
    throw new Error("wildz_public_card_publication_unconfirmed");
  };
}

export function usePublicCardPublisher(
  assets: readonly PortableCardAsset[],
  enabled: boolean,
  proofObjects?: WildzAdmittedVaultProofObjects,
  custody?: WildzCrewCustody | null,
  profileHandle?: string,
  claimRevision = 0
) {
  const publishedPins = useRef(new Set<string>());
  const publicationScope = useRef("");
  const revisions = useRef(new Map<string, string>());
  const changed = useRef(new Set<string>());
  const serviceRetryAt = useRef(0);
  const retryAt = useRef(new Map<string, number>());

  useEffect(() => {
    if (!enabled) return;
    const scope = `${profileHandle ?? ""}:${claimRevision}`;
    if (publicationScope.current !== scope) { publicationScope.current = scope; serviceRetryAt.current = 0; publishedPins.current.clear(); retryAt.current.clear(); revisions.current.clear(); changed.current.clear(); }
    let cancelled = false;
    let publishing = false;
    const controllers = new Set<AbortController>();
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    const publish = async () => {
      if (cancelled || publishing || navigator.onLine === false) return;
      publishing = true;
      try {
        // Start the first reads without waiting for a full Vault scan. A bad
        // claim or a stalled card must not strand the remainder of the queue.
        let nextRetryAt = Infinity;
        const backgroundRead = backgroundCardReads(globalThis.fetch, () => {
          if (!cancelled) serviceRetryAt.current = Date.now() + RETRY_AFTER_MS;
        });
        let batchIndex = 0;
        // Keep only revision identifiers, never the previous inventory.
        // Interrupted work stays prioritized until the anonymous read succeeds.
        if (!revisions.current.size) {
          changed.current = recentlyActivePublicCards(assets);
          // Snapshot every ID before yielding. A gameplay update may cancel
          // this pass before we reach a changed card in a later batch.
          for (const asset of assets) revisions.current.set(asset.id, asset.proof.digest);
        } else {
          const previous = revisions.current;
          const next = new Map<string, string>();
          for (const asset of assets) {
            next.set(asset.id, asset.proof.digest);
            if (previous.get(asset.id) !== asset.proof.digest) changed.current.add(asset.id);
          }
          for (const [id, digest] of previous) {
            if (next.get(id) === digest) continue;
            if (!next.has(id)) changed.current.delete(id);
            publishedPins.current.delete(`${id}:${digest}`);
            retryAt.current.delete(`${id}:${digest}`);
          }
          revisions.current = next;
        }
        const priority = changed.current.size ? new Set(changed.current) : undefined;
        for (const batch of publicCardPublicationBatches(assets, priority)) {
          if (cancelled) return;
          if (serviceRetryAt.current > Date.now()) break;
          if (++batchIndex % 16 === 0) await yieldToBrowser();
          const waiting = await publicCardPublicationQueueCooperatively(batch, publishedPins.current, { proofObjects });
          await publishVaultBatch(waiting, async asset => {
            const pin = `${asset.id}:${asset.proof.digest}`;
            if (publishedPins.current.has(pin)) return;
            const due = retryAt.current.get(pin) ?? 0;
            if (due > Date.now()) { nextRetryAt = Math.min(nextRetryAt, due); return; }
            const request = new AbortController();
            controllers.add(request);
            const deadline = setTimeout(() => request.abort(), 30_000);
            try {
              const options = await ownerCardPublicationOptions(asset, profileHandle, custody, proofObjects);
              request.signal.throwIfAborted();
              await requireGloballyAvailablePublicWildsCard(asset, globalThis.fetch, { ...options, backgroundRead, signal: request.signal });
              if (cancelled) return;
              publishedPins.current.add(pin);
              changed.current.delete(asset.id);
              retryAt.current.delete(pin);
            } catch (error) {
              if (cancelled) return;
              if (error instanceof Error && error.message === "wildz_public_card_newer_revision") {
                changed.current.delete(asset.id);
                retryAt.current.delete(pin);
                return;
              }
              const retry = Date.now() + RETRY_AFTER_MS;
              retryAt.current.set(pin, retry);
              nextRetryAt = Math.min(nextRetryAt, retry);
            } finally {
              clearTimeout(deadline);
              controllers.delete(request);
            }
          }, () => cancelled || serviceRetryAt.current > Date.now());
        }
        if (serviceRetryAt.current > Date.now()) nextRetryAt = serviceRetryAt.current;
        if (!cancelled && Number.isFinite(nextRetryAt)) retryTimer = setTimeout(schedulePublication, Math.max(0, nextRetryAt - Date.now()));
      } finally { publishing = false; }
    };

    const schedulePublication = () => {
      if (cancelled) return;
      void wildzGameplayBackground.run(publish).catch(() => undefined);
    };
    // The microtask retires Strict Mode's probe; background scheduling keeps
    // queue preparation and network initiation off the current interaction.
    const reconnect = () => {
      if (retryTimer) clearTimeout(retryTimer);
      retryAt.current.clear();
      serviceRetryAt.current = 0;
      schedulePublication();
    };
    const resume = () => {
      if (document.visibilityState === "visible" && retryAt.current.size && !publishing) reconnect();
    };
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", reconnect);
    queueMicrotask(schedulePublication);
    return () => {
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", reconnect);
      cancelled = true;
      for (const controller of controllers) controller.abort();
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [assets, enabled, proofObjects, custody, profileHandle, claimRevision]);
}

"use client";

import { ArrowDownToLine, Check, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  WILDZ_WORLD_DRAWN,
  WILDZ_BEFORE_UPDATE_RELOAD,
  WILDZ_CARE_NOTIFICATIONS_READY,
  WILDZ_ENABLE_CARE_NOTIFICATIONS,
  WILDZ_APPLY_UPDATE_MESSAGE,
  WILDZ_PREPARE_LOCAL_VOICE_MESSAGE,
  pwaLaunchNavigationTarget
} from "@/features/pwa/pwa-events";
import { activateWaitingUpdate } from "@/features/pwa/pwa-update";
import { recordWildzBrowserLifecycle } from "./pwa-lifecycle";

let lifecycleBootRecorded = false;

type BeforeInstallPromptEvent = Event & {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

type UpdateStatus = "idle" | "applying" | "applied";

export function PwaController() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [online, setOnline] = useState(true);
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus>("idle");
  const applyingUpdateRef = useRef(false);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);

  useEffect(() => {
    let cancelled = false;
    let registration: ServiceWorkerRegistration | null = null;
    const stateListeners = new Map<ServiceWorker, () => void>();
    if (!lifecycleBootRecorded) {
      lifecycleBootRecorded = true;
      const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
      recordWildzBrowserLifecycle({event:"boot", navigation:navigation?.type === "reload" || navigation?.type === "back_forward" ? navigation.type : "navigate", wasDiscarded:(document as Document & {wasDiscarded?:boolean}).wasDiscarded === true});
    }
    const lifecycleVisibility = () => recordWildzBrowserLifecycle({event:document.hidden ? "hidden" : "visible"});
    const lifecyclePageHide = (event:PageTransitionEvent) => recordWildzBrowserLifecycle({event:"pagehide",persisted:event.persisted});
    const lifecyclePageShow = (event:PageTransitionEvent) => {if(event.persisted)recordWildzBrowserLifecycle({event:"pageshow",persisted:true});};
    document.addEventListener("visibilitychange",lifecycleVisibility);
    window.addEventListener("pagehide",lifecyclePageHide);
    window.addEventListener("pageshow",lifecyclePageShow);
    const cleanupLifecycle = () => {document.removeEventListener("visibilitychange",lifecycleVisibility);window.removeEventListener("pagehide",lifecyclePageHide);window.removeEventListener("pageshow",lifecyclePageShow);};
    const launchQueue = (window as Window & { launchQueue?: {
      setConsumer(consumer: (launch: { targetURL?: string }) => void): void;
    } }).launchQueue;
    launchQueue?.setConsumer(({ targetURL }) => {
      if (cancelled || !targetURL) return;
      const target = pwaLaunchNavigationTarget(targetURL, window.location.href);
      if (target) {recordWildzBrowserLifecycle({event:"requested-reload",reason:"launch-link"});window.location.assign(target);}
    });
    const updateOnlineStatus = () => setOnline(navigator.onLine);
    const captureInstallPrompt = (event: Event) => {
      const promptEvent = event as BeforeInstallPromptEvent;
      promptEvent.preventDefault();
      setInstallPrompt(promptEvent);
    };
    setOnline(navigator.onLine);
    window.addEventListener("online", updateOnlineStatus);
    window.addEventListener("offline", updateOnlineStatus);
    window.addEventListener("beforeinstallprompt", captureInstallPrompt);
    const enableCareNotifications = () => {
      if (!("Notification" in window) || Notification.permission === "denied") return;
      if (Notification.permission === "granted") { window.dispatchEvent(new Event(WILDZ_CARE_NOTIFICATIONS_READY)); return; }
      void Notification.requestPermission().then((permission) => {
        if (permission === "granted") window.dispatchEvent(new Event(WILDZ_CARE_NOTIFICATIONS_READY));
      });
    };
    window.addEventListener(WILDZ_ENABLE_CARE_NOTIFICATIONS, enableCareNotifications);

    if (!("serviceWorker" in navigator)) {
      return () => {
        cleanupLifecycle();
        window.removeEventListener("online", updateOnlineStatus);
        window.removeEventListener("offline", updateOnlineStatus);
        window.removeEventListener("beforeinstallprompt", captureInstallPrompt);
        window.removeEventListener(WILDZ_ENABLE_CARE_NOTIFICATIONS, enableCareNotifications);
      };
    }

    const watchWorker = (worker: ServiceWorker | null) => {
      if (!worker || stateListeners.has(worker)) return;
      const handleStateChange = () => {
        if (cancelled) return;
        if (worker.state === "installed" && navigator.serviceWorker.controller) {
          setWaiting(worker);
          if (!applyingUpdateRef.current) setUpdateStatus("idle");
        }
        if (worker.state === "redundant") setWaiting((current) => current === worker ? null : current);
      };
      stateListeners.set(worker, handleStateChange);
      worker.addEventListener("statechange", handleStateChange);
    };

    const handleUpdateFound = () => watchWorker(registration?.installing ?? null);
    const register = () => {
      const manifest = process.env.NEXT_PUBLIC_WILDZ_SHELL_ASSET_MANIFEST;
      const version = process.env.NEXT_PUBLIC_WILDZ_SW_RELEASE ?? "v13.0.0-r1";
      const release = manifest ? `${version}-${manifest.split("/")[3]}` : version;
      const workerUrl = `/sw.js?release=${encodeURIComponent(release)}`
        + (manifest ? `&shellAssets=${encodeURIComponent(manifest)}` : "");
      void navigator.serviceWorker.register(workerUrl, {
        scope: "/",
        updateViaCache: "none"
      }).then((activeRegistration) => {
        if (cancelled) return;
        registration = activeRegistration;
        registrationRef.current = activeRegistration;
        if (registration.waiting) {
          setWaiting(registration.waiting);
          if (!applyingUpdateRef.current) setUpdateStatus("idle");
          watchWorker(registration.waiting);
        }
        registration.addEventListener("updatefound", handleUpdateFound);
        watchWorker(registration.installing);
        const voiceWorker = activeRegistration.active ?? navigator.serviceWorker.controller;
        if (voiceWorker) {
          // Download-only preparation runs after app registration and never
          // participates in capture, identity, movement, or response timing.
          voiceWorker.postMessage({ type: WILDZ_PREPARE_LOCAL_VOICE_MESSAGE });
          void navigator.storage?.persist?.().catch(() => false);
        } else {
          // First install has no controller yet. Warm the small public line
          // packs after activation, outside the shell and gameplay paths.
          void navigator.serviceWorker.ready.then(({active}) => {
            if (!cancelled) active?.postMessage({type:"WILDZ_PREPARE_FIELD_VOICE"});
          }).catch(() => undefined);
        }
      }).catch(() => {
        // Wildz remains browser-usable when installability is unavailable.
      });
    };

    // First install fetches the entire offline shell. An idle slot while
    // IndexedDB is opening is too early to compete with the first world draw.
    // Keep update checks and non-game routes on their normal idle path.
    const firstLaunch = !navigator.serviceWorker.controller && !!document.querySelector(".wildz-opening-progress");
    let idle: number | undefined;
    let fallback: number | undefined;
    const start = () => {
      window.removeEventListener(WILDZ_WORLD_DRAWN, start);
      window.clearTimeout(fallback);
      if (!cancelled) register();
    };
    if (firstLaunch) window.addEventListener(WILDZ_WORLD_DRAWN, start);
    if (firstLaunch || typeof window.requestIdleCallback !== "function") {
      fallback = window.setTimeout(start, 1200);
    } else {
      idle = window.requestIdleCallback(start);
    }

    return () => {
      cleanupLifecycle();
      cancelled = true;
      applyingUpdateRef.current = false;
      registrationRef.current = null;
      window.removeEventListener("online", updateOnlineStatus);
      window.removeEventListener("offline", updateOnlineStatus);
      window.removeEventListener("beforeinstallprompt", captureInstallPrompt);
      window.removeEventListener(WILDZ_ENABLE_CARE_NOTIFICATIONS, enableCareNotifications);
      registration?.removeEventListener("updatefound", handleUpdateFound);
      for (const [worker, listener] of stateListeners) worker.removeEventListener("statechange", listener);
      window.removeEventListener(WILDZ_WORLD_DRAWN, start);
      window.clearTimeout(fallback);
      if (idle !== undefined) window.cancelIdleCallback?.(idle);
    };
  }, []);

  const installWildz = async () => {
    const promptEvent = installPrompt;
    if (!promptEvent) return;
    try {
      await promptEvent.prompt();
      await promptEvent.userChoice;
    } finally {
      setInstallPrompt((current) => current === promptEvent ? null : current);
    }
  };

  const applyUpdate = async () => {
    if (!waiting || applyingUpdateRef.current) return;
    applyingUpdateRef.current = true;
    setUpdateStatus("applying");
    window.dispatchEvent(new Event("wildz:preserve-state"));
    await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));

    try {
      const registration = registrationRef.current
        ?? await navigator.serviceWorker.getRegistration();
      if (!registration) throw new Error("wildz_update_registration_unavailable");
      await activateWaitingUpdate({
        serviceWorkers: navigator.serviceWorker,
        registration,
        renderedWorker: waiting,
        message: { type: WILDZ_APPLY_UPDATE_MESSAGE }
      });
      setUpdateStatus("applied");
    } catch {
      // A failed activation must leave the current game running.
      applyingUpdateRef.current = false;
      setUpdateStatus("idle");
      setWaiting(registrationRef.current?.waiting ?? null);
      void registrationRef.current?.update().catch(() => undefined);
      return;
    }
    setWaiting(null);
    window.requestAnimationFrame(() => {
      window.dispatchEvent(new Event(WILDZ_BEFORE_UPDATE_RELOAD));
      recordWildzBrowserLifecycle({event:"requested-reload",reason:"apply-update"});
      window.location.reload();
    });
  };

  const busy = updateStatus !== "idle";
  const showUpdate = busy || (online && waiting !== null);
  if (online && !installPrompt && !showUpdate) return null;

  const Icon = updateStatus === "applied" ? Check : busy ? LoaderCircle : ArrowDownToLine;
  const label = updateStatus === "applied" ? "Update applied" : busy ? "Applying…" : "Apply update";

  return (
    <div className="wildz-pwa-notice" aria-live="polite">
      {showUpdate ? (
        <button type="button" className="wildz-update" data-state={updateStatus}
          disabled={busy} onClick={() => void applyUpdate()}>
          <span className="wildz-update-mark" aria-hidden="true" />
          <span>{label}</span>
          <span className="wildz-update-action" aria-hidden="true"><Icon size={17} strokeWidth={2.6} /></span>
        </button>
      ) : !online ? (
        <span role="status" aria-label="Offline · cached public trails remain readable">Offline · Saved trails</span>
      ) : (
        <button type="button" onClick={() => void installWildz()}>Install Wildz</button>
      )}
    </div>
  );
}

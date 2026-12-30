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
import { activateWaitingUpdate, canRefreshWildzLaunch, wildzReleaseManifest } from "@/features/pwa/pwa-update";
import { recordWildzBrowserLifecycle } from "./pwa-lifecycle";

let lifecycleBootRecorded = false;

type BeforeInstallPromptEvent = Event & {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

type UpdateStatus = "idle" | "applying" | "applied" | "retry";

export function PwaController() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [online, setOnline] = useState(true);
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus>("idle");
  const applyRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    let cancelled = false;
    let registration: ServiceWorkerRegistration | null = null;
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

    const container = navigator.serviceWorker;
    let original = container.controller;
    const launch = location.href;
    let interacted = !original || document.hidden;
    let applying: AbortController | undefined;
    let timer = 0;
    let pending = false;
    let observed: ServiceWorker | null = null;
    let lastCheck = -Infinity;
    let launchCheck = true;
    let failed: ServiceWorker | null = null;
    const events = new AbortController();
    const disarm = () => { interacted = true; };
    for (const type of ["pointerdown","keydown","input","click","touchstart","wheel","submit","popstate","hashchange","pagehide"]) {
      window.addEventListener(type, disarm, {capture:true, passive:true, signal:events.signal});
    }
    const clear = () => {
      window.clearTimeout(timer);
      applying?.abort();
      applying = undefined;
    };
    const target = () => {
      if (!original || !container.controller) return null;
      if (registration?.waiting?.state === "installed") return registration.waiting;
      return container.controller !== original && container.controller.state === "activated" ? container.controller : null;
    };
    const safeView = () => !document.hidden && !document.activeElement?.matches("input, textarea, select, [contenteditable]")
      && !document.querySelector('.wildz-shell-overlay:not([hidden]), .wilds-command-sheet-vault, section[aria-label="Create with creatures"]');
    const untouched = () => safeView() && launch === location.href && !window.scrollY
      && canRefreshWildzLaunch(new URL(launch), performance.now(), interacted);
    const apply = (automatic = false) => {
      const worker = target();
      if (cancelled || applying || !registration || !worker || !safeView()) return;
      const request = applying = new AbortController();
      const href = location.href;
      setUpdateStatus("applying");
      const fail = () => {
        if (request !== applying) return;
        failed = worker;
        clear();
        sync();
      };
      timer = window.setTimeout(fail, 15_000);
      void activateWaitingUpdate({
        serviceWorkers: container, registration, renderedWorker: worker,
        message: {type:WILDZ_APPLY_UPDATE_MESSAGE}, signal:request.signal
      }).then(() => {
        if (request !== applying) return;
        setUpdateStatus("applied");
        window.requestAnimationFrame(() => {
          if (request !== applying) return;
          if (href !== location.href || !safeView() || (automatic && !untouched())) {
            clear();
            sync();
            return;
          }
          window.clearTimeout(timer);
          window.dispatchEvent(new Event("wildz:preserve-state"));
          window.dispatchEvent(new Event(WILDZ_BEFORE_UPDATE_RELOAD));
          recordWildzBrowserLifecycle({event:"requested-reload",reason:"apply-update"});
          window.location.reload();
        });
      }, fail);
    };
    applyRef.current = () => apply();
    function sync() {
      if (cancelled) return;
      original ??= container.controller;
      const next = registration?.installing ?? registration?.waiting ?? container.controller;
      if (next !== observed) {
        observed?.removeEventListener("statechange", sync);
        observed = next;
        observed?.addEventListener("statechange", sync);
      }
      if (applying) return;
      const worker = target();
      setWaiting(worker);
      setUpdateStatus(worker && worker === failed ? "retry" : "idle");
      if (worker && worker !== failed && launchCheck && !registration?.installing && untouched()) {
        launchCheck = false;
        apply(true);
      }
    }
    const attach = (value: ServiceWorkerRegistration) => {
      if (cancelled) return;
      registration?.removeEventListener("updatefound", sync);
      registration = value;
      registration.addEventListener("updatefound", sync);
      sync();
    };
    const version = process.env.NEXT_PUBLIC_WILDZ_SW_RELEASE ?? "v14.0.0-r1";
    const workerPath = (manifest?: string) => {
      const release = manifest ? `${version}-${manifest.split("/")[3]}` : version;
      return `/sw.js?release=${encodeURIComponent(release)}`
        + (manifest ? `&shellAssets=${encodeURIComponent(manifest)}` : "");
    };
    const register = async (manifest?: string) => {
      const value = await navigator.serviceWorker.register(workerPath(manifest), {scope:"/", updateViaCache:"none"});
      attach(value);
    };
    // A cache-first document may describe last week's build. Never
    // re-register its old worker over an already prepared successor.
    const check = async (initial = false) => {
      if (cancelled || pending || applying || document.hidden) return;
      pending = true;
      try {
        if (!registration && container.controller) {
          const held = await container.getRegistration("/");
          if (held) attach(held);
        }
        sync();
        if (cancelled || applying || registration?.waiting || registration?.installing || !navigator.onLine) return;
        lastCheck = performance.now();
        const manifest = process.env.NEXT_PUBLIC_WILDZ_SHELL_ASSET_MANIFEST;
        if (!registration) {
          await register(manifest);
        } else {
          const response = await fetch("/wildz-release", {cache:"no-store", credentials:"omit", signal:events.signal});
          if (!response.ok) return;
          const data = await response.json();
          if (cancelled || applying || registration.installing || registration.waiting || !wildzReleaseManifest(data?.manifest)) return;
          if (registration.active?.scriptURL !== new URL(workerPath(data.manifest), location.origin).href) {
            await register(data.manifest);
          }
        }
      } catch { /* A missing public release never interrupts this game. */ }
      finally {
        pending = false;
        if (initial && !registration?.installing) launchCheck = false;
      }
    };
    const resume = () => {
      disarm();
      sync();
      if (!document.hidden) void check();
    };
    const fromCache = (event: PageTransitionEvent) => { if (event.persisted) resume(); };
    container.addEventListener("controllerchange", sync, {signal:events.signal});
    document.addEventListener("visibilitychange", resume, {signal:events.signal});
    window.addEventListener("online", resume, {signal:events.signal});
    window.addEventListener("offline", disarm, {signal:events.signal});
    window.addEventListener("pageshow", fromCache, {signal:events.signal});
    const interval = window.setInterval(() => {
      if (performance.now() - lastCheck >= 60_000) void check();
    }, 60_000);
    // Wait for the real scene before starting voice downloads. Already
    // installed releases can be discovered locally during startup.
    const controlled = !!container.controller;
    const prepare = () => {
      window.removeEventListener(WILDZ_WORLD_DRAWN, prepare);
      window.clearTimeout(fallback);
      if (!controlled) void check(true);
      void container.ready.then(({active}) => {
        if (cancelled) return;
        active?.postMessage({type:controlled ? WILDZ_PREPARE_LOCAL_VOICE_MESSAGE : "WILDZ_PREPARE_FIELD_VOICE"});
        if (controlled) void navigator.storage?.persist?.().catch(() => false);
      }).catch(() => undefined);
    };
    if (controlled) void check(true);
    window.addEventListener(WILDZ_WORLD_DRAWN, prepare);
    const fallback = window.setTimeout(prepare, 1200);

    return () => {
      cleanupLifecycle();
      cancelled = true;
      clear();
      events.abort();
      applyRef.current = null;
      observed?.removeEventListener("statechange", sync);
      registration?.removeEventListener("updatefound", sync);
      window.clearInterval(interval);
      window.removeEventListener(WILDZ_WORLD_DRAWN, prepare);
      window.clearTimeout(fallback);
      window.removeEventListener("online", updateOnlineStatus);
      window.removeEventListener("offline", updateOnlineStatus);
      window.removeEventListener("beforeinstallprompt", captureInstallPrompt);
      window.removeEventListener(WILDZ_ENABLE_CARE_NOTIFICATIONS, enableCareNotifications);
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

  const busy = updateStatus === "applying" || updateStatus === "applied";
  const showUpdate = busy || waiting !== null;
  if (online && !installPrompt && !showUpdate) return null;

  const Icon = updateStatus === "applied" ? Check : busy ? LoaderCircle : ArrowDownToLine;
  const label = updateStatus === "applied" ? "Update applied" : busy ? "Updating…" : updateStatus === "retry" ? "Try again" : "Apply update";

  return (
    <div className="wildz-pwa-notice" aria-live="polite">
      {showUpdate ? (
        <button type="button" className="wildz-update" data-state={updateStatus}
          disabled={busy} aria-busy={busy || undefined} onClick={() => applyRef.current?.()}>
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

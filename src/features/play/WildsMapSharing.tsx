"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Radio, Upload } from "lucide-react";
import type { WildsExplorationAtlas } from "./wilds-exploration-atlas";
import { prepareWildzGameImage } from "../../lib/receiz/wildz-game-image-export";
import { openWildzSealedCard } from "../../lib/receiz/wildz-sealed-card";
import { usesMobileFilePicker, wasSaveCancelled } from "./card-download";
import { canShareNearby, useOfflineShare } from "./use-nearby-share";
import { saveBlobToDevice } from "./card-export";
import { scheduleAfterPaint } from "./schedule-after-paint";
import { createWildzExportCoordinator } from "../../lib/receiz/wildz-export-coordinator";
import { readWildsMapFromPng } from "./wilds-map-image";

export function WildsMapSharing({ atlas, onImport, active = true }: {
  active?: boolean;
  atlas: WildsExplorationAtlas;
  onImport: (atlas: WildsExplorationAtlas) => void;
}) {
  const prepared = useMemo(() => createWildzExportCoordinator({
    sameSnapshot: (left: WildsExplorationAtlas, right) => left === right,
    build: async (snapshot, allowEnrollment) => {
      const { renderWildsMapImage } = await import("./wilds-map-image-render");
      const blob = await renderWildsMapImage(snapshot);
      return prepareWildzGameImage({ bytes: new Uint8Array(await blob.arrayBuffer()),
        filename: snapshot.caves && !snapshot.rows.length ? "wildz-cave-map.png" : "wildz-discovered-map.png", kind: "map", allowEnrollment });
    }
  }), []);
  const offline = useOfflineShare(active);
  // Keep the export coordinator as the only holder of the snapshot and
  // file. A connectivity change must never enqueue a draw or a signature.
  const [, refresh] = useState(0);
  useEffect(() => {
    // A surface export samples terrain across the entire known world.
    // Never start that raster or a seal while the player is navigating.
    // Underground charts use the small, independent cave drawing path.
    if (!active || atlas.rows.length) return;
    let live = true;
    const cancel = scheduleAfterPaint(() => {
      void prepared.prepare(atlas, false).then(() => {
        if (live && navigator.onLine === false && typeof navigator.share === "function") refresh(n => n + 1);
      }).catch(() => undefined);
    });
    return () => { live = false; cancel(); };
  }, [active, atlas, prepared]);
  const ready = offline ? prepared.peek(atlas) : null;
  const nearby = useMemo(() => {
    if (ready) return canShareNearby(ready.blob, ready.filename);
    // Probe only the file type for an undrawn surface. The device checks the
    // actual sealed file again at handoff.
    return offline && atlas.rows.length > 0 && canShareNearby(new Blob([], { type: "image/png" }), "wildz-discovered-map.png");
  }, [ready, offline, atlas.rows.length]);
  const mobileShare = nearby && usesMobileFilePicker();
  const input = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);
  const [busy, setBusy] = useState<"save" | "import" | null>(null);
  const [status, setStatus] = useState("");
  useEffect(() => {
    if (!status || busy) return;
    const timer = setTimeout(() => setStatus(""), 8_000);
    return () => clearTimeout(timer);
  }, [busy, status]);

  const save = async (share = false) => {
    if (busyRef.current) return;
    busyRef.current = true; setBusy("save"); setStatus("Drawing your discovered territory…");
    try {
      // A ready map opens the device sheet synchronously with the Save tap.
      const artifact = prepared.peek(atlas) ?? await prepared.prepare(atlas, false, { explicit: true }).catch(error => {
        if (error instanceof Error && error.message === "offline_seal_enrollment_required") return prepared.prepare(atlas, true);
        throw error;
      });
      if ((share || usesMobileFilePicker()) && typeof navigator.share === "function" && navigator.userActivation?.isActive === false) {
        setStatus("Map ready. Tap the button again to choose where to save it.");
        return;
      }
      const result = await saveBlobToDevice(artifact.blob, artifact.filename, share ? "share" : "save");
      setStatus(result === "native-share" ? "Your friend can add this file from their atlas." :
        "Map downloaded. Send the original so a friend can add your trails to their atlas.");
    } catch (error) {
      setStatus(wasSaveCancelled(error) ? "Save cancelled. Your atlas is unchanged." : "Couldn’t save your map. Try again.");
    } finally { busyRef.current = false; setBusy(null); }
  };
  const upload = async (file: File) => {
    if (busyRef.current) return;
    busyRef.current = true; setBusy("import"); setStatus("Reading map…");
    try {
      const opened = await openWildzSealedCard({ bytes: new Uint8Array(await file.arrayBuffer()), mimeType: file.type, name: file.name });
      const incoming = readWildsMapFromPng(opened.payloadBytes);
      onImport(incoming);
      setStatus("Map added. All your previous discoveries are preserved.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not import this map.");
    } finally { busyRef.current = false; setBusy(null); }
  };
  return <>
    <span className="wilds-map-sharing" role="group" aria-label="Share discovered territory" aria-busy={busy !== null}>
      <button className="wilds-map-share-button" aria-busy={busy === "save"} aria-label={mobileShare ? "Save map or share nearby" : "Save map image"} title={mobileShare ? "Save map or share nearby" : "Save map image"} disabled={busy !== null} onClick={() => void save()} type="button">
        {mobileShare ? <Radio color="#80ebca" size={18} aria-hidden="true" /> : <Download size={16} strokeWidth={1.7} aria-hidden="true" />}
      </button>
      {nearby && !mobileShare && <button className="wilds-map-share-button" aria-label="Share map nearby" title="Share map nearby" disabled={busy !== null} onClick={() => void save(true)} type="button"><Radio color="#80ebca" size={18} aria-hidden="true" /></button>}
      <button className="wilds-map-share-button" aria-busy={busy === "import"} aria-label="Import map image" title="Import map image" disabled={busy !== null} onClick={() => input.current?.click()} type="button"><Upload size={16} strokeWidth={1.7} aria-hidden="true" /></button>
      <input ref={input} type="file" accept="image/png,.png,.receizbundle,.receized" hidden aria-label="Choose a saved Wildz map" onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (file) void upload(file);
      }} />
    </span>
    <span className="wilds-map-sharing-status" role="status" aria-live="polite" aria-atomic="true">{status}</span>
  </>;
}

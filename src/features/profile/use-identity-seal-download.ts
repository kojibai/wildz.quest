import { useLayoutEffect, useRef, useState } from "react";
import { downloadBlob } from "../play/card-export";
import { emitWildsPlaytestEvent } from "../play/wilds-playtest-events";
import { identitySaveErrorMessage } from "./identity-save-error";

type PreparedDownload = { file: File; url: string; canShare: boolean };

type SavePhase = "idle" | "working" | "ready" | "requested" | "handed" | "cancelled" | "error";

const idleFeedback = { phase: "idle" as SavePhase, message: "", sequence: 0 };

function usesMobileFilePicker() {
  return (navigator as Navigator & { standalone?: boolean }).standalone === true
    || window.matchMedia("(pointer: coarse)").matches;
}

function canShareFile(file: File) {
  try { return typeof navigator.share === "function" && navigator.canShare?.({ files: [file] }) === true; }
  catch { return false; }
}

/** A prepared Seal belongs to this open Profile and identity activation. The
 * browser can acknowledge a handoff, but only the user observes the final file. */
export function useIdentitySealDownload(active: boolean, owner: string, prepare?: () => Promise<File>) {
  const [prepared, setPrepared] = useState<PreparedDownload | null>(null);
  const [feedback, setFeedback] = useState(idleFeedback);
  function report(phase: SavePhase, message: string) {
    // Replay the icon on repeated handoffs, even when React batches a fast save.
    setFeedback(last => ({ phase, message, sequence: last.sequence + 1 }));
  }
  const [busy, setBusy] = useState(false);
  const current = useRef<{ file: PreparedDownload | null; busy: boolean } | null>(null);
  useLayoutEffect(() => {
    current.current = active ? { file: null, busy: false } : null;
    setPrepared(null);
    setBusy(false);
    setFeedback(idleFeedback);
    return () => {
      if (current.current?.file) URL.revokeObjectURL(current.current.file.url);
      current.current = null;
    };
  }, [active, owner]);

  async function openFiles(download: PreparedDownload) {
    const scope = current.current;
    if (!scope || scope.file !== download) return;
    scope.busy = true;
    setBusy(true);
    report("working", "Choose where to save your Identity Seal…");
    try {
      await navigator.share({ files: [download.file] });
      if (current.current !== scope) return;
      report("handed", "Identity Seal handed to the selected destination.");
      emitWildsPlaytestEvent("identity-save", "success");
    } catch (cause) {
      if (current.current !== scope) return;
      if (cause instanceof Error && cause.name === "AbortError") {
        report("cancelled", "Save cancelled. Your Identity Seal is ready to download.");
      } else {
        report("error", "The file picker could not open. Use Download Identity Seal to keep the file.");
      }
      emitWildsPlaytestEvent("identity-save", "failure");
    } finally {
      if (current.current === scope) { scope.busy = false; setBusy(false); }
    }
  }

  async function save() {
    const scope = current.current;
    if (!scope || scope.busy || !prepare) return;
    if (!window.confirm("This Identity Seal stores this Receiz ID and full Wildz account continuity. Anyone who has it can authenticate this account. Save it now?")) {
      report("cancelled", "Save cancelled.");
      return;
    }
    scope.busy = true;
    setBusy(true);
    report("working", "Preparing your Identity Seal…");
    emitWildsPlaytestEvent("identity-save", "start");
    try {
      const file = await prepare();
      if (current.current !== scope) return;
      const mobile = usesMobileFilePicker();
      const download = { file, url: URL.createObjectURL(file), canShare: mobile && canShareFile(file) };
      if (scope.file) URL.revokeObjectURL(scope.file.url);
      scope.file = download;
      setPrepared(download);
      if (mobile) {
        if (download.canShare && navigator.userActivation?.isActive) await openFiles(download);
        else report("ready", "Your Identity Seal is ready. Choose where to save it.");
      } else {
        downloadBlob(file, file.name);
        downloadRequested();
      }
    } catch (cause) {
      if (current.current !== scope) return;
      report("error", identitySaveErrorMessage(cause));
      emitWildsPlaytestEvent("identity-save", "failure");
    } finally {
      if (current.current === scope) { scope.busy = false; setBusy(false); }
    }
  }

  function downloadRequested() {
    report("requested", "Identity Seal download requested. Check your downloads.");
    emitWildsPlaytestEvent("identity-save", "success");
  }

  return { prepared, busy, ...feedback, save, downloadRequested, openFiles };
}

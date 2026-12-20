// File sharing is also available on desktop Safari. A Save there is a
// download. Touch-first browsers and iOS home-screen installs keep Files.
export function usesMobileFilePicker() {
  return (typeof navigator!=="undefined" && (navigator as Navigator & {standalone?:boolean}).standalone===true)
    || (typeof window!=="undefined" && window.matchMedia?.("(pointer: coarse)").matches===true);
}

export function wasSaveCancelled(error:unknown) {
  return error instanceof Error && (error.message==="wilds_native_save_cancelled" || error.name==="AbortError");
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  // Safari may preview a blob instead of honoring download. Keep that fallback
  // out of the running game, including when an async save lost user activation.
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.style.display = "none";
  document.body.appendChild(link);
  try { link.click(); }
  finally {
    link.remove();
    // Safari can consume the download URL after the click task has returned.
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}

export function portableCreatureFilename(name: string) {
  const normalized = name.normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
  if (!normalized) throw new Error("wilds_card_name_invalid");
  return normalized;
}

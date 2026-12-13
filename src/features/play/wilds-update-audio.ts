// A single tab may carry playback intent through an explicit shell update.
// Settings always come from the player's existing continuity.
const KEY = "wildz:resume-update-audio:v1";

export function rememberUpdateAudio(playing: boolean) {
  try {
    if (playing) window.sessionStorage.setItem(KEY, String(Date.now()));
    else window.sessionStorage.removeItem(KEY);
  } catch { /* A trusted gesture still works with storage disabled. */ }
}

export function consumeUpdateAudio() {
  try {
    const at = window.sessionStorage.getItem(KEY);
    if (!at) return false;
    window.sessionStorage.removeItem(KEY);
    const age = Date.now() - Number(at);
    const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    return age >= 0 && age < 120_000 && (!navigation || navigation.type === "reload");
  } catch { return false; }
}

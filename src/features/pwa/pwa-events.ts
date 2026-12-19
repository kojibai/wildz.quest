export const WILDZ_WORLD_DRAWN = "wildz:world-drawn" as const;
export const WILDZ_BEFORE_UPDATE_RELOAD = "wildz:before-update-reload" as const;
export const WILDZ_APPLY_UPDATE_MESSAGE = "WILDZ_APPLY_UPDATE" as const;
export const WILDZ_CARE_SCHEDULE_MESSAGE = "WILDZ_CARE_SCHEDULE" as const;
export const WILDZ_PREPARE_LOCAL_VOICE_MESSAGE = "WILDZ_PREPARE_LOCAL_VOICE" as const;
export const WILDZ_ENABLE_CARE_NOTIFICATIONS = "wildz:enable-care-notifications" as const;
export const WILDZ_CARE_NOTIFICATIONS_READY = "wildz:care-notifications-ready" as const;

export function pwaControllerChangeAction(updateRequested: boolean): "ignore" | "reload" {
  return updateRequested ? "reload" : "ignore";
}

/** Ordinary icon launches retain gameplay; explicit in-app links keep routing. */
export function pwaLaunchNavigationTarget(targetUrl: string, currentUrl: string): string | null {
  try {
    const target = new URL(targetUrl), current = new URL(currentUrl);
    if (target.origin !== current.origin || target.href === current.href) return null;
    if (target.pathname === "/" && !target.search && !target.hash && current.pathname === "/") return null;
    return target.href;
  } catch {
    return null;
  }
}

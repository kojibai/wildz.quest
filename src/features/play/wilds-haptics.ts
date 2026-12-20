export type WildsHapticEvent =
  | "wheel-open"
  | "wheel-detent"
  | "confirm"
  | "cancel"
  | "cycle"
  | "drawer-open"
  | "fold"
  | "arrive"
  | "land";

const WILDS_HAPTIC_PATTERNS: Record<WildsHapticEvent, readonly number[]> = {
  "wheel-open": [8],
  "wheel-detent": [5],
  confirm: [14, 18, 24],
  cancel: [7, 22, 7],
  cycle: [6],
  "drawer-open": [9, 14, 9],
  fold: [9,18,15],
  arrive: [18,36,32,110,12],
  land: [12]
};

export function wildsHapticPattern(event: WildsHapticEvent): readonly number[] {
  return WILDS_HAPTIC_PATTERNS[event];
}

export function playHapticPattern(
  pattern: number | readonly number[],
  vibrate: ((pattern: number | readonly number[]) => boolean) | undefined = typeof navigator !== "undefined" && typeof navigator.vibrate === "function"
    ? (value) => navigator.vibrate(typeof value === "number" ? value : [...value])
    : undefined
): boolean {
  if (!vibrate) return false;
  try {
    return vibrate(pattern) === true;
  } catch {
    return false;
  }
}

export function playWildsHaptic(
  event: WildsHapticEvent,
  vibrate: ((pattern: number | readonly number[]) => boolean) | undefined = typeof navigator !== "undefined" && typeof navigator.vibrate === "function"
    ? (pattern) => navigator.vibrate(typeof pattern === "number" ? pattern : [...pattern])
    : undefined
): boolean {
  return playHapticPattern(wildsHapticPattern(event), vibrate);
}

const lightHit = [10] as const;
const solidHit = [21] as const;
const heavyHit = [28, 19, 12] as const;
const guardedHit = [6, 17, 6] as const;

export function wildsReceivedHitPattern(damage: number, maxHp: number, guarded: boolean, knockedOut: boolean) {
  if (!(damage > 0 && maxHp > 0)) return null;
  if (knockedOut) return heavyHit;
  if (guarded) return guardedHit;
  return damage >= maxHp * .28 ? heavyHit : damage >= maxHp * .12 ? solidHit : lightHit;
}

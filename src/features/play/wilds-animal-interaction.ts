import type { WildsFaunaLifePose } from './wilds-fauna-motion';
import type { WildsWildAnimal } from './wilds-animal-ecology';
import type { WildsLivestockState } from './wilds-livestock';

export const WILDS_HUNT_PRESENTATION_MS = 900;
export const WILDS_HUNT_CONTACT_MS = 280;
type Point = Readonly<{ x: number; y: number; z: number }>;
export type WildsAnimalHuntRequest = Readonly<{
  animal: WildsWildAnimal;
  ownerReceizId: string;
  spaceId: string;
  requestedKaiUPulse: number;
  before: WildsLivestockState | undefined;
  hunterAssetId: string | null;
  reducedMotion?: boolean;
  from: Point;
  position: Point;
  heading: number;
  gait: number;
  pose: WildsFaunaLifePose;
}>;
export type WildsAnimalHuntPresentation = WildsAnimalHuntRequest & Readonly<{ startedAtMs: number }>;

/** Rejected, repeated and foreign hunts never create a reward animation. */
export function confirmWildsAnimalHunt(request: WildsAnimalHuntRequest, livestock: WildsLivestockState | undefined, startedAtMs: number): WildsAnimalHuntPresentation | null {
  const source = livestock?.animals[request.animal.animalId];
  return !request.before?.animals[request.animal.animalId] && source?.status === 'hunted'
    && source.ownerReceizId === request.ownerReceizId && livestock?.ownerReceizId === request.ownerReceizId
    && source.settledKaiUPulse >= request.requestedKaiUPulse
    ? { ...request, startedAtMs } : null;
}

export type WildsHuntAnimationFrame = { active: boolean; flight: number; approach: number; coil: number; impact: number; scale: number; lean: number; lift: number };
export function createWildsHuntAnimationFrame(): WildsHuntAnimationFrame {
  return { active: false, flight: 0, approach: 0, coil: 0, impact: 0, scale: 1, lean: 0, lift: 0 };
}
/** One bounded presentation clock; it never schedules or postpones gameplay actions. */
export function writeWildsHuntAnimationFrame(out: WildsHuntAnimationFrame, elapsedMs: number, reducedMotion = false) {
  out.active = elapsedMs >= 0 && elapsedMs < WILDS_HUNT_PRESENTATION_MS;
  const launch = 95;
  out.flight = reducedMotion ? 1 : Math.max(0, Math.min(1, (elapsedMs - launch) / (WILDS_HUNT_CONTACT_MS - launch)));
  const recovery = Math.max(0, Math.min(1, (elapsedMs - 380) / 440));
  out.approach = reducedMotion ? 0 : out.flight ** 1.6 * (1 - recovery ** 2 * (3 - 2 * recovery));
  out.coil = reducedMotion ? 0 : Math.sin(Math.max(0, Math.min(1, elapsedMs / launch)) * Math.PI / 2) * Math.max(0, 1 - out.flight * 4);
  out.impact = !reducedMotion && elapsedMs >= WILDS_HUNT_CONTACT_MS && elapsedMs < 580 ? Math.sin((elapsedMs - WILDS_HUNT_CONTACT_MS) / 300 * Math.PI) : 0;
  const dissolve = Math.max(0, Math.min(1, (elapsedMs - 580) / 320));
  out.scale = !out.active ? 0 : reducedMotion ? 1 : 1 - dissolve * dissolve * (3 - 2 * dissolve);
  out.lean = out.impact ? -out.impact * .45 : 0;
  out.lift = out.impact * .035;
  return out;
}

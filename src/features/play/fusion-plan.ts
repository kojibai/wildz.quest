import type { PortableCardAsset } from "./portable-card";
import type { PlayState } from "./game-state";
import { isWildsTrailResourceBalance } from "./wilds-trail-resources";

export const SPARK_BEANS = 60;
export const REST_BEANS = 30;
export const SHORTFALL_CENTS_PER_BEAN = 1;

// This is a review of the current game's resources. It is never a payment receipt.
export function fusionPlan(state: Pick<PlayState,"beans"|"fusionSparks"|"fusionCooldowns">,
  first: PortableCardAsset, second: PortableCardAsset, now: number) {
  const rest = (id: string) => {
    const until = Date.parse(state.fusionCooldowns[id] ?? "");
    return until > now ? until : 0;
  };
  const a = rest(first.id), b = rest(second.id);
  const spark = state.fusionSparks === 0 ? SPARK_BEANS : 0;
  const beans = spark + (a ? REST_BEANS : 0) + (b ? REST_BEANS : 0);
  const valid = isWildsTrailResourceBalance(state.beans) && isWildsTrailResourceBalance(state.fusionSparks)
    && Number.isFinite(now);
  const missing = Math.max(0, beans - state.beans);
  return { valid, beans, spark, a, b, missing, shortfallCents:missing * SHORTFALL_CENTS_PER_BEAN,
    review: { beans, a, b, first: first.proof.digest, second: second.proof.digest } };
}
export type FusionReview = ReturnType<typeof fusionPlan>["review"];

export function recoveryTime(until: number, now: number) {
  const minutes = Math.ceil((until - now) / 60000);
  if (minutes <= 0) return "Ready";
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours}h${minutes%60 ? ` ${minutes%60}m` : ""}` : `${minutes} min`;
}

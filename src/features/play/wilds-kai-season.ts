import { KAI_MONTH_NAMES, KAI_DAYS_PER_MONTH, KAI_MONTHS_PER_YEAR, KAI_N_DAY_MICRO } from "./kai-klok-moment";

export type WildsSeason = "spring" | "summer" | "autumn" | "winter";

export type WildsKaiSeasonProjection = Readonly<{
  season: WildsSeason;
  seasonIndex: number;
  dayOfSeason: number;
  daysInSeason: number;
  progress: number;
}>;

const SEASONS = Object.freeze<readonly WildsSeason[]>(["spring", "summer", "autumn", "winter"]);
const MONTHS_PER_SEASON = 2;
const DAYS_IN_SEASON = KAI_DAYS_PER_MONTH * MONTHS_PER_SEASON;

export function projectWildsKaiSeason(
  input: Readonly<{ month: number; day: number }>
): WildsKaiSeasonProjection {
  if (!Number.isInteger(input.month)
    || !Number.isInteger(input.day)
    || input.month < 1
    || input.month > KAI_MONTHS_PER_YEAR
    || input.day < 1
    || input.day > KAI_DAYS_PER_MONTH) {
    throw new Error("kai_calendar_invalid");
  }

  const seasonIndex = Math.floor((input.month - 1) / MONTHS_PER_SEASON);
  const season = SEASONS[seasonIndex];
  if (!season) throw new Error("kai_calendar_invalid");
  const monthWithinSeason = (input.month - 1) % MONTHS_PER_SEASON;
  const dayOfSeason = monthWithinSeason * KAI_DAYS_PER_MONTH + input.day;

  return Object.freeze({
    season,
    seasonIndex,
    dayOfSeason,
    daysInSeason: DAYS_IN_SEASON,
    progress: (dayOfSeason - 1) / (DAYS_IN_SEASON - 1)
  });
}

// Use the calendar's season centers for both continuous field weather and
// regional observations. No wall clock, render-time Date or frame allocations.
export const seasonalPollination = { spring: 1.34, summer: 1.08, autumn: .72, winter: .28 } as const;
export const seasonHeat = { spring: .56, summer: .77, autumn: .48, winter: .24 } as const;

export function wildsSeasonHeat(day: number) {
  const phase = day / DAYS_IN_SEASON + SEASONS.length - .5;
  const index = Math.floor(phase);
  const fraction = phase - index;
  const from = seasonHeat[SEASONS[index % SEASONS.length]!];
  const to = seasonHeat[SEASONS[(index + 1) % SEASONS.length]!];
  return from + (to-from)*fraction*fraction*(3-2*fraction);
}

export function kaiCanopyDay(uPulse:number) {
  return Math.floor(uPulse / Number(KAI_N_DAY_MICRO)) % (KAI_DAYS_PER_MONTH*KAI_MONTHS_PER_YEAR);
}

export function canopySeason(dayOfYear:number) {
  return projectWildsKaiSeason({month:Math.floor(dayOfYear/KAI_DAYS_PER_MONTH)+1,day:dayOfYear%KAI_DAYS_PER_MONTH+1});
}

/** Read once when the Kai day changes, independently of frame time. */
export function trailCalendar(dayOfYear: number) {
  const month = Math.floor(dayOfYear / KAI_DAYS_PER_MONTH);
  return { monthName: KAI_MONTH_NAMES[month]!, ...canopySeason(dayOfYear) };
}

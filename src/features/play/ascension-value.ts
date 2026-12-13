// Fixed-point golden ratio. Each band ends at floor(10 × φ^band).
// Wider bands pay smaller increments, so total credit grows logarithmically.
// Six decimal places per basis point keep every admitted rank distinct.
export const growthValuePolicy = Object.freeze({
  levelAboveOne: "500", victory: "1000", evolvedStage: "2500", ascension: "1000", fullRanks: "10",
  phi: "1618033988750", phiScale: "1000000000000", unitsPerBps: "1000000",
  rule: "Start power = phiScale. Through floor(fullRanks * power / phiScale), each rank adds floor(ascension * unitsPerBps * phiScale / power) units. Advance power = floor(power * phi / phiScale) and repeat."
});

const scale = BigInt(growthValuePolicy.phiScale);
const phi = BigInt(growthValuePolicy.phi);
const fullRanks = BigInt(growthValuePolicy.fullRanks);
export const unitsPerBps = BigInt(growthValuePolicy.unitsPerBps);
const fullBonus = BigInt(growthValuePolicy.ascension) * unitsPerBps;

export function ascensionValueUnits(rank: number): bigint {
  if (!Number.isSafeInteger(rank) || rank < 0) throw Error("wilds_rank_invalid");
  const target = BigInt(rank);
  if (target <= fullRanks) return target * fullBonus;
  let power = scale, through = fullRanks, total = fullRanks * fullBonus;
  while (through < target) {
    power = power * phi / scale;
    const limit = fullRanks * power / scale;
    const end = target < limit ? target : limit;
    total += (end - through) * (fullBonus * scale / power);
    through = end;
  }
  return total;
}

export function growthPercentLabel(units: bigint) {
  // Display only. The replay and final calculation retain integer precision.
  return (Number(units) / Number(100n * unitsPerBps)).toLocaleString("en-US", { maximumSignificantDigits: 5 }) + "%";
}

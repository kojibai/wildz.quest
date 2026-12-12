import type { playerBreathReadout } from "../player-breath-energy";

type BodyReadout = ReturnType<typeof playerBreathReadout>;
const modeLabels: Record<BodyReadout["mode"], string> = {
  active: "Awake", camp: "Resting at camp", bed: "Sleeping in bed",
  sleep: "Sleeping here",
  swim: "Swimming", flight: "Flying", glide: "Gliding"
};

export function WildsBodyReadout({ body, onOpenSatchel, onSleep, onWake }: { body: BodyReadout; onOpenSatchel?: () => void; onSleep?: () => void; onWake?: () => void }) {
  const limits = [
    { label: "Fuel", readiness: body.fuelPercent },
    { label: "Strain", readiness: 100 - body.strainPercent },
    { label: "Fatigue", readiness: 100 - .9 * body.fatiguePercent }
  ].sort((left, right) => left.readiness - right.readiness);
  const limiting = limits[0]!.label;
  return <section className="wilds-body-readout" aria-label="Live explorer energy" data-body-mode={body.mode}>
    <header><span><small>Explorer energy</small><strong>{modeLabels[body.mode]} · {body.condition}</strong></span><b>{body.energyPercent.toFixed(1)}%</b></header>
    <div className="wilds-body-energy-bar" role="progressbar" aria-label="Explorer readiness" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Number(body.energyPercent.toFixed(1))} aria-valuetext={`${body.energyPercent.toFixed(1)}% ready; ${limiting.toLowerCase()} is the limiting factor`}>
      <i style={{ width: `${body.energyPercent}%` }} />
    </div>
    <p className="wilds-body-limiting">{limiting} currently sets your readiness.</p>
    <dl>
      <div><dt>Fuel</dt><dd>{body.fuelPercent.toFixed(1)}%</dd></div>
      <div><dt>Strain</dt><dd>{body.strainPercent.toFixed(1)}%</dd></div>
      <div><dt>Fatigue</dt><dd>{body.fatiguePercent.toFixed(1)}%</dd></div>
    </dl>
    <div className="wilds-body-breaths"><strong>{body.remainingDayBreaths.toLocaleString("en-US")} breaths left this Kai day</strong><span>{body.elapsedBreaths.toLocaleString("en-US")} elapsed · {body.effortToday.toFixed(1)} effort today</span></div>
    <details>
      <summary>How energy and rest work</summary>
      <p><strong>Fuel</strong> powers your work. Eat or rest at camp to replenish it.</p>
      <p><strong>Strain</strong> comes from recent exertion. Quiet time eases it, especially at camp or in bed.</p>
      <p><strong>Fatigue</strong> builds while awake. Sleep anywhere to recover, or use a bed for faster recovery. Moving wakes you.</p>
      <p>Breaths follow every Kai pulse, including time away. Each new day renews the breath cycle. Fuel and fatigue carry forward.</p>
    </details>
    <div className="wilds-body-actions">
      {onOpenSatchel ? <button onClick={onOpenSatchel} type="button">Open Satchel</button> : null}
      {(body.mode === 'sleep' || body.mode === 'bed') && onWake ? <button onClick={onWake} type="button">Wake up</button> : onSleep ? <button onClick={onSleep} type="button">Sleep here</button> : null}
    </div>
  </section>;
}

"use client";

import type { CSSProperties } from "react";
import { Navigation2 } from "lucide-react";
import { WILDS_FLAGSHIP_LANDMARKS } from "./wilds-landmarks";
import { compassScale, projectWorldHeadingCompass } from "./world-heading-compass";

const positionStyle = (offsetDegrees: number) => ({
  "--wildz-compass-position": `${50 + offsetDegrees / 1.2}%`
} as CSSProperties);

const scale = compassScale.map(tick => <span
  className={`wildz-direction-compass-tick${tick.degrees % 45 === 0 ? " is-cardinal" : ""}`}
  key={tick.slot} style={positionStyle(tick.slot)}>{tick.label}</span>);

export function WildzDirectionCompass({ heading, x, z }: { heading: number; x: number; z: number }) {
  const compass = projectWorldHeadingCompass({ heading, x, z, landmarks: WILDS_FLAGSHIP_LANDMARKS }, false);
  return <div className="wildz-direction-compass" role="status" aria-label={`Facing ${compass.cardinal}, ${Math.round(compass.degrees)} degrees`}>
    <div aria-hidden="true" className="wildz-direction-compass-track" style={{ transform: `translate3d(${-compass.degrees / 1.2}%,0,0)` }}>
      {scale}
    </div>
    {WILDS_FLAGSHIP_LANDMARKS.map(({ id, name }) => {
      const mark = compass.landmarks.find(item => item.id === id);
      return <div aria-hidden="true" key={id} className="wildz-direction-compass-track"
        style={mark ? { transform: `translate3d(${mark.offsetDegrees / 1.2}%,0,0)` } : { visibility: "hidden" }}>
        <span className="wildz-direction-compass-landmark" style={positionStyle(0)}
          title={mark && `${name} · ${Math.round(mark.distance)}m`}><i />{name}</span>
      </div>;
    })}
    <Navigation2 aria-hidden="true" className="wildz-direction-compass-caret" size={12} strokeWidth={3} />
  </div>;
}

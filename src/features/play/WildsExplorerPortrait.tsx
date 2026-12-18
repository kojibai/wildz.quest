import { shapeOf } from "../wardrobe/atelier";
import { memo, useId } from "react";
import type { WildsExplorerAppearance } from "./wilds-explorer-appearance";
import { projectWildsExplorerAnatomy } from "./wilds-explorer-anatomy";
import { projectWildsExplorerHair } from "./wilds-explorer-hair";

const hairlines: Record<string, string> = {
  "canopy-crop": "M19 46C11 2 82-6 81 46L73 30Q50 23 28 32Z",
  "cloud-sweep": "M18 49Q9 27 24 16L17 17Q36-2 62 7Q86 14 81 48L69 26Q56 38 25 34Z",
  "moss-wave": "M17 49Q7 37 17 24Q14 7 35 11Q47-3 61 8Q83 3 85 29L80 48L70 29Q57 35 45 26Q36 37 26 34Z",
  "ember-coil": "M16 48Q5 40 12 27Q6 11 24 12Q32-2 45 6Q55-4 66 8Q88 4 83 22Q97 32 81 48L72 31Q61 35 54 27Q42 36 34 28L25 34Z",
  "river-braid": "M18 47C9 4 54 0 66 12Q86 18 80 47L71 33L40 22Q34 32 25 36Z",
  "fern-locks": "M16 51C10-9 92-6 83 53L70 32L67 40L53 24L42 35L43 27L28 38L25 32Z"
};

// A small vector view of the same anatomy. No second WebGL context or animation loop.
export const WildsExplorerPortrait = memo(function WildsExplorerPortrait({ identityKey, digest, appearance }: {
  identityKey: string;
  digest: string;
  appearance: WildsExplorerAppearance;
}) {
  const id = useId();
  const face = projectWildsExplorerAnatomy(identityKey);
  const hair = projectWildsExplorerHair(face.fingerprint, appearance.hair, appearance.hairProfile, digest);
  const jaw = face.jaw * 32;
  const locks = hair.profile === "fern-locks";
  return <svg aria-hidden="true" viewBox="0 0 100 100" width="100%" height="100%" data-explorer-cut={hair.profile}>
    <defs>
      <radialGradient id={id} cx=".38" cy=".34" r=".68">
        <stop stopColor="#fff3d2" stopOpacity=".25" /><stop offset=".5" stopColor="#fff" stopOpacity="0" />
        <stop offset="1" stopColor="#270e08" stopOpacity=".43" />
      </radialGradient>
    </defs>
    <path d="M0 103Q2 80 40 77H60Q98 80 100 103" fill={appearance.outfitPrimary}/>
    <path d="M21 102L27 81M79 102L73 81" stroke={appearance.trim ?? appearance.outfitSecondary} strokeWidth="8"/>
    <path d="M39 68V81Q50 94 61 81V68" fill={appearance.skin}/>
    <g transform={`translate(50 48) scale(${face.cheek} ${face.faceHeight})`}>
      <path d="M-30-4C-46-11-36 16-27 11M30-4C46-11 36 16 27 11" fill={appearance.skin}/>
      <path d={`M-31 -2C-32 -45 32 -45 31 -2Q${jaw} 26 5 31Q0 33-5 31Q${-jaw} 26-31-2Z`} fill={appearance.skin}/>
      <ellipse rx="31" ry="32" fill={`url(#${id})`} />
      {[-1, 1].map(side => <g key={side} transform={`translate(${side*face.eyeSpacing*157} 1) scale(${side} 1)`}>
        <path d={`M-6 -7Q0 -11 8 ${-8+face.browTilt*19}`} fill="none" stroke={hair.color} strokeWidth="2.6" strokeLinecap="round"/>
        <ellipse rx={face.eyeSize*199} ry="4.6" fill="#fff7dc"/>
        <circle r="4.3" fill={face.iris}/><circle r="2.7" fill="#171512"/><circle cx={-side*1.4} cy="-1.5" r="1.4" fill="white"/>
        {face.freckles && <path d="M1 8h2M6 10h2M9 7h2" stroke="#572616" strokeOpacity=".48" strokeWidth="2"/>}
      </g>)}
      <path d={`M-2 4L-4 ${face.noseLength*196}Q0 13 4 10`} fill="#532012" fillOpacity=".28"/>
      <path d={`M${-face.mouthWidth*170} 17Q0 24 ${face.mouthWidth*170} 17`} fill="none" stroke="#642b2a" strokeWidth={face.lipFullness*280} strokeLinecap="round"/>
    </g>
    <g fill={hair.color}>
      <path d={hairlines[hair.profile] ?? hairlines["canopy-crop"]}/>
      {locks && <path d="M20 35Q9 55 21 70L18 90Q37 78 25 58ZM80 35Q91 55 79 70L82 90Q63 78 75 58Z"/>}
      {hair.profile === "river-braid" && <path d="M74 30Q90 42 78 53Q90 62 80 71Q88 82 71 95Q76 86 70 77Q65 68 74 60Q68 51 74 30"/>}
      <path d="M25 25Q37 9 57 14Q39 16 25 25" fill="#ffe8bd" opacity=".23"/>
    </g>
    {appearance.headwear && <g fill={appearance.headwear.color} stroke={appearance.headwear.contrast} strokeWidth="1.5">
      <path d={["M18 20L50 14L82 20L50 24Z","M17 22L13 2L34 14L66 14L87 2L83 22L50 17Z",
        "M16 9a34 6 0 1 0 68 0a34 6 0 1 0-68 0Z","M20 24L5 9L13 12L11 1L27 19L73 19L89 1L87 12L95 9L80 24Z",
        "M19 23L15 4L34 13L50 1L66 13L85 4L81 23Q50 18 19 23","M21 24Q2 10 17 1L28 17L72 17L83 1Q98 10 79 24Z"][shapeOf(appearance.headwear.pattern)]}/>
    </g>}
    {appearance.frames && <g stroke={appearance.frames.color} strokeWidth="2.6" fill="none">
      <path d="M45 48h10M17 48h12M71 48h12"/>
      <ellipse cx="37" cy="49" rx="10" ry="8"/><ellipse cx="63" cy="49" rx="10" ry="8"/>
    </g>}
    {appearance.earrings && <path fill={appearance.earrings.color} d="M15 56l4 8-4 8-4-8ZM85 56l4 8-4 8-4-8Z"/>}
  </svg>;
});

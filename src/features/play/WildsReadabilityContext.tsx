"use client";

import { createContext, useContext, useRef, type RefObject, type ReactNode } from "react";
import type { Group } from "three";
import type { WildsReadabilityProfile } from "./wilds-night-readability";

const DAYLIGHT_READABILITY: WildsReadabilityProfile = Object.freeze({
  darkness: 0,
  actorEmissive: 0,
  pathEmissive: 0,
  threatEmissive: 0,
  motionScale: 1
});

const WildsReadabilityContext = createContext<WildsReadabilityProfile>(DAYLIGHT_READABILITY);

// The actor moves between React renders. Share its mounted transform with
// camera cutaways without searching the scene graph each frame.
const CompanionAnchor = createContext<RefObject<Group | null> | null>(null);

export function useWildsCompanionAnchor() {
  return useContext(CompanionAnchor);
}

export function WildsReadabilityProvider({ children, value }: { children: ReactNode; value: WildsReadabilityProfile }) {
  const anchor = useRef<Group | null>(null);
  return <CompanionAnchor.Provider value={anchor}>
    <WildsReadabilityContext.Provider value={value}>{children}</WildsReadabilityContext.Provider>
  </CompanionAnchor.Provider>;
}

export function useWildsReadability() {
  return useContext(WildsReadabilityContext);
}

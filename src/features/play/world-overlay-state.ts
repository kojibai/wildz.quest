import type { CreatureDrawerSnap } from "./creature-drawer";
import type { WildsCommandKey } from "./WildsCommandDock";

export type WorldOverlayOwner =
  | "none"
  | "creation"
  | "map"
  | "trainer"
  | "combat"
  | "dream"
  | "landmark"
  | "settlement"
  | "ecology"
  | "raid"
  | "reward"
  | "ceremony"
  | "memorial"
  | "profile"
  | "talk"
  | "market"
  | "wallet"
  | "command"
  | "multiplayer";
export type WorldOverlayState = Readonly<{
  drawerSnap: CreatureDrawerSnap;
  toolsOpen: boolean;
  panelKey: WildsCommandKey | null;
  exclusiveOwner: WorldOverlayOwner;
}>;

export type WorldOverlayEvent =
  | { type: "drawer"; snap: CreatureDrawerSnap }
  | { type: "tools"; open: boolean }
  | { type: "panel"; key: WildsCommandKey | null }
  | { type: "exclusive"; owner: WorldOverlayOwner }
  | { type: "viewport-change" }
  | { type: "dismiss" };

export const initialWorldOverlayState: WorldOverlayState = Object.freeze({
  drawerSnap: "closed", toolsOpen: false, panelKey: null, exclusiveOwner: "none"
});

/** Keep the scene mounted while full-screen browsing surfaces own the view. */
export function shouldSuspendWildsWorld(owner: WorldOverlayOwner, panelKey: WildsCommandKey | null, mapOpen: boolean, studioVisible = false) {
  return (owner === "map" && mapOpen) || owner === "dream" || owner === "market" || owner === "ceremony"
    || (owner === "profile" && studioVisible)
    || (owner === "command" && (panelKey === "vault" || panelKey === "journal"));
}

export function reduceWorldOverlay(state: WorldOverlayState, event: WorldOverlayEvent): WorldOverlayState {
  if (event.type === "dismiss" || event.type === "viewport-change") return initialWorldOverlayState;
  if (event.type === "exclusive") return { ...initialWorldOverlayState, exclusiveOwner: event.owner };
  if (state.exclusiveOwner !== "none") return state;
  if (event.type === "drawer") return { ...state, drawerSnap: event.snap, toolsOpen: false, panelKey: null };
  if (event.type === "tools") return { ...state, drawerSnap: "closed", toolsOpen: event.open, panelKey: null };
  return { ...state, drawerSnap: "closed", toolsOpen: false, panelKey: event.key };
}

// The campaign reads panel ownership. Only controls need to render each drawer
// snap. Both snapshots come from the same reducer and change atomically.
export type WorldOverlayStage = Omit<WorldOverlayState, "drawerSnap"> & {
  subscribe: (notify: () => void) => () => void;
  readControls: () => WorldOverlayState;
};

export function createWorldOverlayStore() {
  let controls = initialWorldOverlayState;
  const listeners = new Set<() => void>();
  const subscribe = (notify: () => void) => {
    listeners.add(notify);
    return () => { listeners.delete(notify); };
  };
  const readControls = () => controls;
  const stageSnapshot = (): WorldOverlayStage => ({
    subscribe, readControls, toolsOpen: controls.toolsOpen,
    panelKey: controls.panelKey, exclusiveOwner: controls.exclusiveOwner
  });
  let stage = stageSnapshot();
  const reduce = (event: WorldOverlayEvent) => {
    const next = reduceWorldOverlay(controls, event);
    const stageChanged = stage.panelKey !== next.panelKey || stage.toolsOpen !== next.toolsOpen
      || stage.exclusiveOwner !== next.exclusiveOwner;
    if (!stageChanged && controls.drawerSnap === next.drawerSnap) return;
    controls = next;
    if (stageChanged) stage = stageSnapshot();
    listeners.forEach(notify => notify());
  };
  return { subscribe, readControls, readStage: () => stage, reduce };
}

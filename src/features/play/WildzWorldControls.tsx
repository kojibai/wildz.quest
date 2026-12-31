"use client";

import { memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type MutableRefObject, type RefObject } from "react";
import { newestTrailAddition } from "./trail-card-index";
import { Flame, Mountain } from "lucide-react";
import { TrailTalkShortcut } from "./TrailTalkShortcut";
import shortcuts from "./WildsTrailShortcuts.module.css";
import { useBuildGesture } from "./creation/use-build-gesture";
import { WildsNourishmentPill, type WildsNourishmentPillProps } from './WildsNourishmentPill';
import { Icons } from "@/components/icons";
import type { WildzCardSort } from "./card-sort";
import type { PlayState, WildsInput } from "./game-state";
import type { PortableCardAsset } from "./portable-card";
import type { WildsAudioCue } from "./wilds-audio";
import { canRestoreFocus } from "./focus-recovery";
import { indexVaultCompanions, projectVaultCompanionRoster, rosterLifeConditions } from "./vault-companion-roster";
import { WildsCommandDock, type WildsCommandItem, type WildsCommandKey } from "./WildsCommandDock";
import { WildsCompanionCommand as CompanionCommand } from "./WildsCompanionCommand";
import { WildzCreatureDrawer } from "./WildzCreatureDrawer";
import { WildzDpad as Dpad } from "./WildzDpad";
import type { WildsMovementMode } from "./wilds-movement";
import type { WorldOverlayEvent, WorldOverlayOwner, WorldOverlayStage, WorldOverlayState } from "./world-overlay-state";
import { WILDS_FLIGHT_RELAUNCH_ENERGY, WILDS_GLIDE_RELAUNCH_ENERGY, type WildsAerialMode } from "./wilds-aerial-traversal";
import type { WildsTraversalCapability } from "./wilds-traversal-capabilities";
import type { WildsAquaticPresentation } from "./wilds-aquatic-presentation";
import { projectCreatureCapabilityIdentity } from "./creature-capability-identity";
import { emptyAdventureCondition } from "./adventure/card-condition";
import { WildsCapabilityControls as CapabilityControls } from "./WildsCapabilityControls";
import { projectWildsCapabilityControls, projectWildsQuickCapabilityControls, type WildsProjectedCapabilityControl } from "./wilds-world-capability-controls";
import type { WildsCapabilityContext } from "./wilds-world-capability-context";
import type { WildsWorldCapabilityFamily } from "./wilds-world-capability-registry";
import { projectWildsTraversalStatus } from "./wilds-traversal-status";
import { WILDS_POWERED_FLIGHT_CRUISE_CLEARANCE, type WildsVerticalTraversalIntent, type WildsVerticalTraversalState } from "./wilds-vertical-traversal";
import { projectWildsFlightObstruction } from "./wilds-flight-obstruction";
import type {WildsEquipmentControls} from './wilds-equipment-controls';
import { WildsPlayerActionPad as ActionPad, type WildsPlayerHand, type WildsPlayerHandIntent } from "./WildsPlayerActionPad";

const ignore = () => {};
const DEFAULT_VERTICAL_READOUT = { layer: "ground", value: 0, safeMin: 0, safeMax: 0, blockerId: null } as const;

const WildsCompanionCommand = memo(CompanionCommand);
// Steering lives in the pad and its refs. Player translation alone does
// not change its controls. A mode change or cancellation still reaches it.
const WildzDpad = memo(Dpad);
const WildsPlayerActionPad = memo(ActionPad);
const WildsCapabilityControls = memo(CapabilityControls);
const SatchelCounts = memo(function SatchelCounts(materialCounts: { hay: number; timber: number; stone: number }) {
  return (
    <span aria-hidden="true" className="wildz-construction-counts">
      <b key={`hay-${materialCounts.hay}`}><Icons.products size={11} />{materialCounts.hay}</b>
      <b key={`timber-${materialCounts.timber}`}><Icons.timber size={11} />{materialCounts.timber}</b>
      <b key={`stone-${materialCounts.stone}`}><Icons.quarry size={11} />{materialCounts.stone}</b>
    </span>
  );
});

// Preserve the presence of optional controls. A held gesture must call the
// latest committed handler even if the pad itself did not render this frame.
type ControlEvent<Args extends unknown[]> = (...args: Args) => void;
function useStableEvent<Args extends unknown[]>(handler: ControlEvent<Args>): ControlEvent<Args>;
function useStableEvent<Args extends unknown[]>(handler?: ControlEvent<Args>): ControlEvent<Args> | undefined;
function useStableEvent<Args extends unknown[]>(handler?: ControlEvent<Args>) {
  const current = useRef(handler);
  useLayoutEffect(() => { current.current = handler; }, [handler]);
  const invoke = useCallback((...args: Args) => current.current?.(...args), []);
  return handler && invoke;
}

const noSubscription = () => ignore;

// Keep the memoized roster reader in its own scope. Otherwise successive
// companion and movement callbacks can retain one another's HUD renders.
function useMemberProjector(
  activeAssetId: string | null,
  newAssetId: string | null,
  companionProgress: PlayState["companionProgress"],
  cardConditions: PlayState["adventureConditions"]
) {
  return useCallback((asset: PortableCardAsset) => projectVaultCompanionRoster({
    inventory: [asset], companionProgress, cardConditions, activeAssetId, newAssetId
  })[0], [activeAssetId, cardConditions, companionProgress, newAssetId]);
}

// Badge creation and expiry should never schedule another world render.
function useRosterArrival(cards: readonly PortableCardAsset[], clear?: MutableRefObject<(() => void) | null>) {
  const prior = useRef(cards);
  const [arrival, setArrival] = useState<string | null>(null);
  useImperativeHandle(clear, () => () => setArrival(null), []);
  useEffect(() => {
    if (prior.current === cards) return;
    const newest = newestTrailAddition(prior.current, cards);
    prior.current = cards;
    if (newest) setArrival(newest.id);
  }, [cards]);
  useEffect(() => {
    if (!arrival) return;
    const timeout = window.setTimeout(() => {
      setArrival(current => current === arrival ? null : current);
    }, 6_000);
    return () => window.clearTimeout(timeout);
  }, [arrival]);
  return arrival;
}

export function WildzWorldControls({
  capabilityControls: suppliedCapabilityControls,
  onBeginConstruction,
  onOpenCreation,
  onOpenCrew,
  onOpenMarket, onTalk, onTalkPreview, onPrepareTalk,
  buildingActive=false,
  nearbyCards,
  activeCard,
  companionProgress,
  cardConditions,
  cameraHeadingRef,
  steeringRef,
  movementMode,
  cardOrder,
  commandItems,
  materialCounts = { hay: 0, timber: 0, stone: 0 },
  nourishment,
  onJump,
  onJumpKick,
  ledgeStage,
  ledgeNearby = false,
  crouched,
  onCrouch,
  onHandAction,
  onHandGuide, onPadMotion,
  equipment,
  dismissSignal,
  exclusiveOwner,
  overlayState: overlay,
  overlayDispatch,
  gestureCancelSignal,
  clearRosterArrival,
  newRosterAssetId,
  commandOrigin,
  onCardOrderChange,
  onInput,

  onSelectCard,
  onRest,
  bedSleep,
  capabilityContexts,
  onKindle, fireAction, onTeleport, onEcho,
  onRequestCapability = ignore,
  onAudioCue,
  aerialEnergy,
  aerialMode,
  aquaticPresentation,
  verticalIntentRef: suppliedVerticalIntentRef,
  verticalReadout = DEFAULT_VERTICAL_READOUT,
  traversalCapabilities,
  onAerialToggle: _onAerialToggle
}: {
  onBeginConstruction?:()=>void;
  onOpenCreation?:()=>void;
  onOpenMarket?: (origin: HTMLButtonElement) => void;
  onPrepareTalk?:()=>void;
  onTalkPreview?: (words:string)=>void;
  onTalk?: (origin: HTMLButtonElement, message?:string) => void;
  onOpenCrew?: () => void;
  buildingActive?:boolean;
  nearbyCards: readonly PortableCardAsset[];
  activeCard: PortableCardAsset | null;
  companionProgress: PlayState["companionProgress"];
  cardConditions: PlayState["adventureConditions"];
  cameraHeadingRef: RefObject<number>;
  steeringRef?: MutableRefObject<boolean>;
  movementMode: WildsMovementMode;
  cardOrder: WildzCardSort;
  commandItems: readonly WildsCommandItem[];
  materialCounts?: Readonly<{ hay: number; timber: number; stone: number }>;
  nourishment?: WildsNourishmentPillProps;
  equipment?:WildsEquipmentControls;
  onJump?: () => void;
  onJumpKick?: (hand:WildsPlayerHand) => void;
  ledgeStage?: 'hang' | 'mantle' | null;
  ledgeNearby?: boolean;
  crouched?: boolean;
  onCrouch?: () => void;
  onPadMotion?: (motion: import("./wilds-player-actions").PadMotion) => void;
  onHandGuide?: (hand: WildsPlayerHand, guide: import("./wilds-player-actions").HandGuide) => void;
  onHandAction?: (hand: WildsPlayerHand, intent: WildsPlayerHandIntent) => void;
  dismissSignal: number;
  exclusiveOwner: WorldOverlayOwner;
  overlayState: WorldOverlayState | WorldOverlayStage;
  overlayDispatch: (event: WorldOverlayEvent) => void;
  gestureCancelSignal: number;
  clearRosterArrival?: MutableRefObject<(() => void) | null>;
  newRosterAssetId?: string | null;
  commandOrigin?: MutableRefObject<HTMLElement | null>;
  onCardOrderChange: (order: WildzCardSort) => void;
  onInput: (input: WildsInput, immediate?: boolean) => void;
  onMovementModeChange: (mode: WildsMovementMode) => void;
  onSelectCard: (assetId: string) => void;
  onRest: () => void;
  bedSleep?: Readonly<{ sleeping: boolean; onToggle: () => void }>;
  capabilityControls?: readonly WildsProjectedCapabilityControl[];
  capabilityContexts?: ReadonlyMap<WildsWorldCapabilityFamily, WildsCapabilityContext>;
  fireAction?: string;
  onKindle?: () => void;
  onEcho?: () => void;
  onTeleport?: () => void;
  onRequestCapability?: (family: WildsWorldCapabilityFamily) => void;
  onAudioCue?: (cue: WildsAudioCue) => void;
  aerialEnergy: number;
  aerialMode: WildsAerialMode;
  aquaticPresentation?: WildsAquaticPresentation;
  verticalIntentRef?: MutableRefObject<WildsVerticalTraversalIntent>;
  verticalReadout?: Readonly<{ layer: WildsVerticalTraversalState["layer"]; value: number; safeMin: number; safeMax: number; blockerId: string | null }>;
  traversalCapabilities: readonly WildsTraversalCapability[];
  onAerialToggle: () => void;
}) {
  const readControls = "readControls" in overlay ? overlay.readControls : () => overlay;
  const overlayState = useSyncExternalStore(
    "subscribe" in overlay ? overlay.subscribe : noSubscription, readControls, readControls
  );
  const changeCardOrder = useStableEvent(onCardOrderChange);
  const fallbackVerticalIntentRef = useRef<WildsVerticalTraversalIntent>(0);
  const verticalIntentRef = suppliedVerticalIntentRef ?? fallbackVerticalIntentRef;
  const selectCard = useStableEvent(onSelectCard);
  const requestCapability = useStableEvent(onRequestCapability);
  const padJump = useStableEvent(onJump);
  const padJumpKick = useStableEvent(onJumpKick);
  const padCrouch = useStableEvent(onCrouch);
  const padHandAction = useStableEvent(onHandAction);
  const padHandGuide = useStableEvent(onHandGuide);
  const padPadMotion = useStableEvent(onPadMotion);
  const forwardInput = useStableEvent(onInput);
  const toggleBedSleep = useStableEvent(bedSleep?.onToggle ?? ignore);
  const rest = useStableEvent(onRest);
  const drawerOriginRef = useRef<HTMLElement | null>(null);
  const companionCommandRef = useRef<HTMLButtonElement | null>(null);
  const commandReady = useCallback((button: HTMLButtonElement | null) => {
    companionCommandRef.current = button;
  }, []);
  const drawerFocusFrameRef = useRef<number | null>(null);
  const previousDrawerSnapRef = useRef<"closed" | "preview" | "expanded">("closed");
  const padDirection = useRef({x:0,z:0});
  const pendingDrawerOriginRestoreRef = useRef(false);
  const controlsEnabled = (exclusiveOwner === "none" || exclusiveOwner === "command")
    && (overlayState.exclusiveOwner === "none" || overlayState.exclusiveOwner === "command");
  const panelOpen = exclusiveOwner === "command" && overlayState.panelKey !== null;
  const worldHomesEnabled = exclusiveOwner === "none" && controlsEnabled && !panelOpen;
  const movementHomeBlocked = exclusiveOwner !== "none" || panelOpen;
  const toolsHomeBlocked = exclusiveOwner !== "none" && exclusiveOwner !== "command";
  const companionHomeBlocked = exclusiveOwner !== "none" || panelOpen;
  const controlledDrawerSnap = worldHomesEnabled ? overlayState.drawerSnap : "closed";
  const hasFlight = traversalCapabilities.includes("flight");
  const hasGlide = traversalCapabilities.includes("glide");
  const flightStatus = aerialMode === "glide"
    ? aerialEnergy <= 0
      ? "Glide energy spent · descending to land"
      : `Glide energy · ${aerialEnergy}%`
    : hasFlight
      ? aerialMode === "flight" && aerialEnergy <= 25
        ? `Flight energy low · ${aerialEnergy}%`
        : aerialMode === "ground" && aerialEnergy < 100
          ? aerialEnergy < WILDS_FLIGHT_RELAUNCH_ENERGY
            ? `Recharge on the ground · ${aerialEnergy}%`
            : `Flight ready · ${aerialEnergy}%`
          : aerialMode === "flight"
            ? `Flight energy · ${aerialEnergy}%`
            : null
      : hasGlide && aerialEnergy < 100
        ? aerialEnergy < WILDS_GLIDE_RELAUNCH_ENERGY
          ? `Glide recharging · ${aerialEnergy}%`
          : `Glide ready · ${aerialEnergy}%`
        : null;
  const handleInput = useCallback((input: WildsInput, immediate?: boolean) => {
    if (worldHomesEnabled) forwardInput(input, immediate);
  }, [forwardInput, worldHomesEnabled]);
  const handleToolsOpenChange = useCallback((open: boolean) => {
    if (!toolsHomeBlocked) overlayDispatch({ type: "tools", open });
  }, [overlayDispatch, toolsHomeBlocked]);
  const handlePanelKeyChange = useCallback((key: WildsCommandKey | null) => {
    if (!toolsHomeBlocked) overlayDispatch({ type: "panel", key });
  }, [overlayDispatch, toolsHomeBlocked]);
  const restoreDrawerOrigin = useCallback(() => {
    if (drawerFocusFrameRef.current !== null) window.cancelAnimationFrame(drawerFocusFrameRef.current);
    drawerFocusFrameRef.current = window.requestAnimationFrame(() => {
      drawerFocusFrameRef.current = null;
      if (canRestoreFocus(drawerOriginRef.current)) drawerOriginRef.current.focus();
    });
  }, []);
  useEffect(() => () => {
    if (drawerFocusFrameRef.current !== null) window.cancelAnimationFrame(drawerFocusFrameRef.current);
  }, []);
  useEffect(() => {
    if (previousDrawerSnapRef.current !== "closed" && controlledDrawerSnap === "closed") {
      pendingDrawerOriginRestoreRef.current = true;
    }
    previousDrawerSnapRef.current = controlledDrawerSnap;
    if (!pendingDrawerOriginRestoreRef.current || !worldHomesEnabled || companionHomeBlocked) return;
    pendingDrawerOriginRestoreRef.current = false;
    restoreDrawerOrigin();
  }, [companionHomeBlocked, controlledDrawerSnap, restoreDrawerOrigin, worldHomesEnabled]);
  const handleDrawerSnapChange = useCallback((snap: "closed" | "preview" | "expanded") => {
    if (companionHomeBlocked) return;
    overlayDispatch({ type: "drawer", snap });
  }, [companionHomeBlocked, overlayDispatch]);
  const handleRequestDrawer = useCallback((snap: "preview" | "expanded") => {
    if (!worldHomesEnabled) return;
    drawerOriginRef.current = companionCommandRef.current;
    overlayDispatch({ type: "drawer", snap });
  }, [overlayDispatch, worldHomesEnabled]);
  const handleSelectCard = useCallback((assetId: string) => {
    if (worldHomesEnabled) selectCard(assetId);
  }, [selectCard, worldHomesEnabled]);
  const handleRest = useCallback(() => {
    if (worldHomesEnabled) rest();
  }, [rest, worldHomesEnabled]);
  const handleTrainCharacter = useCallback((familyId: string, assetId: string) => {
    if (worldHomesEnabled) forwardInput({ type: "train", cardId: familyId, assetId, at: new Date().toISOString() });
  }, [forwardInput, worldHomesEnabled]);
  const handleOpenActiveCardInVault = useCallback(() => {
    if (!worldHomesEnabled) return;
    overlayDispatch({ type: "panel", key: "vault" });
  }, [overlayDispatch, worldHomesEnabled]);
  const handleOpenConstruction = useCallback(() => {
    if (!worldHomesEnabled) return;
    if(onOpenCreation){onOpenCreation();return;}
    if(onBeginConstruction){onBeginConstruction();return;}
    overlayDispatch({ type: "panel", key: "construction" });
  }, [onBeginConstruction, onOpenCreation, overlayDispatch, worldHomesEnabled]);
  const buildGesture=useBuildGesture(handleOpenConstruction,gestureCancelSignal);
  const handleBedSleep = useCallback(() => {
    if (worldHomesEnabled && bedSleep) toggleBedSleep();
  }, [bedSleep, toggleBedSleep, worldHomesEnabled]);
  const verticalControlsVisible = aerialMode === "flight" || aerialMode === "glide" || aquaticPresentation?.mode === "swim";
  const stopVerticalIntent = useCallback(() => {
    verticalIntentRef.current = 0;
  }, [verticalIntentRef]);
  function startVerticalIntent(intent: WildsVerticalTraversalIntent) {
    if (worldHomesEnabled && verticalControlsVisible) verticalIntentRef.current = intent;
  }
  useEffect(() => {
    if (!worldHomesEnabled || !verticalControlsVisible) stopVerticalIntent();
  }, [stopVerticalIntent, verticalControlsVisible, worldHomesEnabled]);
  useEffect(() => {
    const stop = () => stopVerticalIntent();
    window.addEventListener("blur", stop);
    document.addEventListener("visibilitychange", stop);
    return () => {
      window.removeEventListener("blur", stop);
      document.removeEventListener("visibilitychange", stop);
    };
  }, [stopVerticalIntent]);
  useEffect(() => {
    stopVerticalIntent();
  }, [gestureCancelSignal, stopVerticalIntent]);
  const lifeConditions = useMemo(() => rosterLifeConditions(cardConditions), [cardConditions]);
  const { members, carousel } = useMemo(() => indexVaultCompanions(nearbyCards, lifeConditions), [nearbyCards, lifeConditions]);
  const activeId = activeCard?.id ?? null;
  const selection = useMemo(() => carousel(activeId), [carousel, activeId]);
  const arrival = useRosterArrival(nearbyCards, clearRosterArrival);
  const projectMember = useMemberProjector(activeId, newRosterAssetId === undefined ? arrival : newRosterAssetId, companionProgress, cardConditions);
  const companionRoster = useMemo(() => {
    const selected = selection.activeId === activeId && members[selection.position - 1];
    const entry = selected && projectMember(selected);
    return entry ? [entry] : [];
  }, [activeId, members, projectMember, selection]);
  const capabilityControls = useMemo(() => suppliedCapabilityControls ?? (activeCard
    ? projectWildsQuickCapabilityControls(
        projectWildsCapabilityControls(activeCard, cardConditions[activeCard.id] ?? emptyAdventureCondition(activeCard.id))
      )
    : []), [suppliedCapabilityControls, activeCard, cardConditions]);
  const quickActionCount = capabilityControls.length + Number(!!onEcho) + Number(!!onTeleport) + Number(!!onKindle) + 1 + Number(Boolean(nourishment)) + Number(Boolean(bedSleep)) + (verticalControlsVisible ? 2 : 0);
  const showShortcuts = worldHomesEnabled && !buildingActive && !overlayState.toolsOpen && controlledDrawerSnap === "closed";
  const activeEntry = companionRoster.find((entry) => entry.active) ?? null;
  const swimSpecialty = useMemo(() => {
    if (!activeCard) return "aquatic movement";
    const specialties = projectCreatureCapabilityIdentity(activeCard).specialties;
    const specialty = specialties.find((candidate) => candidate.family === "swim")
      ?? specialties.find((candidate) => candidate.family === "dive")
      ?? specialties.find((candidate) => candidate.family === "current");
    if (!specialty) return "aquatic movement";
    const family = specialty.family[0]!.toUpperCase() + specialty.family.slice(1);
    return `${family} control ${specialty.control}`;
  }, [activeCard]);
  const aquaticStatus = aquaticPresentation?.mode === "swim" && activeEntry
    ? `Swimming with ${activeEntry.name} · ${swimSpecialty}`
    : aquaticPresentation?.mode === "blocked"
      ? "Deep water · lead with a swimmer"
      : aquaticPresentation?.mode === "wade"
        ? "Shallow water · wading"
        : null;
  const traversalStatus = ledgeStage === 'hang' ? 'Ledge held · Jump to pull up' : ledgeStage === 'mantle' ? 'Pulling up' : projectWildsTraversalStatus({
    aerialMode,
    aquaticMode: aquaticPresentation?.mode ?? "land",
    aquaticStatus,
    flightStatus
  });
  const flightObstruction = projectWildsFlightObstruction(verticalReadout.blockerId);
  const clearAirClimb = verticalReadout.layer === "air"
    && aerialMode === "flight"
    && !flightObstruction
    && verticalReadout.value < WILDS_POWERED_FLIGHT_CRUISE_CLEARANCE - .05
      ? Math.max(0, Math.min(100, Math.round(verticalReadout.value / WILDS_POWERED_FLIGHT_CRUISE_CLEARANCE * 100)))
      : null;
  const verticalStatus = ledgeStage === 'hang' ? 'Move sideways to shimmy · Crouch to drop' : ledgeStage ? null : verticalReadout.layer === "air"
    ? flightObstruction
      ? `${verticalReadout.value.toFixed(1)} m altitude · ${flightObstruction.label} · ${flightObstruction.guidance}`
      : clearAirClimb !== null
        ? `${verticalReadout.value.toFixed(1)} m altitude · clear-air climb ${clearAirClimb}%`
      : aerialMode === "glide"
        ? `${verticalReadout.value.toFixed(1)} m altitude · Glide ceiling ${verticalReadout.safeMax.toFixed(1)} m`
      : `${verticalReadout.value.toFixed(1)} m altitude · open sky to ${verticalReadout.safeMax.toFixed(1)} m`
    : verticalReadout.layer === "water" && aquaticPresentation
      ? `${verticalReadout.value.toFixed(1)} m deep · safe ${(aquaticPresentation.waterDepth - verticalReadout.safeMax).toFixed(1)}–${(aquaticPresentation.waterDepth - verticalReadout.safeMin).toFixed(1)} m`
      : ledgeNearby && aquaticPresentation?.mode !== 'swim' ? 'Jump toward the ledge to catch it' : null;

  return (
    <section className={`wildz-world-controls${panelOpen ? " is-panel-open" : ""}${buildingActive ? " is-building" : ""}`} aria-label="World controls">
      <div aria-hidden={movementHomeBlocked} className="wildz-movement-home" inert={movementHomeBlocked ? true : undefined}>
        <div className="wildz-quick-utilities" aria-label="Quick utilities">
          {traversalCapabilities.includes("swim") || traversalCapabilities.includes("climb") ? (
            <div className="wildz-passive-capabilities" aria-label="Active companion passive abilities">
              {traversalCapabilities.includes("swim") ? <span role="img" aria-label="Automatic swimming" title="Your active companion can swim in deep water automatically."><Icons.swim aria-hidden="true" size={13} /></span> : null}
              {traversalCapabilities.includes("climb") ? <span role="img" aria-label="Automatic climbing" title="Your active companion can climb suitable terrain automatically."><Icons.climb aria-hidden="true" size={13} /></span> : null}
            </div>
          ) : null}
          <div className={`wildz-utility-actions${quickActionCount % 2 ? " has-odd-actions" : ""}`}>
          {bedSleep ? <button aria-label={bedSleep.sleeping ? "Wake up" : "Sleep in bed"} className="wildz-bed-sleep-control" title={bedSleep.sleeping ? "Wake up" : "Sleep in bed"} disabled={!worldHomesEnabled} onClick={handleBedSleep} type="button"><Icons.sleep aria-hidden="true" size={20} /></button> : null}
          <WildsCapabilityControls
            activeAerialMode={aerialMode}
            contexts={capabilityContexts}
            controls={capabilityControls}
            enabled={worldHomesEnabled}
            onRequest={requestCapability}
          />
          {onEcho && <button type="button" className="wilds-capability-control"
            aria-label="Listen for a hidden cave" title="Listen for a hidden cave" disabled={!worldHomesEnabled} onClick={onEcho}>
            <Mountain size={21} aria-hidden="true" color="#ffd493"/>
          </button>}
          {onKindle && <button type="button" className="wilds-capability-control wilds-ember-control"
            aria-label={fireAction} title={fireAction} disabled={!worldHomesEnabled} onClick={onKindle}>
            <Flame size={21} aria-hidden="true" color="#ffcf82" fill="#ee783655"/>
          </button>}
          {onTeleport && <button type="button" className="wilds-capability-control wilds-teleport-control"
            aria-label="Teleport. Choose a destination on your map" title="Teleport" disabled={!worldHomesEnabled} onClick={onTeleport}>
            <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.55" aria-hidden="true">
              <ellipse cx="12" cy="12" rx="6.6" ry="10" transform="rotate(28 12 12)"/>
              <ellipse cx="12" cy="12" rx="10.8" ry="3.3" transform="rotate(-18 12 12)" stroke="#97ffe2"/>
              <path d="M12 6.3 14 12 12 17.7 10 12Z" fill="#fff6bd" stroke="none"/>
            </svg>
          </button>}
          {verticalControlsVisible ? <div aria-label="Vertical traversal controls" className="wildz-vertical-controls">
            <button
              aria-label={verticalReadout.layer === "water" ? "Ascend toward the water surface" : "Ascend"}
              disabled={!worldHomesEnabled}
              onBlur={stopVerticalIntent}
              onKeyDown={(event) => { if (event.key === " " || event.key === "Enter") startVerticalIntent(1); }}
              onKeyUp={stopVerticalIntent}
              onLostPointerCapture={stopVerticalIntent}
              onPointerCancel={stopVerticalIntent}
              onPointerDown={(event) => {
                startVerticalIntent(1);
                try { event.currentTarget.setPointerCapture?.(event.pointerId); } catch { /* intent remains valid without capture */ }
              }}
              onPointerUp={stopVerticalIntent}
              style={{ touchAction: "none" }}
              type="button"
            ><Icons.chevronUp size={18} /></button>
            <button
              aria-label={verticalReadout.layer === "water" ? "Descend toward the seabed" : "Descend"}
              disabled={!worldHomesEnabled}
              onBlur={stopVerticalIntent}
              onKeyDown={(event) => { if (event.key === " " || event.key === "Enter") startVerticalIntent(-1); }}
              onKeyUp={stopVerticalIntent}
              onLostPointerCapture={stopVerticalIntent}
              onPointerCancel={stopVerticalIntent}
              onPointerDown={(event) => {
                startVerticalIntent(-1);
                try { event.currentTarget.setPointerCapture?.(event.pointerId); } catch { /* intent remains valid without capture */ }
              }}
              onPointerUp={stopVerticalIntent}
              style={{ touchAction: "none" }}
              type="button"
            ><Icons.chevronDown size={18} /></button>
          </div> : null}
          <button aria-label="Open creature crew" className="wildz-crew-control" title="Creature crew" disabled={!worldHomesEnabled} onClick={onOpenCrew} type="button"><Icons.roam aria-hidden="true" size={21} /></button>
          {nourishment ? <WildsNourishmentPill {...nourishment} enabled={worldHomesEnabled} cancelSignal={gestureCancelSignal} /> : null}
          </div>
          {traversalStatus || verticalStatus ? (
            <div className="wildz-travel-readouts">
              {verticalStatus ? <span aria-live="polite" className="wildz-vertical-status">{verticalStatus}</span> : null}
              {traversalStatus ? <span aria-live="polite" className={`wildz-flight-status wildz-traversal-status${aerialEnergy <= 25 ? " is-low" : ""}`}>{traversalStatus}</span> : null}
            </div>
          ) : null}
        </div>
        <WildzDpad
          worldKeys
          analogFoot={aerialMode === "ground" && aquaticPresentation?.mode !== "swim" && !crouched && !ledgeStage}
          cameraHeadingRef={cameraHeadingRef}
          steeringRef={steeringRef} padDirection={padDirection}
          cancelSignal={gestureCancelSignal}
          movementMode={movementMode}
          onInput={handleInput}
        />
      </div>

      <div aria-hidden={movementHomeBlocked} className="wildz-construction-home wildz-quick-utilities" inert={movementHomeBlocked ? true : undefined}>
          {!ledgeStage && (equipment?.mode==='bow'||equipment?.mode==='rifle')?<div className="wildz-equipment-reticle" aria-hidden="true"><span/></div>:null}<WildsPlayerActionPad padDirection={padDirection} onPadMotion={padPadMotion} equipment={equipment} enabled={worldHomesEnabled} cancelSignal={gestureCancelSignal} onJump={padJump} onJumpKick={padJumpKick} onHandAction={padHandAction} onHandGuide={padHandGuide} crouched={crouched} onCrouch={padCrouch} ledgeStage={ledgeStage} />
          <button
            aria-label={`${onOpenCreation ? "Create with creatures" : "Open Living Construction"}. Satchel has ${materialCounts.hay} hay, ${materialCounts.timber} timber, and ${materialCounts.stone} stone`}
            className="wildz-construction-control"
            disabled={!worldHomesEnabled}
            {...buildGesture}
            style={{touchAction:"none"}}
            title={onOpenCreation ? "Create with creatures · tap or swipe up" : "Living Construction · tap or swipe up"}
            type="button"
          >
            <SatchelCounts hay={materialCounts.hay} timber={materialCounts.timber} stone={materialCounts.stone} />
          </button>
      </div>

      <div aria-hidden={toolsHomeBlocked} className="wildz-tools-home" inert={toolsHomeBlocked ? true : undefined}>
        {onOpenMarket && !buildingActive && <button type="button" className={`${shortcuts.shortcut} ${shortcuts.market}`}
          style={showShortcuts ? undefined : {display:"none"}} aria-label="Open Market" aria-haspopup="dialog"
          onClick={event => { if (showShortcuts) onOpenMarket(event.currentTarget); }}>
          <Icons.store aria-hidden="true" strokeWidth={1.65} />
        </button>}
        <WildsCommandDock
          items={commandItems}
          toolsOpen={controlsEnabled && overlayState.toolsOpen}
          panelKey={controlsEnabled ? overlayState.panelKey : null}
          onToolsOpenChange={handleToolsOpenChange}
          onPanelKeyChange={handlePanelKeyChange}
          commandOrigin={commandOrigin}
          dismissSignal={dismissSignal}
          exclusiveOwner={exclusiveOwner}
        />
        {onTalk && activeEntry && !buildingActive && showShortcuts && <TrailTalkShortcut
          key={activeEntry.asset.id} name={activeEntry.name} open={onTalk} prepare={onPrepareTalk} preview={onTalkPreview}/>}
      </div>

      <div aria-hidden={companionHomeBlocked} className="wildz-companion-home" inert={companionHomeBlocked ? true : undefined}>
        <WildzCreatureDrawer
          cardOrder={cardOrder}
          entries={companionRoster}
          members={members}
          onAudioCue={worldHomesEnabled ? onAudioCue : undefined}
          projectMember={projectMember}
          onCardOrderChange={changeCardOrder}
          onSelectCard={handleSelectCard}
          snap={controlledDrawerSnap}
          onSnapChange={handleDrawerSnapChange}
        />
        <WildsCompanionCommand
          activeEntry={activeEntry}
          carousel={selection}
          cancelSignal={gestureCancelSignal}
          entries={companionRoster}
          onCommandButtonReady={commandReady}
          onRequestDrawer={handleRequestDrawer}
          onTrainCharacter={handleTrainCharacter}
          onRecoverCharacter={handleRest}
          onViewInVault={handleOpenActiveCardInVault}
          onAudioCue={worldHomesEnabled ? onAudioCue : undefined}
          onSelectCard={handleSelectCard}
        />
      </div>
    </section>
  );
}

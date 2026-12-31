"use client";
import type { WildsStructureSupport } from "./wilds-structure-support";
import { projectWorldPoint } from "./wilds-world-frame";
import { frameHeight } from "./wilds-addressed-terrain";

import { createFieldSession } from "./wilds-field-reaction";
import { trailCard, trailTravelCard } from "./trail-card-index";
import { followCompanionLight } from "./wilds-companion-light";
import { HandLightSocket } from "./WildsLantern";
import { WildsBonfire } from "./WildsTrailFire";
import type { TrailLight } from "./wilds-trail-light";
import {useFieldLook} from "../wardrobe/use-field-look";
import { craftsmanship, type Look } from "../wardrobe/styles";
import { recordWildsPassage } from "./wilds-environment-response";
import { wildsFieldForScene } from "./use-wilds-foliage-breeze";
import { createSupportPresence, writeSupportPresence } from "./wilds-support-presence";
import { createTrailWeather, shelterGlance, trailWeatherAt } from "./wilds-fauna-weather";
import { wildsEcologyView } from "./wilds-nearby-ecology";
import { createTrailPause, writeTrailPause } from "./trail-pause";
import { trailFormation, trailCharacter, trailCheckIn, trailOutlook, trailWildlifeGaze, writeTrailLead } from "./companion-presence";
import { FlightWake, GroveVine, WildsAbilityWake } from "./WildsAbilityWake";
import { WildsWalkingLights } from "./WildsWalkingLights";
import { WildsFieldCompanion, FieldContext, type FieldInput, type FieldExpression } from "./WildsFieldCompanion";
import type { WildsObstacleIndex } from "./wilds-terrain-obstacles";
import {WildsBuildingClearancePiles} from './WildsBuildingClearancePiles';
import type {WildsClearancePile} from './wilds-building-clearance';
import { projectWildsExplorerAnatomy } from "./wilds-explorer-anatomy";
import { writeWildsFirstPersonLook, WILDS_EYE_MIN_POLAR, WILDS_EYE_MAX_POLAR, wildsPlayerTapDestination, writeWildsPlayerViewPose, writeWildsEmbodiedEyeAnchor, wildsFirstPersonZoomedOut, prioritizeWildsLocalPlayerHit, worldOrbitSurface, worldCameraEvents, WILDS_FIRST_PERSON_DISTANCE, type WildsPlayerEyePose } from "./wilds-player-view";
import {WildsEquipmentEffects} from './WildsEquipmentEffects';
import { advanceWildsPresenceStride, recordWildsPresenceContact, recordWildsWaterEntry, wildsPresenceAngle, type WildsPresenceMotion } from "./wilds-presence-motion";
import { WildsGroundContactEffects } from "./WildsGroundContactEffects";
import { projectWildsGroundSleepPose, wildsSummitRestCenter } from "./wilds-sleep-contact";
import { createWildsLandingContact, recordWildsLandingContact, wildsQuarryContactPulse, type WildsLandingContact } from "./wilds-contact-motion";
import type {WildsEquipmentControlState} from './wilds-equipment-controls';
import {writeWildsEquipmentCameraOffset} from './wilds-equipment-camera';
import {beginWildsHandAction, receiveTrainerContact, touchingTrainer, type WildsHandActionState} from "./wilds-player-actions";
import { observeWildsWorldVisibility, presentWildsInputFrame } from "./wilds-first-frame";
import {WildsGraphicsLifecycle} from '../pwa/WildsGraphicsLifecycle';
import { WildsNourishmentEnvironment, type WildsNourishmentEnvironmentProps } from './WildsNourishmentEnvironment';
import { WildsEmbodiedAudioContext, useWildsEmbodiedSource } from './WildsEmbodiedAudioContext';
import { wildsContactSound, type WildsEmbodiedAudioRegistry, type WildsEmbodiedSnapshot, type WildsEmbodiedSound } from './wilds-embodied-audio';
import { createWildsHuntAnimationFrame, writeWildsHuntAnimationFrame, type WildsAnimalHuntPresentation } from './wilds-animal-interaction';
import { projectCreationBedSleepPose, type CreationBedSource } from './creation/bed';
import { WildsFirstFrame } from "./WildsFirstFrame";
import { WildsFirstDrawPreparation } from "./WildsFirstDrawPreparation";
import { WildsShaderPrewarm } from "./WildsShaderPrewarm";
import { projectWildsTraversalCapabilities } from "./wilds-traversal-capabilities";
import { emptyAdventureCondition } from "./adventure/card-condition";
import { writeWildsCrewFollowSpeed, writeWildsCrewFollowRegroup, writeWildsCrewFollowPresentation, writeWildsShoulderPresentation, writeWildsCrewWorkDeparture } from "./wilds-crew-follow-motion";
import { createWildsCrewTravelAuthority } from "./wilds-crew-travel-authority";
import { createWildsCrewPhysicalScheduler, writeWildsCrewVisualPosition, WILDS_CREW_PHYSICAL_TICK_MS } from "./wilds-crew-physical-scheduler";
import { wildsCrewUsesFrameWriter, writeWildsCrewRetainedTravelPosition, wildsCrewResidentExcludedIds, type WildsCrewTravelRuntime } from "./wilds-crew-travel-runtime";

import { caveDirections } from "./wilds-cave-exterior";
import { caveBoundaries } from "./wilds-cave-boundaries";
import { writeWildsInteriorCameraPosition } from "./wilds-site-runtime";

import { companionSight, createHomeVisit, type HomeVisit } from "./wilds-home-residents";
import { WildsHomeResidents, type WildsHomeResidentsInput } from "./WildsHomeResidents";
import type { WildsBurrowPreview } from "./wilds-burrow";
import { WildsBurrowGhost } from "./WildsBurrowGhost";
import {writeCreationAerialCollision,type CreationNavigation} from './creation/navigation';
import type {CreationPhysicalSnapshot} from './creation/physical-store';
import type {WildsHeldCreationEquipment} from './WildsHeldCreationEquipment';
import type { CreationPreview } from "./creation/preview";
import dynamic from "next/dynamic";
const WildsCreations=dynamic(()=>import("./creation/WildsCreations"),{ssr:false});
const CreationSurfacePreparation=dynamic(()=>import("./creation/WildsCreationPreview").then(module=>module.CreationSurfacePreparation),{ssr:false});
const WildsCreationPreview=dynamic(()=>import("./creation/WildsCreationPreview"),{ssr:false});
import { WildsFieldGameProps } from "./WildsFieldGameProps";
import type { FieldGameScene } from "./wilds-field-games";
import { WildsContinuousConstruction } from "./WildsContinuousConstruction";
import type { WildsBlueprintPlacement } from "./wilds-world-construction";
import { PrepareCapsuleFinish } from "./CapsuleFinish";
import { CaptureCapsule } from "./CaptureCapsule";
import { fieldNameplates } from "./field-nameplates";
import { createBattleMeterLayout } from "./battle-meter-layout";
import { createContext, startTransition, Suspense, useDeferredValue, useContext, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentRef, type MutableRefObject, type ReactNode } from "react";
import { createWorldRenderer } from "./graphics-startup";
import { Canvas, events as createPointerEvents, flushSync as flushCanvas, useFrame, useThree } from "@react-three/fiber";
import type { WildsConstructionTerrainPad } from "./wilds-construction-terrain";
import { Html, OrbitControls, Sparkles } from "@react-three/drei";
import * as THREE from "three";
import {
  creatureCards,
  selectedCard,
  type CreatureCard,
  type PlayState
} from "@/features/play/game-state";
import { creatureForm } from "@/features/play/creature-catalog";
import type { BattleFighter } from "@/features/play/battle-engine";
import { createWildsHabitatCover, habitatTones, stoneCover } from "./wilds-habitat-cover";
import { createBubbleFilm, createClueBubbles } from "./wilds-bubbles";
import { useWildsNaturalTexture } from "./wilds-natural-material";
import { prepareWildsRockMap, useWildsRockTexture } from "./wilds-rock-material";
import type { HotspotCover } from "@/features/play/hidden-hotspots";
import type { WildsPresence } from "@/features/play/multiplayer-core";
import { createWildsKaiWeatherSample, writeWildsKaiWeather } from "./wilds-kai-wind";
import { roomBlend } from "./wilds-room-ambience";
import { nearbyWildsCover } from "./wilds-grounded-movement";
import { writeWildsWeatherExposure } from "./wilds-weather-exposure";
import { visibleTerrainCenter, type WildsSceneryCenter } from "./wilds-terrain-stream";
import { WildsEnvironment } from "@/features/play/WildsEnvironment";
import { canSleepInWildsBed, resolveWildsConstructionFunction, projectWildsBedSleepPose } from "./wilds-construction-function";
import { ExplorerContact, WildsWalkingCrowd } from "./WildsWalkingCrowd";
import type { CrowdPose } from "./wilds-walking-crowd";
import { warmOpeningMaps } from "./wilds-opening-maps";
import { prepareWildsCharacterMap } from "./wilds-character-material";
import { prepareWildsPackBadge, WildsExplorer } from "@/features/play/WildsExplorer";
import { useWildsCelestialKey, WildsAtmosphere } from "@/features/play/WildsAtmosphere";
import { createDiveSample, localWaterFlow } from "./wilds-dive";
import { WildsUnderwaterAtmosphere } from "@/features/play/WildsUnderwaterAtmosphere";
import { emptyWildsBattleFeedback, type WildsBattleFeedback } from "./wilds-battle-motion";
import { duelStage, type FieldDuel } from "./wilds-duel";
import { peerTravelFraction, rebasePeerTravel } from "./wilds-live-continuity";
import { WildsFieldDuel } from "./WildsFieldDuel";
import { WildsBattleMotion, useWildsBattleActor, type WildsBattleActorMount, type WildsBattleMotionControl } from "./WildsBattleMotion";
import { startOpeningPrograms } from "./wilds-opening-programs";
import { coatFinish, projectActorWingRenderPlan, wingFinish, WildsCreatureActor, type WildsCreaturePose } from "@/features/play/WildsCreatureActor";
import { projectEncounterCreatureVisualIdentity } from "@/features/play/creature-visual-identity";
import { projectWorldProgression } from "@/features/play/world-progression";
import {
  rendererBudgetStatus,
  type WildsQualityProfile
} from "@/features/play/wilds-quality-profile";
import type { WildsWorldProjection } from "@/features/play/wilds-world-state";
import type { WildsSettlementWorldMode } from "@/features/play/WildsSettlementEnvironment";
import { WildsEcologyEnvironment } from "@/features/play/WildsEcologyEnvironment";
import { WildsBossEnvironment } from "@/features/play/WildsBossEnvironment";
import { MORTAL_ARENA_POSITION, visibleArenaDetail } from "./wilds-landmarks";
import { useNearbyWildsGroves, WildsRegenerativeGroveEnvironment } from "@/features/play/WildsRegenerativeGroveEnvironment";
import { WildsStewardEnvironment } from "@/features/play/WildsStewardEnvironment";
import type { WildsResourceSource } from "@/features/play/wilds-resource-authority";
import type { PortableCardAsset } from "@/features/play/portable-card";
import { KAI_PULSE_DURATION_MS, type KaiKlokMoment } from "@/features/play/kai-klok-moment";
import { projectKaiWorldExpression, type KaiWorldExpression } from "@/features/play/kai-moment-expression";
import { createSparkleUniforms, sparkleVertex, sparkleFragment, seedLight } from "./wilds-snow";
import { wildsSkyMist } from "./wilds-cloud-light";
import { WildsKaiAtmosphereGeometry } from "@/features/play/WildsKaiAtmosphereGeometry";
import { WildsCelestialSky } from "@/features/play/WildsCelestialSky";
import { WildsAmbientLife } from "@/features/play/WildsAmbientLife";
import { wildsStarCountForTier } from "@/features/play/wilds-celestial-model";
import {
  DEFAULT_WILDS_VISUAL_SETTINGS,
  normalizeWildsVisualSettings,
  projectWildsNightRig,
  type WildsVisualSettings
} from "@/features/play/wilds-night-visibility";
import { projectCardKaiAppearance } from "@/features/play/card-kai-appearance";
import { nextWildsExplorerFacing } from "./wilds-explorer-flight-pose";
import { trainerFooting } from "./wilds-trainer-contact";
import { trainerRecognizes, type WildsTrainerProjection } from "@/features/play/wilds-saga-trainers";
import type { WildzCharacterGenesis } from "@/features/identity/wildz-genesis";
import { WildsReadabilityProvider, useWildsReadability, useWildsCompanionAnchor } from "@/features/play/WildsReadabilityContext";
import {
  projectWildsAuthoredDarkness,
  projectWildsReadabilityProfile
} from "@/features/play/wilds-night-readability";
import { projectWildsTerrainActorPosition, writeWildsTerrainActorPosition } from "@/features/play/wilds-terrain-rendering";
import { wildsEncounterActorLocomotion, writeWildsEncounterActorOuterFrame, type WildsEncounterLayer } from "@/features/play/wilds-layered-encounters";
import { WILDS_SITE_SWIM_DEPTH, type WildsAquaticPresentation } from "@/features/play/wilds-aquatic-presentation";
import {
  createWildsAerialRuntimeResult,
  writeWildsAerialRuntimeStep,
  type WildsAerialRuntimeStep,
  type WildsAerialLandingReason,
  type WildsAerialMode,
  type WildsAerialTraversalState
} from "@/features/play/wilds-aerial-traversal";
import type { WildsTraversalCapability } from "@/features/play/wilds-traversal-capabilities";
import type { WildsOverlookId } from "@/features/play/wilds-overlooks";
import { isUnderwaterCameraSubmerged, writeUnderwaterCameraTarget, type MutableUnderwaterCameraProjection } from "@/features/play/wilds-underwater-camera";
import {
  wildsLedgeReleaseBlend,
  writeWildsVerticalTraversalStep,
  type WildsVerticalTraversalIntent,
  type WildsVerticalTraversalState,
  type WildsVerticalTraversalStep
} from "@/features/play/wilds-vertical-traversal";
import {
  createWildsAerialCollisionSample,
  mergeWildsAerialCollisionSample,
  projectWildsAerialObstacleNeighborhood,
  createWildsAerialCollisionSampler,
  type WildsAerialObstacleNeighborhood
} from "@/features/play/wilds-grounded-movement";
import type { WildsTerrainObstacle } from "@/features/play/wilds-terrain-obstacles";
import { WILDS_PLAYER_BODY_HEIGHT, WILDS_PLAYER_BODY_RADIUS } from "@/features/play/wilds-player-body";
import { WILDS_TERRAIN_TILE_SIZE } from "@/features/play/wilds-terrain-authority";
import { arenaFloorY } from "./wilds-arena-floor";
import type { WildsSiteSpaceState } from "@/features/play/wilds-discovery-sites";
import { createWildsFootSupport, wildsSiteReachClear, summitFormation, wildsSiteRuntimeCameraIsFlooded, wildsSiteRuntimeDiagnostics, wildsSiteRuntimeGroundY, writeWildsMountainCameraPosition, writeWildsSiteRuntimeAerialCollision, writeWildsSiteRuntimeCamera, writeWildsSiteRuntimeEncounter, type WildsSiteRuntimeProjection } from "@/features/play/wilds-site-runtime";
import { createWildsFlightCameraControlState, writeWildsFlightCameraControlState } from "@/features/play/wilds-flight-camera";
import { projectWildsInteractionSurfacePoint, type WildsInteractionSurfacePoint } from "@/features/play/wilds-surface-interaction";
import { playWildsWorkContact, completeWildsWorkPresentation, projectWildsHarvestWorkPhase, writeWildsWorkApproachAnchor, type WildsActiveWorkSource } from "@/features/play/wilds-work-presentation";
import type { WildsStewardPlacement } from "@/features/play/wilds-steward-craft";
import type { WildsWorldCapabilityFamily } from "@/features/play/wilds-world-capability-registry";
import { projectWildsCapabilityPresentation } from "@/features/play/wilds-capability-presentation";
import { projectWildsDiscoveryHint } from "@/features/play/wilds-discovery-hint";
import { creatureContinuityProjection } from "@/features/play/creature-continuity";
import { createWildsTravelReadiness, readWildsCrewCondition } from "./wilds-crew-policy";
import { WILDS_INTERACTION_DISTANCE } from "./multiplayer-core";
import { orderFieldActors } from "./wilds-nearby-presence";
import { createCreatureTraffic, type CreatureTraffic } from "./wilds-creature-traffic";
import { canWildsCrewTravel, createWildsCrewPhysicalSampler, deferredCrewSampler } from "./wilds-crew-physical-navigation";
import { createWildsCrewPathStepState, planWildsCrewPathNearTarget, wildsCrewRouteNeedsReplan, writeWildsCrewAlongsideTarget, writeWildsCrewTransportPosition, writeWildsCrewFollowingStep, type WildsCrewNavigationPoint, type WildsCrewNavigationAuthority } from "./wilds-crew-navigation";
import { buildWildsObstacleIndex, queryWildsObstacles, WILDS_RENDERED_PHYSICAL_OBSTACLES } from "./wilds-terrain-obstacles";
import { filterWildsBuildScenery } from './wilds-build-scenery';

export type WildsCrewModes = Readonly<Record<string, "follow" | "roam">>;

type MonumentLightState = import('./wilds-monument-geometry').WildsMonumentLightState | null;
const WILDS_DIAGNOSTICS_ENABLED = process.env.NODE_ENV !== "production";
const EMPTY_AERIAL_OBSTACLE_NEIGHBORHOOD = Object.freeze({ tileX: 0, tileZ: 0, obstacles: Object.freeze([]) }) as WildsAerialObstacleNeighborhood;

export function WildsWorldCanvas({
  field,
  monumentLightState,
  constructionTerrainPads,
  battleMotion,
  homeResidents,
  activeWorkSource,
  sleepingCreationBed,
  nourishment,
  activeCapabilityFamily = null,
  stewardPlacementPreview,
  burrowPreview,
  constructionPreview,
  creationPreview,
  creationEditing,
  underRoof = false,
  creationNavigation,
  creationSource,
  creationWorldId,
  constructionSelectionEnabled,
  onSelectConstruction,
  onDragConstruction,
  activeConstructionId,
  explorerIdentityKey,
  look,
  previewLook,
  state,
  character,
  remotePlayers,
  crowd,
  duel,
  qualityProfile,
  onFrameSample,
  onWorldReady,
  onWorldInitialized,
  embodiedAudioSources,
  presentJoystickMovement,
  onCameraHeadingChange,
  onSleepingPlayerTap,
  playerTapEnabled = true,
  playerFacingRef,
  onJumpTravel,
  crouched = false,
  running = false,
  presenceMotion,
  contactSurfaceAt,
  onPresenceSound,
  searchEnabled,
  onSelectPlayer,
  onSelectTrainer,
  onSelectOverlook,
  onSearchPoint,
  onInteractResource,
  clearancePiles,
  onCollectClearance,
  livingWorld,
  livingPhysicalObstacles,
  livingStructureSupports,
  fieldGame,
  siteRuntime,
  siteSpace,
  onSitePortal,
  worldMode,
  kaiMoment, worldExpression,
  groveGrip, trailLight,
  visualSettings = DEFAULT_WILDS_VISUAL_SETTINGS,
  supportCards = [],
  crewModes,
  crewTravelRuntime,
  crewTravelMembershipRevision,
  trainers = [],
  aerialCapabilities,
  aerialStateRef,
  verticalTraversalRef,
  handActionsRef,
  equipmentControlsRef,
  heldCreationEquipment,
  verticalIntentRef,
  horizontalAllowedRef,
  flightEndurancePotential,
  liftPotential,
  pressurePotential,
  aquaticPresentation,
  onAerialEnergyChange,
  onAerialModeChange,
  onLandingRequired,
  onVerticalReadoutChange,
  vistaHeading = null,
  suspended = false,
  pageVisible = true,
  resourcePending = false,
}: {
  field?: FieldInput;
  homeResidents?: WildsHomeResidentsInput;
  activeWorkSource?: WildsActiveWorkSource | null;
  constructionTerrainPads?: readonly WildsConstructionTerrainPad[];
  monumentLightState?:MonumentLightState;
  battleMotion?: WildsBattleMotionControl;
  sleepingCreationBed?: CreationBedSource | null;
  nourishment?: Omit<WildsNourishmentEnvironmentProps, 'origin' | 'kaiUPulse' | 'spaceId'>;
  activeCapabilityFamily?: WildsWorldCapabilityFamily | null;
  stewardPlacementPreview?: WildsStewardPlacement | null;
  burrowPreview?: WildsBurrowPreview | null;
  constructionPreview?: WildsBlueprintPlacement | null;
  creationPreview?: CreationPreview | null;
  creationEditing?: boolean;
  underRoof?:boolean;
  creationNavigation?:CreationNavigation;
  creationSource?:Pick<CreationPhysicalSnapshot,'projections'|'definitions'>;
  creationWorldId?:string;
  constructionSelectionEnabled?: boolean;
  onSelectConstruction?: (id: string) => void;
  activeConstructionId?:string;
  explorerIdentityKey?:string;
  look?: Look;
  previewLook?: Look;
  onDragConstruction?: import("./WildsContinuousConstruction").WildsConstructionDragHandler;
  state: PlayState;
  character: WildzCharacterGenesis;
  remotePlayers: WildsPresence[];
  crowd?: readonly CrowdPose[];
  duel?: FieldDuel;
  qualityProfile: WildsQualityProfile;
  onFrameSample?: (frameMs: number) => void;
  onCameraHeadingChange: (heading: number) => void;
  onSleepingPlayerTap?: () => void;
  playerTapEnabled?: boolean;
  playerFacingRef?: MutableRefObject<number>;
  onJumpTravel?: (deltaSeconds: number) => void;
  crouched?: boolean;
  running?: boolean;
  presenceMotion?: WildsPresenceMotion;
  contactSurfaceAt?: WildsEmbodiedSnapshot["surfaceAt"];
  onPresenceSound?: (sound: WildsEmbodiedSound) => void;
  searchEnabled: boolean;
  onSelectPlayer: (player: WildsPresence | null) => void;
  onSearchPoint: (point: WildsInteractionSurfacePoint) => void;
  onInteractResource?: (source: WildsResourceSource) => void;
  clearancePiles?:readonly WildsClearancePile[];
  onCollectClearance?:(pile:WildsClearancePile)=>void;
  livingWorld?: WildsWorldProjection | null;
  livingPhysicalObstacles: readonly WildsTerrainObstacle[];
  livingStructureSupports?: readonly WildsStructureSupport[];
  fieldGame?: FieldGameScene;
  siteRuntime: WildsSiteRuntimeProjection;
  siteSpace: WildsSiteSpaceState;
  onSitePortal: (siteKey: string, direction: "enter" | "exit") => void;
  worldMode: WildsSettlementWorldMode;
  kaiMoment: KaiKlokMoment;
  worldExpression?: KaiWorldExpression;
  groveGrip?: boolean;
  trailLight?: TrailLight;
  visualSettings?: Partial<WildsVisualSettings>;
  supportCards?: readonly PortableCardAsset[];
  crewModes?: WildsCrewModes;
  crewTravelRuntime?: MutableRefObject<WildsCrewTravelRuntime>;
  crewTravelMembershipRevision?: number;
  trainers?: readonly WildsTrainerProjection[];
  aerialCapabilities: readonly WildsTraversalCapability[];
  aerialStateRef: MutableRefObject<WildsAerialTraversalState>;
  verticalTraversalRef: MutableRefObject<WildsVerticalTraversalState>;
  handActionsRef?: MutableRefObject<WildsHandActionState>;
  equipmentControlsRef?:MutableRefObject<WildsEquipmentControlState>;
  heldCreationEquipment?: WildsHeldCreationEquipment;
  verticalIntentRef: MutableRefObject<WildsVerticalTraversalIntent>;
  horizontalAllowedRef: MutableRefObject<boolean>;
  flightEndurancePotential: number;
  liftPotential: number;
  pressurePotential: number;
  aquaticPresentation: WildsAquaticPresentation;
  onAerialEnergyChange: (energy: number) => void;
  onAerialModeChange: (mode: WildsAerialMode) => void;
  onLandingRequired: (reason: WildsAerialLandingReason) => void;
  onVerticalReadoutChange: (layer: WildsVerticalTraversalState["layer"], value: number, safeMin: number, safeMax: number, blockerId: string | null) => void;
  vistaHeading?: number | null;
  onSelectTrainer: (trainer: WildsTrainerProjection) => void;
  onSelectOverlook: (overlookId: WildsOverlookId) => void;
  suspended?: boolean;
  pageVisible?: boolean;
  resourcePending?: boolean;
  onWorldReady?: () => void;
  onWorldInitialized?: () => void;
  embodiedAudioSources?: WildsEmbodiedAudioRegistry;
  presentJoystickMovement?: MutableRefObject<(() => void) | null>;
}) {
  const session = useMemo(createFieldSession, [field?.owner]);
  const dive = useMemo(createDiveSample, []);
  const [graphicsLost, setGraphicsLost] = useState(false);
  const [startupPrepared, setStartupPrepared] = useState(false);
  const [stage] = useState(createWorldStage);
  const rendererState = useRef<import("@react-three/fiber").RootState["get"] | null>(null);
  const lastInputDraw = useRef(-Infinity);
  const activeAsset = useMemo(
    () => trailCard(state.inventory, state.selectedAssetId) ?? null,
    [state.inventory, state.selectedAssetId]
  );
  const activeAppearance = useMemo(() => activeAsset ? projectCardKaiAppearance(activeAsset) : null, [activeAsset]);
  const groves = useNearbyWildsGroves(livingWorld, state.player);
  const scene = <WildsScene activeAsset={activeAsset} activeAppearance={activeAppearance} groves={groves}
    underRoof={underRoof} fieldGame={fieldGame} duel={duel} look={look} previewLook={previewLook} crouched={crouched} running={running} presenceMotion={presenceMotion} contactSurfaceAt={contactSurfaceAt} onPresenceSound={onPresenceSound} battleMotion={battleMotion} constructionTerrainPads={constructionTerrainPads} monumentLightState={monumentLightState} nourishment={nourishment} sleepingCreationBed={sleepingCreationBed} suspended={suspended} homeResidents={homeResidents} burrowPreview={burrowPreview} creationPreview={creationPreview} creationEditing={creationEditing} creationNavigation={creationNavigation} creationSource={creationSource} creationWorldId={creationWorldId} constructionPreview={constructionPreview} constructionSelectionEnabled={constructionSelectionEnabled} onSelectConstruction={onSelectConstruction} onDragConstruction={onDragConstruction} activeConstructionId={activeConstructionId} explorerIdentityKey={explorerIdentityKey} activeWorkSource={activeWorkSource} activeCapabilityFamily={activeCapabilityFamily} stewardPlacementPreview={stewardPlacementPreview} state={state} character={character} remotePlayers={remotePlayers} crowd={crowd} qualityProfile={qualityProfile} searchEnabled={searchEnabled} onSleepingPlayerTap={onSleepingPlayerTap} playerTapEnabled={playerTapEnabled} playerFacingRef={playerFacingRef} onJumpTravel={onJumpTravel} onCameraHeadingChange={onCameraHeadingChange} onSelectPlayer={onSelectPlayer} onSelectTrainer={onSelectTrainer} onSelectOverlook={onSelectOverlook} onSearchPoint={onSearchPoint} onInteractResource={onInteractResource} clearancePiles={clearancePiles} onCollectClearance={onCollectClearance} livingWorld={livingWorld} livingPhysicalObstacles={livingPhysicalObstacles} livingStructureSupports={livingStructureSupports} siteRuntime={siteRuntime} siteSpace={siteSpace} onSitePortal={onSitePortal} worldMode={worldMode} kaiMoment={kaiMoment} worldExpression={worldExpression} groveGrip={groveGrip} trailLight={trailLight} visualSettings={visualSettings} supportCards={supportCards} crewModes={crewModes} crewTravelRuntime={crewTravelRuntime} crewTravelMembershipRevision={crewTravelMembershipRevision} trainers={trainers} aerialCapabilities={aerialCapabilities} aerialStateRef={aerialStateRef} verticalTraversalRef={verticalTraversalRef} handActionsRef={handActionsRef} equipmentControlsRef={equipmentControlsRef} heldCreationEquipment={heldCreationEquipment} verticalIntentRef={verticalIntentRef} horizontalAllowedRef={horizontalAllowedRef} flightEndurancePotential={flightEndurancePotential} liftPotential={liftPotential} pressurePotential={pressurePotential} aquaticPresentation={aquaticPresentation} onAerialEnergyChange={onAerialEnergyChange} onAerialModeChange={onAerialModeChange} onLandingRequired={onLandingRequired} onVerticalReadoutChange={onVerticalReadoutChange} vistaHeading={vistaHeading} resourcePending={resourcePending} />;
  const created = useRef({ state, qualityProfile, onWorldInitialized });
  const content = (
    <FieldContext.Provider value={field && { ...field, session, dive }}>
      <WildsEmbodiedAudioContext.Provider value={embodiedAudioSources ?? null}>
        {startupPrepared && !suspended && !graphicsLost && <WorldVisibility />}
        <WildsGraphicsLifecycle surface="world" onLossChange={setGraphicsLost} />
        {onFrameSample ? <WildsFrameReporter onFrameSample={onFrameSample} /> : null}
        <OpeningScene outdoor={siteSpace.spaceId === "wildz.space.outer.v1"} player={state.player}
          detailed={qualityProfile.tier !== "low"} showcase={!!siteRuntime.physical.buildingShowcases?.length}
          grove={groves.length > 0} anatomy={activeAppearance?.anatomy}>
          <WildsFirstDrawPreparation onPrepared={setStartupPrepared} suspended={!pageVisible || !!suspended} />
          <WildsFirstFrame onReady={onWorldReady} />
          {startupPrepared ? <WildsShaderPrewarm /> : null}
          {scene}
        </OpeningScene>
      </WildsEmbodiedAudioContext.Provider>
    </FieldContext.Provider>
  );
  // Only committed game state may reach Fiber. Keep the same canvas and
  // context bridge while steering, collecting or changing companions.
  useLayoutEffect(() => {
    created.current = { state, qualityProfile, onWorldInitialized };
    stage.publish(startupPrepared ? content : null);
  });
  useLayoutEffect(() => {
    if (!pageVisible || !presentJoystickMovement || !startupPrepared || suspended) return;
    // Only an accepted press or reversal arrives here. Held repeats keep
    // using the regular loop. Never extrapolate beyond the collision result.
    const present = () => {
      flushCanvas(stage.notify);
      const root = rendererState.current?.();
      if (root && !graphicsLost) lastInputDraw.current = presentWildsInputFrame(root, performance.now(), lastInputDraw.current);
    };
    presentJoystickMovement.current = present;
    return () => { presentJoystickMovement.current = null; };
  });
  const dpr = qualityProfile.dpr;
  const frameloop = !pageVisible || suspended || graphicsLost || !startupPrepared ? "never" : "always";
  // During shader preparation let Fiber schedule normal commits. A synchronous
  // notification here can interrupt its transition to the first full scene.
  const opening = startupPrepared ? undefined : content;
  const surface = useMemo(() => (
      <Canvas
        events={store => {
          const events = createPointerEvents(store);
          if (events.handlers) events.handlers = worldCameraEvents(store.getState, events.handlers);
          events.filter = prioritizeWildsLocalPlayerHit;
          return events;
        }}
        camera={{ fov: 40, near: 0.1, far: 80, position: [4.2, 3.7, 6.6] }}
        dpr={dpr}
        // Fiber's default scroll debounce also delays the initial ResizeObserver
        // measurement. This full-screen stage needs its actual bounds immediately.
        resize={{ debounce: 0, scroll: false }}
        frameloop={frameloop}
        gl={createWorldRenderer}
        onCreated={({ gl, size, get }) => {
          rendererState.current = get;
          const { state, qualityProfile, onWorldInitialized } = created.current;
          // Shader log reads synchronize the GPU on first use. Keep diagnostic
          // checks in development rather than stalling production exploration.
          gl.debug.checkShaderErrors = WILDS_DIAGNOSTICS_ENABLED;
          gl.outputColorSpace = THREE.SRGBColorSpace;
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.08;
          // Refraction is already roughened by the material. Keep its scene
          // copy at quarter pixel area while the visible draw stays native.
          gl.transmissionResolutionScale = .5;
          // Three caches this value. Query before parallel shader submission
          // so the first shadow texture cannot synchronize the link queue.
          gl.capabilities.getMaxAnisotropy();
          if (WILDS_DIAGNOSTICS_ENABLED) publishWildsDiagnostics(gl, size, state, qualityProfile);
          onWorldInitialized?.();
        }}
        shadows={{ type: THREE.PCFShadowMap }}
      >
        <CommittedWorld stage={stage} opening={opening} />
      </Canvas>
  ), [dpr, frameloop, stage, opening]);
  return (
    <div
      className={`wilds-canvas-wrap${searchEnabled ? " search-armed" : ""}`}
      onContextMenu={(event) => event.preventDefault()}
      onDragStart={(event) => event.preventDefault()}
    >
      {surface}
    </div>
  );
}

// Subscribe inside the prepared world, independently of multiplayer state.
// Modal suspension, initial preparation and context restoration own their loops.
function WorldVisibility() {
  const get = useThree(state => state.get);
  useLayoutEffect(() => observeWildsWorldVisibility(get), [get]);
  return null;
}

// Fiber's initial root update otherwise builds every mesh in one blocking
// task. Mount the scene concurrently inside that same root. The preparation
// and readiness observers mount with the complete scene, never an empty one.
function OpeningScene({ children, ...opening }: {
  children: ReactNode; outdoor: boolean; player: PlayState["player"]; detailed: boolean;
  showcase: boolean; grove: boolean; anatomy?: ReturnType<typeof projectCardKaiAppearance>["anatomy"];
}) {
  const gl = useThree(state => state.gl);
  const camera = useThree(state => state.camera);
  const initial = useRef(opening);
  useLayoutEffect(() => {
    const { outdoor, anatomy } = initial.current;
    if (!outdoor) return;
    const maps = [prepareWildsRockMap(), prepareWildsCharacterMap("cloth"),
      prepareWildsCharacterMap("leather"), prepareWildsCharacterMap("fur"), prepareWildsPackBadge()];
    if (anatomy?.surface === "scale" || anatomy?.surface === "shell") maps.push(prepareWildsCharacterMap("scales"));
    return warmOpeningMaps(gl, maps);
  }, [gl]);
  useLayoutEffect(() => {
    const { outdoor, player, detailed, showcase, grove, anatomy } = initial.current;
    if (!outdoor) return;
    const distance = Math.hypot(player.x - MORTAL_ARENA_POSITION.x, player.z - MORTAL_ARENA_POSITION.z);
    return startOpeningPrograms(gl, camera, coatFinish, undefined, {
      arena: visibleArenaDetail(distance, detailed), showcase, grove,
      forehead: !!(anatomy?.coat?.forehead && anatomy.coat.topology),
      chest: !!(anatomy?.coat?.chest && anatomy.coat.topology),
      wing: projectActorWingRenderPlan(anatomy).kind === "none" ? undefined : wingFinish(new THREE.Color())
    });
  }, [gl, camera]);
  const [mounted, setMounted] = useState(false);
  useLayoutEffect(() => { startTransition(() => setMounted(true)); }, []);
  return mounted ? <Suspense fallback={null}>{children}</Suspense> : null;
}

function createWorldStage() {
  let current: ReactNode = null;
  const subscribers = new Set<() => void>();
  const notify = () => subscribers.forEach(listener => listener());
  return {
    read: () => current,
    subscribe(listener: () => void) {
      subscribers.add(listener);
      return () => { subscribers.delete(listener); };
    },
    publish(scene: ReactNode) {
      if (current === scene) return;
      current = scene;
      notify();
    },
    notify
  };
}

function CommittedWorld({ stage, opening }: { stage: ReturnType<typeof createWorldStage>; opening?: ReactNode }) {
  return useSyncExternalStore(stage.subscribe, stage.read, stage.read) ?? opening;
}

function WildsFrameReporter({ onFrameSample }: { onFrameSample: (frameMs: number) => void }) {
  useFrame((_, delta) => onFrameSample(delta * 1_000));
  return null;
}

function WildsScene({
  activeAsset, activeAppearance, groves,
  monumentLightState,
  constructionTerrainPads,
  battleMotion,
  suspended = false,
  homeResidents,
  activeWorkSource,
  sleepingCreationBed,
  nourishment,
  activeCapabilityFamily,
  stewardPlacementPreview,
  burrowPreview,
  constructionPreview,
  creationPreview,
  creationEditing,
  underRoof = false,
  creationNavigation,
  creationSource,
  creationWorldId,
  constructionSelectionEnabled,
  onSelectConstruction,
  onDragConstruction,
  activeConstructionId,
  explorerIdentityKey,
  look,
  previewLook,
  state,
  character,
  remotePlayers,
  crowd,
  duel,
  qualityProfile,
  searchEnabled,
  onCameraHeadingChange,
  onSleepingPlayerTap,
  playerTapEnabled = true,
  playerFacingRef,
  onJumpTravel,
  crouched = false,
  running = false,
  presenceMotion,
  contactSurfaceAt,
  onPresenceSound,
  onSelectPlayer,
  onSearchPoint,
  onInteractResource,
  clearancePiles,
  onCollectClearance,
  livingWorld,
  livingPhysicalObstacles,
  livingStructureSupports,
  fieldGame,
  siteRuntime,
  siteSpace,
  onSitePortal,
  worldMode,
  kaiMoment, worldExpression,
  groveGrip, trailLight,
  visualSettings,
  supportCards,
  crewModes,
  crewTravelRuntime,
  crewTravelMembershipRevision,
  trainers,
  onSelectTrainer,
  onSelectOverlook,
  aerialCapabilities,
  aerialStateRef,
  verticalTraversalRef,
  handActionsRef,
  equipmentControlsRef,
  heldCreationEquipment,
  verticalIntentRef,
  horizontalAllowedRef,
  flightEndurancePotential,
  liftPotential,
  pressurePotential,
  aquaticPresentation,
  onAerialEnergyChange,
  onAerialModeChange,
  onLandingRequired,
  onVerticalReadoutChange,
  vistaHeading,
  resourcePending,
}: {
  suspended?: boolean;
  homeResidents?: WildsHomeResidentsInput;
  activeWorkSource?: WildsActiveWorkSource | null;
  constructionTerrainPads?: readonly WildsConstructionTerrainPad[];
  monumentLightState?:MonumentLightState;
  battleMotion?: WildsBattleMotionControl;
  sleepingCreationBed?: CreationBedSource | null;
  nourishment?: Omit<WildsNourishmentEnvironmentProps, 'origin' | 'kaiUPulse' | 'spaceId'>;
  activeCapabilityFamily: WildsWorldCapabilityFamily | null;
  stewardPlacementPreview?: WildsStewardPlacement | null;
  burrowPreview?: WildsBurrowPreview | null;
  constructionPreview?: WildsBlueprintPlacement | null;
  creationPreview?: CreationPreview | null;
  creationEditing?: boolean;
  underRoof?:boolean;
  creationNavigation?:CreationNavigation;
  creationSource?:Pick<CreationPhysicalSnapshot,'projections'|'definitions'>;
  creationWorldId?:string;
  constructionSelectionEnabled?: boolean;
  onSelectConstruction?: (id: string) => void;
  activeConstructionId?:string;
  explorerIdentityKey?:string;
  look?: Look;
  previewLook?: Look;
  onDragConstruction?: import("./WildsContinuousConstruction").WildsConstructionDragHandler;
  state: PlayState;
  character: WildzCharacterGenesis;
  remotePlayers: WildsPresence[];
  crowd?: readonly CrowdPose[];
  duel?: FieldDuel;
  qualityProfile: WildsQualityProfile;
  searchEnabled: boolean;
  onCameraHeadingChange: (heading: number) => void;
  onSleepingPlayerTap?: () => void;
  playerTapEnabled?: boolean;
  playerFacingRef?: MutableRefObject<number>;
  onJumpTravel?: (deltaSeconds: number) => void;
  crouched?: boolean;
  running?: boolean;
  presenceMotion?: WildsPresenceMotion;
  contactSurfaceAt?: WildsEmbodiedSnapshot["surfaceAt"];
  onPresenceSound?: (sound: WildsEmbodiedSound) => void;
  onSelectPlayer: (player: WildsPresence | null) => void;
  onSearchPoint: (point: WildsInteractionSurfacePoint) => void;
  onInteractResource?: (source: WildsResourceSource) => void;
  clearancePiles?:readonly WildsClearancePile[];
  onCollectClearance?:(pile:WildsClearancePile)=>void;
  livingWorld?: WildsWorldProjection | null;
  livingPhysicalObstacles: readonly WildsTerrainObstacle[];
  livingStructureSupports?: readonly WildsStructureSupport[];
  fieldGame?: FieldGameScene;
  siteRuntime: WildsSiteRuntimeProjection;
  siteSpace: WildsSiteSpaceState;
  onSitePortal: (siteKey: string, direction: "enter" | "exit") => void;
  worldMode: WildsSettlementWorldMode;
  kaiMoment: KaiKlokMoment;
  worldExpression?: KaiWorldExpression;
  groveGrip?: boolean;
  trailLight?: TrailLight;
  visualSettings: Partial<WildsVisualSettings>;
  supportCards: readonly PortableCardAsset[];
  crewModes?: WildsCrewModes;
  crewTravelRuntime?: MutableRefObject<WildsCrewTravelRuntime>;
  crewTravelMembershipRevision?: number;
  trainers: readonly WildsTrainerProjection[];
  onSelectTrainer: (trainer: WildsTrainerProjection) => void;
  onSelectOverlook: (overlookId: WildsOverlookId) => void;
  aerialCapabilities: readonly WildsTraversalCapability[];
  aerialStateRef: MutableRefObject<WildsAerialTraversalState>;
  verticalTraversalRef: MutableRefObject<WildsVerticalTraversalState>;
  handActionsRef?: MutableRefObject<WildsHandActionState>;
  equipmentControlsRef?:MutableRefObject<WildsEquipmentControlState>;
  heldCreationEquipment?: WildsHeldCreationEquipment;
  verticalIntentRef: MutableRefObject<WildsVerticalTraversalIntent>;
  horizontalAllowedRef: MutableRefObject<boolean>;
  flightEndurancePotential: number;
  liftPotential: number;
  pressurePotential: number;
  aquaticPresentation: WildsAquaticPresentation;
  onAerialEnergyChange: (energy: number) => void;
  onAerialModeChange: (mode: WildsAerialMode) => void;
  onLandingRequired: (reason: WildsAerialLandingReason) => void;
  onVerticalReadoutChange: (layer: WildsVerticalTraversalState["layer"], value: number, safeMin: number, safeMax: number, blockerId: string | null) => void;
  vistaHeading: number | null;
  resourcePending: boolean;
  activeAsset: PlayState["inventory"][number] | null;
  activeAppearance: ReturnType<typeof projectCardKaiAppearance> | null;
  groves: ReturnType<typeof useNearbyWildsGroves>;
}) {
  const {onCall,destination} = useContext(FieldContext) ?? {};
  const world = projectWorldProgression(state.worldMastery);
  const kaiExpression = useMemo(() => worldExpression ?? projectKaiWorldExpression(kaiMoment), [worldExpression, kaiMoment]);
  const celestialKey = useWildsCelestialKey(kaiExpression);
  const lens = useRef<THREE.Mesh>(null);
  const torch = useRef<THREE.Group>(null);
  const companionLight = useRef<THREE.PointLight>(null);
  const handSocket = useMemo(() => ({lens, torch}), []);
  const normalizedVisualSettings = useMemo(() => normalizeWildsVisualSettings(visualSettings), [visualSettings]);
  const interior = siteSpace.spaceId !== "wildz.space.outer.v1";
  const hasSky = useRef(!interior);
  useLayoutEffect(()=>{ if(!interior) hasSky.current=true; },[interior]);
  const caveLight = interior && (activeCapabilityFamily === "light" || !!trailLight?.hand);
  const labels = useMemo(fieldNameplates, []);
  const room = useRef(Number(underRoof));
  useFrame((_,dt) => { labels.reset(); room.current = roomBlend(room.current, underRoof, dt); }, -2);
  const darkness = projectWildsAuthoredDarkness({
    encounter: state.encounter,
    player: state.player,
    ecologySites: wildsEcologyView(livingWorld?.ecologySites)?.stormCandidates(state.player) ?? []
  });
  const nightRig = projectWildsNightRig(kaiExpression, {
    ...normalizedVisualSettings,
    // A legacy auto-lantern preference cannot grant or equip a flashlight.
    lanternEnabled: trailLight?.hand === "flashlight"
  }, {
    authoredDarkness: interior ? 1 : darkness.amount,
    mode: "adventure"
  });
  const readability = useMemo(() => projectWildsReadabilityProfile({
    authoredDarkness: interior ? 1 : darkness.amount,
    characterFill: nightRig.characterFill,
    nightAmount: kaiExpression.night.amount,
    reducedMotion: qualityProfile.reducedMotion,
    rim: nightRig.rim
  }), [interior, darkness.amount, nightRig.characterFill, kaiExpression.night.amount, qualityProfile.reducedMotion, nightRig.rim]);
  const kaiFog = useMemo(() => wildsSkyMist(world.chapter.palette.fog, kaiExpression, darkness.amount),
    [world.chapter.palette.fog, kaiExpression, darkness.amount]);
  const kaiSky = useMemo(() => new THREE.Color(kaiExpression.sky.zenith)
    .lerp(new THREE.Color("#050811"), darkness.amount * 0.72)
    .getStyle(), [darkness.amount, kaiExpression.sky.zenith]);
  const worldSparkleCount = Math.round(54 * qualityProfile.particles);
  // The clock changes speed and tint every pulse. Replacing either
  // attribute leaves its old WebGL buffer behind until context teardown.
  const particles = useRef<THREE.Points>(null);
  const dust = useRef<THREE.ShaderMaterial>(null);
  // Drei must remount its buffers on a count change. The material and
  // uniforms belong to this scene and survive the geometry resize.
  const dustMaterial = useMemo(() => new THREE.ShaderMaterial({
    uniforms: createSparkleUniforms(), vertexShader: sparkleVertex, fragmentShader: sparkleFragment,
    transparent: true, depthWrite: false
  }), []);
  useEffect(() => () => dustMaterial.dispose(), [dustMaterial]);
  const attributes = useMemo(()=>({
    speed:new Float32Array(worldSparkleCount),
    color:new Float32Array(3*worldSparkleCount)
  }),[worldSparkleCount]);
  const worldSparkles = useMemo(() => (
    <Sparkles key={`wilds-world-sparkles-${worldSparkleCount}`} count={worldSparkleCount}
      ref={particles} name="wilds-airborne-dust" scale={[12,2.4,12]} size={2.1} speed={attributes.speed} color={attributes.color}
      frustumCulled={false} raycast={() => {}}>
      <primitive ref={dust} object={dustMaterial} attach="material" />
    </Sparkles>
  ), [worldSparkleCount,attributes,dustMaterial]);
  useLayoutEffect(()=>{
    const speed=qualityProfile.reducedMotion ? 0 : kaiExpression.particleSpeed;
    const color=seedLight(new THREE.Color(),kaiExpression.accent);
    attributes.speed.fill(speed);
    for(let i=0;i<worldSparkleCount;i++)color.toArray(attributes.color,i*3);
    const geometry=particles.current?.geometry;
    if (geometry) {
      geometry.getAttribute("speed").needsUpdate=true;
      geometry.getAttribute("color").needsUpdate=true;
    }
  },[attributes,worldSparkleCount,kaiExpression.accent,kaiExpression.particleSpeed,qualityProfile.reducedMotion]);
  const fogNear = qualityProfile.tier === "low" ? 9 : 10;
  const fogFar = qualityProfile.tier === "low" ? 38 : qualityProfile.tier === "medium" ? 46 : 52;
  // Distance selects the visible group. Stable sibling order keeps each
  // keyed R3F actor in place when two explorers pass one another.
  const visibleRemotePlayers = useMemo(() => orderFieldActors(remotePlayers), [remotePlayers]);
  const partyCanClimb = useMemo(() => Boolean(activeAsset && projectWildsTraversalCapabilities(activeAsset, state.adventureConditions[activeAsset.id] ?? emptyAdventureCondition(activeAsset.id)).capabilities.includes("climb")), [activeAsset, state.adventureConditions]);
  // Only the local equipped look comes from the verified wardrobe. The
  // Studio preview and other players' published looks never feed traversal.
  const wings=look?.wings;
  const wingBonusPercent=useMemo(()=>wings?craftsmanship(wings).flightBonusPercent:0,[wings]);
  const swimming = aquaticPresentation.scubaVisible && aerialCapabilities.includes("swim");
  // Before the traversal frame has run, the admitted aquatic presentation
  // already identifies a water start. Expose just those materials to the
  // opening compile. Frame subscribers own visibility from the first draw.
  const [opensInWater] = useState(swimming);
  const sleepingBed = useMemo(() => {
    const marker = state.playerBedRest;
    if (!livingWorld || !marker || state.playerBreaths?.mode !== "bed" || swimming) return null;
    const bed = resolveWildsConstructionFunction(livingWorld, marker.componentId, "bed");
    return bed && bed.head === marker.componentHead && marker.spaceId === siteSpace.spaceId && canSleepInWildsBed(bed, state.player, siteSpace) ? bed : null;
  }, [livingWorld, state.playerBedRest, state.playerBreaths?.mode, state.player, siteSpace, swimming]);
  const footSupport = useMemo(() => createWildsFootSupport(siteRuntime, siteSpace.spaceId), [siteRuntime, siteSpace.spaceId]);
  const outdoorSurfaceAt = useCallback((x: number, z: number, visibleLoam?: (x: number, z: number) => number, floor?: number) => {
    // Only boot placement supplies the displayed triangles. Collision and
    // camera callers retain the exact admitted terrain height.
    const terrainY = visibleLoam ? visibleLoam(x, z) : frameHeight(x, z, state.player.origin);
    const ground = visibleLoam
      ? footSupport(x, z, terrainY, floor)
      : Math.max(terrainY, wildsSiteRuntimeGroundY(siteRuntime, siteSpace.spaceId, x, z, terrainY));
    return arenaFloorY(siteSpace.spaceId, x, z, ground);
  }, [siteRuntime, siteSpace.spaceId, state.player.origin, footSupport]);
  const outdoor = siteSpace.spaceId === "wildz.space.outer.v1";
  const outdoorFloorY = useMemo(() => outdoor ? outdoorSurfaceAt(state.player.x, state.player.z) : siteSpace.position.y,
    [outdoor, outdoorSurfaceAt, state.player.x, state.player.z, siteSpace.position.y]);
  // Restored/stale floor coordinates cannot place the outdoor terrain above feet.
  // Retain elevated construction supports and the separate interior coordinate.
  const activeFloorY = Math.max(siteSpace.position.y, outdoorFloorY);
  const homeResidentsNearby = homeResidents && siteSpace.spaceId === "wildz.space.outer.v1"
    && Math.hypot(homeResidents.shelterPosition.x-state.player.x,homeResidents.shelterPosition.z-state.player.z) <= 30;
  // PlayCampaign already selected the playable inventory for this exact source.
  // Never intersect a stale projection by id with a different inventory.
  const homeResidentCards = useMemo(() => {
    // Runtime membership mutates in place; this token invalidates resident exclusion.
    void crewTravelMembershipRevision;
    if (!homeResidentsNearby || !homeResidents || homeResidents.inventory !== state.inventory ||
        homeResidents.conditions !== state.adventureConditions) return [];
    const excluded = wildsCrewResidentExcludedIds([activeAsset?.id ?? "", ...supportCards.map(card => card.id)],
      crewTravelRuntime?.current ?? new Map());
    return homeResidents.rotation.guests(homeResidents.day, excluded);
  }, [homeResidentsNearby, homeResidents, state.inventory, state.adventureConditions, activeAsset?.id, supportCards, crewTravelRuntime, crewTravelMembershipRevision]);
  const firstResident = homeResidentCards[0]?.id, secondResident = homeResidentCards[1]?.id;
  const homePaused = suspended || !!state.battle;
  const visit = useMemo(createHomeVisit,
    [firstResident, secondResident, activeAsset?.id, homeResidents?.shelterPosition, homePaused]);
  const homeVisit = firstResident ? visit : undefined;
  const terrainTileX = Math.floor(state.player.x / WILDS_TERRAIN_TILE_SIZE);
  const terrainTileZ = Math.floor(state.player.z / WILDS_TERRAIN_TILE_SIZE);
  // Fruit and its tree must stream in the same commit, including the
  // urgent step where the previous terrain ring remains on screen.
  const center = useMemo(() => ({ x: terrainTileX, z: terrainTileZ, origin: state.player.origin }),
    [terrainTileX, terrainTileZ, state.player.origin]);
  const terrainObstacleNeighborhood = useMemo(
    () => {
      if(siteSpace.spaceId!=="wildz.space.outer.v1")return EMPTY_AERIAL_OBSTACLE_NEIGHBORHOOD;
      const neighborhood=projectWildsAerialObstacleNeighborhood(state.player);
      const obstacles=filterWildsBuildScenery(neighborhood.obstacles,siteRuntime.physical.sceneryClearance??[]);
      return obstacles===neighborhood.obstacles?neighborhood:{...neighborhood,obstacles};
    },
    // Player coordinates deliberately do not rebuild this immutable projection inside a tile.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [siteSpace.spaceId, terrainTileX, terrainTileZ,siteRuntime.physical.sceneryClearance]
  );
  const crewObstacles = useMemo(() => [...WILDS_RENDERED_PHYSICAL_OBSTACLES, ...terrainObstacleNeighborhood.obstacles, ...livingPhysicalObstacles], [terrainObstacleNeighborhood, livingPhysicalObstacles]);
  const wildlifeCover = useMemo(() => ({
    ...buildWildsObstacleIndex(crewObstacles), supports: livingStructureSupports, navigation: creationNavigation
  }), [crewObstacles, livingStructureSupports, creationNavigation]);
  const traffic = useMemo(createCreatureTraffic, []);
  const playerBattleActor = useWildsBattleActor();
  const wildBattleActor = useWildsBattleActor();
  // Submit the actual mounted fighter's materials together before its first
  // shadow pass. No duplicate rig, render target, draw, or uniform readback.
  const readRenderer = useThree(store => store.get);
  const inWildBattle = !!state.battle;
  const previousCombat = useRef(inWildBattle);
  useLayoutEffect(() => {
    const changed = previousCombat.current !== inWildBattle;
    previousCombat.current = inWildBattle;
    if (!changed) return;
    const fighter = (inWildBattle ? wildBattleActor : playerBattleActor).node.current;
    const { gl, scene, camera } = readRenderer();
    if (fighter && gl.extensions.has("KHR_parallel_shader_compile")) gl.compile(fighter, camera, scene);
  }, [inWildBattle, playerBattleActor, wildBattleActor, readRenderer]);
  const meterLayout = useMemo(() => inWildBattle ? createBattleMeterLayout() : null, [inWildBattle]);
  const battleFighterId = state.battle?.player.id;
  const playerBattleForm = useMemo(() => battleFighterId
    ? state.inventory.find(asset => asset.id === battleFighterId)?.manifest.formId : undefined,
    [battleFighterId, state.inventory]);
  const actualCameraSubmergedRef = useRef(false);
  const flow = useMemo(() => swimming
    ? localWaterFlow(siteRuntime.physical.waterVolumes, siteSpace.spaceId, state.player.x, state.player.z) : undefined,
    [swimming, siteRuntime.physical.waterVolumes, siteSpace.spaceId, state.player.x, state.player.z]);
  const [firstPerson, setFirstPerson] = useState(false);
  // The table camera and seated pose yield together on a drag or step.
  // Leave the simulation, movement origin and remembered orbit untouched.
  const playingTable = fieldGame?.hand ? fieldGame.table : undefined;
  const [seat,setSeat]=useState<{id:string;x:number;z:number;released?:boolean}>();
  if (playingTable?.id!==seat?.id) {
    setSeat(playingTable ? {id:playingTable.id,x:state.player.x,z:state.player.z} : undefined);
  }
  const seated=playingTable && seat && !seat.released && !state.battle && !crouched &&
    Math.hypot(state.player.x-seat.x,state.player.z-seat.z)<.015;
  const explorerMesh=useRef<THREE.Group>(null);
  const explorerCenter=useMemo(()=>new THREE.Vector3(),[]);
  useFrame(({camera})=>{
    // A sheer face can leave less room than the backpack itself. Yield the
    // local mesh inside that last half metre, without changing input mode.
    const mesh=explorerMesh.current;
    if (!mesh) return;
    if (isBattleTelemetryPhase(state.encounter.phase) || state.battle?.phase === "captured") { mesh.visible=false; return; }
    mesh.getWorldPosition(explorerCenter);
    const eye=camera.position;
    const radius=mesh.visible ? .52 : .64;
    const dy=eye.y-explorerCenter.y;
    mesh.visible=!!seated || firstPerson || dy>1.91 || dy<-.3 ||
      (eye.x-explorerCenter.x)**2+(eye.z-explorerCenter.z)**2>radius*radius;
  },-.1);
  const eyeHeight = useMemo(() => .82 * projectWildsExplorerAnatomy(explorerIdentityKey ?? character.identityRef).height * (1.57+.018*.85), [explorerIdentityKey, character.identityRef]);
  const eyePoseRef = useRef<WildsPlayerEyePose>({x:0,y:eyeHeight,z:0});
  const landingContactRef = useMemo(() => ({ current: presenceMotion?.landing ?? createWildsLandingContact(siteSpace.spaceId) }), [presenceMotion, siteSpace.spaceId]);
  const playerSleeping = wildsPlayerTapDestination(state.playerBreaths?.mode) === "dream";
  const sleepingKai = sleepingCreationBed ? Math.max(kaiMoment.uPulse, state.playerBreaths?.lastKaiUPulse ?? 0) : 0;
  const sleepPose = useMemo(() => {
    if (sleepingBed) return projectWildsBedSleepPose(sleepingBed, state.player, activeFloorY);
    if (sleepingCreationBed) return projectCreationBedSleepPose(sleepingCreationBed, state.player, activeFloorY, explorerIdentityKey || "", sleepingKai) ?? undefined;
    if (state.playerBreaths?.mode !== "sleep" || swimming || aerialStateRef.current.mode !== "ground") return undefined;
    const { x, z } = state.player;
    const naturalGround = siteSpace.spaceId === "wildz.space.outer.v1" && Math.abs(activeFloorY - outdoorFloorY) < .05;
    if (!naturalGround) return projectWildsGroundSleepPose(() => 0);
    const summit = wildsSummitRestCenter(siteRuntime.physical.climbingLandmarks, x, activeFloorY, z);
    const fit = (loam?: (x: number, z: number) => number) => projectWildsGroundSleepPose((dx, dz) => {
      const y = outdoorSurfaceAt(x + dx, z + dz, loam, activeFloorY);
      return (Number.isFinite(y) ? y : outdoorSurfaceAt(x + dx, z + dz)) - activeFloorY;
    }, summit);
    return { ...fit(), onTerrain: fit };
  }, [activeFloorY, aerialStateRef, explorerIdentityKey, outdoorFloorY, outdoorSurfaceAt, siteRuntime, siteSpace.spaceId, sleepingBed,
    sleepingCreationBed, sleepingKai, state.player, state.playerBreaths?.mode, swimming]);
  // The sleeper lies across the surface, offset from the standing anchor.
  const sleepingBody = useMemo(() => sleepPose ? {
    x:state.player.x + sleepPose.position[0] + Math.sin(sleepPose.heading)*.725,
    z:state.player.z + sleepPose.position[2] + Math.cos(sleepPose.heading)*.725,
    y:activeFloorY + (sleepPose.surfaceY ?? sleepPose.position[1])
  } : undefined,[sleepPose,state.player.x,state.player.z,activeFloorY]);
  useEffect(() => { setFirstPerson(false); }, [explorerIdentityKey, siteSpace.spaceId, playerSleeping, vistaHeading]);
  const boot = useMemo<WildsPresenceMotion["contact"]>(() => ({
    x: 0, y: 0, z: 0, atMs: -Infinity, sequence: 0, spaceId: siteSpace.spaceId, reach: 0, surface: "grass", landing: false
  }), [siteSpace.spaceId]);
  const animatedSteps = !!presenceMotion && !!contactSurfaceAt && !firstPerson && !!readability.motionScale && !suspended;
  const plantBoot = (x: number, z: number) => {
    if (!contactSurfaceAt || !presenceMotion) return;
    boot.x = x; boot.y = activeFloorY; boot.z = z;
    boot.surface = contactSurfaceAt(boot, siteSpace.spaceId);
    if (boot.surface === "shallow-water") boot.y = aquaticPresentation.waterSurfaceY;
    boot.atMs = performance.now();
    boot.sequence++;
    const sound = onPresenceSound && wildsContactSound(boot.surface, boot.sequence, false, presenceMotion.crouched, running);
    if (sound) onPresenceSound?.(sound);
  };
  const hasAdmittedCreations = Boolean(creationSource?.projections.length);
  return (
    <HandLightSocket.Provider value={handSocket}>
    <WildsReadabilityProvider value={readability}>
    <Nameplates.Provider value={labels}>
    <MeterLayout.Provider value={battleMotion?.capsuleMotion ? null : meterLayout}>
      <color attach="background" args={[interior ? "#020304" : kaiSky]} />
      <fog attach="fog" args={[interior ? "#020304" : kaiFog, interior ? 2 : fogNear, interior ? 22 : fogFar]} />
      {(!interior || hasSky.current) && <WildsCelestialSky paused={interior} expression={kaiExpression} combat={!!state.battle || !!duel} player={state.player} floorY={activeFloorY} celestialKey={celestialKey} qualityProfile={qualityProfile} submerged={actualCameraSubmergedRef} />}
      <WildsAtmosphere retainSky={hasSky.current} waterSurfaceY={aquaticPresentation.waterSurfaceY} dust={dust} floorY={activeFloorY} room={room} submerged={actualCameraSubmergedRef} celestialKey={celestialKey} interior={interior} caveLight={caveLight} crossing={interior && siteRuntime.physical.portals.some(p=>p.toSpaceId===siteSpace.spaceId && p.requiresSubmersion)} encounter={state.encounter} expression={kaiExpression} missionProgress={state.missionProgress} nightRig={nightRig} player={state.player} qualityProfile={qualityProfile} />
      <CameraRig table={seated ? playingTable : undefined} releaseTable={()=>{if(seat)setSeat({...seat,released:true});}} camp={trailLight?.frameFire ? trailLight.fire : null} landing={landingContactRef} combat={!!state.battle} qualityReducedMotion={qualityProfile.reducedMotion} room={room} equipmentControlsRef={equipmentControlsRef} firstPerson={firstPerson} eyeHeight={eyeHeight} eyePoseRef={eyePoseRef} onExitFirstPerson={() => setFirstPerson(false)} terrainElevation={activeFloorY} actualCameraSubmergedRef={actualCameraSubmergedRef} verticalTraversalRef={verticalTraversalRef} aquaticPresentation={aquaticPresentation} onCameraHeadingChange={onCameraHeadingChange} vistaHeading={vistaHeading} siteRuntime={siteRuntime} siteSpace={siteSpace} player={state.player} />
      <WildsUnderwaterAtmosphere opensInWater={opensInWater} player={state.player} floor={activeFloorY}
        companion={swimming && !suspended && !state.battle ? presenceMotion?.companion : undefined}
        vertical={verticalTraversalRef} flow={flow} surfaceY={aquaticPresentation.waterSurfaceY}
        cameraSubmergedRef={actualCameraSubmergedRef} qualityProfile={qualityProfile} surfaceFog={interior ? "#020304" : kaiFog} surfaceFogFar={interior ? 22 : fogFar} surfaceFogNear={interior ? 2 : fogNear} surfaceSky={interior ? "#020304" : kaiSky} />
      {WILDS_DIAGNOSTICS_ENABLED ? <WildsDiagnostics environment={{
        authoredDarkness: interior ? 1 : darkness.amount,
        dayPhase: kaiExpression.dayPhase,
        darknessSource: darkness.source,
        kaiCoordinate: kaiMoment.latticeCoordinate,
        lanternEnabled: nightRig.lanternVisible,
        nightAmount: kaiExpression.night.amount,
        reducedMotion: qualityProfile.reducedMotion,
        starCount: wildsStarCountForTier(qualityProfile.tier)
      }} qualityProfile={qualityProfile} siteRuntime={siteRuntime} state={state} /> : null}
      <SceneryWindow center={center}>
      <WorldFrame>
        {destination && outdoor && !suspended && !state.battle && !sleepPose &&
          <WildsWalkingLights player={state.player} target={destination} floor={activeFloorY}
            ground={outdoorSurfaceAt} index={wildlifeCover} swims={aerialCapabilities.includes("swim")}/>}
        {groveGrip && !suspended && <GroveVine vertical={verticalTraversalRef} player={state.player}
          floor={activeFloorY} still={qualityProfile.reducedMotion}/>}
        <WildsBonfire fire={interior ? null : trailLight?.fire} player={state.player} floor={activeFloorY}/>
        <WildsGroundContactEffects boot={animatedSteps ? boot : undefined} landing={landingContactRef} presenceMotion={presenceMotion} work={activeWorkSource} player={state.player}
          floorY={activeFloorY} spaceId={siteSpace.spaceId} siteRuntime={siteRuntime} profile={qualityProfile} suspended={suspended} />
        {equipmentControlsRef?<WildsEquipmentEffects controls={equipmentControlsRef} player={state.player} floorY={activeFloorY}/>:null}
        <SceneryCenter.Consumer>{sceneryCenter => <SearchableTerrain sceneryCenter={sceneryCenter}
          constructionTerrainPads={constructionTerrainPads} monumentLightState={monumentLightState}
          activeWorkSource={activeWorkSource}
          kaiUPulse={kaiMoment.uPulse} sky={kaiExpression.sky}
          enabled={searchEnabled}
          missionProgress={state.missionProgress}
          onSearchPoint={onSearchPoint}
          onSelectOverlook={onSelectOverlook}
          player={state.player}
          terrainElevation={activeFloorY}
          qualityProfile={qualityProfile}
          worldMastery={state.worldMastery}
          livingWorld={livingWorld}
          worldMode={worldMode}
          siteRuntime={siteRuntime}
          siteSpace={siteSpace}
          onSitePortal={onSitePortal}
        />}</SceneryCenter.Consumer>
        {burrowPreview && <WildsBurrowGhost preview={burrowPreview} player={state.player} elevation={activeFloorY} />}
        <WildsAmbientLife enabled={siteSpace.spaceId === "wildz.space.outer.v1"} player={state.player} qualityProfile={qualityProfile} siteRuntime={siteRuntime} terrainElevation={activeFloorY} compactBirds={hasAdmittedCreations} />
        <WildsEcologyEnvironment livingWorld={livingWorld} player={state.player} terrainElevation={activeFloorY} worldMode={worldMode} siteRuntime={siteRuntime} />
        {groves.length > 0 && <WildsRegenerativeGroveEnvironment groves={groves} player={state.player} terrainElevation={activeFloorY} siteRuntime={siteRuntime} />}
        {creationSource && (creationEditing || creationPreview || creationSource.projections.length > 0) && creationWorldId ?<WildsCreations source={creationSource} worldId={creationWorldId} spaceId={siteSpace.spaceId} position={{x:state.player.x,y:activeFloorY,z:state.player.z}} profile={qualityProfile} reserveNearbyCreations/>:null}
        {creationEditing && !creationPreview && <CreationSurfacePreparation resolution={qualityProfile.tier==='low'?256:512} />}
        {creationPreview ? <WildsCreationPreview resolution={qualityProfile.tier==='low'?256:512} preview={creationPreview} viewer={{x:state.player.x,y:activeFloorY,z:state.player.z}} /> : null}
        {fieldGame && <group position={[-state.player.x,-activeFloorY,-state.player.z]}>
          <WildsFieldGameProps game={fieldGame}/>
        </group>}
        <WildsContinuousConstruction spaceId={siteSpace.spaceId} world={livingWorld} player={state.player} terrainElevation={activeFloorY} preview={constructionPreview} selectable={constructionSelectionEnabled} onSelect={onSelectConstruction} onDrag={onDragConstruction} activeComponentId={activeConstructionId} />
        <WildsStewardEnvironment
          activeWorkSource={activeWorkSource}
          placementPreview={stewardPlacementPreview}
          kaiUPulse={kaiMoment.uPulse}
          livingWorld={livingWorld}
          onInteractSource={playerTapEnabled ? onInteractResource : undefined}
          pending={resourcePending}
          player={state.player}
          siteRuntime={siteRuntime}
          siteSpaceId={siteSpace.spaceId}
          terrainElevation={activeFloorY}
        />
        {siteSpace.spaceId==='wildz.space.outer.v1'&&clearancePiles?<WildsBuildingClearancePiles piles={clearancePiles} player={state.player} elevation={activeFloorY} onCollect={playerTapEnabled ? onCollectClearance : undefined}/>:null}
        {nourishment ? <SceneryCenter.Consumer>{sceneryCenter => <WildsNourishmentEnvironment {...nourishment} sceneryCenter={sceneryCenter} sleepingBody={sleepingBody} interactive={playerTapEnabled} traffic={traffic} compactScenery={hasAdmittedCreations} crouched={crouched} cover={wildlifeCover} presenceMotion={presenceMotion} suspended={suspended} qualityTier={qualityProfile.tier} harvestedSources={livingWorld?.harvestedSources} siteRuntime={siteRuntime} origin={{...state.player,y:activeFloorY}} kaiUPulse={kaiMoment.uPulse} spaceId={siteSpace.spaceId} />}</SceneryCenter.Consumer> : null}
        <WildsBossEnvironment livingWorld={livingWorld} player={state.player} qualityProfile={qualityProfile} terrainElevation={activeFloorY} />
        <EncounterSequence clueEnabled={searchEnabled && playerTapEnabled} motion={battleMotion?.capsuleMotion} battleActor={wildBattleActor} feedback={battleMotion?.feedback} onSearchPoint={onSearchPoint} state={state} terrainElevation={activeFloorY} siteRuntime={siteRuntime} siteSpace={siteSpace} />
        {!!crowd?.length && <WildsWalkingCrowd rows={crowd} detailed={visibleRemotePlayers} anchor={state.player}
          terrainY={activeFloorY} siteRuntime={siteRuntime} spaceId={siteSpace.spaceId} />}
        {visibleRemotePlayers.map((player) => <RemoteExplorer showParty={!duel} key={player.playerId} player={player} localPlayer={state.player} onSelect={playerTapEnabled ? onSelectPlayer : undefined} siteRuntime={siteRuntime} siteSpace={siteSpace} terrainElevation={activeFloorY} />)}
        {trainers.map((trainer, index) => (
          index < 10 && Math.hypot(trainer.position[0] - state.player.x, trainer.position[2] - state.player.z) <= 28
            ? <TrainerExplorer key={trainer.id} memories={livingWorld?.trainers[trainer.id]?.battleMemories}
                playerHands={!homePaused && !duel && playerTapEnabled ? handActionsRef : undefined}
                vertical={verticalTraversalRef} crouched={crouched} trainer={trainer} localPlayer={state.player} onSelect={playerTapEnabled ? onSelectTrainer : undefined} siteRuntime={siteRuntime} siteSpace={siteSpace} terrainElevation={activeFloorY} />
            : null
        ))}
      </WorldFrame>
      </SceneryWindow>
      {/* Three counts only visible lights. Hiding a light inside the walking
          party would relink the world's lit materials when a duel begins. */}
      <pointLight ref={companionLight} castShadow={false} decay={1.8} distance={6} intensity={0} />
      <group visible={!duel}>
      <AerialPlayerFrame animatedSteps={animatedSteps} sceneFloorY={activeFloorY} running={running} presenceMotion={presenceMotion} contactSurfaceAt={contactSurfaceAt} onPresenceSound={onPresenceSound} suspended={suspended} onJumpTravel={onJumpTravel} creationNavigation={creationNavigation} kaiUPulse={kaiMoment.uPulse} aquaticPresentation={aquaticPresentation} capabilities={aerialCapabilities} flightEndurancePotential={flightEndurancePotential} wingBonusPercent={wingBonusPercent} horizontalAllowedRef={horizontalAllowedRef} liftPotential={liftPotential} livingPhysicalObstacles={livingPhysicalObstacles} pressurePotential={pressurePotential} swimStamina={state.energy} onEnergyChange={onAerialEnergyChange} onModeChange={onAerialModeChange} onLandingRequired={onLandingRequired} onVerticalReadoutChange={onVerticalReadoutChange} player={state.player} runtime={aerialStateRef} terrainObstacleNeighborhood={terrainObstacleNeighborhood} verticalIntentRef={verticalIntentRef} verticalTraversalRef={verticalTraversalRef} siteRuntime={siteRuntime} siteSpace={siteSpace} landingContactRef={landingContactRef}>
        <group ref={explorerMesh} userData={{wildsLocalPlayer: true}} onClick={(event) => {
            if (!playerTapEnabled || event.delta > 5) return;
            event.stopPropagation();
            if (playerSleeping) onSleepingPlayerTap?.(); else setFirstPerson(true);
          }}>
          <WildsExplorer atCounter={!!seated} tablePose={seated && playingTable ? {x:playingTable.x-state.player.x, y:playingTable.y-activeFloorY+.018, z:playingTable.z-state.player.z, signal:fieldGame?.signal} : undefined}
            passageSpace={siteSpace.spaceId} passageRuntime={siteRuntime} opensInWater={opensInWater} onCall={onCall} handLight={trailLight?.hand} onBootPlant={animatedSteps ? plantBoot : undefined} presenceMotion={presenceMotion} crouched={crouched} running={running} firstPerson={firstPerson && !seated} facingRef={playerFacingRef} eyePoseRef={eyePoseRef}
          aerialPalette={activeAppearance?.palette}
          aerialStateRef={aerialStateRef}
          verticalTraversalRef={verticalTraversalRef}
          landingContactRef={landingContactRef}
          handActionsRef={handActionsRef} equipmentControlsRef={equipmentControlsRef}
          heldCreationEquipment={heldCreationEquipment}
          character={character}
          look={previewLook??look}
          identityKey={explorerIdentityKey}
          kaiUPulse={kaiMoment.uPulse}
          bodyReadiness={state.energy}
          sleepPose={sleepPose}
          style={character.gender}
          groundSurfaceAt={outdoor ? outdoorSurfaceAt : undefined}
          sceneFloorY={activeFloorY}
          worldPosition={state.player}
        />
          </group>
        {!crewTravelRuntime?.current.has(state.selectedAssetId) && (<ActiveCompanion companionLight={companionLight} traffic={traffic} homeVisit={homeVisit} cover={wildlifeCover} asset={activeAsset ?? undefined} appearance={activeAppearance} presenceMotion={presenceMotion} battleActor={playerBattleActor} feedback={battleMotion?.feedback} hunt={nourishment?.hunt} suspended={suspended} world={livingWorld} partyCanClimb={partyCanClimb} crewTravelRuntime={crewTravelRuntime} crewRelocationKey={state.partyTravelRevision ?? 0} key={activeAsset?.manifest.ownerReceizId} kaiUPulse={kaiMoment.uPulse} locomotion={swimming ? "swim" : aerialStateRef.current.mode !== "ground" ? "air" : "ground"} activeWorkSource={activeWorkSource} activeCapabilityFamily={activeCapabilityFamily} crewModes={crewModes} obstacles={crewObstacles} siteRuntime={siteRuntime} siteSpace={siteSpace} state={state} terrainElevation={activeFloorY} />)}
      </AerialPlayerFrame>
      {crewTravelRuntime?.current.get(state.selectedAssetId)?.spaceId === siteSpace.spaceId && (<ActiveCompanion companionLight={companionLight} traffic={traffic} homeVisit={homeVisit} cover={wildlifeCover} asset={activeAsset ?? undefined} appearance={activeAppearance} presenceMotion={presenceMotion} battleActor={playerBattleActor} feedback={battleMotion?.feedback} hunt={nourishment?.hunt} suspended={suspended} world={livingWorld} partyCanClimb={partyCanClimb} crewTravelRuntime={crewTravelRuntime} crewRelocationKey={state.partyTravelRevision ?? 0} key={activeAsset?.manifest.ownerReceizId} kaiUPulse={kaiMoment.uPulse} locomotion="ground" activeWorkSource={activeWorkSource} activeCapabilityFamily={activeCapabilityFamily} crewModes={crewModes} obstacles={crewObstacles} siteRuntime={siteRuntime} siteSpace={siteSpace} state={state} terrainElevation={activeFloorY} />)}
      <group name="grounded-support-companions" visible={!swimming}>
        <SupportCompanions traffic={traffic} presence={swimming || state.battle ? undefined : presenceMotion} cover={wildlifeCover} suspended={suspended} world={livingWorld} partyCanClimb={partyCanClimb} crewTravelRuntime={crewTravelRuntime} crewRelocationKey={state.partyTravelRevision ?? 0} kaiUPulse={kaiMoment.uPulse} cards={supportCards} conditions={state.adventureConditions} crewModes={crewModes} obstacles={crewObstacles} player={state.player} siteRuntime={siteRuntime} siteSpace={siteSpace} terrainElevation={activeFloorY} />
      </group>
      </group>
      {duel && <WildsFieldDuel stick={battleMotion?.stick} key={duel.battle.id} duel={duel} uPulse={kaiMoment.uPulse}
        asset={trailCard(state.inventory, duel.battle.players[duel.selfId]!.card.assetId) ?? undefined} reducedMotion={qualityProfile.reducedMotion}
        suspended={suspended} onImpact={battleMotion?.onImpact}
        place={() => {
          const {x,z} = state.player;
          return duelStage(state.player, (px,pz) => outdoor ? outdoorSurfaceAt(px,pz) - outdoorFloorY : 0,
            queryWildsObstacles(wildlifeCover, {minX:x-7,maxX:x+7,minZ:z-7,maxZ:z+7}), visibleRemotePlayers);
        }} />}
      {/* Only membership-aware runtimes guarantee a render on first dispatch.
          Plain refs retain polling so an in-place dispatch is never missed. */}
      {crewTravelRuntime && (crewTravelMembershipRevision === undefined || crewTravelRuntime.current.size > 0) && <IndependentCrewTravel suspended={suspended} world={livingWorld} runtime={crewTravelRuntime} state={state} obstacles={crewObstacles} siteRuntime={siteRuntime} siteSpace={siteSpace} terrainElevation={activeFloorY} qualityProfile={qualityProfile} />}
      <WildsBattleMotion battle={state.battle} control={battleMotion} player={playerBattleActor}
        playerFormId={playerBattleForm}
        wild={wildBattleActor} wildFormId={state.encounter.phase === "idle" ? undefined : state.encounter.formId}
        reducedMotion={qualityProfile.reducedMotion} suspended={suspended} />
      {homeVisit && homeResidents && <WildsHomeResidents rested={homeResidents.rested} visit={homeVisit} cover={wildlifeCover} shelterPosition={homeResidents.shelterPosition} runtime={siteRuntime} obstacles={crewObstacles} suspended={homePaused} conditions={state.adventureConditions} cards={homeResidentCards} player={state.player} terrainElevation={activeFloorY} reducedMotion={qualityProfile.reducedMotion} />}
      {(!interior || hasSky.current) && <WildsKaiAtmosphereGeometry paused={interior} expression={kaiExpression} qualityProfile={qualityProfile} submerged={actualCameraSubmergedRef}>
        {worldSparkles}
      </WildsKaiAtmosphereGeometry>}
    </MeterLayout.Provider>
    </Nameplates.Provider>
    </WildsReadabilityProvider>
    </HandLightSocket.Provider>
  );
}

function AerialPlayerFrame({ animatedSteps, sceneFloorY, running, presenceMotion, contactSurfaceAt, onPresenceSound, suspended, creationNavigation, kaiUPulse, aquaticPresentation, capabilities, children, onJumpTravel, flightEndurancePotential, wingBonusPercent, horizontalAllowedRef, liftPotential, livingPhysicalObstacles, pressurePotential, swimStamina, onEnergyChange, onModeChange, onLandingRequired, onVerticalReadoutChange, player, runtime, terrainObstacleNeighborhood, verticalIntentRef, verticalTraversalRef, siteRuntime, siteSpace, landingContactRef }: {
  animatedSteps?: boolean;
  sceneFloorY?: number;
  running: boolean;
  suspended: boolean;
  presenceMotion?: WildsPresenceMotion;
  contactSurfaceAt?: WildsEmbodiedSnapshot["surfaceAt"];
  onPresenceSound?: (sound: WildsEmbodiedSound) => void;
  landingContactRef: MutableRefObject<WildsLandingContact>;
  creationNavigation?:CreationNavigation;
  creationSource?:Pick<CreationPhysicalSnapshot,'projections'|'definitions'>;
  creationWorldId?:string;
  aquaticPresentation: WildsAquaticPresentation;
  capabilities: readonly WildsTraversalCapability[];
  children: ReactNode;
  onJumpTravel?: (deltaSeconds: number) => void;
  kaiUPulse: number;
  flightEndurancePotential: number;
  wingBonusPercent: number;
  horizontalAllowedRef: MutableRefObject<boolean>;
  liftPotential: number;
  livingPhysicalObstacles: readonly import("@/features/play/wilds-terrain-obstacles").WildsTerrainObstacle[];
  pressurePotential: number;
  swimStamina: number;
  onEnergyChange: (energy: number) => void;
  onModeChange: (mode: WildsAerialMode) => void;
  onLandingRequired: (reason: WildsAerialLandingReason) => void;
  onVerticalReadoutChange: (layer: WildsVerticalTraversalState["layer"], value: number, safeMin: number, safeMax: number, blockerId: string | null) => void;
  player: PlayState["player"];
  runtime: MutableRefObject<WildsAerialTraversalState>;
  terrainObstacleNeighborhood: import("@/features/play/wilds-grounded-movement").WildsAerialObstacleNeighborhood;
  verticalIntentRef: MutableRefObject<WildsVerticalTraversalIntent>;
  verticalTraversalRef: MutableRefObject<WildsVerticalTraversalState>;
  siteRuntime: WildsSiteRuntimeProjection;
  siteSpace: WildsSiteSpaceState;
}) {
  const group = useRef<THREE.Group>(null);
  const previousPlayer = useRef(player);
  const publishedMode = useRef(runtime.current.mode);
  const publishedEnergy = useRef(100);
  const publishedVertical = useRef({ layer: "ground" as WildsVerticalTraversalState["layer"], value: Number.NaN, safeMin: Number.NaN, safeMax: Number.NaN, blockerId: null as string | null });
  const runtimeResult = useRef(useMemo(createWildsAerialRuntimeResult, []));
  const collisionSampleRef = useRef(useMemo(createWildsAerialCollisionSample, []));
  const sampleAerialCollision = useMemo(createWildsAerialCollisionSampler, []);
  const siteCollisionSampleRef = useRef(useMemo(() => ({ ...createWildsAerialCollisionSample(), floorY: Number.NaN, flooded: false, waterSurfaceY: Number.NaN }), []));
  const creationCollisionRef=useRef(useMemo(() => ({...createWildsAerialCollisionSample(),floorY:0}), []));
  const creationCollisionPoint=useRef({x:0,y:0,z:0});
  const publishedLandingRequired = useRef(false);
  const contactPoint = useRef({ x: 0, y: 0, z: 0 });
  const runtimeStep = useRef<WildsAerialRuntimeStep>({
    deltaSeconds: 0, flightEndurancePotential: 0, groundElevation: 0, hasFlight: false, hasGlide: false,
    horizontalDistance: 0, positionX: 0, positionZ: 0, verticalOffset: 0
  });
  const verticalStep = useRef<WildsVerticalTraversalStep>({
    deltaSeconds: 0, initialOffset: 0, intent: 0, layer: "ground", liftPotential: 0, assistedGlide: false,
    obstacleTopY: undefined, powered: false, pressurePotential: 0, stamina: 100,
    terrainElevation: 0, waterSurfaceY: 0
  });
  const weatherSample = useRef(useMemo(createWildsKaiWeatherSample, []));
  const weatherExposure = useRef({ rain: 0, wind: 1, sheltered: false });
  const weatherPoint = useRef({ x: 0, y: 0, z: 0 });
  // Reuse the movement index. The exposure test can only see six metres
  // upwind. Keep a margin so sub-metre motion needs no new query.
  const windCover = useRef<{source:typeof livingPhysicalObstacles; x:number; z:number; nearby:typeof livingPhysicalObstacles} | null>(null);
  const hasFlight = capabilities.includes("flight");
  const hasGlide = capabilities.includes("glide");
  const hasSwim = capabilities.includes("swim");
  // Collision is a projection of the exact geometry and sample coordinates.
  // Integrate motion every frame, while reusing contact at an unchanged pose.
  const collisionQuery = useMemo(() => ({
    x: player.x, z: player.z, groundElevation: aquaticPresentation.terrainElevation,
    spaceId: siteSpace.spaceId, siteRuntime, creationNavigation, livingPhysicalObstacles,
    terrainObstacles: terrainObstacleNeighborhood.obstacles, lastFootY: Number.NaN
  }), [player.x, player.z, aquaticPresentation.terrainElevation, siteSpace.spaceId,
    siteRuntime, creationNavigation, livingPhysicalObstacles, terrainObstacleNeighborhood.obstacles]);
  useFrame((_, delta) => {
    const prior = previousPlayer.current;
    const horizontalDistance = Math.hypot(player.x - prior.x, player.z - prior.z);
    previousPlayer.current = player;
    const groundElevation = aquaticPresentation.terrainElevation;
    const currentVertical = verticalTraversalRef.current;
    const siteInterior = siteSpace.spaceId !== "wildz.space.outer.v1";
    const collisionSample = collisionSampleRef.current;
    const siteCollision = siteCollisionSampleRef.current;
    const query = collisionQuery;
    const footY = currentVertical.layer === "air" ? currentVertical.worldY : groundElevation + .35;
    if (query.lastFootY !== footY) {
      if (siteInterior) {
        collisionSample.obstacleTopY = Number.NaN;
        collisionSample.ceilingY = Number.NaN;
        collisionSample.protectedAirspace = false;
        collisionSample.blockerId = null;
      } else {
        sampleAerialCollision(query, footY, query.livingPhysicalObstacles, collisionSample,
          WILDS_PLAYER_BODY_HEIGHT, WILDS_PLAYER_BODY_RADIUS, query.terrainObstacles);
      }
      writeWildsSiteRuntimeAerialCollision(siteCollision, query.siteRuntime, query.spaceId,
        query.x, footY, query.z, WILDS_PLAYER_BODY_HEIGHT, WILDS_PLAYER_BODY_RADIUS, query.groundElevation);
      mergeWildsAerialCollisionSample(collisionSample, siteCollision);
      if (query.creationNavigation) {
        const point = creationCollisionPoint.current;
        point.x = query.x; point.y = footY; point.z = query.z;
        const floor = Number.isFinite(siteCollision.floorY) ? siteCollision.floorY : groundElevation;
        const creationCollision = writeCreationAerialCollision(creationCollisionRef.current, query.creationNavigation,
          query.spaceId, point, floor, WILDS_PLAYER_BODY_RADIUS, WILDS_PLAYER_BODY_HEIGHT);
        mergeWildsAerialCollisionSample(collisionSample, creationCollision);
        siteCollision.floorY = creationCollision.floorY;
      }
      siteCollision.floorY = arenaFloorY(query.spaceId, query.x, query.z, siteCollision.floorY);
      query.lastFootY = footY;
    }

    const activeGroundElevation = typeof siteCollision.floorY === "number" && Number.isFinite(siteCollision.floorY) ? siteCollision.floorY : groundElevation;
    const activeWaterSurfaceY = typeof siteCollision.waterSurfaceY === "number" && Number.isFinite(siteCollision.waterSurfaceY) ? siteCollision.waterSurfaceY : aquaticPresentation.waterSurfaceY;
    const siteFlooded = siteCollision.flooded && Number.isFinite(siteCollision.waterSurfaceY)
      && activeWaterSurfaceY - activeGroundElevation > WILDS_SITE_SWIM_DEPTH
      && (!siteInterior || aquaticPresentation.scubaVisible);
    const aerialInput = runtimeStep.current;
    aerialInput.weatherLoad = 0;
    if (!siteInterior && runtime.current.mode !== "ground") {
      writeWildsKaiWeather(weatherSample.current, kaiUPulse, player.x, player.z);
      weatherPoint.current.x = player.x; weatherPoint.current.z = player.z;
      weatherPoint.current.y = currentVertical.worldY;
      let cover = windCover.current;
      if (!cover || cover.source !== livingPhysicalObstacles || Math.abs(cover.x-player.x)>2 || Math.abs(cover.z-player.z)>2) {
        cover = windCover.current = {source:livingPhysicalObstacles, x:player.x, z:player.z,
          nearby:nearbyWildsCover(livingPhysicalObstacles,player,8)};
      }
      writeWildsWeatherExposure(weatherExposure.current, weatherSample.current, weatherPoint.current, cover.nearby);
      aerialInput.weatherLoad = weatherSample.current.flightLoad * weatherExposure.current.wind;
    }
    aerialInput.bodyReadiness = swimStamina;
    aerialInput.deltaSeconds = delta;
    aerialInput.flightEndurancePotential = flightEndurancePotential;
    aerialInput.wingBonusPercent = wingBonusPercent;
    aerialInput.groundElevation = activeGroundElevation;
    aerialInput.hasFlight = hasFlight;
    aerialInput.hasGlide = hasGlide;
    aerialInput.horizontalDistance = horizontalDistance;
    aerialInput.positionX = player.x;
    aerialInput.positionZ = player.z;
    aerialInput.protectedAirspace = collisionSample.protectedAirspace;
    aerialInput.verticalOffset = currentVertical.offset;
    const advanced = writeWildsAerialRuntimeStep(runtime.current, aerialInput, runtimeResult.current);
    let layer = runtime.current.mode !== "ground"
      ? "air" as const
      : (siteFlooded || (!siteInterior && aquaticPresentation.mode === "swim")) && hasSwim
        ? "water" as const
        : "ground" as const;
    const verticalInput = verticalStep.current;
    verticalInput.deltaSeconds = delta;
    verticalInput.initialOffset = layer === "air"
        ? Math.max(.35, runtime.current.altitude - activeGroundElevation)
        : siteFlooded
          ? Math.max(.35, activeWaterSurfaceY - activeGroundElevation - .8)
          : aquaticPresentation.actorLocalY;
    verticalInput.intent = verticalIntentRef.current;
    verticalInput.layer = layer;
    verticalInput.liftPotential = liftPotential * (1 - (aerialInput.weatherLoad ?? 0) * .2);
    verticalInput.ceilingY = collisionSample.ceilingY;
    verticalInput.obstacleTopY = collisionSample.obstacleTopY;
    verticalInput.powered = runtime.current.mode === "flight";
    verticalInput.assistedGlide = runtime.current.mode === "glide";
    verticalInput.pressurePotential = pressurePotential;
    verticalInput.stamina = layer === "water" ? swimStamina : runtime.current.stamina;
    verticalInput.terrainElevation = activeGroundElevation;
    verticalInput.waterSurfaceY = activeWaterSurfaceY;
    verticalInput.steppedOff = horizontalDistance > .00001 && horizontalDistance < 2.2;
    const priorY = currentVertical.worldY;
    const priorJumpVelocity = currentVertical.jumpVelocity;
    writeWildsVerticalTraversalStep(currentVertical, verticalInput);
    // Non-swimmers can continue below the surface. Emit once on crossing,
    // never a second time when their feet reach the bottom.
    const falling = priorJumpVelocity !== undefined && priorJumpVelocity < 0;
    const wet = (siteCollision.flooded || aquaticPresentation.waterDepth > 0) && activeWaterSurfaceY > activeGroundElevation + .025;
    const entered = wet && falling && priorY > activeWaterSurfaceY && currentVertical.worldY <= activeWaterSurfaceY;
    const landed = falling && currentVertical.jumpVelocity === undefined && currentVertical.layer !== "air" && (!wet || !presenceMotion);
    if (entered && presenceMotion && !suspended) {
      recordWildsWaterEntry(presenceMotion, player, siteSpace.spaceId, performance.now(),
        activeGroundElevation, activeWaterSurfaceY, -priorJumpVelocity, onPresenceSound);
    } else if (landed) {
      recordWildsLandingContact(landingContactRef.current, performance.now(), siteSpace.spaceId, player,
        priorJumpVelocity, currentVertical.layer, activeGroundElevation,
        siteFlooded || aquaticPresentation.mode !== "land" ? activeWaterSurfaceY : Number.NaN);
    }
    if (presenceMotion && contactSurfaceAt) {
      const point = contactPoint.current;
      point.x = player.x; point.y = activeGroundElevation; point.z = player.z;
      const grounded = !suspended && currentVertical.layer === "ground" && !landed;
      const quiet = grounded && presenceMotion.crouched;
      const stepped = advanceWildsPresenceStride(presenceMotion.step, point, siteSpace.spaceId, grounded, quiet, running);
      if (!suspended && !entered && (landed || stepped)) {
        const surface = landed && landingContactRef.current.surface === "water"
          ? "shallow-water" : contactSurfaceAt(point, siteSpace.spaceId);
        if (landed) point.y = landingContactRef.current.y;
        else if (surface === "shallow-water") point.y = activeWaterSurfaceY;
        recordWildsPresenceContact(presenceMotion.contact, point, siteSpace.spaceId, performance.now(), surface, landed, quiet, running);
        const sound = (landed || !animatedSteps) && onPresenceSound && wildsContactSound(surface, presenceMotion.contact.sequence, landed, quiet, running);
        if (sound) onPresenceSound?.(sound);
      }
    }
    onJumpTravel?.(delta);
    layer = currentVertical.layer;
    runtime.current.altitude = currentVertical.worldY;
    if (runtime.current.landingRequired && !publishedLandingRequired.current) {
      publishedLandingRequired.current = true;
      onLandingRequired(runtime.current.landingReason ?? "landed");
    } else if (!runtime.current.landingRequired) {
      publishedLandingRequired.current = false;
    }
    horizontalAllowedRef.current = runtime.current.landingRequired ? false : advanced.horizontalAllowed;
    const energyBucket = Math.max(0, Math.min(100, Math.round(runtime.current.stamina / 5) * 5));
    if (publishedEnergy.current !== energyBucket) {
      publishedEnergy.current = energyBucket;
      onEnergyChange(energyBucket);
    }
    if (publishedMode.current !== runtime.current.mode) {
      publishedMode.current = runtime.current.mode;
      onModeChange(runtime.current.mode);
    }
    const readoutValue = layer === "water"
      ? Math.max(0, activeWaterSurfaceY - (activeGroundElevation + currentVertical.offset))
      : currentVertical.offset;
    const readoutBucket = Math.round(readoutValue * 4);
    const minimumBucket = Math.round(currentVertical.safeMin * 4);
    const maximumBucket = Math.round(currentVertical.safeMax * 4);
    const priorReadout = publishedVertical.current;
    const physicallyRestricted = collisionSample.protectedAirspace
      || (Number.isFinite(collisionSample.ceilingY) && currentVertical.offset >= currentVertical.safeMax - .26)
      || (Number.isFinite(collisionSample.obstacleTopY) && currentVertical.worldY < collisionSample.obstacleTopY + .35 - .000001);
    const blockerId = layer === "air" && physicallyRestricted ? collisionSample.blockerId : null;
    if (priorReadout.layer !== layer || priorReadout.value !== readoutBucket || priorReadout.safeMin !== minimumBucket || priorReadout.safeMax !== maximumBucket || priorReadout.blockerId !== blockerId) {
      priorReadout.layer = layer;
      priorReadout.value = readoutBucket;
      priorReadout.safeMin = minimumBucket;
      priorReadout.safeMax = maximumBucket;
      priorReadout.blockerId = blockerId;
      onVerticalReadoutChange(layer, readoutValue, currentVertical.safeMin, currentVertical.safeMax, blockerId);
    }
    if (group.current) {
      const ledge = currentVertical.ledge;
      const release = currentVertical.ledgeRelease;
      const releaseBlend = wildsLedgeReleaseBlend(currentVertical);
      const actorLocalY = ledge ? ledge.worldY - (sceneFloorY ?? activeGroundElevation) : layer === "ground" ? 0 : currentVertical.offset;
      // Display the same height used by collision and the camera this frame.
      group.current.position.set(ledge ? ledge.actorX - player.x : (release?.x ?? 0) * releaseBlend,
        actorLocalY, ledge ? ledge.actorZ - player.z : (release?.z ?? 0) * releaseBlend);
    }
  }, -2);
  return <group ref={group}>{children}</group>;
}

// A deferred tile crossing changes only the terrain and its matching plants.
// The rest of the scene already committed the accepted player pose. Keeping
// the same children here avoids another actor, camera and effects render.
const SceneryCenter = createContext<WildsSceneryCenter>({ x: 0, z: 0 });
function SceneryWindow({ center, children }: { center: WildsSceneryCenter; children: ReactNode }) {
  const visible = visibleTerrainCenter(center, useDeferredValue(center));
  return <SceneryCenter.Provider value={visible}>{children}</SceneryCenter.Provider>;
}

function WorldFrame({ children }: { children: ReactNode }) {
  // Every child already projects relative to the accepted player/floor origin.
  // A second, eased rebase made the visible world trail those coordinates.
  return <group name="wilds-world-frame">{children}</group>;
}

// Attach to the travelling root, above the tallest headwear. Keep the text
// at a fixed screen size and let any extra lines grow away from the face.
const Nameplates = createContext<ReturnType<typeof fieldNameplates> | null>(null);
const overheadLabel = { transform: "translate3d(-50%, calc(-100% - 5px), 0)" };

function TrainerExplorer({ trainer, memories, localPlayer, onSelect, siteRuntime, siteSpace, terrainElevation, playerHands, vertical, crouched }: {
  playerHands?: MutableRefObject<WildsHandActionState>;
  vertical: MutableRefObject<WildsVerticalTraversalState>;
  crouched?: boolean;
  trainer: WildsTrainerProjection;
  memories?: unknown;
  localPlayer: PlayState["player"];
  onSelect?: (trainer: WildsTrainerProjection) => void;
  siteRuntime: WildsSiteRuntimeProjection;
  siteSpace: WildsSiteSpaceState;
  terrainElevation: number;
}) {
  const group = useRef<THREE.Group>(null);
  const hands = useRef<WildsHandActionState>({left:null,right:null});
  const answered = useRef(-Infinity);
  const owner = useContext(FieldContext)?.owner;
  const labels = useContext(Nameplates);
  const familiar = useMemo(() => trainerRecognizes(memories, trainer.id, owner), [memories, trainer.id, owner]);
  const bearing = useMemo(() => {
    let value = 0;
    for (const letter of trainer.id) value = (Math.imul(value, 31) + letter.charCodeAt(0)) >>> 0;
    return { style: value % 2 ? "female" as const : "male" as const, idle: (value % 360) * Math.PI / 180 };
  }, [trainer.id]);
  const [worldX, , worldZ] = trainer.position;
  const footing = useMemo(() => trainerFooting(worldX, worldZ,
    wildsSiteRuntimeGroundY(siteRuntime, siteSpace.spaceId, worldX, worldZ, Number.NaN)),
    [siteRuntime, siteSpace.spaceId, worldX, worldZ]);
  const position = useMemo(() => writeWildsTerrainActorPosition(
    new THREE.Vector3(), worldX, worldZ, localPlayer.x, localPlayer.z, 0, footing, terrainElevation
  ), [footing, worldX, worldZ, localPlayer.x, localPlayer.z, terrainElevation]);
  // A familiar trainer recognizes the explorer from farther away. Do the
  // sight check only when a body moves or the nearby solids change.
  const attention = useMemo(() => {
    const {x,y,z} = position;
    const reach = familiar ? 5.5 : 3;
    if (Math.abs(y) > 1.4 || x*x+z*z > reach*reach || x*x+z*z < .01) return bearing.idle;
    return wildsSiteReachClear(siteRuntime, siteSpace.spaceId, worldX, footing + 1.2, worldZ, -x, -z)
      ? Math.atan2(x,z) : bearing.idle;
  }, [position, familiar, bearing, siteRuntime, siteSpace.spaceId, worldX, worldZ, footing]);
  const facing = useRef(attention);
  useFrame((_, delta) => {
    if (!group.current) return;
    if (Math.abs(facing.current - attention) > .0001) {
      facing.current = nextWildsExplorerFacing(facing.current, attention, 1 - Math.exp(-6 * delta));
      if (Math.abs(Math.sin((facing.current - attention) / 2)) < .0001) facing.current = attention;
    }
    const player = playerHands?.current, trainerHands = hands.current;
    if (!player || vertical.current.ledge || (!player.left?.spar && !player.right?.spar && !trainerHands.recoil)) {
      group.current.rotation.y = facing.current;
      if (!player || vertical.current.ledge) {
        trainerHands.recoil=undefined;
        trainerHands.right=null;
      }
      return;
    }
    const now=performance.now(), {x,y,z}=group.current.position;
    const near=x*x+z*z<1.5*1.5;
    const hit=near && (touchingTrainer(player.left,now,x,y,z) ? player.left :
      touchingTrainer(player.right,now,x,y,z) ? player.right : null);
    if (hit && wildsSiteReachClear(siteRuntime,siteSpace.spaceId,localPlayer.x,terrainElevation+y,localPlayer.z,x,z)) {
      trainerHands.right=null;
      receiveTrainerContact(trainerHands,hit,now);
    }
    const impact=trainerHands.recoil;
    if (!impact || now-impact.at>1450) {
      trainerHands.recoil=undefined;
      trainerHands.right=null;
      group.current.rotation.y=facing.current;
      return;
    }
    const elapsed=now-impact.at;
    const angle=Math.atan2(x,z)-facing.current;
    const turn=THREE.MathUtils.smoothstep(elapsed,0,305)*(1-THREE.MathUtils.smoothstep(elapsed,900,1450));
    group.current.rotation.y=facing.current+Math.atan2(Math.sin(angle),Math.cos(angle))*turn;
    // One return jab. Stepping away, ducking or interrupting the windup
    // avoids it. Neither actor's accepted world position is displaced.
    if (elapsed>=375 && answered.current!==impact.at) {
      answered.current=impact.at;
      if (elapsed<510 && x*x+z*z<.95*.95 && Math.abs(y-vertical.current.offset)<.4 &&
          beginWildsHandAction(trainerHands,"right","strike",now) && trainerHands.right) trainerHands.right.spar=true;
    }
    if (near && !crouched && trainerHands.right && touchingTrainer(trainerHands.right,now,0,vertical.current.offset,0) &&
        wildsSiteReachClear(siteRuntime,siteSpace.spaceId,localPlayer.x,terrainElevation+y,localPlayer.z,x,z))
      receiveTrainerContact(player,trainerHands.right,now);
  }, -.3);
  const rosterName = creatureForm(trainer.rosterFormIds[0])?.name ?? trainer.affinity;
  const distance = Math.hypot(trainer.position[0] - localPlayer.x, trainer.position[2] - localPlayer.z);
  const canChallenge = distance <= 12 && !!onSelect;
  return <group
    name={`trainer-${trainer.id}`}
    onClick={onSelect ? (event) => { event.stopPropagation(); onSelect(trainer); } : undefined}
    position={position}
    ref={group}
  >
    <WildsExplorer handActionsRef={hands} identityKey={`trainer:${trainer.id}`} remote style={bearing.style} worldPosition={{ x: trainer.position[0], z: trainer.position[2] }} />
    <Html calculatePosition={labels?.trainer} className="wilds-trainer-challenge-anchor" style={overheadLabel} occlude={false} position={[0, 1.62, 0]} zIndexRange={[14, 1]}>
      <button aria-label={canChallenge ? `Battle trainer ${trainer.name}` : `Trainer ${trainer.name}, level ${trainer.challengeLevel}`}
        className="wilds-trainer-challenge-prompt" disabled={!canChallenge} title={rosterName}
        onClick={event => { event.stopPropagation(); onSelect?.(trainer); }} type="button">
        <span>{trainer.name} · Lv. {trainer.challengeLevel}</span>
        <small>Tap to challenge</small>
      </button>
    </Html>
  </group>;
}

function isBattleTelemetryPhase(phase: PlayState["encounter"]["phase"]) {
  return phase === "player_turn" || phase === "capture_ready" || phase === "fled" || phase === "defeated";
}

/** Plans are produced by a bounded timer, never by the render-frame writer. */
function useCrewFollower(input: {
  friend?: ReturnType<typeof trailCharacter>; attention?: WildsPresenceMotion["attention"]; speech?: FieldExpression;
  traffic?: CreatureTraffic; cover?: WildsObstacleIndex; bodyScale: number;
  player: PlayState["player"]; terrainElevation: number; siteRuntime: WildsSiteRuntimeProjection;
  siteSpace: WildsSiteSpaceState; obstacles: readonly WildsTerrainObstacle[];
  assetId: string; proofDigest: string; crewTravelRuntime?: MutableRefObject<WildsCrewTravelRuntime>; crewRelocationKey?: string | number; kaiUPulse: number; locomotion?: "ground" | "swim" | "air"; enabled: boolean; mode: "follow" | "roam"; cadenceMs: number; seed: number; lead?: number; offsetX: number; offsetZ: number;
  workSource?: WildsActiveWorkSource | null;
  partyCanClimb?: boolean;
  suspended?: boolean;
  travelerCanClimb?: boolean;
  world?: WildsWorldProjection | null;
}) {
  const group = useRef<THREE.Group>(null);
  // Keep one mounted leader and label. Paths, work and movement belong to
  // the individual creature and must never carry across a swipe.
  const {traffic,assetId,siteSpace: {spaceId}}=input;
  useLayoutEffect(()=>()=>{traffic?.remove(assetId);},[traffic,assetId,spaceId]);
  const latest = useRef(input); latest.current = input;
  const retainedTravel = input.crewTravelRuntime?.current.get(input.assetId);
  const {
    gait, resetPresentation, facingMotion, localPresentation, followMotion, lastTravel, position,
    stepState, directState, target, workAnchor, targetFloor, directWaypoints, path, priorLocomotion,
    returningFromWork, initiative, alongside, heading, fallbackTarget, relocatedKey, relocationPoint, relocationSample
  } = useMemo(() => {
    const seed = latest.current;
    const {player, terrainElevation, proofDigest} = seed;
    const retainedTravel = seed.crewTravelRuntime?.current.get(assetId);
    const origin = { x: player.x, y: terrainElevation, z: player.z };
    const retained = retainedTravel?.proofDigest === proofDigest && retainedTravel.spaceId === spaceId ? retainedTravel.position : null;
    const ref = <T,>(current: T) => ({ current });
    const target = ref({ ...origin });
    return {
      gait: ref({ x: 0, y: 0, z: 0, distance: 0, speed: 0, travelled: 0, pawHeight: undefined as ((x:number, z:number) => number) | undefined }),
      resetPresentation: ref(true),
      facingMotion: ref({ x: 0, z: 0 }),
      localPresentation: ref({ x: 0, y: 0, z: 0 }),
      followMotion: ref({ x: player.x, z: player.z, changedAt: performance.now() / 1000, speed: 0 }),
      lastTravel: ref(retainedTravel),
      position: ref({ ...(retained ?? origin) }),
      stepState: ref(createWildsCrewPathStepState()),
      directState: ref(createWildsCrewPathStepState()),
      target,
      workAnchor: ref({ sourceId: "", startedAtMs: NaN, x: 0, z: 0 }),
      targetFloor: ref({ x: NaN, z: NaN, perch: undefined as ReturnType<typeof summitFormation>, floor: NaN, runtime: seed.siteRuntime, space: "", interiorFloor: NaN, y: terrainElevation }),
      directWaypoints: ref<Readonly<WildsCrewNavigationPoint>[]>([target.current]),
      path: ref<readonly Readonly<WildsCrewNavigationPoint>[]>([]),
      priorLocomotion: ref(seed.locomotion ?? "ground"),
      returningFromWork: ref(false),
      initiative: ref({ x: 0, z: 0 }),
      alongside: ref({ playerX: player.x, playerZ: player.z, movingUntil: 0, yaw: 0, initialized: false }),
      heading: ref({ playerX: player.x, playerZ: player.z, heading: 0, desiredHeading: 0 }),
      fallbackTarget: ref<{ requestedX: number; requestedZ: number; target: Readonly<WildsCrewNavigationPoint> } | null>(null),
      relocatedKey: ref(seed.crewRelocationKey),
      relocationPoint: ref(origin),
      relocationSample: ref({ allowed: false, y: NaN })
    };
    // Reset the path at a portal without destroying the creature rig and
    // its linked materials. Movement and proof appends keep the live path.
  }, [assetId, spaceId]);
  if (retainedTravel) lastTravel.current = retainedTravel;
  useLayoutEffect(() => {
    if (group.current) group.current.rotation.y = 0;
  }, [assetId, spaceId]);
  useWildsEmbodiedSource(`crew:${input.assetId}`, () => ({
    id: `crew:${latest.current.assetId}`, kind: 'creature', position: position.current,
    spaceId: latest.current.siteSpace.spaceId,
    active: latest.current.enabled && !latest.current.suspended,
    locomotion: latest.current.locomotion ?? 'ground'
  }));
  const pause = useMemo(createTrailPause,[input.assetId,input.siteSpace.spaceId,input.crewRelocationKey]);
  const navigationOrigin = input.workSource?.position ?? input.player;
  const originX = Math.floor(navigationOrigin.x / 16) * 16, originZ = Math.floor(navigationOrigin.z / 16) * 16;
  const allowAccompaniedWading = input.mode === "follow" && !input.workSource && !retainedTravel;
  const canClimb = input.workSource ? input.travelerCanClimb === true : allowAccompaniedWading && input.partyCanClimb === true;
  const sampleSegment = useMemo(() => {
    const prepare = () => createWildsCrewPhysicalSampler({ canClimb, bodyScale:input.bodyScale, runtime: input.siteRuntime,
      spaceId: input.siteSpace.spaceId, obstacles: input.obstacles, originX, originZ, allowAccompaniedWading });
    return allowAccompaniedWading ? deferredCrewSampler(prepare) : prepare();
  }, [input.siteRuntime, input.siteSpace.spaceId, input.obstacles, originX, originZ, allowAccompaniedWading, canClimb,input.bodyScale]);
  const authority = useMemo<WildsCrewNavigationAuthority>(() => ({ mode: "walk", permittedModes: ["walk"], sampleSegment }), [sampleSegment]);
  const frameInput = useMemo(() => ({ ...authority, speed: 5.5, deltaSeconds: 0, accompanyingSpeedLimit: 72 }), [authority]);
  const latestAuthority = useRef(authority);
  const travelAuthority = useMemo(() => createWildsCrewTravelAuthority({runtime:input.siteRuntime,spaceId:input.siteSpace.spaceId,obstacles:input.obstacles,world:input.world}), [input.siteRuntime,input.siteSpace.spaceId,input.obstacles,input.world]);
  const latestTravelAuthority = useRef(travelAuthority); latestTravelAuthority.current = travelAuthority;
  useEffect(() => {
    latestAuthority.current = retainedTravel ? travelAuthority(position.current,input.travelerCanClimb) : authority;
  }, [retainedTravel,travelAuthority,authority,input.travelerCanClimb,position]);
  function writeTarget(current: typeof input, delta: number) {
    if (current.mode === "follow" && !current.workSource && !current.crewTravelRuntime?.current.has(current.assetId)) {
      // The original companion formation is player-relative. Rotating this
      // destination and independently chasing each input packet caused vibration.
      const lead = initiative.current;
      if (current.lead && !returningFromWork.current) {
        const dx = current.player.x - alongside.current.playerX, dz = current.player.z - alongside.current.playerZ;
        if (dx || dz) writeTrailLead(lead,dx,dz,Math.hypot(dx,dz),current.lead);
      } else lead.x = lead.z = 0;
      target.current.x = current.player.x + current.offsetX + lead.x;
      target.current.z = current.player.z + current.offsetZ + lead.z;
    } else writeWildsCrewAlongsideTarget(target.current, heading.current, current.player, current.offsetX, delta);
    let x = target.current.x, z = target.current.z;
    const excursion = current.mode === "roam" && (!current.locomotion || current.locomotion === "ground") ? current.crewTravelRuntime?.current.get(current.assetId) : undefined;
    if (current.workSource) {
      writeWildsWorkApproachAnchor(workAnchor.current, current.workSource, current.player);
      x = workAnchor.current.x; z = workAnchor.current.z;
    } else if (excursion?.spaceId === current.siteSpace.spaceId) {
      x = excursion.target.x; z = excursion.target.z;
    } else if (current.mode === "roam" && (!current.locomotion || current.locomotion === "ground")) {
      const cadence = Math.max(2500, Math.min(12000, current.cadenceMs * 2));
      const visit = Math.floor(current.kaiUPulse / 1_000_000 * KAI_PULSE_DURATION_MS / cadence);
      const angle = current.seed + visit * 2.399963229728653;
      const radius = Math.max(1.1, Math.min(2.8, current.cadenceMs / 1600));
      x += Math.cos(angle) * radius; z += Math.sin(angle) * radius;
    }
    const cached = targetFloor.current;
    const interiorFloor = current.siteSpace.spaceId === "wildz.space.outer.v1" ? 0 : current.terrainElevation;
    const formationFloor = current.mode === "follow" && !current.workSource && !excursion &&
      (current.locomotion ?? "ground") === "ground" && !returningFromWork.current ? current.terrainElevation : -Infinity;
    if (cached.x !== x || cached.z !== z || cached.floor !== formationFloor || cached.runtime !== current.siteRuntime || cached.space !== current.siteSpace.spaceId || cached.interiorFloor !== interiorFloor) {
      const fallback = current.siteSpace.spaceId === "wildz.space.outer.v1" ? frameHeight(x,z,current.player.origin) : current.terrainElevation;
      cached.y = wildsSiteRuntimeGroundY(current.siteRuntime, current.siteSpace.spaceId, x, z, fallback);
      cached.floor = formationFloor;
      cached.perch = Number.isFinite(formationFloor)
        ? summitFormation(current.siteRuntime,current.siteSpace.spaceId,current.player,formationFloor,x,z,.58*current.bodyScale) : undefined;
      cached.x = x; cached.z = z; cached.runtime = current.siteRuntime; cached.space = current.siteSpace.spaceId; cached.interiorFloor = interiorFloor;
    }
    target.current.x = x; target.current.z = z; target.current.y = !current.workSource && excursion?.spaceId === current.siteSpace.spaceId ? excursion.target.y : cached.y;
    if (cached.perch) Object.assign(target.current,cached.perch);
    const alternate = fallbackTarget.current;
    if (alternate && Math.hypot(x - alternate.requestedX, z - alternate.requestedZ) <= .35) {
      target.current.x = alternate.target.x; target.current.y = alternate.target.y; target.current.z = alternate.target.z;
    } else if (alternate) fallbackTarget.current = null;
  }
  useEffect(() => {
    if (input.crewRelocationKey === relocatedKey.current) return;
    if (input.crewTravelRuntime?.current.has(input.assetId)) { relocatedKey.current = input.crewRelocationKey; return; }
    const p = relocationPoint.current;
    p.x = input.player.x; p.z = input.player.z; p.y = input.terrainElevation;
    if (!writeWildsCrewTransportPosition(position.current, p, relocationSample.current, authority)) return;
    latest.current.traffic?.remove(latest.current.assetId);
    path.current = []; fallbackTarget.current = null; stepState.current.waypointIndex = 0;
    stepState.current.reason = "arrived"; directState.current.reason = "arrived";
    relocatedKey.current = input.crewRelocationKey;
    resetPresentation.current = true;
    Object.assign(followMotion.current, { x: input.player.x, z: input.player.z, changedAt: performance.now() / 1000, speed: 0 });
  }, [input.crewRelocationKey, input.player.x, input.player.z, input.terrainElevation, input.crewTravelRuntime, input.assetId, authority,
    directState, fallbackTarget, followMotion, path, position, relocatedKey, relocationPoint, relocationSample, resetPresentation, stepState]);
  useEffect(() => {
    path.current = []; fallbackTarget.current = null; stepState.current.waypointIndex = 0;
    stepState.current.reason = "arrived";
    const current = latest.current;
    if (current.workSource && current.mode === "follow" && !current.crewTravelRuntime?.current.has(current.assetId)
      && (!current.locomotion || current.locomotion === "ground")) {
      const landing = relocationPoint.current;
      landing.x = current.player.x; landing.y = current.terrainElevation; landing.z = current.player.z;
      writeWildsCrewWorkDeparture(position.current, landing, relocationSample.current, latestAuthority.current);
      if (group.current) {
        gait.current.x = group.current.position.x; gait.current.y = group.current.position.y; gait.current.z = group.current.position.z;
        gait.current.travelled = gait.current.distance;
        resetPresentation.current = false;
      }
    }
    // This is a work-trip transition, not a walking-frame effect. Its origin and
    // sampler are read only when the exact work identity changes.
  }, [assetId, input.mode, input.workSource?.sourceId, input.workSource?.startedAtMs,
    fallbackTarget, gait, path, position, relocationPoint, relocationSample, resetPresentation, stepState]);
  // Sampler refreshes do not clear routes or restart this timer. Each frame uses the
  // newest sampler, so changed collision is still enforced immediately.
  useEffect(() => {
    const update = () => {
      const current = latest.current;
      const travel = current.crewTravelRuntime?.current.get(current.assetId);
      if (current.mode === "follow" && !current.workSource && !travel && !returningFromWork.current) return;
      if (travel?.spaceId === current.siteSpace.spaceId && travel.position === null) travel.position = { ...position.current };
      // Refresh real coverage before route checks, including a clear direct route.
      if (travel?.spaceId === current.siteSpace.spaceId) latestAuthority.current = latestTravelAuthority.current(position.current,current.travelerCanClimb);
      if (current.suspended || !current.enabled || travel?.halted || (current.locomotion && current.locomotion !== "ground")) return;
      if (!wildsCrewRouteNeedsReplan(path.current, stepState.current, directState.current)) return;
      const requestedX = target.current.x, requestedZ = target.current.z;
      const planned = planWildsCrewPathNearTarget({ ...latestAuthority.current, start: position.current, target: target.current, cellSize: .6, maxNodes: 192, maxDistance: 24 });
      const endpoint = planned.waypoints.at(-1);
      if (endpoint && Math.hypot(endpoint.x - requestedX, endpoint.z - requestedZ) > .01
        && Math.hypot(endpoint.x - requestedX, endpoint.z - requestedZ) <= 1.7) fallbackTarget.current = { requestedX, requestedZ, target: endpoint };
      path.current = planned.waypoints; stepState.current.waypointIndex = 0;
      stepState.current.reason = planned.reason === "path" ? "moving" : planned.reason === "arrived" ? "arrived" : "blocked";
    };
    const timer = window.setInterval(update, 300);
    return () => { window.clearInterval(timer); };
  }, [directState, fallbackTarget, path, position, returningFromWork, stepState, target]);
  const paw = useMemo(() => {
    const support = createWildsFootSupport(input.siteRuntime, spaceId);
    const patch = { loam: undefined as ((x: number, z: number) => number) | undefined,
      x: 0, z: 0, y: 0, cos: 0, sin: 0, scale: 1 };
    function height(across: number, forward: number) {
      const x = patch.x + patch.cos * across + patch.sin * forward;
      const z = patch.z - patch.sin * across + patch.cos * forward;
      const y = arenaFloorY(spaceId, x, z, support(x, z, patch.loam!(x,z), patch.y));
      const difference = (y - patch.y) / patch.scale;
      return Math.abs(difference) <= .16 ? THREE.MathUtils.clamp(difference, -.075, .095) : 0;
    }
    return { patch, height };
  }, [input.siteRuntime, spaceId]);
  useFrame(({ scene }, delta) => {
    if (!group.current || latest.current.suspended) return;
    const current = latest.current, p = position.current;
    gait.current.pawHeight = undefined;
    const activeTrip = current.crewTravelRuntime?.current.get(current.assetId);
    // A suspended map delegates travel to the timer. Resume at its admitted anchor,
    // including a trip completed and removed while the visual writer was asleep.
    if (writeWildsCrewRetainedTravelPosition(p,activeTrip ?? lastTravel.current,current.proofDigest,current.siteSpace.spaceId)) {
      path.current=[];fallbackTarget.current=null;stepState.current.waypointIndex=0;
      stepState.current.reason="arrived";directState.current.reason="arrived";resetPresentation.current=true;
    }
    lastTravel.current=activeTrip;
    const oldX = p.x, oldZ = p.z;
    let regrouped = false;
    writeTarget(current, delta);
    if (current.workSource) returningFromWork.current = true;
    else if (returningFromWork.current && current.mode === "follow" && !activeTrip
      && Math.hypot(p.x - target.current.x, p.z - target.current.z) < .001
      && Math.hypot(group.current.position.x - current.offsetX, group.current.position.z - current.offsetZ) < .01) {
      returningFromWork.current = false;
    }
    // Finish both the physical return and its displayed approach before handing
    // the companion back to the fixed formation. Harvest completion cannot snap it.
    if (current.mode === "follow" && !current.workSource && !activeTrip && !returningFromWork.current) {
      const follow = alongside.current;
      const now = performance.now();
      const dx = current.player.x - follow.playerX, dz = current.player.z - follow.playerZ;
      const distance = Math.hypot(dx, dz);
      if (distance > .000001) {
        follow.movingUntil = now + 180;
        follow.playerX = current.player.x; follow.playerZ = current.player.z;
      }
      // Keep exact formation in open space. Sweep the offset body independently
      // so the player's clear path cannot pull a shoulder through a wall.
      const grounded = !current.locomotion || current.locomotion === "ground";
      const leader = relocationPoint.current;
      leader.x=current.player.x; leader.y=current.terrainElevation; leader.z=current.player.z;
      const canPause = current.friend && grounded && current.traffic && follow.initialized &&
        !targetFloor.current.perch && !fallbackTarget.current && current.siteSpace.spaceId==="wildz.space.outer.v1";
      const independent = canPause && writeTrailPause(pause,target.current,p,leader,now,delta,
        current.friend, now>=follow.movingUntil && now>=(current.speech?.end ?? 0) ? current.attention : undefined,
        now>=follow.movingUntil || pause.phase!=="alongside" ? wildsFieldForScene(scene)?.weather : undefined,
        current.cover,sampleSegment);
      if (!canPause && pause.phase!=="alongside") { pause.phase="alongside"; pause.roof=undefined; }
      // A swimmer still has a body. Keep the player-supported swim height
      // while sweeping the same cave walls as the walking formation.
      const sweep = grounded || spaceId!=="wildz.space.outer.v1";
      const point = sweep && current.traffic ? current.traffic.move(current.assetId, target.current,
        .58*current.bodyScale, 1.62*current.bodyScale, now, current.siteRuntime, current.siteSpace.spaceId, current.cover, leader) : target.current;
      group.current.visible = !!point;
      if (!point) return;
      if (!sweep) current.traffic?.remove(current.assetId);
      p.x=point.x; p.y=point.y; p.z=point.z;
      const steering = p.x!==target.current.x || p.z!==target.current.z;
      const moved=follow.initialized ? Math.hypot(p.x-oldX,p.z-oldZ) : 0;
      if (!follow.initialized) follow.yaw = group.current.rotation.y;
      else if ((steering || independent) && moved>.0001) follow.yaw = Math.atan2(p.x-oldX,p.z-oldZ);
      else if (!steering && !independent && distance>.000001 && distance<20) follow.yaw = Math.atan2(dx,dz);
      // Keep turning between input packets. Rejoining the shoulder must
      // not snap the model from its detour heading to the player's yaw.
      const turn = follow.yaw-group.current.rotation.y;
      group.current.rotation.y += Math.atan2(Math.sin(turn),Math.cos(turn))*(1-Math.exp(-18*Math.min(delta,.05)));
      const support = grounded ? arenaFloorY(current.siteSpace.spaceId, p.x, p.z, p.y) : p.y;
      const localY = grounded ? support - current.terrainElevation : 0;
      // Filter the shoulder correction and cumulative stride, never the
      // explorer's displacement. A clear run keeps its exact local offset.
      const local = localPresentation.current;
      local.x = p.x - current.player.x;
      local.y = localY;
      local.z = p.z - current.player.z;
      const place = !follow.initialized || distance >= 3 || moved >= 3 || !current.enabled;
      const planted = !grounded || !!targetFloor.current.perch || now >= follow.movingUntil;
      writeWildsShoulderPresentation(gait.current, local, moved, delta, place, planted);
      // A filtered shoulder can lag behind its swept body by 18 cm. At
      // walls and ledges keep the exact foothold, still easing yaw and stride.
      if ("constrained" in point && point.constrained) {
        gait.current.x=local.x; gait.current.y=local.y; gait.current.z=local.z;
      }
      group.current.position.set(gait.current.x, gait.current.y, gait.current.z);
      // The companion's body already follows the accepted floor. Adjust
      // only its paws on the current visible outdoor patch, never a perch.
      if (grounded && !targetFloor.current.perch && spaceId === "wildz.space.outer.v1") {
        const patch = paw.patch;
        patch.loam = wildsFieldForScene(scene)?.visibleLoam;
        if (patch.loam) {
          patch.x = current.player.x + gait.current.x;
          patch.z = current.player.z + gait.current.z;
          patch.y = current.terrainElevation + gait.current.y;
          patch.scale = current.bodyScale;
          patch.cos = Math.cos(group.current.rotation.y) * patch.scale;
          patch.sin = Math.sin(group.current.rotation.y) * patch.scale;
          gait.current.pawHeight = paw.height;
        }
      }
      follow.initialized = true;
      resetPresentation.current = true;
      return;
    }
    if (alongside.current.initialized) current.traffic?.remove(current.assetId);
    group.current.visible = true;
    alongside.current.initialized = false;
    frameInput.deltaSeconds = delta;
    frameInput.sampleSegment = activeTrip ? latestAuthority.current.sampleSegment : authority.sampleSegment;
    const followSpeed = writeWildsCrewFollowSpeed(followMotion.current, current.player, performance.now() / 1000, returningFromWork.current ? 0 : Math.hypot(target.current.x - p.x, target.current.z - p.z));
    frameInput.speed = current.mode === "follow" && !current.workSource ? followSpeed : 5.5;
    if (current.locomotion && current.locomotion !== "ground") {
      // Retain the selected companion's existing player-supported flight/swim frame.
      // Free roaming never creates a separate aerial or aquatic traversal ability.
      const dx = target.current.x - p.x, dz = target.current.z - p.z, distance = Math.hypot(dx, dz);
      const step = Math.min(distance, Math.max(0, Math.min(delta, .1)) * frameInput.speed);
      if (distance > .000001) { p.x += dx / distance * step; p.z += dz / distance * step; }
      p.y = current.terrainElevation;
    } else if (current.enabled && !activeTrip?.halted) {
      if (priorLocomotion.current !== "ground") {
        const floor = current.siteSpace.spaceId === "wildz.space.outer.v1" ? frameHeight(p.x,p.z,current.player.origin) : current.terrainElevation;
        p.y = wildsSiteRuntimeGroundY(current.siteRuntime, current.siteSpace.spaceId, p.x, p.z, floor);
      }
      if (Math.hypot(target.current.x - p.x, target.current.y - p.y, target.current.z - p.z) > .000001) {
        let remaining = frameInput.speed * Math.min(delta, .1);
        const substeps = Math.max(1, Math.min(3, Math.ceil(remaining / .45)));
        for (let step = 0; step < substeps && remaining > .000001; step++) {
          const beforeX = p.x, beforeY = p.y, beforeZ = p.z;
          frameInput.deltaSeconds = Math.min(remaining, 2.4) / frameInput.speed;
          writeWildsCrewFollowingStep(p, target.current, path.current, stepState.current, directState.current, directWaypoints.current, frameInput);
          const moved = Math.hypot(p.x - beforeX, p.y - beforeY, p.z - beforeZ);
          remaining -= moved;
          if (moved < .000001) break;
        }
      } else directState.current.reason = "arrived";
    }
    if (current.mode === "follow" && !returningFromWork.current && !activeTrip && current.enabled && !current.workSource && (!current.locomotion || current.locomotion === "ground")
      && performance.now() / 1000 - followMotion.current.changedAt < .18
      && (directState.current.reason === "blocked" || stepState.current.reason === "moving")) {
      const landing = relocationPoint.current;
      landing.x = current.player.x; landing.y = current.terrainElevation; landing.z = current.player.z;
      // Use the original nearby formation anchor, not a distant fallback parking goal.
      const formation = targetFloor.current;
      regrouped = writeWildsCrewFollowRegroup(p, landing, formation, relocationSample.current, authority, true);
      if (regrouped) {
        path.current = []; fallbackTarget.current = null; stepState.current.waypointIndex = 0;
        stepState.current.reason = "arrived"; directState.current.reason = "arrived";
        gait.current.distance = 0;
      }
    }
    if (current.workSource?.arrival && current.workSource.arrival.atMs === null
      && Math.hypot(p.x - target.current.x, p.z - target.current.z) < .12) {
      current.workSource.arrival.atMs = performance.now();
    }
    priorLocomotion.current = current.locomotion ?? "ground";
    const travel = current.crewTravelRuntime?.current.get(current.assetId);
    if (travel?.spaceId === current.siteSpace.spaceId) {
      if (travel.position) { travel.position.x = p.x; travel.position.y = p.y; travel.position.z = p.z; }
      travel.paused = Boolean(travel.halted) || !current.enabled || current.mode !== "roam" || Boolean(current.workSource) || Boolean(current.locomotion && current.locomotion !== "ground");
      travel.blocked = (directState.current.reason === "blocked" && !(stepState.current.reason === "moving" && stepState.current.waypointIndex < path.current.length))
        || (fallbackTarget.current !== null && directState.current.reason === "arrived" && Math.hypot(p.x - travel.target.x, p.z - travel.target.z) > .35);
    }
    const dx = regrouped ? 0 : p.x - oldX, dz = regrouped ? 0 : p.z - oldZ, distance = Math.hypot(dx, dz);
    localPresentation.current.x = p.x - current.player.x;
    localPresentation.current.y = p.y - current.terrainElevation;
    localPresentation.current.z = p.z - current.player.z;
    writeWildsCrewFollowPresentation(gait.current, localPresentation.current, distance, delta, regrouped || resetPresentation.current);
    resetPresentation.current = false;
    // Sample the visible step rather than a distant path target. Never write
    // the landmark's visual offset back to a retained travel position.
    const foot = arenaFloorY(current.siteSpace.spaceId, current.player.x + gait.current.x,
      current.player.z + gait.current.z, current.terrainElevation + gait.current.y);
    group.current.position.set(gait.current.x, foot - current.terrainElevation, gait.current.z);
    const directionBlend = 1 - Math.exp(-10 * Math.min(delta, .1));
    const velocityX = delta > 0 ? dx / delta : 0, velocityZ = delta > 0 ? dz / delta : 0;
    facingMotion.current.x += (velocityX - facingMotion.current.x) * directionBlend;
    facingMotion.current.z += (velocityZ - facingMotion.current.z) * directionBlend;
    if (Math.hypot(facingMotion.current.x, facingMotion.current.z) > .08) {
      const heading = Math.atan2(facingMotion.current.x, facingMotion.current.z), blend = 1 - Math.exp(-Math.min(delta, .1) * 8);
      group.current.rotation.y += Math.atan2(Math.sin(heading - group.current.rotation.y), Math.cos(heading - group.current.rotation.y)) * blend;
    }
  }, -.5);
  return { group, gait, targetFloor };
}

function createLeaderExpression() {
  return {expression: {start:0,end:0,mouth:0} as FieldExpression, lookout: {current:{since:0, sampled:false, yaw:0}}};
}

function ActiveCompanion({ companionLight, traffic, homeVisit, cover, asset, appearance, presenceMotion, hunt, battleActor, feedback, suspended = false, world, partyCanClimb, crewTravelRuntime, crewRelocationKey, kaiUPulse, locomotion, activeWorkSource, activeCapabilityFamily, crewModes, obstacles, siteRuntime, siteSpace, state, terrainElevation }: { companionLight: MutableRefObject<THREE.PointLight | null>; traffic?: CreatureTraffic; homeVisit?: HomeVisit; cover?: WildsObstacleIndex; asset?: PortableCardAsset; appearance: ReturnType<typeof projectCardKaiAppearance> | null; presenceMotion?: WildsPresenceMotion; hunt?: WildsAnimalHuntPresentation | null; battleActor: WildsBattleActorMount; feedback?: WildsBattleFeedback; suspended?: boolean; world?: WildsWorldProjection | null; partyCanClimb?: boolean; crewTravelRuntime?: MutableRefObject<WildsCrewTravelRuntime>; crewRelocationKey?: string | number; kaiUPulse: number; locomotion: "ground" | "swim" | "air"; activeWorkSource?: WildsActiveWorkSource | null; activeCapabilityFamily: WildsWorldCapabilityFamily | null; crewModes?: WildsCrewModes; obstacles: readonly WildsTerrainObstacle[]; siteRuntime: WildsSiteRuntimeProjection; siteSpace: WildsSiteSpaceState; state: PlayState; terrainElevation: number }) {
  const onCall = useContext(FieldContext)?.onCall;
  const { inventory, selectedCardId, selectedAssetId } = state;
  const card = useMemo(() => selectedCard({ inventory, selectedCardId, selectedAssetId }), [inventory, selectedCardId, selectedAssetId]);
  const formId = asset?.manifest.formId ?? `${card.id}-1`;
  const legacyRoaming = useMemo(() => {
    const mandate = asset ? creatureContinuityProjection(asset)?.mandate : null;
    return Boolean(mandate?.status === "active" && mandate.ownerReceizId === asset?.manifest.ownerReceizId);
  }, [asset]);
  const mode = (asset ? crewModes?.[asset.id] : undefined) ?? (legacyRoaming ? "roam" : "follow");
  const combatant = isBattleTelemetryPhase(state.encounter.phase) || state.battle?.phase === "captured" ? state.battle?.player : undefined;
  const fighterId = combatant?.id;
  const fighterAsset = useMemo(() => fighterId
    ? trailCard(inventory, fighterId) ?? asset
    : asset, [inventory, fighterId, asset]);
  const fighterAppearance = useMemo(() => fighterAsset && fighterAsset !== asset
    ? projectCardKaiAppearance(fighterAsset) : appearance, [fighterAsset, asset, appearance]);
  const seed = useMemo(() => Number.parseInt(asset?.proof.digest.slice(-6) ?? "0", 16) || 0, [asset?.proof.digest]);
  const condition = useMemo(() => {
    try { return asset ? readWildsCrewCondition(asset, state.adventureConditions) : undefined; } catch { return undefined; }
  }, [asset, state.adventureConditions]);
  const enabled = useMemo(() => canWildsCrewTravel(condition), [condition]);
  const travelerCanClimb = useMemo(() => {
    try { return Boolean(asset && condition && projectWildsTraversalCapabilities(asset,condition).capabilities.includes("climb")); } catch { return false; }
  }, [asset,condition]);
  const readability = useWildsReadability();
  const character = useMemo(() => asset && condition ? trailCharacter(asset,condition) : undefined,[asset,condition]);
  const fingerprint = asset?.manifest.variant.traits.visualFingerprint;
  const gazeSeed = useMemo(() => Number.parseInt(fingerprint?.slice(-6) ?? "", 16) || 0, [fingerprint]);
  const hunting = Boolean(hunt && hunt.hunterAssetId === asset?.id);
  const groundedFollow = !state.battle && !hunting && !activeWorkSource && mode === "follow" && locomotion === "ground";
  const {expression, lookout} = useMemo(createLeaderExpression, [selectedAssetId, siteSpace.spaceId]);
  const field = useContext(FieldContext);
  const friend = groundedFollow && enabled && readability.motionScale && field?.enabled && !field.talking && !onCall ? character : undefined;
  const { group, gait, targetFloor } = useCrewFollower({ friend, attention:presenceMotion?.attention, speech:expression, traffic, cover, bodyScale: .82, suspended, world, travelerCanClimb, partyCanClimb, assetId: asset?.id ?? state.selectedAssetId, proofDigest: asset?.proof.digest ?? "", crewTravelRuntime, crewRelocationKey, kaiUPulse, locomotion, enabled, player: state.player, terrainElevation, siteRuntime, siteSpace, obstacles, mode, cadenceMs: appearance?.cadenceMs ?? 3200, seed, offsetX: groundedFollow ? character?.side ?? trailFormation.active.offsetX : -1.08, lead: groundedFollow && enabled && readability.motionScale ? character?.lead : 0, offsetZ: groundedFollow ? trailFormation.active.offsetZ : .42, workSource: activeWorkSource });
  const anchor = useWildsCompanionAnchor();
  useLayoutEffect(() => {
    if (!anchor) return;
    const actor = group.current;
    anchor.current = actor;
    return () => { if (anchor.current === actor) anchor.current = null; };
  }, [anchor, group]);
  const workPose = useRef<WildsCreaturePose>("curious");
  const presentationPose = state.battle ? battleActor.pose : activeWorkSource || hunting ? workPose : undefined;
  const huntMotion = useRef<THREE.Group>(null);
  const companionCenter=useMemo(()=>new THREE.Vector3(),[]);
  const glow = activeCapabilityFamily === "light" && asset && fighterAsset === asset
    ? 1.35 + 4.2 * readability.darkness : 0;
  useFrame(({camera})=>{
    const light = companionLight.current;
    if (light && (glow || light.intensity)) followCompanionLight(light, group.current, glow);
    const mesh=huntMotion.current;
    if (!mesh) return;
    mesh.getWorldPosition(companionCenter);
    companionCenter.y+=.46;
    mesh.visible=camera.position.distanceToSquared(companionCenter)>(mesh.visible?.76:.88)**2;
  },-.1);
  const huntFrame = useMemo(createWildsHuntAnimationFrame, []);
  const attentionYaw = useRef(0);
  const trailWeather = useMemo(createTrailWeather, [asset?.id, asset?.manifest.ownerReceizId, siteSpace.spaceId, groundedFollow, suspended, readability.motionScale]);
  useFrame(({ scene }) => {
    if (!huntMotion.current) return;
    const companion = presenceMotion?.companion;
    const now = performance.now();
    if (companion && group.current && group.current.visible && !suspended) {
      companion.x = state.player.x + group.current.position.x;
      companion.y = terrainElevation + group.current.position.y;
      companion.z = state.player.z + group.current.position.z;
      companion.spaceId = siteSpace.spaceId;
      companion.atMs = now;
    }
    workPose.current = hunting ? "attack" : capabilityPresentation?.actorPose ?? "curious";
    if (groundedFollow && enabled && !suspended && group.current?.visible && huntMotion.current.visible) {
      const response = wildsFieldForScene(scene);
      if (response) response.companionBase = group.current.position;
    }
    const available = groundedFollow && enabled && !suspended && readability.motionScale && group.current?.visible;
    const view=lookout.current;
    if (!available || onCall || !targetFloor.current.perch || gait.current.speed>.08) {
      view.since=0;
      view.sampled=false;
      view.yaw=0;
    } else if (!view.since) view.since=now;
    if (homeVisit) homeVisit.visitor = available ? companion : undefined;
    const attention = companionSight(presenceMotion?.attention, available ? homeVisit : undefined, state.player, siteSpace.spaceId, now);
    attentionYaw.current = 0;
    if (now < expression.end && !suspended && !state.battle && !activeWorkSource && !hunting && group.current) {
      const weight = Math.min(1, (now-expression.start)/260, (expression.end-now)/460);
      // Follow the explorer as they move. Glance back after pointing out
      // something interesting, holding the sight line longer for danger.
      const {position,rotation} = group.current;
      const ownerYaw = wildsPresenceAngle(rotation.y, Math.atan2(-position.x, -position.z));
      let gaze = ownerYaw;
      if (expression.target) {
        const dx = expression.target.x - state.player.x - position.x;
        const dz = expression.target.z - state.player.z - position.z;
        const focus = wildsPresenceAngle(rotation.y, Math.atan2(dx,dz));
        const turn = expression.recognition
          ? 1 - THREE.MathUtils.smoothstep(now-expression.start, 850, 1530)
          : THREE.MathUtils.smoothstep(expression.end-now, 880, expression.tone === "alert" ? 1320 : 1970);
        gaze = THREE.MathUtils.lerp(THREE.MathUtils.clamp(ownerYaw,-.85,.85),THREE.MathUtils.clamp(focus,-.85,.85),turn);
      }
      attentionYaw.current = weight * gaze * readability.motionScale;
    } else if (!suspended && !state.battle && !activeWorkSource && !hunting && group.current?.visible &&
      readability.motionScale && attention) {
      const { position, rotation } = group.current;
      attentionYaw.current = trailWildlifeGaze(character, now - attention.startedAt, now - attention.atMs,
        wildsPresenceAngle(rotation.y, Math.atan2(attention.x - state.player.x - position.x, attention.z - state.player.z - position.z)),
        wildsPresenceAngle(rotation.y, Math.atan2(-position.x, -position.z)));
    } else if (groundedFollow && enabled && !suspended && character && group.current?.visible &&
      readability.motionScale && now > expression.end + 1200) {
      const { position, rotation } = group.current;
      const toward = wildsPresenceAngle(rotation.y, Math.atan2(-position.x, -position.z));
      const elapsed=now-view.since-850-gazeSeed%910;
      if (view.since && !view.sampled && elapsed>=0) {
        view.sampled=true;
        // Sample once per stop, from the companion's actual footing.
        let lowest=terrainElevation+position.y-1;
        for (const yaw of [-.82,-.38,.38,.82]) {
          const x=state.player.x+position.x+Math.sin(rotation.y+yaw)*2.6;
          const z=state.player.z+position.z+Math.cos(rotation.y+yaw)*2.6;
          const floor=wildsSiteRuntimeGroundY(siteRuntime,siteSpace.spaceId,x,z,frameHeight(x,z,state.player.origin));
          if (floor<lowest) {lowest=floor; view.yaw=yaw;}
        }
      }
      const outlook=trailOutlook(character,elapsed,view.yaw,toward);
      const glance=outlook ?? THREE.MathUtils.clamp(toward,-.85,.85)*trailCheckIn(character,gazeSeed,now,gait.current.speed);
      attentionYaw.current=glance*readability.motionScale;
    }
    expression.weather = undefined;
    if (groundedFollow && enabled && !suspended && readability.motionScale && character && companion &&
        group.current?.visible && siteSpace.spaceId === "wildz.space.outer.v1") {
      const field = wildsFieldForScene(scene);
      if (field && asset) recordWildsPassage(field,asset.id,companion,state.player,Math.min(1,gait.current.speed*.35));
      expression.weather = trailWeatherAt(trailWeather, companion, group.current.rotation.y,
        field?.weather, cover, now, character.curious, character.quiet || character.tired || character.healing,
        now < expression.end || !!attentionYaw.current || !!onCall || !!activeWorkSource || !!hunting);
      if (expression.weather && !attentionYaw.current && gait.current.speed <= .08 && !state.battle) {
        attentionYaw.current = shelterGlance(trailWeather,group.current.rotation.y,now,character.bond) * readability.motionScale;
      }
    }
    if (activeWorkSource && !hunting) {
      const phase = projectWildsHarvestWorkPhase(activeWorkSource, now);
      if (!suspended && phase === "work") playWildsWorkContact(activeWorkSource, now);
      completeWildsWorkPresentation(activeWorkSource, now);
      const working = phase === "work" || phase === "settle";
      workPose.current = phase === "work" ? "work" : "curious";
      const facing = working && group.current
        ? Math.atan2(activeWorkSource.position.x - state.player.x - group.current.position.x,
          activeWorkSource.position.z - state.player.z - group.current.position.z) - group.current.rotation.y : 0;
      const elapsed = now - (activeWorkSource.arrival?.atMs ?? now);
      const quarry = activeWorkSource.kind === "stone";
      const wave = (quarry ? (phase === "work" ? wildsQuarryContactPulse(elapsed) : 0) : (working ? Math.sin(elapsed * .0084) : 0)) * readability.motionScale;
      const reach = wave * (quarry ? .19 : .05);
      huntMotion.current.position.set(Math.sin(facing) * reach, quarry ? -wave * .038 : Math.abs(wave) * .035, Math.cos(facing) * reach);
      huntMotion.current.rotation.y = facing;
      return;
    }
    if (!hunting || !hunt || !group.current) { huntMotion.current.position.set(0, 0, 0); huntMotion.current.rotation.set(0, 0, 0); return; }
    writeWildsHuntAnimationFrame(huntFrame, now - hunt.startedAtMs, hunt.reducedMotion);
    const dx = hunt.position.x - state.player.x - group.current.position.x;
    const dz = hunt.position.z - state.player.z - group.current.position.z;
    const facing = Math.atan2(dx, dz) - group.current.rotation.y;
    const distance = Math.hypot(dx, dz);
    const travel = Math.max(0, Math.min(3.4, distance - .48)) * huntFrame.approach / .82 - huntFrame.coil * .09;
    const closingArc = Math.sin(huntFrame.flight * Math.PI) * .23;
    huntMotion.current.position.set(Math.sin(facing) * travel, closingArc - huntFrame.coil * .08, Math.cos(facing) * travel);
    huntMotion.current.rotation.set(huntFrame.coil * .18 - closingArc * .3, facing, 0);
    workPose.current = huntFrame.coil > .05 ? 'coil' : huntFrame.flight < 1 || huntFrame.impact > .25 ? 'attack' : 'brace';
  }, -.2);
  const capabilityPresentation = useMemo(() => activeCapabilityFamily
    ? projectWildsCapabilityPresentation({ family: activeCapabilityFamily, targetId: activeWorkSource?.sourceId ?? null })
    : null, [activeCapabilityFamily, activeWorkSource?.sourceId]);
  useLayoutEffect(() => {
    const light = companionLight.current;
    if (!light) return;
    light.color.set(fighterAppearance?.palette.glow ?? capabilityPresentation?.color ?? "#ffffff");
    return () => { light.intensity = 0; };
  }, [companionLight, fighterAppearance?.palette.glow, capabilityPresentation?.color]);
  const wake = suspended || hunting || combatant || mode!=="follow" || locomotion==="swim" ||
    activeCapabilityFamily==="dive" || activeCapabilityFamily==="current" || activeCapabilityFamily==="swim" ? null :
    activeWorkSource ? activeWorkSource.kind==="stone" ? "quarry" : "lumber" :
    activeCapabilityFamily ?? (locomotion==="air" ? "flight" : null);
  return (
    <group name="active-companion" ref={group} scale={0.82}>
      <group ref={huntMotion}>
        <group ref={battleActor.node} name="wilds-battle-player-motion">
          <WildsCreatureActor leaderId={selectedAssetId} onCall={!hunting && !activeWorkSource && !combatant && mode==="follow" ? onCall : undefined} fieldExpression={expression} injuryCount={character?.injuries ?? condition?.injuries.length} grounded gait={gait} attentionYaw={attentionYaw} poseRef={presentationPose} battleAnchors={battleActor} accent={fighterAppearance?.palette.accent ?? card.accent} anatomy={fighterAppearance?.anatomy} cadenceMs={fighterAppearance?.cadenceMs} face={fighterAppearance?.face} familyId={fighterAsset?.manifest.familyId ?? card.id} formId={fighterAsset?.manifest.formId ?? formId} glow={fighterAppearance?.palette.glow ?? card.accent} identityToken={fighterAppearance?.fingerprint} locomotion={locomotion} morphology={fighterAppearance?.morphology} pose={hunting ? "attack" : capabilityPresentation?.actorPose ?? "curious"} primary={fighterAppearance?.palette.primary ?? card.color} secondary={fighterAppearance?.palette.secondary ?? card.color} />
          {state.battle && isBattleTelemetryPhase(state.encounter.phase) ? (
            <BattleWorldTelemetry fighter={state.battle.player} position={[0, 1.9, 0]} side="player" feedback={feedback} />
          ) : null}
        </group>
      </group>
      {wake==="flight" || wake==="glide"
        ? locomotion==="air" && !!readability.motionScale && <FlightWake gait={gait} glide={wake==="glide"} />
        : wake && <WildsAbilityWake key={wake+seed} family={wake} cadence={fighterAppearance?.cadenceMs ?? 1200}
        seed={seed} tint={fighterAppearance?.palette.glow ?? card.accent} still={!readability.motionScale}/>}
      <WildsFieldCompanion key={siteSpace.spaceId}
          accent={fighterAppearance?.palette.accent ?? card.accent}
          hideLabel={!!combatant} asset={asset} label={asset?.manifest.name ?? card.name}
          actor={group} condition={condition} character={character} motion={expression} travel={locomotion} world={world} state={state}
          runtime={siteRuntime} terrainY={terrainElevation} uPulse={kaiUPulse} presence={presenceMotion} cover={cover}
          blocked={suspended || !!activeWorkSource || hunting || mode !== "follow" || !!state.battle}/>
    </group>
  );
}

type SupportField = { traffic?: CreatureTraffic; presence?: WildsPresenceMotion; cover?: WildsObstacleIndex };

function SupportCompanions({ traffic, presence, cover, suspended = false, world, partyCanClimb, crewTravelRuntime, crewRelocationKey, kaiUPulse, cards, conditions, crewModes, obstacles, player, siteRuntime, siteSpace, terrainElevation }: SupportField & { suspended?: boolean; world?: WildsWorldProjection | null; partyCanClimb?: boolean; crewTravelRuntime?: MutableRefObject<WildsCrewTravelRuntime>; crewRelocationKey?: string | number; kaiUPulse: number; cards: readonly PortableCardAsset[]; conditions: PlayState["adventureConditions"]; crewModes?: WildsCrewModes; obstacles: readonly WildsTerrainObstacle[]; player: PlayState["player"]; siteRuntime: WildsSiteRuntimeProjection; siteSpace: WildsSiteSpaceState; terrainElevation: number }) {
  return <group name="trail-pack-support-companions">
    {cards.slice(0, 2).map((card, index) => (!crewTravelRuntime?.current.has(card.id) || crewTravelRuntime.current.get(card.id)?.spaceId === siteSpace.spaceId) ? <SupportCompanion traffic={traffic} presence={presence} cover={cover} suspended={suspended} world={world} partyCanClimb={partyCanClimb} crewTravelRuntime={crewTravelRuntime} crewRelocationKey={crewRelocationKey} kaiUPulse={kaiUPulse} key={card.id} card={card} condition={conditions[card.id]} index={index} mode={crewModes?.[card.id] ?? "follow"} obstacles={obstacles} player={player} siteRuntime={siteRuntime} siteSpace={siteSpace} terrainElevation={terrainElevation} /> : null)}
  </group>;
}
function SupportCompanion({ traffic, presence, cover, suspended = false, world, partyCanClimb, crewTravelRuntime, crewRelocationKey, kaiUPulse, card, condition, index, mode, obstacles, player, siteRuntime, siteSpace, terrainElevation }: SupportField & { suspended?: boolean; world?: WildsWorldProjection | null; partyCanClimb?: boolean; crewTravelRuntime?: MutableRefObject<WildsCrewTravelRuntime>; crewRelocationKey?: string | number; kaiUPulse: number; card: PortableCardAsset; condition: PlayState["adventureConditions"][string] | undefined; index: number; mode: "follow" | "roam"; obstacles: readonly WildsTerrainObstacle[]; player: PlayState["player"]; siteRuntime: WildsSiteRuntimeProjection; siteSpace: WildsSiteSpaceState; terrainElevation: number }) {
  const appearance = useMemo(() => projectCardKaiAppearance(card), [card]);
  const seed = useMemo(() => Number.parseInt(card.proof.digest.slice(-6), 16) || 0, [card.proof.digest]);
  const currentCondition = useMemo(() => {
    try { return readWildsCrewCondition(card, condition ? { [card.id]: condition } : {}); } catch { return undefined; }
  }, [card, condition]);
  const enabled = useMemo(() => canWildsCrewTravel(currentCondition), [currentCondition]);
  const travelerCanClimb = useMemo(() => {
    try { return Boolean(currentCondition && projectWildsTraversalCapabilities(card, currentCondition).capabilities.includes("climb")); } catch { return false; }
  }, [card, currentCondition]);
  const { group, gait } = useCrewFollower({ traffic, cover, bodyScale: index === 0 ? .62 : .54, suspended, world, travelerCanClimb, partyCanClimb, assetId: card.id, proofDigest: card.proof.digest, crewTravelRuntime, crewRelocationKey, kaiUPulse, enabled, player, terrainElevation, siteRuntime, siteSpace, obstacles, mode, cadenceMs: appearance.cadenceMs, seed, ...(mode === "follow" ? (index === 0 ? trailFormation.right : trailFormation.rear) : { offsetX: index === 0 ? 1.05 : 1.62, offsetZ: index === 0 ? .72 : 1.34 }) });
  const character = useMemo(() => currentCondition ? trailCharacter(card,currentCondition) : undefined, [card,currentCondition]);
  const { motionScale } = useWildsReadability();
  const responsive = !!presence && !suspended && enabled && !!motionScale && mode === "follow" &&
    siteSpace.spaceId === "wildz.space.outer.v1";
  const response = useMemo(createSupportPresence, [card.id, card.manifest.ownerReceizId, responsive, index]);
  useFrame(({scene}) => {
    const actor = group.current;
    if (!responsive || !character || !presence || !actor?.visible || crewTravelRuntime?.current.has(card.id)) {
      response.head.current = 0;
      response.expression.weather = undefined;
      return;
    }
    const field = wildsFieldForScene(scene);
    writeSupportPresence(response, character, seed, index, actor.position, actor.rotation.y, gait.current.speed,
      player, terrainElevation, presence.attention, field?.weather, cover, performance.now());
    if (field) recordWildsPassage(field,card.id,response.point,player,Math.min(.8,gait.current.speed*.3));
  }, -.2);
  return <group ref={group} name={`trail-support-${index + 1}`} scale={index === 0 ? .62 : .54}>
    <WildsCreatureActor grounded gait={gait} attentionYaw={response.head} fieldExpression={response.expression} locomotion="ground" accent={appearance.palette.accent} anatomy={appearance.anatomy} cadenceMs={appearance.cadenceMs} face={appearance.face} familyId={card.manifest.familyId} formId={card.manifest.formId} glow={appearance.palette.glow} identityToken={appearance.fingerprint} morphology={appearance.morphology} pose={index === 0 ? "curious" : "idle"} primary={appearance.palette.primary} secondary={appearance.palette.secondary} />
  </group>;
}

/** Independent movement is serviced by a bounded timer; visibility never advances a trip. */
function IndependentCrewTravel({ suspended = false, world, runtime, state, obstacles, siteRuntime, siteSpace, terrainElevation, qualityProfile }: { suspended?: boolean;
  world?: WildsWorldProjection | null;
  runtime: MutableRefObject<WildsCrewTravelRuntime>; state: PlayState; obstacles: readonly WildsTerrainObstacle[];
  siteRuntime: WildsSiteRuntimeProjection; siteSpace: WildsSiteSpaceState; terrainElevation: number; qualityProfile: WildsQualityProfile;
}) {
  const readiness = useMemo(() => createWildsTravelReadiness(state.adventureConditions), [state.adventureConditions]);
  const travelAuthority = useMemo(() => createWildsCrewTravelAuthority({runtime:siteRuntime,spaceId:siteSpace.spaceId,obstacles,world}), [siteRuntime,siteSpace.spaceId,obstacles,world]);
  const latest = useRef({ suspended, state, readiness, travelAuthority, spaceId:siteSpace.spaceId, terrainElevation, qualityProfile });
  latest.current = { suspended, state, readiness, travelAuthority, spaceId:siteSpace.spaceId, terrainElevation, qualityProfile };
  const [visibleIds, setVisibleIds] = useState<readonly string[]>([]);
  useEffect(() => {
    const candidates = new Set<string>();
    const scheduler = createWildsCrewPhysicalScheduler({runtime:()=>runtime.current,admit:(assetId,entry)=>{
      const current=latest.current, card=trailTravelCard(current.state.inventory,assetId);
      if(!card||card.proof.digest!==entry.proofDigest){candidates.delete(assetId);return null;}
      const party=assetId===current.state.selectedAssetId||current.state.supportAssetIds.includes(assetId);
      if(wildsCrewUsesFrameWriter(party,current.suspended)){candidates.delete(assetId);return "party";}
      if(entry.spaceId!==current.spaceId||!entry.position){candidates.delete(assetId);return null;}
      if(party){
        candidates.delete(assetId);
        const readiness=current.readiness(card);
        return readiness?.ready?current.travelAuthority(entry.position,readiness.canClimb):null;
      }
      if(!candidates.has(assetId)&&candidates.size>=12){
        let farthestId:string|null=null,farthest=-1;
        for(const id of candidates){
          const point=runtime.current.get(id)?.position;
          const distance=point?Math.hypot(point.x-current.state.player.x,point.z-current.state.player.z):Infinity;
          if(distance>farthest){farthest=distance;farthestId=id;}
        }
        if(farthestId&&Math.hypot(entry.position.x-current.state.player.x,entry.position.z-current.state.player.z)<farthest)candidates.delete(farthestId);
      }
      if(candidates.size<12)candidates.add(assetId);
      const readiness=current.readiness(card);
      return readiness?.ready?current.travelAuthority(entry.position,readiness.canClimb):null;
    }});
    const timer=window.setInterval(()=>scheduler.tick(),WILDS_CREW_PHYSICAL_TICK_MS);
    const visibilityTimer=window.setInterval(()=>{
      const current=latest.current;
      const nearby: {id:string; distance:number}[] = [];
      for (const id of candidates) {
        const entry = runtime.current.get(id);
        if (!entry) { candidates.delete(id); continue; }
        if (!entry.position || entry.spaceId !== current.spaceId || id === current.state.selectedAssetId ||
            current.state.supportAssetIds.includes(id)) continue;
        if (trailTravelCard(current.state.inventory,id)?.proof.digest !== entry.proofDigest) continue;
        nearby.push({id,distance:Math.hypot(entry.position.x-current.state.player.x,entry.position.z-current.state.player.z)});
      }
      const limit = current.qualityProfile.tier === "low" ? 2 : current.qualityProfile.tier === "medium" ? 3 : 4;
      nearby.sort((a,b) => a.distance - b.distance || a.id.localeCompare(b.id));
      if (nearby.length > limit) nearby.length = limit;
      const selected = nearby.map(row => row.id);
      setVisibleIds(previous=>previous.length===selected.length&&previous.every((id,i)=>id===selected[i])?previous:selected);
    },500);
    return()=>{window.clearInterval(timer);window.clearInterval(visibilityTimer);scheduler.clear();candidates.clear();};
  },[runtime]);
  return <WorldFrame><group name="independent-creature-travel">{visibleIds.map(id=>{
    const card=trailTravelCard(state.inventory,id);
    return card&&id!==state.selectedAssetId&&!state.supportAssetIds.includes(id)?<IndependentCrewActor key={id} card={card} runtime={runtime} player={state.player} terrainElevation={terrainElevation} spaceId={siteSpace.spaceId}/>:null;
  })}</group></WorldFrame>;
}
function IndependentCrewActor({card,runtime,player,terrainElevation,spaceId}:{card:PortableCardAsset;runtime:MutableRefObject<WildsCrewTravelRuntime>;player:PlayState["player"];terrainElevation:number;spaceId:string}) {
  const appearance=useMemo(()=>projectCardKaiAppearance(card),[card]);
  const group=useRef<THREE.Group>(null),gait=useRef({distance:0,speed:0}),prior=useRef({x:NaN,z:NaN}),visualPosition=useRef({x:0,y:0,z:0});
  useWildsEmbodiedSource(`travel:${card.id}`,()=>({
    id:`travel:${card.id}`, kind:'creature', position:visualPosition.current, spaceId, locomotion:'ground',
    active:group.current?.visible===true
  }));
  useFrame((_,delta)=>{
    const actor=group.current,entry=runtime.current.get(card.id);if(!actor)return;
    actor.visible=Boolean(entry?.position&&entry.spaceId===spaceId&&entry.proofDigest===card.proof.digest);
    if(!actor.visible||!entry?.position)return;
    const speed=writeWildsCrewVisualPosition(visualPosition.current,entry,performance.now());
    const p=visualPosition.current,distance=Number.isFinite(prior.current.x)?Math.hypot(p.x-prior.current.x,p.z-prior.current.z):0;
    if(distance>.000001){
      const target=Math.atan2(p.x-prior.current.x,p.z-prior.current.z);
      actor.rotation.y+=Math.atan2(Math.sin(target-actor.rotation.y),Math.cos(target-actor.rotation.y))*(1-Math.exp(-12*Math.min(.1,delta)));
    }
    gait.current.distance+=distance;gait.current.speed=speed;
    prior.current.x=p.x;prior.current.z=p.z;
    actor.position.set(p.x-player.x,arenaFloorY(spaceId,p.x,p.z,p.y)-terrainElevation,p.z-player.z);
  },-.5);
  return <group name={`independent-crew-${card.id}`} ref={group} scale={.62}>
    <WildsCreatureActor grounded gait={gait} locomotion="ground" accent={appearance.palette.accent} anatomy={appearance.anatomy} cadenceMs={appearance.cadenceMs} face={appearance.face} familyId={card.manifest.familyId} formId={card.manifest.formId} glow={appearance.palette.glow} identityToken={appearance.fingerprint} morphology={appearance.morphology} pose="curious" primary={appearance.palette.primary} secondary={appearance.palette.secondary}/>
  </group>;
}

const MeterLayout = createContext<ReturnType<typeof createBattleMeterLayout> | null>(null);

function BattleWorldTelemetry({
  fighter,
  feedback = emptyWildsBattleFeedback,
  position,
  side,
  captureReady = false
}: {
  fighter: BattleFighter;
  feedback?: WildsBattleFeedback;
  position: [number, number, number];
  side: "player" | "wild";
  captureReady?: boolean;
}) {
  const layout = useContext(MeterLayout);
  if (!layout) return null;
  return (
    <Html center calculatePosition={layout[side]} occlude={false} position={position} zIndexRange={[64, 56]}>
      <BattleHealthMeter accepted={fighter} feedback={feedback} side={side} captureReady={captureReady} />
    </Html>
  );
}

function BattleHealthMeter({ accepted, feedback, side, captureReady }: {
  accepted: BattleFighter;
  feedback: WildsBattleFeedback;
  side: "player" | "wild";
  captureReady: boolean;
}) {
  const loss = useRef<HTMLElement>(null);
  const meter = useRef<HTMLDivElement>(null);
  const value = useRef<HTMLSpanElement>(null);
  const fill = useRef<HTMLElement>(null);
  const visibleFighter = useCallback(() => {
    const projected = feedback.getSnapshot()[side];
    return projected?.id === accepted.id ? projected : accepted;
  }, [accepted, feedback, side]);
  const fighter = visibleFighter();
  const last = useRef(fighter);
  useLayoutEffect(() => {
    let shown: BattleFighter | undefined;
    const update = () => {
      const current = visibleFighter();
      if (shown === current || !meter.current || !value.current || !fill.current) return;
      shown = current;
      meter.current.setAttribute("aria-label", `${current.name} health ${current.hp} of ${current.maxHp}`);
      meter.current.setAttribute("aria-valuenow", String(current.hp));
      meter.current.setAttribute("aria-valuemax", String(current.maxHp));
      meter.current.classList.toggle("capture-ready", captureReady && current.hpRatio <= .3);
      value.current.textContent = String(current.hp);
      const was = last.current;
      const bar = fill.current;
      const lost = was.id === current.id && was.hp > current.hp && was.maxHp === current.maxHp;
      const reduced = lost && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (lost && loss.current) {
        // Anchor the actual loss to the affected meter, above the WebGL layer.
        const label = loss.current;
        label.textContent = "−" + (was.hp - current.hp);
        label.getAnimations().forEach(animation => animation.cancel());
        label.animate(reduced ? [{opacity:1}, {opacity:1}] : [
          {opacity:0, transform:"translateY(4px) scale(.8)"},
          {opacity:1, transform:"translateY(0) scale(1.13)", offset:.12},
          {opacity:1, transform:"translateY(-4px)", offset:.72},
          {opacity:0, transform:"translateY(-9px)"}
        ], {duration:780, easing:"ease-out"});
      }
      if (lost && !reduced) {
        // Only the lost segment lingers. The actual HP and input update immediately.
        const tail = bar.nextElementSibling;
        tail?.animate?.([{transform:`scaleX(${was.hpRatio})`},{transform:`scaleX(${current.hpRatio})`}],
          {duration:230,delay:90,fill:"backwards",easing:"ease-out"});
      }
      last.current=current;
      bar.style.width = `${Math.round(current.hpRatio * 100)}%`;
    };
    update();
    return feedback.subscribe(update);
  }, [captureReady, feedback, visibleFighter]);
  return <div className="wilds-battle-meter-anchor" key={fighter.id}>
    <b ref={loss} aria-hidden="true" className={`wilds-battle-loss is-${side}`} />
    <div ref={meter}
    aria-label={`${fighter.name} health ${fighter.hp} of ${fighter.maxHp}`}
    aria-valuemax={fighter.maxHp} aria-valuemin={0} aria-valuenow={fighter.hp}
    className={`wilds-battle-world-stat is-${side}${captureReady && fighter.hpRatio <= .3 ? " capture-ready" : ""}`}
    role="meter">
    <span><strong>{side === "wild" ? `Wild ${fighter.name}` : fighter.name}</strong><small><span ref={value}>{fighter.hp}</span><b>HP</b></small></span>
    <i key={fighter.id} className="wilds-battle-world-stat-meter" aria-hidden="true"><b ref={fill} style={{ width: `${Math.round(fighter.hpRatio * 100)}%` }} /><em /></i>
    </div>
  </div>;
}

function RemoteExplorer({
  showParty,
  player,
  localPlayer,
  onSelect,
  siteRuntime,
  siteSpace,
  terrainElevation
}: {
  showParty: boolean;
  player: WildsPresence;
  localPlayer: PlayState["player"];
  onSelect?: (player: WildsPresence) => void;
  siteRuntime: WildsSiteRuntimeProjection;
  siteSpace: WildsSiteSpaceState;
  terrainElevation: number;
}) {
  const actorPosition = useMemo(() => {
    const actorElevation = arenaFloorY(siteSpace.spaceId, player.x, player.z,
      wildsSiteRuntimeGroundY(siteRuntime, siteSpace.spaceId, player.x, player.z, Number.NaN));
    return projectWildsTerrainActorPosition(
      { x: player.x, z: player.z },
      { x: localPlayer.x, z: localPlayer.z },
      0,
      { actorElevation: Number.isFinite(actorElevation) ? actorElevation : undefined, anchorElevation: terrainElevation }
    );
  }, [localPlayer.x, localPlayer.z, player.x, player.z, siteRuntime, siteSpace.spaceId, terrainElevation]);
  const groundAt = useCallback((x: number, z: number) =>
    arenaFloorY(siteSpace.spaceId, x, z, wildsSiteRuntimeGroundY(siteRuntime, siteSpace.spaceId, x, z, frameHeight(x,z,localPlayer.origin))),
    [siteRuntime, siteSpace.spaceId,localPlayer.origin]);
  return <RemoteExplorerAvatar showParty={showParty && siteSpace.spaceId === "wildz.space.outer.v1"} groundAt={groundAt} player={player} localPlayer={localPlayer} onSelect={onSelect}
    actorPosition={actorPosition} terrainElevation={terrainElevation} />;
}

type WalkingMate = NonNullable<WildsPresence["walkingParty"]>[number];
type WalkingGround = (x:number, z:number) => number;

function WalkingCompanion({mate, player, displayed, elevation, groundAt}: {
  mate: WalkingMate;
  player: WildsPresence;
  displayed: {current: THREE.Vector3};
  elevation: number;
  groundAt?: WalkingGround;
}) {
  const group = useRef<THREE.Group>(null);
  const {look, dx, dz, slot} = mate;
  const form = creatureForm(look.formId);
  const x = player.x + dx, z = player.z + dz;
  const y = useMemo(() => groundAt?.(x,z) ?? elevation, [groundAt,x,z,elevation]);
  const position = useRef(new THREE.Vector3(x,y,z));
  const travel = useRef({stamp:player.lastSeenAt,remaining:0,origin:player.origin});
  useLayoutEffect(() => rebasePeerTravel(travel.current, position.current, player.origin), [player.origin]);
  const gait = useRef({speed:0,distance:0});
  useFrame((_,delta) => {
    const node = group.current;
    if (!node) return;
    // Interpolate the creature's own position, then rebase it against its
    // moving explorer. This never runs a second navigation or collision loop.
    const point = position.current;
    const fraction = peerTravelFraction(travel.current,player.lastSeenAt,delta);
    const stepX = (x-point.x)*fraction, stepZ = (z-point.z)*fraction;
    point.x += stepX; point.z += stepZ; point.y += (y-point.y)*fraction;
    node.position.subVectors(point,displayed.current);
    const distance = Math.hypot(stepX,stepZ);
    gait.current.speed = delta > 0 ? distance/delta : 0;
    gait.current.distance += distance;
    if (distance > .001) {
      const angle = Math.atan2(stepX,stepZ) - node.rotation.y;
      node.rotation.y += Math.atan2(Math.sin(angle),Math.cos(angle)) * (1 - Math.exp(-delta*9));
    }
  }, -.2);
  if (!form) return null;
  return <group ref={group} name={"walking-mate:" + mate.assetId} scale={slot === 0 ? .8 : slot === 1 ? .62 : .54}
      userData={{fingerprint:look.fingerprint,slot,owner:player.playerId}}>
    <WildsCreatureActor grounded gait={gait} locomotion="ground" familyId={form.familyId} formId={form.id}
      identityToken={look.fingerprint} primary={look.palette.primary} secondary={look.palette.secondary}
      accent={look.palette.accent} glow={look.palette.glow} anatomy={look.anatomy} face={look.face}
      morphology={look.morphology} cadenceMs={look.cadenceMs} pose={slot ? "idle" : "curious"} />
  </group>;
}

export function RemoteExplorerAvatar({player, localPlayer, onSelect, actorPosition, terrainElevation, showParty=true, groundAt}: {
  showParty?: boolean;
  groundAt?: WalkingGround;
  player: WildsPresence;
  localPlayer: {x: number; z: number};
  onSelect?: (player: WildsPresence) => void;
  actorPosition: [number, number, number];
  terrainElevation: number;
}) {
  const group = useRef<THREE.Group>(null);
  const initialPosition = useRef(actorPosition);
  const travel = useRef({ remaining: 0, stamp: player.lastSeenAt, moving: false, phase: 0, origin: player.origin });
  // Local motion rebases the parent group every frame. Only rebuild the
  // remote rig when its own inputs change. Its frame hooks still read travel.
  const identityKey = player.handle || player.playerId;
  const { style, x, z } = player;
  const visual=useFieldLook(identityKey,player.practice || player.status==="private"?undefined:player.outfitHint);
  const detailed = Math.hypot(x-localPlayer.x, z-localPlayer.z) <= WILDS_INTERACTION_DISTANCE;
  const avatar = useMemo(() => (
    <WildsExplorer detailed={detailed} character={visual} look={visual?.look} identityKey={identityKey} remote remoteTravel={travel} style={style} worldPosition={{ x, z }} />
  ), [identityKey, style, x, z, visual, detailed]);
  const displayedWorld = useRef(new THREE.Vector3(player.x, actorPosition[1] + terrainElevation, player.z));
  useLayoutEffect(() => rebasePeerTravel(travel.current, displayedWorld.current, player.origin), [player.origin]);
  const target = useRef(useMemo(() => new THREE.Vector3(), []));
  target.current.set(player.x, actorPosition[1] + terrainElevation, player.z);
  useWildsEmbodiedSource(`player:${player.playerId}`, () => ({
    id: `player:${player.playerId}`, kind: 'player', position: displayedWorld.current,
    spaceId: 'wildz.space.outer.v1', locomotion: 'ground',
    active: !player.practice && player.status !== 'private' && Date.now() - Date.parse(player.lastSeenAt) < 15_000
  }));
  const labels = useContext(Nameplates);
  useFrame((_, delta) => {
    if (!group.current) return;
    const step = travel.current;
    const dx = displayedWorld.current.x, dz = displayedWorld.current.z;
    displayedWorld.current.lerp(target.current, peerTravelFraction(step, player.lastSeenAt, delta));
    const distance = Math.hypot(displayedWorld.current.x - dx, displayedWorld.current.z - dz);
    step.moving = distance > .0001 && distance <= 2.2;
    if (step.moving) step.phase = (step.phase + Math.min(distance * 5.3, 15 * delta)) % (2 * Math.PI);
    // Rebase once; React must not overwrite the interpolated pose on each packet.
    group.current.position.set(displayedWorld.current.x - localPlayer.x,
      displayedWorld.current.y - terrainElevation, displayedWorld.current.z - localPlayer.z);
  }, -.3);
  return (
    <group
      onClick={onSelect ? (event) => {
        event.stopPropagation();
        onSelect(player);
      } : undefined}
      position={initialPosition.current}
      ref={group}
    >
      {showParty && player.status === "available" && player.walkingParty?.map(mate =>
        mate.slot !== 0 || (mate.assetId === player.activeCard.assetId && mate.look.proofDigest === player.activeCard.proofDigest)
          ? <WalkingCompanion key={mate.assetId} mate={mate} player={player} displayed={displayedWorld}
              elevation={actorPosition[1]+terrainElevation} groundAt={groundAt} /> : null)}
      <ExplorerContact moving={travel} elevation={actorPosition[1]+terrainElevation} />
      {avatar}
      <Html calculatePosition={labels?.visitor} className="wilds-remote-nameplate" style={overheadLabel} occlude={false} position={[0, visual?.look?.head ? 1.81 : 1.62, 0]} zIndexRange={[12, 0]}>
        <span>{player.handle}</span>
      </Html>
    </group>
  );
}

function CameraRig({ table, releaseTable, camp, landing, combat, qualityReducedMotion, room, equipmentControlsRef, firstPerson = false, eyeHeight = 1.38, eyePoseRef, onExitFirstPerson = () => {}, terrainElevation, actualCameraSubmergedRef, verticalTraversalRef, aquaticPresentation, onCameraHeadingChange, vistaHeading, siteRuntime, siteSpace, player }: {
  table?:FieldGameScene["table"];
  releaseTable?:()=>void;
  camp: TrailLight["fire"];
  landing?: MutableRefObject<WildsLandingContact>;
  combat?: boolean;
  qualityReducedMotion?:boolean;
  room?: MutableRefObject<number>;
  equipmentControlsRef?:MutableRefObject<WildsEquipmentControlState>;
  firstPerson: boolean;
  eyeHeight: number;
  eyePoseRef: MutableRefObject<WildsPlayerEyePose>;
  onExitFirstPerson: () => void;
  terrainElevation: number;
  actualCameraSubmergedRef: MutableRefObject<boolean>;
  verticalTraversalRef: MutableRefObject<WildsVerticalTraversalState>;
  aquaticPresentation: WildsAquaticPresentation;
  onCameraHeadingChange: (heading: number) => void;
  vistaHeading: number | null;
  siteRuntime: WildsSiteRuntimeProjection;
  siteSpace: WildsSiteSpaceState;
  player: PlayState["player"];
}) {
  const { camera, events, gl, get } = useThree();
  const surface = events?.connected || gl?.domElement;
  const orbitSurface = useMemo(() => surface ? worldOrbitSurface(surface, get) : undefined, [surface, get]);
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const desiredCamera = useMemo(() => camera.clone(), [camera]);
  const firstPersonActive = useRef(false);
  const aimActive=useRef(false);
  const cameraAimDirection=useMemo(()=>new THREE.Vector3(),[]);
  const cameraLookTarget=useMemo(()=>new THREE.Vector3(),[]);
  const campShift = useRef({x:0,y:0,z:0});
  const cameraArm=useRef({fraction:1,delta:0,checkBanks:false,allowLift:false});
  const cameraAxis=useMemo(()=>new THREE.Vector3(),[]);
  const swimCamera = useRef({ mix: 0, waterline: 0, clearance: 0 });
  const switchingView = useRef(false);
  const thirdPersonDistance = useRef(6);
  const thirdPersonFov=useRef(desiredCamera instanceof THREE.PerspectiveCamera?desiredCamera.fov:40);
  const setPlayerViewFov=(embodied:boolean)=>{
    if(!(desiredCamera instanceof THREE.PerspectiveCamera)||!(camera instanceof THREE.PerspectiveCamera))return;
    desiredCamera.fov=embodied?64:thirdPersonFov.current;
    camera.fov=desiredCamera.fov;desiredCamera.updateProjectionMatrix();camera.updateProjectionMatrix();
  };
  // Drei subscribes by handler identity. Keep the same listener across
  // walking updates and only expose a pose from a committed scene.
  const committedPose = useRef(publishCameraPose);
  useLayoutEffect(() => { committedPose.current = publishCameraPose; });
  const tableOrbit = useRef(false);
  useLayoutEffect(()=>{tableOrbit.current=false;},[table?.id]);
  const onOrbitChange = useCallback(() => committedPose.current(), []);
  useLayoutEffect(() => {
    const orbit = controls.current;
    if (!orbit || firstPerson === firstPersonActive.current) return;
    switchingView.current = true;
    if (firstPerson) {thirdPersonDistance.current = Math.max(.45, Math.min(12.5, desiredCamera.position.distanceTo(orbit.target)));}
    setPlayerViewFov(firstPerson);
    firstPersonActive.current = firstPerson;
    orbit.minDistance = firstPerson ? WILDS_FIRST_PERSON_DISTANCE : .45;
    orbit.minPolarAngle = firstPerson ? WILDS_EYE_MIN_POLAR : .38;
    orbit.maxPolarAngle = firstPerson ? WILDS_EYE_MAX_POLAR : Math.PI / 2.15;
    writeWildsPlayerViewPose(desiredCamera.position, orbit.target, (firstPerson ? eyeHeight : .9) + verticalTraversalRef.current.offset, firstPerson ? WILDS_FIRST_PERSON_DISTANCE : thirdPersonDistance.current);
    if (firstPerson) {
      writeWildsEmbodiedEyeAnchor(desiredCamera.position,orbit.target,eyePoseRef.current,verticalTraversalRef.current.offset);
      writeWildsFirstPersonLook(desiredCamera.position,orbit.target,eyePoseRef.current,true);
    }
    else {const x=orbit.target.x,z=orbit.target.z;orbit.target.x=0;orbit.target.z=0;desiredCamera.position.x-=x;desiredCamera.position.z-=z;}
    orbit.update();
    switchingView.current = false;
    // Camera projection changes only when the player's view changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, desiredCamera, firstPerson, eyeHeight, eyePoseRef, verticalTraversalRef]);
  const cameraOrigin = useRef({ x: player.x, y: terrainElevation, z: player.z });
  // Input handlers can update controls synchronously between frames. Keep their
  // camera independent of cave presentation so wheel, pinch and rotation retain
  // the requested orbit. Buildings use cutaways instead of camera collision.
  const priorVista = useRef<{ position: THREE.Vector3; target: THREE.Vector3 } | null>(null);
  const cameraProjection = useRef<MutableUnderwaterCameraProjection>({ underwaterTargetActive: false, localWaterSurfaceY: 0, targetY: .9, cameraY: 0 });
  const lastHeading = useRef(Number.NaN);
  // The floor, water and ceiling depend only on this prepared site and
  // world position. Orbit and vertical traversal consume the same sample.
  const siteCamera = useMemo(() => writeWildsSiteRuntimeCamera(
    { floorY: 0, ceilingY: Number.POSITIVE_INFINITY, flooded: false, waterSurfaceY: Number.NaN },
    siteRuntime, siteSpace.spaceId, player.x, terrainElevation, player.z
  ), [siteRuntime, siteSpace.spaceId, player.x, terrainElevation, player.z]);
  const siteAquaticRef = useRef({ mode: "swim" as const, terrainElevation: 0, waterSurfaceY: 0, waterDepth: 0, actorLocalY: 0, actorWorldY: 0, cameraSubmersionAllowed: true, scubaVisible: true });
  const siteDryRef = useRef({ mode: "land" as const, terrainElevation: 0, waterSurfaceY: 0, waterDepth: 0, actorLocalY: 0, actorWorldY: 0, cameraSubmersionAllowed: false, scubaVisible: false });
  const flightControls = useRef(useMemo(createWildsFlightCameraControlState, []));
  const cameraSpace = useRef("wildz.space.outer.v1");
  const surfaceOrbit = useRef<THREE.Vector3 | null>(null);
  useLayoutEffect(() => {
    const previous = cameraSpace.current;
    cameraSpace.current = siteSpace.spaceId;
    const orbit = controls.current;
    if (!orbit || firstPersonActive.current || previous === siteSpace.spaceId) return;
    if (siteSpace.spaceId !== "wildz.space.outer.v1") {
      surfaceOrbit.current = desiredCamera.position.clone();
      if (siteSpace.flooded || !siteRuntime.physical.portals.some(p=>p.toSpaceId===siteSpace.spaceId)) return;
      const mouth=caveBoundaries(siteRuntime.physical,siteSpace.spaceId).exits[0];
      if (!mouth) return;
      const distance=Math.min(4.35,Math.max(1.2,Math.abs(player[mouth.axis]-mouth.center[mouth.axis])-.25));
      orbit.target.set(0,.9,0);
      desiredCamera.position.set(mouth.axis==="x" ? -mouth.sign*distance : 0,1.89,mouth.axis==="z" ? -mouth.sign*distance : 0);
      orbit.update();
      return;
    }
    if (surfaceOrbit.current) {
      orbit.maxDistance = 12.5;
      orbit.target.set(0,.9,0);
      desiredCamera.position.copy(surfaceOrbit.current);
      surfaceOrbit.current = null;
      orbit.update();
    }
    const portal = siteRuntime.physical.portals.find(portal => portal.toSpaceId === previous);
    if (portal && !portal.requiresSubmersion) {
      const [x,z]=caveDirections[portal.turns ?? 0]!;
      // Look out across the same landscape that was visible through the cut.
      desiredCamera.position.set(-x*4.15,2.12,-z*4.15);
      orbit.target.set(0,.99,0);
      orbit.update();
    }
    const exit=portal?.returnPassage;
    if (!exit || exit.surfaceId !== siteSpace.surfaceId) return;
    // The cave orbit faces its back wall on exit. Give the revealed shelf its
    // open west view, then resume normal player-controlled orbit immediately.
    swimCamera.current.mix = 0;
    orbit.maxDistance = 12.5;
    orbit.target.set(0, .9, 0);
    desiredCamera.position.set(-5, 3, 0);
    orbit.update();
  }, [desiredCamera, siteRuntime, siteSpace.spaceId, siteSpace.surfaceId, siteSpace.flooded, player]);
  useEffect(() => {
    const orbit = controls.current;
    if (!orbit) return;
    if (vistaHeading !== null && !priorVista.current) {
      priorVista.current = { position: desiredCamera.position.clone(), target: orbit.target.clone() };
      const distance = 9.2;
      desiredCamera.position.set(Math.sin(vistaHeading) * distance, 5.8, Math.cos(vistaHeading) * distance);
      orbit.target.set(0, 1.65, 0);
      orbit.update();
      return;
    }
    if (vistaHeading === null && priorVista.current) {
      desiredCamera.position.copy(priorVista.current.position);
      orbit.target.copy(priorVista.current.target);
      priorVista.current = null;
      orbit.update();
    }
  }, [desiredCamera, vistaHeading]);
  useFrame((_, delta) => {
    const orbit = controls.current;
    if (orbit && vistaHeading === null) {
      const controlState = writeWildsFlightCameraControlState(flightControls.current, verticalTraversalRef.current.layer === "air" && !verticalTraversalRef.current.ledge, delta);
      orbit.dampingFactor = controlState.dampingFactor;
      orbit.maxDistance = siteSpace.spaceId === "wildz.space.outer.v1" ? controlState.maxDistance : 7.5;
      orbit.minDistance = firstPersonActive.current ? WILDS_FIRST_PERSON_DISTANCE : siteSpace.spaceId === "wildz.space.outer.v1" && verticalTraversalRef.current.layer === "air" ? controlState.minDistance : .45;
      orbit.minPolarAngle = firstPersonActive.current ? WILDS_EYE_MIN_POLAR : controlState.minPolarAngle;
      const aiming=Boolean(equipmentControlsRef?.current.aiming||equipmentControlsRef?.current.drawingAt!==null&&equipmentControlsRef?.current.drawingAt!==undefined);
      orbit.maxPolarAngle = firstPersonActive.current ? WILDS_EYE_MAX_POLAR : aiming ? Math.PI - .08 : controlState.maxPolarAngle;
      if(aiming&&!aimActive.current&&!firstPersonActive.current)desiredCamera.position.y=orbit.target.y+.25;
      aimActive.current=aiming;
      orbit.rotateSpeed = controlState.rotateSpeed;
      orbit.zoomSpeed = controlState.zoomSpeed;
      const siteWorldY = terrainElevation;
      const traversal = verticalTraversalRef.current;
      const clearance = traversal.offset;
      if (firstPersonActive.current) writeWildsEmbodiedEyeAnchor(desiredCamera.position,orbit.target,eyePoseRef.current,clearance);
      const surfaceTargetY = firstPersonActive.current ? orbit.target.y : (aiming?1.25:.9) + clearance;
      const projection = cameraProjection.current;
      let activeAquatic = aquaticPresentation;
      if (wildsSiteRuntimeCameraIsFlooded(siteCamera) && siteWorldY <= siteCamera.waterSurfaceY + .05
        && (siteSpace.spaceId === "wildz.space.outer.v1" || aquaticPresentation.cameraSubmersionAllowed)
        && !(traversal.layer === "air" && traversal.worldY > siteCamera.waterSurfaceY)) {
          const siteAquatic = siteAquaticRef.current;
          siteAquatic.terrainElevation = siteCamera.floorY;
          siteAquatic.waterSurfaceY = siteCamera.waterSurfaceY;
          siteAquatic.waterDepth = Math.max(0, siteCamera.waterSurfaceY - siteCamera.floorY);
          siteAquatic.actorWorldY = siteWorldY + clearance;
          siteAquatic.actorLocalY = siteAquatic.actorWorldY - siteCamera.floorY;
          activeAquatic = siteAquatic;
      } else if (siteSpace.spaceId !== "wildz.space.outer.v1" || siteCamera.floorY > aquaticPresentation.waterSurfaceY + .05) {
          const siteDry = siteDryRef.current;
          siteDry.terrainElevation = siteCamera.floorY;
          siteDry.waterSurfaceY = siteCamera.floorY;
          siteDry.actorWorldY = siteWorldY + clearance;
          activeAquatic = siteDry;
      }
      // The embodied view starts from the actual eye pose. Third-person uses
      // the traversal anchor, then keeps the rendered orbit above the floor.
      writeUnderwaterCameraTarget(activeAquatic, surfaceTargetY, desiredCamera.position.y - orbit.target.y, projection,
        firstPersonActive.current ? surfaceTargetY : clearance);
      // Frame the contact before following a deep plunge. Never change
      // traversal height, orbit input or the first-person eye anchor.
      const impact = landing?.current;
      const age = impact?.surface === "water" ? performance.now() - impact.atMs : Infinity;
      const entry = impact && !qualityReducedMotion && !firstPersonActive.current && impact.surface === "water"
        && impact.spaceId === siteSpace.spaceId && age >= 0 && age < 580 && traversal.layer !== "air"
        && (impact.x-player.x)**2 + (impact.z-player.z)**2 < 4;
      if (entry && projection.underwaterTargetActive) {
        const surface = impact.y - siteWorldY + .34;
        projection.targetY = THREE.MathUtils.lerp(Math.max(surface, projection.targetY), projection.targetY,
          THREE.MathUtils.smoothstep(age, 180, 580));
      }
      const swim = swimCamera.current;
      // A grounded non-swimmer still needs the underwater camera above
      // the seabed. This only frames the actor, it grants no swim controls.
      const submergedBody = traversal.layer === 'water' || (traversal.layer === 'ground' && aquaticPresentation.mode === 'blocked');
      const swimView = (!entry || age > 420) && submergedBody && activeAquatic.cameraSubmersionAllowed && !firstPersonActive.current;
      swim.mix = THREE.MathUtils.damp(swim.mix, Number(swimView), 30, Math.min(delta, .08));
      if (swimView) {
        swim.waterline = projection.localWaterSurfaceY;
        swim.clearance = clearance;
      }
      const priorTargetY = orbit.target.y;
      orbit.target.y = projection.targetY;
      desiredCamera.position.y += orbit.target.y - priorTargetY;
      if (Number.isFinite(siteCamera.ceilingY)) {
        const localCeiling = siteCamera.ceilingY - siteWorldY - .18;
        const priorCeilingTarget = orbit.target.y;
        orbit.target.y = Math.min(priorCeilingTarget, localCeiling - .4);
        desiredCamera.position.y += orbit.target.y - priorCeilingTarget;
      }
    } else if (vistaHeading !== null) {
      swimCamera.current.mix = 0;
      cameraProjection.current.underwaterTargetActive = false;
    }
    cameraArm.current.delta=delta;
    publishCameraPose();
    // Orbit input may publish more than once between frames.
    cameraArm.current.delta=0;
  }, -.25);
  function publishCameraPose() {
    if (desiredCamera instanceof THREE.PerspectiveCamera && camera instanceof THREE.PerspectiveCamera) {
      const controls = equipmentControlsRef?.current;
      const aiming = controls && (controls.aiming || controls.drawingAt !== null);
      const widen = aiming || vistaHeading !== null || qualityReducedMotion ? 0 : 3 * (room?.current ?? 0);
      const tableView=table && !tableOrbit.current && !combat && !aiming && vistaHeading===null && verticalTraversalRef.current.layer==="ground";
      const fov = tableView ? Math.max(33, Math.min(69, 2*Math.atan(.247/camera.aspect)*180/Math.PI)) : (firstPersonActive.current ? 64 : siteSpace.spaceId !== "wildz.space.outer.v1" ? 61 : thirdPersonFov.current + widen) * (aiming ? .78 : 1);
      if (desiredCamera.fov !== fov) {
        desiredCamera.fov = camera.fov = fov;
        desiredCamera.updateProjectionMatrix();
        camera.updateProjectionMatrix();
      }
    }
    const orbit = controls.current;
    if (orbit && firstPersonActive.current && !switchingView.current && wildsFirstPersonZoomedOut(desiredCamera.position, orbit.target)) {
      firstPersonActive.current = false;
      setPlayerViewFov(false);
      orbit.minDistance = .45;
      orbit.minPolarAngle = .38;
      orbit.maxPolarAngle = Math.PI / 2.15;
      writeWildsPlayerViewPose(desiredCamera.position, orbit.target, .9 + verticalTraversalRef.current.offset, thirdPersonDistance.current);
      const x=orbit.target.x,z=orbit.target.z;orbit.target.x=0;orbit.target.z=0;desiredCamera.position.x-=x;desiredCamera.position.z-=z;
      onExitFirstPerson();
    }
    if (orbit) {
      if(firstPersonActive.current && vistaHeading===null)
        writeWildsFirstPersonLook(desiredCamera.position,orbit.target,eyePoseRef.current);
      camera.position.copy(desiredCamera.position);
      const aiming=Boolean(equipmentControlsRef?.current.aiming||equipmentControlsRef?.current.drawingAt!==null&&equipmentControlsRef?.current.drawingAt!==undefined);
      writeWildsEquipmentCameraOffset(camera.position,orbit.target,cameraLookTarget,aiming,firstPersonActive.current);
      const vertical = verticalTraversalRef.current;
      const { ledge, ledgeRelease: release } = vertical;
      if (ledge || release) {
        const blend = wildsLedgeReleaseBlend(vertical);
        const x = ledge ? ledge.actorX - player.x : (release?.x ?? 0) * blend;
        const z = ledge ? ledge.actorZ - player.z : (release?.z ?? 0) * blend;
        camera.position.x += x; cameraLookTarget.x += x;
        camera.position.z += z; cameraLookTarget.z += z;
      }
      const swim = swimCamera.current;
      if (swim.mix > .001 && !firstPersonActive.current) {
        // Preserve the saved orbit controls, keeping the rendered swim orbit
        // above the seabed and centered on the swimmer instead of the floor.
        const offset = camera.position.y - cameraLookTarget.y;
        const portrait = camera instanceof THREE.PerspectiveCamera ? THREE.MathUtils.smoothstep(1 - camera.aspect, .12, .65) : 0;
        const focus = Math.min(swim.waterline - .36, swim.clearance + (aquaticPresentation.mode === "blocked" ? .9 : .31 - portrait * .20));
        const eye = Math.min(swim.waterline - .23, Math.max(.20, focus + offset * .6));
        cameraLookTarget.y = THREE.MathUtils.lerp(cameraLookTarget.y, focus, swim.mix);
        camera.position.y = THREE.MathUtils.lerp(camera.position.y, eye, swim.mix);
        // A non-swimmer sinks near the pool wall. Keep the camera inside
        // the basin without changing the saved orbit or the player's aim.
        const sinking = aquaticPresentation.mode === "blocked";
        if (sinking) {
          const arm = cameraAxis.subVectors(camera.position, cameraLookTarget);
          const length = arm.length();
          if (length > 1.8) camera.position.addScaledVector(arm, swim.mix * (1.8 / length - 1));
        }
        // In portrait, center the paired swimmers without biasing input heading.
        const shift = sinking ? 0 : portrait * swim.mix;
        cameraLookTarget.x -= .34 * shift; camera.position.x -= .34 * shift;
        cameraLookTarget.z += .13 * shift; camera.position.z += .13 * shift;
      }
      // Frame both ends of the handoff. Shift the rendered camera and its
      // target together so the player's orbit, zoom and heading stay intact.
      const shift = campShift.current;
      if (firstPersonActive.current || aiming || vistaHeading!==null || combat || swim.mix || ledge || release || vertical.layer!=="ground") {
        shift.x=shift.y=shift.z=0;
      } else if (camp || shift.x || shift.y || shift.z) {
        const blend = qualityReducedMotion ? 1 : 1-Math.exp(-15*cameraArm.current.delta);
        shift.x += ((camp ? (camp.x-player.x)*.4 : 0)-shift.x)*blend;
        shift.y += ((camp ? (camp.y-terrainElevation)*.4-.18 : 0)-shift.y)*blend;
        shift.z += ((camp ? (camp.z-player.z)*.4 : 0)-shift.z)*blend;
        if (!camp && Math.abs(shift.x)+Math.abs(shift.y)+Math.abs(shift.z)<.001) shift.x=shift.y=shift.z=0;
        camera.position.x += shift.x; cameraLookTarget.x += shift.x;
        camera.position.y += shift.y; cameraLookTarget.y += shift.y;
        camera.position.z += shift.z; cameraLookTarget.z += shift.z;
      }
      // Leave the walking orbit intact. Fit both health meters and the
      // landing zone above the portrait controls before terrain clipping.
      let combatRise = 0;
      if (combat && camera instanceof THREE.PerspectiveCamera && camera.aspect < .9 &&
          !firstPersonActive.current && !aiming && !swim.mix && siteSpace.spaceId === "wildz.space.outer.v1") {
        const axis = cameraAxis.subVectors(camera.position, cameraLookTarget);
        const distance = Math.max(axis.length(), Math.min(12, camera.projectionMatrix.elements[0]! * 2.12));
        combatRise = THREE.MathUtils.smoothstep(1-camera.aspect,.1,.45) * distance * .14 / camera.projectionMatrix.elements[5]!;
        camera.position.copy(cameraLookTarget).addScaledVector(axis.normalize(), distance);
      }
      const origin = cameraOrigin.current;
      origin.x = player.x; origin.y = terrainElevation; origin.z = player.z;
      const arm=cameraArm.current;
      if (siteSpace.spaceId !== "wildz.space.outer.v1") {
        arm.fraction=1;
        cameraAxis.subVectors(camera.position, cameraLookTarget);
        writeWildsInteriorCameraPosition(camera.position, siteRuntime, siteSpace.spaceId, origin, orbit.target.y,
          !firstPersonActive.current && !aiming && vistaHeading === null && !swim.mix && vertical.layer === "ground");
        // A restored position can be flush against a wall. Preserve the
        // viewing direction when the camera sweep has no room to extend.
        if (camera.position.x === 0 && camera.position.z === 0) cameraLookTarget.copy(camera.position).sub(cameraAxis);
      } else if (firstPersonActive.current || vistaHeading!==null) {
        arm.fraction=1;
        writeWildsMountainCameraPosition(camera.position, siteRuntime, siteSpace.spaceId, origin, orbit.target);
      } else {
        cameraAxis.subVectors(camera.position,cameraLookTarget);
        const traversing=swim.mix>.001 || vertical.layer==="air" || !!ledge || !!release ||
          !!siteSpace.surfaceId?.startsWith("wildz.climbing-landmark.v1:");
        arm.checkBanks=traversing || cameraAxis.y<1;
        arm.allowLift=swim.mix<=.001 && !aiming;
        // On foot, preserve the immediate zoom response of the walking orbit.
        if (!traversing) arm.fraction=1;
        writeWildsMountainCameraPosition(camera.position,siteRuntime,siteSpace.spaceId,origin,cameraLookTarget,arm);
        // lookAt(eye) resets yaw. Retain the intended direction even if
        // a rock temporarily consumes every centimetre of the camera arm.
        if (arm.fraction<.001) cameraLookTarget.sub(cameraAxis);
        if (!traversing) arm.fraction=1;
      }
      cameraLookTarget.y -= combatRise;
      // Lean over the real felt. The underlying free orbit keeps its view,
      // including zoom, and a manual drag immediately takes it back.
      if(table && !tableOrbit.current && !combat && !aiming && vistaHeading===null &&
          vertical.layer==="ground" && camera instanceof THREE.PerspectiveCamera) {
        const x=table.x-player.x,y=table.y-terrainElevation+.028,z=table.z-player.z;
        const span=Math.max(1.01,1.54*camera.aspect);
        const distance=Math.min(2.65,Math.max(1.73,span/(2*camera.aspect*Math.tan(camera.getEffectiveFOV()*Math.PI/360))));
        const back=distance*.31;
        camera.position.set(x+.195,y+Math.sqrt(distance*distance-back*back),z+back);
        cameraLookTarget.set(x,y,z-.098);
      }
      camera.lookAt(cameraLookTarget);
      const projection = cameraProjection.current;
      actualCameraSubmergedRef.current = isUnderwaterCameraSubmerged(camera.position.y, projection.localWaterSurfaceY,
        actualCameraSubmergedRef.current, projection.underwaterTargetActive, vistaHeading !== null);
    }
    if(equipmentControlsRef){camera.getWorldDirection(cameraAimDirection);const direction=equipmentControlsRef.current.aimDirection;direction.x=cameraAimDirection.x;direction.y=cameraAimDirection.y;direction.z=cameraAimDirection.z;const origin=equipmentControlsRef.current.viewOrigin;origin.x=player.x+camera.position.x;origin.y=terrainElevation+camera.position.y;origin.z=player.z+camera.position.z;}
    // Use the rendered view axis. Shoulder aim shifts both camera and target;
    // measuring against the unshifted orbit pivot steers the player sideways.
    const headingX = camera.position.x - cameraLookTarget.x;
    const headingZ = camera.position.z - cameraLookTarget.z;
    if (headingX * headingX + headingZ * headingZ < 1e-10) return;
    const heading = Math.atan2(headingX, headingZ);
    if (heading === lastHeading.current) return;
    lastHeading.current = heading;
    onCameraHeadingChange(heading);
  }
  return (
    <OrbitControls
      domElement={orbitSurface}
      camera={desiredCamera}
      makeDefault
      enableDamping={false}
      enablePan={false}
      maxDistance={12.5}
      maxPolarAngle={Math.PI / 2.15}
      minDistance={.45}
      minPolarAngle={.38}
      rotateSpeed={.62}
      onStart={()=>{if(table){tableOrbit.current=true;releaseTable?.();}}}
      onChange={onOrbitChange}
      ref={controls}
      target={[0, .9, 0]}
      touches={{ ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_ROTATE }}
      zoomSpeed={.82}
    />
  );
}

function frameSeconds() {
  return performance.now() / 1_000;
}

function SearchableTerrain({
  sceneryCenter,
  monumentLightState,
  constructionTerrainPads,
  activeWorkSource,
  kaiUPulse, sky,
  player,
  enabled,
  missionProgress,
  qualityProfile,
  terrainElevation,
  worldMastery,
  onSearchPoint,
  onSelectOverlook,
  livingWorld,
  worldMode,
  siteRuntime,
  siteSpace,
  onSitePortal
}: {
  sceneryCenter: WildsSceneryCenter;
  constructionTerrainPads?: readonly WildsConstructionTerrainPad[];
  monumentLightState?:MonumentLightState;
  activeWorkSource?: WildsActiveWorkSource | null;
  kaiUPulse: number;
  sky: KaiWorldExpression["sky"];
  player: PlayState["player"];
  enabled: boolean;
  missionProgress: number;
  qualityProfile: WildsQualityProfile;
  terrainElevation: number;
  worldMastery: number;
  onSearchPoint: (point: WildsInteractionSurfacePoint) => void;
  onSelectOverlook: (overlookId: WildsOverlookId) => void;
  livingWorld?: WildsWorldProjection | null;
  worldMode: WildsSettlementWorldMode;
  siteRuntime: WildsSiteRuntimeProjection;
  siteSpace: WildsSiteSpaceState;
  onSitePortal: (siteKey: string, direction: "enter" | "exit") => void;
}) {
  return (
    <group
      onClick={(event) => {
        if (!enabled) return;
        event.stopPropagation();
        const point = { x: player.x + event.point.x, z: player.z + event.point.z };
        onSearchPoint(projectWildsInteractionSurfacePoint(
          siteRuntime,
          siteSpace.spaceId,
          point,
          siteSpace.spaceId === "wildz.space.outer.v1" ? frameHeight(point.x,point.z,player.origin) : siteSpace.position.y
        ));
      }}
    >
      <StreamedTerrain sceneryCenter={sceneryCenter} constructionTerrainPads={constructionTerrainPads} monumentLightState={monumentLightState} activeWorkSource={activeWorkSource} kaiUPulse={kaiUPulse} sky={sky} missionProgress={missionProgress} player={player} qualityProfile={qualityProfile} terrainElevation={terrainElevation} worldMastery={worldMastery} livingWorld={livingWorld} worldMode={worldMode} onSelectOverlook={onSelectOverlook} siteRuntime={siteRuntime} siteSpace={siteSpace} onSitePortal={onSitePortal} />
    </group>
  );
}

function StreamedTerrain({
  sceneryCenter,
  monumentLightState,
  constructionTerrainPads,
  activeWorkSource,
  kaiUPulse, sky,
  missionProgress,
  player,
  qualityProfile,
  terrainElevation,
  worldMastery,
  livingWorld,
  worldMode,
  onSelectOverlook,
  siteRuntime,
  siteSpace,
  onSitePortal
}: {
  sceneryCenter: WildsSceneryCenter;
  constructionTerrainPads?: readonly WildsConstructionTerrainPad[];
  monumentLightState?:MonumentLightState;
  activeWorkSource?: WildsActiveWorkSource | null;
  kaiUPulse: number;
  sky: KaiWorldExpression["sky"];
  missionProgress: number;
  player: PlayState["player"];
  qualityProfile: WildsQualityProfile;
  terrainElevation: number;
  worldMastery: number;
  livingWorld?: WildsWorldProjection | null;
  worldMode: WildsSettlementWorldMode;
  onSelectOverlook: (overlookId: WildsOverlookId) => void;
  siteRuntime: WildsSiteRuntimeProjection;
  siteSpace: WildsSiteSpaceState;
  onSitePortal: (siteKey: string, direction: "enter" | "exit") => void;
}) {
  return <WildsEnvironment sceneryCenter={sceneryCenter} constructionTerrainPads={constructionTerrainPads} monumentLightState={monumentLightState} activeWorkSource={activeWorkSource} kaiUPulse={kaiUPulse} sky={sky} missionProgress={missionProgress} player={player} qualityProfile={qualityProfile} terrainElevation={terrainElevation} worldMastery={worldMastery} livingWorld={livingWorld} worldMode={worldMode} onSelectOverlook={onSelectOverlook} siteRuntime={siteRuntime} siteSpace={siteSpace} onSitePortal={onSitePortal} />;
}

function Creature({
  card,
  formId = `${card.id}-1`,
  pose = "idle",
  battleActor,
  identity,
  layer = "ground"
}: {
  card: CreatureCard;
  formId?: string;
  pose?: WildsCreaturePose;
  battleActor?: WildsBattleActorMount;
  identity?: Exclude<PlayState["encounter"], { phase: "idle" }>["discoveryIdentity"];
  layer?: WildsEncounterLayer;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const readability = useWildsReadability();
  const appearance = useMemo(
    () => identity ? projectEncounterCreatureVisualIdentity({ identity, formId }) : null,
    [formId, identity]
  );

  const labels = useContext(Nameplates);
  useFrame(() => {
    if (!groupRef.current) return;
    const elapsed = frameSeconds();
    writeWildsEncounterActorOuterFrame(
      groupRef.current,
      layer,
      elapsed,
      card.position[0],
      card.position[2],
      readability.motionScale
    );
  }, -.3);

  return (
      <group ref={groupRef} position={[card.position[0], 0.42, card.position[2]]}>
        <WildsCreatureActor
          accent={appearance?.palette.accent ?? card.accent}
          anatomy={appearance ? { ...appearance.anatomy, appendages: appearance.appendages } : undefined}
          cadenceMs={appearance?.cadenceMs} face={appearance?.face}
          familyId={identity?.family.id ?? card.id}
          formId={appearance?.formId ?? formId}
          glow={appearance?.palette.glow ?? card.accent}
          identityToken={appearance?.fingerprint}
          locomotion={wildsEncounterActorLocomotion(layer)}
          morphology={appearance?.morphology}
          pose={pose}
          poseRef={battleActor?.pose}
          battleAnchors={battleActor}
          primary={appearance?.palette.primary ?? card.color}
          secondary={appearance?.palette.secondary ?? card.color}
        />
        <Html calculatePosition={labels?.creature} style={overheadLabel} occlude={false} position={[0, 1.36, 0]} className="wilds-world-label" zIndexRange={[10, 0]}>
          <span>{identity?.name.display ?? card.name}</span>
        </Html>
      </group>
  );
}

function EncounterSequence({ clueEnabled, motion, battleActor, feedback, state, terrainElevation, siteRuntime, siteSpace, onSearchPoint }: { clueEnabled: boolean; motion?: import("./capture-motion").CaptureMotion; battleActor: WildsBattleActorMount; feedback?: WildsBattleFeedback; state: PlayState; terrainElevation: number; siteRuntime: WildsSiteRuntimeProjection; siteSpace: WildsSiteSpaceState; onSearchPoint: (point: WildsInteractionSurfacePoint) => void }) {
  const creature = useRef<THREE.Group>(null);
  const encounter = state.encounter;
  // Keep the same visible fighter through a legacy identity reconstruction.
  const lastOpponent = useRef(encounter);
  useLayoutEffect(() => { if (!motion) lastOpponent.current = encounter; }, [motion, encounter]);
  if (encounter.phase === "idle") return null;
  const searchPoint = projectWorldPoint(encounter.searchPoint, state.player.origin);
  const placement = encounter.placement && projectWorldPoint(encounter.placement, state.player.origin);
  if (!searchPoint || placement === null) return null;
  const searchPosition = Number.isFinite(searchPoint.surfaceWorldY)
    ? [searchPoint.x - state.player.x, searchPoint.surfaceWorldY! - terrainElevation + .04, searchPoint.z - state.player.z] as [number, number, number]
    : projectWildsTerrainActorPosition(searchPoint, state.player, .04, { anchorElevation: terrainElevation });
  if (encounter.phase === "searching") {
    return <SearchPulse hint={false} position={searchPosition} />;
  }
  if (encounter.phase === "hint") {
    const hint = projectWildsDiscoveryHint(encounter)!;
    // Tap the actual rustling cover (or the airborne ring), then repeat
    // the normal reach, traversal and habitat checks at that point.
    const searchClue = clueEnabled && placement && (hint.activateOnSignal || encounter.direction) ? () => onSearchPoint({
      x: placement.x, z: placement.z, surfaceWorldY: placement.worldY
    }) : undefined;
    const hintPosition = hint.medium === "air" && placement
      ? [placement.x - state.player.x, placement.worldY - terrainElevation, placement.z - state.player.z] as [number, number, number]
      : searchPosition;
    return (
      <>
        <SearchPulse hint medium={hint.medium} onActivate={hint.activateOnSignal ? searchClue : undefined} position={hintPosition} />
        {hint.showHabitatCover
          ? <RustlingClue onActivate={searchClue} encounter={placement === encounter.placement && searchPoint === encounter.searchPoint ? encounter : {...encounter, placement, searchPoint}} player={state.player} terrainElevation={terrainElevation} />
          : <AirborneClue position={hintPosition} onActivate={searchClue} />}
      </>
    );
  }
  const last = lastOpponent.current;
  const opponent = motion && last.phase !== "idle" && last.hotspotId === encounter.hotspotId ? last : encounter;
  const card = creatureCards.find((candidate) => candidate.id === opponent.familyId);
  if (!card || !encounter.cover) return null;
  const localCard: CreatureCard = { ...card, position: [0, 0, 0] };
  const pose: WildsCreaturePose = encounter.phase === "capture_ready" ? "capture"
    : state.battle?.wild.hpRatio !== undefined && state.battle.wild.hpRatio <= 0.3 ? "weakened"
      : encounter.phase === "battle_intro" ? "curious" : "idle";
  const siteEncounter = placement ? writeWildsSiteRuntimeEncounter(
    { siteKey: null, spaceId: siteSpace.spaceId, layer: placement.layer, minY: placement.interactionBand.minY, maxY: placement.interactionBand.maxY },
    siteRuntime,
    siteSpace.spaceId,
    placement.x,
    placement.worldY,
    placement.z
  ) : null;
  const encounterWorldY = placement?.layer === "ground"
    ? arenaFloorY(siteSpace.spaceId, placement.x, placement.z,
      wildsSiteRuntimeGroundY(siteRuntime, siteSpace.spaceId, placement.x, placement.z, placement.worldY))
    : placement?.worldY;
  const position: [number, number, number] = placement
    ? [placement.x - state.player.x, encounterWorldY! - terrainElevation, placement.z - state.player.z]
    : searchPosition;
  return (
    <group position={position} userData={{ encounterLayer: placement?.layer ?? "ground", encounterWorldY: encounterWorldY ?? null, placementIdentity: placement?.identity ?? null, siteKey: encounter.siteContext?.siteKey ?? siteEncounter?.siteKey ?? null, siteSpaceId: encounter.siteContext?.spaceId ?? siteEncounter?.spaceId ?? siteSpace.spaceId }}>
      <SearchPulse hint position={[0, 0, 0]} />
      <HabitatCover cover={encounter.cover} layer={placement?.layer} open={encounter.phase !== "emerging"} />
      <PrepareCapsuleFinish />
      <group ref={battleActor.node} name="wilds-battle-wild-motion">
        <group ref={creature} visible={encounter.phase !== "revealed"}>
          <Creature card={localCard} formId={opponent.formId} identity={opponent.discoveryIdentity} layer={placement?.layer} pose={pose} battleActor={battleActor} />
        </group>
        {state.battle && isBattleTelemetryPhase(state.encounter.phase) ? (
          <BattleWorldTelemetry
            captureReady={encounter.phase === "capture_ready"}
            fighter={state.battle.wild}
            position={[0, 2.15, 0]}
            side="wild"
            feedback={feedback}
          />
        ) : null}
        {motion && <CaptureCapsule key={encounter.hotspotId} creature={creature} glow={encounter.discoveryIdentity?.palette.glow.css} motion={motion} revealing={encounter.phase === "revealed"} />}
      </group>
    </group>
  );
}

function ClueLight() {
  const material = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(() => createSparkleUniforms("clue"), []);
  useFrame(({ clock, viewport }) => {
    if (!material.current) return;
    const live = material.current.uniforms as ReturnType<typeof createSparkleUniforms>;
    live.signalTime.value = clock.elapsedTime;
    live.pixelRatio.value = viewport.dpr;
  });
  return <shaderMaterial ref={material} uniforms={uniforms} vertexShader={sparkleVertex}
    fragmentShader={sparkleFragment} transparent depthWrite={false} />;
}

function RustlingClue({
  onActivate,
  encounter,
  player,
  terrainElevation
}: {
  onActivate?: () => void;
  encounter: Exclude<PlayState["encounter"], { phase: "idle" }>;
  player: PlayState["player"];
  terrainElevation: number;
}) {
  const ref = useRef<THREE.Group>(null);
  const hot = encounter.proximity === "hot";
  const clueSparkleCount = hot ? 18 : 9;
  const clueSparkles = useMemo(() => (
    <Sparkles
      key={`wilds-clue-sparkles-${clueSparkleCount}`}
      count={clueSparkleCount}
      scale={hot ? [1.45, 1.05, 1.45] : [1.05, 0.7, 1.05]}
      size={hot ? 4 : 2.4}
      speed={hot ? 1.1 : 0.55}
      color={hot ? "#fff0a6" : "#d8fff2"}
    >
      <ClueLight />
    </Sparkles>
  ), [hot, clueSparkleCount]);
  const distance = encounter.distance ?? 0;
  const direction = encounter.direction ?? { x: 0, z: 0 };
  const clueWorld = encounter.placement ? { x: encounter.placement.x, z: encounter.placement.z } : {
    x: encounter.searchPoint.x + direction.x * distance,
    z: encounter.searchPoint.z + direction.z * distance
  };
  const position: [number, number, number] = encounter.placement
    ? [clueWorld.x - player.x, encounter.placement.worldY - terrainElevation, clueWorld.z - player.z]
    : projectWildsTerrainActorPosition(clueWorld, player, .03, { anchorElevation: terrainElevation });

  useFrame(() => {
    if (!ref.current) return;
    const elapsed = frameSeconds();
    const energy = hot ? 1 : 0.55;
    ref.current.rotation.y = Math.sin(elapsed * (hot ? 15 : 9)) * 0.12 * energy;
    ref.current.position.y = 0.03 + Math.abs(Math.sin(elapsed * 7)) * 0.045 * energy;
    const pulse = 1 + Math.sin(elapsed * 6) * 0.035 * energy;
    ref.current.scale.setScalar(pulse);
  });

  if (!encounter.cover) return null;
  return (
    <group position={position}>
      <group ref={ref}>
        <HabitatCover cover={encounter.cover} layer={encounter.placement?.layer} open={false} onActivate={onActivate} />
        {clueSparkles}
      </group>
    </group>
  );
}

function AirborneClue({ position, onActivate }: { position: [number, number, number]; onActivate?: () => void }) {
  const sparkles = useMemo(() => (
    <Sparkles raycast={() => {}} count={8} scale={[.9, .62, .9]} size={2.8} speed={.8} color="#e8fdff">
      <ClueLight />
    </Sparkles>
  ), []);
  return <group position={position} name="airborne-discovery-signal" onClick={onActivate ? event => {
    event.stopPropagation();
    if (event.delta <= 6) onActivate();
  } : undefined}>
    {onActivate && <mesh visible={false}><sphereGeometry args={[.68, 10, 8]} /></mesh>}
    <mesh position={[-.28, 0, 0]} rotation={[0, 0, -.5]} scale={[.48, .16, .08]}>
      <sphereGeometry args={[1, 10, 6]} />
      <meshStandardMaterial color="#bff7ff" emissive="#61dff2" emissiveIntensity={.78} transparent opacity={.72} />
    </mesh>
    <mesh position={[.28, 0, 0]} rotation={[0, 0, .5]} scale={[.48, .16, .08]}>
      <sphereGeometry args={[1, 10, 6]} />
      <meshStandardMaterial color="#bff7ff" emissive="#61dff2" emissiveIntensity={.78} transparent opacity={.72} />
    </mesh>
    {sparkles}
  </group>;
}

function SearchPulse({ hint, medium = "ground", onActivate, position }: { hint: boolean; medium?: "ground" | "water" | "air"; onActivate?: () => void; position: [number, number, number] }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    if (!ref.current) return;
    const elapsed = frameSeconds();
    const wave = 0.8 + (elapsed % 1) * 0.65;
    ref.current.scale.setScalar(wave);
    ref.current.rotation.y = elapsed * 0.7;
  });
  return (
    <group
      ref={ref}
      position={position}
      name={`${medium}-discovery-pulse`}
      onClick={onActivate ? (event) => { event.stopPropagation(); if (event.delta <= 6) onActivate(); } : undefined}
    >
      <mesh rotation={medium === "air" ? [0, 0, 0] : [-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.56, hint ? 0.045 : 0.028, 8, 48]} />
        <meshStandardMaterial color={medium === "air" ? "#dffcff" : hint ? "#fff2a8" : "#d8fff2"} emissive={medium === "air" ? "#61dff2" : hint ? "#f7c948" : "#37d688"} emissiveIntensity={medium === "air" ? 1.05 : 0.75} transparent opacity={0.8} />
      </mesh>
      {medium === "air" ? <mesh rotation={[Math.PI / 2, 0, 0]} scale={.72}>
        <torusGeometry args={[0.56, .025, 7, 36]} />
        <meshStandardMaterial color="#9ef5ff" emissive="#61dff2" emissiveIntensity={.9} transparent opacity={.6} />
      </mesh> : null}
    </group>
  );
}

function WaterClue({ column }: { column: boolean }) {
  const { motionScale, threatEmissive } = useWildsReadability();
  const positions = useMemo(createClueBubbles, []);
  const film = useMemo(() => createBubbleFilm(column ? "column" : "surface"), [column]);
  useFrame((_, delta) => {
    if (motionScale) film.phase.value.y += Math.min(delta, .05);
  });
  return <points name="water-clue-bubbles" raycast={() => null} renderOrder={1}>
    <bufferGeometry>
      <bufferAttribute attach="attributes-position" args={[positions, 3]} />
    </bufferGeometry>
    <pointsMaterial key={column ? "column" : "surface"} size={.41} color="#85dcff"
      onBeforeCompile={film.compile} depthWrite={false} transparent opacity={Math.min(1, .91 + threatEmissive)} />
  </points>;
}

function HabitatCover({ cover, layer, open, onActivate }: {
  cover: HotspotCover; layer?: WildsEncounterLayer; open: boolean; onActivate?: () => void;
}) {
  const readability = useWildsReadability();
  const shape = useMemo(() => createWildsHabitatCover(cover), [cover]);
  useEffect(() => () => shape.dispose(), [shape]);
  const rock = useWildsRockTexture();
  const grain = useWildsNaturalTexture(stoneCover(cover) || cover === "water" || cover === "energy" ? "skin" : "leaf");
  return (
    <group name={onActivate ? "wilds-discovery-cover" : undefined} rotation={[0, open ? 0.62 : 0, open && cover !== "water" ? -0.24 : 0]}
      onClick={onActivate ? event => {
        event.stopPropagation();
        if (event.delta <= 6) onActivate();
      } : undefined}>
      {/* The five stems have gaps. One unrendered target covers the rustle,
          so a fingertip between stems doesn't harvest the tree behind it. */}
      {onActivate && <mesh visible={false} position={[0, .28, 0]}>
        <sphereGeometry args={[.49, 8, 6]} />
      </mesh>}
      {cover === "water" ? <>
        {/* Keep the original five press volumes. The transparent bubbles
            neither block a tap nor cast the old solid shadow. */}
        {onActivate && <mesh visible={false} geometry={shape} />}
        <WaterClue column={layer === "water-column" || layer === "seabed"} />
      </> : <mesh castShadow geometry={shape}>
        <meshStandardMaterial map={stoneCover(cover) ? rock : grain} vertexColors roughness={0.78}
          metalness={cover === "energy" ? .24 : 0} emissive={habitatTones[cover]}
          emissiveIntensity={cover === "energy" ? .28 : readability.threatEmissive*.55} />
      </mesh>}
    </group>
  );
}

function CreatureDetails({ cardId, color, accent }: { cardId: string; color: string; accent: string }) {
  if (cardId === "mintcub") {
    return (
      <group>
        <mesh castShadow position={[-0.28, 0.36, -0.02]} rotation={[0, 0, -0.48]} scale={[0.55, 1, 0.38]}>
          <coneGeometry args={[0.18, 0.48, 5]} />
          <meshStandardMaterial color={accent} roughness={0.72} />
        </mesh>
        <mesh castShadow position={[0.28, 0.36, -0.02]} rotation={[0, 0, 0.48]} scale={[0.55, 1, 0.38]}>
          <coneGeometry args={[0.18, 0.48, 5]} />
          <meshStandardMaterial color={accent} roughness={0.72} />
        </mesh>
        <mesh castShadow position={[0, 0.43, -0.02]} rotation={[0.12, 0, 0.08]} scale={[0.45, 1, 0.22]}>
          <octahedronGeometry args={[0.22, 0]} />
          <meshStandardMaterial color="#d9ff9f" roughness={0.6} emissive={color} emissiveIntensity={0.12} />
        </mesh>
      </group>
    );
  }

  if (cardId === "voltray") {
    return (
      <group>
        {[-1, 1].map((side) => (
          <group key={side} position={[side * 0.42, 0.08, -0.05]} rotation={[0.2, 0, side * -0.42]}>
            <mesh castShadow scale={[0.35, 0.85, 0.14]}>
              <tetrahedronGeometry args={[0.42, 0]} />
              <meshStandardMaterial color={accent} roughness={0.38} metalness={0.2} emissive={accent} emissiveIntensity={0.18} />
            </mesh>
            <mesh castShadow position={[side * 0.12, -0.18, 0]} scale={[0.25, 0.56, 0.12]}>
              <tetrahedronGeometry args={[0.34, 0]} />
              <meshStandardMaterial color="#fff1a8" roughness={0.4} />
            </mesh>
          </group>
        ))}
        <mesh castShadow position={[0, 0.5, 0]} rotation={[0, 0, Math.PI]}>
          <coneGeometry args={[0.09, 0.38, 5]} />
          <meshStandardMaterial color="#fff1a8" emissive={accent} emissiveIntensity={0.22} />
        </mesh>
      </group>
    );
  }

  if (cardId === "ledgerfox") {
    return (
      <group>
        {[-1, 1].map((side) => (
          <mesh key={side} castShadow position={[side * 0.24, 0.38, -0.03]} rotation={[0, 0, side * -0.18]} scale={[0.7, 1.35, 0.48]}>
            <coneGeometry args={[0.16, 0.42, 4]} />
            <meshStandardMaterial color={accent} roughness={0.58} />
          </mesh>
        ))}
        <group position={[0.35, -0.08, -0.24]} rotation={[0.2, 0.2, -0.68]}>
          <mesh castShadow>
            <capsuleGeometry args={[0.09, 0.52, 6, 10]} />
            <meshStandardMaterial color={color} roughness={0.7} />
          </mesh>
          <mesh castShadow position={[0, 0.32, 0]}>
            <sphereGeometry args={[0.12, 10, 8]} />
            <meshStandardMaterial color="#ecfff8" roughness={0.55} />
          </mesh>
        </group>
      </group>
    );
  }

  if (cardId === "titanseal") {
    return (
      <group>
        <mesh castShadow position={[-0.25, -0.02, 0.28]} rotation={[0.35, 0, 0.18]}>
          <coneGeometry args={[0.075, 0.38, 8]} />
          <meshStandardMaterial color="#fff2d4" roughness={0.42} />
        </mesh>
        <mesh castShadow position={[0.25, -0.02, 0.28]} rotation={[0.35, 0, -0.18]}>
          <coneGeometry args={[0.075, 0.38, 8]} />
          <meshStandardMaterial color="#fff2d4" roughness={0.42} />
        </mesh>
        {[-0.22, 0, 0.22].map((x, index) => (
          <mesh key={x} castShadow position={[x, 0.43 + Math.abs(x) * 0.25, -0.02]} rotation={[0, 0, x * 0.65]}>
            <coneGeometry args={[0.09, index === 1 ? 0.42 : 0.32, 5]} />
            <meshStandardMaterial color={accent} roughness={0.48} metalness={0.18} emissive={accent} emissiveIntensity={0.12} />
          </mesh>
        ))}
      </group>
    );
  }
  const form = creatureForm(`${cardId}-1`);
  if (!form) return null;
  const detail = form.anatomy.detail;
  return (
    <group>
      {(detail === "ears" || detail === "horns" || detail === "wings") ? [-1, 1].map((side) => (
        <mesh key={side} castShadow position={[side * 0.29, detail === "wings" ? 0.08 : 0.34, detail === "wings" ? -0.14 : -0.02]} rotation={[0, 0, side * (detail === "wings" ? -0.7 : -0.24)]} scale={detail === "wings" ? [0.45, 1.3, 0.18] : [0.65, 1.1, 0.5]}>
          <coneGeometry args={[detail === "wings" ? 0.24 : 0.14, detail === "wings" ? 0.7 : 0.4, detail === "horns" ? 7 : 4]} />
          <meshStandardMaterial color={accent} emissive={detail === "wings" ? accent : "#000000"} emissiveIntensity={0.12} roughness={0.55} />
        </mesh>
      )) : null}
      {detail === "crest" ? <mesh castShadow position={[0, 0.46, -0.03]}><octahedronGeometry args={[0.2, 0]} /><meshStandardMaterial color={accent} emissive={color} emissiveIntensity={0.14} /></mesh> : null}
      {detail === "shell" ? <mesh castShadow position={[0, 0, -0.24]} scale={[1.1, 0.85, 0.4]}><sphereGeometry args={[0.38, 14, 10]} /><meshStandardMaterial color={accent} roughness={0.75} /></mesh> : null}
      {detail === "tail" ? <mesh castShadow position={[0.37, -0.08, -0.25]} rotation={[0.1, 0.1, -0.7]}><capsuleGeometry args={[0.075, 0.48, 5, 8]} /><meshStandardMaterial color={color} roughness={0.65} /></mesh> : null}
    </group>
  );
}

function WildsDiagnostics({
  environment,
  qualityProfile,
  siteRuntime,
  state
}: {
  environment: { authoredDarkness: number; dayPhase: string; darknessSource: string; kaiCoordinate: string; lanternEnabled: boolean; nightAmount: number; reducedMotion: boolean; starCount: number };
  qualityProfile: WildsQualityProfile;
  siteRuntime: WildsSiteRuntimeProjection;
  state: PlayState;
}) {
  const { camera, gl, scene, size } = useThree();
  const outputRef = useRef<HTMLOutputElement>(null);
  const stateRef = useRef(state);
  const environmentRef = useRef(environment);
  stateRef.current = state;
  environmentRef.current = environment;

  useEffect(() => {
    const sample = () => {
    const currentState = stateRef.current;
    const extra = {
      camera: { position: camera.position.toArray(), fov: camera instanceof THREE.PerspectiveCamera ? camera.fov : null },
      scene: { children: scene.children.length },
      environment: environmentRef.current,
      siteRuntime: {
        diagnostics: wildsSiteRuntimeDiagnostics(),
        physicalVersion: siteRuntime.physical.version,
        runtimeVersion: siteRuntime.version,
        siteCount: siteRuntime.sites.length,
        constructionTerrainFields: siteRuntime.physical.mountainFields.filter(field => field.id.startsWith('construction-terrain:')).length,
        playerSpace: currentState.siteSpace
      },
      boss: scene.getObjectByName("wilds-boss-environment")?.userData ?? { detailedBosses: 0, maxDetailedBosses: 1 }
    };
    publishWildsDiagnostics(gl, size, currentState, qualityProfile, extra);
    if (outputRef.current) {
      outputRef.current.dataset.snapshot = JSON.stringify({
        canvas: { width: size.width, height: size.height, dpr: gl.getPixelRatio() },
        render: gl.info.render,
        memory: gl.info.memory,
        state: { player: currentState.player, missionProgress: currentState.missionProgress, energy: currentState.energy, combo: currentState.combo },
        ...extra
      });
    }
    };
    sample();
    const interval = window.setInterval(sample, 500);
    return () => window.clearInterval(interval);
  }, [camera, gl, qualityProfile, scene, siteRuntime, size]);

  return (
    <Html className="wilds-diagnostics-anchor">
      <output
        data-snapshot="pending"
        data-three-game-diagnostics
        ref={outputRef}
      />
    </Html>
  );
}

function publishWildsDiagnostics(
  gl: THREE.WebGLRenderer,
  size: { width: number; height: number },
  state: PlayState,
  qualityProfile: WildsQualityProfile,
  extra: Record<string, unknown> = {}
) {
  const budget = rendererBudgetStatus(qualityProfile, {
    calls: gl.info.render.calls,
    triangles: gl.info.render.triangles
  });
  const diagnostics = {
    renderer: gl.info,
    canvas: {
      cssWidth: size.width,
      cssHeight: size.height,
      drawingBufferWidth: gl.domElement.width,
      drawingBufferHeight: gl.domElement.height,
      dpr: gl.getPixelRatio()
    },
    state: {
      player: state.player,
      selectedCardId: state.selectedCardId,
      discovered: state.discoveredCardIds.length,
      missionProgress: state.missionProgress,
      energy: state.energy,
      combo: state.combo
    },
    quality: { tier: qualityProfile.tier, dpr: qualityProfile.dpr },
    budget,
    warningFreeCompatibility: { three: "0.182.0", shadowType: "PCFShadowMap" },
    ...extra
  };
  (window as typeof window & { __THREE_GAME_DIAGNOSTICS__?: unknown }).__THREE_GAME_DIAGNOSTICS__ = diagnostics;
  gl.domElement.dataset.threeGameDiagnostics = JSON.stringify({
    canvas: diagnostics.canvas,
    state: diagnostics.state,
    render: {
      calls: gl.info.render.calls,
      triangles: gl.info.render.triangles,
      points: gl.info.render.points,
      lines: gl.info.render.lines
    },
    memory: gl.info.memory,
    quality: diagnostics.quality,
    budget: diagnostics.budget,
    warningFreeCompatibility: diagnostics.warningFreeCompatibility,
    ...extra
  });
}

"use client";
import { displayWildzKai, availableWildzKai, watchWildzKai } from "../../lib/receiz/wildz-kai";
import {walkingBearing} from "./wilds-walking";
import { wildzJsonUploadBody } from "../../lib/performance/wildz-json-upload";
import {riftCoordinate, validateRiftGrant} from "./wilds-rift-travel";
import {teleportFailure, canTeleport, teleportMapRange, teleportLanding} from "./wilds-teleport";
import {frameHeight,frameShape} from "./wilds-addressed-terrain";
import {creationSnapshotForOrigin} from "./creation/physical-store";
import { editPlaces, homeVisit, placeKey, type SavedPlace } from "./wilds-saved-places";
import {visibleBuildings} from "./wilds-construction-frame";
import {worldDistance,worldCoordinate,readWorldPoint,sameOrigin,carryWorldPoint,projectWorldPoint,readWorldCoordinates} from "./wilds-world-frame";

import {applyCampAction, earnedFlashlight, emptyCamp, findFireSite, trailStatus, type CampAction} from "./wilds-trail-light";
import {meetupDestination,WILDS_PRESENCE_TTL_MS} from "./multiplayer-core";
import {sharedCampCounts} from "./wilds-journey";
import {TrailReserve} from "./TrailRosterControls";
import {isLivingCardHistoryDescendant} from "./living-card-proof";
import {justEarnedEvolution} from "./wilds-evolution-odds";
import { trailCard, trailPartyPositions } from "./trail-card-index";
import {WildsCampControls, WildsCampHud} from "./WildsCampControls";
import {fieldLookHint} from "../wardrobe/field-look";
import { dress, type Look } from "../wardrobe/styles";
import { WildsExplorerPortrait } from "./WildsExplorerPortrait";
import { projectWildsExplorerAppearance } from "./wilds-explorer-appearance";
import Image from "next/image";
import { createPortal, flushSync } from "react-dom";
import { wildsFoodConsumptionRoute } from './wilds-native-inventory-display';
import {useWildsWalletResourceRowsHydration} from "./wallet/useWildsWalletResourceRowsHydration";
import { createWildzWalletObservationPort, type WildzWalletPresentation } from "../../lib/receiz/wildz-wallet-presentation";
import { defaultContinuityDatabase as walletObservationDatabase } from "../../lib/receiz/wildz-active-identity";
import type { WildzPreparedIdentityPlayerVault } from "../../lib/receiz/wildz-prepared-player-vault";
import { receizBase64UrlEncode, receizBase64UrlDecode } from "@receiz/sdk";
import { useWildsRoamingBattle } from "./use-wilds-roaming-battle";
import { WildsRoamingBattle } from "./WildsRoamingBattle";
import { WildsRoamingNearby } from "./WildsRoamingNearby";
import { prepareWildsRoamingOwnerFile } from "../../lib/receiz/wilds-roaming-source-browser";
import { createKaiTemporalRoot } from "./kai-temporal-root";

import { canOperateWildzCrewCard, mergeWildzCrewCustody, type WildzCrewCustody } from "../../lib/receiz/wildz-artifact-codec";
import { isWildsCrewPhysicallyActive, settleWildsCrewCheckpointSlice, type WildsCrewActiveTrips } from "./wilds-crew-passive-settlement";
import { nextWildsPartyTravelRevision } from "./wilds-party-transport";
import { composeWildsInteriorConstruction } from "./wilds-construction-physics";
import { sameProofContents } from "./same-proof-contents";
import { createWildsWorldGeometrySelector,geometryInFrame } from "./wilds-world-geometry-selector";
import { indexWildsPoints } from "./wilds-ordered-spatial-index";
import { indexNearestWildsVisible, nearestWildsVisible } from "./wilds-nearest-visible";
import { composeWildsBurrowPhysical } from "./wilds-burrow";
import { useWildsBurrowBuilder } from "./use-wilds-burrow-builder";
import { WildsBurrowBuilderPanel } from "./WildsBurrowBuilderPanel";
import { requestWildsDive, requestWildsJump, WILDS_JUMP_GRAVITY } from "./wilds-vertical-traversal";
import { createWildsPresenceMotion, recordWildsWaterEntry, WILDS_CROUCH_SPEED } from "./wilds-presence-motion";
import {guideWildsHand, beginWildsHandAction, createWildsHandActionState, selectWildsHandTarget,readWildsEquipmentHand,rememberWildsEquipmentHand,WILDS_GATHER_CONTACT_MS} from './wilds-player-actions';
import type {WildsPlayerHand, WildsPlayerHandIntent} from './WildsPlayerActionPad';
import {shotCover} from "./wilds-shot-cover";
import {creationEquipmentAimOrigin} from "./creation/equipment-aim";
import {prepareCreationHandAction} from './creation/hand-action';
import {creationAimFromView} from './creation/equipment-aim';
import {creationWorldActorHead} from './creation/world-action';
import {creationWorldSourceHead} from './creation/world-source';
import {currentCreationEquipment,creationEquipmentProfile} from './creation/equipment';
import {createWildsEquipmentControlState,clearWildsEquipmentControlState,type WildsEquipmentControls} from './wilds-equipment-controls';
import {terrainPadsInFrame,hasConstructionTerrainInputs,wildsConstructionTerrainSourceTrigger,composeWildsConstructionTerrain,projectWildsConstructionTerrain,sampleWildsConstructionTerrainAt,type WildsConstructionTerrainPad} from './wilds-construction-terrain';
import {projectWildsConstructionTerrainAsync,warmWildsResourceRegion,warmWildsWorldWorker} from './wilds-world-work-client';
import {wildsBuildGroundPoint,sampleWildsBuildGround} from './wilds-build-ground';
import {creationNodePoses} from './creation/projection';
import {withWildsWorldCommandKai} from './wilds-world-authority';
import { canSleepInWildsBed, selectWildsBedAtPlayer, resolveWildsConstructionFunction } from "./wilds-construction-function";

import dynamic from "next/dynamic";
import {createPrewarmedPanel} from './prewarmed-panel';
import {creationFloorSupportAt,creationPositionIsClear} from './creation/navigation';
import {reconcileWildsBedRest} from './wilds-bed-rest-runtime';
import { startWildsVisibleDisplayClock } from "./wilds-visible-display-clock";
import type {CreationController} from "./creation/controller";
import { withCreationSessionRecovery } from "./creation/material-admission";
import {createWorldCreationController,type WorldCreationControllerInput} from "./creation/world-controller";
import {createCreationPhysicalWorkerClient} from "./creation/physical-worker-client";
import type {CreationObjectLibraryInput} from "./creation/library-session";
import type {CreationPhysicalSnapshot} from "./creation/physical-store";
import type { CreationPreview } from "./creation/preview";
import { projectActiveCreationContext, type CreationContextSeed } from "./creation/live-context";
import type { WildsAtlasBuildPreview, WildsAtlasBuildSite } from "./WildsAtlasBuilder";
import type { CreationSessionProps } from "./creation/CreationSession";
import { describeWildsPoint } from "./wilds-world-geography";
import {projectPlayerBreathState, playerBreathReadout} from "./player-breath-energy";
import type { CreationCompileContext } from "./creation/compiler";
import type { CreationInstanceRef } from "./creation/types";
import creationPanelClasses from "./creation/creation.module.css";
import { useWildsResourceExchange } from './use-wilds-resource-exchange';
import { foodUnavailableForExchange } from './wilds-resource-exchange-inventory';
import type { WildsWalletAssetSendRequest, WildsWalletAssetSendSelection } from './wallet/wilds-wallet-asset-send';
import { reconcileWildsNourishmentCustody, recoverWildsUnpackedPackageFood, creditWildsImportedPackageFood } from './wilds-nourishment';
import {recoverWildsWalletSourceFoodV128,selectWildsWalletSourceLotsV128} from './wallet/wilds-wallet-resource-use-projection-v128';
import { hasRecoverableWildsNativeFood, recoverWildsNativeFoodFuel } from './wilds-food-fuel-recovery';
const Outfitters = dynamic(() => import("./Outfitters"), {ssr:false});
const TrailBeanCheckout=dynamic(()=>import("../wardrobe/TrailBeanCheckout"),{ssr:false});
const { Panel: WildsResourceExchange } = createPrewarmedPanel(
  () => import("./WildsResourceExchange").then(module => module.WildsResourceExchange)
);
const creationPanel=createPrewarmedPanel(()=>import("./creation/CreationSession").then(module=>module.default));
const { Panel: WildsAtlasBuilderPanel } = createPrewarmedPanel(
  () => import("./WildsAtlasBuilder").then(module => module.WildsAtlasBuilderPanel),
  () => <p role="status">Opening build tools…</p>
);
const loadCreationSession=creationPanel.load;
const CreationSession=creationPanel.Panel;
import { WildsVisitedSurface } from "./WildsVisitedSurface";
import { buildWildsRoamingPresenceUploads, projectWildsRemoteRoamingMarkers, type WildsRoamingPresenceUpload } from "./wilds-roaming-presence";
import { capturePresentationId, createCaptureDismissal, createWildsPlayStateSourceAdmission, retainWildsLocalPosition, admitWildsForwardPosition } from "./wilds-play-state-source";
import type { WildsCrewMapSource } from "./wilds-crew-map";
import { useWildsCrewExpeditions } from "./use-wilds-crew-expeditions";
import type { WildsCrewView } from "./WildsCrewPanel";
import { recordWildsCrewModeObservation } from "./wilds-crew-observations";
import { sanitizeWildsCrewPreferences, setWildsCrewPreference } from "./wilds-crew-preferences";
import { projectWildsEarnedPhi } from "./wilds-earned-phi";
import {FieldIndex, NearbyForage, SatchelSections} from "./WildsFieldTools";
import { useWildsJourney } from "./useWildsJourney";
import { useWildsPlaytest } from "./useWildsPlaytest";
import { WildsHomeLife } from "./WildsHomeLife";
import { createWildsHomeRotation } from "./wilds-home-rotation";
import { distantShelter, familiarResidents, indexOwnedHomes, wildsHomeSite, wildsHomePlan, type WildsHomeAction } from "./wilds-home-life";
import { WildsDiscoveryStory } from "./WildsDiscoveryStory";
import { projectWildsCompanionChapter } from "./wilds-companion-chapter";
import { WildsCompanionChapter } from "./WildsCompanionChapter";
import { projectWildsDiscoveryAccess, projectWildsDiscoveryStory } from "./wilds-discovery-story";
import { projectWildsNextStep, type WildsNextStepAction } from "./wilds-next-step";
import { dreamTrail, nearestUnvisitedWildsSite, nextReachableWildsSite, wildsDiscoveryImpression, wildsTrailDirection } from "./wilds-journey-discovery";
import { Icons } from "@/components/icons";
import { Button, StatusPill } from "@/components/ui";
import {
  applyWildsInput,
  traverseWithoutKai,
  applyCommittedArenaSettlement,
  discoveryRangeMessage,
  nearbyCreatureCards,
  initialPlayState,
  playableInventory,
  isPlayableAsset,
  selectedAsset,
  projectWildsRestedCompanionCondition,
  selectedCard,
  exactCompanionProgress,
  advanceWildsCapturePresentation,
  heldCaptureCard,
  type PlayState,
  type WildsInput
} from "@/features/play/game-state";
import { yieldWildzForeground } from "../../lib/performance/wildz-foreground-yield";
import { nextWarmupPaint, yieldOpeningPaint } from "./schedule-after-paint";
import { memo, startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { warmMarketHeader } from "../market/wildz-market-header";
import { wildzGameplayBackground } from "@/lib/performance/wildz-gameplay-background";
import { canonicalPortableCardJson, sha256PortableBasis, verifyAnyWildsCard, type PortableCardAsset } from "@/features/play/portable-card";
import { WildsCaptureReward } from "@/features/play/WildsCaptureReward";
import { WildsBattle } from "@/features/play/WildsBattle";
import { WildsTransformation } from "@/features/play/WildsTransformation";
import { WildsChildCeremony } from "@/features/play/WildsChildCeremony";
import { createBuildSignals } from "./wilds-building-notices";
import { useWildsMultiplayer } from "@/features/play/use-wilds-multiplayer";
import { useWildsMessenger } from "@/features/play/use-wilds-messenger";
import { scheduleWildsWorldBackgroundSync, useWildsWorld } from "@/features/play/use-wilds-world";
import { projectWildsOwnedWorldAdditions, sameWildsOwnedWorldAdditions } from "@/features/play/wilds-player-world-additions";
import { usesHeldTorchTimber, usesHeldCreationMaterials, wildsMaterialCustodian, type WildsWorldProjection } from "@/features/play/wilds-world-state";
import { WildsJournalCamera as JournalCamera, WildsMomentShutter } from "./WildsJournalCamera";
import { WildsBalancedStatusHud } from "@/features/play/WildsBalancedStatusHud";
import { useWildsPresentation } from "@/features/play/use-wilds-presentation";
import type { WildsEmbodiedAudioRegistry, WildsEmbodiedSnapshot } from "./wilds-embodied-audio";
import { wildsFootSurfaceAt } from "./wilds-foot-surface";
import { projectLivingCardStory } from "./living-card-dossier";
import { wildsCardArtwork } from "./wilds-card-artwork";
import { captureMotionFor, type CaptureMotion, type CapsuleOrigin } from "./capture-motion";
import { playWildsHaptic } from "./wilds-haptics";
import { useWildsQualityProfile } from "@/features/play/use-wilds-quality-profile";
import { useWorldOverlayDirector } from "@/features/play/use-world-overlay-director";
import { shouldSuspendWildsWorld } from "./world-overlay-state";
import { usePlayModalLifecycle } from "@/features/play/use-play-modal-lifecycle";
import { canAcceptPlayShellInput, isCaptureRewardModalOwner, isWildBattleModalOwner, projectPlayCombatSurface, projectPlayShellOwner } from "@/features/play/play-shell-owner";
import {
  beginModalAdmission,
  canCommitModalAdmission,
  claimModalAdmissionOwner,
  createModalAdmissionState,
  isPlayHomeAvailable,
  releaseModalAdmissionOwner,
  type ModalAdmissionToken
} from "@/features/play/modal-admission";
import { installWildsWorldKeyboardInput } from "@/features/play/world-keyboard-routing";
import { createWildsBattleFeedback, type BattleCue } from "./wilds-battle-motion";
import { isLivingCardAsset } from "./living-card-types";
import { roomAmbience } from "./wilds-room-ambience";
import { projectWildsAudioScene } from "@/features/play/wilds-audio-scene";
import { projectWildsBiome } from "@/features/play/wilds-biome";
import type { WildsSettlementDistrictId } from "@/features/play/wilds-settlements";
import { projectWorldProgression } from "@/features/play/world-progression";
import type { WildsCommandItem, WildsCommandKey } from "@/features/play/WildsCommandDock";
import { projectWildsCommandCenter, type WildsCommandAction } from "@/features/play/command-center/director";
import { kaiUPulseToISOString, millisecondsUntilNextKaiPulse,deriveKaiKlokMomentFromUPulse } from "@/features/play/kai-klok-moment";
import { createWildsKaiRuntimeClock, localTraversalKai, observeWildsKaiUPulse, resolveWildsRuntimeKaiMoment } from "@/features/play/wilds-kai-runtime";
import { isWildsTraversal, rootWildsInputInKai } from "@/features/play/wilds-input-temporal-root";
import { sameWildzPlayerCoordinate } from "@/lib/receiz/wildz-player-coordinate";
import { createWildzGameplayPublisher, type WildzGameplayPublisher } from "@/lib/performance/wildz-gameplay-publisher";
import { friendlyWildsGameplayError, isWildsTemporalContinuityError } from "@/features/play/wilds-temporal-errors";
import { kaiTransition, projectKaiWorldExpression, type KaiWorldExpression } from "@/features/play/kai-moment-expression";
import { WildzCommandInsight } from "@/features/play/WildzCommandInsight";
import { cameraRelativeMovement, WILDS_FOOT_PACE, WILDS_MOVEMENT_REPEAT_MS, type WildsMovementMode } from "@/features/play/wilds-movement";
import { wildsPlantCleared, createWildsNourishmentPlantPlacement, projectWildsNourishmentPick, wildsNourishmentApproach } from './wilds-nourishment-visuals';
import { resolveWildsContextAction } from "@/features/play/wilds-context-action";
import { createWildsCreatureMandate, evaluateWildsCreatureConsent } from "@/features/play/wilds-creature-mandate";
import { admitWildsGroveAction, previewWildsGroveAction, type WildsGroveActionKind } from "@/features/play/wilds-regenerative-grove";
import { admitWildsEmissionOutcome } from "@/features/play/wilds-world-emission";
import { createTrainerCover, trainerStations } from "./wilds-trainer-contact";
import { wildsWorldSourceEmission, wildsWorldSourceGenesis } from "@/features/play/wilds-world-genesis";
import { createWildsGroveResourceLot } from "@/features/play/wilds-resource-lot";
import type { WildsGroveExperienceAction } from "@/features/play/WildsRegenerativeGroveExperience";
import { landmarkAtPosition, WILDS_FLAGSHIP_LANDMARKS, type WildsLandmarkId } from "@/features/play/wilds-landmarks";
import { evaluateLandmarkAccess, type WildsLandmarkProgress } from "@/features/play/wilds-landmark-access";
import { authorizeRiftTravel, type RiftTravelGrant } from "@/features/play/wilds-rift-travel";
import { projectWildzHud } from "@/features/play/wildz-gameplay-hud";
import { adoptWildsExplorerSagaProgress } from "@/features/play/wilds-explorer-progression";
import { shouldRunWildzOffHotPathWork } from "@/features/play/wilds-network-status";
import { nextCreatureContinuityDueAt } from "@/features/play/creature-continuity";
import { WildzReferenceHud } from "@/features/play/WildzReferenceHud";
import { CreatureConsciousnessPanel } from "./CreatureConsciousnessPanel";
import { createBattleStick } from "./wilds-footwork";
import { WildzWorldControls } from "@/features/play/WildzWorldControls";
import { WildsCreatureThumbnail } from "@/features/play/WildsCreatureThumbnail";
import { creatureFamilies, creatureForm } from "@/features/play/creature-catalog";
import { createWildsPlayerVault, type WildsPlayerVaultPayload, type WildzCardOrder } from "@/features/play/wilds-player-vault";
import type { WildzPreparedIdentityOwnedCard } from "@/lib/receiz/wildz-identity-adapter";
import { normalizeWildsVisualSettings, type WildsVisualSettings } from "@/features/play/wilds-night-visibility";
import type { WildzCharacterGenesis } from "@/features/identity/wildz-genesis";
import type {
  WildzCardOnlyConfirmation,
  WildzCommittedArtifactRestore,
  WildzPlayerContinuity
} from "@/features/identity/wildz-restore";
import { bossAudioCue, ecologyAudioCue, normalizeWildsAudioSettings, settlementAudioCue } from "@/features/play/wilds-audio";
import { wildsSagaFramework } from "@/features/play/wilds-saga-content";
import { projectWildsSaga } from "@/features/play/wilds-saga-director";
import { projectMissionGraph, type WildsMissionContribution } from "@/features/play/wilds-saga-missions";
import {
  projectCampaignOpponentFromTrainer,
  projectResidentTrainers,
  type WildsTrainerBattleMemory,
  type WildsTrainerProjection
} from "@/features/play/wilds-saga-trainers";
import type { WildsTournamentProjection } from "@/features/play/wilds-saga-tournament";
import { createWildsCivicEvent, normalizeWildsCivicActorId, projectWildsCivicHistory } from "@/features/play/wilds-civic-history";
import { createWildsEcologyReceipt } from "@/features/play/wilds-ecology-history";
import { projectWildsRaidRoles } from "@/features/play/wilds-raid-roles";
import { createWildsRaidReceipt } from "@/features/play/wilds-raid-history";
import type { WildsRaidEncounterState, WildsRaidIntent } from "@/features/play/wilds-raid-encounter";
import type { WildsBossFamilyId } from "@/features/play/wilds-boss-ecology";
import { deriveLoadoutSynergy, projectWildsCardMastery } from "@/features/play/wilds-card-mastery";
import {
  createWildzVaultCardMembershipProof,
  deriveWildzVaultCardAdmission,
  type WildzVaultCardAdmission,
  type WildzVaultCardMembershipProof
} from "@/lib/receiz/wildz-vault-card-admission";
import {
  ARENA_SETTLEMENT_JOURNAL_PREFIX,
  recoverArenaSettlementJournalEntry,
  type ArenaSettlement
} from "@/features/games/mortal-arena/settlement";
import {
  advanceTrainerEncounter,
  createTrainerEncounter,
  shouldDismissTrainerEncounterForExternalCombat,
  type TrainerEncounterEvent,
  type TrainerEncounterState
} from "@/features/play/trainer-encounter";
import { creatureCareNotificationSchedule, WILDZ_CARE_PERIODIC_TAG } from "@/features/pwa/creature-care-schedule";
import { WILDZ_CARE_NOTIFICATIONS_READY, WILDZ_CARE_SCHEDULE_MESSAGE } from "@/features/pwa/pwa-events";
import {farewellMs} from "./call-pose";
import { warmCompanionMind } from "./creature-mind-runtime";
import { warmLocalNeuralVoice } from "./local-neural-voice";
import { createTrailName } from "./trail-name";
import { carryCreatureVoice, createVoicePhraseCache, createConversationOpening, creatureVoiceBusy } from "./creature-voice-playback";
import type { TrailSensor } from "./wilds-kai-wind";
import { directCreatureReply, projectCreatureBrain, proofGroundedCreatureReply } from "./creature-consciousness";
import { companionTemperament } from "./companion-collection";
import { createWorkReply, createBondResponse, explorerFirstName, personalAddress } from "./wilds-field-reaction";
import { isDiscoveryPhase } from "./encounter-state";
import { toolReview, toolStock, type ShopTool } from "./field-outfitters";
import { useFieldGames } from "./WildsFieldGames";
import { WildsWorldCanvas } from "@/features/play/WildsWorldCanvas";
import { dreamIdeas, dreamSeed, createWildsDreamTrial, type WildsDreamTrial } from "./wilds-dream-trial";
import { useWildsWalletStagedTrade } from "./wallet/useWildsWalletStagedTrade";
import type { WildzMarketServiceV128 } from "../market/wildz-market-service-v128";
import { createLazyWildzMarketServiceV128 } from "../market/wildz-lazy-market-service-v128";
import { resolveHeldSelection } from "../market/wildz-market-stock";
import { projectWildzMarketHeldSelectionsV128 } from "../market/wildz-market-held-selections-v128";
import { createWildsWalletAssetPortV128 } from "./wallet/wilds-wallet-asset-port-v128";
import { createWildsWalletResourceProjectionStoreV128 } from "./wallet/wilds-wallet-resource-projection-store-v128";
import { projectWildsWalletResourceProjectionsV128, type WildsWalletResourceProjectionRowV128 } from "./wallet/wilds-wallet-resource-projection-v128";
import { createWildsWalletResourceUsePortV128 } from "./wallet/wilds-wallet-resource-use-v128";
import { captureWildsResourceGameplayInput } from "./wilds-resource-gameplay-capture";
import { createWildsWalletGiftAgreement } from "./wallet/wilds-wallet-trade";
import { projectWildsWalletStagedTradeInbox } from "./wallet/wilds-wallet-staged-trade-inbox";
import {projectWildsBuildingClearancePiles,type WildsClearancePile} from './wilds-building-clearance';
import {canReachWildsClearancePile} from './wilds-building-clearance-interaction';
import {projectWildsConstructionProgress} from './wilds-construction-component';
import type {WildsWorldOutboxEntry} from './wilds-world-outbox';
import { useWildsResourceGameplayCapture } from "./useWildsResourceGameplayCapture";
import { advanceWildsJumpTravel, captureWildsJumpTravel, type WildsJumpTravel, type WildsJumpMovement } from "./wilds-jump-travel";
import { useWildsWalletController, type WildsWalletClientAuthorizationPort } from "@/features/play/wallet/useWildsWalletController";
import { authorizeWildsWalletReadWithIdentity, reconnectWildzIdentity, projectWildsWalletSourceAuthority } from "@/features/play/wallet/wilds-wallet-read-authorization";
import { authorizeWildsWalletTransferWithIdentity } from "@/features/play/wallet/wilds-wallet-transfer-authorization";
import { authorizeWildsLivingWorldOperationWithIdentity } from "@/features/play/wilds-living-world-authorization";
import { projectWildsWalletResourceUnits, projectWildsWalletPlayStateSeed, seedWildsWalletFromPlayState } from "@/features/play/wallet/wilds-wallet-play-state";
import { canCloseWildsWalletTerminal, WildsWalletTerminal } from "@/features/play/wallet/WildsWalletTerminal";
import { formatWildsPhiExact } from "@/features/play/wallet/wilds-wallet-format";
import { projectWildsWalletTradeInbox } from "@/features/play/wallet/wilds-wallet-trade-messaging";
import type { WildsWalletProposeTrade } from "@/features/play/wallet/wilds-wallet-trade";
import { emptyAdventureCondition } from "@/features/play/adventure/card-condition";
import { rosterLifeConditions } from "./vault-companion-roster";
import { projectWildsTraversalCapabilities } from "@/features/play/wilds-traversal-capabilities";
import {
  beginWildsAerialTraversal,
  completeWildsAerialLanding,
  createGroundedWildsAerialState,
  planWildsAerialToggle,
  projectWildsFlightEndurancePotential,
  requestWildsAerialLanding,
  type WildsAerialLandingReason,
  type WildsAerialMode,
  type WildsAerialTraversalState
} from "@/features/play/wilds-aerial-traversal";
import { projectWildsAquaticPresentationAtPosition } from "@/features/play/wilds-aquatic-presentation";
import { beginWildsMantle, findWildsJumpLedge, startWildsLedgeTraversal, steerWildsLedge, writeWildsLedgePose } from './wilds-ledge-traversal';
import { projectWildsGeometricLedges } from './wilds-geometric-ledges';
import { projectWildsConstructionLedges } from './wilds-construction-ledges';
import { resolveWildsLedgeContact, resolveWildsLedgeLanding } from './wilds-ledge-landing';
import { wildsOverlookAt } from "@/features/play/wilds-overlooks";
import {projectWildsMonuments,appendWildsDiscoveryVisualSolids,WILDS_MONUMENT_INTERACTION_RADIUS} from './wilds-discovery-monuments';
import {WildsMonumentPanel} from './WildsMonumentPanel';
import type { WildsMonumentLightState } from './wilds-monument-geometry';
import { WildsWorldInteractionPanel } from './WildsWorldInteractionPanel';
import {
  createWildsVerticalTraversalState,
  resetWildsVerticalTraversalState,
  writeWildsVerticalTraversalStep,
  type WildsVerticalTraversalIntent,
  type WildsVerticalTraversalState
} from "@/features/play/wilds-vertical-traversal";
import { resolveWildsRequiredLandingPosition, wildsConstructionHeadroomIsClear } from "@/features/play/wilds-grounded-movement";
import { WILDS_PLAYER_BODY_HEIGHT, WILDS_PLAYER_BODY_RADIUS, WILDS_PLAYER_CROUCHED_HEIGHT } from "@/features/play/wilds-player-body";
import { projectCreatureCapabilityIdentity, projectCreatureRuntimeCapabilities } from "@/features/play/creature-capability-identity";
import { createCallRepertoire } from "./field-voice-pack";
import type { TrailConversation } from "./creature-conversation";
import { conversationTopic, isTrailGuidance, previewJourneyKind, type TrailObservation, trailQuestion } from "./trail-conversation-context";
import { recentTrailContact } from "./wilds-trail-guidance";
import { projectWildsDiscoveryHint } from "./wilds-discovery-hint";
import { sampleWildsTerrain, wildsTerrainWaterSurface, WILDS_TERRAIN_TILE_SIZE } from "@/features/play/wilds-terrain-authority";
import { projectWildsRenderedLivingObstacles, wildsObstacleBlocksVerticalBand, wildsTerrainObstaclesForTile } from "@/features/play/wilds-terrain-obstacles";
import { wildsResourceCleared } from './wilds-resource-placements';
import { projectWildsStructureSupports, wildsStructureSupportAt } from "@/features/play/wilds-structure-support";
import { admitWildsDiscoveryPhysicalNeighborhood, wildsDiscoverySiteRegionForPosition } from "@/features/play/wilds-discovery-sites";
import { wildsSummitAt, prepareWildsSiteRuntime, wildsSiteHeadroomIsClear, wildsSiteRuntimeCameraIsFlooded, wildsSiteRuntimeGroundY, writeWildsSiteRuntimeCamera, writeWildsSiteRuntimeDiscovery, writeWildsSiteRuntimeEncounter, writeWildsSiteRuntimeLanding, writeWildsSiteRuntimeMovement } from "@/features/play/wilds-site-runtime";
import { mergeWildsMapDiscovery } from "@/features/play/wilds-map-image";
import { revealWildsExplorationAt, discoverWildsExplorationSite, wildsExplorationContainsWorld } from "@/features/play/wilds-exploration-atlas";
import { initialWildsHarvestedSourceState, selectWildsTrailBridgeRotation } from "@/features/play/wilds-steward-construction";
import { projectWildsResourcePresentationAvailability as projectWildsResourceAvailability, projectWildsResourceRegion, wildsResourceRegionForPosition, type WildsResourceSource } from "@/features/play/wilds-resource-authority";
import { projectWildsInteractionSurfacePoint } from "@/features/play/wilds-surface-interaction";
import { harvestRecordings, harvestSound, type WildsActiveWorkSource } from "@/features/play/wilds-work-presentation";
import { selectCreationBedAtPlayer, restoredCreationBedFloor, creationBedWakeFloor } from './creation/bed';
import { saveWorldCreationProofImage } from './creation/world-image';
import { WildsBodyReadout } from './command-center/WildsBodyReadout';
import { WildsNourishmentPanel, type WildsNourishmentPlantProjection, type WildsWildAnimalProjection, type WildsOwnedLivestockProjection } from './WildsNourishmentPanel';
import { projectWildsNourishmentPlants, wildsNourishmentSourceAt, availableWildsFood, WILDS_NOURISHMENT_GATHER_REACH, WILDS_NOURISHMENT_VERTICAL_REACH, WILDS_NOURISHMENT_PACK_CAPACITY, type WildsFoodItem } from './wilds-nourishment';
import { WildsNourishmentActions } from './WildsNourishmentActions';
import { confirmWildsAnimalHunt, WILDS_HUNT_CONTACT_MS, WILDS_HUNT_PRESENTATION_MS, type WildsAnimalHuntRequest, type WildsAnimalHuntPresentation } from './wilds-animal-interaction';
import { createWildsAnimalView, projectWildsOwnedLivestock, createWildsLivestockShelterSelector, selectWildsHuntingSupport, WILDS_ANIMAL_INTERACTION_REACH } from './wilds-livestock';
import { projectWildsWildAnimalPosition } from './wilds-animal-ecology';
import { createHarvestMandate, explainWildsWorkLimit, projectWildsWorkCapabilityMeters, selectNearestWildsWorkSource, selectWildsResourceWorkPartner, type WildsVisibleWorkFamily } from "@/features/play/wilds-work-capability";
import { projectWildsCapabilityControls, projectWildsQuickCapabilityControls } from "@/features/play/wilds-world-capability-controls";
import { projectWildsCapabilityContext } from "@/features/play/wilds-world-capability-context";
import { WILDS_WORLD_CAPABILITY_REGISTRY, type WildsWorldCapabilityFamily } from "@/features/play/wilds-world-capability-registry";
import { applyWildsCapabilityCost } from "@/features/play/wilds-capability-runtime";
import { beginWildsCurrentRide } from "@/features/play/wilds-environment-capabilities";
import { constructionSourcesNear, projectWildsStewardCraft, projectWildsStewardPlacement, type WildsStewardBlueprintId, type WildsStewardPlacement } from "@/features/play/wilds-steward-craft";
import { WildsStewardPlacementHud } from "@/features/play/WildsStewardPlacementHud";
import { useWildsContinuousBuilder } from "./use-wilds-continuous-builder";
import { WildsContinuousBuilderPanel } from "./WildsContinuousBuilderPanel";
import type { WildsConstructionSiteV1 } from "@/features/play/wilds-construction-site";

const inventoryPanel=createPrewarmedPanel(()=>import("@/features/play/WildsInventory").then(mod=>mod.WildsInventory),()=> <div className="wilds-vault-opening" role="status" aria-busy="true">Opening your cards…</div>);
const loadWildsInventory=inventoryPanel.load;
const WildsInventory=inventoryPanel.Panel;
const WildsDreamWorld = dynamic(() => import("./WildsDreamWorld"), { ssr: false });
const emptyCrewModes = {};
const crewPanel = createPrewarmedPanel(() => import("./WildsCrewPanel").then((mod) => mod.WildsCrewPanel));
const WildsCrewPanel = crewPanel.Panel;
const commandCenterPanel = createPrewarmedPanel(() => import("@/features/play/command-center/WildsCommandCenter").then((mod) => mod.WildsCommandCenter));
const WildsCommandCenter = commandCenterPanel.Panel;
const sagaPanel = createPrewarmedPanel(() => import("@/features/play/WildsSagaPanel").then((mod) => mod.WildsSagaPanel));
const WildsSagaPanel = sagaPanel.Panel;
const stewardPanel = createPrewarmedPanel(() => import("@/features/play/WildsStewardCraftPanel").then((mod) => mod.WildsStewardCraftPanel));
const WildsStewardCraftPanel = stewardPanel.Panel;
const journeyPanel = createPrewarmedPanel(() => import("./WildsJourneyPanel").then((mod) => mod.WildsJourneyPanel));
const WildsJourneyPanel = journeyPanel.Panel;
const JournalPanel = createPrewarmedPanel(()=>import("./WildsJournal").then(m=>m.WildsJournal)).Panel;

const WildsPlaytestPanel = dynamic(() => import("./WildsPlaytestPanel").then((mod) => mod.WildsPlaytestPanel), { ssr: false });

function PlaytestTools({ playtest }: { playtest: ReturnType<typeof useWildsPlaytest> }) {
  const [open, setOpen] = useState(false);
  return <details className="wilds-story-tools" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary><span><Icons.analytics size={15} aria-hidden="true" />Playtest tools</span><Icons.chevronDown size={14} aria-hidden="true" /></summary>
    {open && <WildsPlaytestPanel playtest={playtest} />}
  </details>;
}
// Retain the prepared atlas while closed without rebuilding it on every walking
// update. Opening always receives the latest position, discovery and callbacks.
const atlasPanel = createPrewarmedPanel(() => import("@/features/play/WildsWorldMap").then((mod) => mod.WildsWorldMap));
const WildsWorldMap = memo(atlasPanel.Panel,
  (previous, next) => !previous.open && !next.open);
const WildsLandmarkExperience = dynamic(() => import("@/features/play/WildsLandmarkExperience").then((mod) => mod.WildsLandmarkExperience), { ssr: false });
const WildsSettlementExperience = dynamic(() => import("@/features/play/WildsSettlementExperience").then((mod) => mod.WildsSettlementExperience), { ssr: false });
const WildsEcologyExperience = dynamic(() => import("@/features/play/WildsEcologyExperience").then((mod) => mod.WildsEcologyExperience), { ssr: false });
const WildsRegenerativeGroveExperience = dynamic(() => import("@/features/play/WildsRegenerativeGroveExperience").then((mod) => mod.WildsRegenerativeGroveExperience), { ssr: false });
const WildsRaidExperience = dynamic(() => import("@/features/play/WildsRaidExperience").then((mod) => mod.WildsRaidExperience), { ssr: false });
const WildsTrainerEncounter = dynamic(() => import("@/features/play/WildsTrainerEncounter").then((mod) => mod.WildsTrainerEncounter), { ssr: false });
const GROVE_CREATURE_PROFESSIONS = ["build-hive", "build-nursery", "gather", "harvest-honey", "pollinate", "sow", "transform-nectar"] as const;

function groveConsequence(action: WildsGroveActionKind) {
  return ({
    observe: "You learn what this place needs without disturbing it.",
    gather: "Fallen fiber, pollen, and seeds enter your shared stores.",
    pollinate: "New flowers spread beyond this grove.",
    sow: "Young roots take hold and strengthen the soil.",
    water: "Moisture rises and young roots recover.",
    compost: "The soil deepens for everything growing here.",
    cultivate: "The grove matures under patient care.",
    "transform-nectar": "Nectar becomes nourishment that can be shared.",
    "harvest-honey": "Collect 1 Living Honey into Wallet Resources.",
    "build-hive": "A hive shelters future pollinators.",
    "build-nursery": "A nursery protects the next generation.",
    repair: "The grove's worn structures become sound again."
  } satisfies Record<WildsGroveActionKind, string>)[action];
}

function groveReason(reason: string | undefined) {
  return ({
    "grove-unobserved": "Listen to this place before changing it.",
    "creature-mandate-required": "A willing creature partner is needed here.",
    "creature-mandate-invalid": "Your companion needs rest or different work.",
    "pollen-required": "Gather pollen before carrying the bloom.",
    "seed-required": "Gather seeds before sowing.",
    "nectar-required": "More nectar is needed.",
    "fallen-fiber-required": "More fallen fiber would steady the frame.",
    "living-honey-unavailable": "The hive is not ready to share honey yet."
  } as Record<string, string>)[reason ?? ""] ?? "The grove is not ready for this yet.";
}
const MortalArenaExperience = dynamic(() => import("@/features/games/mortal-arena/MortalArenaExperience").then((mod) => mod.MortalArenaExperience), { ssr: false });
const EMPTY_WALLET_SOURCE_ROWS: readonly WildsWalletResourceProjectionRowV128[] = Object.freeze([]);
const EMPTY_CREATION_WORLD:Omit<CreationPhysicalSnapshot,'navigation'>&{navigation:null}=Object.freeze({revision:0,projections:[],navigation:null,instances:{},definitions:{}});
const subscribeEmptyCreation=()=>()=>{};
// These callbacks can outlive hundreds of atlas updates. Give each its own
// lexical scope so retaining one cannot keep a chain of whole campaign renders.
function useCreatureSettlement(
  setState: React.Dispatch<React.SetStateAction<PlayState>>,
  ownerReceizId: string,
  physicalCrewTrips: React.RefObject<WildsCrewActiveTrips>,
  crewCustody: ReturnType<typeof mergeWildzCrewCustody>,
  inventory: PlayState["inventory"],
  continuitySchedule: readonly {asset: PortableCardAsset; dueAt: number}[]
) {
  return useCallback(() => setState((current) => {
      const at = new Date().toISOString();
      const hidden = document.visibilityState === "hidden";
      const travelSettled = settleWildsCrewCheckpointSlice(current, ownerReceizId, physicalCrewTrips.current, hidden ? Infinity : 1, crewCustody);
      const passive = (asset: PortableCardAsset) =>
        !isWildsCrewPhysicallyActive(asset, ownerReceizId, physicalCrewTrips.current, crewCustody);
      // A queued growth append can replace a card between scheduling and
      // settlement. Only reuse deadlines for the identical inventory.
      let dueCards: PortableCardAsset[];
      if (hidden) {
        // Care can be due before the next outing. Include every active
        // mandate, even when its roaming deadline is still in the future.
        dueCards = travelSettled.inventory === inventory
          ? continuitySchedule.filter(({ asset }) => passive(asset)).map(({ asset }) => asset)
          : travelSettled.inventory.filter(asset => nextCreatureContinuityDueAt(asset) !== null && passive(asset));
      } else if (travelSettled.inventory === inventory) {
        const now = Date.parse(at);
        const first = continuitySchedule.find(({asset, dueAt}) => dueAt <= now && passive(asset));
        dueCards = first ? [first.asset] : [];
      } else {
        dueCards = travelSettled.inventory.filter(asset => {
          const dueAt = nextCreatureContinuityDueAt(asset);
          return dueAt !== null && dueAt <= Date.parse(at) && passive(asset);
        }).slice(0, 1);
      }
      return dueCards.reduce((next, asset) => applyWildsInput(next, {
        type: "settle-creature-continuity",
        assetId: asset.id,
        ownerReceizId,
        at
      }), dueCards.reduce((next, asset) => applyWildsInput(next, {
        type: "settle-creature-care",
        assetId: asset.id,
        ownerReceizId,
        at
      }), travelSettled));
    }), [setState, ownerReceizId, physicalCrewTrips, crewCustody, inventory, continuitySchedule]);
}

function useStagePermission(worldInteractionEnabled: boolean, panelOwnershipRef: React.RefObject<boolean>) {
  const canUseWorldStage = useCallback(
    () => worldInteractionEnabled && !panelOwnershipRef.current,
    [panelOwnershipRef, worldInteractionEnabled]
  );
  return canUseWorldStage;
}

function useHeadroomQuery(
  spaceId: string, siteRuntime: ReturnType<typeof prepareWildsSiteRuntime>,
  creationNavigation: Parameters<typeof creationPositionIsClear>[0] | null,
  livingPhysicalObstacles: Parameters<typeof wildsConstructionHeadroomIsClear>[1]
) {
  return useCallback((point: { x: number; y: number; z: number }, height: number) => {
    return wildsSiteHeadroomIsClear(siteRuntime, spaceId, point.x, point.y, point.z, height)
      && (!creationNavigation || creationPositionIsClear(creationNavigation, spaceId, point, WILDS_PLAYER_BODY_RADIUS, height))
      && (spaceId !== "wildz.space.outer.v1" || wildsConstructionHeadroomIsClear(point, livingPhysicalObstacles, height));
  }, [spaceId, siteRuntime, creationNavigation, livingPhysicalObstacles]);
}

function useCreationCardAdmissions(currentVaultAdmission: WildzVaultCardAdmission) {
  return useCallback((card: PortableCardAsset) => {
    try { return createWildzVaultCardMembershipProof(currentVaultAdmission, card); }
    catch { return null; }
  }, [currentVaultAdmission]);
}

function useWalkingReaders(
  physicalCrewTrips: React.RefObject<WildsCrewActiveTrips>,
  embodiedAudioSources: WildsEmbodiedAudioRegistry,
  player: PlayState["player"],
  roamingPresenceReader: React.RefObject<() => readonly WildsRoamingPresenceUpload[]>
) {
  return useMemo<Pick<Parameters<typeof useWildsMultiplayer>[0], "readWalkingPose" | "readRoamingCreatures">>(() => ({
    readWalkingPose: id => {
      if (physicalCrewTrips.current.has(id)) return null;
      const source = embodiedAudioSources.get("crew:" + id)?.();
      if (!source) return undefined;
      if (source.spaceId !== "wildz.space.outer.v1") return null;
      const dx = source.position.x - player.x, dz = source.position.z - player.z;
      return {dx: Math.round(dx*100)/100, dz: Math.round(dz*100)/100};
    },
    readRoamingCreatures: () => roamingPresenceReader.current()
  }), [physicalCrewTrips, embodiedAudioSources, player.x, player.z, roamingPresenceReader]);
}

function useRadioBrain(activeAsset?: PortableCardAsset | null) {
  return useMemo(()=>{
    let brain:ReturnType<typeof projectCreatureBrain>|undefined;
    return ()=>activeAsset ? (brain ??= projectCreatureBrain(activeAsset)) : undefined;
  },[activeAsset]);
}

type VaultInput = Parameters<typeof createWildsPlayerVault>[0];

function useVaultWriters(source: Omit<VaultInput, "exportedAt">) {
  const createCurrentPlayerVaultInput = useCallback((asset?: PortableCardAsset): VaultInput => {
    const state = source.playState;
    return {
      ...source, exportedAt: new Date().toISOString(),
      playState: asset ? { ...state, inventory: [asset] } : state
    };
  }, [source]);
  const createCurrentPlayerVault = useCallback((asset?: PortableCardAsset) => createWildsPlayerVault(createCurrentPlayerVaultInput(asset)), [createCurrentPlayerVaultInput]);
  return {createCurrentPlayerVaultInput, createCurrentPlayerVault};
}

// Keep the callback scopes separate in production too. Inlining them into
// PlayCampaign lets the engine retain entire obsolete multiplayer rosters.
const campaignHooks = Object.freeze({
  useCreatureSettlement, useStagePermission, useHeadroomQuery, useCreationCardAdmissions,
  useWalkingReaders, useRadioBrain, useVaultWriters
});

const signalHint = "Move closer as the signal gets warmer.";

// The first text reflow under a stationary pointer can stall Chrome on macOS.
// Lay out just this encounter cell's cues together, independent of roster size.
// Only the game state's current message is visible or announced.
const FieldCue = memo(function FieldCue({ cards, message }: {
  cards: ReturnType<typeof nearbyCreatureCards>;
  message: string;
}) {
  const cues = useMemo(() => [signalHint, ...new Set(cards.map(discoveryRangeMessage))], [cards]);
  if (message && !cues.includes(message)) return <span>{message}</span>;
  return <span style={{ display: "grid", alignItems: "center" }}>
    {cues.map(cue => <span key={cue} aria-hidden={cue !== message}
      style={{ gridArea: "1 / 1", visibility: cue === message ? "visible" : "hidden" }}>{cue}</span>)}
  </span>;
});

// Give React a component boundary between generating the opening terrain
// and mounting the HUD. Prime only the existing region cache from the
// admitted position. The live campaign still selects the current region,
// applies construction and owns all movement and collision state.
export function PlayCampaign(props: Parameters<typeof MountedCampaign>[0]) {
  const [preparation, setPreparation] = useState<"ready" | "paint" | "task">(() => {
    if (!props.enabled || props.marketOnly || typeof window === "undefined") return "ready";
    const started = performance.now();
    // The local world hook otherwise builds all 25 genesis regions in
    // the same React component as the HUD. The shared source memo owns
    // this immutable result. Never construct a second player projection.
    if (!props.initialWorld) wildsWorldSourceGenesis();
    const player = (props.initialState ?? initialPlayState).player;
    const region = wildsDiscoverySiteRegionForPosition(player);
    appendWildsDiscoveryVisualSolids(admitWildsDiscoveryPhysicalNeighborhood(region.x, region.z, player.origin));
    return performance.now() - started >= 5 ? "paint" : "task";
  });
  // Only a fast, already warm projection can resume between paints. Always
  // leave the current task and keep the full paint for a newly built region.
  useEffect(() => {
    if (preparation === "ready") return;
    let active = true;
    void (preparation === "paint" ? yieldOpeningPaint() : yieldWildzForeground()).then(() => {
      if (active) startTransition(() => setPreparation("ready"));
    });
    return () => { active = false; };
  }, [preparation]);
  return preparation === "ready" ? <MountedCampaign {...props} /> : null;
}

function MountedCampaign({
  campaignName = "Reward Challenge",
  creationController: suppliedCreationController,
  creationLibrary,
  enabled,
  marketOnly = false, returningBeans, onCloseBeans,
  marketMessengerPrincipal,
  interactionEnabled = true,
  networkEnabled,
  fixtureDaylight,
  walletAuthorityGeneration,
  walletAuthorization,
  walletIdentityKey,
  walletObservationEpoch,
  initialWalletPresentation,
  walletReadIdentityKey,
  walletPublicUsername,
  onComplete,
  ownerReceizId,
  character,
  look,
  studioDelivery,
  playerDisplayName = "Wildz Explorer", trailNameKey,
  playerAvatarImageUrl,
  onListAsset,
  onMarketServiceChange,
  profileJournal, returnFromJournal, journalKey,
  shellOverlayOwner = "none",
  studioVisible = false,
  onOpenProfile = () => {}, onOpenStudio,
  onOpenMarket = () => {},
  initialState = initialPlayState,
  initialPlayerContinuity = null,
  crewCustody: suppliedCrewCustody = null,
  initialWorld = null,
  onPlayStateChange,
  onWorldReady,
  onWorldInitialized,
  worldVisible = true,
  onPrepareCard,
  onExportCard,
  onExportVault,
  onPrepareVault,
  vaultAdmission, admittedProofObjects,
  onRestoreArtifact,
  uploadedGiftRef,
  onRestoreRoamingCapture
}: {
  campaignName?: string;
  creationController?:CreationController;
  creationLibrary?:CreationObjectLibraryInput;
  enabled: boolean;
  marketOnly?: boolean; returningBeans?:boolean; onCloseBeans?():void;
  marketMessengerPrincipal?: string;
  interactionEnabled?: boolean;
  networkEnabled: boolean;
  fixtureDaylight?: ReturnType<typeof deriveKaiKlokMomentFromUPulse>;
  walletAuthorityGeneration: string;
  walletAuthorization?: WildsWalletClientAuthorizationPort;
  walletIdentityKey: string;
  walletObservationEpoch?: string;
  initialWalletPresentation?: WildzWalletPresentation;
  walletReadIdentityKey?: string;
  walletPublicUsername: string | null;
  onComplete?: (beans: number) => void;
  ownerReceizId: string;
  character: WildzCharacterGenesis;
  look?: Look;
  studioDelivery?:{preview?:Look;message:string};
  playerDisplayName?: string;
  trailNameKey?: string;
  playerAvatarImageUrl?: string | null;
  onListAsset?: (asset: PortableCardAsset, priceCents: number) => Promise<PortableCardAsset | null>;
  onMarketServiceChange?: (service: WildzMarketServiceV128 | null) => void;
  journalKey?:string;
  profileJournal?: HTMLDivElement|null;
  returnFromJournal?: ()=>void;
  shellOverlayOwner?: "none" | "profile" | "market";
  studioVisible?: boolean;
  onOpenProfile?: (restoreOrigin: HTMLElement | null) => void;
  onOpenStudio?: (origin:HTMLElement|null) => void;
  onOpenMarket?: (restoreOrigin: HTMLElement | null,offerId?:string) => void;
  initialState?: PlayState;
  initialPlayerContinuity?: WildzPlayerContinuity | null;
  crewCustody?: WildzCrewCustody | null;
  initialWorld?: { projection: WildsWorldProjection; mode: "receiz_live" | "kai_live" } | null;
  onPlayStateChange: (state: PlayState, playerContinuity: WildzPlayerContinuity) => void | Promise<void>;
  onWorldReady?: () => void;
  onWorldInitialized?: () => void;
  worldVisible?: boolean;
  onPrepareCard: (asset: PortableCardAsset, player: WildsPlayerVaultPayload | Parameters<typeof createWildsPlayerVault>[0], options?: { speculative?: boolean; allowPrompt?: boolean }) => Promise<WildzPreparedIdentityOwnedCard>;
  onExportCard: (asset: PortableCardAsset, player: (asset?: PortableCardAsset) => WildsPlayerVaultPayload, prepared?: WildzPreparedIdentityOwnedCard) => Promise<unknown>;
  onExportVault: () => Promise<unknown>;
  onPrepareVault?: () => Promise<unknown>;
  vaultAdmission: WildzVaultCardAdmission | null;
  admittedProofObjects?: import("../../lib/receiz/wildz-vault-card-admission").WildzAdmittedVaultProofObjects;
  onRestoreRoamingCapture: (file: File, currentCard: PortableCardAsset, currentPlayState: PlayState) => Promise<WildzCommittedArtifactRestore>;
  uploadedGiftRef?: { current: import("./wallet/wilds-uploaded-creature-gift").UploadedGiftHandler | null };
  onRestoreArtifact: (
    file: File,
    confirmCardOnly: WildzCardOnlyConfirmation,
    currentPlayState: PlayState
  ) => Promise<WildzCommittedArtifactRestore | {giftMessage:string}>;
}) {
  const creationRuntime=useRef<Omit<WorldCreationControllerInput,'project'>|null>(null);
  const creationCommitContexts=useRef(new Map<string, { surface: "world" | "atlas"; context: CreationCompileContext }>());
  const atlasCreationContextRef=useRef<{ ownerId: string; context: CreationCompileContext }|null>(null);
  const localCreation=useMemo(()=>{
    const worker=createCreationPhysicalWorkerClient();
    const controller=createWorldCreationController({
      environment:()=>creationRuntime.current?.environment()||{ownerId:ownerReceizId,worldId:'wilds:global:v3',spaceId:initialState.siteSpace.spaceId},
      world:()=>creationRuntime.current?.world()||null,
      crew:()=>creationRuntime.current?.crew()||{cards:[],conditions:{}},
      position:()=>creationRuntime.current?.position()||{x:0,y:0,z:0},
      compileContext:plan=>creationRuntime.current?.compileContext(plan)||null,
      admit:(command,fence)=>creationRuntime.current?creationRuntime.current.admit(command,fence):Promise.reject(Error('creation_world_not_ready')),
      warmProjection:worker.warm, project:worker.project
    });
    return {controller,worker,mounted:false};
    // The callbacks read the latest admitted source through creationRuntime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[ownerReceizId]);
  const creationController=suppliedCreationController||localCreation.controller;
  useEffect(()=>{localCreation.mounted=true;return()=>{localCreation.mounted=false;queueMicrotask(()=>{if(!localCreation.mounted){localCreation.controller.close();localCreation.worker.close();}});};},[localCreation]);
  useEffect(() => {
    if (!enabled || marketOnly || !worldVisible) return;
    let current = true;
    void wildzGameplayBackground.run(async () => {
      if (current && !document.hidden) await Promise.all([loadCreationSession(), loadWildsInventory()]);
    }, { timeoutMs: 2_500 }).catch(() => { /* Opening the panel retries its module. */ });
    return () => { current = false; };
  }, [enabled, marketOnly, worldVisible, ownerReceizId]);
  const [state, setState] = useState(() => initialState);
  const admittedCreationPhysical=useSyncExternalStore(creationController?.subscribe||subscribeEmptyCreation,()=>creationController?.scope().ownerId===ownerReceizId?creationController.snapshot():EMPTY_CREATION_WORLD,()=>EMPTY_CREATION_WORLD);
  // Movement uses the indexed, admitted body as soon as it is held locally.
  // GPU pages may upload later without publishing a second physical state.
  const creationPhysical = useMemo(() => admittedCreationPhysical.navigation
    ? creationSnapshotForOrigin(admittedCreationPhysical,state.player.origin)
    : admittedCreationPhysical,[admittedCreationPhysical,state.player.origin]);
  const creationNavigation = creationPhysical.navigation?.instanceCount ? creationPhysical.navigation : null;
  const [creationOpen,setCreationOpen]=useState(false);
  const [creationPlacing,setCreationPlacing]=useState(false);
  const [creationPreview,setCreationPreview]=useState<CreationPreview|null>(null);
  const [atlasBuildOpen, setAtlasBuildOpen] = useState(false);
  const preparingCreation=creationOpen || atlasBuildOpen || Boolean(creationPreview);
  useEffect(()=>{
    if(preparingCreation && !suppliedCreationController){
      localCreation.worker.warm();
      warmWildsWorldWorker();
    }
  },[preparingCreation,localCreation,suppliedCreationController]);
  const creationPoint=useRef<((position:CreationCompileContext["pose"]["position"])=>void)|null>(null);
  const [creationContext,setCreationContext]=useState<CreationContextSeed|null>(null);
  const [atlasBuildMoving, setAtlasBuildMoving] = useState(false);
  const [atlasBuildPlacement, setAtlasBuildPlacement] = useState<{ ownerId: string; site: WildsAtlasBuildSite; past: readonly WildsAtlasBuildSite[] } | null>(null);
  const [atlasBuildPreview, setAtlasBuildPreview] = useState<WildsAtlasBuildPreview | null>(null);
  const atlasBuildCommitting = useRef(false);

  // Keep only the most recently displayed source until its ceremony ends.
  const previousVault = useRef({ ownerReceizId, inventory: state.inventory });
  useEffect(() => {
    if (!state.transformation || previousVault.current.ownerReceizId !== ownerReceizId)
      previousVault.current = { ownerReceizId, inventory: state.inventory };
  }, [ownerReceizId, state.inventory, state.transformation]);
  const [receivedCrewCustody, setReceivedCrewCustody] = useState<{keyId: string; owner: string; token: WildzCrewCustody} | null>(null);
  const crewCustody = useMemo(() => mergeWildzCrewCustody(ownerReceizId,
    [suppliedCrewCustody, receivedCrewCustody && receivedCrewCustody.keyId === walletReadIdentityKey && receivedCrewCustody.owner === ownerReceizId ? receivedCrewCustody.token : null], state.inventory),
  [ownerReceizId, suppliedCrewCustody, receivedCrewCustody, walletReadIdentityKey, state.inventory]);
  const crewView = useRef<WildsCrewView | null>(null);
  const crewPreferences = useMemo(() => sanitizeWildsCrewPreferences(state.crewPreferences, state.inventory, ownerReceizId, crewCustody), [state.crewPreferences, state.inventory, ownerReceizId, crewCustody]);
  const admittedSourceStateRef = useRef(initialState);
  const [sourceAdmission] = useState(createWildsPlayStateSourceAdmission);
  const [saveRestored, setSaveRestored] = useState(false);
  const onPlayStateChangeRef = useRef(onPlayStateChange);
  const playStatePublisherRef = useRef<WildzGameplayPublisher<{
    state: PlayState;
    continuity: WildzPlayerContinuity;
    onChange: typeof onPlayStateChange;
  }> | null>(null);
  const scheduledSourceStateRef = useRef(initialState);
  onPlayStateChangeRef.current = onPlayStateChange;
  if (!playStatePublisherRef.current) {
    playStatePublisherRef.current = createWildzGameplayPublisher({
      cadenceMs: 140,
      publish: ({ state: nextState, continuity, onChange }) => {
        sourceAdmission.published(nextState);
        return onChange(nextState, continuity);
      }
    });
  }

  useEffect(() => {
    if (admittedSourceStateRef.current === initialState) return;
    admittedSourceStateRef.current = initialState;
    // A delayed acknowledgment of our publication must not rewind newer input.
    if (!sourceAdmission.shouldAdopt(initialState)) return;
    // The shell has already reconciled this state against the active Receiz ID.
    // Adopt that source directly so another authenticated browser can advance
    // live gameplay without remounting Canvas or replaying local input.
    setState(current => admitWildsForwardPosition(initialState, current));
  }, [initialState, sourceAdmission]);
  const [memorialAssetId, setMemorialAssetId] = useState<string | null>(null);
  const gameplaySurfaceRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const surface = gameplaySurfaceRef.current;
    if (!surface) return;
    const isEditable = (target: EventTarget | null) => target instanceof Element
      && Boolean(target.closest("input, textarea, [contenteditable='true'], [data-native-selection='true']"));
    const blockNativeCallout = (event: Event) => {
      if (!isEditable(event.target)) event.preventDefault();
    };
    const clearAccidentalSelection = (event: PointerEvent) => {
      if (isEditable(event.target)) return;
      const selection = window.getSelection();
      if (selection?.rangeCount) selection.removeAllRanges();
    };
    surface.addEventListener("selectstart", blockNativeCallout);
    surface.addEventListener("contextmenu", blockNativeCallout);
    surface.addEventListener("dragstart", blockNativeCallout);
    surface.addEventListener("pointerdown", clearAccidentalSelection, { passive: true });
    return () => {
      surface.removeEventListener("selectstart", blockNativeCallout);
      surface.removeEventListener("contextmenu", blockNativeCallout);
      surface.removeEventListener("dragstart", blockNativeCallout);
      surface.removeEventListener("pointerdown", clearAccidentalSelection);
    };
  }, []);
  useEffect(() => {
    if (marketOnly) return;
    try {
      const applied = new Set(admittedSourceStateRef.current.appliedArenaSettlementIds);
      for (const key of Object.keys(window.localStorage).filter(key => key.startsWith(ARENA_SETTLEMENT_JOURNAL_PREFIX)).sort()) {
        if (applied.has(key.slice(ARENA_SETTLEMENT_JOURNAL_PREFIX.length))) continue;
        const entry = window.localStorage.getItem(key);
        if (!entry) continue;
        const settlement = recoverArenaSettlementJournalEntry(entry);
        if (!settlement) continue;
        setState(current => {
          try { return applyCommittedArenaSettlement(current, settlement); }
          catch { return current; } // A stale pin cannot overwrite a newer card.
        });
      }
    } catch { /* A restricted journal cannot supersede the held collection. */ }
  }, [marketOnly]);
  // Keep the original inventory order for settlement. The timer only needs
  // the earliest eligible deadline, so no sorted copy or per-card arrays.
  const continuitySchedule = useMemo(() => {
    const entries: { asset: PortableCardAsset; dueAt: number }[] = [];
    if (!marketOnly) for (const asset of state.inventory) {
      const dueAt = nextCreatureContinuityDueAt(asset);
      if (dueAt !== null) entries.push({ asset, dueAt });
    }
    return entries;
  }, [marketOnly, state.inventory]);
  const physicalCrewTrips = useRef<WildsCrewActiveTrips>(new Map());
  const settleLivingCreatures = campaignHooks.useCreatureSettlement(setState, ownerReceizId, physicalCrewTrips, crewCustody, state.inventory, continuitySchedule);
  useEffect(() => {
    if (marketOnly) return;
    const settleWhenHidden = () => {
      if (shouldRunWildzOffHotPathWork({ visibility: document.visibilityState, surface: "gameplay" })) {
        settleLivingCreatures();
      }
    };
    document.addEventListener("visibilitychange", settleWhenHidden);
    return () => {
      document.removeEventListener("visibilitychange", settleWhenHidden);
    };
  }, [marketOnly, settleLivingCreatures]);
  useEffect(() => {
    if (marketOnly) return;
    if (!("serviceWorker" in navigator) || !("Notification" in window)) return;
    let cancelled = false;
    const publishCareSchedule = async () => {
      if (Notification.permission !== "granted") return;
      const at = new Date().toISOString();
      const entries = creatureCareNotificationSchedule(state.inventory, at);
      try {
        const registration = await navigator.serviceWorker.ready;
        if (cancelled) return;
        (registration.active ?? navigator.serviceWorker.controller)?.postMessage({
          type: WILDZ_CARE_SCHEDULE_MESSAGE,
          entries
        });
        const periodicSync = (registration as ServiceWorkerRegistration & {
          periodicSync?: { register(tag: string, options: { minInterval: number }): Promise<void> };
        }).periodicSync;
        if (periodicSync) await periodicSync.register(WILDZ_CARE_PERIODIC_TAG, { minInterval: 15 * 60_000 });
      } catch {
        // Notification scheduling is advisory and never blocks proof state or gameplay.
      }
    };
    const refreshWhenHidden = () => {
      if (shouldRunWildzOffHotPathWork({ visibility: document.visibilityState, surface: "gameplay" })) {
        void publishCareSchedule();
      }
    };
    refreshWhenHidden();
    document.addEventListener("visibilitychange", refreshWhenHidden);
    window.addEventListener(WILDZ_CARE_NOTIFICATIONS_READY, refreshWhenHidden);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", refreshWhenHidden);
      window.removeEventListener(WILDZ_CARE_NOTIFICATIONS_READY, refreshWhenHidden);
    };
  }, [marketOnly, state.inventory]);
  const explorerStyle = character.gender;
  const { profile: qualityProfile, reportFrameSample, reducedMotion } = useWildsQualityProfile();
  const [mapOpen, setMapOpen] = useState(false);
  const journalScope=journalKey ?? ownerReceizId;
  const [journalCamera,setJournalCamera]=useState<string|null>(null);
  const [destination, setTrackedDestination] = useState<import("./wilds-world-frame").WorldPoint & { peerId?:string; fireUntil?:number; label: string; x: number; z: number; resourceKind?: "hay"; companionSite?: string } | null>(null);
  const [mapMounted, setMapMounted] = useState(false);
  const atlasStarted = useRef<"prepared" | "visited" | null>(null);
  const mountAtlas = () => {
    atlasStarted.current = "visited";
    setMapMounted(true);
  };
  const [roamingDialogOpen, setRoamingDialogOpen] = useState(false);
  const [roamingAuthorizationPending, setRoamingAuthorizationPending] = useState(false);
  const [multiplayerRosterOpen, setMultiplayerRosterOpen] = useState(false);
  // Only a successful wallet projection consumes these display counts.
  // Keep the latest inputs without walking the Vault on the HUD render.
  const readWalletSeed = useCallback(() => projectWildsWalletPlayStateSeed({
    ascensionCatalysts: state.ascensionCatalysts,
    beans: state.beans,
    fusionSparks: state.fusionSparks,
    inventory: state.inventory,
    playerNourishment: state.playerNourishment
  }), [
    state.ascensionCatalysts,
    state.beans,
    state.fusionSparks,
    state.inventory,
    state.playerNourishment
  ]);
  const readWalletSeedRef = useRef(readWalletSeed);
  readWalletSeedRef.current = readWalletSeed;
  const walletReadAuthorization = useMemo(() => walletReadIdentityKey
    ? {
      authorize: () => authorizeWildsWalletReadWithIdentity(walletReadIdentityKey),
      projectSource: async () => {
        const source = await projectWildsWalletSourceAuthority(walletReadIdentityKey);
        return source ? seedWildsWalletFromPlayState(source, readWalletSeedRef.current()) : null;
      }
    }
    : undefined, [walletReadIdentityKey]);
  const walletTransferAuthorization = useMemo(() => walletAuthorization ?? (walletReadIdentityKey
    ? { authorize: (input: Parameters<WildsWalletClientAuthorizationPort["authorize"]>[0]) => authorizeWildsWalletTransferWithIdentity(walletReadIdentityKey, input) }
    : undefined), [walletAuthorization, walletReadIdentityKey]);
  const livingWorldAuthorization = useMemo(() => walletReadIdentityKey
    ? (authorization: Parameters<typeof authorizeWildsLivingWorldOperationWithIdentity>[1]) =>
        authorizeWildsLivingWorldOperationWithIdentity(walletReadIdentityKey, authorization)
    : undefined, [walletReadIdentityKey]);
  const admittedWalletPresentation = initialWalletPresentation && initialWalletPresentation.keyId === walletReadIdentityKey
    && initialWalletPresentation.actorId === walletIdentityKey && initialWalletPresentation.incarnation === (walletObservationEpoch ?? "legacy") ? initialWalletPresentation : null;
  const walletObservationPort = useMemo(() => walletReadIdentityKey ? createWildzWalletObservationPort(walletObservationDatabase,
    {keyId: walletReadIdentityKey, actorId: walletIdentityKey, walletObservationEpoch}) : undefined, [walletReadIdentityKey, walletIdentityKey, walletObservationEpoch]);
  const walletController = useWildsWalletController(walletIdentityKey, walletAuthorityGeneration, {
    backgroundReady: worldVisible && !marketOnly,
    sourceKey: walletReadIdentityKey ?? undefined,
    incarnation: walletObservationEpoch, observation: admittedWalletPresentation?.observation, observationPort: walletObservationPort,
    authorization: walletTransferAuthorization,
    readAuthorization: walletReadAuthorization
  });
  const { cancelForExclusiveOwner: cancelWalletForExclusiveOwner, markObservationPending: markWalletObservationPending } = walletController;
  const cameraHeadingRef = useRef(0);
  const playerFacingRef = useRef(0);
  const bearingRef = useRef<HTMLSpanElement>(null);
  const updateCameraHeading = useCallback((heading: number) => {
    cameraHeadingRef.current = heading;
    bearingRef.current?.style.setProperty("--view", heading+"rad");
  }, []);
  const committedPlayerPose = useRef({ ...state.player, heading: 0 });
  const previousPose = projectWorldPoint(committedPlayerPose.current,state.player.origin) ?? state.player;
  const deltaX = state.player.x - previousPose.x;
  const deltaZ = state.player.z - previousPose.z;
  const travelDistance = Math.hypot(deltaX, deltaZ);
  const playerHeading = travelDistance > .0001 ? Math.atan2(deltaX, -deltaZ) : committedPlayerPose.current.heading;
  const [lastDream,setLastDream]=useState<import("./dream-echoes").DreamKind>();
  const [dreamTrial, setDreamTrial] = useState<WildsDreamTrial | null>(null);
  useEffect(() => { setDreamTrial(null); }, [ownerReceizId, state.siteSpace.spaceId]);
  useEffect(() => {
    if (!["bed", "sleep"].includes(state.playerBreaths?.mode ?? "")) setDreamTrial(null);
  }, [state.playerBreaths?.mode]);
  const [movementMode, setMovementMode] = useState<WildsMovementMode>(() => initialPlayerContinuity?.settings.movementMode ?? "walk");
  const [cardOrder, setCardOrder] = useState<WildzCardOrder>(() => initialPlayerContinuity?.settings.cardOrder ?? "rarity");
  const { memories: journeyMemories, remember: rememberJourney, journal: journeyJournal, ready: journeyReady } = useWildsJourney(marketOnly ? "" : ownerReceizId, state.journeyJournal);
  useEffect(() => {
    if (!journeyReady) return;
    setState(current => JSON.stringify(current.journeyJournal) === JSON.stringify(journeyJournal) ? current : { ...current, journeyJournal });
  }, [journeyJournal, journeyReady]);
  const playtest = useWildsPlaytest();
  const markPlaytest = playtest.mark;
  const [visualSettings, setVisualSettings] = useState<WildsVisualSettings>(() => normalizeWildsVisualSettings(initialPlayerContinuity?.settings.visual));
  const [activeLandmarkId, setActiveLandmarkId] = useState<WildsLandmarkId | null>(null);
  const [activeDistrictId, setActiveDistrictId] = useState<WildsSettlementDistrictId>("trail-gate");
  const [activeEcologySiteId, setActiveEcologySiteId] = useState<string | null>(null);
  const [activeGroveId, setActiveGroveId] = useState<string | null>(null);
  const [groveBusyAction, setGroveBusyAction] = useState<WildsGroveActionKind | null>(null);
  const [groveCollectedHoney, setGroveCollectedHoney] = useState(false);
  const [activeRaid, setActiveRaid] = useState<{ bossId: string; roundId: string; placement: "fighter" | "support"; connected: boolean } | null>(null);
  const [raidReturnPosition, setRaidReturnPosition] = useState<{ x: number; z: number } | null>(null);
  const [raidError, setRaidError] = useState<string | null>(null);
  const [raidBusyIntent, setRaidBusyIntent] = useState<WildsRaidIntent["type"] | null>(null);
  const crossingPending=useRef(false);
  const [riftError, setRiftError] = useState("");
  const [worldFeedbackRevision, setWorldFeedbackRevision] = useState(0);
  const worldFeedbackTimerRef = useRef<number | null>(null);
  const beginWorldActionFeedback = useCallback(() => {
    if (worldFeedbackTimerRef.current !== null) window.clearTimeout(worldFeedbackTimerRef.current);
    worldFeedbackTimerRef.current = null;
    setRiftError("");
    setWorldFeedbackRevision((revision) => revision + 1);
  }, []);
  const showWorldFeedback = useCallback((message: string, persistent = false) => {
    if (worldFeedbackTimerRef.current !== null) window.clearTimeout(worldFeedbackTimerRef.current);
    setRiftError(message);
    setWorldFeedbackRevision((revision) => revision + 1);
    worldFeedbackTimerRef.current = null;
    if (persistent) return;
    worldFeedbackTimerRef.current = window.setTimeout(() => {
      setRiftError("");
      worldFeedbackTimerRef.current = null;
    }, 4_800);
  }, []);
  useEffect(() => () => {
    if (worldFeedbackTimerRef.current !== null) window.clearTimeout(worldFeedbackTimerRef.current);
  }, []);
  useEffect(()=>{
    if(studioDelivery)showWorldFeedback(studioDelivery.message);
  },[studioDelivery,showWorldFeedback]);
  const [constructionFocus, setConstructionFocus] = useState<"tools" | "storage" | null>(null);
  const [stewardPlacementMode, setStewardPlacementMode] = useState<WildsStewardBlueprintId | null>(null);
  const [stewardPlacementPreview, setStewardPlacementPreview] = useState<WildsStewardPlacement | null>(null);
  const commandOrigin = useRef<HTMLElement | null>(null);
  const [crewCard, setCrewCard] = useState<{owner:string; id:string} | null>(null);
  const [beanCount,setBeanCount]=useState<number>();
  const [openBreeding,setOpenBreeding] = useState(false);
  const [requestedVaultAssetId, setVaultFocusedAssetId] = useState<string | null>(null);
  const vaultFocusedAssetId = crewCard?.owner === ownerReceizId ? crewCard.id : requestedVaultAssetId;
  const [commandDismissSignal, setCommandDismissSignal] = useState(0);
  const [activeTrainer, setActiveTrainer] = useState<WildsTrainerProjection | null>(null);
  const [trainerEncounter, setTrainerEncounter] = useState<TrainerEncounterState | null>(null);
  const [kaiUPulse, setKaiUPulse] = useState(0);
  const hasLiveKai = kaiUPulse > 0;
  const [localUPulse, setLocalUPulse] = useState(0);
  const [inspectedNourishmentId, setInspectedNourishmentId] = useState<string | null>(null);
  const [nourishmentActionId, setNourishmentActionId] = useState<string | null>(null);
  const pendingHunt = useRef<WildsAnimalHuntRequest | null>(null);
  const [huntPresentation, setHuntPresentation] = useState<WildsAnimalHuntPresentation | null>(null);
  const [storedFoodFocusSignal, setStoredFoodFocusSignal] = useState(0);
  const kaiRuntimeClockRef = useRef<ReturnType<typeof createWildsKaiRuntimeClock> | null>(null);
  const readActionKaiUPulse=useCallback(()=>kaiRuntimeClockRef.current?.read(performance.now(),observeWildsKaiUPulse())??observeWildsKaiUPulse(),[]);
  const worldProgression = useMemo(() => projectWorldProgression(state.worldMastery), [state.worldMastery]);
  const { inventory, selectedAssetId, selectedCardId } = state;
  const { activeCard, activeAsset } = useMemo(() => {
    const selection = { inventory, selectedAssetId, selectedCardId };
    return { activeCard: selectedCard(selection), activeAsset: selectedAsset(selection) };
  }, [inventory, selectedAssetId, selectedCardId]);
  const lifeConditions = useMemo(() => rosterLifeConditions(state.adventureConditions), [state.adventureConditions]);
  const homeCompanions = useMemo(() => playableInventory({ inventory, adventureConditions: lifeConditions }), [inventory, lifeConditions]);
  const homeRotation = useMemo(() => createWildsHomeRotation(homeCompanions), [homeCompanions]);
  const crewCards = useMemo(() => homeCompanions.filter(card => canOperateWildzCrewCard(card, ownerReceizId, crewCustody)), [homeCompanions, ownerReceizId, crewCustody]);
  const journeyStructures = useMemo(() => Object.values(state.ownedWorldAdditions.structures).filter(item => sameWildzPlayerCoordinate(item.ownerReceizId, ownerReceizId)), [state.ownedWorldAdditions.structures, ownerReceizId]);
  const nearestHome = useMemo(() => indexOwnedHomes(journeyStructures, state.player.origin), [journeyStructures, state.player.origin]);
  const homeView = nearestHome(state.player.x, state.player.z);
  const homeDistance = homeView ? Math.hypot(state.player.x-homeView.position.x,state.player.z-homeView.position.z) : Infinity;
  const homeNearby = homeDistance <= 30 && state.siteSpace.spaceId === "wildz.space.outer.v1";
  const civic = useMemo(() => projectWildsCivicHistory(state.civicEvents), [state.civicEvents]);

  const [activeWorldCapability, setActiveWorldCapability] = useState<WildsWorldCapabilityFamily | null>(null);
  useEffect(() => setActiveWorldCapability(null), [activeAsset?.id]);
  const activeCapabilityControls = useMemo(() => activeAsset
    ? projectWildsCapabilityControls(activeAsset, state.adventureConditions[activeAsset.id] ?? emptyAdventureCondition(activeAsset.id))
    : [], [activeAsset, state.adventureConditions]);
  const activeCapabilityContexts = useMemo(() => projectWildsCapabilityContext(Object.freeze({
    controls: activeCapabilityControls,
    candidates: Object.freeze([]),
    activeFamilies: Object.freeze(activeWorldCapability ? [activeWorldCapability] : [])
  })), [activeCapabilityControls, activeWorldCapability]);
  const activeTraversalCapabilities = useMemo(() => activeAsset
    ? projectWildsTraversalCapabilities(
      activeAsset,
      state.adventureConditions[activeAsset.id] ?? emptyAdventureCondition(activeAsset.id)
    ).capabilities
    : [], [activeAsset, state.adventureConditions]);
  const quickCapabilityControls = useMemo(() => projectWildsQuickCapabilityControls(activeCapabilityControls), [activeCapabilityControls]);
  const traversalPotentials = useMemo(() => {
    if (!activeAsset) return { flightEndurance: 0, lift: 0, pressure: 0 };
    const identity = projectCreatureCapabilityIdentity(activeAsset);
    const specialties = identity.specialties;
    const runtime = projectCreatureRuntimeCapabilities(
      identity,
      state.adventureConditions[activeAsset.id] ?? emptyAdventureCondition(activeAsset.id)
    );
    const potential = (families: readonly string[]) => {
      const specialty = specialties.find((candidate) => families.includes(candidate.family));
      if (!specialty) return .45;
      return Math.max(.2, Math.min(1, (specialty.potential + specialty.control + specialty.endurance) / 300));
    };
    return {
      flightEndurance: activeTraversalCapabilities.includes("flight") ? projectWildsFlightEndurancePotential(runtime.level) : 0,
      lift: activeTraversalCapabilities.includes("flight") ? potential(["flight", "glide", "balance"]) : activeTraversalCapabilities.includes("glide") ? potential(["glide", "balance"]) * .6 : 0,
      pressure: activeTraversalCapabilities.includes("swim") ? potential(["dive", "current", "swim", "anchor"]) : 0
    };
  }, [activeAsset, activeTraversalCapabilities, state.adventureConditions]);
  const canSwim = activeTraversalCapabilities.includes("swim");
  const [activeVistaId, setActiveVistaId] = useState<string | null>(null);
  const [monumentLightState, setMonumentLightState] = useState<WildsMonumentLightState | null>(null);
  const [showcasePanelId, setShowcasePanelId] = useState<string | null>(null);
  const [showcaseStarterPrompt, setShowcaseStarterPrompt] = useState<string>();
  const deckCards = state.inventory;
  const heldRoster = useRef(deckCards);
  const [initialVaultAdmission] = useState<WildzVaultCardAdmission>(() => vaultAdmission ?? deriveWildzVaultCardAdmission({
    cards: initialState.inventory,
    playerHandle: ownerReceizId
  }));
  const currentVaultAdmission = vaultAdmission ?? initialVaultAdmission;
  const clearRosterArrival = useRef<(() => void) | null>(null);
  useEffect(() => { heldRoster.current = deckCards; }, [deckCards]);
  const landmarkUnlocks = state.achievements;
  const activeProgress = activeAsset ? exactCompanionProgress(state, activeAsset) : { level: 1, xp: 0, bond: 0 };
  const { discoveredByFamily, discoveredKaiLineages, guideFamilies } = useMemo(() => {
    const byFamily = new Map<string,PortableCardAsset>();
    const lineages = new Set<string>();
    for(const card of deckCards) {
      byFamily.set(card.manifest.familyId,card);
      lineages.add(card.manifest.variant.generatorVersion === 2
        ? card.manifest.variant.traits.birthProfile.species.lineageKey
        : `legacy:${card.manifest.familyId}`);
    }
    return {
      discoveredByFamily: byFamily,
      discoveredKaiLineages: lineages,
      guideFamilies: [...creatureFamilies].sort((left, right) =>
        Number(byFamily.has(right.id)) - Number(byFamily.has(left.id)) || left.name.localeCompare(right.name))
    };
  }, [deckCards]);
  const nextHabitat = guideFamilies.find((family) => !discoveredByFamily.has(family.id))?.habitat ?? "the living frontier";

  const cardAdmission = useMemo<WildzVaultCardMembershipProof | null>(() => {
    if (!activeAsset) return null;
    try {
      return createWildzVaultCardMembershipProof(currentVaultAdmission, activeAsset);
    } catch {
      return null;
    }
  }, [activeAsset, currentVaultAdmission]);
  // Only the final proposal knows which workers need membership proofs.
  const creationCardAdmissions = campaignHooks.useCreationCardAdmissions(currentVaultAdmission);
  const [embodiedAudioSources] = useState<WildsEmbodiedAudioRegistry>(() => new Map());
  const trailSupportCards = useMemo(() => {
    return state.supportAssetIds
      .map((id) => id ? trailCard(deckCards,id) : undefined)
      .filter((card): card is PortableCardAsset => Boolean(card && card.id !== activeAsset?.id));
  }, [activeAsset?.id, deckCards, state.supportAssetIds]);
  const roamingPresenceReader = useRef<() => readonly WildsRoamingPresenceUpload[]>(() => []);
  const buildSignals = useMemo(() => createBuildSignals(ownerReceizId), [ownerReceizId]);
  const walkingReaders = campaignHooks.useWalkingReaders(physicalCrewTrips, embodiedAudioSources, state.player, roamingPresenceReader);
  const outfitHint=useMemo(()=>fieldLookHint(look),[look]);
  const multiplayer = useWildsMultiplayer({
    outfitHint,
    buildSignals,
    // Global presence is available to every internet-connected explorer.
    // networkEnabled still protects canonical world writes, but must not turn
    // unauthenticated live players into an isolated local session.
    enabled: enabled && Boolean(activeAsset),
    surfaceOpen: multiplayerRosterOpen,
    mapOpen,
    meetId: destination?.peerId,
    style: explorerStyle,
    position: state.player,
    activeCard: activeAsset,
    cardAdmission,
    supportCards: trailSupportCards,
    supportAdmission: creationCardAdmissions,
    ...walkingReaders
  });
  // Keep rapid reopens warm, but release the closed atlas and its second
  // WebGL context when this tab backgrounds or the player moves on.
  useEffect(()=>{
    if (!mapMounted || mapOpen) return;
    if (!multiplayer.pageVisible) { setMapMounted(false); return; }
    // A full walk, build, conversation and return can cross the one-minute
    // boundary. Give a visited map one more short travel interval, while an
    // unused preview keeps its original limit. No polling or background draws.
    const idleMs = atlasStarted.current === "visited" ? 90_000 : 60_000;
    const idle = window.setTimeout(()=>setMapMounted(false), idleMs);
    return ()=>window.clearTimeout(idle);
  },[mapMounted,mapOpen,multiplayer.pageVisible]);
  const meetId=destination?.peerId;
  const meetPeer=meetId ? multiplayer.remotePlayers.find(p=>p.playerId===meetId) : undefined;
  const meetPoint=useMemo(()=>meetupDestination(meetPeer,Date.now()),[meetPeer]);
  const trackedDestination:typeof destination = useMemo(() => {
    const target = meetId ? meetPoint : destination;
    return target && projectWorldPoint(target,state.player.origin);
  },[meetId,meetPoint,destination,state.player.origin]);
  const guidance = trackedDestination && walkingBearing(state.player, trackedDestination);
  useLayoutEffect(() => {
    bearingRef.current?.style.setProperty("--view", cameraHeadingRef.current+"rad");
  },[trackedDestination]);
  useEffect(()=>{
    if(!meetId) return;
    const clear=()=>setTrackedDestination(current=>current?.peerId===meetId?null:current);
    if(!meetPeer || !meetPoint || state.siteSpace.spaceId!=="wildz.space.outer.v1"){clear();return;}
    const timer=window.setTimeout(clear,Math.max(0,Date.parse(meetPeer.lastSeenAt)+WILDS_PRESENCE_TTL_MS-Date.now()));
    return ()=>window.clearTimeout(timer);
  },[meetId,meetPeer,meetPoint,state.siteSpace.spaceId]);
  const messengerSelfHandle = multiplayer.snapshot?.players.find((entry) => entry.playerId === multiplayer.selfId)?.handle
    ?? multiplayer.selfId.replace(/^guest:/, "Explorer ").slice(0, 80)
    ?? "Explorer";
  const walletTradeOwnerHandle = walletPublicUsername ? `${walletPublicUsername.replace(/\.receiz\.id$/, "").toLowerCase()}.receiz.id` : null;
  const beanOwner=walletReadIdentityKey && character.identityRef===walletReadIdentityKey && walletTradeOwnerHandle &&
    walletTradeOwnerHandle!=="wildz.receiz.id" && sameWildzPlayerCoordinate(walletTradeOwnerHandle,ownerReceizId) ? walletTradeOwnerHandle : null;
  const standaloneMessengerHandle = walletReadIdentityKey ? walletTradeOwnerHandle : null;
  const livePeers = useMemo(() => multiplayer.remotePlayers
    .filter((entry) => !entry.practice)
    .map((entry) => ({ id: entry.playerId, handle: entry.handle })), [multiplayer.remotePlayers]);
  const reconnectChat = useCallback(async () => {
    if (!walletReadIdentityKey) return false;
    return reconnectWildzIdentity(walletReadIdentityKey, walletIdentityKey);
  }, [walletReadIdentityKey,walletIdentityKey]);
  const messenger = useWildsMessenger({
    reconnectChat,
    // A local handle can reopen saved history. Only the matched session can
    // read that Market inbox. Never substitute the practice player's identity.
    guestId: marketOnly ? "" : multiplayer.guestId,
    inboxEnabled: !marketOnly || Boolean(marketMessengerPrincipal),
    authorizeWalletRead: walletReadAuthorization?.authorize,
    selfId: marketOnly ? marketMessengerPrincipal ?? standaloneMessengerHandle ?? "" : multiplayer.selfId,
    selfHandle: marketOnly ? standaloneMessengerHandle ?? "Explorer" : messengerSelfHandle,
    livePeers
  });
  const walletTradeInbox = useMemo(() => walletPublicUsername
    ? projectWildsWalletTradeInbox(messenger.conversations, walletPublicUsername) : [], [messenger.conversations, walletPublicUsername]);
  const proposeWalletTrade = useCallback<WildsWalletProposeTrade>(async (draft, inReplyTo) => {
    try {
      const tradeId = await messenger.sendTradePackage({kind: "trade-package", stage: inReplyTo ? "counteroffer" : "offer", draft,
        ...(inReplyTo ? {inReplyTo} : {})});
      return {status: "offered", tradeId, message: "Offer delivered. Your assets remain yours until both people approve the final exchange."};
    } catch {return {status: "pending", message: "Checking this same offer. Reopen Trade to recover its delivery."};}
  }, [messenger]);
  const [walletMessagePeer, setWalletMessagePeer] = useState<{ id: string; handle: string } | null>(null);
  const recordedPhiTransfersRef = useRef(new Set<string>());
  useEffect(() => {
    const transfer = walletController.transfer;
    if (!walletMessagePeer || transfer.phase !== "committed" || !transfer.attempt || !transfer.amountPhiMicro) return;
    const transferReference = `phi-transfer:${sha256PortableBasis(transfer.attempt).replace(/^sha256:/, "")}`;
    if (recordedPhiTransfersRef.current.has(transferReference)) return;
    recordedPhiTransfersRef.current.add(transferReference);
    void messenger.recordPhiTransfer(walletMessagePeer, transfer.amountPhiMicro, transferReference)
      .catch(() => { recordedPhiTransfersRef.current.delete(transferReference); });
  }, [messenger, walletController.transfer, walletMessagePeer]);
  useEffect(() => {
    const transfers = messenger.conversations.flatMap(conversation =>
      conversation.messages.filter(message => message.context?.kind === "card-transfer"
        || (message.context?.kind === "card-offer" && sameWildzPlayerCoordinate(message.senderHandle, ownerReceizId))));
    if (!transfers.length) return;
    let active = true, running = false;
    const refresh = async () => {
      if (running || !active || document.visibilityState === "hidden") return;
      running = true;
      try {
        const {resolveCardTransfers} = await import("../../lib/receiz/wilds-card-transfer-projection");
        const receipts = transfers.filter(message => message.context?.kind === "card-transfer");
        if (receipts.length) {
          const project = await resolveCardTransfers(walletObservationDatabase, ownerReceizId, receipts, () => active);
          if (active) setState(project);
        }
        // Apply delivered receipts first. Only check missing replies for
        // outgoing offers whose creatures are still in this Explorer's Vault.
        if (!active || navigator.onLine === false) return;
        const offers = transfers.filter(({context}) => context?.kind === "card-offer"
          && trailCard(heldRoster.current, context.offer?.card?.id ?? ""));
        if (offers.length) {
          const project = await resolveCardTransfers(walletObservationDatabase, ownerReceizId, offers, () => active);
          if (active) setState(project);
        }
      } catch { /* Retain the current Vault until a private source can be opened. */ }
      finally { running = false; }
    };
    void refresh();
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [messenger.conversations, ownerReceizId, walletObservationEpoch]);
  const captureRewardAssetId = state.encounter.phase === "revealed" ? state.encounter.assetId : null;
  const [captureDismissal] = useState(() => createCaptureDismissal(() => window.localStorage));
  const captureId = useMemo(() => capturePresentationId(ownerReceizId, state.encounter), [ownerReceizId, state.encounter]);
  const wasClosed = useMemo(() => captureDismissal.matches(captureId), [captureDismissal, captureId]);
  const captureRewardAsset = captureRewardAssetId && !wasClosed ? heldCaptureCard(state, captureRewardAssetId) : null;
  useEffect(() => {
    if (marketOnly) return;
    if (!captureRewardAsset || state.encounter.phase !== "revealed" || !sameWildzPlayerCoordinate(state.encounter.ownerReceizId, ownerReceizId)) return;
    rememberJourney({ kind: "met", subjectId: captureRewardAsset.id, companionId: captureRewardAsset.id, companionName: captureRewardAsset.manifest.name, label: "Joined your trail", position: state.encounter.placement ? readWorldPoint(state.encounter.placement)! : state.encounter.searchPoint });
  }, [marketOnly, captureRewardAsset, state.encounter, rememberJourney, ownerReceizId]);
  const combatSurface = projectPlayCombatSurface({
    trainer: Boolean(activeTrainer && activeAsset && trainerEncounter?.phase === "combat"),
    wild: isWildBattleModalOwner(state.encounter.phase, Boolean(state.battle)),
    pvp: Boolean(multiplayer.activeBattle)
  });
  const trailSensor:TrailSensor = useRef<TrailSensor["current"]>(null);
  const workReply = useMemo(createWorkReply, [ownerReceizId, state.selectedAssetId]);
  const bondResponse = useMemo(createBondResponse, [ownerReceizId]);
  const fieldCaption = useRef<{owner:string;assetId:string;text:string;until:number}|null>(null);
  const [farewell,setFarewell]=useState<{endedAt:number;owner:string;assetId:string}|null>(null);
  useEffect(()=>{
    if (!farewell) return;
    const timer=window.setTimeout(()=>setFarewell(null),farewellMs);
    return ()=>clearTimeout(timer);
  },[farewell]);
  const radioSequence = useRef(0);
  const [callCoversWorld,setCallCoversWorld] = useState(false);
  const [talk,setTalk] = useState<{mini?:boolean;sequence?:number;owner:string;assetId:string;quote?:string;transmission?:string}|null>(null);
  const conversation = talk && enabled && talk.owner===ownerReceizId && activeAsset?.id===talk.assetId ? talk : null;
  const modalOwner = projectPlayShellOwner({
    talk: Boolean(conversation && !conversation.transmission && !conversation.mini),
    dream: dreamTrial !== null,
    combat: combatSurface !== null || roamingDialogOpen,
    trainer: Boolean(activeTrainer && activeAsset && trainerEncounter && ["challenge", "transition", "result"].includes(trainerEncounter.phase)),
    memorial: memorialAssetId !== null,
    reward: isCaptureRewardModalOwner(state.encounter.phase, Boolean(captureRewardAsset)),
    ceremony: Boolean(state.transformation || state.lineageReveal),
    raid: Boolean(activeRaid),
    ecology: Boolean(activeEcologySiteId || activeGroveId),
    settlement: activeLandmarkId === "wayfinder-hollow",
    landmark: activeLandmarkId !== null && activeLandmarkId !== "wayfinder-hollow",
    map: mapOpen,
    profile: shellOverlayOwner === "profile",
    market: shellOverlayOwner === "market",
    wallet: walletController.open,
    multiplayer: Boolean(multiplayer.incomingChallenge),
    command: false
  });
  useEffect(() => {
    if (modalOwner !== "talk" && !(modalOwner==="none" && (conversation?.transmission || conversation?.mini))) setTalk(null);
    cancelWalletForExclusiveOwner(modalOwner);
  }, [cancelWalletForExclusiveOwner, modalOwner, conversation?.transmission, conversation?.mini]);
  const {
    state: worldOverlayState,
    dispatch: dispatchWorldOverlay,
    gestureCancelSignal,
    panelOwnershipRef,
    exclusiveOriginRef,
    claimExclusiveOwner
  } = useWorldOverlayDirector({ dismissSignal: commandDismissSignal, exclusiveOwner: modalOwner });
  const closeCreation=useCallback(()=>{setCreationOpen(false);setCreationPlacing(false);setCreationPreview(null);},[]);
  const manualCreationAction=useRef(()=>{});
  const openManualFromCreation=useCallback(()=>{setCreationOpen(false);setCreationPlacing(false);setCreationPreview(null);manualCreationAction.current();},[]);
  useEffect(()=>{setCreationOpen(false);setCreationPlacing(false);setCreationPreview(null);},[ownerReceizId,state.siteSpace.spaceId]);
  useEffect(()=>{if(modalOwner!=="none"){setCreationOpen(false);setCreationPlacing(false);setCreationPreview(null);}},[modalOwner]);
  const commandPanelOpen = modalOwner === "none" && worldOverlayState.panelKey !== null;
  const raidCard = activeRaid ? activeAsset : null;
  const activeRaidRoles = useMemo(() => raidCard ? projectWildsRaidRoles(raidCard) : null, [raidCard]);
  const missionOpen = worldOverlayState.panelKey === "mission";
  const journeyHome = homeView?.source ?? (missionOpen ? distantShelter(journeyStructures,state.player) : undefined);
  const restedAtHome = useMemo(() => homeNearby && homeView
    ? familiarResidents(homeView.source, journeyMemories) : undefined, [homeNearby, homeView, journeyMemories]);
  const homeDay = useMemo(() => missionOpen || homeNearby
    ? Math.floor(Date.parse(kaiUPulseToISOString(kaiUPulse)) / 86_400_000) : 0, [missionOpen, homeNearby, kaiUPulse]);
  const homeResidents = useMemo(() => homeNearby && homeView ? {
    shelterPosition: homeView.position, rested: restedAtHome, rotation: homeRotation, day: homeDay,
    inventory: state.inventory, conditions: state.adventureConditions
  } : undefined, [homeNearby, homeView, restedAtHome, homeRotation, homeDay, state.inventory, state.adventureConditions]);
  const homeSite = useMemo(() => missionOpen && journeyHome
    ? wildsHomeSite(journeyHome, journeyStructures) : null, [missionOpen, journeyHome, journeyStructures]);
  const homeLife = useMemo(() => {
    if (!homeSite) return null;
    const asset = homeRotation.companion(homeDay, activeAsset?.id);
    return wildsHomePlan(homeSite, homeDay, asset && { id: asset.id, name: asset.manifest.name, card: asset }, activeAsset?.id);
  }, [homeSite, homeRotation, activeAsset?.id, homeDay]);
  const unfinishedJourneyShelter = useMemo(() => !missionOpen ? undefined :
    Object.values(state.ownedWorldAdditions.constructionSites).find(site =>
      site.blueprint === "trail-shelter" && site.stage !== "complete"
      && sameWildzPlayerCoordinate(site.placedByReceizId, ownerReceizId)),
  [missionOpen, state.ownedWorldAdditions.constructionSites, ownerReceizId]);
  useEffect(() => {
    if (worldOverlayState.panelKey !== 'vault') { setCrewCard(null); setOpenBreeding(false); }
    if (worldOverlayState.panelKey !== 'satchel') setStoredFoodFocusSignal(0);
  }, [worldOverlayState.panelKey]);
  const exclusiveOwner = commandPanelOpen ? "command" : modalOwner;
  useEffect(() => {
    if (exclusiveOwner === "none") return;
    setStewardPlacementMode(null);
    setStewardPlacementPreview(null);
  }, [exclusiveOwner]);
  useEffect(() => {
    setStewardPlacementMode(null);
    setStewardPlacementPreview(null);
  }, [activeAsset?.id]);
  const modalAdmissionRef = useRef(createModalAdmissionState(exclusiveOwner));
  if (modalAdmissionRef.current.owner !== exclusiveOwner) {
    modalAdmissionRef.current = claimModalAdmissionOwner(modalAdmissionRef.current, exclusiveOwner);
  }
  const clearIncompatibleModalState = useCallback((owner: typeof exclusiveOwner) => {
    if (owner !== "talk") setTalk(null);
    if (owner !== "dream") setDreamTrial(null);
    if (owner !== "map") setMapOpen(false);
    if (owner !== "landmark" && owner !== "settlement") setActiveLandmarkId(null);
    if (owner !== "ecology") {
      setActiveEcologySiteId(null);
      setActiveGroveId(null);
      setGroveBusyAction(null);
    }
    if (owner !== "raid") {
      setActiveRaid(null);
      setRaidBusyIntent(null);
    }
    if (owner !== "trainer" && owner !== "combat") {
      setActiveTrainer(null);
      setTrainerEncounter(null);
    }
    if (owner !== "memorial") setMemorialAssetId(null);
    setMultiplayerRosterOpen(false);
  }, []);
  const claimPlayModalOwner = useCallback((
    owner: Exclude<typeof exclusiveOwner, "none" | "command">,
    restoreOrigin?: HTMLElement | null
  ) => {
    modalAdmissionRef.current = claimModalAdmissionOwner(modalAdmissionRef.current, owner);
    clearIncompatibleModalState(owner);
    claimExclusiveOwner(owner, restoreOrigin);
  }, [claimExclusiveOwner, clearIncompatibleModalState]);
  const [resumeWalletDeposit, setResumeWalletDeposit] = useState(false);
  const openWalletTerminal = walletController.openTerminal, navigateWallet = walletController.navigate;
  useEffect(() => {
    if (!enabled || !walletReadIdentityKey || !walletPublicUsername) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("walletDeposit") !== "1") return;
    url.searchParams.delete("walletDeposit");
    window.history.replaceState(window.history.state, "", url);
    setResumeWalletDeposit(true);
    navigateWallet("overview");
    claimPlayModalOwner("wallet");
    openWalletTerminal();
  }, [enabled, walletReadIdentityKey, walletPublicUsername, claimPlayModalOwner, navigateWallet, openWalletTerminal]);
  const beginPlayModalAdmission = useCallback(() => beginModalAdmission(modalAdmissionRef.current), []);
  const commitPlayModalAdmission = useCallback((token: ModalAdmissionToken | null, owner: Exclude<typeof exclusiveOwner, "none" | "command">) => {
    if (!canCommitModalAdmission(modalAdmissionRef.current, token)) return false;
    claimPlayModalOwner(owner);
    return true;
  }, [claimPlayModalOwner]);
  const releasePlayModalOwner = useCallback((owner: typeof exclusiveOwner) => {
    modalAdmissionRef.current = releaseModalAdmissionOwner(modalAdmissionRef.current, owner);
  }, []);
  useEffect(() => {
    if (exclusiveOwner === "none" || exclusiveOwner === "command") return;
    clearIncompatibleModalState(exclusiveOwner);
  }, [clearIncompatibleModalState, exclusiveOwner]);
  const worldInteractionEnabled = canAcceptPlayShellInput(interactionEnabled, modalOwner, commandPanelOpen);
  const backgroundHomesBlocked = !isPlayHomeAvailable(exclusiveOwner, "status");
  const referenceHomeBlocked = !isPlayHomeAvailable(exclusiveOwner, "reference");
  const canUseWorldStage = campaignHooks.useStagePermission(worldInteractionEnabled, panelOwnershipRef);
  const dispatchStageOverlay = useCallback((event: Parameters<typeof dispatchWorldOverlay>[0]) => {
    if (event.type === "panel" && event.key !== null) {
      setMultiplayerRosterOpen(false);
    }
    dispatchWorldOverlay(event);
  }, [dispatchWorldOverlay]);
  // Claim the panel and cancel world input during the triggering event.
  // No intermediate command render or effect between a tap and the sheet.
  const setRequestedCommand = (key: WildsCommandKey) => {
    if (!worldOverlayState.panelKey) {
      commandOrigin.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
    dispatchStageOverlay({type:"panel",key});
  };
  useEffect(() => {
    if (worldOverlayState.panelKey) markPlaytest("panel","success");
  }, [worldOverlayState.panelKey, markPlaytest]);
  const openedVaultLink = useRef(false);
  useEffect(() => {
    if (openedVaultLink.current || !interactionEnabled || marketOnly || !worldInteractionEnabled) return;
    const id = new URLSearchParams(window.location.search).get("card");
    if (!id || !/^wilds:[a-f0-9]{24}$/.test(id)) { openedVaultLink.current = true; return; }
    if (!trailCard(state.inventory, id)) return;
    openedVaultLink.current = true;
    setVaultFocusedAssetId(id);
    dispatchStageOverlay({type: "panel", key: "vault"});
  }, [interactionEnabled, marketOnly, worldInteractionEnabled, state.inventory, dispatchStageOverlay]);
  const handleMultiplayerRosterOpenChange = useCallback((open: boolean) => {
    setMultiplayerRosterOpen(open);
  }, []);
  const priorExclusiveOwner = useRef(exclusiveOwner);
  useEffect(() => {
    const priorOwner = priorExclusiveOwner.current;
    priorExclusiveOwner.current = exclusiveOwner;
    if (exclusiveOwner === "combat" && priorOwner !== "combat") {
      setCommandDismissSignal((signal) => signal + 1);
    }
    if ((exclusiveOwner === "combat" || exclusiveOwner === "trainer") && mapOpen) {
      setMapOpen(false);
    }
  }, [exclusiveOwner, mapOpen]);
  const incomingChallengeId = multiplayer.incomingChallenge?.id ?? null;
  const answerMultiplayerChallenge = multiplayer.answerChallenge;
  const closeOwnedModal = useCallback((owner: typeof modalOwner) => {
    if (owner === "wallet" && !canCloseWildsWalletTerminal(walletController)) return;
    releasePlayModalOwner(owner);
    if (owner === "trainer") {
      setActiveTrainer(null);
      setTrainerEncounter(null);
    } else if (owner === "map") {
      setMapOpen(false);
    } else if (owner === "landmark" || owner === "settlement") {
      setActiveLandmarkId(null);
    } else if (owner === "ecology") {
      setActiveEcologySiteId(null);
      setActiveGroveId(null);
      setGroveBusyAction(null);
    } else if (owner === "raid") {
      setActiveRaid(null);
    } else if (owner === "reward") {
      if (captureId && captureRewardAsset) captureDismissal.remember(captureId);
      setState(current => captureId && capturePresentationId(ownerReceizId, current.encounter) === captureId
        ? applyWildsInput(current, { type: "dismiss-reveal" }) : current);
    } else if (owner === "ceremony") {
      setState((current) => current.transformation
        ? applyWildsInput(current, { type: "finish-transformation" })
        : applyWildsInput(current, { type: "finish-lineage-reveal" }));
    } else if (owner === "memorial") {
      setMemorialAssetId(null);
    } else if (owner === "wallet") {
      walletController.closeTerminal();
    } else if (owner === "multiplayer" && incomingChallengeId) {
      void answerMultiplayerChallenge(incomingChallengeId, "decline");
    }
  }, [answerMultiplayerChallenge, captureDismissal, captureId, captureRewardAsset, incomingChallengeId, ownerReceizId, releasePlayModalOwner, walletController]);
  usePlayModalLifecycle({ onEscape: closeOwnedModal, originRef: exclusiveOriginRef, owner: marketOnly ? "none" : modalOwner });
  useEffect(() => {
    if (!shouldDismissTrainerEncounterForExternalCombat(trainerEncounter?.phase ?? null, {
      wildBattleActive: Boolean(state.battle),
      pvpBattleActive: Boolean(multiplayer.activeBattle)
    })) return;
    setActiveTrainer(null);
    setTrainerEncounter(null);
  }, [multiplayer.activeBattle, state.battle, trainerEncounter?.phase]);
  const clearanceBeforeConstructionRef=useRef<(()=>Promise<void>)|null>(null);
  const clearanceConstructionRef=useRef<((entry:WildsWorldOutboxEntry)=>Promise<void>)|null>(null);
  const resourceGameplayCapture=useWildsResourceGameplayCapture({enabled:networkEnabled,automatic:!marketOnly,ownerHandle:walletTradeOwnerHandle,gameplayOwnerId:ownerReceizId,state,captureScope:JSON.stringify([walletReadIdentityKey,walletIdentityKey,walletObservationEpoch??"legacy"]),onConstructionCaptured:entry=>clearanceConstructionRef.current?.(entry)??Promise.resolve()});
  const admitResourceSourceCommandRef = useRef<NonNullable<Parameters<typeof useWildsWorld>[0]["admitResourceSourceCommand"]>>(async () => null);
  const walletAssetPortRuntimeRef = useRef<ReturnType<typeof createWildsWalletAssetPortV128>["openRuntime"] | null>(null);
  const livingWorld = useWildsWorld({
    buildSignals,
    atlasVisible: mapOpen,
    openAtlasRuntime: () => {
      const open = walletAssetPortRuntimeRef.current;
      if (!open) return Promise.reject(Error("wilds_atlas_authority_unavailable"));
      return open();
    },
    admitResourceSourceCommand: (entry, beforeAdmit) => admitResourceSourceCommandRef.current(entry, beforeAdmit),
    readKaiUPulse: readActionKaiUPulse,
    onAdmittedCommand:resourceGameplayCapture.captureWorld,
    onActivity: (activity) => setState(current => applyWildsInput(current, { type: "record-world-activity", activity })),
    enabled,
    networkEnabled,
    actorId: ownerReceizId,
    guestId: multiplayer.guestId,
    kaiUPulse,
    activeCard: activeAsset ?? null,
    cardAdmission,
    initialSnapshot: initialWorld,
    ownedWorldAdditions: state.ownedWorldAdditions,
    authorizeLivingWorld: livingWorldAuthorization
  });
  const resourceExchange = useWildsResourceExchange({
    owner: ownerReceizId, nourishment: state.playerNourishment, world: livingWorld, messenger,
    authorize: walletController.secureTransferAuthority, readKai: readActionKaiUPulse, feedback: showWorldFeedback,
    credit: update => setState(current => ({ ...current, playerNourishment: update(current.playerNourishment) }))
  });
  const [foodSavePending,setFoodSavePending]=useState(false);
  const foodSaveInFlight=useRef(false);
  useEffect(() => {
    const world = livingWorld.snapshot;
    if (!hasLiveKai || !world?.resourcePackages || !state.playerNourishment) return;
    setState(current => {
      if (!current.playerNourishment) return current;
      const nourishment = recoverWildsUnpackedPackageFood(current.playerNourishment, world, readActionKaiUPulse());
      return nourishment === current.playerNourishment ? current : { ...current, playerNourishment: nourishment };
    });
  }, [hasLiveKai, livingWorld.snapshot, state.playerNourishment, readActionKaiUPulse]);
  const walletTradeIdentityRef = useRef({keyId: walletReadIdentityKey, ownerHandle: walletTradeOwnerHandle, incarnation: walletObservationEpoch ?? "legacy"});
  walletTradeIdentityRef.current = {keyId: walletReadIdentityKey, ownerHandle: walletTradeOwnerHandle, incarnation: walletObservationEpoch ?? "legacy"};
  const {readTradeConversations, subscribeTradeConversations, sendBearerGift, sendResourceSource, sendStagedTrade, sendMarketOffer} = messenger;
  const [walletSourceRows, setWalletSourceRows] = useState<{keyId: string; actorId: string; owner: string; incarnation: string; pending?: boolean; rows: readonly WildsWalletResourceProjectionRowV128[]} | null>(() => admittedWalletPresentation && walletTradeOwnerHandle ? {keyId: admittedWalletPresentation.keyId, actorId: walletIdentityKey, owner: walletTradeOwnerHandle, incarnation: admittedWalletPresentation.incarnation, rows: admittedWalletPresentation.resourceRows, pending: admittedWalletPresentation.resourceRowsPending} : null);
  const scopedWalletSourceRows = walletSourceRows && walletSourceRows.keyId === walletReadIdentityKey && walletSourceRows.actorId === walletIdentityKey && walletSourceRows.owner === walletTradeOwnerHandle && walletSourceRows.incarnation === (walletObservationEpoch ?? "legacy") ? walletSourceRows : null;
  const currentWalletSourceRows = scopedWalletSourceRows?.rows ?? admittedWalletPresentation?.resourceRows ?? EMPTY_WALLET_SOURCE_ROWS;
  const walletSourceRowsPending = scopedWalletSourceRows ? Boolean(scopedWalletSourceRows.pending) : Boolean(walletReadIdentityKey && walletTradeOwnerHandle);

  const walletSourceProjection = useMemo(() => projectWildsWalletResourceProjectionsV128(currentWalletSourceRows), [currentWalletSourceRows]);
  const walletVisibleNourishment = useMemo(() => resourceExchange.nourishment ? {...resourceExchange.nourishment, unavailableItemIds: [...new Set([...(resourceExchange.nourishment.unavailableItemIds ?? []), ...walletSourceProjection.lockedMemberIds])]} : undefined, [resourceExchange.nourishment, walletSourceProjection.lockedMemberIds]);
  const walletSourceStoreRef = useRef<ReturnType<typeof createWildsWalletResourceProjectionStoreV128> | null>(null);
  const walletSourceLocksRef = useRef(walletSourceProjection.lockedMemberIds);
  walletSourceLocksRef.current = walletSourceProjection.lockedMemberIds;
  const walletSourceLive = useRef({ state, ownerReceizId, onPrepareCard, readActionKaiUPulse,
    prepareVault: null as null | ((asset?: PortableCardAsset) => WildsPlayerVaultPayload),
    flushGameplay: resourceGameplayCapture.flush, crewCustody });
  walletSourceLive.current = { ...walletSourceLive.current, state, ownerReceizId, onPrepareCard, readActionKaiUPulse,
    flushGameplay: resourceGameplayCapture.flush, crewCustody };
  const livingWorldSourceAdoptionRef = useRef(livingWorld.adoptApplicationResourceWorld);
  livingWorldSourceAdoptionRef.current = livingWorld.adoptApplicationResourceWorld;
  const walletAssetPort = useMemo(() => {
    const keyId = walletReadIdentityKey, ownerHandle = walletTradeOwnerHandle;
    if (!keyId || !ownerHandle) return null;
    const capturedActor = ownerReceizId;
    const currentIdentity = () => {
      if (walletSourceLive.current.ownerReceizId !== capturedActor) throw Error("The Explorer changed. Reopen the wallet action.");
      const identity = walletTradeIdentityRef.current;
      if (identity.keyId !== keyId || identity.ownerHandle !== ownerHandle || identity.incarnation !== (walletObservationEpoch ?? "legacy")) throw Error("Unlock the same Explorer to continue this exact offer.");
      return {keyId: identity.keyId, ownerHandle: identity.ownerHandle};
    };
    return createWildsWalletAssetPortV128({ keyId, ownerHandle, gameplayOwnerId: capturedActor, currentIdentity,
      card: id => {
        const card = walletSourceLive.current.state.inventory.find(card => card.id === id);
        if (!card || !canOperateWildzCrewCard(card, capturedActor, walletSourceLive.current.crewCustody)
          || ["suspended", "revoked"].includes(card.status)) throw Error("This exact creature is unavailable to send.");
        return card;
      },
      prepareCard: (card, options) => {
        const live = walletSourceLive.current;
        if (!live.prepareVault) throw Error("The exact player Vault is unavailable.");
        return live.onPrepareCard(card, live.prepareVault(card), options);
      },
      readMessages: async () => (await readTradeConversations()).flatMap(conversation => conversation.messages)
        .filter(message => !message.deletedAt && !message.editedAt)
        .map(message => ({senderHandle: message.senderHandle, recipientHandle: message.recipientHandle, context: message.context})),
      publishCreature: sendBearerGift,
      publishResource: sendResourceSource,
      flushGameplay: () => walletSourceLive.current.flushGameplay(),
      readKai: () => walletSourceLive.current.readActionKaiUPulse(),
      onProjection: async value => {
        currentIdentity();
        const store = walletSourceStoreRef.current;
        if (!store) throw Error("Reopen the matching resource wallet.");
        const retained = await store.retain(value, value.continuation); currentIdentity();
        const rows = await store.listCached(); currentIdentity();
        const projected = projectWildsWalletResourceProjectionsV128(rows);
        walletSourceLocksRef.current = projected.lockedMemberIds;
        setWalletSourceRows({actorId: walletIdentityKey, incarnation: walletObservationEpoch ?? "legacy", keyId, owner: ownerHandle, rows});
        const sourceMemberIds = new Set(rows.flatMap(row => row.memberRefs.map(member => member.id)));
        setState(current => current.playerNourishment?.ownerReceizId !== capturedActor || walletTradeIdentityRef.current.keyId !== keyId || walletTradeIdentityRef.current.ownerHandle !== ownerHandle ? current
          : {...current, playerNourishment: {...current.playerNourishment, unavailableItemIds: [...new Set([
            ...(current.playerNourishment.unavailableItemIds ?? []).filter(id => !sourceMemberIds.has(id)),
            ...[...projected.lockedMemberIds].filter(id => Boolean(current.playerNourishment?.items[id]))])].sort()}});
        if (retained.row.kind === "unpacked") {
          const runtime = await walletAssetPortRuntimeRef.current?.(); currentIdentity();
          if (!runtime) throw Error("Reopen the same source wallet to restore these contents.");
          const opened = await runtime.exchange.previewGameplay(); currentIdentity();
          livingWorldSourceAdoptionRef.current(opened.replay.world);
          const imported = retained.accepted.state.imports[value.package.packageId];
          if (!imported || imported.ownerReceizId !== ownerHandle) throw Error("The exact recipient's unpack is unavailable.");
          const available = value.package.members.filter(member => retained.row.availableMemberIds.includes(member.id));
          const nourishment = walletSourceLive.current.state.playerNourishment;
          if (nourishment) creditWildsImportedPackageFood(nourishment, available,
            {packageId: value.package.packageId, receiptId: imported.unpackAppendId}, Math.max(nourishment.lastKaiUPulse, walletSourceLive.current.readActionKaiUPulse()));
          setState(current => !current.playerNourishment || current.playerNourishment.ownerReceizId !== capturedActor
            || walletTradeIdentityRef.current.keyId !== keyId || walletTradeIdentityRef.current.ownerHandle !== ownerHandle ? current : { ...current,
            playerNourishment: creditWildsImportedPackageFood(current.playerNourishment, available,
              {packageId: value.package.packageId, receiptId: imported.unpackAppendId},
              Math.max(current.playerNourishment.lastKaiUPulse, walletSourceLive.current.readActionKaiUPulse())) });
          // A canonical meal can finish before this device's next local save.
          // Recover its admitted fuel only for an existing, still-unconsumed
          // local portion; never restore a spent source member into inventory.
          setState(current => {
            if (current.playerNourishment?.ownerReceizId !== capturedActor || walletTradeIdentityRef.current.keyId !== keyId || walletTradeIdentityRef.current.ownerHandle !== ownerHandle) return current;
            return recoverWildsWalletSourceFoodV128(current, opened.replay.nourishment, capturedActor,
              walletSourceLive.current.readActionKaiUPulse(), value.package.members.filter(member => member.kind === "food").map(member => member.id)).state;
          });
          const recovery = recoverWildsWalletSourceFoodV128(walletSourceLive.current.state, opened.replay.nourishment, capturedActor,
            walletSourceLive.current.readActionKaiUPulse(), value.package.members.filter(member => member.kind === "food").map(member => member.id));
          if (recovery.pendingItemIds.length) throw Error("Your meal is saved. Give your body room, then refresh these contents to recover its full fuel.");
        }
      },
      restoreAccepted: async (_leg, source, runtime) => {
        const {admitWildzNativeBearerCrewCustody, retainWildzCrewCustodyMemory} = await import("../../lib/receiz/wildz-artifact-codec");
        const admitted = await admitWildzNativeBearerCrewCustody({database: runtime.database, sdk: runtime.sdk,
          applicationId: runtime.applicationId, keyId, ...source});
        currentIdentity();
        if (!sameWildzPlayerCoordinate(admitted.ownerHandle, capturedActor)) throw Error("The received creature belongs to another Explorer.");
        const {nativeTransferSteps, retainTransferredCard} = await import("../identity/wildz-transfer-memory");
        const step = nativeTransferSteps(admitted.crewCustody, [admitted.card]).get(admitted.card.id);
        if (!step) throw Error("The received creature needs its exact transfer proof.");
        await retainTransferredCard(runtime.database, admitted.card, step);
        currentIdentity();
        const before = walletSourceLive.current.state;
        const next = applyWildsInput(before, {type: "import-card", asset: admitted.card});
        const custody = mergeWildzCrewCustody(capturedActor, [walletSourceLive.current.crewCustody, admitted.crewCustody], next.inventory);
        await retainWildzCrewCustodyMemory(runtime.database, {keyId, actorId: capturedActor}, custody, next.inventory);
        currentIdentity();
        setReceivedCrewCustody({keyId, owner: capturedActor, token: custody!});
        const live = walletSourceLive.current;
        const base = live.state;
        const merged = before === base ? next : applyWildsInput(base, {type: "import-card", asset: admitted.card});
        // The next file in the same picker batch can start before React commits.
        walletSourceLive.current = {...live, state:merged, crewCustody:custody};
        setState(current => current === base ? merged : applyWildsInput(current, {type: "import-card", asset: admitted.card}));
      },
      onAcceptedOutgoing: async (leg, source, runtime, accepted) => {
        currentIdentity();
        if (leg.request.asset.kind !== "creature") throw Error("The exact creature stage is required.");
        const assetId = leg.request.asset.assetId;
        const {retainTransferredCard} = await import("../identity/wildz-transfer-memory");
        const {projection, derived} = accepted;
        if (projection.card.id !== assetId) throw Error("The received creature differs from the approved gift.");
        await retainTransferredCard(runtime.database, projection.card, {
          source: "native", object: derived.artifactId, from: leg.senderHandle, to: leg.recipientHandle,
          prior: projection.sourceHeadReference, head: accepted.headReference, count: derived.appendCount,
          predecessor: projection.sourceArtifactSha256, artifact: source.original.artifactSha256
        });
        currentIdentity();
        setState(current => applyWildsInput(current, {type: "transfer-card-out", assetId}));
      }
    });
  }, [walletReadIdentityKey, walletTradeOwnerHandle, ownerReceizId, readTradeConversations, sendBearerGift, sendResourceSource, walletObservationEpoch, walletIdentityKey]);
  walletAssetPortRuntimeRef.current = walletAssetPort?.openRuntime ?? null;
  useEffect(() => {
    const owner = walletTradeOwnerHandle, keyId = walletReadIdentityKey;
    if (!owner || !keyId || !sameWildzPlayerCoordinate(owner, ownerReceizId)) return;
    const threads = messenger.conversations.filter(thread => thread.messages.some(m =>
      m.context?.kind === "trade-bearer-accepted" && sameWildzPlayerCoordinate(m.recipientHandle, owner)));
    if (!threads.length) return;
    let active = true;
    void import("./wallet/wilds-wallet-gift-restore").then(({recoverDeliveredWildsGifts}) =>
      recoverDeliveredWildsGifts({
        database: walletObservationDatabase, owner, keyId,
        messages: threads.flatMap(thread => thread.messages),
        current: () => active && walletTradeIdentityRef.current.keyId === keyId
          && walletTradeIdentityRef.current.ownerHandle === owner
          && walletTradeIdentityRef.current.incarnation === (walletObservationEpoch ?? "legacy"),
        custody: () => walletSourceLive.current.crewCustody,
        card: id => walletSourceLive.current.state.inventory.find(card => card.id === id),
        release: card => setState(current => current.inventory.includes(card)
          ? applyWildsInput(current, {type: "transfer-card-out", assetId: card.id}) : current)
      })).catch(() => { /* Retry when private delivery resumes. */ });
    return () => { active = false; };
  }, [messenger.conversations, ownerReceizId, walletTradeOwnerHandle, walletReadIdentityKey, walletObservationEpoch]);
  const walletSourceStore = useMemo(() => {
    if (!walletAssetPort || !walletReadIdentityKey || !walletTradeOwnerHandle) return null;
    return createWildsWalletResourceProjectionStoreV128({actorId: walletIdentityKey, keyId: walletReadIdentityKey, ownerHandle: walletTradeOwnerHandle, incarnation: walletObservationEpoch ?? "legacy",
      currentIdentity: () => {
        const current = walletTradeIdentityRef.current;
        if (!current.keyId || !current.ownerHandle) throw Error("Unlock the same Explorer to reopen this source.");
        return {keyId: current.keyId, ownerHandle: current.ownerHandle, incarnation: current.incarnation};
      }, openRuntime: walletAssetPort.openRuntime});
  }, [walletAssetPort, walletReadIdentityKey, walletTradeOwnerHandle, walletObservationEpoch, walletIdentityKey]);
  walletSourceStoreRef.current = walletSourceStore;
  const walletSourceUse = useMemo(() => {
    if (!walletAssetPort || !walletReadIdentityKey || !walletTradeOwnerHandle) return null;
    return createWildsWalletResourceUsePortV128({keyId: walletReadIdentityKey, ownerHandle: walletTradeOwnerHandle,
      currentIdentity: () => {
        const current = walletTradeIdentityRef.current;
        if (!current.keyId || !current.ownerHandle) throw Error("Unlock the same Explorer to use this source.");
        return {keyId: current.keyId, ownerHandle: current.ownerHandle};
      }, openRuntime: walletAssetPort.openRuntime});
  }, [walletAssetPort, walletReadIdentityKey, walletTradeOwnerHandle]);
  useWildsWalletResourceRowsHydration(walletSourceStore, {keyId: walletReadIdentityKey ?? null, actorId: walletIdentityKey,
    owner: walletTradeOwnerHandle, incarnation: walletObservationEpoch ?? "legacy"}, walletSourceRows, setWalletSourceRows);

  const unpackWalletSourcePackage = useCallback(async (packageId: string) => {
    if (!walletAssetPort || !walletSourceStore) throw Error("Unlock the same Explorer to use this package.");
    const expectedIdentity = {...walletTradeIdentityRef.current};
    await markWalletObservationPending();
    const result = await walletAssetPort.unpackHeldPackage(packageId);
    if (result.status !== "accepted") throw Error(result.message ?? "Check the same package to finish unpacking its contents.");
    const rows = await walletSourceStore.listCached();
    const current = walletTradeIdentityRef.current;
    if (current.keyId !== expectedIdentity.keyId || current.ownerHandle !== expectedIdentity.ownerHandle) throw Error("The Explorer changed. Reopen the same package.");
    if (current.keyId && current.ownerHandle) setWalletSourceRows({actorId: walletIdentityKey, incarnation: walletObservationEpoch ?? "legacy", keyId: current.keyId, owner: current.ownerHandle, rows});
  }, [walletAssetPort, walletSourceStore, markWalletObservationPending, walletObservationEpoch, walletIdentityKey]);
  const ensureWalletTradeReady = useCallback(async () => {
    const expected = {...walletTradeIdentityRef.current};
    const {defaultIdentityRepository, connectWildzProofSession} = await import("@/lib/receiz/wildz-identity-adapter");
    const active = await defaultIdentityRepository.active();
    if (!active || active.localAuthority !== "verified" || active.keyId !== expected.keyId || active.actorId !== ownerReceizId) return false;
    const connected = await connectWildzProofSession(active, {forceRemote: true});
    const current = await defaultIdentityRepository.active();
    return current?.keyId === expected.keyId && connected.status === "connected" && connected.sessionKeyId === expected.keyId
      && walletTradeIdentityRef.current.keyId === expected.keyId && walletTradeIdentityRef.current.ownerHandle === expected.ownerHandle;
  }, [ownerReceizId]);
  const admitResourceCommand: typeof admitResourceSourceCommandRef.current = async (entry, beforeAdmit) => {
    const requestedEntry = entry;
    let command = entry.command;
    // A new instance has no prior clearance. Never drain another property's
    // salvage queue on the critical path of placing this draft.
    if (command.type === "creation.evolve" || command.type === "construction.component.adjust" ||
        command.type === "construction.component.work" || command.type === "construction.component.deposit")
      await clearanceBeforeConstructionRef.current?.();
    if (command.type === "creation.construct" || command.type === "creation.evolve" || command.type === "construction.component.deposit") {
      const held = (candidate: WildsWorldOutboxEntry) => usesHeldCreationMaterials(candidate,
        ownerReceizId, livingWorld.currentSource(), livingWorld.currentApplicationResourceSource(), walletSourceLocksRef.current);
      if (held(entry) && (!walletSourceStore || await walletSourceStore.releaseUnpreparedBuild(entry.actorId, held))) {
        if (walletSourceLive.current.ownerReceizId !== entry.actorId || (walletSourceStore && !held(entry)))
          throw Error("The Explorer or materials changed. Check your draft and try again.");
        return null;
      }
    }
    let memberIds = "lotIds" in command ? command.lotIds : "resources" in command ? command.resources.map(lot => lot.id)
      : "lotId" in command ? [command.lotId] : [];
    let selectedSourceIds: string[] = [];
    const sourceWorld = livingWorld.currentApplicationResourceSource();
    const sourceCreation = !memberIds.length && (command.type === "creation.construct" || command.type === "creation.evolve") && sourceWorld
      && command.context.sourceHead === creationWorldSourceHead(sourceWorld);
    const sourceOwnerAction = command.type === "creation.action" && Boolean(sourceWorld?.creations?.[command.actionRequest.instanceId]);
    if (!memberIds.length && !sourceCreation && !sourceOwnerAction) return null;
    if(command.type==="camp.torch.light" && usesHeldTorchTimber(entry,ownerReceizId,
      livingWorld.currentSource(),sourceWorld,walletSourceLocksRef.current))return null;
    if (!walletAssetPort || !walletSourceUse || !walletSourceStore) {
      throw Error("Unlock the same Explorer before using received materials.");
    }
    const expectedIdentity = {...walletTradeIdentityRef.current};
    const hasMaterial = memberIds.length > 0;
    if (hasMaterial) {
      entry = await walletSourceStore.prepareMaterial(entry);
      command = entry.command;
      memberIds = "lotIds" in command ? command.lotIds : "resources" in command ? command.resources.map(lot => lot.id) : "lotId" in command ? [command.lotId] : [];
      if (!memberIds.length) throw Error("The saved material command is invalid.");
    }
    const assertScope = async () => {
      const current = walletTradeIdentityRef.current;
      if (current.keyId !== expectedIdentity.keyId || current.ownerHandle !== expectedIdentity.ownerHandle || current.incarnation !== expectedIdentity.incarnation)
        throw Error("The Explorer changed. Reopen the same material action.");
      await walletSourceStore.assertCurrent();
    };
    const finalFence = async () => { await assertScope(); await beforeAdmit?.(entry); await assertScope(); };
    // Accepted-source recovery may make no publication callback. Its separate
    // read-only crew authorization must still precede local persistence/adoption.
    const localFence = async () => { await assertScope(); await beforeAdmit?.beforeApply?.(entry); await assertScope(); };
    await assertScope();
    await resourceGameplayCapture.flush();
    await assertScope();
    const sourceCommandFor = (candidate: typeof entry) => ({kind: "world" as const, command: candidate.command, kaiUPulse: candidate.command.kai!.uPulse,
      ...(candidate.card ? {card: candidate.card} : {}), ...("mandate" in candidate.command && candidate.command.mandate ? {groveMandate: candidate.command.mandate} : {})});
    if (memberIds.length) {
      const runtime = await walletAssetPort.openClearanceRuntime();
      const routeMaterial = async () => {
        await assertScope();
        const routing = await runtime.exchange.admitMaterialCommand({attemptId: `material-replay:${command.commandId}`, command: sourceCommandFor(entry)}, finalFence, assertScope);
        await assertScope();
        if (routing.kind === "rejected") {
          if (routing.commandId !== command.commandId) throw Error("The rejected material command differs from the saved action.");
          await walletSourceStore.finishMaterial(command.commandId);
        }
        return routing;
      };
      let routing = await routeMaterial();
      const requested = requestedEntry.command;
      const newBuild = (requested.type === 'creation.construct' || requested.type === 'creation.evolve') && requested.placementSourceHead !== undefined;
      if (routing.kind === "rejected" && newBuild && command.commandId !== requested.commandId) {
        entry = await walletSourceStore.prepareMaterial(requestedEntry);
        command = entry.command;
        if (command.commandId !== requested.commandId) throw Error("Another material action is being saved. Reopen Build and try again.");
        routing = await routeMaterial();
      }
      if (routing.kind === "rejected") throw Error("These materials or their plan changed. Reopen Build and choose a current action.");
      if (routing.kind === "ordinary") {
        if (routing.command.kind !== "world" || canonicalPortableCardJson(routing.command.command) !== canonicalPortableCardJson(command)) throw Error("The native material command differs from the saved action.");
        await assertScope();
        return {ordinary: true as const, entry: {...entry,...(routing.admittedSource ? {admittedSource:routing.admittedSource} : {})}, projection:routing.projection, events:routing.events, beforeAdmit: localFence, afterAdmit: async () => { await resourceGameplayCapture.flush(); await walletSourceStore.finishMaterial(command.commandId); }};
      }
      if (routing.kind !== "source" || !routing.memberIds.length) throw Error("The material source could not be qualified.");
      selectedSourceIds = routing.memberIds;
    }
    const request = {attemptId: `material-use:${command.commandId}`, memberIds: selectedSourceIds, command: sourceCommandFor(entry)};
    const observed = await walletSourceUse.observe(request);
    await assertScope();
    const recovered = observed ?? await walletSourceUse.recover(request, finalFence);
    await assertScope();
    if (!recovered && selectedSourceIds.some(id => walletSourceProjection.lockedMemberIds.has(id))) throw Error("These exact source materials are reserved, spent or held by another Explorer.");
    if (!recovered) await markWalletObservationPending();
    const admitted = recovered ?? await walletSourceUse.use(request, finalFence);
    await assertScope();
    if (!admitted) throw Error("The material source did not admit this action.");
    const row = currentWalletSourceRows.find(row => row.memberRefs.some(member => selectedSourceIds.includes(member.id)));
    if (row) {
      await walletSourceStore.reopen(row.packageId);
      const rows = await walletSourceStore.listCached();
      await assertScope();
      if (expectedIdentity.keyId && expectedIdentity.ownerHandle) setWalletSourceRows({actorId: walletIdentityKey, incarnation: walletObservationEpoch ?? "legacy", keyId: expectedIdentity.keyId, owner: expectedIdentity.ownerHandle, rows});
    }
    return {projection: admitted.projection, events: admitted.events, entry, beforeApply: localFence, ...(hasMaterial ? {afterAdmit: async () => { await resourceGameplayCapture.flush(); await walletSourceStore.finishMaterial(command.commandId); }} : {})};
  };
  admitResourceSourceCommandRef.current = (entry, beforeAdmit) => {
    const admit = () => admitResourceCommand(entry, beforeAdmit);
    if (!walletSourceStore || (entry.command.type !== "creation.construct" && entry.command.type !== "creation.evolve")) return admit();
    const expected = walletTradeIdentityRef.current;
    return withCreationSessionRecovery(admit, ensureWalletTradeReady, () => {
      const identity = walletTradeIdentityRef.current;
      return entry.actorId === walletSourceLive.current.ownerReceizId && identity.keyId === expected.keyId
        && identity.ownerHandle === expected.ownerHandle && identity.incarnation === expected.incarnation;
    });
  };
  const [marketListedCards, setMarketListedCards] = useState<{keyId:string;ownerHandle:string;ids:readonly string[]} | null>(null);
  const marketListedCardsRef = useRef(marketListedCards);
  marketListedCardsRef.current = marketListedCards;
  const currentMarketListedCardIds = marketListedCards && marketListedCards.keyId === walletReadIdentityKey && marketListedCards.ownerHandle === walletTradeOwnerHandle ? marketListedCards.ids : [];
  const growthWatch = useRef({owner:ownerReceizId, card:activeAsset});
  const waitingEvolution = useRef<PortableCardAsset | null>(null);
  const listedLeader = activeAsset?.status === "listed" || Boolean(activeAsset && currentMarketListedCardIds.includes(activeAsset.id));
  useEffect(() => {
    const previous = growthWatch.current;
    growthWatch.current = {owner:ownerReceizId,card:activeAsset};
    if (previous.owner !== ownerReceizId || !activeAsset || marketOnly || listedLeader) {
      waitingEvolution.current=null;
      return;
    }
    if (justEarnedEvolution(previous.card, activeAsset)) waitingEvolution.current=activeAsset;
    const earned=waitingEvolution.current;
    if (!hasLiveKai || !earned || !interactionEnabled || (exclusiveOwner!=="none" && exclusiveOwner!=="command")
      || state.encounter.phase!=="idle" || state.battle) return;
    waitingEvolution.current=null;
    setState(current=>{
      const target=current.inventory.find(card=>card.id===earned.id);
      if (!target || !isLivingCardAsset(target) || !isLivingCardAsset(earned)
        || target.manifest.formId!==earned.manifest.formId || target.status==="listed"
        || (target.proof.digest !== earned.proof.digest && !isLivingCardHistoryDescendant(earned,target))
        || current.transformation || current.lineageReveal || current.battle || current.encounter.phase!=="idle") return current;
      const pulse=readActionKaiUPulse();
      if(current.playerBreaths?.clockRooted && pulse<current.playerBreaths.lastKaiUPulse) return current;
      return applyWildsInput(current,{type:"evolve",assetId:earned.id,kaiUPulse:pulse,evolvedAt:kaiUPulseToISOString(pulse)});
    });
  },[hasLiveKai,activeAsset,ownerReceizId,listedLeader,marketOnly,interactionEnabled,exclusiveOwner,state.encounter.phase,state.battle,readActionKaiUPulse]);

  const genericWalletAssetPort = useMemo(() => walletAssetPort ? {
    ...walletAssetPort,
    prepareSource: async (leg: Parameters<typeof walletAssetPort.prepareSource>[0]) => {
      const asset = leg.request.asset;
      const listed = marketListedCardsRef.current;
      if (asset.kind === "creature" && (walletSourceLive.current.state.inventory.find(card => card.id === asset.assetId)?.status === "listed"
        || listed && listed.keyId === walletTradeIdentityRef.current.keyId && listed.ownerHandle === walletTradeIdentityRef.current.ownerHandle && listed.ids.includes(asset.assetId)))
        throw Error("Cancel this creature's market listing before offering it in Wallet.");
      return walletAssetPort.prepareSource(leg);
    }
  } : null, [walletAssetPort]);
  const marketReadSelectionsRef = useRef<() => readonly WildsWalletAssetSendSelection[]>(() => []);
  const marketActiveRef = useRef(true);
  const lazyMarket = useMemo(() => {
    const keyId = walletReadIdentityKey, ownerHandle = walletTradeOwnerHandle;
    if (!keyId || !ownerHandle || !walletAssetPort) return null;
    const currentIdentity = () => {
      const identity = walletTradeIdentityRef.current;
      if (!marketActiveRef.current || identity.keyId !== keyId || identity.ownerHandle !== ownerHandle) throw Error("The Explorer changed. Reopen Market.");
      return {keyId, ownerHandle};
    };
    return createLazyWildzMarketServiceV128({binding: {keyId, ownerHandle}, currentBinding: currentIdentity, open: async () => {
      const [{createWildzMarketServiceV128}, {openWildzMarketSourceBrowserV128}, {createWildzMarketPublicReadSourceV128}, {openWildzMarketPublicationBrowserV128,selectWildzMarketAdvertisementV128}, {createWildzMarketFundingBrowserV128}, {withWildzMarketCommunity,readWildzMarketCollection,browseWildzMarketCollection}, {readWildzMarketCard}, {createWildzMarketValueBrowserPortV129}] = await Promise.all([
        import("../market/wildz-market-service-v128"), import("../../lib/receiz/wildz-market-source-browser-v128"), import("../../lib/receiz/wildz-market-public-read-v128"), import("../../lib/receiz/wildz-market-publication-browser-v128"), import("../market/wildz-market-funding-browser-v128"), import("../market/wildz-market-community-service"), import("../market/wildz-market-card-preparation"), import("../market/wildz-market-value-browser-v129")
      ]);
      currentIdentity();
      const qualifySelection = (asset: WildsWalletAssetSendRequest["asset"], options?: {allowPrompt?: boolean; previousSummary?: string}) => walletAssetPort.qualifyListing(asset,
        resolveHeldSelection(marketReadSelectionsRef.current(),asset,options?.previousSummary)?.label, options);
      const readSource = createWildzMarketPublicReadSourceV128();
      const base = createWildzMarketServiceV128({keyId, ownerHandle, currentIdentity,
        readSelections: () => marketReadSelectionsRef.current(), qualifySelection,
        funding:createWildzMarketFundingBrowserV128({keyId,ownerHandle,currentIdentity}),
        activatePublicListings:true,
        openReadSource: async () => readSource,
        publication:{open:async()=>openWildzMarketPublicationBrowserV128({keyId,ownerHandle,currentIdentity}),
          selection:async asset=>{currentIdentity();return selectWildzMarketAdvertisementV128(asset,marketReadSelectionsRef.current(),ownerHandle);}},
        openSource: async ({verifyTransition}) => openWildzMarketSourceBrowserV128({resourceRuntime: await walletAssetPort.openRuntime(),
          qualifySelection: async selection => walletAssetPort.qualifyListing(selection.asset, selection.summary), verifyTransition}),
        staged: {assetPort: walletAssetPort, readConversations: readTradeConversations, publish: sendStagedTrade,
          sendWalletAsset: async () => ({status: "failed", message: "Review the exact native asset in Market."}), ensureReady: ensureWalletTradeReady, observeSubmission: markWalletObservationPending}
      });
      const community:WildzMarketServiceV128=withWildzMarketCommunity(base,{currentIdentity,readCollection:(paint,signal)=>paint&&!signal?browseWildzMarketCollection():readWildzMarketCollection(fetch,signal),readOwnCards:()=>{currentIdentity();return walletSourceLive.current.state.inventory;},readConversations:readTradeConversations,subscribeConversations:subscribeTradeConversations,publish:sendMarketOffer,
        value:createWildzMarketValueBrowserPortV129({current:()=>{currentIdentity();},
          card:async assetId=>{
            const selected=community.snapshot().collection?.find(card=>card.assetId===assetId);
            if(!selected)return null;
            const card=await readWildzMarketCard(selected);currentIdentity();return card;
          }})});
      return community;
    }});
  }, [walletReadIdentityKey, walletTradeOwnerHandle, walletAssetPort, readTradeConversations, subscribeTradeConversations, sendStagedTrade, sendMarketOffer, ensureWalletTradeReady, markWalletObservationPending]);
  useEffect(() => {
    marketActiveRef.current = true;
    onMarketServiceChange?.(lazyMarket?.service ?? null);
    if (!lazyMarket) return;
    const unsubscribe = lazyMarket.service.subscribe(snapshot => {
      const binding = lazyMarket.service.binding;
      const ids = snapshot.listings.flatMap(listing => listing.asset.kind === "creature" && listing.sellerHandle === binding.ownerHandle
        && (listing.status === "active" || listing.status === "reserved") ? [listing.asset.assetId] : []).sort();
      const next = {...binding, ids};
      marketListedCardsRef.current = next;
      setMarketListedCards(previous => previous?.keyId === next.keyId && previous.ownerHandle === next.ownerHandle
        && previous.ids.join("\n") === ids.join("\n") ? previous : next);
    });
    return () => { marketActiveRef.current = false; unsubscribe(); onMarketServiceChange?.(null); };
  }, [lazyMarket, onMarketServiceChange]);
  useEffect(() => {
    // The HUD opens synchronously. Give a busy world a bounded idle
    // window for preparing the same images and service the sheet uses.
    if (marketOnly || !worldVisible) return;
    let cancelled=false;
    let warmed = false;
    const warm=()=>{
      if (cancelled || warmed || document.hidden) return;
      warmed = true;
      warmWildsResourceRegion(committedPlayerPose.current);
      warmMarketHeader();
      if (lazyMarket) void import('../market/wildz-market-warmup').then(({getWildzMarketWarmup}) => {
        if (!cancelled) return getWildzMarketWarmup(lazyMarket.service).prepareFirst();
      }).catch(() => { /* Opening Market can retry the same read. */ });
    };
    const idle=typeof window.requestIdleCallback==="function";
    let job:number|undefined;
    const schedule=()=>{
      if(warmed || document.hidden || job!==undefined)return;
      const run=()=>{job=undefined;warm();};
      job=idle?window.requestIdleCallback(run,{timeout:600}):window.setTimeout(run,80);
    };
    document.addEventListener("visibilitychange", schedule);
    schedule();
    return ()=>{
      cancelled=true;
      document.removeEventListener("visibilitychange",schedule);
      if(job===undefined)return;
      if(idle)window.cancelIdleCallback(job);else window.clearTimeout(job);
    };
  }, [lazyMarket, worldVisible, marketOnly]);
  const cardListAttemptsRef = useRef(new Map<string, string>());
  const listMarketCreature = useCallback(async (card: PortableCardAsset, priceCents: number) => {
    if (!lazyMarket || !Number.isSafeInteger(priceCents) || priceCents < 1) throw Error("Unlock your Explorer and enter an exact USD price.");
    const snapshot = await lazyMarket.service.read();
    const pending = snapshot.pendingListings?.find(attempt => attempt.asset.kind === "creature" && attempt.asset.assetId === card.id);
    if (pending && pending.priceUsdCents !== String(priceCents)) throw Error("This creature has a saved listing at another price. Check that same listing in Market first.");
    const active = snapshot.listings.find(listing => listing.sellerHandle === lazyMarket.service.binding.ownerHandle
      && listing.asset.kind === "creature" && listing.asset.assetId === card.id && (listing.status === "active" || listing.status === "reserved"));
    if (active) {
      if (active.priceUsdCents !== String(priceCents)) throw Error("This creature is already listed at another price. Cancel that listing in Market first.");
      return {...card, synchronizedAt: new Date().toISOString()};
    }
    const key = JSON.stringify([lazyMarket.service.binding, card.id, priceCents]);
    const attemptId = pending?.attemptId ?? cardListAttemptsRef.current.get(key) ?? `card-list:${crypto.randomUUID()}`;
    cardListAttemptsRef.current.set(key, attemptId);
    const result = await lazyMarket.service.list({asset: {kind: "creature", assetId: card.id}, priceUsdCents: String(priceCents),
      attemptId});
    if (result.status !== "listed") throw Error(result.message);
    cardListAttemptsRef.current.delete(key);
    return {...card, synchronizedAt: new Date().toISOString()};
  }, [lazyMarket]);
  const stagedWalletTrade = useWildsWalletStagedTrade({
    ...walletTradeIdentityRef.current,
    currentIdentity: () => walletTradeIdentityRef.current,
    sendWalletAsset: async () => ({status: "failed", message: "Review the exact asset source in Wallet."}),
    assetPort: genericWalletAssetPort ?? {
      prepareSource: async () => { throw Error("Unlock your verified Explorer before sending an asset."); },
      sendSource: async () => ({status: "pending", message: "Unlock your Explorer to continue the saved offer."}),
      observeSource: async () => ({status: "pending", message: "Unlock your Explorer to check the saved offer."}),
      verifyAccepted: async () => { throw Error("Unlock your Explorer to verify this receipt."); }
    },
    readConversations: readTradeConversations,
    publish: sendStagedTrade,
    ensureReady: ensureWalletTradeReady,
    observeSubmission: markWalletObservationPending
  });
  const {approve: approveWalletAgreement, receive: receiveWalletNotice} = stagedWalletTrade;
  const sendWalletAsset = useCallback(async (request: WildsWalletAssetSendRequest) => {
    const owner = walletTradeIdentityRef.current.ownerHandle;
    if (!owner) return {status: "failed" as const, message: "Unlock your Explorer before sending an asset."};
    try {
      const result = await approveWalletAgreement(createWildsWalletGiftAgreement(owner, request));
      return {status: result.status === "completed" || result.status === "awaiting-peer" || result.status === "awaiting-acceptance" ? "sent" as const : result.status === "failed" ? "failed" as const : "pending" as const,
        message: result.status === "awaiting-peer" ? "Gift request sent. The recipient can review and accept it in Wallet." : result.message};
    } catch (cause) { return {status: "pending" as const, message: cause instanceof Error ? cause.message : "Check the same saved gift before trying again."}; }
  }, [approveWalletAgreement]);
  const stagedWalletInbox = useMemo(() => walletTradeOwnerHandle
    ? projectWildsWalletStagedTradeInbox(messenger.conversations, walletTradeOwnerHandle) : [],
  [messenger.conversations, walletTradeOwnerHandle]);
  // Both Vault surfaces use the same live Wallet and its private, verified
  // acceptance path. Never open a second wallet for a file picker.
  const {incomingAssets, acceptIncomingAsset} = stagedWalletTrade;
  useLayoutEffect(() => {
    if (!uploadedGiftRef || !walletTradeOwnerHandle ||
      (!incomingAssets.length && !stagedWalletInbox.some(item => item.giftSource))) return;
    const identity = walletTradeIdentityRef.current;
    const handler: NonNullable<typeof uploadedGiftRef.current> = async (inspection,stillCurrent) => {
      const {openUploadedCreatureGift} = await import("./wallet/wilds-uploaded-creature-gift");
      return openUploadedCreatureGift({
        inspection, owner:walletTradeOwnerHandle, inbox:stagedWalletInbox, incoming:incomingAssets,
        current:()=>stillCurrent() && identity.keyId === walletTradeIdentityRef.current.keyId &&
          identity.incarnation === walletTradeIdentityRef.current.incarnation &&
          identity.ownerHandle === walletTradeIdentityRef.current.ownerHandle,
        confirm:message=>window.confirm(message), approve:approveWalletAgreement, accept:acceptIncomingAsset
      });
    };
    uploadedGiftRef.current = handler;
    return () => { if (uploadedGiftRef.current === handler) uploadedGiftRef.current = null; };
  }, [uploadedGiftRef, walletTradeOwnerHandle, walletReadIdentityKey, walletObservationEpoch,
    incomingAssets, stagedWalletInbox, approveWalletAgreement, acceptIncomingAsset]);
  const receivedWalletNotices = useRef<{owner: string | null; keyId: string | undefined; ids: Set<string>}>({owner: null, keyId: undefined, ids: new Set()});
  useEffect(() => {
    const identity = walletTradeIdentityRef.current;
    if (receivedWalletNotices.current.owner !== identity.ownerHandle || receivedWalletNotices.current.keyId !== identity.keyId)
      receivedWalletNotices.current = {owner: identity.ownerHandle, keyId: identity.keyId, ids: new Set()};
    if (!identity.ownerHandle || !identity.keyId) return;
    for (const message of messenger.conversations.flatMap(conversation => conversation.messages)) {
      if (message.deletedAt || message.editedAt || !message.context?.kind.startsWith("trade-")
        || message.context.kind === "trade-package" || !sameWildzPlayerCoordinate(message.recipientHandle, identity.ownerHandle)
        || sameWildzPlayerCoordinate(message.senderHandle, identity.ownerHandle) || receivedWalletNotices.current.ids.has(message.id)) continue;
      receivedWalletNotices.current.ids.add(message.id);
      if (receivedWalletNotices.current.ids.size > 256) receivedWalletNotices.current.ids.delete(receivedWalletNotices.current.ids.values().next().value!);
      void receiveWalletNotice(message.context, message.senderHandle).catch(() => undefined);
      if (lazyMarket?.opened()) void lazyMarket.service.receive(message.context, message.senderHandle).catch(() => undefined);
    }
  }, [messenger.conversations, receiveWalletNotice, lazyMarket]);
  const pendingNativeFoodFuel = useMemo(() => livingWorld.snapshot
    ? hasRecoverableWildsNativeFood({ playerNourishment: state.playerNourishment }, livingWorld.snapshot, ownerReceizId) : false,
  [state.playerNourishment, livingWorld.snapshot, ownerReceizId]);
  useEffect(() => {
    const world = livingWorld.snapshot;
    if (!hasLiveKai || !pendingNativeFoodFuel || !world || !['receiz_live', 'kai_live'].includes(livingWorld.mode)) return;
    setState(current => recoverWildsNativeFoodFuel(current, world, ownerReceizId, readActionKaiUPulse()));
  }, [hasLiveKai, pendingNativeFoodFuel, livingWorld.snapshot, livingWorld.mode, state.playerBreaths, ownerReceizId, readActionKaiUPulse]);
  useEffect(() => {
    if (!livingWorld.snapshot) return;
    const ownedWorldAdditions = projectWildsOwnedWorldAdditions(livingWorld.snapshot, ownerReceizId);
    setState((current) => sameWildsOwnedWorldAdditions(current.ownedWorldAdditions, ownedWorldAdditions)
      ? current
      : { ...current, ownedWorldAdditions });
  }, [livingWorld.snapshot, ownerReceizId]);
  const [activeWorkSource, setActiveWorkSource] = useState<WildsActiveWorkSource | null>(null);
  const harvestPendingRef = useRef(false);
  useEffect(() => {
    if (!activeWorkSource) return;
    const startedAt = activeWorkSource.startedAtMs;
    // The deadline starts with the gesture, even if durable admission is still waiting.
    const deadline = window.setTimeout(() => {
      setActiveWorkSource(current => current?.startedAtMs === startedAt ? null : current);
      if (activeWorkSource.settledAtMs === null) showWorldFeedback("Your companion has finished working. Checking the saved harvest before updating your Satchel…");
    }, Math.max(0, startedAt + 8000 - performance.now()));
    return () => window.clearTimeout(deadline);
  }, [activeWorkSource, showWorldFeedback]);
  useEffect(() => {
    setActiveWorkSource(current => current?.assetId && current.assetId !== state.selectedAssetId ? null : current);
  }, [state.selectedAssetId]);
  const stewardPhiAwards = useMemo(() => Object.values(livingWorld.snapshot?.stewardPhiAwards ?? {})
    .filter((award) => sameWildzPlayerCoordinate(award.ownerReceizId, ownerReceizId))
    .sort((left, right) => right.awardId.localeCompare(left.awardId)), [livingWorld.snapshot?.stewardPhiAwards, ownerReceizId]);
  const stewardAwardIdsRef = useRef<Set<string> | null>(null);
  const refreshWalletAfterStewardSettlement = walletController.refresh;
  useEffect(() => {
    const nextIds = new Set(stewardPhiAwards.map((award) => award.awardId));
    const priorIds = stewardAwardIdsRef.current;
    stewardAwardIdsRef.current = nextIds;
    if (!priorIds || !stewardPhiAwards.some((award) => !priorIds.has(award.awardId))) return;
    void refreshWalletAfterStewardSettlement({ replace: true });
  }, [refreshWalletAfterStewardSettlement, stewardPhiAwards]);
  const selectWorldGeometry = useMemo(createWildsWorldGeometrySelector, []);
  const heldGeometry = useMemo(() => selectWorldGeometry(livingWorld.snapshot), [selectWorldGeometry, livingWorld.snapshot]);
  const worldGeometry = useMemo(() => geometryInFrame(heldGeometry,state.player.origin),[heldGeometry,state.player.origin]);
  const sites = worldGeometry?.sites;
  const bosses = worldGeometry?.bosses;
  const structures = worldGeometry?.structures;
  const constructionComponents = worldGeometry?.constructionComponents;
  const constructionMaterialContributions = worldGeometry?.constructionMaterialContributions;
  const constructionWorkContributions = worldGeometry?.constructionWorkContributions;
  const livingScenery = useMemo(
    () => sites && bosses && structures && constructionComponents && constructionMaterialContributions && constructionWorkContributions
      ? projectWildsRenderedLivingObstacles({ sites, bosses, structures, constructionComponents, constructionMaterialContributions, constructionWorkContributions }, state.player.origin) : [],
    [sites, bosses, structures, constructionComponents, constructionMaterialContributions, constructionWorkContributions, state.player.origin]
  );
  const livingStructureSupports = useMemo(
    () => structures ? projectWildsStructureSupports({ structures, constructionComponents, constructionMaterialContributions, constructionWorkContributions }, state.siteSpace.spaceId, state.player.origin) : [],
    [structures, constructionComponents, constructionMaterialContributions, constructionWorkContributions, state.siteSpace.spaceId, state.player.origin]
  );
  const terrainOrigin = state.player.origin;
  const [terrainView,setTerrainView] = useState<{origin: typeof terrainOrigin; pads: readonly WildsConstructionTerrainPad[]}>(
    () => ({origin:undefined, pads:[]})
  );
  const constructionTerrainPads = useMemo(() => terrainPadsInFrame(terrainView.pads, terrainView.origin, terrainOrigin),
    [terrainView, terrainOrigin]);
  const constructionTerrainTrigger=useMemo(()=>wildsConstructionTerrainSourceTrigger(livingWorld.snapshot),[livingWorld.snapshot]);
  const constructionTerrainSourceRef=useRef(livingWorld.snapshot);
  constructionTerrainSourceRef.current=livingWorld.snapshot;
  useEffect(()=>{
    let current=true;
    const world=constructionTerrainSourceRef.current;
    const publish = (pads: readonly WildsConstructionTerrainPad[]) => {
      if (!current) return;
      setTerrainView(previous => sameOrigin(previous.origin,terrainOrigin) && sameProofContents(previous.pads,pads)
        ? previous : {origin:terrainOrigin,pads});
    };
    if (!world || !hasConstructionTerrainInputs(world)) { publish([]); return; }
    void projectWildsConstructionTerrainAsync(world,terrainOrigin).then(publish).catch(error=>{
      if(!current)return;
      // The worker is an execution location only. If it is unavailable, project
      // the same admitted source through the existing deterministic projector.
      try { publish(projectWildsConstructionTerrain(world,terrainOrigin)); }
      catch { console.error('Wilds construction terrain projection failed',error); }
    });
    return()=>{current=false;};
  },[constructionTerrainTrigger,terrainOrigin]);
  const siteRegion = wildsDiscoverySiteRegionForPosition(state.player);
  const sitePhysical = useMemo(
    () => composeWildsConstructionTerrain(composeWildsInteriorConstruction(composeWildsBurrowPhysical(appendWildsDiscoveryVisualSolids(admitWildsDiscoveryPhysicalNeighborhood(siteRegion.x, siteRegion.z,state.player.origin)),worldGeometry?.burrows),worldGeometry,state.player.origin),constructionTerrainPads),
    [siteRegion.x, siteRegion.z, worldGeometry,constructionTerrainPads,state.player.origin]
  );
  const siteRuntime = useMemo(() => prepareWildsSiteRuntime(sitePhysical), [sitePhysical]);
  const kaiMoment = useMemo(() => resolveWildsRuntimeKaiMoment({
    uPulse: kaiUPulse || localUPulse,
    mode: hasLiveKai ? livingWorld.mode : "local",
    cursor: livingWorld.snapshot?.cursor ?? null
  }), [kaiUPulse, localUPulse, hasLiveKai, livingWorld.mode, livingWorld.snapshot?.cursor]);
  const saga = useMemo(() => projectWildsSaga({
    moment: kaiMoment,
    framework: wildsSagaFramework(),
    memories: livingWorld.snapshot?.story.memories ?? []
  }), [kaiMoment, livingWorld.snapshot?.story.memories]);
  const sagaPlayer = livingWorld.snapshot?.players[ownerReceizId] ?? null;
  const sagaTrainers = useMemo(() => projectResidentTrainers(
    saga, sagaPlayer?.trainerLevel ?? state.level, livingWorld.snapshot?.trainers
  ), [saga, sagaPlayer?.trainerLevel, state.level, livingWorld.snapshot?.trainers]);
  const stations = useMemo(() => trainerStations(sagaTrainers, state.siteSpace.spaceId, terrainOrigin),
    [sagaTrainers, state.siteSpace.spaceId, terrainOrigin]);
  const trainerCover = useMemo(createTrainerCover, []);
  const livingPhysicalObstacles = useMemo(() => trainerCover(siteRuntime, livingScenery, stations),
    [trainerCover, siteRuntime, livingScenery, stations]);
  const vision=useMemo(()=>{
    if(!missionOpen)return null;
    let entry;
    for(let i=(state.actionHistory?.length??0)-1;i>=0;i--){
      const row=state.actionHistory[i];
      if(row.title==="Astral vision" && row.id.startsWith("dream:")){entry=row;break;}
    }
    if(!entry)return null;
    const seed=dreamSeed(entry.id), [title,prompt]=dreamIdeas[seed%dreamIdeas.length];
    const site=state.siteSpace.spaceId==="wildz.space.outer.v1"
      ? dreamTrail(siteRuntime.sites,state.explorationAtlas.siteKeys,state.player,activeTraversalCapabilities,seed):null;
    return {title,prompt,site};
  },[missionOpen,state.actionHistory,state.siteSpace.spaceId,siteRuntime.sites,state.explorationAtlas.siteKeys,state.player,activeTraversalCapabilities]);
  const activeShowcase = state.siteSpace.spaceId === 'wildz.space.outer.v1' ? sitePhysical.buildingShowcases?.find(building =>
    Math.abs(state.player.x - building.origin.x) <= building.clearance.halfExtents.x - .45
    && Math.abs(state.player.z - building.origin.z) <= building.clearance.halfExtents.z + .55
    && Math.abs(state.siteSpace.position.y - building.origin.y) <= 2.05) : undefined;
  const plans = activeShowcase?.plans;
  const plansInReach = plans && Math.hypot(state.player.x - plans.x, state.player.z - plans.z) <= 1.4
    && Math.abs(state.siteSpace.position.y - plans.y) <= 1.12;
  const playerStructureSupport = useMemo(() => {
    const manual=wildsStructureSupportAt(state.player,livingStructureSupports,0,state.siteSpace.position.y);
    const created=creationNavigation?creationFloorSupportAt(creationNavigation,state.siteSpace.spaceId,state.siteSpace.position):null;
    return created&&(!manual||created.deckY>manual.deckY)?created:manual;
  },[creationNavigation,livingStructureSupports,state.player,state.siteSpace]);
  const [aerialMode, setAerialMode] = useState<WildsAerialMode>("ground");
  const aquaticPresentation = useMemo(() => {
    const x = state.player.x, z = state.player.z;
    const spaceId = state.siteSpace.spaceId;
    const outside = spaceId === 'wildz.space.outer.v1';
    const localWater = writeWildsSiteRuntimeCamera({ floorY: 0, ceilingY: Infinity, flooded: false, waterSurfaceY: NaN },
      siteRuntime, spaceId, x, state.siteSpace.position.y, z);
    return projectWildsAquaticPresentationAtPosition({ x, z, canSwim, airborne: aerialMode !== 'ground',
      interiorFloorY: outside ? undefined : localWater.floorY,
      groundElevation: outside ? wildsSiteRuntimeGroundY(siteRuntime, spaceId, x, z, NaN) : null,
      supportElevation: playerStructureSupport?.deckY ?? null,
      siteWater: wildsSiteRuntimeCameraIsFlooded(localWater) ? localWater : undefined });
  }, [aerialMode, canSwim, playerStructureSupport?.deckY, siteRuntime, state.player.x, state.player.z,
    state.siteSpace.spaceId, state.siteSpace.position.y]);
  const [initialAerialState] = useState(() => createGroundedWildsAerialState(
    state.player,
    aquaticPresentation.terrainElevation
  ));
  const aerialStateRef = useRef<WildsAerialTraversalState>(initialAerialState);
  const verticalTraversalRef = useRef<WildsVerticalTraversalState>(useMemo(createWildsVerticalTraversalState, []));
  const ledgeGeometryCache = useRef<{ runtime: typeof siteRuntime; navigation: typeof creationNavigation; supports: typeof livingStructureSupports;
    space: string; x: number; y: number; z: number; heading: number; edges: ReturnType<typeof projectWildsGeometricLedges> } | null>(null);
  const ledgeGripSource = useRef<{ runtime: typeof siteRuntime; navigation: typeof creationNavigation; supports: typeof livingStructureSupports } | null>(null);
  const [ledgeStage, setLedgeStage] = useState<'hang' | 'mantle' | null>(null);
  const ledgeNearby = useMemo(() => (siteRuntime.physical.climbLedges ?? []).some(edge => edge.spaceId === state.siteSpace.spaceId
    && Math.abs(state.siteSpace.position.y - edge.y) < 2.5 && Math.hypot(state.player.x - edge.x, state.player.z - edge.z) < 3.1),
  [siteRuntime, state.player, state.siteSpace]);
  const [crouched, setCrouched] = useState(false);
  const [presenceMotion] = useState(createWildsPresenceMotion);
  const quietStance = crouched && aerialMode === "ground" && aquaticPresentation.mode !== "swim";
  const setPlayerStance = useCallback((lowered: boolean) => {
    presenceMotion.crouched = lowered;
    setCrouched(lowered);
  }, [presenceMotion]);
  const playerHeadroomIsClear = campaignHooks.useHeadroomQuery(state.siteSpace.spaceId, siteRuntime, creationNavigation, livingPhysicalObstacles);
  const stanceLocation = useRef<{ query: typeof playerHeadroomIsClear; point: typeof state.siteSpace.position } | null>(null);
  useLayoutEffect(() => {
    const point = state.siteSpace.position;
    const previous = stanceLocation.current;
    stanceLocation.current = { query: playerHeadroomIsClear, point };
    const relocated = !previous || previous.query !== playerHeadroomIsClear
      || Math.abs(previous.point.x - point.x) > 2 || Math.abs(previous.point.z - point.z) > 2 || Math.abs(previous.point.y - point.y) > 2;
    if (!relocated || presenceMotion.crouched || aerialMode !== "ground" || aquaticPresentation.mode === "swim") return;
    if (!playerHeadroomIsClear(point, WILDS_PLAYER_BODY_HEIGHT) && playerHeadroomIsClear(point, WILDS_PLAYER_CROUCHED_HEIGHT)) setPlayerStance(true);
  }, [aerialMode, aquaticPresentation.mode, playerHeadroomIsClear, presenceMotion, setPlayerStance, state.siteSpace.position]);
  const handActionsRef = useRef(useMemo(createWildsHandActionState, []));
  const plantPlacement = useMemo(createWildsNourishmentPlantPlacement, []);
  const foodApproach = useRef<{
    plant: WildsNourishmentPlantProjection; owner: string; head: string; hand: WildsPlayerHand;
    pick: NonNullable<ReturnType<typeof projectWildsNourishmentPick>>; next: number; deadline: number;
    action?: NonNullable<ReturnType<typeof createWildsHandActionState>[WildsPlayerHand]>;
  } | null>(null);
  const foodGrip = useRef<{ sourceId: string; cropDay: number; slot: number; at: number;
    action: NonNullable<ReturnType<typeof createWildsHandActionState>[WildsPlayerHand]>; pickup: { tone: string; size: number } } | null>(null);
  const equipmentControlsRef=useRef(useMemo(createWildsEquipmentControlState, []));
  const equipmentGestureGeneration=useRef(0);
  const currentGatherActions=useRef<{food:(plant:WildsNourishmentPlantProjection,hand?:WildsPlayerHand)=>void;material:(source:WildsResourceSource)=>Promise<void>;livestock:(animal:WildsOwnedLivestockProjection)=>void}|null>(null);
  const [groundRunning, setGroundRunning] = useState(movementMode === "run");
  const lastGroundMovement = useRef<{input: WildsJumpMovement; at: number} | null>(null);
  const jumpTravelRef = useRef<WildsJumpTravel | null>(null);
  const currentRide=useRef<{movement:WildsJumpTravel; remaining:number; assetId:string}|null>(null);
  const slideTravel = useRef<{ movement: WildsJumpTravel; remaining: number; spaceId: string } | null>(null);
  const jumpTravelDispatching = useRef(false);
  const [equipmentHand,setEquipmentHand]=useState<WildsPlayerHand>('right');
  useEffect(()=>setEquipmentHand(readWildsEquipmentHand(ownerReceizId)),[ownerReceizId]);
  const pendingCreationHand=useRef<{operationId:string;ownerId:string;awaitingReceipt?:boolean}|null>(null);
  const heldCreationEquipment=useMemo(()=>{
    const instance=Object.values(creationPhysical.instances).find(instance=>currentCreationEquipment(instance,ownerReceizId));
    const node=instance&&currentCreationEquipment(instance,ownerReceizId);
    const definition=instance&&creationPhysical.definitions[instance.definitionDigest];
    return instance&&node&&definition?{instance,definition,nodeId:node.nodeId,hand:equipmentHand}:undefined;
  },[creationPhysical,equipmentHand,ownerReceizId]);
  const equipmentControls=useMemo<WildsEquipmentControls|undefined>(()=>{
    const node=heldCreationEquipment?.instance.nodeStates[heldCreationEquipment.nodeId];
    if(node?.kind!=='equipment')return undefined;const profile=creationEquipmentProfile(node.actionProfileId);
    return profile?{id:heldCreationEquipment!.instance.instanceId,toolMode:profile.mode==='axe'||profile.mode==='pickaxe'||profile.mode==='hoe'?profile.mode:undefined,mode:profile.mode==='bow'?'bow':profile.mode==='rifle'?'rifle':profile.kind==='tool'?'tool':'melee',hand:equipmentHand,label:profile.label??(profile.kind==='tool'?'Tool':'Weapon'),durability:node.durability,capacity:node.capacity}:undefined;
  },[heldCreationEquipment,equipmentHand]);
  useEffect(() => {
    handActionsRef.current.left=null;handActionsRef.current.right=null;handActionsRef.current.motion=undefined;handActionsRef.current.recoil=undefined;clearWildsEquipmentControlState(equipmentControlsRef.current);
    jumpTravelRef.current = null;
    slideTravel.current = null;
    currentRide.current=null;
    setActiveWorldCapability(family=>family==="current"?null:family);
    presenceMotion.slide = 0;
    lastGroundMovement.current = null;
    const vertical=verticalTraversalRef.current;
    if(vertical.jumpVelocity!==undefined){const floor=vertical.worldY-vertical.offset;resetWildsVerticalTraversalState(vertical);vertical.worldY=floor;}
  },[gestureCancelSignal, ownerReceizId, presenceMotion]);
  const verticalIntentRef = useRef<WildsVerticalTraversalIntent>(0);
  const horizontalAllowedRef = useRef(true);
  const worldInputDispatcherRef = useRef<((input: WildsInput, immediate?: boolean) => void) | null>(null);
  const [aerialEnergy, setAerialEnergy] = useState(100);
  const [verticalReadout, setTraversalReadout] = useState({ layer: "ground" as WildsVerticalTraversalState["layer"], value: 0, safeMin: 0, safeMax: 0, blockerId: null as string | null });
  const publishVerticalReadout = useCallback((layer: WildsVerticalTraversalState["layer"], value: number, safeMin: number, safeMax: number, blockerId: string | null) => {
    setTraversalReadout({ layer, value, safeMin, safeMax, blockerId });
  }, []);
  const resetTransientTraversal = useCallback((position: PlayState["player"], elevation: number) => {
    aerialStateRef.current = createGroundedWildsAerialState(position, elevation);
    resetWildsVerticalTraversalState(verticalTraversalRef.current);
    verticalIntentRef.current = 0;
    horizontalAllowedRef.current = true;
    setAerialMode("ground");
    setLedgeStage(null);
    setAerialEnergy(100);
    setTraversalReadout({ layer: "ground", value: 0, safeMin: 0, safeMax: 0, blockerId: null });
  }, []);
  const monuments=useMemo(()=>projectWildsMonuments(siteRuntime.sites),[siteRuntime]);
  const nearbyMonument=useMemo(()=>state.siteSpace.spaceId==='wildz.space.outer.v1'?monuments.find(monument=>
    Math.hypot(monument.position.x-state.player.x,monument.position.z-state.player.z)<=WILDS_MONUMENT_INTERACTION_RADIUS
    &&Math.abs(monument.position.y-state.siteSpace.position.y)<2):null,[monuments,state.player,state.siteSpace]);
  // The edge source already carries both its durable local builds and admitted
  // application resource successors. The latter still spend through their own rail.
  const currentCreationWorldSource = livingWorld.currentSource;
  const atlasWorldReader = useRef(currentCreationWorldSource);
  atlasWorldReader.current = currentCreationWorldSource;
  const readAtlasWorldSource = useCallback(() => atlasWorldReader.current(), []);
  const creationWorldSnapshot=livingWorld.snapshot;
  const liveCreationContext = useMemo(() => {
    // World refreshes must not hash a full checkpoint or rebuild compiler
    // solids while the player is exploring with the builder closed.
    void creationWorldSnapshot;
    return projectActiveCreationContext({ active: creationOpen,
      context: creationContext ? { ...creationContext, spaceId: state.siteSpace.spaceId } : null,
      world: currentCreationWorldSource,
      physical: { projections: creationPhysical.projections, obstacles: livingScenery, sites: sitePhysical }
    });
  }, [creationOpen, creationContext, state.siteSpace.spaceId, creationWorldSnapshot, currentCreationWorldSource, creationPhysical.projections, livingScenery, sitePhysical]);
  const validateWorldCreation = useCallback<NonNullable<CreationSessionProps['validatePlacement']>>((plan, definition) =>
    localCreation.controller.validatePlacement(plan, liveCreationContext ?? undefined, definition), [localCreation.controller, liveCreationContext]);
  const restoreLocalWorld = livingWorld.restoreLocalSource;
  const readWorldCreationDraft = useCallback(async (ref: CreationInstanceRef) => {
    const controller = localCreation.controller;
    const held = await controller.resolve(ref.instanceId);
    if (held) return held;
    await restoreLocalWorld();
    return controller.resolve(ref.instanceId);
  }, [localCreation.controller, restoreLocalWorld]);
  creationRuntime.current={
    environment:()=>({ownerId:ownerReceizId,worldId:'wilds:global:v3',spaceId:state.siteSpace.spaceId}),
    world:currentCreationWorldSource,
    crew:()=>({cards:crewCards,conditions:state.adventureConditions,custody:crewCustody}),
    position:()=>({...state.player,y:verticalTraversalRef.current.layer==='ground'?state.siteSpace.position.y:verticalTraversalRef.current.worldY,z:state.player.z}),
    compileContext:plan=>{
      const requested = creationCommitContexts.current.get(plan.digest);
      const atlas = atlasCreationContextRef.current;
      const live = requested?.surface === "atlas" ? atlas?.ownerId === ownerReceizId ? atlas.context : null : liveCreationContext;
      if (!requested || !live) return null;
      const { evolution, budget, techniques } = requested.context;
      return { ...live, ...(evolution ? { evolution } : {}), pose: plan.pose, budget, techniques };
    },
    admit:livingWorld.admitCreation
  };
  const [restoredCreationSource,setRestoredCreationSource]=useState<{controller:CreationController;sources:WildsWorldProjection['creations'];spaceId:string}|null>(null);
  const creationRestorationReady=Boolean(suppliedCreationController||restoredCreationSource?.controller===localCreation.controller
    &&restoredCreationSource.sources===livingWorld.snapshot?.creations&&restoredCreationSource.spaceId===state.siteSpace.spaceId);
  useEffect(()=>{
    if(marketOnly||suppliedCreationController)return;
    let current=true;
    const sources=livingWorld.snapshot?.creations,spaceId=state.siteSpace.spaceId;
    const settled=()=>{if(current)setRestoredCreationSource({controller:localCreation.controller,sources,spaceId});};
    void localCreation.controller.restore().then(settled,settled);
    return()=>{current=false;};
  },[marketOnly,localCreation,suppliedCreationController,livingWorld.snapshot?.creations,state.siteSpace.spaceId]);
  const crewSelection = useMemo(() => [
    state.selectedAssetId, ...state.supportAssetIds.filter((id): id is string => Boolean(id))
  ], [state.selectedAssetId, state.supportAssetIds]);
  const accompanyingAssetIds = useMemo(() => trailPartyPositions(state.inventory, crewSelection)
    .slice(0, 3).map(index => state.inventory[index]!.id), [state.inventory, crewSelection]);
  const crewControlScope = useRef({ owner: ownerReceizId, inventory: state.inventory, custody: crewCustody });
  crewControlScope.current = { owner: ownerReceizId, inventory: state.inventory, custody: crewCustody };
  const crewExpeditions = useWildsCrewExpeditions({ enabled: !marketOnly, owner: ownerReceizId, state, cards: crewCards, custody: crewCustody,
    hasScheduledContinuity: continuitySchedule.length > 0,
    accompanyingAssetIds, siteRuntime, obstacles: livingPhysicalObstacles,
    feedback: showWorldFeedback,
    onResumed: assetId => setState(current => current.crewPreferences?.ownerReceizId === ownerReceizId && current.crewPreferences.byAssetId[assetId] === "roam" ? current
      : ({ ...current, crewPreferences: setWildsCrewPreference(current.crewPreferences, current.inventory, ownerReceizId, assetId, "roam", crewCustody) })),
    onFinished: assetId => setState(current => current.crewPreferences?.ownerReceizId === ownerReceizId && current.crewPreferences.byAssetId[assetId] === "follow" ? current
      : ({ ...current, crewPreferences: setWildsCrewPreference(current.crewPreferences, current.inventory, ownerReceizId, assetId, "follow", crewCustody) })) });
  const crewMapSource = useMemo<WildsCrewMapSource>(() => ({
    owner: ownerReceizId, cards: crewCards, custody: crewCustody, expeditions: crewExpeditions.expeditions, runtime: crewExpeditions.runtime.current
  }), [ownerReceizId, crewCards, crewCustody, crewExpeditions.expeditions, crewExpeditions.runtime]);
  roamingPresenceReader.current = () => networkEnabled ? buildWildsRoamingPresenceUploads(crewMapSource, card => createWildzVaultCardMembershipProof(currentVaultAdmission, card)) : [];
  const remoteCrewMarkers = useMemo(() => projectWildsRemoteRoamingMarkers(multiplayer.remotePlayers, multiplayer.selfId), [multiplayer.remotePlayers, multiplayer.selfId]);
  physicalCrewTrips.current = crewExpeditions.activeTrips.current;
  useEffect(() => {
    let nextDueAt = Infinity;
    for (const {asset, dueAt} of continuitySchedule) {
      if (dueAt < nextDueAt && !isWildsCrewPhysicallyActive(asset, ownerReceizId, physicalCrewTrips.current, crewCustody)) nextDueAt = dueAt;
    }
    if (!Number.isFinite(nextDueAt)) return;
    const delay = Math.max(0, Math.min(2_147_000_000, nextDueAt - Date.now()));
    const timer = window.setTimeout(settleLivingCreatures, delay);
    return () => window.clearTimeout(timer);
  }, [continuitySchedule, settleLivingCreatures, ownerReceizId, crewCustody, crewExpeditions.activeTripRevision]);
  useEffect(() => {
    if (marketOnly || !state.pendingTravelGrowthEvents.length) return;
    if (document.hidden) {
      // Hidden WebKit can suspend animation frames. A successful batch changes
      // the queue and schedules the next one. A protected trip stops here.
      const timer = window.setTimeout(() => {
        if (document.hidden) setState(current => document.hidden
          ? settleWildsCrewCheckpointSlice(current, ownerReceizId, physicalCrewTrips.current, Infinity, crewCustody)
          : current);
      }, 0);
      return () => window.clearTimeout(timer);
    }
    if (shellOverlayOwner === "none") return;
    let cancelled = false;
    void wildzGameplayBackground.run(() => {
      if (!cancelled) setState((current) => settleWildsCrewCheckpointSlice(current, ownerReceizId, physicalCrewTrips.current, 1, crewCustody));
    });
    return () => { cancelled = true; };
  }, [marketOnly, shellOverlayOwner, state.pendingTravelGrowthEvents, ownerReceizId, crewCustody, crewExpeditions.activeTripRevision]);
  const earnedWorldPhi = useMemo(() => projectWildsEarnedPhi({ awards: Object.values(livingWorld.snapshot?.stewardPhiAwards ?? {}), ownerReceizId }), [livingWorld.snapshot?.stewardPhiAwards, ownerReceizId]);
  const witnessedSites = useRef<{ owner: string; keys: readonly string[] }>({ owner: ownerReceizId, keys: state.explorationAtlas.siteKeys });
  useEffect(() => {
    const previous = witnessedSites.current;
    witnessedSites.current = { owner: ownerReceizId, keys: state.explorationAtlas.siteKeys };
    if (marketOnly) return;
    if (previous.owner !== ownerReceizId) return;
    if (previous.keys === state.explorationAtlas.siteKeys) return;
    const known = new Set(previous.keys);
    for (const key of state.explorationAtlas.siteKeys) {
      if (known.has(key)) continue;
      const site = siteRuntime.sites.find(candidate => candidate.key === key);
      if (!site) continue;
      const label = site.family.replaceAll("-", " ");
      setTrackedDestination(current => current?.companionSite === key ? null : current);
      rememberJourney({ kind: "discovered", subjectId: key, companionId: activeAsset?.id, companionName: activeAsset?.manifest.name, label: `Discovered a ${label}`, position: carryWorldPoint({x:0,z:0,origin:state.player.origin},{x:site.entrance.x,z:site.entrance.z}) });
      markPlaytest("discovery", "success");
      showWorldFeedback(`${activeAsset ? `${activeAsset.manifest.name} is here with you. ` : ""}${wildsDiscoveryImpression(site)}`);
    }
  }, [marketOnly, state.explorationAtlas.siteKeys, siteRuntime, ownerReceizId, activeAsset, rememberJourney, markPlaytest, showWorldFeedback,state.player.origin]);
  const siteMovementOutputRef = useRef({ waterSurfaceY: Number.NaN, x: 0, z: 0, floorY: 0, ceilingY: Number.POSITIVE_INFINITY, surfaceId: null as string | null, flooded: false, blocked: false, blockedByClimb: false });
  const siteDiscoveryOutputRef = useRef({ siteKey: null as string | null });
  const siteLandingOutputRef = useRef({ x: 0, z: 0, floorY: 0, found: false });
  const refreshLivingWorld = livingWorld.refresh;
  const handleStoryCommandError = useCallback((error: unknown, fallback: string) => {
    if (isWildsTemporalContinuityError(error)) void refreshLivingWorld();
    showWorldFeedback(friendlyWildsGameplayError(error, fallback), true);
  }, [refreshLivingWorld, showWorldFeedback]);
  const livePlayerEnergy=useMemo(()=>projectPlayerBreathState({energy:state.energy,playerBreaths:state.playerBreaths},kaiMoment.uPulse),[state.energy,state.playerBreaths,kaiMoment.uPulse]);
  const presentationState=useMemo(()=>({...state,...livePlayerEnergy}),[state,livePlayerEnergy]);
  const [,refreshName]=useState(0);
  const trailName=useMemo(()=>trailNameKey ? createTrailName(trailNameKey,()=>window.localStorage,()=>refreshName(n=>n+1)) : undefined,[trailNameKey]);
  const trailLabel=trailName?.name || playerDisplayName;
  const hudModel = useMemo(() => projectWildzHud(presentationState, { username: ownerReceizId, displayName: trailLabel }),
    [ownerReceizId, trailLabel, presentationState]);
  const livePlayerBody = hudModel.energy.breaths ?? playerBreathReadout(livePlayerEnergy.playerBreaths);
  // An action settles at the live clock between display ticks. Its source must
  // not appear invalid/depleted while the displayed pulse catches up.
  const nourishmentKaiUPulse = Math.max(kaiUPulse, state.playerNourishment?.lastKaiUPulse ?? 0, state.playerLivestock?.lastKaiUPulse ?? 0);
  const nourishmentPlayer = useMemo(() => ({ ...state.player, y: verticalReadout.layer === 'ground' ? state.siteSpace.position.y : verticalTraversalRef.current.worldY }), [state.player, state.siteSpace.position.y, verticalReadout]);
  const retiredClearanceSources=useMemo(()=>new Set(Object.values(livingWorld.snapshot?.buildingClearances??{}).flatMap(clearance=>clearance.sources.map(source=>source.sourceId))),[livingWorld.snapshot?.buildingClearances]);
  const nourishmentPlants = useMemo(() => projectWildsNourishmentPlants({ player: nourishmentPlayer, radius: 28, kaiUPulse:nourishmentKaiUPulse, sourceStates: state.playerNourishment?.sources, spaceId: state.siteSpace.spaceId }).filter(plant=>!retiredClearanceSources.has(plant.sourceId)&&!wildsPlantCleared(plant,sitePhysical.sceneryClearance)), [nourishmentPlayer, nourishmentKaiUPulse, state.playerNourishment?.sources, state.siteSpace.spaceId,sitePhysical.sceneryClearance,retiredClearanceSources]);
  const animalsInView = useMemo(createWildsAnimalView, []);
  const wildAnimals = useMemo(() => animalsInView({ player: nourishmentPlayer, radius: 28, kaiUPulse:nourishmentKaiUPulse, sourceStates: state.playerLivestock?.animals, spaceId: state.siteSpace.spaceId }), [animalsInView, nourishmentPlayer, nourishmentKaiUPulse, state.playerLivestock?.animals, state.siteSpace.spaceId]);
  const ownedLivestock = useMemo(() => livingWorld.snapshot ? projectWildsOwnedLivestock(state.playerLivestock, livingWorld.snapshot, nourishmentKaiUPulse) : [], [state.playerLivestock, livingWorld.snapshot, nourishmentKaiUPulse]);
  const nourishmentActionSource = nourishmentActionId ? nourishmentPlants.find(plant => plant.sourceId === nourishmentActionId)
    ?? wildAnimals.find(animal => animal.animalId === nourishmentActionId && animal.status === 'wild')
    ?? ownedLivestock.find(animal => animal.animalId === nourishmentActionId) ?? null : null;
  const wildAnimalActionsOpen = Boolean(nourishmentActionSource && 'status' in nourishmentActionSource);
  const visit = useMemo(() => missionOpen && state.siteSpace.spaceId === "wildz.space.outer.v1"
    ? homeVisit(state.savedPlaces, ownerReceizId, nourishmentPlayer, nourishmentPlants, ownedLivestock) : null,
    [missionOpen, state.siteSpace.spaceId, state.savedPlaces, ownerReceizId, nourishmentPlayer, nourishmentPlants, ownedLivestock]);
  const farmCaptureOpen = Boolean(nourishmentActionSource && 'status' in nourishmentActionSource && nourishmentActionSource.capturable);
  const selectLivestockShelter = useMemo(createWildsLivestockShelterSelector, []);
  const livestockShelter = useMemo(() => (worldOverlayState.panelKey === 'satchel' || farmCaptureOpen) && livingWorld.snapshot ? selectLivestockShelter(livingWorld.snapshot, state.player, ownerReceizId, state.siteSpace.spaceId) : null, [worldOverlayState.panelKey, farmCaptureOpen, livingWorld.snapshot, state.player, ownerReceizId, state.siteSpace.spaceId, selectLivestockShelter]);
  const captureBlocker = !livestockShelter ? 'Finish a nearby room, habitat or garden to shelter livestock.'
    : Object.values(state.playerLivestock?.animals ?? {}).filter(animal => animal.status === 'captured' && animal.shelterId === livestockShelter.shelterId).length >= livestockShelter.capacity
      ? 'This farm is full. Finish another nearby shelter for livestock.' : null;
  const foodPackFull = useMemo(() => availableWildsFood(walletVisibleNourishment).length >= WILDS_NOURISHMENT_PACK_CAPACITY, [walletVisibleNourishment]);
  const [clearancePiles,setClearancePiles]=useState<readonly WildsClearancePile[]>([]);
  useEffect(()=>{setClearancePiles(projectWildsBuildingClearancePiles(Object.values(livingWorld.snapshot?.buildingClearances??{}),livingWorld.snapshot?.clearanceTaken??{}));},[livingWorld.snapshot?.buildingClearances,livingWorld.snapshot?.clearanceTaken]);
  const [clearancePending,setClearancePending]=useState(false);
  const clearanceFoodCommit=useRef<{owner:string;keyId:string;ids:readonly string[];resolve:(credited:boolean)=>void}|null>(null);
  useEffect(()=>{const pending=clearanceFoodCommit.current;if(!pending)return;clearanceFoodCommit.current=null;pending.resolve(ownerReceizId===pending.owner&&walletReadIdentityKey===pending.keyId&&pending.ids.every(id=>Boolean(state.playerNourishment?.items[id])));},[state,ownerReceizId,walletReadIdentityKey]);
  useEffect(()=>()=>{clearanceFoodCommit.current?.resolve(false);clearanceFoodCommit.current=null;},[]);
  const clearanceController=useRef<{port:NonNullable<typeof walletAssetPort>;controller:ReturnType<typeof import('./wilds-building-clearance-interaction')['createWildsClearanceInteraction']>}|null>(null);
  useEffect(()=>()=>walletAssetPort?.disposeClearance(),[walletAssetPort]);
  const openClearanceController=async()=>{
    if(!walletAssetPort||!walletReadIdentityKey||!walletTradeOwnerHandle)throw Error('Unlock your Explorer to collect this shared pile.');
    if(clearanceController.current?.port===walletAssetPort)return clearanceController.current.controller;
    const [{createWildsClearanceInteraction},{defaultContinuityDatabase}]=await Promise.all([import('./wilds-building-clearance-interaction'),import('../../lib/receiz/wildz-active-identity')]);
    const binding={keyId:walletReadIdentityKey,ownerHandle:walletTradeOwnerHandle,gameplayOwnerId:ownerReceizId};
    const controller=createWildsClearanceInteraction({database:defaultContinuityDatabase,binding,openRuntime:walletAssetPort.openClearanceRuntime,flush:()=>walletSourceLive.current.flushGameplay(),
      live:()=>{const live=walletSourceLive.current,identity=walletTradeIdentityRef.current;return {keyId:identity.keyId??'',ownerHandle:identity.ownerHandle??'',gameplayOwnerId:live.ownerReceizId,
        player:{...live.state.player,y:verticalTraversalRef.current.layer==='ground'?live.state.siteSpace.position.y:verticalTraversalRef.current.worldY},spaceId:live.state.siteSpace.spaceId,kaiUPulse:live.readActionKaiUPulse(),foodRoom:availableWildsFood(live.state.playerNourishment).length<WILDS_NOURISHMENT_PACK_CAPACITY};},
      apply:async result=>{
        const live=walletSourceLive.current,food=live.state.playerNourishment;
        if(live.ownerReceizId!==binding.gameplayOwnerId||walletTradeIdentityRef.current.keyId!==binding.keyId||walletTradeIdentityRef.current.ownerHandle!==binding.ownerHandle)return false;
        livingWorldSourceAdoptionRef.current(result.projection);
        const members=result.members.filter(member=>member.kind==='food'&&result.nourishment.nativeItemIds?.includes(member.id)&&result.nourishment.items[member.id]?.consumedKaiUPulse===undefined&&!result.nourishment.unavailableItemIds?.includes(member.id));
        if(!members.length)return true;
        if(!food||availableWildsFood(food).length+members.filter(member=>!food.items[member.id]).length>WILDS_NOURISHMENT_PACK_CAPACITY)return false;
        const merge=(current:PlayState)=>{if(!current.playerNourishment||current.playerNourishment.ownerReceizId!==binding.gameplayOwnerId||walletTradeIdentityRef.current.keyId!==binding.keyId||walletTradeIdentityRef.current.ownerHandle!==binding.ownerHandle)return current;
          let nourishment=current.playerNourishment;
          for(const member of members){const imported=result.nourishment.importedItems?.[member.id];if(!imported)throw Error('This admitted food is awaiting its source receipt.');nourishment=creditWildsImportedPackageFood(nourishment,[member],imported,Math.max(nourishment.lastKaiUPulse,live.readActionKaiUPulse()));}
          nourishment={...nourishment,nativeItemIds:[...new Set([...(nourishment.nativeItemIds??[]),...members.map(member=>member.id)])].sort()};return {...current,playerNourishment:nourishment};};
        merge(live.state);
        return new Promise<boolean>(resolve=>{clearanceFoodCommit.current?.resolve(false);clearanceFoodCommit.current={owner:binding.gameplayOwnerId,keyId:binding.keyId,ids:members.map(member=>member.id),resolve};setState(current=>{try{return merge(current);}catch{return {...current};}});});
      }});
    clearanceController.current={port:walletAssetPort,controller};return controller;
  };
  clearanceBeforeConstructionRef.current=async()=>{if(!walletAssetPort)return;const controller=await openClearanceController();if(await controller.pending()){const result=await controller.resume();if(result?.status==='pending'||result?.status==='retained'||await controller.pending())throw Error('Finish saving your cleared resources before changing the building. Gather again to resume.');}};
  const collectClearancePile=async(pile:WildsClearancePile)=>{
    if(clearancePending){showWorldFeedback('Your exact collection is still settling.');return;}
    setClearancePending(true);showWorldFeedback(`Collecting ${pile.kind==='food'?'food':pile.kind==='timber'?'wood':'stone'} · ${pile.remaining} remaining…`);
    try{const result=await (await openClearanceController()).pickup(pile);showWorldFeedback(result?.status==='admitted'?'Collected into your Satchel.':result?.status==='retained'?'Your portion is saved. Make room in your food pack, then gather again to recover it.':result?.status==='rejected'?'This pile changed. Gather again after it refreshes.':'Collection pending. Gather again here to recover the same portion.');}
    catch(error){showWorldFeedback(error instanceof Error?error.message:'Collection is pending. Return here to recover it.');}
    finally{setClearancePending(false);}
  };
  clearanceConstructionRef.current=async entry=>{
    const command=entry.command;
    if(command.type!=='creation.construct'&&command.type!=='creation.evolve'&&command.type!=='construction.component.deposit'&&command.type!=='construction.component.work'&&command.type!=='construction.component.adjust')return;
    const world=livingWorld.currentSource();if(!world||entry.actorId!==ownerReceizId)return;
    let buildingId:string,buildingHead:string;
    if(command.type==='creation.construct'||command.type==='creation.evolve'){
      buildingId=command.instanceId;const source=world.creations?.[buildingId];if(!source||!source.command.context.physical.some(chunk=>chunk.chunkId==='wildz.creation.terrain-support.v2')||Object.values(source.instance.nodeStates).some(node=>node.kind==='equipment'))return;buildingHead=source.instance.head;
    }else{buildingId=command.componentId;const component=world.constructionComponents[buildingId];if(!component||component.evidence.physical.groundSupport!=='wildz.build-ground.v2'||!['foundation','floor','path','garden','workshop'].includes(component.kind))return;
      const progress=projectWildsConstructionProgress(component,Object.values(world.constructionMaterialContributions),Object.values(world.constructionWorkContributions));if(progress.stage==='planned')return;buildingHead=component.head;}
    const expected={...walletTradeIdentityRef.current},spaceId=walletSourceLive.current.state.siteSpace.spaceId;
    const sameScope=()=>{
      const identity=walletTradeIdentityRef.current,live=walletSourceLive.current;
      return identity.keyId===expected.keyId&&identity.ownerHandle===expected.ownerHandle&&identity.incarnation===expected.incarnation
        &&live.ownerReceizId===entry.actorId&&live.state.siteSpace.spaceId===spaceId;
    };
    const controller=await openClearanceController();
    if(!sameScope())return;
    // Persist the exact clearance request before the build returns. The existing
    // queue can resume it after reload without waiting for remote delivery here.
    await controller.retainConstruction({attemptId:`clearance-build:${sha256PortableBasis(command.commandId).slice(7)}`,buildingId,buildingHead,kaiUPulse:readActionKaiUPulse()});
    scheduleWildsWorldBackgroundSync(()=>{
      if(!sameScope())return;
      setClearancePending(true);
      void controller.syncConstruction().then(result=>{
        if(result&&sameScope())showWorldFeedback(result.status==='admitted'?'Cleared resources are ready beside the property.':'Shared resources are syncing. Gather here to resume.');
      }).catch(()=>{
        if(sameScope())showWorldFeedback('Shared resources are waiting. Gather here to resume.');
      }).finally(()=>{if(sameScope())setClearancePending(false);});
    });
  };

  const huntingCondition = activeAsset ? projectWildsRestedCompanionCondition(state, nourishmentKaiUPulse, activeAsset.id) : undefined;
  const huntingSupport = useMemo(() => worldOverlayState.panelKey === 'satchel' || wildAnimalActionsOpen ? selectWildsHuntingSupport({
    state: state.playerLivestock, ownerReceizId, kaiUPulse: nourishmentKaiUPulse,
    companion: activeAsset ?? undefined, condition: huntingCondition,
    toolWorld: livingWorld.snapshot ?? undefined
  }) : { hunter: null, blocker: null }, [worldOverlayState.panelKey, wildAnimalActionsOpen, state.playerLivestock, ownerReceizId, nourishmentKaiUPulse, activeAsset, huntingCondition, livingWorld.snapshot]);
  useEffect(() => {
    setNourishmentActionId(null); pendingHunt.current = null; setHuntPresentation(null);
    foodApproach.current = null; foodGrip.current = null;
  }, [ownerReceizId, state.siteSpace.spaceId]);
  useLayoutEffect(() => {
    const grip = foodGrip.current;
    const crop = grip && state.playerNourishment?.sources[grip.sourceId];
    if (grip && crop?.cropDay === grip.cropDay && crop.harvested === grip.slot && crop.lastKaiUPulse === grip.at) {
      foodGrip.current = null;
      if (grip.action.gather) grip.action.gather.held = grip.pickup;
    }
  }, [state.playerNourishment]);
  useEffect(() => {
    if (modalOwner !== 'none' || worldOverlayState.panelKey !== null || creationOpen) setNourishmentActionId(null);
  }, [modalOwner, worldOverlayState.panelKey, creationOpen]);
  useEffect(() => {
    if (!huntPresentation) return;
    const timer = window.setTimeout(() => setHuntPresentation(null), Math.max(0, huntPresentation.startedAtMs + WILDS_HUNT_PRESENTATION_MS - performance.now()));
    return () => window.clearTimeout(timer);
  }, [huntPresentation]);

  const energyActivity=aerialMode!=='ground'?aerialMode:verticalReadout.layer==='water'?'swim':'active';
  // Persist elapsed energy on lifecycle/activity changes. The display clock is read-only.
  useEffect(()=>{
    if(!enabled || !hasLiveKai)return;
    // A suspended scene performs no swimming/flight work. Breathing and wake fatigue
    // continue analytically; an existing camp or bed remains in its recovery mode.
    const settle=(quiet=false)=>setState(current=>applyWildsInput(current,{type:'energy-tick',kaiUPulse:readActionKaiUPulse(),energyActivity:quiet?'active':energyActivity}));
    const onVisibility=()=>settle(document.hidden);
    const onPageHide=()=>settle(true);
    onVisibility();
    document.addEventListener('visibilitychange',onVisibility);
    window.addEventListener('pagehide',onPageHide);
    return ()=>{document.removeEventListener('visibilitychange',onVisibility);window.removeEventListener('pagehide',onPageHide);};
  },[enabled,hasLiveKai,energyActivity,readActionKaiUPulse]);
  const roamingBattle = useWildsRoamingBattle({
    enabled: enabled && networkEnabled,
    selfId: multiplayer.selfId,
    notices: multiplayer.snapshot?.roamingEncounters ?? [],
    reportOwner: ownerReceizId,
    getKai: () => createKaiTemporalRoot(kaiMoment),
    readChallengerCard: () => activeAsset && canOperateWildzCrewCard(activeAsset, ownerReceizId, crewCustody)
      ? { card: activeAsset, cardAdmission: createWildzVaultCardMembershipProof(currentVaultAdmission, activeAsset) } : null,
    readOwnedRoamer: (assetId, proofDigest) => {
      const card = crewCards.find(candidate => candidate.id === assetId && candidate.proof.digest === proofDigest);
      const expedition = crewExpeditions.expeditions.get(assetId);
      if (!card || !expedition || expedition.proofDigest !== proofDigest || expedition.recallRequested
        || !["outbound", "observing"].includes(expedition.phase)) return null;
      return { card, expeditionId: expedition.expeditionId, cardAdmission: createWildzVaultCardMembershipProof(currentVaultAdmission, card) };
    },
    onBattleLock: crewExpeditions.setBattleHold,
    onWinningBattle: async encounter => {
      // Transfer authority belongs to capture settlement, not ordinary travel.
      // A wallet or artifact service outage must not stop a companion roaming.
      await walletController.secureTransferAuthority();
      const currentCard = crewControlScope.current.inventory.find(card => card.id === encounter.defenderAssetId
        && canOperateWildzCrewCard(card, crewControlScope.current.owner, crewControlScope.current.custody));
      if (!currentCard || crewControlScope.current.owner !== ownerReceizId) throw new Error("This creature is no longer in your custody.");
      const source = await prepareWildsRoamingOwnerFile(currentCard, ownerReceizId);
      const response = await fetch("/api/wilds/roaming/capture?action=offer", { method: "POST", headers: { "content-type": "application/json" }, cache: "no-store",
        body: JSON.stringify({ battleId: encounter.id, currentCard, source: { exactBytesB64u: receizBase64UrlEncode(source.artifactBytes), filename: source.filename, mimeType: source.mimeType } }) });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Capture preparation could not complete.");
    },
    isCaptureRestored: encounter => state.inventory.some(card => card.id === encounter.defenderAssetId && canOperateWildzCrewCard(card, ownerReceizId, crewCustody)),
    onClaim: async encounter => {
      const response = await fetch("/api/wilds/roaming/capture?action=claim", { method: "POST", headers: { "content-type": "application/json" }, cache: "no-store", body: JSON.stringify({ battleId: encounter.id }) });
      const result = await response.json() as { error?: string; card?: PortableCardAsset; artifact?: { exactBytesB64u: string; filename: string; mimeType: string } };
      if (!response.ok || !result.card || !result.artifact) throw new Error(result.error ?? "Capture could not complete.");
      const file = new File([receizBase64UrlDecode(result.artifact.exactBytesB64u).slice().buffer], result.artifact.filename, { type: result.artifact.mimeType });
      const committed = await onRestoreRoamingCapture(file, result.card, state);
      setState(current => retainWildsLocalPosition(committed.playState, current));
      showWorldFeedback(`${result.card.manifest.name} joined your collection.`);
    }
  });
  useEffect(() => { setRoamingDialogOpen(roamingBattle.dialogProps.open); }, [roamingBattle.dialogProps.open]);
  const explorerWorldRevision = livingWorld.snapshot?.revision;
  useEffect(() => {
    if (explorerWorldRevision === undefined || !sagaPlayer) return;
    setState(current => adoptWildsExplorerSagaProgress(current, {
      ownerReceizId, worldRevision: explorerWorldRevision, player: sagaPlayer
    }));
  }, [explorerWorldRevision, sagaPlayer, ownerReceizId]);
  const wildBattleActive = isWildBattleModalOwner(state.encounter.phase, Boolean(state.battle));
  const { sagaMissions, sagaProgressPercent } = useMemo(() => {
    const sagaContributions: WildsMissionContribution[] = saga.chapter.missions.flatMap((mission) => mission.nodes.flatMap((node) => {
      const amount = sagaPlayer?.contributions[node.id] ?? 0;
      return amount > 0 ? [{
        eventId: `projection:${saga.dayId}:${ownerReceizId}:${node.id}`,
        dayId: saga.dayId,
        objectiveId: node.id,
        playerId: ownerReceizId,
        verb: node.acceptedVerbs[0]!,
        amount
      }] : [];
    }));
    const sagaMissions = projectMissionGraph({ saga, playerId: ownerReceizId, contributions: sagaContributions, currentDayId: saga.dayId });
    const sagaPrimaryNodes = sagaMissions.nodes.filter((node) => node.primary);
    const sagaPrimaryTarget = sagaPrimaryNodes.reduce((total, node) => total + node.target, 0);
    const sagaPrimaryProgress = sagaPrimaryNodes.reduce((total, node) => total + node.progress, 0);
    return { sagaMissions, sagaProgressPercent: sagaPrimaryTarget ? Math.round(sagaPrimaryProgress / sagaPrimaryTarget * 100) : 0 };
  }, [saga, sagaPlayer?.contributions, ownerReceizId]);
  const openTrainerEncounter = (trainer: WildsTrainerProjection, origin: "world" | "mission") => {
    const trainerActionAllowed = origin === "mission"
      ? modalOwner === "none" && worldOverlayState.panelKey === "mission"
      : canUseWorldStage();
    if (!trainerActionAllowed) return;
    claimPlayModalOwner("trainer");
    if (origin === "mission") dispatchStageOverlay({ type: "panel", key: null });
    void import("@/features/play/WildsTrainerEncounter");
    void import("@/features/games/mortal-arena/MortalArenaExperience");
    presentation.playCue("trainer-challenge");
    const priorBattles = livingWorld.snapshot?.trainers[trainer.id]?.battleMemories;
    const recognized = advanceTrainerEncounter(
      createTrainerEncounter(
        trainer.id,
        { x: state.player.x, z: state.player.z, heading: playerHeading },
        { repeat: Array.isArray(priorBattles) && priorBattles.some((memory: WildsTrainerBattleMemory) => memory.playerId === ownerReceizId) }
      ),
      { type: "recognize" }
    );
    setCommandDismissSignal((signal) => signal + 1);
    setActiveTrainer(trainer);
    setTrainerEncounter(advanceTrainerEncounter(recognized, { type: "open-challenge" }));
  };
  const sendTrainerEncounter = (event: TrainerEncounterEvent) => {
    setTrainerEncounter((current) => current ? advanceTrainerEncounter(current, event) : current);
  };
  const sagaTournament = (livingWorld.snapshot?.tournaments[`${saga.chapter.tournament.id}:${saga.dayId}`] ?? null) as WildsTournamentProjection | null;
  const kaiExpression = useMemo(() => projectKaiWorldExpression(kaiMoment), [kaiMoment]);
  const commitArenaSettlement = useCallback((settlement: ArenaSettlement) => setState((current) => {
    return applyCommittedArenaSettlement(current, settlement);
  }), []);
  const underRoof = useMemo(() => aerialMode === "ground" &&
    roomAmbience(state.siteSpace, activeShowcase, livingScenery, creationNavigation, playerStructureSupport),
    [aerialMode, state.siteSpace, activeShowcase, livingScenery, creationNavigation, playerStructureSupport]);
  const audioScene = useMemo(() => {
    const biome = projectWildsBiome(
      Math.floor(state.player.x / 12),
      Math.floor(state.player.z / 12),
      state.missionProgress,
      state.worldMastery
    );
    const battleActive = Boolean(state.battle && !["captured", "fled", "defeated"].includes(state.battle.phase));
    const hpRatio = state.battle?.player.hpRatio ?? 1;
    const encounterProximity = "proximity" in state.encounter ? state.encounter.proximity : "cold";
    return projectWildsAudioScene({
      underground:state.siteSpace.spaceId !== "wildz.space.outer.v1",
      underRoof,
      position: state.player,
      biome: biome.chapterId,
      districtId: activeLandmarkId === "wayfinder-hollow" ? activeDistrictId : null,
      landmark: activeLandmarkId === "arena-of-echoes" ? "mortal-arena" : undefined,
      weather: biome.weather,
      time: kaiExpression.dayPhase === "night" ? "night" : "day",
      activity: battleActive ? "combat" : state.encounter.phase === "idle" ? "travel" : "discovery",
      threat: battleActive ? Math.max(.35, 1 - (state.battle?.wild.hpRatio ?? 1)) : encounterProximity === "hot" ? .55 : 0,
      combatPhase: !battleActive ? "none" : hpRatio <= .25 || (state.battle?.wild.hpRatio ?? 1) <= .25 ? "final" : state.battle!.turn <= 2 ? "opening" : "pressure",
      vitalityBand: hpRatio <= .25 ? "critical" : hpRatio <= .55 ? "strained" : "healthy",
      memorial: false,
      reducedMotion
    });
  }, [underRoof, state.siteSpace.spaceId, activeDistrictId, activeLandmarkId, kaiExpression.dayPhase, reducedMotion, state.battle, state.encounter, state.missionProgress, state.player, state.worldMastery]);
  const embodiedCanopy = useMemo(() => siteRuntime.sites.some(site => site.key === state.siteSpace.siteKey && site.family === "canopy-route"), [siteRuntime.sites, state.siteSpace.siteKey]);
  const embodiedSnapshot: WildsEmbodiedSnapshot = {
    listener: aquaticPresentation.mode === "swim" ? { ...state.siteSpace.position, y: aquaticPresentation.actorWorldY } : state.siteSpace.position,
    heading: cameraHeadingRef.current,
    spaceId: state.siteSpace.spaceId,
    grounded: aerialStateRef.current.mode === "ground" && verticalTraversalRef.current.layer === "ground" && state.playerBreaths?.mode !== "bed",
    running: groundRunning,
    contactAudio: true,
    swimming: aquaticPresentation.mode === "swim",
    underwater: aquaticPresentation.mode === "swim",
    sources: { *[Symbol.iterator]() { let inspected = 0; for (const read of embodiedAudioSources.values()) { if (++inspected > 64) break; const source = read(); if (source) yield source; } } },
    surfaceAt: (point, spaceId) => wildsFootSurfaceAt(point, spaceId, {
      flooded: state.siteSpace.flooded,
      canopy: embodiedCanopy,
      navigation: creationNavigation,
      creations: creationPhysical,
      siteRuntime
    })
  };
  const embodiedSnapshotRef = useRef(embodiedSnapshot);
  embodiedSnapshotRef.current = embodiedSnapshot;
  const readEmbodiedSnapshot = () => ({
    ...embodiedSnapshotRef.current,
    heading: cameraHeadingRef.current,
    aerialMode: aerialStateRef.current.mode,
    grounded: aerialStateRef.current.mode === "ground" && verticalTraversalRef.current.layer === "ground" && embodiedSnapshotRef.current.grounded,
    swimming: aerialStateRef.current.mode === "ground" && (verticalTraversalRef.current.layer === "water" || embodiedSnapshotRef.current.swimming),
    underwater: aerialStateRef.current.mode === "ground" && (verticalTraversalRef.current.layer === "water" || embodiedSnapshotRef.current.underwater),
    listener: verticalTraversalRef.current.layer !== "ground"
      ? { ...embodiedSnapshotRef.current.listener, y: verticalTraversalRef.current.worldY }
      : embodiedSnapshotRef.current.listener
  });
  const [worldDrawn, setWorldDrawn] = useState(false);
  const handleWorldReady = useCallback(() => {
    setWorldDrawn(true);
    onWorldReady?.();
  }, [onWorldReady]);
  useEffect(() => {
    if (!enabled || marketOnly || !worldVisible || !worldDrawn) return;
    let current = true;
    void (async () => {
      for (const panel of [crewPanel, journeyPanel, sagaPanel, commandCenterPanel, stewardPanel]) {
        await nextWarmupPaint();
        if (!current || document.hidden) return;
        await wildzGameplayBackground.run(async () => {
          if (current && !document.hidden) await panel.load();
        }, { timeoutMs: 2_500 }).catch(() => { /* Panels retry their own modules on open. */ });
      }
    })();
    return () => { current = false; };
  }, [enabled, marketOnly, worldVisible, worldDrawn]);
  const presentJoystickMovement = useRef<(() => void) | null>(null);
  const lastGameplayInputRef = useRef(Number.NEGATIVE_INFINITY);
  const lastGameplayInput = useCallback(() => lastGameplayInputRef.current, []);
  // Let the real atlas spend its first shader compilation in an idle gap
  // after the world has painted. Never keep remounting after the idle expiry.
  useEffect(() => {
    // The modal Studio owns a 3D preview. Starting a third graphics context
    // here can block a card tap. Keep an already mounted atlas intact.
    if (!enabled || marketOnly || studioVisible || !worldVisible || !worldDrawn || !multiplayer.pageVisible
      || state.siteSpace.spaceId !== "wildz.space.outer.v1" || atlasStarted.current) return;
    let cancelled = false;
    let retry: number | undefined;
    const prepare = () => {
      if (cancelled || atlasStarted.current || document.hidden) return;
      if (performance.now() - lastGameplayInput() < 250) {
        retry = window.setTimeout(schedule, 500);
        return;
      }
      atlasStarted.current = "prepared";
      startTransition(() => setMapMounted(true));
    };
    // Avoid creating a second graphics context for a transient world during
    // profile restore. A real open always takes priority over preparation.
    const schedule = () => {
      if (cancelled || atlasStarted.current || document.hidden) return;
      void wildzGameplayBackground.run(prepare).catch(() => {});
    };
    void atlasPanel.load().then(() => {
      if (!cancelled) retry = window.setTimeout(schedule, 500);
    }).catch(() => { /* A tap can retry the normal lazy import. */ });
    return () => { cancelled = true; window.clearTimeout(retry); };
  }, [enabled, marketOnly, studioVisible, worldVisible, worldDrawn, multiplayer.pageVisible, state.siteSpace.spaceId, lastGameplayInput]);
  const [cast, setCast] = useState<{seed: string; turn: number; origin?: CapsuleOrigin} | null>(null);
  const struggle = useMemo(() => captureMotionFor(state.battle, cast), [state.battle, cast]);
  const presentation = useWildsPresentation({
    audioScene,
    encounter: {
      phase: struggle && state.encounter.phase !== "revealed" ? "capsule" : state.encounter.phase,
      proximity: state.encounter.phase === "idle" ? "cold" : state.encounter.proximity
    },
    enabled,
    gameplayVisible: worldVisible,
    lastGameplayInput,
    prepareAudio: worldDrawn && worldVisible && (worldInteractionEnabled || combatSurface === "wild"),
    embodiedEnabled: enabled && worldVisible && worldInteractionEnabled,
    readEmbodiedSnapshot,
    audioScope: journalScope,
    initialAudioSettings: initialPlayerContinuity?.settings.audio
  });
  const [fieldVoice, setFieldVoice] = useState(true);
  const profileFirstName = useMemo(() => {
    const name = playerDisplayName.trim().toLowerCase();
    if (name === ownerReceizId.toLowerCase() || name === walletPublicUsername?.toLowerCase()) return "";
    return explorerFirstName(playerDisplayName);
  }, [ownerReceizId, playerDisplayName, walletPublicUsername]);
  const firstName = trailName?.name || profileFirstName;
  const playHuntCue = presentation.playCue;
  useEffect(() => {
    const request = pendingHunt.current;
    if (!request) return;
    const confirmed = confirmWildsAnimalHunt(request, state.playerLivestock, performance.now());
    if (confirmed) {
      pendingHunt.current = null;
      setHuntPresentation(confirmed);
      if (!confirmed.hunterAssetId) {
        const side = heldCreationEquipment?.hand ?? equipmentHand;
        handActionsRef.current[side] = { intent: 'use', startedAt: confirmed.startedAtMs, target: confirmed.position };
      }
    }
  }, [state.playerLivestock, equipmentHand, heldCreationEquipment?.hand]);
  useEffect(() => {
    if (!huntPresentation) return;
    const at = huntPresentation.startedAtMs + (huntPresentation.reducedMotion ? 0 : WILDS_HUNT_CONTACT_MS);
    const timer = window.setTimeout(() => playHuntCue('battle-hit'), Math.max(0, at - performance.now()));
    return () => window.clearTimeout(timer);
  }, [huntPresentation, playHuntCue]);
  const vaultWorldId = livingWorld.snapshot ? "wilds:global:v3" : initialPlayerContinuity?.canonicalCursor.worldId ?? "wilds:global:v3";
  const vaultWorldRevision = livingWorld.snapshot?.revision ?? initialPlayerContinuity?.canonicalCursor.revision ?? 0;
  const vaultWorldEventId = livingWorld.snapshot ? livingWorld.snapshot.cursor?.eventId ?? null : initialPlayerContinuity?.canonicalCursor.eventId ?? null;
  // Presentation clock renders must not retire an in-flight Vault preparation.
  const vaultSource = useMemo(() => ({
    playerId: ownerReceizId, playState: state, character,
    settings: { avatarStyle: explorerStyle, movementMode, audio: presentation.audioSettings, cardOrder, visual: visualSettings },
    personalEvents: initialPlayerContinuity?.personalEvents ?? [],
    canonicalCursor: { worldId: vaultWorldId, revision: vaultWorldRevision, eventId: vaultWorldEventId },
    receipts: initialPlayerContinuity?.receipts ?? []
  }), [ownerReceizId, state, character, explorerStyle, movementMode, presentation.audioSettings, cardOrder, visualSettings,
    initialPlayerContinuity?.personalEvents, initialPlayerContinuity?.receipts, vaultWorldId, vaultWorldRevision, vaultWorldEventId]);
  const {createCurrentPlayerVaultInput, createCurrentPlayerVault} = campaignHooks.useVaultWriters(vaultSource);
  walletSourceLive.current.prepareVault = createCurrentPlayerVault;

  const previousKaiTransitionKey = useRef<KaiWorldExpression["transitionKey"] | null>(null);
  const kaiDayKey = kaiExpression.transitionKey.day;
  const kaiBeatKey = kaiExpression.transitionKey.beat;
  const kaiArkKey = kaiExpression.transitionKey.ark;
  const playPresentationCue = presentation.playCue;
  const [battleStick] = useState(createBattleStick);
  const [wildBattleFeedback] = useState(() => createWildsBattleFeedback(state.battle));
  const battleAbilityCue = useRef<BattleCue | null>(null);
  useLayoutEffect(() => {
    wildBattleFeedback.prepare(state.battle, battleAbilityCue.current);
    battleAbilityCue.current = null;
  }, [state.battle, wildBattleFeedback]);
  const [presentedWildBattle, setPresentedWildBattle] = useState<PlayState["battle"]>(null);
  const wildBattleMotionActive = !!state.battle?.transcript.length && state.battle !== presentedWildBattle;
  // Prime the card front from the same immutable asset while the capsule
  // travels. Both projections are weakly cached by the card renderer.
  const incomingCard = struggle && state.encounter.phase === "sealed" && state.encounter.assetId
    ? heldCaptureCard(state, state.encounter.assetId) : null;
  useEffect(() => {
    if (!incomingCard || !window.requestIdleCallback) return;
    const idle = window.requestIdleCallback(() => {
      projectLivingCardStory(incomingCard);
      wildsCardArtwork(incomingCard);
    });
    return () => window.cancelIdleCallback(idle);
  }, [incomingCard]);
  const capsuleMotion = useMemo<CaptureMotion | undefined>(() => struggle ? {
    ...struggle,
    onBeat: beat => {
      if (beat === "seal") playPresentationCue("seal");
      if (beat === "escape") playPresentationCue("foliage-surge");
      if (!reducedMotion) playWildsHaptic(beat === "seal" ? "confirm" : beat === "escape" ? "cancel" : beat === "shake" ? "cycle" : "land");
    },
    onReveal: origin => {
      // Commit the launch point and reward together in the latch frame.
      setCast(current => current && current === cast ? {...current, origin} : current);
      if (!hasLiveKai || marketOnly || wasClosed || state.encounter.phase !== "sealed") return;
      const uPulse = readActionKaiUPulse();
      setState(current => current.encounter === state.encounter
        ? advanceWildsCapturePresentation(current, uPulse) : current);
    },
    onEnd: () => setCast(current => current === cast ? null : current)
  } : undefined, [struggle, cast, playPresentationCue, reducedMotion, hasLiveKai, marketOnly, wasClosed, state.encounter, readActionKaiUPulse]);
  useEffect(() => {
    if (!cast) return;
    // If WebGL loses its context, leave both the reward and retry reachable.
    const finish = () => setCast(current => current === cast ? null : current);
    if (!struggle || document.hidden) { finish(); return; }
    const timer = window.setTimeout(finish, 2500);
    document.addEventListener("visibilitychange", finish);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", finish);
    };
  }, [cast, struggle]);
  const wildBattleMotion = useMemo(() => ({
    capsuleMotion,
    stick:battleStick, feedback: wildBattleFeedback,
    onPresented: (battle: PlayState["battle"]) => {
      wildBattleFeedback.finish(battle);
      setPresentedWildBattle(battle);
    },
    onImpact: () => playPresentationCue("battle-hit")
  }), [playPresentationCue, wildBattleFeedback, battleStick, capsuleMotion]);
  useEffect(() => {
    const next = { day: kaiDayKey, beat: kaiBeatKey, ark: kaiArkKey };
    const kind = kaiTransition(previousKaiTransitionKey.current, next);
    previousKaiTransitionKey.current = next;
    if (kind) playPresentationCue(kind === "ark" ? "kai-ark" : "kai-beat");
  }, [kaiArkKey, kaiBeatKey, kaiDayKey, playPresentationCue]);
  const trailPack = useMemo(() => [activeAsset, ...trailSupportCards].filter((card): card is PortableCardAsset => Boolean(card)), [activeAsset, trailSupportCards]);
  const campCounts=useMemo(()=>sharedCampCounts(journeyMemories,activeAsset?.id??"",trailSupportCards.map(card=>card.id)),
    [journeyMemories,activeAsset?.id,trailSupportCards]);
  const familiar=trailSupportCards.find(card=>campCounts.has(card.id) && crewPreferences?.byAssetId[card.id] !== "roam");
  const trailSynergy = useMemo(() => deriveLoadoutSynergy(trailPack, worldProgression.chapter.name), [trailPack, worldProgression.chapter.name]);

  useEffect(() => {
    if (marketOnly) return;
    const elapsedNow = () => performance.now();
    const updateKaiMoment = () => {
      // A display projection alone cannot advance the execution clock.
      const observedUPulse = availableWildzKai()?.uPulse;
      if (observedUPulse === undefined) {
        setLocalUPulse(displayWildzKai()?.uPulse ?? 0);
        return;
      }
      const elapsedMs = elapsedNow();
      kaiRuntimeClockRef.current ??= createWildsKaiRuntimeClock({
        baselineUPulse: observedUPulse,
        baselineElapsedMs: elapsedMs
      });
      setKaiUPulse(kaiRuntimeClockRef.current.read(elapsedMs, observedUPulse));
    };
    const displayClock = startWildsVisibleDisplayClock({ hidden: () => document.hidden, read: updateKaiMoment,
      schedule: tick => window.setTimeout(tick, millisecondsUntilNextKaiPulse()), cancel: timer => window.clearTimeout(timer) });
    const stopKai = watchWildzKai(updateKaiMoment, updateKaiMoment, !!kaiRuntimeClockRef.current);
    document.addEventListener("visibilitychange", displayClock.visibilityChanged);
    return () => {
      stopKai();
      displayClock.dispose();
      document.removeEventListener("visibilitychange", displayClock.visibilityChanged);
    };
  }, [marketOnly]);

  useLayoutEffect(() => {
    committedPlayerPose.current = { ...state.player, heading: playerHeading };
    if (travelDistance > 3) resetTransientTraversal(state.player, aquaticPresentation.terrainElevation);
  }, [aquaticPresentation.terrainElevation, playerHeading, resetTransientTraversal, state.player, travelDistance]);

  const joinedInvite = useRef(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const joinRoom = params.get("wildsJoin");
    const join = readWorldCoordinates(params.get("wildsX"),params.get("wildsZ"));
    if (!marketOnly && !joinedInvite.current && /^invite:[a-f0-9]{16}$/.test(joinRoom ?? "") && join) {
      joinedInvite.current = true;
      const player = carryWorldPoint(join,{x:join.x+1.4,z:join.z+1.4});
      const y = frameHeight(player.x,player.z,player.origin);
      setState((current) => ({
        ...current,
        player,
        siteSpace: {...initialPlayState.siteSpace,position:{x:player.x,y,z:player.z}},
        explorationAtlas: revealWildsExplorationAt(current.explorationAtlas,player),
        partyTravelRevision: nextWildsPartyTravelRevision(current.partyTravelRevision),
        lastEvent: "Invite signal found. You joined the shared trail beside its sender."
      }));
    }
    setMovementMode(initialPlayerContinuity?.settings.movementMode ?? "walk");
    setCardOrder(initialPlayerContinuity?.settings.cardOrder ?? "rarity");
    setVisualSettings(normalizeWildsVisualSettings(initialPlayerContinuity?.settings.visual));
    setSaveRestored(true);
  }, [marketOnly, initialPlayerContinuity]);

  useEffect(() => {
    if (!saveRestored) return;
    const continuity: WildzPlayerContinuity = {
      settings: {
        avatarStyle: explorerStyle,
        movementMode,
        audio: presentation.audioSettings,
        cardOrder,
        visual: visualSettings
      },
      personalEvents: initialPlayerContinuity?.personalEvents ?? [],
      canonicalCursor: livingWorld.snapshot
        ? {
            worldId: "wilds:global:v3",
            revision: livingWorld.snapshot.revision,
            eventId: livingWorld.snapshot.cursor?.eventId ?? null
          }
        : initialPlayerContinuity?.canonicalCursor ?? { worldId: "wilds:global:v3", revision: 0, eventId: null },
      receipts: initialPlayerContinuity?.receipts ?? []
    };
    const previous = scheduledSourceStateRef.current;
    scheduledSourceStateRef.current = state;
    const sourceTruthChanged = previous.inventory !== state.inventory || previous.savedPlaces !== state.savedPlaces
      || (previous.encounter.phase === "revealed" && state.encounter.phase === "idle")
      || previous.ownedWorldAdditions !== state.ownedWorldAdditions || previous.beanPurchases !== state.beanPurchases;
    playStatePublisherRef.current?.schedule({ state, continuity, onChange: onPlayStateChangeRef.current }, sourceTruthChanged);
  }, [
    cardOrder,
    explorerStyle,
    initialPlayerContinuity,
    livingWorld.snapshot,
    movementMode,
    presentation.audioSettings,
    saveRestored,
    state,
    visualSettings
  ]);

  useEffect(() => {
    const publisher = playStatePublisherRef.current;
    if (!publisher) return;
    const flush = () => { void publisher.flush().catch(() => undefined); };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", flush);
      flush();
    };
  }, []);

  useLayoutEffect(() => {
    if (!hasLiveKai || marketOnly || state.encounter.phase !== "battle_intro") return;
    const uPulse = kaiRuntimeClockRef.current?.read(performance.now(), observeWildsKaiUPulse()) ?? observeWildsKaiUPulse();
    setState((current) => applyWildsInput(current, rootWildsInputInKai({ type: "start-battle", at: kaiUPulseToISOString(uPulse) }, uPulse)));
  }, [hasLiveKai, marketOnly, state.encounter.phase]);

  // The held card is verified before "sealed". The ordinary urgent publisher
  // still checkpoints it. Neither a busy writer nor a rejected save owns the UI.
  useLayoutEffect(() => {
    const encounter = state.encounter;
    if (!hasLiveKai || marketOnly || (encounter.phase !== "emerging" && encounter.phase !== "capsule"
      && encounter.phase !== "sealed" && !(encounter.phase === "revealed" && !captureRewardAsset))) return;
    if (wasClosed) {
      setState(current => current.encounter === encounter ? applyWildsInput(current, { type: "dismiss-reveal" }) : current);
      return;
    }
    // A local throw plays through the latch while the held card is already
    // checkpointed. Reopened captures have no local throw to replay.
    if (encounter.phase === "sealed" && struggle && !cast?.origin && encounter.assetId) return;
    const uPulse = readActionKaiUPulse();
    setState(current => current.encounter === encounter
      ? advanceWildsCapturePresentation(current, uPulse) : current);
  }, [hasLiveKai, marketOnly, readActionKaiUPulse, state.encounter, captureRewardAsset, wasClosed, struggle, cast?.origin]);

  useEffect(() => {
    if (marketOnly || !worldInteractionEnabled) return;
    return installWildsWorldKeyboardInput(window, (input, immediate) => worldInputDispatcherRef.current?.(input, immediate),
      () => cameraHeadingRef.current, () => movementMode);
  }, [marketOnly, movementMode, worldInteractionEnabled]);

  const activeGrove = activeGroveId ? livingWorld.snapshot?.groves[activeGroveId] ?? null : null;
  const activeCondition = activeAsset
    ? state.adventureConditions[activeAsset.id] ?? emptyAdventureCondition(activeAsset.id)
    : null;
  const activeGroveMandate = useMemo(() => {
    if (!activeGrove || !activeAsset || !activeCondition) return null;
    const creatureHead = sha256PortableBasis(activeAsset.proof.digest);
    const creatureSubjectId = `creature:${sha256PortableBasis(activeAsset.id).slice(0, 32)}`;
    const consent = evaluateWildsCreatureConsent({
      creatureSubjectId,
      creatureHead,
      condition: {
        energy: Math.max(0, 100 - activeCondition.fatigue),
        fatigue: activeCondition.fatigue,
        injury: Math.min(100, activeCondition.injuries.length * 24),
        stress: Math.min(100, Math.round(activeCondition.fatigue * .6))
      },
      bond: 70,
      preferences: { professions: GROVE_CREATURE_PROFESSIONS, avoidHazards: [] },
      capabilities: { professions: GROVE_CREATURE_PROFESSIONS },
      safety: { risk: activeGrove.weather.hazardCues.length * 18, hazards: activeGrove.weather.hazardCues, supportAvailable: multiplayer.remotePlayers.length > 0 },
      requested: { professions: GROVE_CREATURE_PROFESSIONS, maxActions: 8 },
      kaiUPulse: kaiMoment.uPulse
    });
    if (consent.decision !== "accept") return null;
    return createWildsCreatureMandate({
      consent,
      creatureSubjectId,
      creatureHead,
      region: { x: Math.floor(activeGrove.position.x / 64), z: Math.floor(activeGrove.position.z / 64) },
      professions: GROVE_CREATURE_PROFESSIONS,
      allowedResourceIds: [activeGrove.groveId],
      maxActions: 8,
      issuedAtKaiUPulse: kaiMoment.uPulse,
      expiresAtKaiUPulse: kaiMoment.uPulse + 10_000_000
    });
  }, [activeAsset, activeCondition, activeGrove, kaiMoment.uPulse, multiplayer.remotePlayers.length]);
  const activeGrovePreviews = useMemo(() => {
    if (!activeGrove) return [];
    const emission = wildsWorldSourceEmission(livingWorld.snapshot);
    return activeGrove.availableActions.map((action) => previewWildsGroveAction({
      grove: activeGrove,
      action,
      actor: { id: ownerReceizId, head: sha256PortableBasis(ownerReceizId) },
      ...(activeGroveMandate ? { mandate: activeGroveMandate } : {}),
      weather: activeGrove.weather,
      moment: kaiMoment,
      emission
    }));
  }, [activeGrove, activeGroveMandate, kaiMoment, livingWorld.snapshot, ownerReceizId]);
  const activeGroveActions = useMemo<WildsGroveExperienceAction[]>(() => activeGrovePreviews.map((preview) => ({
    action: preview.action,
    valid: preview.valid,
    reason: preview.valid ? null : groveReason(preview.reasons[0]),
    consequence: groveConsequence(preview.action),
    amountPhiMicro: preview.emission.amountPhiMicro
  })), [activeGrovePreviews]);
  const walletSourceLots = useMemo(() => selectWildsWalletSourceLotsV128({world: livingWorld.snapshot, ownerReceizId,
    availableMembers: walletSourceProjection.availableMembers, lockedMemberIds: walletSourceProjection.lockedMemberIds}), [livingWorld.snapshot, ownerReceizId, walletSourceProjection]);
  const availableMaterialLots = walletSourceLots.materialLots;
  const availableWalletResourceLots = walletSourceLots.resourceLots;
  const walletVisible = exclusiveOwner === "wallet";
  // A transport/status update does not change material custody. Keep the
  // ledger input stable so it cannot re-project all sources on every reply.
  const walletLedgerLots = useMemo(() => {
    if (!walletVisible || !livingWorld.snapshot) return [];
    const world = livingWorld.snapshot;
    return Object.values(world.materialLots ?? {}).filter(lot =>
      sameWildzPlayerCoordinate(wildsMaterialCustodian(world, lot), ownerReceizId));
  }, [walletVisible, livingWorld.snapshot, ownerReceizId]);
  const walletPackagedResourceUnits = useMemo(() => !walletVisible ? 0 : Object.values(livingWorld.snapshot?.resourcePackages ?? {})
    .filter(record => record.status !== "unpacked" && sameWildzPlayerCoordinate(record.ownerReceizId, ownerReceizId))
    .reduce((total, record) => total + record.package.members.reduce((units, member) => units + (member.kind === "resource" ? member.resourceLot.quantity : 1), 0), 0), [walletVisible, livingWorld.snapshot?.resourcePackages, ownerReceizId]);
  const walletResourceCards = useMemo(() => [...resourceExchange.cards, ...walletSourceProjection.cards.filter(card => card.ownerHandle === walletTradeOwnerHandle && card.kind !== "sent" && (card.kind !== "unpacked" || card.unpackable))], [resourceExchange.cards, walletSourceProjection.cards, walletTradeOwnerHandle]);
  // Build display rows only on Market demand. Reuse them across status updates
  // until any inventory or custody input changes. Qualification still opens the source.
  marketReadSelectionsRef.current = useMemo(() => {
    let rows: readonly WildsWalletAssetSendSelection[] | undefined;
    return () => rows ??= projectWildzMarketHeldSelectionsV128({cards: state.inventory,
      canOperate: card => canOperateWildzCrewCard(card, ownerReceizId, crewCustody),
      nourishment: walletVisibleNourishment, materialLots: availableMaterialLots, resourceLots: availableWalletResourceLots, resourceCards: walletResourceCards});
  }, [state.inventory, ownerReceizId, crewCustody, walletVisibleNourishment, availableMaterialLots, availableWalletResourceLots, walletResourceCards]);
  const walletSourcePackedUnits = useMemo(() => !walletVisible ? 0 : currentWalletSourceRows.filter(row => row.currentOwnerHandle === row.ownerHandle && row.kind !== "unpacked" && row.kind !== "sent").reduce((total, row) => total + row.memberRefs.reduce((units, member) => units + member.quantity, 0), 0), [walletVisible, currentWalletSourceRows]);
  const { stewardMaterials, atlasBuildBudget } = useMemo(() => {
    const counts = { hay: 0, timber: 0, stone: 0 };
    const units: Record<string, number> = {};
    for (const { kind, quantity } of availableMaterialLots) {
      if (kind === "hay" || kind === "timber" || kind === "stone") counts[kind]++;
      units[kind] = (units[kind] ?? 0) + quantity;
    }
    return { stewardMaterials: counts, atlasBuildBudget: units };
  }, [availableMaterialLots]);
  const atlasPlacement = atlasBuildPlacement?.ownerId === ownerReceizId ? atlasBuildPlacement : null;
  const atlasPlanningActive = atlasBuildOpen && (mapOpen || atlasBuildCommitting.current);
  const atlasBuildSite = atlasPlacement?.site;
  const atlasBuildRegion = atlasBuildSite ? wildsDiscoverySiteRegionForPosition(atlasBuildSite) : null;
  const atlasRegionX = atlasBuildRegion?.x, atlasRegionZ = atlasBuildRegion?.z;
  const atlasSitePhysical = useMemo(() => {
    if (!atlasPlanningActive || atlasRegionX === undefined || atlasRegionZ === undefined) return undefined;
    return composeWildsConstructionTerrain(composeWildsInteriorConstruction(composeWildsBurrowPhysical(
      appendWildsDiscoveryVisualSolids(admitWildsDiscoveryPhysicalNeighborhood(atlasRegionX, atlasRegionZ,atlasBuildSite?.origin)), worldGeometry?.burrows), worldGeometry,atlasBuildSite?.origin), constructionTerrainPads);
  }, [atlasPlanningActive, atlasRegionX, atlasRegionZ, worldGeometry, constructionTerrainPads,atlasBuildSite?.origin]);
  const activeAtlasContext = useMemo(() => {
    if (!atlasPlanningActive || !atlasBuildSite || !atlasSitePhysical) return null;
    void creationWorldSnapshot;
    const { x, z, yaw, origin } = atlasBuildSite;
    const spaceId = "wildz.space.outer.v1";
    const elevation = sampleWildsConstructionTerrainAt(constructionTerrainPads, x, z, sampleWildsBuildGround(x, z,origin).elevation);
    return projectActiveCreationContext({ active: true,
      context: { worldId: "wilds:global:v3", spaceId, pose: { position: wildsBuildGroundPoint({ x, z, y: elevation,...(origin?{origin}:{}) }, spaceId, elevation), yaw },
        budget: atlasBuildBudget, techniques: [], quality: qualityProfile.tier === "low" ? "low" : "high" },
      world: readAtlasWorldSource,
      physical: { projections: creationPhysical.projections, obstacles: livingScenery, sites: atlasSitePhysical }
    });
  }, [atlasPlanningActive, atlasBuildSite, atlasSitePhysical, constructionTerrainPads, atlasBuildBudget, qualityProfile.tier,
    readAtlasWorldSource, creationWorldSnapshot, creationPhysical.projections, livingScenery]);
  if (activeAtlasContext) atlasCreationContextRef.current = { ownerId: ownerReceizId, context: activeAtlasContext };
  else if (!atlasBuildOpen || atlasCreationContextRef.current?.ownerId !== ownerReceizId) atlasCreationContextRef.current = null;
  const atlasContext = atlasCreationContextRef.current?.context;
  const closeAtlasBuild = useCallback(() => {
    if (atlasBuildCommitting.current) return;
    setAtlasBuildOpen(false);
    setAtlasBuildMoving(false);
  }, []);
  const setAtlasBuildCommitting = useCallback((busy: boolean) => { atlasBuildCommitting.current = busy; }, []);
  const setAtlasBuildSite = (site: WildsAtlasBuildSite) => {
    if (state.player.origin) site = {...site,origin:state.player.origin};
    if (atlasBuildCommitting.current || !wildsExplorationContainsWorld(state.explorationAtlas, site)) return;
    setAtlasBuildMoving(false);
    setAtlasBuildPlacement(current => {
      const prior = current?.ownerId === ownerReceizId ? current : null;
      if (prior && prior.site.x === site.x && prior.site.z === site.z && prior.site.yaw === site.yaw) return current;
      return { ownerId: ownerReceizId, site, past: prior ? [...prior.past.slice(-31), prior.site] : [] };
    });
  };
  const undoAtlasBuildSite = () => {
    if (atlasBuildCommitting.current) return;
    setAtlasBuildMoving(false);
    setAtlasBuildPlacement(current => {
      const site = current?.past.at(-1);
      if (!site || current?.ownerId !== ownerReceizId || !wildsExplorationContainsWorld(state.explorationAtlas, site)) return current;
      return { ownerId: ownerReceizId, site, past: current.past.slice(0, -1) };
    });
  };
  const commitCreation = useCallback(async (surface: "world" | "atlas", ...[definition, plan, workerIds, selected, context]: Parameters<NonNullable<CreationSessionProps["commit"]>>) => {
    const pending = creationCommitContexts.current;
    if (pending.has(plan.digest)) return { status: "rejected" as const, reason: "This build is already in progress.", writes: 0 as const };
    if (context) pending.set(plan.digest, { surface, context });
    try { return await creationController.commit(definition, plan, workerIds, selected); }
    finally { pending.delete(plan.digest); }
  }, [creationController]);
  const commitAtlasBuild = useCallback<NonNullable<CreationSessionProps["commit"]>>((...args) => {
    atlasBuildCommitting.current = true;
    return commitCreation("atlas", ...args);
  }, [commitCreation]);
  const validateAtlasBuild = useCallback<NonNullable<CreationSessionProps["validatePlacement"]>>((plan, definition) => (
    atlasContext && !suppliedCreationController && state.siteSpace.spaceId === atlasContext.spaceId
      ? localCreation.controller.validatePlacement(plan, atlasContext, definition) : null
  ), [atlasContext, suppliedCreationController, state.siteSpace.spaceId, localCreation.controller]);
  const stewardWorkMeters = useMemo(() => projectWildsWorkCapabilityMeters(activeAsset ?? null, activeCondition), [activeAsset, activeCondition]);
  const continuousBuilder = useWildsContinuousBuilder({ spaceId:state.siteSpace.spaceId, world: livingWorld, owner: ownerReceizId, player: state.player, lots: availableMaterialLots, feedback: showWorldFeedback });
  const {x: playerX, z: playerZ, origin: playerOrigin} = state.player;
  const nearbyFunctionalPieces = useMemo(() => continuousBuilder.localComponents.filter(component =>
    (component.kind === "workshop" || component.kind === "storage")
    && sameWildzPlayerCoordinate(component.ownerReceizId, ownerReceizId)
    && worldDistance(component.transform.position, {x:playerX, z:playerZ, origin:playerOrigin}) <= 6),
  [continuousBuilder.localComponents, ownerReceizId, playerX, playerZ, playerOrigin]);
  const queryStructures = useMemo(() => indexWildsPoints(Object.values(worldGeometry?.structures ?? {})
    .filter(structure => sameWildzPlayerCoordinate(structure.ownerReceizId, ownerReceizId)), structure => projectWorldPoint(structure.position, playerOrigin)!),
  [worldGeometry?.structures, ownerReceizId, playerOrigin]);
  const ownedStructures = queryStructures(state.player, 6);
  const querySites = useMemo(() => indexWildsPoints(visibleBuildings(Object.values(livingWorld.snapshot?.constructionSites ?? {})
    .filter(site => site.stage !== "complete"),state.player.origin), site => site.position), [livingWorld.snapshot?.constructionSites,state.player.origin]);
  const availableBed = useMemo(() => livingWorld.snapshot && !state.battle && aerialMode === "ground" && aquaticPresentation.mode !== "swim"
    ? selectWildsBedAtPlayer(livingWorld.snapshot, state.player, state.siteSpace) : null,
  [livingWorld.snapshot, state.battle, state.player, state.siteSpace, aerialMode, aquaticPresentation.mode]);
  const bedObservationKaiUPulse=Math.max(kaiUPulse,state.playerBreaths?.lastKaiUPulse??0);
  const availableCreationBed = useMemo(() => creationController.snapshot().revision === creationPhysical.revision && !state.battle && aerialMode === 'ground' && aquaticPresentation.mode !== 'swim'
    ? selectCreationBedAtPlayer(creationController.snapshot, state.player, state.siteSpace, ownerReceizId, bedObservationKaiUPulse) : null,
  [creationController, creationPhysical, state.battle, state.player, state.siteSpace, ownerReceizId, bedObservationKaiUPulse, aerialMode, aquaticPresentation.mode]);
  const sleepingInBed = state.playerBreaths?.mode === 'bed' && Boolean(
    availableBed && state.playerBedRest?.componentId === availableBed.component.componentId && state.playerBedRest.componentHead === availableBed.head
    || availableCreationBed && state.playerBedRest?.instanceId === availableCreationBed.instanceId && state.playerBedRest.nodeId === availableCreationBed.nodeId && state.playerBedRest.componentHead === availableCreationBed.head);
  // An unresolved future checkpoint gets one retry when the display clock
  // catches up, rather than publishing bed reconciliation on every tick.
  const unresolvedBedClockReady=state.playerBreaths?.mode==='bed'&&!sleepingInBed&&kaiUPulse>=state.playerBreaths.lastKaiUPulse;
  const sleepHere = () => {
    if (aerialStateRef.current.mode !== "ground" || verticalTraversalRef.current.layer !== "ground" || aquaticPresentation.mode !== "land") {
      showWorldFeedback("Find dry ground to sleep.");
      return;
    }
    if (availableCreationBed) dispatch({ type: 'rest', creationBed: availableCreationBed });
    else if (availableBed) dispatch({ type: 'rest', bed: availableBed });
    else dispatch({ type: 'sleep' });
  };
  useEffect(() => {
    // A physical source change is meaningful; display-clock ticks never publish this state.
    if (marketOnly) return;
    if (!hasLiveKai || !livingWorld.snapshot || state.playerBreaths?.mode !== "bed" || sleepingInBed) return;
    setState(current => {
      const observationKai=Math.max(readActionKaiUPulse(),current.playerBreaths?.lastKaiUPulse??0);
      const created=selectCreationBedAtPlayer(creationController.snapshot,current.player,current.siteSpace,ownerReceizId,observationKai);
      const manual=livingWorld.snapshot?selectWildsBedAtPlayer(livingWorld.snapshot,current.player,current.siteSpace):null;
      const marker=current.playerBedRest;
      const bedAvailable=Boolean(marker&&(created&&marker.instanceId===created.instanceId&&marker.nodeId===created.nodeId&&marker.componentHead===created.head
        ||manual&&marker.componentId===manual.component.componentId&&marker.componentHead===manual.head));
      return reconcileWildsBedRest(current,{worldReady:Boolean(livingWorld.snapshot),creationReady:creationRestorationReady,bedAvailable,
        restoredFloorY:creationRestorationReady&&marker?restoredCreationBedFloor(creationController.snapshot,marker,current.player,current.siteSpace.spaceId,ownerReceizId,observationKai):null,
        readKai:readActionKaiUPulse});
    });
  }, [hasLiveKai, marketOnly, livingWorld.snapshot, sleepingInBed, unresolvedBedClockReady, state.playerBreaths?.mode, creationRestorationReady, creationController, ownerReceizId, readActionKaiUPulse]);

  const nearbyStewardWorkbench = useMemo(() => ownedStructures.find(structure => structure.blueprint === "steward-workbench" && worldDistance(structure.position, state.player) <= 6)
    ?? nearbyFunctionalPieces.filter(component => component.kind === "workshop").map(component => resolveWildsConstructionFunction(livingWorld.snapshot!, component.componentId, "workshop")).find(Boolean) ?? null, [livingWorld.snapshot, ownedStructures, nearbyFunctionalPieces, state.player]);
  const nearbyTrailCache = useMemo(() => ownedStructures.find(structure => structure.blueprint === "trail-cache" && worldDistance(structure.position, state.player) <= 6)
    ?? nearbyFunctionalPieces.filter(component => component.kind === "storage").map(component => resolveWildsConstructionFunction(livingWorld.snapshot!, component.componentId, "storage")).find(Boolean) ?? null, [livingWorld.snapshot, ownedStructures, nearbyFunctionalPieces, state.player]);
  const nearbySiteView = nearestWildsVisible(querySites(state.player, 7), state.player, 7,
    (left, right) => left.siteId.localeCompare(right.siteId))?.candidate ?? null;
  const nearbyConstructionSite = nearbySiteView ? livingWorld.snapshot?.constructionSites[nearbySiteView.siteId] ?? null : null;
  const selectLivingSite = useMemo(() => indexNearestWildsVisible(Object.values(livingWorld.snapshot?.sites ?? {})
    .filter(site => Boolean(site.bossId) && site.phase !== "memorialized" && site.phase !== "expired"), site => site.radius + 8), [livingWorld.snapshot?.sites]);
  const selectEcologySite = useMemo(() => indexNearestWildsVisible(Object.values(livingWorld.snapshot?.ecologySites ?? {})
    .filter(site => site.phase === "foreshadowed" || site.phase === "discovered" || site.phase === "active"), site => site.radius), [livingWorld.snapshot?.ecologySites]);
  const selectGrove = useMemo(() => indexNearestWildsVisible(Object.values(livingWorld.snapshot?.groves ?? {}),
    16, (left, right) => left.groveId.localeCompare(right.groveId)), [livingWorld.snapshot?.groves]);
  const stewardTools = useMemo(() => Object.values(livingWorld.snapshot?.stewardTools ?? {}).filter((tool) => sameWildzPlayerCoordinate(tool.ownerReceizId, ownerReceizId)), [livingWorld.snapshot?.stewardTools, ownerReceizId]);
  const storedStewardLots = useMemo(() => Object.entries(livingWorld.snapshot?.storedMaterialLots ?? {})
    .filter(([, cacheId]) => cacheId === nearbyTrailCache?.structureId)
    .map(([lotId]) => livingWorld.snapshot?.materialLots[lotId]).filter(Boolean), [livingWorld.snapshot?.materialLots, livingWorld.snapshot?.storedMaterialLots, nearbyTrailCache?.structureId]);
  const stewardCraft = useMemo(() => projectWildsStewardCraft({
    activeCreatureName: activeAsset?.manifest.name ?? activeCard.name,
    materialLots: availableMaterialLots,
    pending: Boolean(livingWorld.pendingCommand),
    selectedBlueprintId: stewardPlacementMode,
    workMeters: stewardWorkMeters
  }), [activeAsset?.manifest.name, activeCard.name, availableMaterialLots, livingWorld.pendingCommand, stewardPlacementMode, stewardWorkMeters]);

  // Sample only when a question needs these facts. No world or vault scan
  // during motion. The current leader and the equipped pack are all we need.
  const observeTrail = (question:ReturnType<typeof trailQuestion>, place?:string) => {
    if (!activeAsset || !question || (!isTrailGuidance(question) && !["build","climb","route","look"].includes(question))) return;
    const facts:TrailObservation[] = [];
    if (question==="fire") {
      const status=trailStatus(camp,trailConditions);
      if (!trailConditions.handsFree) facts.push("hands-busy");
      if (!status.dry) facts.push("need-dry-ground");
      if (status.torch) facts.push("torch-lit");
      if (status.near) facts.push("fire-near");
      else if (fire && trailConditions.outdoors) facts.push("fire-away");
      else if (camp.kindling) facts.push("has-kindling");
      return facts;
    }
    if (state.siteSpace.spaceId !== "wildz.space.outer.v1") return ["indoors"] as TrailObservation[];
    if (place==="in flight" || aerialMode!=="ground") facts.push("in-flight");
    if (place==="mountain summit") facts.push("summit");
    if (homeNearby) facts.push("home-nearby");
    if (nearbyStewardWorkbench) facts.push("workbench-nearby");
    if (nearbyTrailCache) facts.push("cache-nearby");
    if (question==="route" || question==="look" || isTrailGuidance(question)) {
      if (state.encounter.phase==="searching") facts.push("searching");
      const hint=projectWildsDiscoveryHint(state.encounter);
      if (hint) facts.push(`hint-${hint.medium}`);
      if (trackedDestination) facts.push("tracked-point");
      if (question==="look" && !hint && !facts.includes("in-flight")) {
        const {surface}=sampleWildsTerrain(state.player.x,state.player.z,frameShape(state.player.x,state.player.z,state.player.origin));
        facts.push(surface==="deep-water" || surface==="shallow-water" ? surface : `ground-${surface}`);
      }
      return facts;
    }
    const terrain=sampleWildsTerrain(state.player.x,state.player.z,frameShape(state.player.x,state.player.z,state.player.origin));
    if (terrain.traversal.some(item=>item.kind==="climb")) facts.push("steep");
    if (question==="climb") {
      if (recentTrailContact(state.player,activeAsset.id,kaiUPulse)?.kind==="climb") facts.push("climb-contact");
      if (activeTraversalCapabilities.includes("climb")) facts.push("can-climb");
      else if (activeCondition && projectWildsTraversalCapabilities(activeAsset,activeCondition).source.climbing)
        facts.push("needs-rest-to-climb");
      if (trailSupportCards.some(card=>projectWildsTraversalCapabilities(card,
        state.adventureConditions[card.id] ?? emptyAdventureCondition(card.id)).capabilities.includes("climb")))
        facts.push("climber-in-pack");
      return facts;
    }
    if (nearbyConstructionSite) facts.push("work-in-progress");
    const water=!!wildsTerrainWaterSurface(terrain.elevation);
    if (water) {
      facts.push("water");
      if (projectWildsStewardPlacement({actorPosition:state.player,point:state.player,blueprintId:"trail-bridge"}).valid)
        facts.push("bridge-site");
    }
    for (const plan of stewardCraft.blueprints) {
      if (plan.state==="ready") {
        facts.push(plan.id==="trail-shelter" ? "shelter-materials" : plan.id==="trail-cache" ? "cache-materials"
          : plan.id==="trail-bridge" ? "bridge-materials" : "workbench-materials");
      }
      if (plan.id==="trail-shelter") {
        if (plan.missing.timber) facts.push("need-timber");
        if (plan.missing.stone) facts.push("need-stone");
      }
    }
    if (water || facts.includes("in-flight") || nearbyConstructionSite || facts.includes("summit") || facts.includes("steep")) return facts;
    const wanted=facts.includes("need-timber") ? "timber" : facts.includes("need-stone") ? "stone" : null;
    if (wanted && constructionSourcesNear(state.player).some(source=>{
      const {x,z}=source.position;
      if (source.kind!==wanted || Math.hypot(x-state.player.x,z-state.player.z)>5.5 ||
        retiredClearanceSources.has(source.sourceId) || wildsResourceCleared(source,sitePhysical.sceneryClearance)) return false;
      const harvested=livingWorld.snapshot?.harvestedSources[source.sourceId];
      return projectWildsResourceAvailability(source,{admittedHarvestedCapacity:harvested?.harvestedCapacity??0,
        lastHarvestKaiPulse:harvested?.lastHarvestKaiPulse??"0",currentKaiPulse:String(kaiUPulse)}).availableCapacity>0;
    })) facts.push(wanted==="timber" ? "timber-nearby" : "stone-nearby");
    return facts;
  };

  const burrowBuilder = useWildsBurrowBuilder({world:livingWorld,physical:sitePhysical,space:state.siteSpace,player:state.player,owner:ownerReceizId,card:activeAsset,feedback:showWorldFeedback,onDig:()=>{spendWorldCapability("burrow");},onEnter:(siteKey)=>dispatch({type:"site-portal",direction:"enter",siteKey,siteRuntime})});
  const selectLivingBuildPiece = (kind: Parameters<typeof continuousBuilder.selectKind>[0]) => {
    beginWorldActionFeedback(); burrowBuilder.close(); setConstructionFocus(null);
    setStewardPlacementMode(null); setStewardPlacementPreview(null);
    continuousBuilder.begin(); continuousBuilder.selectKind(kind);
    dispatchStageOverlay({ type: "panel", key: null });
  };
  manualCreationAction.current=()=>selectLivingBuildPiece(continuousBuilder.kind);
  const openLivingConstruction = (focus: "tools" | "storage" | null = null) => {
    continuousBuilder.close(); setConstructionFocus(focus);
    dispatchStageOverlay({ type: "panel", key: "construction" });
  };
  const [camp,setCamp]=useState(emptyCamp);
  const torchRequest=useRef(false);
  const [lighting,setLighting]=useState(false);
  const stick=useMemo(()=>availableMaterialLots.find(lot=>lot.kind==="timber"),[availableMaterialLots]);
  const [campNotice,setCampNotice]=useState("");
  const [campOpen,setCampOpen]=useState(false);
  const earned=useMemo(()=>earnedFlashlight({
    achievements:state.achievements,completedMissionIds:state.completedMissionIds
  }),[state.achievements,state.completedMissionIds]);
  const wet=state.siteSpace.flooded || aquaticPresentation.mode==="swim";
  const trailConditions={
    now:kaiMoment.uPulse, earned, wet,
    position:{...state.player,y:Math.max(state.siteSpace.position.y,aquaticPresentation.terrainElevation)},
    outdoors:state.siteSpace.spaceId==="wildz.space.outer.v1" && !playerStructureSupport,
    grounded:aerialMode==="ground" && verticalReadout.layer==="ground",
    handsFree:!heldCreationEquipment && !state.battle && !["bed","sleep"].includes(state.playerBreaths?.mode??"")
  };
  const {fire:burningFire,hand,near:nearFire}=trailStatus(camp,trailConditions);
  const fire=useMemo(()=>burningFire && projectWorldPoint(burningFire,state.player.origin),[burningFire,state.player.origin]);
  useEffect(()=>{setCamp(emptyCamp);setCampNotice("");setCampOpen(false);},[ownerReceizId,character.digest]);
  useEffect(()=>{
    if(wet) setCamp(current=>current.torchUntil?{...current,torchUntil:0}:current);
  },[wet]);
  useEffect(()=>{
    if(destination?.fireUntil && destination.fireUntil!==fire?.until)
      setTrackedDestination(current=>current?.fireUntil===destination.fireUntil ? null : current);
  },[destination?.fireUntil,fire?.until]);
  async function campAction(action:CampAction, ember=false){
    if (torchRequest.current) return;
    if((action==="build" || action==="light") && !hasLiveKai){
      showWorldFeedback("Reconnect to resume Kai time.");
      return;
    }
    if (action==="light") {
      if(!stick || hand==="torch" || !nearFire || applyCampAction(camp,trailConditions,action)===camp)return;
      torchRequest.current=true;
      setLighting(true);
      try {
        await livingWorld.lightTorch(stick.lotId,stick.head);
        setCamp(current=>current.fire===camp.fire ? applyCampAction(current,trailConditions,action) : current);
        setCampNotice("");
        setCampOpen(true);
        if(commandPanelOpen) dispatchStageOverlay({type:"dismiss"});
      } catch {
        setCampNotice("Couldn’t light the stick. Check your timber and try again.");
      } finally {
        torchRequest.current=false;
        setLighting(false);
      }
      return;
    }
    // Prefer the open sight line beside the explorer's shoulder. The same
    // ring and headroom checks still apply to every fallback site.
    const site=action==="build"?findFireSite(trailConditions.position,
      cameraRelativeMovement({x:.6,z:-.8},cameraHeadingRef.current),(x,z)=>{
        const natural=frameHeight(x,z,state.player.origin);
        const y=wildsSiteRuntimeGroundY(siteRuntime,state.siteSpace.spaceId,x,z,natural);
        const sample=writeWildsSiteRuntimeCamera({floorY:0,ceilingY:Infinity,flooded:false,waterSurfaceY:NaN},
          siteRuntime,state.siteSpace.spaceId,x,y,z);
        return wildsTerrainWaterSurface(y) || wildsSiteRuntimeCameraIsFlooded(sample) ? null : y;
      },playerHeadroomIsClear):undefined;
    const kit=ember && !camp.kindling ? applyCampAction(camp,trailConditions,"gather") : camp;
    const next=applyCampAction(kit,trailConditions,action,site);
    if (ember && next===kit) {
      showWorldFeedback("Find a clear patch of level, dry ground and free your hands.");
      return;
    }
    setCampNotice(next===camp?"Find a clear patch of level, dry ground and try again.":"");
    if(action==="build" || (next!==camp && action==="gather")) {
      setCampOpen(true);
      if(commandPanelOpen) dispatchStageOverlay({type:"dismiss"});
    }
    if(next===camp) return;
    setCamp(next);
    if(action==="douse") setCampOpen(false);
    if(action==="build" && next.fire && next.fire!==camp.fire) {
      const spot=next.fire;
      const subjectId="fire:"+spot.until+":"+(spot.origin ? worldCoordinate(spot,"x",true)+":"+worldCoordinate(spot,"z",true) : spot.x+":"+spot.z);
      for(const card of trailPack) {
        if (crewPreferences?.byAssetId[card.id] === "roam") continue;
        rememberJourney({kind:"camp",subjectId,
        companionId:card.id,companionName:card.manifest.name,label:"Lit a bonfire together",position:spot});
      }
    }
  }
  function placementPoint(point: CreationCompileContext["pose"]["position"], spaceId: string) {
    const deck = creationNavigation && creationFloorSupportAt(creationNavigation,spaceId,state.siteSpace.position);
    // Aim on the explorer's storey even when the first ray hits a lower
    // floor through a cutaway. The preview validates the whole footprint.
    if (deck) return {...point,y:deck.deckY};
    return wildsBuildGroundPoint(point,spaceId,sampleWildsConstructionTerrainAt(constructionTerrainPads,
      point.x,point.z,sampleWildsBuildGround(point.x,point.z,state.player.origin).elevation));
  }
  const openWorldCreationPanel = (starterPrompt?: string) => {
    continuousBuilder.close(); burrowBuilder.close(); dispatchStageOverlay({ type: 'dismiss' });
    setShowcasePanelId(null);
    setShowcaseStarterPrompt(starterPrompt);
    const forward = cameraRelativeMovement({ x: 0, z: -3 }, cameraHeadingRef.current);
    const point = { ...state.player,x: state.player.x + forward.x, y: state.siteSpace.position.y, z: state.player.z + forward.z };
    setCreationContext({ worldId: 'wilds:global:v3', spaceId: state.siteSpace.spaceId,
      pose: { position: placementPoint(point, state.siteSpace.spaceId), yaw: 0 },
      budget: { ...stewardMaterials }, techniques: [], quality: qualityProfile.tier === 'low' ? 'low' : 'high' });
    setCreationOpen(true);
  };

  const explainWork = (family: WildsVisibleWorkFamily, depleted = false) => {
    const response = explainWildsWorkLimit(activeAsset, activeCondition, family, depleted);
    showWorldFeedback(response.message, true);
    if (response.reason && activeAsset) workReply.request(activeAsset.id, response.reason, performance.now());
  };

  const gatherStewardResource = async (source: WildsResourceSource, admittedHudAction = false) => {
    if(retiredClearanceSources.has(source.sourceId)){showWorldFeedback("This source was cleared. Collect its remaining contents beside the property.");return;}
    if ((!admittedHudAction && !canUseWorldStage()) || livingWorld.pendingCommand || harvestPendingRef.current) {
      if (admittedHudAction) showWorldFeedback("Your current work is settling. The satchel count will update here before the next source can be gathered.");
      return;
    }
    beginWorldActionFeedback();
    if (Math.hypot(source.position.x - state.player.x, source.position.z - state.player.z) > 5.5) {
      showWorldFeedback(`Move beside the ${source.kind === "timber" ? "tree" : source.kind === "hay" ? "hay patch" : "stone"}, then tap it to gather.`);
      return;
    }
    try {
      const partner = selectWildsResourceWorkPartner(state.inventory, state.adventureConditions, source.requirements.creature, activeAsset?.id);
      const partnerCondition = partner ? state.adventureConditions[partner.id] ?? emptyAdventureCondition(partner.id) : null;
      if (source.kind !== "hay" && !partner) {
        explainWork(source.kind === "stone" ? "quarry" : "lumber");
        return;
      }
      if (partner && partner.id !== activeAsset?.id) {
        setState((current) => applyWildsInput(current, { type: "select-asset", assetId: partner.id, kaiUPulse }));
      }
      const current = livingWorld.snapshot?.harvestedSources[source.sourceId] ?? initialWildsHarvestedSourceState(source);
      const availability = projectWildsResourceAvailability(source, {
        admittedHarvestedCapacity: current.harvestedCapacity,
        lastHarvestKaiPulse: current.lastHarvestKaiPulse,
        currentKaiPulse: String(kaiUPulse)
      });
      if (availability.clockPending) {
        showWorldFeedback("This resource has a newer update. Wait a moment, then gather again.");
        return;
      }
      if (availability.availableCapacity === 0) {
        const remainingMicroPulses = availability.nextChangeKaiPulse
          ? BigInt(availability.nextChangeKaiPulse) - BigInt(kaiUPulse)
          : 0n;
        const remainingSeconds = Math.max(1, Number(remainingMicroPulses > 0n ? remainingMicroPulses / 1_000_000n : 0n));
        const minutes = Math.floor(remainingSeconds / 60);
        const seconds = remainingSeconds % 60;
        const wait = minutes > 0 ? `${minutes}m ${seconds.toString().padStart(2, "0")}s` : `${seconds}s`;
        const sourceLabel = source.kind === "timber" ? "tree" : source.kind === "hay" ? "hay patch" : "stone";
        showWorldFeedback(`This ${sourceLabel} needs ${wait} to recover.`);
        return;
      }
      const mandate = partner && partnerCondition
        ? createHarvestMandate(source, partner, partnerCondition, exactCompanionProgress(state, partner).bond, kaiUPulse, multiplayer.remotePlayers.length > 0)
        : undefined;
      let partnerAdmission = partner === activeAsset ? cardAdmission : null;
      if (partner && partner !== activeAsset) {
        try {
          partnerAdmission = createWildzVaultCardMembershipProof(currentVaultAdmission, partner);
        } catch {
          partnerAdmission = null;
        }
      }
      workReply.clear();
      const workStartedAtMs = performance.now();
      // Hay retains its existing hand-gathered proof. A rested companion can
      // present the trip without inventing another contributor or harvest.
      const presentationPartner = partner ?? (source.kind === "hay" && activeAsset && activeCondition
        && activeCondition.life !== "dead" && !activeCondition.retiredAt && activeCondition.fatigue < 85
        && activeCondition.injuries.length < 4 ? activeAsset : null);
      const arrival = { atMs: null } as { atMs: number | null };
      const workKind = source.kind === "hay" ? "hay" : source.kind === "timber" ? "timber" : "stone";
      presentation.prepareContact(harvestRecordings[workKind]);
      setActiveWorkSource(presentationPartner ? { arrival, assetId: presentationPartner.id, sourceId: source.sourceId,
        kind: workKind, position: source.position,
        startedAtMs: workStartedAtMs, settledAtMs: null, onContact: presentation.playContact,
        onComplete: () => setActiveWorkSource(active => active?.startedAtMs === workStartedAtMs ? null : active) } : null);
      const priorAwards = livingWorld.snapshot?.stewardPhiAwards;
      markPlaytest("harvest", "start");
      harvestPendingRef.current = true;
      const projection = await livingWorld.harvestMaterial(source, current.head, state.player, mandate, partner ? { card: partner, cardAdmission: partnerAdmission } : null);
      markPlaytest("harvest", "success");
      if (!presentationPartner) presentation.playContact(harvestSound(workKind, 0));
      rememberJourney({ kind: "harvest", subjectId: source.sourceId, companionId: partner?.id, companionName: partner?.manifest.name, label: partner ? `Gathered ${source.kind} together` : `Gathered ${source.kind}`, position: source.position });
      if (partner) dispatch({ type: "record-steward-work", assetId: partner.id });
      // Save/credit remains immediate. The existing frame loop separately finishes
      // the physical approach, work gesture and return without holding admission.
      const settledAtMs = performance.now();
      setActiveWorkSource((active) => active?.startedAtMs === workStartedAtMs ? { ...active, settledAtMs } : active);
      const award = priorAwards === projection.stewardPhiAwards ? undefined
        : Object.values(projection.stewardPhiAwards).find(candidate => !priorAwards || !Object.hasOwn(priorAwards, candidate.awardId));
      const awardMessage = award ? `+Φ${formatWildsPhiExact(award.amountPhiMicro)} earned · ` : "";
      let satchelCount = 0;
      for (const id in projection.materialLots) {
        if (!Object.hasOwn(projection.materialLots, id)) continue;
        const lot = projection.materialLots[id]!;
        if (lot.kind === source.kind && !projection.consumedMaterialLots[lot.lotId]
          && !projection.storedMaterialLots[lot.lotId] && !projection.reservedMaterialLots[lot.lotId]
          && sameWildzPlayerCoordinate(wildsMaterialCustodian(projection, lot), ownerReceizId)) satchelCount++;
      }
      showWorldFeedback(`${awardMessage}+1 ${source.kind} · Satchel ${satchelCount}. ${partner ? `${partner.manifest.name} helped and spent 3% capacity.` : ""}`);
    } catch (error) {
      markPlaytest("harvest", "failure");
      setActiveWorkSource((active) => active?.sourceId === source.sourceId ? null : active);
      handleStoryCommandError(error, "Gathering stopped. Check your satchel before trying again.");
    } finally {
      harvestPendingRef.current = false;
    }
  };

  const gatherNearestStewardResource = async (family: WildsVisibleWorkFamily | "gather") => {
    if (livingWorld.pendingCommand) {
      showWorldFeedback("Your current work is settling. The satchel count will update here before the next source can be gathered.");
      return;
    }
    if (state.siteSpace.spaceId !== "wildz.space.outer.v1") {
      showWorldFeedback("Return to the open world to gather living materials.");
      return;
    }
    if (family === "gather" && aerialStateRef.current.mode !== "ground") {
      showWorldFeedback("Land beside a hay patch to gather it.");
      return;
    }
    const available = (source: WildsResourceSource) => {
      if (retiredClearanceSources.has(source.sourceId) || wildsResourceCleared(source, sitePhysical.sceneryClearance)) return false;
      const harvested = livingWorld.snapshot?.harvestedSources[source.sourceId];
      return (harvested ? projectWildsResourceAvailability(source, {
        admittedHarvestedCapacity: harvested.harvestedCapacity,
        lastHarvestKaiPulse: harvested.lastHarvestKaiPulse,
        currentKaiPulse: String(kaiUPulse)
      }).availableCapacity : source.capacity) > 0;
    };
    const destination = family === "gather" ? (() => {
      // Try the player's region first. Regional hay is inset by 8 m,
      // so a patch within reach cannot be beaten by a neighbouring one.
      const region = wildsResourceRegionForPosition(state.player);
      const local = projectWildsResourceRegion(region.x, region.z, state.player.origin);
      const nearby = selectNearestWildsWorkSource(local, family, state.player, 5.5, available);
      if (nearby) return nearby;
      const hay = local.filter(source => source.kind === "hay");
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        if (!dx && !dz) continue;
        try { hay.push(...projectWildsResourceRegion(region.x + dx, region.z + dz,state.player.origin).filter(source => source.kind === "hay")); }
        catch { /* Neighbouring regions outside world bounds have no sources. */ }
      }
      return selectNearestWildsWorkSource(hay, family, state.player, 1000, available);
    })() : selectNearestWildsWorkSource(constructionSourcesNear(state.player, projectWildsResourceRegion), family, state.player, 1000, available);
    const source = destination && Math.hypot(destination.position.x - state.player.x, destination.position.z - state.player.z) <= 5.5
      ? destination : null;
    // The left-side lumber/quarry controls mean “work the nearby living source.”
    // A retained clearance is a separate, location-bound action. Let a nearby
    // natural source win first so an old pickup cannot hijack the shortcut.
    if (source) {
      void gatherStewardResource(source, true);
      return;
    }
    const pile=clearancePiles.filter(pile=>(family==='lumber'?pile.kind==='timber':family==='quarry'?pile.kind==='stone':true)&&canReachWildsClearancePile(pile,nourishmentPlayer,state.siteSpace.spaceId)).sort((a,b)=>Math.hypot(a.position.x-state.player.x,a.position.z-state.player.z)-Math.hypot(b.position.x-state.player.x,b.position.z-state.player.z))[0];
    if(pile){void collectClearancePile(pile);return;}
    if(walletAssetPort){
      try{const controller=await openClearanceController();if(await controller.pending()){setClearancePending(true);showWorldFeedback('Recovering your saved clearance…');const result=await controller.resume();showWorldFeedback(result?.status==='admitted'?'Your saved resources are ready.':result?.status==='rejected'?'The pile changed. Gather again to collect what remains.':'Your saved resources are still pending. Make room in the food pack and try again here.');setClearancePending(false);return;}}
      catch(error){setClearancePending(false);showWorldFeedback(error instanceof Error?error.message:'Your saved resources are pending.');return;}
    }
    const material = family === "lumber" ? "timber" : family === "gather" ? "hay" : "stone";
    if (destination) setTrackedDestination({ label: `Gather ${material}`, x: destination.position.x, z: destination.position.z, ...(family === "gather" ? { resourceKind: "hay" as const } : {}) });
    showWorldFeedback(destination ? "Follow the trail and tap the resource to gather." : `No available ${material} nearby. Explore farther to find some.`);
  };

  const placeTrailShelter = async (position: { x: number; z: number }) => {
    if (stewardPlacementMode !== "trail-shelter" || livingWorld.pendingCommand) return;
    beginWorldActionFeedback();
    if (Math.hypot(position.x - state.player.x, position.z - state.player.z) > 7) {
      showWorldFeedback("Place the shelter within 7 metres of you.");
      return;
    }
    try {
      const timber = availableMaterialLots.filter((lot) => lot.kind === "timber").slice(0, 2);
      const stone = availableMaterialLots.filter((lot) => lot.kind === "stone").slice(0, 1);
      if (timber.length !== 2 || stone.length !== 1) throw new Error("Gather 2 timber and 1 stone first.");
      await livingWorld.placeConstructionSite("trail-shelter", position, state.player, 0, [...timber, ...stone].map((lot) => lot.lotId));
      setStewardPlacementMode(null);
      setStewardPlacementPreview(null);
      dispatchStageOverlay({ type: "panel", key: "construction" });
      showWorldFeedback("Shelter materials placed. Tap Finish shelter to build it yourself. No workbench or companion is required.");
    } catch (error) {
      handleStoryCommandError(error, "That place cannot hold a shelter yet.");
    }
  };

  const placeTrailBridge = async (position: { x: number; z: number }) => {
    if (stewardPlacementMode !== "trail-bridge" || livingWorld.pendingCommand) return;
    beginWorldActionFeedback();
    if (Math.hypot(position.x - state.player.x, position.z - state.player.z) > 7) {
      showWorldFeedback("Choose a crossing within 7 metres of you.");
      return;
    }
    try {
      const rotationQuarterTurns = selectWildsTrailBridgeRotation(position);
      if (rotationQuarterTurns === null) throw new Error("Choose water between two nearby, level banks.");
      const timber = availableMaterialLots.filter((lot) => lot.kind === "timber").slice(0, 4);
      const stone = availableMaterialLots.filter((lot) => lot.kind === "stone").slice(0, 2);
      if (timber.length !== 4 || stone.length !== 2) throw new Error("Gather 4 timber and 2 stone first.");
      await livingWorld.placeConstructionSite("trail-bridge", position, state.player, rotationQuarterTurns, [...timber, ...stone].map((lot) => lot.lotId));
      setStewardPlacementMode(null);
      setStewardPlacementPreview(null);
      dispatchStageOverlay({ type: "panel", key: "construction" });
      showWorldFeedback("Bridge materials placed. Tap Finish bridge to build it yourself. No workbench or companion is required.");
    } catch (error) {
      handleStoryCommandError(error, "That crossing cannot hold a bridge yet.");
    }
  };

  const contributeNearbyConstructionSite = async (site: WildsConstructionSiteV1) => {
    beginWorldActionFeedback();
    const haveTimber = site.contributedLots.filter((entry) => entry.kind === "timber").length;
    const haveStone = site.contributedLots.filter((entry) => entry.kind === "stone").length;
    const timber = availableMaterialLots.filter((lot) => lot.kind === "timber").slice(0, site.materialsRequired.timber - haveTimber);
    const stone = availableMaterialLots.filter((lot) => lot.kind === "stone").slice(0, site.materialsRequired.stone - haveStone);
    const lots = [...timber, ...stone];
    if (!lots.length) return showWorldFeedback(`This site still needs ${site.materialsRequired.timber - haveTimber} timber and ${site.materialsRequired.stone - haveStone} stone. Gather either living source and return.`);
    try {
      const projection = await livingWorld.contributeConstructionSite(site.siteId, site.head, state.player, lots.map((lot) => lot.lotId));
      const next = projection.constructionSites[site.siteId];
      showWorldFeedback(next?.stage === "materials-ready" ? "All materials are at the site. Tap Finish to build it yourself; no workbench or companion is required." : "Your exact lots are now visible in this site. Other stewards can add what remains.");
    } catch (error) { handleStoryCommandError(error, "Those exact lots could not enter this site yet."); }
  };

  const workNearbyConstructionSite = async (site: WildsConstructionSiteV1) => {
    beginWorldActionFeedback();
    try {
      const priorAwards = livingWorld.snapshot?.stewardPhiAwards;
      markPlaytest("placement", "start");
      const projection = await livingWorld.workConstructionSite(site.siteId, site.head, state.player);
      markPlaytest("placement", "success");
      rememberJourney({ kind: "built", subjectId: site.siteId, companionId: activeAsset?.id, companionName: activeAsset?.manifest.name, label: `Finished a ${site.blueprint === "trail-shelter" ? "trail shelter" : "bridge"}`, position: site.position });
      const award = priorAwards === projection.stewardPhiAwards ? undefined
        : Object.values(projection.stewardPhiAwards).find(candidate => !priorAwards || !Object.hasOwn(priorAwards, candidate.awardId));
      showWorldFeedback(`${site.blueprint === "trail-shelter" ? "The Trail Shelter now stands. Choose a building piece below to add walls, stairs or a roof. A workbench is only needed to craft an axe or pick" : "The Trail Bridge now joins both banks"}.${award ? ` Φ${formatWildsPhiExact(award.amountPhiMicro)} settled from the useful work.` : ""}`);
    } catch (error) { markPlaytest("placement", "failure"); handleStoryCommandError(error, "This build could not finish yet. Your placed materials are preserved. Try Finish again."); }
  };

  const placeStewardGroundStructure = async (blueprint: "steward-workbench" | "trail-cache", position: { x: number; z: number }) => {
    if (stewardPlacementMode !== blueprint || livingWorld.pendingCommand) return;
    beginWorldActionFeedback();
    const definition = blueprint === "steward-workbench"
      ? { label: "Steward Workbench", timber: 3, stone: 2, build: livingWorld.buildStewardWorkbench }
      : { label: "Trail Cache", timber: 2, stone: 2, build: livingWorld.buildTrailCache };
    try {
      const timber = availableMaterialLots.filter((lot) => lot.kind === "timber").slice(0, definition.timber);
      const stone = availableMaterialLots.filter((lot) => lot.kind === "stone").slice(0, definition.stone);
      if (timber.length !== definition.timber || stone.length !== definition.stone) throw new Error(`Gather ${definition.timber} timber and ${definition.stone} stone first.`);
      const priorAwards = livingWorld.snapshot?.stewardPhiAwards;
      markPlaytest("placement", "start");
      const projection = await definition.build(state.player.origin ? { ...position, origin:state.player.origin } : position, state.player, 0, [...timber, ...stone].map((lot) => lot.lotId));
      markPlaytest("placement", "success");
      const built = Object.values(projection.structures).find(item => item.blueprint === blueprint && sameOrigin(item.position.origin, state.player.origin) && item.position.x === position.x && item.position.z === position.z && sameWildzPlayerCoordinate(item.ownerReceizId, ownerReceizId));
      if (built) rememberJourney({ kind: "built", subjectId: built.structureId, companionId: activeAsset?.id, companionName: activeAsset?.manifest.name, label: `Built a ${definition.label}`, position: built.position });
      const award = priorAwards === projection.stewardPhiAwards ? undefined
        : Object.values(projection.stewardPhiAwards).find(candidate => !priorAwards || !Object.hasOwn(priorAwards, candidate.awardId));
      setStewardPlacementMode(null);
      setStewardPlacementPreview(null);
      showWorldFeedback(`Your ${definition.label} now persists in the shared Wilds.${award ? ` Φ${formatWildsPhiExact(award.amountPhiMicro)} settled from the work.` : ""}`);
    } catch (error) {
      markPlaytest("placement", "failure");
      handleStoryCommandError(error, `That place cannot hold a ${definition.label.toLowerCase()} yet.`);
    }
  };

  const craftStewardTool = async (kind: "steward-axe" | "quarry-pick") => {
    beginWorldActionFeedback();
    if (!nearbyStewardWorkbench) return showWorldFeedback("Approach your Steward Workbench before shaping a tool.");
    try {
      const timber = availableMaterialLots.filter((lot) => lot.kind === "timber").slice(0, 1);
      const stoneNeeded = kind === "steward-axe" ? 1 : 2;
      const stone = availableMaterialLots.filter((lot) => lot.kind === "stone").slice(0, stoneNeeded);
      if (timber.length !== 1 || stone.length !== stoneNeeded) throw new Error(`Crafting needs 1 timber and ${stoneNeeded} stone.`);
      await livingWorld.craftStewardTool(kind, nearbyStewardWorkbench.structureId, state.player, [...timber, ...stone].map((lot) => lot.lotId));
      showWorldFeedback(`${kind === "steward-axe" ? "Steward Axe" : "Quarry Pick"} sealed from exact material proofs. Equip it here when you are ready.`);
    } catch (error) { handleStoryCommandError(error, "That tool could not be shaped yet."); }
  };

  const moveStewardMaterial = async (kind: "timber" | "stone", direction: "deposit" | "withdraw") => {
    beginWorldActionFeedback();
    if (!nearbyTrailCache) return showWorldFeedback("Approach your Trail Cache first.");
    const lot = direction === "deposit" ? availableMaterialLots.find((candidate) => candidate.kind === kind) : storedStewardLots.find((candidate) => candidate?.kind === kind);
    if (!lot) return showWorldFeedback(direction === "deposit" ? `No loose ${kind} lot is available.` : `No ${kind} lot is stored here.`);
    try {
      await livingWorld.moveStoredMaterial(lot.lotId, nearbyTrailCache.structureId, direction, state.player);
      showWorldFeedback(direction === "deposit" ? `One exact ${kind} lot is now held by this Trail Cache.` : `One exact ${kind} lot returned to your Satchel.`);
    } catch (error) { handleStoryCommandError(error, "That exact lot could not move."); }
  };

  const confirmStewardPlacement = () => {
    if (!stewardPlacementPreview?.valid || livingWorld.pendingCommand) return;
    if (stewardPlacementPreview.blueprintId === "trail-shelter") void placeTrailShelter(stewardPlacementPreview.point);
    else if (stewardPlacementPreview.blueprintId === "trail-bridge") void placeTrailBridge(stewardPlacementPreview.point);
    else void placeStewardGroundStructure(stewardPlacementPreview.blueprintId, stewardPlacementPreview.point);
  };
  const nearbyOverlook = useMemo(() => wildsOverlookAt(state.player), [state.player]);
  const handleWorldResource = useCallback((source: WildsResourceSource) => {
    void currentGatherActions.current?.material(source);
  }, []);
  const handleScenePortal = useCallback((siteKey: string, direction: "enter" | "exit") => {
    if (!canUseWorldStage()) return;
    let verticalWorldY: number | undefined;
    if (direction === "enter") {
      const portal = siteRuntime.physical.portals.find(candidate => candidate.siteKey === siteKey);
      const discovery = writeWildsSiteRuntimeDiscovery({ siteKey: null }, siteRuntime, state.siteSpace.spaceId,
        state.player.x, state.siteSpace.position.y, state.player.z, 14);
      if (!portal?.requiresSubmersion && discovery.siteKey !== siteKey) return;
      const firstSurface = portal ? siteRuntime.physical.surfaces.find(surface => surface.spaceId === portal.toSpaceId) : null;
      if (firstSurface?.flooded && !activeTraversalCapabilities.includes("swim")) {
        showWorldFeedback("This entrance opens underwater. Lead with a creature that can swim.");
        return;
      }
      if (portal?.requiresSubmersion) {
        const vertical = verticalTraversalRef.current;
        if (vertical.layer !== 'water') { showWorldFeedback('Swim to the submerged opening behind the falls.'); return; }
        verticalWorldY = vertical.worldY;
      }
    }
    worldInputDispatcherRef.current?.({ type: "site-portal", direction, siteKey, siteRuntime, verticalWorldY });
  }, [activeTraversalCapabilities, canUseWorldStage, showWorldFeedback, siteRuntime, state.player, state.siteSpace]);

  const discoveryActive = isDiscoveryPhase(state.encounter.phase);
  // Initialize only the local acoustic graph for a named explorer with
  // an active leader. The worker gets no name, words or playback rights.
  const fieldAvailable = enabled && worldInteractionEnabled && !sleepingInBed &&
    exclusiveOwner === "none" && !worldOverlayState.panelKey && !mapOpen;
  useEffect(()=>{
    if (conversation?.transmission && !fieldAvailable) setTalk(null);
  },[conversation?.transmission,fieldAvailable]);
  const placingInWorld = creationPlacing || burrowBuilder.open || continuousBuilder.open || !!stewardPlacementMode;
  const campHud = campOpen && fieldAvailable && discoveryActive && !combatSurface && !placingInWorld &&
    !worldOverlayState.toolsOpen && !multiplayerRosterOpen && !conversation && !roamingBattle.dialogProps.open;
  const [teleportMode,setTeleportMode] = useState(false);
  const abilityLead = state.siteSpace.spaceId==="wildz.space.outer.v1" &&
    activeAsset && activeCondition && !activeCondition.retiredAt && activeCondition.life!=="dead" &&
    canOperateWildzCrewCard(activeAsset,ownerReceizId,crewCustody)
    ? activeAsset : null;
  const teleportLead = abilityLead && canTeleport(abilityLead.manifest.formId) ? abilityLead : null;
  const leadElement = abilityLead && creatureForm(abilityLead.manifest.formId)?.element;
  const groveGrip = leadElement==="Grove" && !!ledgeStage;
  const kindle = leadElement==="Ember" &&
    discoveryActive && !placingInWorld && !combatSurface && !conversation && !campHud;
  const teleportRef=useRef<typeof teleportLead>(null);
  useLayoutEffect(()=>{
    teleportRef.current=mapOpen && modalOwner==="map" ? teleportLead : null;
    return ()=>{teleportRef.current=null;};
  },[teleportLead,mapOpen,modalOwner]);
  const [arrival,setArrival]=useState("");
  const frameFire = campHud && nearFire;
  const trailLight=useMemo(()=>({fire,hand,frameFire}),[fire,hand,frameFire]);
  const fieldVolume = fieldVoice && !presentation.audioSettings.muted
    ? presentation.audioSettings.master * presentation.audioSettings.effects : 0;
  // Keep dry audio across a HUD conversation, including a close and reopen.
  // A nickname learned during this session keeps the same exact-word cache.
  // A profile, private name store, leader or mute switch discards it.
  const audibleOnTrail = fieldVolume > 0;
  const repertoire = useMemo(createCallRepertoire,[ownerReceizId]);
  const trailSpeech = useMemo(createVoicePhraseCache, [ownerReceizId, activeAsset?.id, profileFirstName, trailName, audibleOnTrail]);
  const radioOpening = useMemo(()=>createConversationOpening(trailSpeech),[trailSpeech]);
  // Never scan the card on a frame or once per recognition correction.
  const radioBrain = campaignHooks.useRadioBrain(activeAsset);
  const prepareTalk=useCallback(()=>{
    const leads=trailSpeech.leads;
    if (!activeAsset || !audibleOnTrail || !leads?.canPrime()) return;
    try {
      const brain=radioBrain();
      if (!brain) return;
      const conditions=trailSensor.current?.(activeAsset.id,ownerReceizId);
      const scene={conditions,mayAskName:trailName?.canAsk};
      const mood=companionTemperament(activeAsset) ?? "";
      for (const question of ["Can you hear me?","Hello","How are you?","Let's play","Tell me about yourself"]) {
        const answer=directCreatureReply(brain,question,kaiMoment.uPulse,scene,ownerReceizId,repertoire.recent);
        if (answer) void leads.prime(brain.performance.neuralInterface,mood,answer);
      }
    } catch { /* Optional preparation must never block opening Talk. */ }
  },[activeAsset,audibleOnTrail,trailSpeech,radioBrain,ownerReceizId,trailName,kaiMoment.uPulse,repertoire,trailSensor]);
  // Give the first audible companion on a phone one head start while the
  // world renders. Never repeat on card swaps, scene updates or a timer.
  // A later press rechecks the exact speaker and words against this cache.
  const preparedOnEntry=useRef(false);
  useEffect(()=>{
    if (preparedOnEntry.current || !audibleOnTrail || !activeAsset || !activeCondition ||
        activeCondition.retiredAt || activeCondition.life==="dead" || marketOnly || !discoveryActive ||
        !fieldAvailable || !trailSpeech.leads?.canPrimeOnEntry()) return;
    preparedOnEntry.current=true;
    prepareTalk();
  },[audibleOnTrail,activeAsset,activeCondition,marketOnly,discoveryActive,fieldAvailable,trailSpeech,prepareTalk]);
  useEffect(()=>radioOpening.clear,[radioOpening]);
  const companionPresent = !!activeAsset && !!activeCondition && !activeCondition.retiredAt &&
    activeCondition.life !== "dead" && !marketOnly && worldDrawn;
  useEffect(() => {
    if (companionPresent) return warmCompanionMind();
  }, [companionPresent]);
  const warmGreeting = !!firstName && !!activeAsset && !!activeCondition &&
    !activeCondition.retiredAt && activeCondition.life !== "dead" && !marketOnly &&
    (worldVisible || !worldDrawn) && discoveryActive && state.siteSpace.spaceId === "wildz.space.outer.v1" &&
    fieldAvailable && fieldVolume > 0;
  useEffect(() => {
    if (!warmGreeting || document.hidden) return;
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (!connection?.saveData && !connection?.effectiveType?.includes("2g")) warmLocalNeuralVoice();
  }, [warmGreeting]);

  const currentLandmark = landmarkAtPosition(state.player);
  const landmarkProgress: WildsLandmarkProgress = {
    verifiedCardCount: state.inventory.length,
    activeCardLevel: activeProgress.level,
    achievementIds: landmarkUnlocks,
    partySize: multiplayer.remotePlayers.length + 1
  };
  const currentLandmarkAccess = currentLandmark ? evaluateLandmarkAccess(currentLandmark, landmarkProgress) : null;
  const fieldBench = useMemo(() => {
    if (!nearbyStewardWorkbench || activeShowcase || state.siteSpace.spaceId !== "wildz.space.outer.v1") return undefined;
    const bench = nearbyStewardWorkbench;
    const box = "component" in bench ? bench.component.placement.geometry : null;
    const point = box?.center ?? bench.position;
    return { id: bench.structureId, origin:bench.position.origin, name: "Home table", x:point.x, z:point.z, y:point.y + (box?.halfExtents.y ?? .8), home:true };
  }, [nearbyStewardWorkbench, activeShowcase, state.siteSpace.spaceId]);
  const unlockLandmark = useCallback((unlockId:string) => setState(current => current.achievements.includes(unlockId) ? current :
    {...current, achievements:[...current.achievements,unlockId].slice(0,64)}), []);
  // Spectators share one sampled course until the terrain or its frame changes.
  const courseGround=useCallback((x:number,z:number) =>
    wildsSiteRuntimeGroundY(siteRuntime,state.siteSpace.spaceId,x,z,frameHeight(x,z,state.player.origin)),
    [siteRuntime,state.siteSpace.spaceId,state.player.origin]);
  const [outfitter,setOutfitter] = useState<{owner:string; name:string}>();
  const [design,setDesign] = useState<{owner:string; kind:ShopTool}>();
  const shopName = outfitter?.owner === ownerReceizId ? outfitter.name : undefined;
  const shoppingFor = design?.owner === ownerReceizId ? design.kind : undefined;
  const fieldGames = useFieldGames({
    shop:name => { if (canUseWorldStage()) setOutfitter({owner:ownerReceizId,name}); },
    study:plansInReach && activeShowcase ? () => openWorldCreationPanel(activeShowcase.buildPrompt) : undefined,
    pendingTool:shoppingFor && toolStock.find(item => item.kind===shoppingFor)?.name,
    origin:state.player.origin,
    peers:multiplayer.remotePlayers, sharePlay:multiplayer.sharePlay,
    owner:ownerReceizId, card:companionPresent ? activeAsset : null, space:state.siteSpace, building:activeShowcase, bench:fieldBench,
    grounded:aerialMode === "ground" && verticalReadout.layer === "ground" && !state.siteSpace.flooded,
    enabled:enabled && worldVisible && worldInteractionEnabled && exclusiveOwner === "none" && !creationOpen && !continuousBuilder.open
      && !burrowBuilder.open && !nearbyMonument && (!activeShowcase || showcasePanelId !== activeShowcase.id) && !state.battle && state.playerBreaths?.mode !== "sleep",
    prism:currentLandmark?.id === "prism-arcade" && currentLandmarkAccess?.allowed ? currentLandmark : undefined,
    remember: rememberJourney, memories: journeyMemories, cue:presentation.playCue,
    ground:courseGround,
    unlock:unlockLandmark
  });

  if (!enabled) {
    if (marketOnly) return null;
    return (
      <section className="panel play-disabled">
        <div>
          <h2>Game module is off</h2>
          <p>This store still works as proof-sealed commerce without the game layer.</p>
        </div>
        <StatusPill tone="neutral">Optional</StatusPill>
      </section>
    );
  }

  const dispatch = (input: WildsInput) => {
    if (!interactionEnabled) return;
    const waiting = !kaiRuntimeClockRef.current;
    if (waiting && !isWildsTraversal(input) && localTraversalKai(input, availableWildzKai("local")) === undefined) {
      showWorldFeedback("Reconnect to resume Kai time. Your saved progress is still here.");
      return;
    }
    // An offline reopen can still be behind the last observed movement.
    // Explain a missed scan without advancing time or queuing a later battle.
    // Admission below always rechecks the current state and SDK reading.
    if (input.type === "search-point" && state.playerBreaths?.clockRooted &&
        kaiUPulse < state.playerBreaths.lastKaiUPulse && readActionKaiUPulse() < state.playerBreaths.lastKaiUPulse) {
      showWorldFeedback("Your trail is catching up. Keep exploring and try the signal again shortly.");
    }
    lastGameplayInputRef.current = performance.now();
    if (input.type === "select-asset") {
      bondResponse.clear();
      clearRosterArrival.current?.();
    }
    if (input.type === "train") {
      const id = input.assetId ?? state.selectedAssetId;
      if (id) bondResponse.request(id, state.bondCooldowns[id], lastGameplayInputRef.current);
    }
    const energyActivity=aerialStateRef.current.mode!=='ground'?aerialStateRef.current.mode:verticalTraversalRef.current.layer==='water'?'swim':'active';
    setState((current) => {
      // Read after queued energy updates, so a user wake/move cannot carry
      // an older gesture-time coordinate into the current body checkpoint.
      const lastBody = current.playerBreaths?.clockRooted ? current.playerBreaths.lastKaiUPulse : 0;
      const clock = kaiRuntimeClockRef.current;
      const observed = clock && availableWildzKai();
      const live = observed ? clock.read(performance.now(), observed.uPulse) : undefined;
      // A counterless receipt can reopen before the last movement. Only
      // the SDK can identify that case. A regressing live reader still fails.
      const local = live === undefined || live < lastBody;
      const actionUPulse = local ? localTraversalKai(input, availableWildzKai("local"), lastBody) : live;
      if (actionUPulse === undefined) {
        return isWildsTraversal(input) ? traverseWithoutKai(current, { ...input, energyActivity }) : current;
      }
      if (actionUPulse < lastBody) return current;
      const rootedInput=rootWildsInputInKai({...input,energyActivity},actionUPulse);
      // Use the current admitted sources only at execution. Never persist
      // the in-memory custody token on an input, a parent or its child.
      const liveCrew = crewControlScope.current;
      let next = applyWildsInput(current, rootedInput.type === "fuse-cards"
        ? { ...rootedInput, ownerReceizId: liveCrew.owner, crewCustody: liveCrew.custody }
        : rootedInput);
      if (!local) resourceGameplayCapture.captureInput(current,next,rootedInput);
      // Both actions still enter the ledger, in order, on the scan's Kai
      // coordinate. Avoid committing an intro that the layout effect would
      // immediately replace before paint. Reopened encounters use that effect.
      if (rootedInput.type === "search-point" && !local && !marketOnly && hasLiveKai
        && next.encounter !== current.encounter && next.encounter.phase === "battle_intro") {
        next = applyWildsInput(next, rootWildsInputInKai({type:"start-battle", at: rootedInput.searchedAt}, actionUPulse));
      }
      if(input.type==='wake'&&current.playerBreaths?.mode==='bed'){
        const bed=selectCreationBedAtPlayer(creationController.snapshot,current.player,current.siteSpace,ownerReceizId,actionUPulse);
        if(bed&&current.playerBedRest?.instanceId===bed.instanceId&&current.playerBedRest.nodeId===bed.nodeId&&current.playerBedRest.componentHead===bed.head){
          const y=creationBedWakeFloor(bed,current.player,current.siteSpace.position.y,ownerReceizId,actionUPulse,creationNavigation??creationController.snapshot().navigation);
          if(y!==null)next={...next,siteSpace:{...next.siteSpace,position:{...next.siteSpace.position,y}}};
        }
      }
      if (!current.completed && next.completed) {
        onComplete?.(next.beans);
      }
      return next;
    });
  };
  const dispatchWorldInput = (input: WildsInput, approachingFood = false, sliding = false, riding = false) => {
    if (!canUseWorldStage()) return;
    if (input.type === "move" || input.type === "move-vector") {
      const ledge = verticalTraversalRef.current.ledge;
      if (ledge) {
        if (!jumpTravelDispatching.current && !approachingFood) {
          const x = input.type === 'move-vector' ? input.x : Number(input.direction === 'east') - Number(input.direction === 'west');
          const z = input.type === 'move-vector' ? input.z : Number(input.direction === 'south') - Number(input.direction === 'north');
          const action = steerWildsLedge(ledge, x, z);
          if (action === 'mantle') pullUp();
          else if (action === 'drop') dropLedge();
        }
        return;
      }
      if (!approachingFood && !jumpTravelDispatching.current && foodApproach.current) {
        const { hand, action } = foodApproach.current;
        if (action && handActionsRef.current[hand] === action) handActionsRef.current[hand] = null;
        foodApproach.current = null;
      }
      if (!sliding && slideTravel.current) {
        const travel = slideTravel.current.movement.input;
        if (input.type !== 'move-vector' || travel.type !== 'move-vector' || input.x * travel.x + input.z * travel.z >= -.2) return;
        stopSlide();
      }
      if (!jumpTravelDispatching.current) {
        // A walk-off follows live steering only. Replaying the last input as
        // jump momentum would carry a short tap across several lower tiers.
        if (verticalTraversalRef.current.jumpVelocity !== undefined && !verticalTraversalRef.current.passiveFall) {
          if (verticalTraversalRef.current.ledgeRelease) return;
          const travel = jumpTravelRef.current;
          if (travel) travel.input = input;
          else jumpTravelRef.current = { input, elapsedMs: 0 };
          return;
        }
        lastGroundMovement.current = {input, at: performance.now()};
      }
      if (!riding && currentRide.current) currentRide.current=null;
      if (activeWorldCapability === "anchor" || activeWorldCapability === "camouflage" || activeWorldCapability === "track" || (!riding && activeWorldCapability === "current") || activeWorldCapability === "dive") {
        setActiveWorldCapability(null);
      }
      if (!horizontalAllowedRef.current) return;
      if (activeVistaId) setActiveVistaId(null);
      const liveAerialMode = aerialStateRef.current.mode;
      const airborne = liveAerialMode !== "ground";
      presenceMotion.flightStickStep = airborne && presenceMotion.steeringRef.current;
      const lowerBody = presenceMotion.crouched && !airborne && verticalTraversalRef.current.layer === "ground"
        && !jumpTravelDispatching.current && aquaticPresentation.mode !== "swim";
      const movement = lowerBody
        ? { type: "move-vector" as const, mode: "walk" as const,
          x: (input.type === "move-vector" ? input.x : input.direction === "east" ? 1 : input.direction === "west" ? -1 : 0) * WILDS_CROUCH_SPEED,
          z: (input.type === "move-vector" ? input.z : input.direction === "south" ? 1 : input.direction === "north" ? -1 : 0) * WILDS_CROUCH_SPEED }
        : input;
      const foot = movement.type === "move-vector" && !airborne && !riding && !sliding && aquaticPresentation.mode !== "swim";
      const padMs = foot && !lowerBody && movement.padMs !== undefined
        ? jumpTravelDispatching.current ? WILDS_MOVEMENT_REPEAT_MS : movement.padMs : undefined;
      presenceMotion.padMs = padMs ?? 0;
      const running = foot && movement.mode === "run" && state.energy >= 20;
      if (groundRunning !== running) setGroundRunning(running);
      const faunaBodies = presenceMotion.faunaBodies;
      const lowCollision = lowerBody || sliding;
      const faunaObstacles = faunaBodies.length && state.siteSpace.spaceId === "wildz.space.outer.v1"
        ? faunaBodies.filter(body => wildsObstacleBlocksVerticalBand(body, verticalTraversalRef.current.worldY,
          lowCollision ? WILDS_PLAYER_CROUCHED_HEIGHT : WILDS_PLAYER_BODY_HEIGHT))
        : undefined;
      dispatch({
        ...input,
        ...movement,
        ...(foot ? {onFoot:true, padMs} : {}),
        crouched: lowCollision,
        siteRuntime,
        walkThrough: !airborne && !jumpTravelDispatching.current && !sliding,
        siteMovementOutput: siteMovementOutputRef.current,
        siteDiscoveryOutput: siteDiscoveryOutputRef.current,
        structureSupports: livingStructureSupports,
        additionalObstacles: livingPhysicalObstacles,
        faunaObstacles,
        creationNavigation:creationNavigation||undefined,
        aerialMode: airborne ? liveAerialMode : undefined,
        verticalClearance: verticalTraversalRef.current.offset,
        verticalWorldY: verticalTraversalRef.current.worldY
      });
      return;
    }
    dispatch(input);
  };
  const dispatchJoystickInput = (input: WildsInput, immediate?: boolean) => {
    if ((!immediate && input.type !== "site-portal") || !presentJoystickMovement.current) return dispatchWorldInput(input);
    const before = committedPlayerPose.current;
    flushSync(() => dispatchWorldInput(input));
    const after = committedPlayerPose.current;
    if (input.type === "site-portal" || after.x !== before.x || after.z !== before.z) presentJoystickMovement.current?.();
  };
  worldInputDispatcherRef.current = dispatchJoystickInput;
  const canForage = () => interactionEnabled && !state.battle && modalOwner === 'none' && (canUseWorldStage() || worldOverlayState.panelKey === 'satchel');
  const eatFood = (item: WildsFoodItem) => {
    if (!canForage()||foodSaveInFlight.current||foodUnavailableForExchange(livingWorld.currentSource(),ownerReceizId,item.itemId)||walletSourceLocksRef.current.has(item.itemId)) return;
    const pulse=readActionKaiUPulse();
    const attempt=rootWildsInputInKai({type:'eat-food',ownerReceizId,itemId:item.itemId,kaiUPulse:pulse},pulse);
    if(applyWildsInput(state,attempt)===state)return;
    beginWorldActionFeedback();
    const importedSource = state.playerNourishment?.importedItems?.[item.itemId]?.receiptId.startsWith("wildz:resource:");
    const route=wildsFoodConsumptionRoute({owner:ownerReceizId,itemId:item.itemId,nourishment:state.playerNourishment,
      nativeSource:null,world:null,hasNativeIdentity:Boolean(walletSourceUse&&walletSourceStore)});
    if(route==='wait'){showWorldFeedback("Reopen this exact portion in Wallet to finish its saved use.");return;}
    if (importedSource || route==='native') {
      if (!walletSourceUse || !walletSourceStore) { showWorldFeedback("Unlock the same Explorer to use this received portion."); return; }
      const candidate = applyWildsInput(state, attempt), command = captureWildsResourceGameplayInput(state, candidate, attempt);
      if (!command || command.kind !== "food.consume") return;
      foodSaveInFlight.current = true; setFoodSavePending(true);
      const identityAtUse = {...walletTradeIdentityRef.current};
      const assertFoodScope=async()=>{const current=walletTradeIdentityRef.current;
        if(current.keyId!==identityAtUse.keyId||current.ownerHandle!==identityAtUse.ownerHandle||current.incarnation!==identityAtUse.incarnation)throw Error("The Explorer changed. Reopen the same portion.");};
      const request = {attemptId: `food-use:${sha256PortableBasis(`${ownerReceizId}:${item.itemId}`).slice(7)}`, memberIds: [item.itemId], command};
      void walletSourceUse.recover({attemptId:request.attemptId,memberIds:request.memberIds},assertFoodScope).then(async recovered => {if (recovered) return recovered; await assertFoodScope(); await markWalletObservationPending(); await assertFoodScope(); return walletSourceUse.use(request,assertFoodScope);}).then(async admitted => {
        if (!admitted) throw Error("The exact source action is still pending.");
        if (walletTradeIdentityRef.current.keyId !== identityAtUse.keyId || walletTradeIdentityRef.current.ownerHandle !== identityAtUse.ownerHandle || walletTradeIdentityRef.current.incarnation !== identityAtUse.incarnation) throw Error("The Explorer changed. Reopen the same portion.");
        const actual = admitted.nourishment.items[item.itemId];
        if (!actual || actual.consumedKaiUPulse === undefined || actual.consumedFuelMicroBreaths === undefined) throw Error("The exact source portion's fuel is still pending.");
        const recoveryPreview = recoverWildsWalletSourceFoodV128(walletSourceLive.current.state, admitted.nourishment, ownerReceizId, readActionKaiUPulse(), [item.itemId]);
        setState(current => walletTradeIdentityRef.current.keyId !== identityAtUse.keyId || walletTradeIdentityRef.current.ownerHandle !== identityAtUse.ownerHandle || walletTradeIdentityRef.current.incarnation !== identityAtUse.incarnation ? current
          : recoverWildsWalletSourceFoodV128(current, admitted.nourishment, ownerReceizId, readActionKaiUPulse(), [item.itemId]).state);
        if (recoveryPreview.pendingItemIds.length) showWorldFeedback("Your meal is saved. Give your body room, then refresh its package contents in Wallet.");
        const row = currentWalletSourceRows.find(row => row.memberRefs.some(member => member.id === item.itemId));
        if (row) await walletSourceStore.reopen(row.packageId);
        const rows = await walletSourceStore.listCached();
        const identity = walletTradeIdentityRef.current;
        if (identity.keyId === identityAtUse.keyId && identity.ownerHandle === identityAtUse.ownerHandle && identity.incarnation === identityAtUse.incarnation && identity.keyId && identity.ownerHandle) setWalletSourceRows({actorId: walletIdentityKey, incarnation: walletObservationEpoch ?? "legacy", keyId: identity.keyId, owner: identity.ownerHandle, rows});
      }).catch(error => showWorldFeedback(error instanceof Error ? error.message : "Check the same received portion to finish its saved use."))
        .finally(() => {foodSaveInFlight.current = false; setFoodSavePending(false);});
      return;
    }
    if(!livingWorld.currentSource()?.foodItems?.[item.itemId]){dispatch(attempt);return;}
    foodSaveInFlight.current=true;setFoodSavePending(true);
    void resourceExchange.consume(item.itemId).then(world=>{
      setState(current=>recoverWildsNativeFoodFuel(current,world,ownerReceizId,readActionKaiUPulse()));
    }).catch(error=>{
      showWorldFeedback(error instanceof Error?error.message.replaceAll('_',' '):'This food use is still syncing.');
      void livingWorld.refresh();
    }).finally(()=>{foodSaveInFlight.current=false;setFoodSavePending(false);});
  };
  const openNourishmentSatchel = () => {
    if (!canForage()) return;
    setInspectedNourishmentId(null);
    setStoredFoodFocusSignal(signal => signal + 1);
    setRequestedCommand('satchel');
  };
  const inspectNourishment = (source: WildsNourishmentPlantProjection | WildsWildAnimalProjection | WildsOwnedLivestockProjection) => {
    if (!canForage()) return;
    setStoredFoodFocusSignal(0);
    setInspectedNourishmentId('sourceId' in source ? source.sourceId : source.animalId);
    setNourishmentActionId('sourceId' in source ? source.sourceId : source.animalId);
  };
  const gatherFood = (plant: WildsNourishmentPlantProjection, hand?: WildsPlayerHand) => {
    if (!canForage()) return;
    const actionKai = readActionKaiUPulse(), crop = wildsNourishmentSourceAt(plant, state.playerNourishment?.sources[plant.sourceId], actionKai);
    if (foodPackFull) { inspectNourishment(plant); showWorldFeedback('Your food pack is full. Eat a portion before gathering more.'); return; }
    if (!crop.remaining || state.siteSpace.spaceId !== 'wildz.space.outer.v1' || verticalTraversalRef.current.layer !== 'ground'
      || Math.hypot(state.player.x - plant.position.x, state.player.z - plant.position.z) > 8) {
      inspectNourishment(plant); showWorldFeedback(crop.remaining ? 'Move closer on the ground to gather food.' : 'This crop is depleted. It grows back with Kai days.'); return;
    }
    if (foodApproach.current?.plant.sourceId === plant.sourceId) return;
    const pick = projectWildsNourishmentPick(plantPlacement({ ...plant, ...crop }, actionKai, livingWorld.currentSource()?.harvestedSources, siteRuntime), state.player);
    if (!pick) return;
    beginWorldActionFeedback();
    setNourishmentActionId(null);
    if (worldOverlayState.panelKey === 'satchel') dispatchStageOverlay({ type: 'panel', key: null });
    const now = performance.now();
    foodApproach.current = { plant, pick, head: crop.head, owner: ownerReceizId, hand: hand ?? (heldCreationEquipment?.hand === 'right' ? 'left' : 'right'), next: now + WILDS_MOVEMENT_REPEAT_MS, deadline: now + 4500 + 8 * WILDS_MOVEMENT_REPEAT_MS / WILDS_FOOT_PACE.walk.step };
  };
  const advanceFoodApproach = () => {
    const attempt = foodApproach.current;
    if (!attempt) return;
    const now = performance.now();
    if (now < attempt.next) return;
    if (!canUseWorldStage() || attempt.owner !== ownerReceizId || foodPackFull || state.siteSpace.spaceId !== 'wildz.space.outer.v1'
      || state.playerBreaths?.mode === 'sleep' || state.playerBreaths?.mode === 'bed') {
      foodApproach.current = null;
      return;
    }
    const { plant, pick } = attempt;
    const vertical = verticalTraversalRef.current;
    if (now >= attempt.deadline || (vertical.layer !== 'ground' && (!attempt.action || vertical.jumpVelocity === undefined))) {
      foodApproach.current = null;
      showWorldFeedback('Find a clear spot beside the plant to reach its fruit.');
      return;
    }
    if (!attempt.action) {
      const toStand = Math.hypot(pick.stand.x - state.player.x, pick.stand.z - state.player.z);
      if (toStand > .12) {
        const next = wildsNourishmentApproach(state.player, plant.position, pick.stand, pick.clearance);
        const dx = next.x - state.player.x, dz = next.z - state.player.z;
        const scale = 1 / Math.max(WILDS_FOOT_PACE.walk.step, Math.hypot(dx, dz));
        attempt.next = now + WILDS_MOVEMENT_REPEAT_MS;
        dispatchWorldInput({ type: 'move-vector', mode: 'walk', x: dx * scale, z: dz * scale }, true);
        return;
      }
      const height = pick.point.y - vertical.worldY;
      if (height > 2.38 || (height > 1.49 && !jumpPlayer(true))) {
        foodApproach.current = null;
        showWorldFeedback('That fruit is too high to reach from here.');
        return;
      }
      const action = { intent: 'grab' as const, startedAt: now, target: pick.point,
        heading: Math.atan2(state.player.x - pick.point.x, state.player.z - pick.point.z), gather: { low: height < .75 } };
      handActionsRef.current[attempt.hand] = action;
      attempt.action = action;
      attempt.next = now + WILDS_GATHER_CONTACT_MS;
      return;
    }
    foodApproach.current = null;
    const actionKai = readActionKaiUPulse();
    const crop = wildsNourishmentSourceAt(plant, state.playerNourishment?.sources[plant.sourceId], actionKai);
    if (crop.head !== attempt.head || !crop.remaining || !nourishmentPlants.some(row => row.sourceId === plant.sourceId)
      || Math.hypot(state.player.x - plant.position.x, state.player.z - plant.position.z) > WILDS_NOURISHMENT_GATHER_REACH
      || Math.abs(vertical.worldY - plant.position.y) > WILDS_NOURISHMENT_VERTICAL_REACH) return;
    foodGrip.current = { action: attempt.action, pickup: pick.pickup, sourceId: plant.sourceId, cropDay: crop.cropDay, slot: crop.harvested + 1, at: actionKai };
    setState(current => {
      const nourishment = reconcileWildsNourishmentCustody(current.playerNourishment, livingWorld.currentSource(), ownerReceizId);
      return nourishment === current.playerNourishment ? current : { ...current, playerNourishment: nourishment };
    });
    dispatch({ type: 'gather-food', ownerReceizId, sourceId: plant.sourceId, expectedSourceHead: crop.head, kaiUPulse: actionKai, verticalWorldY: verticalTraversalRef.current.worldY });
  };
  const huntAnimal = (animal: WildsWildAnimalProjection,toolOnly=false) => {
    if (!canForage()) return;
    if (foodPackFull) { showWorldFeedback('Your food pack is full. Eat a portion before hunting.'); return; }
    const actionKai = readActionKaiUPulse();
    const support = selectWildsHuntingSupport({ state: state.playerLivestock, ownerReceizId, kaiUPulse: actionKai,
      companion: toolOnly?undefined:activeAsset ?? undefined, condition: !toolOnly&&activeAsset ? projectWildsRestedCompanionCondition(state, actionKai, activeAsset.id) : undefined,
      toolWorld: livingWorld.snapshot ?? undefined });
    if (!support.hunter) { showWorldFeedback(support.blocker ?? 'Choose a ready companion or equip an axe.'); return; }
    const motion = projectWildsWildAnimalPosition(animal, actionKai), position = motion.position;
    if (Math.hypot(state.player.x - position.x, state.player.z - position.z) > WILDS_ANIMAL_INTERACTION_REACH
      || Math.abs(verticalTraversalRef.current.worldY - position.y) > 1.8) { showWorldFeedback('Move within reach on the same ground to hunt.'); return; }
    beginWorldActionFeedback();
    const companion = presenceMotion.companion;
    const hunterAt = support.hunter.kind === 'creature' && companion.spaceId === state.siteSpace.spaceId
      && performance.now() - companion.atMs < 250 ? companion : null;
    pendingHunt.current = { animal, ownerReceizId, spaceId: state.siteSpace.spaceId, requestedKaiUPulse: actionKai,
      before: state.playerLivestock, hunterAssetId: support.hunter.kind === 'creature' ? support.hunter.assetId : null, reducedMotion: qualityProfile.reducedMotion,
      from: hunterAt ? { x: hunterAt.x, y: hunterAt.y + .36, z: hunterAt.z }
        : { x: state.player.x, y: verticalTraversalRef.current.worldY + .7, z: state.player.z },
      position, heading: motion.heading, gait: motion.gait, pose: motion.pose };
    setNourishmentActionId(null);
    if (worldOverlayState.panelKey === 'satchel') dispatchStageOverlay({ type: 'panel', key: null });
    dispatch({ type: 'hunt-animal', ownerReceizId, animalId: animal.animalId, expectedAnimalHead: animal.head, kaiUPulse: actionKai, verticalWorldY: verticalTraversalRef.current.worldY,
      hunter: support.hunter, toolWorld: livingWorld.snapshot ?? undefined });
  };
  const captureLivestock = (animal: WildsWildAnimalProjection) => {
    if (!canForage() || !livingWorld.snapshot || !livestockShelter) return;
    if (captureBlocker) { showWorldFeedback(captureBlocker); return; }
    const actionKai = readActionKaiUPulse(), position = projectWildsWildAnimalPosition(animal, actionKai).position;
    if (Math.hypot(state.player.x - position.x, state.player.z - position.z) > WILDS_ANIMAL_INTERACTION_REACH
      || Math.abs(verticalTraversalRef.current.worldY - position.y) > 1.8) { showWorldFeedback('Move within reach on the same ground to capture livestock.'); return; }
    beginWorldActionFeedback();
    setNourishmentActionId(null);
    dispatch({ type: 'capture-livestock', ownerReceizId, animalId: animal.animalId, expectedAnimalHead: animal.head, kaiUPulse: actionKai, verticalWorldY: verticalTraversalRef.current.worldY, shelterId: livestockShelter.shelterId, husbandryWorld: livingWorld.snapshot });
  };
  const collectLivestockFood = (animal: WildsOwnedLivestockProjection) => {
    if (!canForage() || !livingWorld.snapshot) return;
    if (foodPackFull) { showWorldFeedback('Your food pack is full. Eat a portion before collecting produce.'); return; }
    if (Math.hypot(state.player.x - animal.position.x, state.player.z - animal.position.z) > 4
      || Math.abs(verticalTraversalRef.current.worldY - animal.position.y) > 1.8) { showWorldFeedback('Approach your farm to collect its produce.'); return; }
    beginWorldActionFeedback();
    setNourishmentActionId(null);
    dispatch({ type: 'collect-livestock', ownerReceizId, animalId: animal.animalId, kaiUPulse: readActionKaiUPulse(), husbandryWorld: livingWorld.snapshot });
  };

  currentGatherActions.current={food:gatherFood,material:gatherStewardResource,livestock:collectLivestockFood};
  const ledgeInput = (ledge: NonNullable<WildsVerticalTraversalState['ledge']>) => ({
    type: 'climb-ledge' as const, ledgeId: ledge.edge.id, along: ledge.along, approachHeading: ledge.approachHeading, siteRuntime,
    creationNavigation: creationNavigation || undefined, structureSupports: livingStructureSupports, additionalObstacles: livingPhysicalObstacles
  });
  const findLedge = (height: number, heading: number) => {
    const space = state.siteSpace.spaceId;
    const { x, z } = state.player, y = state.siteSpace.position.y;
    const feet = { x, y: height, z };
    const authored = findWildsJumpLedge(siteRuntime.physical.climbLedges ?? [], space, feet, heading);
    if (authored) return authored;
    let cached = ledgeGeometryCache.current;
    if (!cached || cached.runtime !== siteRuntime || cached.navigation !== creationNavigation || cached.supports !== livingStructureSupports
      || cached.space !== space || cached.x !== x || cached.y !== y || cached.z !== z || cached.heading !== heading) {
      const anchor = { x, y, z };
      cached = { runtime: siteRuntime, navigation: creationNavigation, supports: livingStructureSupports, space, x, y, z, heading,
        edges: [...projectWildsGeometricLedges(siteRuntime, space, anchor, heading),
          ...projectWildsConstructionLedges({ creationNavigation: creationNavigation || undefined, structureSupports: livingStructureSupports }, space, anchor, heading)] };
      ledgeGeometryCache.current = cached;
    }
    return findWildsJumpLedge(cached.edges, space, feet, heading);
  };
  const pullUp = () => {
    const grip = verticalTraversalRef.current.ledge;
    if (!grip || grip.phase !== 'hang') return;
    if (!resolveWildsLedgeLanding(ledgeInput(grip), state.siteSpace.spaceId, { ...state.player, y: state.siteSpace.position.y })) {
      showWorldFeedback('There is no standing room above this grip. Move along the ledge or drop.'); return;
    }
    beginWildsMantle(grip, groveGrip);
    setLedgeStage('mantle');
  };
  const dropLedge = (forced = false) => {
    const vertical = verticalTraversalRef.current;
    const grip = vertical.ledge;
    if (!grip || (grip.phase !== 'hang' && !forced)) return;
    vertical.ledgeRelease = { x: grip.actorX - state.player.x, z: grip.actorZ - state.player.z, startY: grip.worldY };
    delete vertical.ledge;
    vertical.jumpVelocity = -.52;
    jumpTravelRef.current = null;
    setLedgeStage(null);
  };
  const advanceLedge = (delta: number) => {
    const vertical = verticalTraversalRef.current;
    let grip = vertical.ledge;
    if (grip && !grip.pending && Math.hypot(grip.source.x - state.player.x, grip.source.z - state.player.z) > .00001) {
      delete vertical.ledge;
      setLedgeStage(null);
      return;
    }
    if (!canUseWorldStage() || (!grip && vertical.jumpVelocity === undefined)) return;
    const previousSource = ledgeGripSource.current;
    if (grip && !grip.pending && (previousSource?.runtime !== siteRuntime || previousSource.navigation !== creationNavigation || previousSource.supports !== livingStructureSupports)) {
      const edge = resolveWildsLedgeContact(ledgeInput(grip), state.siteSpace.spaceId, { ...state.player, y: state.siteSpace.position.y });
      if (!edge || Math.hypot(edge.x - grip.edge.x, edge.y - grip.edge.y, edge.z - grip.edge.z) > .012 || Math.cos(edge.heading - grip.heading) < .9999) {
        dropLedge(true);
        return;
      }
      ledgeGripSource.current = { runtime: siteRuntime, navigation: creationNavigation, supports: livingStructureSupports };
    }
    if (!grip) {
      if (foodApproach.current?.action || vertical.ledgeRelease || vertical.passiveFall) return;
      const travel = jumpTravelRef.current?.input;
      const heading = travel?.type === 'move-vector' && Math.hypot(travel.x, travel.z) > .08
        ? Math.atan2(-travel.x, -travel.z) : playerFacingRef.current;
      const feet = { ...state.player, y: vertical.worldY };
      const candidate = findLedge(feet.y, heading);
      if (!candidate) return;
      grip = startWildsLedgeTraversal(candidate.edge, candidate.along, feet, heading);
      if (grip.edge.vault && !resolveWildsLedgeLanding(ledgeInput(grip), state.siteSpace.spaceId, { ...state.player, y: state.siteSpace.position.y })) return;
      vertical.ledge = grip;
      ledgeGripSource.current = { runtime: siteRuntime, navigation: creationNavigation, supports: livingStructureSupports };
      delete vertical.jumpVelocity;
      jumpTravelRef.current = null;
      handActionsRef.current.left = handActionsRef.current.right = null;
      clearWildsEquipmentControlState(equipmentControlsRef.current);
      setLedgeStage(grip.phase);
      presentation.playContact({ assetId: 'climb-rock', gain: .17, pan: 0, playbackRate: 1, group: 'effects' });
    }
    const floor = vertical.worldY - vertical.offset;
    if (grip.pending && Math.hypot(state.player.x - grip.landing.x, state.player.z - grip.landing.z) < .00001) {
      resetWildsVerticalTraversalState(vertical);
      vertical.worldY = state.siteSpace.position.y;
      setLedgeStage(null);
      return;
    }
    const finished = writeWildsLedgePose(grip, delta);
    vertical.worldY = grip.worldY;
    vertical.offset = grip.worldY - floor;
    if (grip.pending && grip.elapsed > 1.35) {
      if (grip.edge.vault) { dropLedge(true); return; }
      grip.pending = false;
      grip.phase = 'hang'; grip.elapsed = .115; grip.progress = 0;
      setLedgeStage('hang');
      return;
    }
    if (finished && !grip.pending) {
      const input = ledgeInput(grip);
      if (resolveWildsLedgeLanding(input, state.siteSpace.spaceId, { ...state.player, y: state.siteSpace.position.y })) {
        grip.pending = true;
        dispatch(input);
      } else {
        if (grip.edge.vault) { dropLedge(true); return; }
        grip.phase = 'hang'; grip.elapsed = .115; grip.progress = 0;
        setLedgeStage('hang');
        showWorldFeedback('The landing is blocked. Move along the ledge or drop.');
      }
    }
  };
  const hasStandingRoom = () => playerHeadroomIsClear(state.siteSpace.position, WILDS_PLAYER_BODY_HEIGHT);
  const stopSlide = () => { slideTravel.current = null; presenceMotion.slide = 0; };
  const slideSlope = (x: number, z: number) => {
    const ahead = { x: state.player.x + x * .85, z: state.player.z + z * .85 };
    return state.siteSpace.position.y - wildsSiteRuntimeGroundY(siteRuntime, state.siteSpace.spaceId, ahead.x, ahead.z, frameHeight(ahead.x, ahead.z,state.player.origin));
  };
  const advanceCurrent = (delta:number) => {
    const ride=currentRide.current;
    if(!ride)return;
    ride.remaining-=Math.min(delta,.1);
    if(ride.remaining<=0 || activeWorldCapability!=="current" || !canUseWorldStage() ||
      activeAsset?.id!==ride.assetId || aquaticPresentation.mode!=="swim" || aerialMode!=="ground" || state.battle) {
      currentRide.current=null;
      if(activeWorldCapability==="current")setActiveWorldCapability(null);
      return;
    }
    const steps=advanceWildsJumpTravel(ride.movement,delta);
    for(let i=0;i<steps;i++) dispatchWorldInput(ride.movement.input,false,false,true);
  };
  const advanceSlide = (delta: number) => {
    const slide = slideTravel.current;
    if (!slide) return;
    const direction = slide.movement.input;
    if (direction.type !== 'move-vector' || !canUseWorldStage() || slide.spaceId !== state.siteSpace.spaceId
      || verticalTraversalRef.current.layer !== 'ground' || aquaticPresentation.mode !== 'land') { stopSlide(); return; }
    const dt = Math.min(.10, delta);
    slide.remaining -= dt;
    const strength = Math.min(1, slide.remaining / .24);
    if (strength <= .06 || slideSlope(direction.x, direction.z) < -.12) { stopSlide(); return; }
    presenceMotion.slide = strength;
    const steps = advanceWildsJumpTravel(slide.movement, dt);
    for (let step = 0; step < steps; step++) dispatchWorldInput({ ...direction, x: direction.x * strength, z: direction.z * strength }, false, true);
  };
  const togglePlayerStance = () => {
    if (canUseWorldStage() && verticalTraversalRef.current.ledge) { dropLedge(); return; }
    if (!canUseWorldStage() || aerialStateRef.current.mode !== "ground" || verticalTraversalRef.current.layer !== "ground"
      || aquaticPresentation.mode === "swim" || state.battle || state.playerBreaths?.mode === "bed" || state.playerBreaths?.mode === "sleep") return;
    if (slideTravel.current) { stopSlide(); return; }
    const recent = lastGroundMovement.current;
    const move = recent?.input;
    if (!presenceMotion.crouched && recent && move?.type === 'move-vector' && move.mode === 'run' && performance.now() - recent.at < 160 && aquaticPresentation.mode === 'land') {
      const magnitude = Math.hypot(move.x, move.z);
      if (magnitude > .7 && slideSlope(move.x / magnitude, move.z / magnitude) > .17) {
        slideTravel.current = { movement: { input: { ...move, x: move.x / magnitude, z: move.z / magnitude }, elapsedMs: 0 }, remaining: .64, spaceId: state.siteSpace.spaceId };
        presenceMotion.slide = 1;
        presentation.playContact({ assetId: 'climb-rock', gain: .13, pan: 0, playbackRate: .84, group: 'effects' });
        return;
      }
    }
    if (!presenceMotion.crouched || hasStandingRoom()) setPlayerStance(!presenceMotion.crouched);
  };
  const jumpPlayer = (forFruit = false) => {
    if(!canUseWorldStage()||state.battle||state.playerBreaths?.mode==='bed'||state.playerBreaths?.mode==='sleep')return;
    if(aerialStateRef.current.mode!=='ground'||aquaticPresentation.mode==='swim'){showWorldFeedback('Land on a dry surface to jump.');return;}
    const vertical=verticalTraversalRef.current;
    if (vertical.ledge) { if (!forFruit) pullUp(); return false; }
    if (vertical.layer === "ground" && !hasStandingRoom()) return;
    if (vertical.layer === "ground") vertical.worldY = Number.isFinite(state.siteSpace.position.y)
      ? state.siteSpace.position.y : aquaticPresentation.terrainElevation;
    const result=requestWildsJump(vertical,projectPlayerBreathState(state,hasLiveKai ? readActionKaiUPulse() : localUPulse).energy);
    if (result.ok) {
      stopSlide();
      if (presenceMotion.crouched) setPlayerStance(false);
      jumpTravelRef.current = forFruit ? null : captureWildsJumpTravel(lastGroundMovement.current, performance.now());
    }
    if(!result.ok)showWorldFeedback(result.reason);
    return result.ok;
  };
  const performPlayerHandAction = (hand:WildsPlayerHand,intent:WildsPlayerHandIntent, jumpKick=false) => {
    const controls=equipmentControlsRef.current;
    if(intent==='cancel'){equipmentGestureGeneration.current++;clearWildsEquipmentControlState(controls);return;}
    if(intent==='release-aim'){controls.aiming=false;return;}
    if(!canUseWorldStage()||state.battle||state.playerBreaths?.mode==='bed'||state.playerBreaths?.mode==='sleep')return;
    const vertical = verticalTraversalRef.current;
    if (vertical.ledge) { if (intent === 'grab') pullUp(); return; }
    if (intent === 'grab' && vertical.layer === 'ground' && findLedge(vertical.worldY + .54, playerFacingRef.current)) { jumpPlayer(); return; }
    const now=performance.now(),gestureGeneration=equipmentGestureGeneration.current;
    if(intent==='aim'){controls.aiming=true;return;}
    if(intent==='draw'){controls.drawingAt=now;return;}
    if(intent==='shoot'){controls.drawingAt=null;}
    const pending=pendingCreationHand.current;
    if(pending){
      const receipt=pending.awaitingReceipt?livingWorld.currentSource()?.constructionCommandReceipts[pending.operationId]:undefined;
      if(pending.ownerId!==ownerReceizId||receipt?.actorId===ownerReceizId)pendingCreationHand.current=null;
      else if(intent==='shoot'||intent==='use'||intent==='unequip')return;
    }
    const handPoseStarted=beginWildsHandAction(handActionsRef.current,hand,intent==='unequip'?'grab':intent,now);
    if(!handPoseStarted&&intent!=='unequip')return;
    const strike = handActionsRef.current[hand];
    if (handPoseStarted && intent==="strike" && strike && (jumpKick || (strike.guide?.stroke && !strike.guide.motion?.continued)) && vertical.jumpVelocity!==undefined && !vertical.passiveFall)
      strike.kick=true;
    const actionKai=readActionKaiUPulse(), position={x:state.player.x,y:verticalTraversalRef.current.worldY,z:state.player.z};
    const actor={...position,spaceId:state.siteSpace.spaceId,heading:playerFacingRef.current};
    const candidates:Array<{id:string;x:number;y:number;z:number;spaceId:string;qualified:boolean;run:()=>void}>=[];
    let runEquipmentAction:(()=>void)|undefined,afterEquipmentAction:(()=>void)|undefined;
    const applicationSource = livingWorld.currentApplicationResourceSource();
    const baselineActionWorld = livingWorld.currentSource();
    const aim=intent==='shoot'?creationAimFromView([...Object.values(applicationSource?.creations??{}),...Object.values(baselineActionWorld?.creations??{}).filter(source=>!applicationSource?.creations?.[source.instance.instanceId])].map(source=>({definition:source.command.definition,instance:source.instance})),position,actor.spaceId,{...controls.viewOrigin},{direction:{...controls.aimDirection}},equipmentControls?.mode==='bow'?32:56):undefined;
    const coverDistance = aim ? shotCover(siteRuntime,actor.spaceId,creationEquipmentAimOrigin(position),aim.direction,
      equipmentControls?.mode==="bow"?32:56,livingPhysicalObstacles,presenceMotion.faunaBodies) : undefined;
    const handIntentAllowed = intent === "grab" || intent === "shoot" || !heldCreationEquipment || heldCreationEquipment.hand === hand;
    const operationId = `creation:hand:${crypto.randomUUID()}`;
    const sourceCandidate = applicationSource && handIntentAllowed ? prepareCreationHandAction({world: applicationSource, actorId: ownerReceizId, position, spaceId: actor.spaceId, heading: actor.heading, kaiUPulse: actionKai, operationId, intent,aim,coverDistance}) : null;
    const actionWorld = sourceCandidate ? applicationSource : baselineActionWorld;
    const creationCommand = sourceCandidate ?? (baselineActionWorld && handIntentAllowed ? prepareCreationHandAction({world: baselineActionWorld, actorId: ownerReceizId, position, spaceId: actor.spaceId, heading: actor.heading, kaiUPulse: actionKai, operationId, intent,aim,coverDistance,
      excludedInstanceIds: new Set(Object.keys(applicationSource?.creations ?? {}))}) : null);
    if(creationCommand&&actionWorld){
      const source=actionWorld.creations![creationCommand.actionRequest.instanceId],nodePosition=creationNodePoses(source.command.definition,source.instance.pose).get(creationCommand.actionRequest.nodeId)!.position;
      const runAction=()=>{
        const pending=pendingCreationHand.current;
        if(pending&&pending.ownerId===ownerReceizId&&!livingWorld.currentSource()?.constructionCommandReceipts[pending.operationId]){showWorldFeedback('Your last hand action is still being saved. Wait for confirmation before trying again.');return;}
        let exact=withWildsWorldCommandKai(creationCommand,createKaiTemporalRoot(deriveKaiKlokMomentFromUPulse({uPulse:actionKai,authority:livingWorld.mode==='receiz_live'||livingWorld.mode==='kai_live'?'world':'local'})));
        const pendingAttempt = { operationId: exact.commandId, ownerId: ownerReceizId, awaitingReceipt: false };
        pendingCreationHand.current = pendingAttempt;
        const sameHandAttempt = () => pendingCreationHand.current === pendingAttempt && creationRuntime.current?.environment().ownerId === ownerReceizId;
        let prepared=false;
        void (async () => {
          if (sourceCandidate) {
            if (!walletAssetPort) throw Error("Unlock the same Explorer to use this weapon.");
            await walletSourceLive.current.flushGameplay();
            const runtime = await walletAssetPort.openRuntime(), preview = await runtime.exchange.previewGameplay();
            if (!sameHandAttempt()) throw Error("The Explorer changed. Reopen the same hand action.");
            livingWorld.adoptApplicationResourceWorld(preview.replay.world);
            const pulse = readActionKaiUPulse();
            const refreshed = prepareCreationHandAction({world: preview.replay.world, actorId: ownerReceizId, position, spaceId: actor.spaceId, heading: actor.heading, kaiUPulse: pulse, operationId, intent,aim,coverDistance});
            if (!refreshed) throw Error("The weapon or target changed. Face it and try again.");
            exact = withWildsWorldCommandKai(refreshed, createKaiTemporalRoot(deriveKaiKlokMomentFromUPulse({uPulse: pulse, authority: "world"})));
          }
          return livingWorld.admitCreationAction(exact,async()=>{
          const current = sourceCandidate ? livingWorld.currentApplicationResourceSource() : livingWorld.currentSource(),scope=creationRuntime.current?.environment(),currentPosition=creationRuntime.current?.position();
          if(!current||scope?.ownerId!==ownerReceizId||scope.spaceId!==exact.spaceId||!currentPosition||(intent==='grab'||intent==='unequip')&&Math.hypot(currentPosition.x-position.x,currentPosition.y-position.y,currentPosition.z-position.z)>.2||creationWorldActorHead(current,ownerReceizId)!==exact.actionRequest.expectedHeads[`actor:${ownerReceizId}`])throw Error('Your position or the target changed. Face it and try again.');
          prepared=true;
          });
        })().then(async()=>{
          if (!sameHandAttempt()) return;
          await localCreation.controller.restore();
          if (!sameHandAttempt()) return;
          if(intent==='grab'){setEquipmentHand(hand);rememberWildsEquipmentHand(ownerReceizId,hand);}
          pendingCreationHand.current=null;
          if(intent==='use'&&afterEquipmentAction&&equipmentGestureGeneration.current===gestureGeneration&&creationRuntime.current?.environment().spaceId===actor.spaceId)afterEquipmentAction();
          else showWorldFeedback(intent==='grab'?'Equipped. Your hand controls now match this gear.':intent==='unequip'?'Gear returned. Your hands are free.':intent==='shoot'?exact.actionRequest.action==='damage'?'Shot landed.':'Shot saved.':intent==='use'?'Tool used. Face a matching resource within reach.':'Weapon strike landed.');
        }).catch(error=>{
          if (!sameHandAttempt()) return;
          const admitted=Boolean(livingWorld.currentSource()?.constructionCommandReceipts[exact.commandId]);
          if(!prepared||admitted)pendingCreationHand.current=null;
          else pendingAttempt.awaitingReceipt=true;
          showWorldFeedback(admitted?'Your hand action was saved. The view is catching up.':prepared?'Your hand action could not be confirmed yet. It is held to prevent a duplicate.':error instanceof Error?error.message.replaceAll('_',' '):'The target changed. Try again.');
        });
      };
      if(intent==='unequip'){runAction();return;}
      if(intent==='shoot'){
        controls.shotAt=now;controls.shotKind=equipmentControls?.mode==='bow'?'bow':'rifle';controls.shotRange=creationCommand.actionRequest.action==='damage'&&'equipment'in creationCommand.actionRequest&&creationCommand.actionRequest.equipment?.hitPosition?Math.hypot(creationCommand.actionRequest.equipment.hitPosition.x-position.x,creationCommand.actionRequest.equipment.hitPosition.y-position.y-1.25,creationCommand.actionRequest.equipment.hitPosition.z-position.z):coverDistance!;
        controls.shotOrigin=creationEquipmentAimOrigin(position);controls.shotDirection={...aim!.direction};runAction();return;
      }
      if(intent==='use')runEquipmentAction=runAction;
      else candidates.push({...nodePosition,id:creationCommand.commandId,spaceId:actor.spaceId,qualified:true,run:runAction});
    }
    if(intent==='unequip'){showWorldFeedback('Return to where you picked up this gear, then put it back.');return;}
    if(intent==='shoot'){showWorldFeedback('Check your equipped gear’s condition and aim.');return;}
    if(intent==='grab'||intent==='use'){
      for(const pile of clearancePiles)candidates.push({...pile.position,id:pile.pileId,spaceId:'wildz.space.outer.v1',qualified:!clearancePending&&(pile.kind!=='food'||!foodPackFull)&&canReachWildsClearancePile(pile,position,state.siteSpace.spaceId),run:()=>{void collectClearancePile(pile);}});
      for(const plant of intent==='use'&&equipmentControls?.toolMode&&equipmentControls.toolMode!=='hoe'?[]:nourishmentPlants){const crop=wildsNourishmentSourceAt(plant,state.playerNourishment?.sources?.[plant.sourceId],actionKai);candidates.push({...plant.position,id:plant.sourceId,spaceId:'wildz.space.outer.v1',qualified:crop.valid&&crop.remaining>0&&!foodPackFull,run:()=>currentGatherActions.current?.food(plant,hand)});}
      for(const animal of intent==='use'&&equipmentControls?.toolMode&&equipmentControls.toolMode!=='hoe'?[]:ownedLivestock)candidates.push({...animal.position,id:animal.animalId,spaceId:animal.spaceId,qualified:animal.canProduce&&!foodPackFull,run:()=>currentGatherActions.current?.livestock(animal)});
      if(state.siteSpace.spaceId==='wildz.space.outer.v1'){
        const region=wildsResourceRegionForPosition(state.player);
        const partners = new Map<WildsResourceSource["requirements"]["creature"], boolean>();
        for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++)for(const source of projectWildsResourceRegion(region.x+dx,region.z+dz,state.player.origin)){
          // A source outside the hand's horizontal reach cannot pass the 3D test.
          if (Math.abs(source.position.x - actor.x) > 3 || Math.abs(source.position.z - actor.z) > 3) continue;
          if(retiredClearanceSources.has(source.sourceId)||wildsResourceCleared(source,sitePhysical.sceneryClearance))continue;
          if(intent==='use'&&equipmentControls?.toolMode==='axe'&&source.kind!=='timber'||intent==='use'&&equipmentControls?.toolMode==='pickaxe'&&source.kind!=='stone')continue;
          const harvested=livingWorld.snapshot?.harvestedSources[source.sourceId],available=projectWildsResourceAvailability(source,{admittedHarvestedCapacity:harvested?.harvestedCapacity??0,lastHarvestKaiPulse:harvested?.lastHarvestKaiPulse??'0',currentKaiPulse:String(actionKai)});
          const family = source.requirements.creature;
          if (source.kind !== "hay" && !partners.has(family)) {
            partners.set(family, Boolean(selectWildsResourceWorkPartner(state.inventory, state.adventureConditions, family)));
          }
          const partner = source.kind === "hay" || partners.get(family) === true;
          candidates.push({x:source.position.x,y:wildsSiteRuntimeGroundY(siteRuntime,actor.spaceId,source.position.x,source.position.z,frameHeight(source.position.x,source.position.z,state.player.origin)),z:source.position.z,id:source.sourceId,spaceId:'wildz.space.outer.v1',qualified:available.availableCapacity>0&&!available.clockPending&&partner&&!livingWorld.pendingCommand,run:()=>{void currentGatherActions.current?.material(source);}});
        }
      }
    }else{
      const support=selectWildsHuntingSupport({state:state.playerLivestock,ownerReceizId,kaiUPulse:actionKai,toolWorld:livingWorld.snapshot??undefined});
      for(const animal of wildAnimals){const motion=projectWildsWildAnimalPosition(animal,actionKai);candidates.push({...motion.position,id:animal.animalId,spaceId:'wildz.space.outer.v1',qualified:animal.status==='wild'&&support.hunter?.kind==='tool'&&!foodPackFull,run:()=>huntAnimal(animal,true)});}
    }
    const target=selectWildsHandTarget(actor,candidates,3);
    const activeHand = handActionsRef.current[hand];
    if (target && activeHand) activeHand.target = { x: target.x, y: target.y, z: target.z };
    if(intent==='use'&&runEquipmentAction){afterEquipmentAction=target?()=>{const current=creationRuntime.current?.position();if(current&&Math.hypot(current.x-target.x,current.y-target.y,current.z-target.z)<=3)target.run();else showWorldFeedback('Tool used. Move closer to that resource.');}:undefined;runEquipmentAction();return;}
    if(target){target.run();return;}
    if (intent==="strike" && activeHand && !heldCreationEquipment) {
      activeHand.spar=true;
      return;
    }
    showWorldFeedback(intent==='grab'?'Reach toward your weapon, ripe food, ready farm produce, or a resource your crew can gather.':'Strike ready. Hold a hand near your weapon to equip it, then face an allowed target within reach.');
  };

  const dispatchLayeredSearch = (point: { x: number; z: number; surfaceWorldY?: number }, fromPanel?: "mission" | "fieldGuide") => {
    if (fromPanel ? (!interactionEnabled || modalOwner !== "none" || worldOverlayState.panelKey !== fromPanel) : !canUseWorldStage()) return;
    if (fromPanel === "fieldGuide") dispatchStageOverlay({type:"dismiss"});
    beginWorldActionFeedback();
    const searchPoint = Number.isFinite(point.surfaceWorldY)
      ? { x: point.x, z: point.z, surfaceWorldY: point.surfaceWorldY! }
      : projectWildsInteractionSurfacePoint(
        siteRuntime,
        state.siteSpace.spaceId,
        point,
        state.siteSpace.spaceId === "wildz.space.outer.v1" ? frameHeight(point.x, point.z,state.player.origin) : state.siteSpace.position.y
      );
    const vertical = verticalTraversalRef.current;
    let layer = vertical.layer;
    const groundY = Number.isFinite(state.siteSpace.position.y) ? state.siteSpace.position.y : aquaticPresentation.terrainElevation;
    const worldY = layer === "ground" ? groundY : vertical.worldY;
    const safeMinWorldY = layer === "ground" ? worldY - .65 : groundY + vertical.safeMin;
    const safeMaxWorldY = layer === "ground" ? worldY + .65 : groundY + vertical.safeMax;
    let minWorldY = Math.max(safeMinWorldY, worldY - .65);
    let maxWorldY = Math.min(safeMaxWorldY, worldY + .65);
    const siteQueryY = state.siteSpace.spaceId === "wildz.space.outer.v1"
      ? layer === "ground" ? searchPoint.surfaceWorldY : worldY
      : state.siteSpace.position.y + .8;
    const siteEncounter = writeWildsSiteRuntimeEncounter(
      { siteKey: null, spaceId: state.siteSpace.spaceId, layer: "ground", minY: 0, maxY: 0 },
      siteRuntime,
      state.siteSpace.spaceId,
      searchPoint.x,
      siteQueryY,
      searchPoint.z
    );
    if (siteEncounter.siteKey) {
      layer = siteEncounter.layer === "air" ? "air" : siteEncounter.layer === "water-column" || siteEncounter.layer === "seabed" ? "water" : "ground";
      minWorldY = siteEncounter.minY;
      maxWorldY = siteEncounter.maxY;
    }
    dispatch({
      type: "search-point",
      ...searchPoint,
      searchedAt: new Date().toISOString(),
      ownerReceizId,
      verticalLayer: layer,
      verticalWorldY: worldY,
      verticalMinWorldY: minWorldY,
      verticalMaxWorldY: maxWorldY,
      traversalCapabilities: activeTraversalCapabilities,
      siteKey: siteEncounter.siteKey,
      siteSpaceId: siteEncounter.spaceId
    });
  };
  const withLocalActivity = (current: PlayState, next: PlayState, title: string, detail: string) => applyWildsInput(next, {
    type: "record-world-activity", activity: { id: `local:${kaiUPulse}:${current.actionHistory?.length ?? 0}:${title}`, kind: "activity", title, detail, uPulse: kaiUPulse, authority: "local" }
  });
  const consumePendingAerialLanding = (reason: WildsAerialLandingReason) => {
    const runtime = aerialStateRef.current;
    if (!runtime.landingRequired) return;
    const anchor = runtime.safeAnchor;
    const outer = state.siteSpace.spaceId === "wildz.space.outer.v1";
    const landing = outer
      ? resolveWildsRequiredLandingPosition(state.player, anchor, { capabilities: activeTraversalCapabilities, obstacles: livingPhysicalObstacles })
      : { x: anchor.x, z: anchor.z };
    if (!landing) return;
    const landingY = outer ? frameHeight(landing.x, landing.z,state.player.origin) : state.siteSpace.position.y;
    const siteLanding = writeWildsSiteRuntimeLanding(siteLandingOutputRef.current, siteRuntime, state.siteSpace.spaceId, landing.x, landingY, landing.z);
    if (!siteLanding.found) return;
    const siteSurface = writeWildsSiteRuntimeMovement(siteMovementOutputRef.current, siteRuntime, state.siteSpace.spaceId, siteLanding.x, siteLanding.floorY, siteLanding.z, siteLanding.x, siteLanding.z, .38, siteLanding.floorY);
    const descentFrom = runtime.altitude;
    completeWildsAerialLanding(runtime, siteLanding.x, siteLanding.z, siteLanding.floorY);
    if (!reducedMotion) playWildsHaptic("land");
    resetWildsVerticalTraversalState(verticalTraversalRef.current);
    verticalIntentRef.current = 0;
    horizontalAllowedRef.current = true;
    setAerialMode("ground");
    const landingWater = outer ? projectWildsAquaticPresentationAtPosition({
      x: siteLanding.x, z: siteLanding.z, groundElevation: siteSurface.floorY, canSwim: activeTraversalCapabilities.includes("swim"), airborne: false
    }) : null;
    const landedInDeepWater = landingWater?.mode === "blocked";
    const waterY = siteSurface.flooded && Number.isFinite(siteMovementOutputRef.current.waterSurfaceY)
      ? siteMovementOutputRef.current.waterSurfaceY : landingWater?.waterDepth ? landingWater.waterSurfaceY : NaN;
    if (descentFrom > waterY) {
      recordWildsWaterEntry(presenceMotion, siteLanding, state.siteSpace.spaceId, performance.now(),
        siteSurface.floorY, waterY, Math.sqrt(2 * WILDS_JUMP_GRAVITY * (descentFrom - waterY)), presentation.playContact);
    }
    setState((current) => {
      const siteKey = writeWildsSiteRuntimeDiscovery(siteDiscoveryOutputRef.current, siteRuntime, current.siteSpace.spaceId, siteLanding.x, siteSurface.floorY, siteLanding.z).siteKey;
      return {
        ...current,
        player: carryWorldPoint(current.player,{ x: siteLanding.x, z: siteLanding.z }),
        partyTravelRevision: nextWildsPartyTravelRevision(current.partyTravelRevision),
        siteSpace: {
          ...current.siteSpace,
          surfaceId: siteSurface.surfaceId,
          position: { x: siteLanding.x, y: siteSurface.floorY, z: siteLanding.z },
          flooded: siteSurface.flooded
        },
        explorationAtlas: siteKey ? discoverWildsExplorationSite(current.explorationAtlas, siteKey) : current.explorationAtlas,
        lastEvent: landedInDeepWater
          ? "Dropped into deep water. You are sinking. Take flight again or lead with a swimming creature to move."
          : reason === "protected-airspace" ? "Returned to the nearest safe landing outside protected airspace." : "Landed on the nearest clear surface."
      };
    });
  };
  const toggleAerialTraversal = (requestedKind: "flight" | "glide" = activeTraversalCapabilities.includes("flight") ? "flight" : "glide") => {
    if (!canUseWorldStage() || verticalTraversalRef.current.ledge) return;
    const groundElevation = Number.isFinite(state.siteSpace?.position.y)
      ? state.siteSpace.position.y
      : aquaticPresentation.terrainElevation;
    const plan = planWildsAerialToggle(aerialStateRef.current.mode, requestedKind, activeTraversalCapabilities);
    if (plan.kind === "land") {
      requestWildsAerialLanding(aerialStateRef.current, "landed");
      consumePendingAerialLanding("landed");
      return;
    }
    if (plan.kind === "needs-capability") {
      showWorldFeedback("Lead with a creature that can fly or glide to use this control.");
      return;
    }
    if (plan.kind === "takeoff" && !hasStandingRoom()) return;
    const kind = plan.mode;
    const body = projectPlayerBreathState(state, hasLiveKai ? readActionKaiUPulse() : localUPulse);
    if (body.energy < (kind === "flight" ? 20 : plan.kind === "takeoff" ? 30 : 0)) {
      showWorldFeedback("Your body needs rest before takeoff. Walking and directing creatures are still available.");
      return;
    }
    const begun = beginWildsAerialTraversal(aerialStateRef.current, {
      kind,
      capabilities: activeTraversalCapabilities
    });
    if (begun.reason) {
      showWorldFeedback(begun.reason === "flight-recharging"
        ? "Flight energy is recharging on the ground. Take off when it reaches 20%."
        : begun.reason === "glide-recharging"
          ? "Glide energy is recharging on the ground. Take off when it reaches 30%."
          : "This companion cannot take off right now.");
      return;
    }
    aerialStateRef.current = begun.state;
    if (presenceMotion.crouched) setPlayerStance(false);
    writeWildsVerticalTraversalStep(verticalTraversalRef.current, {
      deltaSeconds: 0,
      initialOffset: Math.max(kind === "glide" ? .4 : .35, begun.state.altitude - groundElevation),
      intent: 0,
      layer: begun.state.mode === "ground" ? "ground" : "air",
      liftPotential: traversalPotentials.lift,
      powered: kind === "flight",
      assistedGlide: kind === "glide",
      stamina: begun.state.stamina,
      terrainElevation: groundElevation
    });
    setAerialMode(begun.state.mode);
    setState(current => withLocalActivity(current, current, plan.kind === "switch" ? "Aerial mode" : "Takeoff", `${kind} started`));
    if (activeVistaId) setActiveVistaId(null);
  };
  const spendWorldCapability = (family: WildsWorldCapabilityFamily) => {
    if (!activeAsset) return;
    const amount = WILDS_WORLD_CAPABILITY_REGISTRY[family].baseCost;
    setState((current) => {
      const prior = current.adventureConditions[activeAsset.id] ?? emptyAdventureCondition(activeAsset.id);
      try {
        const next = applyWildsCapabilityCost(prior, family, amount);
        return withLocalActivity(current, { ...current, adventureConditions: { ...current.adventureConditions, [activeAsset.id]: next } }, "Companion capability", `${activeAsset.manifest.name} used ${family}`);
      } catch {
        return current;
      }
    });
  };
  const toggleSustainedWorldCapability = (family: WildsWorldCapabilityFamily, activeMessage: string, releasedMessage: string) => {
    if (activeWorldCapability === family) {
      setActiveWorldCapability(null);
      setState(current => withLocalActivity(current, current, "Companion capability ended", releasedMessage));
      showWorldFeedback(releasedMessage);
      return;
    }
    setActiveWorldCapability(family);
    spendWorldCapability(family);
    showWorldFeedback(activeMessage);
  };
  const requestWildsCapability = (family: WildsWorldCapabilityFamily) => {
    if (!activeAsset) return;
    const control = quickCapabilityControls.find(candidate => candidate.family === family);
    if (!control) return;
    if(family==="current" && currentRide.current){currentRide.current=null;setActiveWorldCapability(null);return;}
    const ending = (family === "light" && activeWorldCapability === "light") || ((family === "flight" || family === "glide") && aerialStateRef.current.mode === family);
    if (!ending && (!control.runtimeAvailable || control.capacity <= 0)) {
      if (family === "lumber" || family === "quarry") explainWork(family, true);
      else showWorldFeedback(`${control.label} needs recovery before it can be used.`, true);
      return;
    }
    beginWorldActionFeedback();
    switch (family) {
      case "flight":
      case "glide":
        toggleAerialTraversal(family);
        return;
      case "lumber":
      case "quarry":
        gatherNearestStewardResource(family);
        return;
      case "swim":
        if (aquaticPresentation.mode === "swim") showWorldFeedback(`${activeAsset.manifest.name} is swimming fully submerged beside you.`);
        else showWorldFeedback("Move into the nearest deep-water edge; this swimmer will enter with you immediately.");
        return;
      case "dive": {
        if (aquaticPresentation.mode !== "swim") {
          showWorldFeedback("Enter deep water first; the nearest deep-water edge is the dive route.");
          return;
        }
        if (livePlayerEnergy.energy <= 0) { showWorldFeedback("You need energy to dive. Return to shore and make camp, then enter the water again.", true); return; }
        const dive = requestWildsDive(verticalTraversalRef.current);
        if (!dive.ok) { showWorldFeedback(dive.reason, true); return; }
        setActiveWorldCapability("dive");
        spendWorldCapability("dive");
        showWorldFeedback(`${activeAsset.manifest.name} leads you up to 2 metres deeper. Tap Dive again to descend further, or hold Rise to swim upward.`);
        return;
      }
      case "current": {
        if (aquaticPresentation.mode !== "swim") {
          showWorldFeedback("Enter deep water to read and ride its living current.");
          return;
        }
        const flow=cameraRelativeMovement({x:0,z:-1},cameraHeadingRef.current);
        const ride=beginWildsCurrentRide({flow,flowStrength:.72,creaturePower:control.currentPower});
        const input={type:"move-vector" as const,...ride.velocity,mode:"run" as const};
        dispatchWorldInput(input);
        currentRide.current={assetId:activeAsset.id,movement:{input,elapsedMs:0},remaining:.85+ride.speed};
        setActiveWorldCapability("current");
        spendWorldCapability("current");
        showWorldFeedback(`${activeAsset.manifest.name} reveals the current and pulls you into its flow.`);
        return;
      }
      case "climb":
        setActiveWorldCapability("climb");
        spendWorldCapability("climb");
        showWorldFeedback("Grip is active. Move into the mountain face and climb from this exact surface.");
        return;
      case "burrow":
        continuousBuilder.close();
        burrowBuilder.begin(cameraHeadingRef.current);
        showWorldFeedback("Choose an entrance, tunnel, or room. Your creature can dig through ground and mountains.");
        return;
      case "balance":
        toggleSustainedWorldCapability("balance", `${activeAsset.manifest.name} centers beside you for narrow crossings.`, "Balance stance released.");
        return;
      case "light":
        toggleSustainedWorldCapability("light", `${activeAsset.manifest.name} awakens a living light around the expedition.`, "Living light rests.");
        return;
      case "camouflage":
        toggleSustainedWorldCapability("camouflage", `${activeAsset.manifest.name} blends the expedition with the surrounding terrain.`, "Camouflage released.");
        return;
      case "track":
        dispatchLayeredSearch({ x: state.player.x, z: state.player.z, surfaceWorldY: state.siteSpace.position.y });
        setActiveWorldCapability("track");
        spendWorldCapability("track");
        showWorldFeedback(`${activeAsset.manifest.name} reads the nearest proof-sealed traces.`);
        return;
      case "break":
        showWorldFeedback("Move beside a visibly cracked obstacle. Healthy living sources and protected structures will not break.");
        return;
      case "resist":
        toggleSustainedWorldCapability("resist", `${activeAsset.manifest.name} forms a bounded protection envelope.`, "Protection stance released.");
        return;
      case "anchor":
        toggleSustainedWorldCapability("anchor", `${activeAsset.manifest.name} anchors the expedition against force.`, "Anchor released.");
        return;
      case "rescue":
        showWorldFeedback("The nearby party is safe. Rescue will awaken at the first admitted traversal emergency.");
        return;
    }
  };
  const openProfile = () => {
    if (!canUseWorldStage()) return;
    const origin = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    claimPlayModalOwner("profile", origin);
    onOpenProfile(origin);
  };
  const openMarketFromVault = () => {
    if (modalOwner !== "none" || worldOverlayState.panelKey !== "vault") return;
    const origin = document.querySelector<HTMLElement>(".wilds-world-tools-trigger");
    claimPlayModalOwner("market", origin);
    dispatchStageOverlay({ type: "panel", key: null });
    onOpenMarket(origin);
  };
  const openWorldMap = () => { showAtlas("pin"); };
  const showAtlas = (mode: "pin" | "teleport") => {
    if (!canUseWorldStage()) return;
    setTeleportMode(mode==="teleport");
    if (activeAsset && audibleOnTrail) carryCreatureVoice(activeAsset.id,trailSpeech);
    claimPlayModalOwner("map");
    setCommandDismissSignal((signal) => signal + 1);
    mountAtlas();
    setMapOpen(true);
  };
  const openWorldMapFromCommandPanel = () => {
    if (modalOwner !== "none" || worldOverlayState.panelKey !== "commandCenter") return;
    setTeleportMode(false);
    dispatchStageOverlay({ type: "panel", key: null });
    claimPlayModalOwner("map");
    setCommandDismissSignal((signal) => signal + 1);
    mountAtlas();
    setMapOpen(true);
  };
  const activeProximity = state.encounter.phase === "idle" ? "cold" : state.encounter.proximity ?? "cold";
  const proximityLabel = state.encounter.phase === "idle"
    ? "Tap terrain to scan"
    : `${activeProximity}${state.encounter.trend ? ` · ${state.encounter.trend}` : ""}`;
  const captureToastActive = ["emerging", "capsule", "sealed"].includes(state.encounter.phase);
  // The scanner already owns the idle prompt. Keep action results, errors
  // and capture feedback visible without stacking a second idle instruction.
  const fieldEvent = riftError || (activeLandmarkId ? (currentLandmark?.name ?? "Landmark")+" entrance awakened."
    : state.encounter.phase!=="idle" ? state.lastEvent
    : state.lastEvent==="Explore the wilds and look for companion signals." ? ""
    : state.lastEvent.endsWith(" joined your deck. Walk near another wild companion.")
      ? signalHint
      : state.lastEvent);
  const hideFieldEvent = (!fieldEvent || (!!fieldGames.scene?.hand && !riftError)) && !captureToastActive;
  const civicActorId = normalizeWildsCivicActorId(ownerReceizId);
  const settlementWorldMode = livingWorld.mode === "receiz_live" || livingWorld.mode === "kai_live" ? livingWorld.mode : livingWorld.mode === "local_practice" ? "local_practice" : "connecting";
  const discoveredLandmarkIds: WildsLandmarkId[] = civic.completedSourceIds.includes("settlement:wayfinder-hollow")
    ? ["hearttree-sanctum", "wayfinder-hollow"]
    : ["hearttree-sanctum"];
  const livingSiteSelection = selectLivingSite(state.player);
  const nearbyLivingSite = livingSiteSelection ? { site: livingSiteSelection.candidate, distance: livingSiteSelection.distance } : null;
  const nearbyLivingBoss = nearbyLivingSite?.site.bossId ? livingWorld.snapshot?.bosses[nearbyLivingSite.site.bossId] : null;
  const ecologySelection = selectEcologySite(state.player);
  const nearbyEcology = ecologySelection ? { site: ecologySelection.candidate, distance: ecologySelection.distance } : null;
  const groveSelection = selectGrove(state.player);
  const nearbyGrove = groveSelection ? { grove: groveSelection.candidate, distance: groveSelection.distance } : null;
  const activeEcologySite = activeEcologySiteId ? livingWorld.snapshot?.ecologySites[activeEcologySiteId] ?? null : null;
  const activeRaidBoss = activeRaid ? livingWorld.snapshot?.bosses[activeRaid.bossId] ?? null : null;
  const activeRaidRound = activeRaid ? livingWorld.snapshot?.raids[activeRaid.roundId] ?? null : null;
  const activeRaidEncounter = activeRaidRound && typeof activeRaidRound.encounter === "object" ? activeRaidRound.encounter as WildsRaidEncounterState : null;
  const basePulse = resolveWildsContextAction({
    pendingReward: Boolean(captureRewardAsset),
    landmark: currentLandmark,
    secretId: state.encounter.phase === "hint" ? state.encounter.hotspotId ?? null : null,
    selectedPlayer: multiplayer.selectedPlayer
      ? { playerId: multiplayer.selectedPlayer.playerId, handle: multiplayer.selectedPlayer.handle }
      : null,
    joinableActivity: nearbyLivingBoss && nearbyLivingBoss.phase !== "defeated" ? { id: nearbyLivingBoss.id, name: "shared boss raid" } : null,
    nearbyGrove: nearbyGrove ? {
      id: nearbyGrove.grove.groveId,
      needsCare: nearbyGrove.grove.ecology.moisture < 35 || nearbyGrove.grove.restorationDebt > 0
    } : null
  });
  const pulse = nearbyEcology && (basePulse.kind === "scan" || basePulse.kind === "greet")
    ? { kind: "join" as const, label: `${nearbyEcology.site.phase === "foreshadowed" ? "Discover" : "Enter"} ${nearbyEcology.site.name}`, activityId: nearbyEcology.site.id }
    : basePulse;
  const heartbeatMood = livePlayerEnergy.energy < 30 ? "Protective" : state.encounter.phase === "idle" ? "Curious" : "Alert";
  const heartbeatMemory = state.lastEvent || "Your pack remembers the first trail into the Wilds.";
  const heartbeatWhispers = [
    nearbyLivingBoss ? `${nearbyLivingBoss.name} is stirring nearby.` : null,
    nearbyEcology ? `${nearbyEcology.site.name} is changing this region.` : null,
    livingWorld.snapshot?.defeatedBossIds.length ? `${livingWorld.snapshot.defeatedBossIds.length} shared victory ${livingWorld.snapshot.defeatedBossIds.length === 1 ? "monument stands" : "monuments stand"} in the world.` : null
  ].filter((message): message is string => Boolean(message));
  // Only the open Command Center needs the priority list and its causal digest.
  const commandModel = () => projectWildsCommandCenter({
    moment: kaiMoment,
    connected: livingWorld.mode === "receiz_live",
    worldRevision: livingWorld.snapshot?.revision ?? 0,
    energy: livePlayerEnergy.energy,
    body: livePlayerBody,
    creature: activeAsset ? {
      assetId: activeAsset.id,
      name: activeAsset.manifest.name,
      life: activeCondition?.life === "dead" ? "dead" : activeCondition?.retiredAt ? "retired" : (activeCondition?.fatigue ?? 0) >= 90 ? "critical" : "alive",
      health: state.battle?.player.hp ?? Math.max(1, 100 - (activeCondition?.fatigue ?? 0)),
      maxHealth: state.battle?.player.maxHp ?? 100,
      fatigue: activeCondition?.fatigue ?? 0
    } : null,
    battle: state.battle && !["captured", "fled", "defeated"].includes(state.battle.phase) ? {
      id: state.battle.encounterSeed,
      opponent: state.battle.wild.name,
      health: state.battle.player.hp,
      maxHealth: state.battle.player.maxHp
    } : null,
    mission: {
      title: saga.chapter.title,
      progress: sagaProgressPercent,
      reward: saga.chapter.missions.find((mission) => mission.primary)?.reward.label ?? "Living story progress"
    },
    nearby: {
      landmark: currentLandmark ? { id: currentLandmark.id, name: currentLandmark.name } : null,
      ecology: nearbyEcology ? { id: nearbyEcology.site.id, name: nearbyEcology.site.name } : null,
      boss: nearbyLivingBoss ? {
        id: nearbyLivingBoss.id,
        name: typeof nearbyLivingBoss.name === "string" ? nearbyLivingBoss.name : nearbyLivingSite?.site.name ?? "World boss"
      } : null,
      livePlayer: multiplayer.selectedPlayer ? { id: multiplayer.selectedPlayer.playerId, name: multiplayer.selectedPlayer.handle } : null
    },
    pendingReward: Boolean(captureRewardAsset),
    pendingOperation: livingWorld.pendingCommand ?? raidBusyIntent,
    acknowledgedCausalIds: []
  });
  const enterLivingRaid = (bossId: string) => {
    if (!worldInteractionEnabled) return;
    beginWorldActionFeedback();
    const admission = beginPlayModalAdmission();
    if (!admission) return;
    const round = Object.values(livingWorld.snapshot?.raids ?? {}).find((candidate) => candidate.bossId === bossId && candidate.phase !== "settled" && candidate.phase !== "expired");
    const boss = livingWorld.snapshot?.bosses[bossId];
    if (!round) { showWorldFeedback("wilds_world_raid_missing"); return; }
    setRaidReturnPosition({ ...state.player });
    void livingWorld.enterRaid(bossId, round.id, state.player).then((projection) => {
      const admitted = projection.raids[round.id];
      if (!admitted) throw new Error("wilds_raid_admission_missing");
      const squads = Array.isArray(admitted.squads) ? admitted.squads as string[][] : [];
      const placement = squads.some((squad) => squad.includes(multiplayer.guestId)) ? "fighter" : "support";
      if (!commitPlayModalAdmission(admission, "raid")) return;
      setActiveRaid({ bossId, roundId: round.id, placement, connected: true });
      if (boss?.familyId) presentation.playCue(bossAudioCue("telegraph", boss.familyId as WildsBossFamilyId));
    }).catch((error) => {
      if (canCommitModalAdmission(modalAdmissionRef.current, admission)) {
        showWorldFeedback(error instanceof Error ? error.message : "wilds_raid_join_failed");
      }
    });
  };
  const activatePulse = () => {
    beginWorldActionFeedback();
    if (pulse.kind === "tend") {
      if (!nearbyGrove || nearbyGrove.grove.groveId !== pulse.groveId) return;
      claimPlayModalOwner("ecology");
      setGroveCollectedHoney(false);
      setActiveGroveId(pulse.groveId);
      return;
    }
    if (pulse.kind === "enter") {
      if (pulse.landmarkId === "wayfinder-hollow") {
        if (!civic.completedSourceIds.includes("settlement:wayfinder-hollow")) {
          dispatch({
            type: "record-civic-event",
            event: createWildsCivicEvent({
              settlementId: "wayfinder-hollow",
              actorId: civicActorId,
              kind: "settlement.discovered",
              sourceId: "settlement:wayfinder-hollow",
              occurredAt: new Date().toISOString(),
              cardProofDigest: null,
              reputation: 3
            })
          });
        }
        presentation.playCue(settlementAudioCue("arrival"));
      }
      claimPlayModalOwner(pulse.landmarkId === "wayfinder-hollow" ? "settlement" : "landmark");
      setActiveLandmarkId(pulse.landmarkId);
      return;
    }
    if (pulse.kind === "join") {
      if (pulse.activityId.startsWith("ecology:")) {
        const ecology = livingWorld.snapshot?.ecologySites[pulse.activityId];
        if (!ecology || !nearbyEcology || nearbyEcology.site.id !== ecology.id) return;
        if (ecology.phase !== "foreshadowed") {
          presentation.playCue(ecologyAudioCue("discovered", ecology.familyId));
          claimPlayModalOwner("ecology");
          setActiveEcologySiteId(ecology.id);
          return;
        }
        const admission = beginPlayModalAdmission();
        if (!admission) return;
        void livingWorld.discoverEcology(ecology.id, state.player).then((projection) => {
          const admitted = projection.ecologySites[ecology.id];
          const cursor = projection.cursor;
          if (!admitted || !cursor) throw new Error("wilds_ecology_discovery_receipt_missing");
          if (!commitPlayModalAdmission(admission, "ecology")) return;
          dispatch({
            type: "record-ecology-event",
            event: createWildsEcologyReceipt({
              actorId: civicActorId,
              siteId: admitted.id,
              familyId: admitted.familyId,
              kind: "site.discovered",
              sourceEventId: cursor.eventId,
              occurredAt: cursor.pulse,
              canonicalRevision: projection.revision,
              mastery: 1,
              cardProofDigest: null
            })
          });
          presentation.playCue(ecologyAudioCue("discovered", admitted.familyId));
          setActiveEcologySiteId(admitted.id);
        }).catch((error) => {
          if (canCommitModalAdmission(modalAdmissionRef.current, admission)) {
            showWorldFeedback(error instanceof Error ? error.message : "wilds_ecology_discovery_failed");
          }
        });
        return;
      }
      enterLivingRaid(pulse.activityId);
      return;
    }
    if (pulse.kind === "collect" || pulse.kind === "greet") return;
    dispatchLayeredSearch(state.player);
  };
  const discoveryLead = !missionOpen ? null : nextReachableWildsSite(siteRuntime.sites, state.explorationAtlas.siteKeys, state.player, activeTraversalCapabilities);
  const discoveryStory = discoveryLead ? projectWildsDiscoveryStory(discoveryLead, activeTraversalCapabilities, state.explorationAtlas.siteKeys.includes(discoveryLead.key)) : null;
  const companionChapter = worldOverlayState.panelKey === "mission" ? projectWildsCompanionChapter({
    companion: activeAsset ? { id: activeAsset.id, name: activeAsset.manifest.name } : undefined,
    memories: journeyMemories, position: state.player,
    summitId: wildsSummitAt(siteRuntime, state.siteSpace.spaceId, state.player, verticalTraversalRef.current),
    inOuterWorld: state.siteSpace.spaceId === "wildz.space.outer.v1",
    capabilities: activeTraversalCapabilities, discovery: discoveryLead ?? undefined
  }) : null;
  const nextJourneyStep = !missionOpen ? null : unfinishedJourneyShelter ? { title: "Finish your trail shelter", reason: `Your materials are waiting at the site, ${wildsTrailDirection(state.player, unfinishedJourneyShelter.position)}. Return to contribute what remains or finish construction.`, actionLabel: "Continue your shelter", action: "shelter" as const } : projectWildsNextStep({ hasCompanion: Boolean(activeAsset), timber: stewardMaterials.timber, stone: stewardMaterials.stone, hasShelter: Boolean(journeyHome), hasWorkbench: Boolean(homeLife?.activities.some(item => item.action === "craft")), hasCache: Boolean(homeLife?.activities.some(item => item.action === "storage")) });
  const canFollowVision=()=>{
    if(!interactionEnabled || modalOwner!=="none" || worldOverlayState.panelKey!=="mission" || state.battle)return false;
    if(["sleep","bed"].includes(state.playerBreaths?.mode??"")){showWorldFeedback("Wake up to follow this vision.");return false;}
    return true;
  };
  const closeJourney = () => { dispatchStageOverlay({ type: "panel", key: null }); setCommandDismissSignal(signal=>signal+1); };
  const guideToPlace = (place: { label: string; position: PlayState["player"] }) => {
    if (!interactionEnabled || modalOwner !== "none" || worldOverlayState.panelKey !== "mission") return;
    setTrackedDestination({ ...place.position, label: place.label });
    closeJourney();
  };
  const followJourneyStep = (action: WildsNextStepAction) => {
    if (!interactionEnabled || modalOwner !== "none" || worldOverlayState.panelKey !== "mission") return;
    if (action === "shelter" && unfinishedJourneyShelter) { setTrackedDestination({ label: "Finish your shelter", ...unfinishedJourneyShelter.position }); setRequestedCommand("construction"); showWorldFeedback(`Your shelter site is ${wildsTrailDirection(state.player, unfinishedJourneyShelter.position)}. Approach it to add materials or finish.`, true); return; }
    closeJourney();
    if (action === "scan") { dispatchLayeredSearch(state.player, "mission"); return; }
    if (action === "gather-timber" || action === "gather-stone") { gatherNearestStewardResource(action === "gather-timber" ? "lumber" : "quarry"); return; }
    if (action === "explore") {
      const site = nextReachableWildsSite(siteRuntime.sites, state.explorationAtlas.siteKeys, state.player, activeTraversalCapabilities);
      if (site) setTrackedDestination({ label: site.family.replaceAll("-", " "), ...carryWorldPoint(state.player,{x: site.entrance.x, z: site.entrance.z}) });
      const guidance = site ? projectWildsDiscoveryStory(site, activeTraversalCapabilities, false) : null;
      showWorldFeedback(site ? `Your next trail: ${site.family.replaceAll("-", " ")}, ${wildsTrailDirection(state.player, {...site.entrance,origin:state.player.origin})}. ${wildsDiscoveryImpression(site)} ${guidance?.approachHint ?? ""} ${guidance?.routeHint ?? ""}` : "You have explored the nearby sites. Travel beyond this region to find a new trail.", true);
      return;
    }
    if (state.siteSpace.spaceId !== "wildz.space.outer.v1") { showWorldFeedback("Return to the open world before placing this structure."); return; }
    if ((action === "workbench" || action === "cache") && journeyHome && homeDistance > 6) {
      setTrackedDestination({ label: "Your shelter", ...journeyHome.position });
      showWorldFeedback(`Return to your shelter first: ${wildsTrailDirection(state.player, journeyHome.position)}. Place this building within 24 m of your shelter so it becomes part of your home.`, true);
      return;
    }
    continuousBuilder.close();
    const blueprintId = action === "shelter" ? "trail-shelter" : action === "workbench" ? "steward-workbench" : "trail-cache";
    setStewardPlacementMode(blueprintId);
    setStewardPlacementPreview(projectWildsStewardPlacement({ actorPosition: state.player, blueprintId, point: { x: state.player.x + 2, z: state.player.z + 2 } }));
    showWorldFeedback("Tap nearby ground to preview your build, then confirm its position.");
  };
  const restAtJourneyHome = () => {
    if (modalOwner !== "none" || !journeyHome || homeDistance > 6 || state.siteSpace.spaceId !== "wildz.space.outer.v1" || state.battle) return;
    closeJourney();
    dispatch({ type: "rest", at: new Date().toISOString() });
    rememberJourney({ kind: "home", subjectId: journeyHome.structureId, companionId: activeAsset?.id, companionName: activeAsset?.manifest.name, label: "Rested at your trail shelter", position: journeyHome.position });
    markPlaytest("home", "success");
    showWorldFeedback(`${activeAsset ? `${activeAsset.manifest.name} rests beside you. ` : ""}Camp restores energy and eases fatigue. Your expedition combo resets.`);
  };

  const doHomeActivity = (action: WildsHomeAction, structureId: string, companionId?: string) => {
    if (!interactionEnabled || modalOwner !== "none" || worldOverlayState.panelKey !== "mission") return;
    const structure = journeyStructures.find(item => item.structureId === structureId);
    if (!structure) return;
    if (state.siteSpace.spaceId !== "wildz.space.outer.v1" || worldDistance(structure.position,state.player) > 6) {
      closeJourney(); showWorldFeedback(`Come home first: ${wildsTrailDirection(state.player, structure.position)}.`, true); return;
    }
    if (action === "rest") { restAtJourneyHome(); return; }
    if (action === "invite") {
      const companion = companionId && trailCard(state.inventory, companionId);
      if (!companion || !isPlayableAsset(state, companion.id)) return;
      dispatch({type:"select-asset",assetId:companion.id,kaiUPulse});
      closeJourney(); showWorldFeedback(`${companion.manifest.name} is beside you. Rest together or take a new trail.`); return;
    }
    setConstructionFocus(action === "craft" ? "tools" : "storage");
    setRequestedCommand("construction");
  };

  const activatePulseFromCommandPanel = () => {
    if (modalOwner !== "none" || worldOverlayState.panelKey !== "commandCenter") return;
    dispatchStageOverlay({ type: "panel", key: null });
    activatePulse();
  };
  const executeCommandAction = (action: WildsCommandAction) => {
    if (action.type === "open-mission") setRequestedCommand("mission");
    else if (action.type === "open-field-guide") setRequestedCommand("fieldGuide");
    else if (action.type === "open-satchel") setRequestedCommand("satchel");
    else if (action.type === "sleep") { sleepHere(); dispatchStageOverlay({ type: 'panel', key: null }); }
    else if (action.type === "wake") dispatch({ type: 'wake' });
    else if (action.type === "open-trail-pack") setRequestedCommand("deck");
    else if (action.type === "open-vault") setRequestedCommand("vault");
    else if (action.type === "open-map") openWorldMapFromCommandPanel();
    else activatePulseFromCommandPanel();
  };
  const riftTo = async (point: {x:number;z:number}) => {
    if (!teleportLead || modalOwner!=="map" || crossingPending.current) return;
    const destination=carryWorldPoint(state.player,point);
    const territory=teleportMapRange(state.explorationAtlas,destination);
    if (!territory) throw Error("That place is beyond your map.");
    const landing=teleportLanding(destination,canSwim);
    if(!landing)throw Error("Deep water. Choose the shallows or lead with a swimmer who can teleport.");
    const ready=()=>interactionEnabled && kaiRuntimeClockRef.current &&
      readActionKaiUPulse()>=(state.playerBreaths?.lastKaiUPulse ?? 0);
    if(!ready())throw Error("Reconnect to resume Kai time. Your pin is still available.");
    crossingPending.current=true;
    presentation.playCue("companion-fold");
    if (!reducedMotion) playWildsHaptic("fold");
    beginWorldActionFeedback();
    const localRequest = {
      source: riftCoordinate(state.player),
      destination: riftCoordinate(destination),
      territory,
      idempotencyKey: `rift:${crypto.randomUUID()}`
    };
    try {
      const result = !networkEnabled ? authorizeRiftTravel(localRequest, {
        playerId: multiplayer.selfId, coordinationPulse: String(kaiMoment.uPulse), locked: modalOwner !== "map"
      }) : await (async () => {
        const body=wildzJsonUploadBody(JSON.stringify({roomKey:multiplayer.roomKey, guestId:multiplayer.guestId,
          card:teleportLead,cardAdmission,style:explorerStyle,...localRequest}));
        const send=async()=>{
          const response=await fetch("/api/wilds/rift",{
            method:"POST",headers:{"content-type":"application/json"},body
          });
          const reply=await response.json().catch(()=>null);
          if(!response.ok || !reply?.ok || !reply.grant) throw Error(reply?.error ?? "wilds_rift_failed");
          return reply as {ok:true;grant:RiftTravelGrant};
        };
        try { return await send(); }
        catch(error) {
          // A party change can race the movement heartbeat. Only retry a
          // rejected pose, with the same key and after the real lead refreshes.
          if (!(error instanceof Error) || !["wilds_rift_lead_changed","wilds_rift_source_mismatch"].includes(error.message))
            throw error;
          await multiplayer.refreshLead();
          if(teleportRef.current?.proof.digest!==teleportLead.proof.digest || !ready()) throw error;
          return send();
        }
      })();
      if(teleportRef.current?.proof.digest!==teleportLead.proof.digest || !ready()) return;
      if(!result.ok || !validateRiftGrant(result.grant,{playerId:multiplayer.selfId || result.grant.playerId}).ok ||
        worldDistance(result.grant.destination,destination)>.000002) throw Error("wilds_rift_failed");
      dispatch({type: "apply-rift-grant", grant: result.grant, playerId: result.grant.playerId});
      resetTransientTraversal(result.grant.destination, landing.elevation);
      presentation.playCue("companion-arrive");
      if (!reducedMotion) playWildsHaptic("arrive");
      multiplayer.selectPlayer(null);
      setActiveLandmarkId(null);
      setTrackedDestination(current=>current && worldDistance(current,destination)<1.5 ? null : current);
      setArrival(result.grant.grantId);
      releasePlayModalOwner("map");
      setMapOpen(false);
    } catch (error) {
      throw Error(teleportFailure(error,teleportLead.manifest.name));
    } finally {
      crossingPending.current=false;
    }
  };
  const handleCrewModeChange = async (assetId: string, mode: "follow" | "roam") => {
    const card = state.inventory.find(asset => asset.id === assetId && canOperateWildzCrewCard(asset, ownerReceizId, crewCustody));
    if (!card) return;
    try {
      if (mode === "roam" && !await crewExpeditions.roam(card)) return;
      if (mode === "follow" && await crewExpeditions.recall(assetId)) return;
    } catch (error) { showWorldFeedback(error instanceof Error ? error.message : "This creature cannot start exploring here."); return; }
    const latestCrew = crewControlScope.current;
    if (latestCrew.owner !== ownerReceizId || !latestCrew.inventory.some(asset => asset.id === assetId
      && asset.proof.digest === card.proof.digest && canOperateWildzCrewCard(asset, latestCrew.owner, latestCrew.custody))) return;
    setState(current => ({ ...current, crewPreferences: setWildsCrewPreference(current.crewPreferences, current.inventory, ownerReceizId, assetId, mode, crewCustody) }));
    void recordWildsCrewModeObservation({ ownerReceizId, assetId, mode, genomeProofDigest: card.proof.digest })
      .catch(() => showWorldFeedback("Movement preference saved; activity history could not be saved."));
  };

  const profileReading=profileJournal && shellOverlayOwner==="profile" && modalOwner==="profile";
  const leaveJournal=()=>{
    if(profileReading){
      profileJournal.closest("dialog")?.close();
      returnFromJournal?.();
    }else closeJourney();
  };
  const followJournalPlace = state.siteSpace.spaceId === "wildz.space.outer.v1" ? (memory:Pick<typeof journeyMemories[number],"position"|"label"|"kind">) => {
    if (!interactionEnabled || (!profileReading && (modalOwner!=="none" || !["journal","fieldGuide"].includes(worldOverlayState.panelKey ?? "")))) return;
    if (!projectWorldPoint(memory.position,state.player.origin)) {
      showWorldFeedback("That place is beyond your current trail.",true);
      return;
    }
    setTrackedDestination({...memory.position,label:memory.kind==="met" ? "First meeting" : memory.label});
    leaveJournal();
  } : undefined;
  const savePlace = (place: SavedPlace, remove = false) => {
    setState(current => ({...current, savedPlaces: editPlaces(current.savedPlaces, ownerReceizId, place, remove)}));
  };
  const renderJournal=()=>ownerReceizId ? <JournalPanel key={journalScope} scope={journalScope} owner={ownerReceizId}
    cards={state.inventory} lead={activeAsset ?? undefined} memories={journeyMemories} locate={followJournalPlace}
    bookmark={followJournalPlace && ((position, label) => {
      if (!wildsExplorationContainsWorld(state.explorationAtlas, position)) return null;
      const key = placeKey(position);
      const saved = state.savedPlaces?.places.find(place => placeKey(place.position) === key);
      return <button type="button" disabled={!!saved}
        onClick={() => savePlace({position, label: label.trim().slice(0,48) || "Journal memory"})}>
        {saved ? "Place saved" : "Save place"}
      </button>;
    })}
    portrait={playerAvatarImageUrl ? <Image unoptimized width={42} height={42} src={playerAvatarImageUrl} alt=""/> :
      <WildsExplorerPortrait identityKey={ownerReceizId} digest={character.digest} appearance={dress(projectWildsExplorerAppearance(character),look)}/>}
    onCamera={()=>{setJournalCamera(ownerReceizId);leaveJournal();}}/> :
    <p>Open your explorer profile to start a journal.</p>;
  const inspectCompanion=(id:string)=>{
    setVaultFocusedAssetId(id);
    setRequestedCommand("vault");
  };
  const commandItems: readonly WildsCommandItem[] = [
    {
      key: "crew",
      label: "Creature crew",
      icon: <Icons.roam size={21} />,
      dockVisible: false,
      renderContent: () => <WildsCrewPanel
        key={ownerReceizId}
        owner={ownerReceizId}
        viewRef={crewView}
        leaderId={activeAsset?.id}
        cardConditions={state.adventureConditions}
        onOpenCard={id => {
          setCrewCard({owner: ownerReceizId, id});
          dispatchStageOverlay({type: "panel", key: "vault"});
        }}
        accompanyingAssetIds={crewSelection}
        cards={crewCards}
        reports={crewExpeditions.reports}
        readHistory={crewExpeditions.history}
        modes={crewPreferences?.byAssetId ?? emptyCrewModes}
        onModeChange={handleCrewModeChange}
      />
    },
    {
      key: "commandCenter",
      label: "Living Command Center",
      icon: <Icons.pulse size={21} />,
      status: `${kaiMoment.latticeCoordinate} · ${kaiMoment.chakra} · ${livingWorld.mode === "receiz_live" ? "online" : "offline"}`,
      dockVisible: false,
      renderContent: () => <WildsCommandCenter model={commandModel()} onAction={executeCommandAction} />
    },
    {
      key: "mission",
      label: "Living Story",
      icon: <Icons.trophy size={21} />,
      badge: `${sagaProgressPercent}%`,
      status: `${saga.act.ark} · ${saga.chapter.title}`,
      renderContent: () => (
        <div className="wilds-command-content wilds-mission-content">
          <button type="button" className="wilds-journal-link" onClick={()=>setRequestedCommand("journal")}><Icons.book size={17}/> Open field journal</button>
          <section className="wilds-saga-grid" aria-label="Explorer progression">
            <article className="wilds-saga-objective">
              <small>Earned explorer progress</small>
              <strong>Level {hudModel.player.level}</strong>
              <p>{hudModel.xp.current} earned XP · {hudModel.xp.achievementCount} achievements</p>
              <div className="wilds-progress" role="progressbar" aria-label="Explorer level progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={hudModel.xp.progress} aria-valuetext={hudModel.xp.remaining ? `${hudModel.xp.levelXp} of 100 XP toward the next level` : "Maximum explorer level reached"}><span style={{ width: `${hudModel.xp.progress}%` }} /></div>
              <p>{hudModel.xp.remaining ? `${hudModel.xp.remaining} XP to level ${hudModel.player.level + 1}.` : "Maximum explorer level reached."} Complete captures, battles, companion milestones, and story objectives to grow.</p>
            </article>
          </section>
          {nextJourneyStep && <WildsJourneyPanel visit={visit ? {
            label: visit.home.label,
            detail: !visit.nearby ? wildsTrailDirection(state.player, visit.home.position)
              : visit.tasks.length ? "Ready nearby · " + visit.tasks.map(task => task.label).join(" · ")
              : "A quiet moment to grow your garden or work on your home.",
            actions: [
              ...(visit.distance > 3 ? [{label:"Guide me home", run: () => guideToPlace(visit.home)}] : []),
              ...visit.tasks.map(task => ({
                label: (task.inReach ? "See " : "Find ") + task.label,
                run: () => {
                  if (!task.inReach) return guideToPlace(task);
                  setStoredFoodFocusSignal(0);
                  setInspectedNourishmentId(task.id);
                  setRequestedCommand("satchel");
                },
              })),
              ...(visit.nearby ? [{label:"Plan a garden", run: () => {
                if (!interactionEnabled || modalOwner !== "none" || state.battle) return;
                closeJourney();
                openWorldCreationPanel("Create a timber garden bed");
              }}] : []),
            ],
          } : undefined} vision={vision ? {
            title:vision.title,prompt:vision.prompt,
            hint:vision.site ? wildsDiscoveryImpression(vision.site) : undefined,
            onTrack:vision.site ? ()=>{
              if(!vision.site || !canFollowVision())return;
              const label=vision.site.family.replaceAll("-"," ");
              const point=carryWorldPoint(state.player,{x:vision.site.entrance.x,z:vision.site.entrance.z});
              setTrackedDestination({label:"Dream · "+label,...point});closeJourney();
              showWorldFeedback(`Your dream leads to a ${label} · ${wildsTrailDirection(state.player,point)}.`,true);
            } : undefined,
            onBuild:()=>{if(canFollowVision()){closeJourney();openWorldCreationPanel(vision.prompt);}}
          } : undefined} step={nextJourneyStep} companionName={activeAsset?.manifest.name} memories={journeyMemories} home={journeyHome ? { label: "Your trail shelter", distance: homeDistance } : undefined} onAction={followJourneyStep} onReturnHome={() => { if (!journeyHome) return; setTrackedDestination({ label: "Your shelter", ...journeyHome.position }); closeJourney(); showWorldFeedback(`Your trail shelter is ${wildsTrailDirection(state.player, journeyHome.position)}. Rest beside it to recover for your next journey.`, true); }} onRest={restAtJourneyHome} canRest={homeDistance <= 6 && state.siteSpace.spaceId === "wildz.space.outer.v1" && !state.battle} />}
          {companionChapter ? <WildsCompanionChapter chapter={companionChapter} onFindPlace={(position, kind) => {
            if (!interactionEnabled || modalOwner !== "none" || worldOverlayState.panelKey !== "mission") return;
            closeJourney();
            if (state.siteSpace.spaceId !== "wildz.space.outer.v1") {
              showWorldFeedback("Return to the open world to follow this shared trail.", true);
              return;
            }
            setTrackedDestination({ label: kind === "meeting" ? "Where you first met" : "Your shared trail", ...position });
            showWorldFeedback(`${kind === "meeting" ? "Where you first met" : "Your next shared trail"}: ${wildsTrailDirection(state.player, position)}.`, true);
          }} /> : null}
          {homeLife ? <WildsHomeLife home={homeLife} onAction={doHomeActivity} /> : null}
          {discoveryStory ? <WildsDiscoveryStory discovery={discoveryStory} onExplore={() => followJourneyStep("explore")} /> : null}
          <WildsSagaPanel
            actionHistory={state.actionHistory}
            journeyMemories={journeyMemories}
            location={{ name: state.siteSpace.spaceId === "wildz.space.outer.v1" ? describeWildsPoint(state.player) : "Within an inner world", position: state.player }}
            onOpenLedger={() => {
              if (!interactionEnabled || modalOwner !== "none" || worldOverlayState.panelKey !== "mission") return;
              closeJourney();
              walletController.navigate("ledger");
              claimPlayModalOwner("wallet");
              walletController.openTerminal();
            }}
            missions={sagaMissions}
            mode={livingWorld.mode}
            onBattleTrainer={(trainer) => openTrainerEncounter(trainer, "mission")}
            onContribute={(node) => void livingWorld.contributeStory(saga.dayId, node.definition.id, node.definition.acceptedVerbs[0]!, 1, state.player).catch((error) => handleStoryCommandError(error, "Story progress could not save. Try again."))}
            onEnterTournament={(tournamentId, qualificationGrantId) => {
              try {
                void livingWorld.enterSagaTournament(tournamentId, qualificationGrantId).catch((error) => handleStoryCommandError(error, "Tournament entry could not complete. Try again."));
              } catch (error) {
                handleStoryCommandError(error, "Tournament entry could not complete. Try again.");
              }
            }}
            pending={Boolean(livingWorld.pendingCommand)}
            player={sagaPlayer}
            playerId={ownerReceizId}
            playerName={playerDisplayName}
            saga={saga}
            tournament={sagaTournament}
            trainers={sagaTrainers}
          />
          <div className="wilds-story-utilities">
            <section className="wilds-story-rewards" aria-label="Φ earned through world work"><Icons.gift size={23} aria-hidden="true" /><div>
              <small>Φ earned through world work</small><strong>Φ{formatWildsPhiExact(earnedWorldPhi.totalPhiMicro)}</strong>
              <p>Stone Φ0.01 · timber Φ0.02 · funded building Φ0.01. Companions can help you earn more. Rewards depend on the world’s available supply; your wallet balance is shown separately.</p>
            </div></section>
            <div className="wilds-story-collection wilds-saga-deck-count"><Icons.assets size={22} aria-hidden="true" /><div><small>Your living collection</small><strong>{deckCards.length}/∞ living cards in your deck</strong></div></div>
          </div>
          <PlaytestTools playtest={playtest} />
        </div>
      )
    },
    {
      key: "fieldGuide",
      label: "Field Guide",
      icon: <Icons.map size={21} />,
      badge: `${discoveredKaiLineages.size}/∞`,
      status: `${state.inventory.length} unique companions · ${nextHabitat}`,
      renderContent: () => (
        <div className="wilds-command-content wilds-field-guide">
          <WildzCommandInsight label="Next habitat" value={nextHabitat} detail="Search the ground, water or sky from where you stand. Follow the signal to meet a companion.">
            <button onClick={() => dispatchLayeredSearch(state.player, "fieldGuide")} type="button">Pulse this trail</button>
          </WildzCommandInsight>
          <FieldIndex families={guideFamilies} held={discoveredByFamily} memories={journeyMemories}
            inspect={inspectCompanion} locate={followJournalPlace}/>
          <small className="wilds-field-guide-limit">No species ceiling · every Kai lineage and evolution form is constructed live from deterministic birth geometry. Showing 24 nearby habitat signals.</small>
        </div>
      )
    },
    {
      key: "satchel",
      label: "Foraging Satchel",
      icon: <Icons.products size={21} />,
      badge: state.beans,
      status: `${state.beans} beans · ${state.fusionSparks} ${state.fusionSparks === 1 ? "spark" : "sparks"}`,
      renderContent: () => (
        <div className="wilds-command-content wilds-satchel">
          <SatchelSections food={<>
          <WildsBodyReadout body={livePlayerBody} onSleep={sleepHere} onWake={() => dispatch({ type: 'wake' })} />
          <WildsNourishmentPanel nourishment={walletVisibleNourishment} pending={foodSavePending} kaiUPulse={nourishmentKaiUPulse} fuelPercent={livePlayerBody.fuelPercent}
            plants={nourishmentPlants} animals={wildAnimals} livestock={ownedLivestock} player={nourishmentPlayer} inspectedId={inspectedNourishmentId} focusStoredFoodSignal={storedFoodFocusSignal}
            huntBlocker={foodPackFull ? 'Your food pack is full. Eat a portion before hunting.' : huntingSupport.blocker}
            captureBlocker={captureBlocker}
            onGather={gatherFood} onHunt={huntAnimal} onCapture={captureLivestock} onProduce={collectLivestockFood}
            onEat={eatFood} />
          {state.siteSpace.spaceId==="wildz.space.outer.v1" && <NearbyForage plants={nourishmentPlants} player={state.player} track={plant=>{
            setTrackedDestination({...plant.position,label:plant.label});
            closeJourney();
          }}/>}
          </>} supplies={<>
          <WildzCommandInsight label="Gather supplies" value={stewardMaterials.timber+" timber · "+stewardMaterials.stone+" stone · "+stewardMaterials.hay+" hay"}
            detail="Work a source in reach or follow a pin to the nearest available patch.">
            {(["lumber","quarry","gather"] as const).map((family,i)=><button key={family} type="button"
              disabled={!!livingWorld.pendingCommand || state.siteSpace.spaceId!=="wildz.space.outer.v1"}
              onClick={()=>{closeJourney();void gatherNearestStewardResource(family);}}>Gather {["timber","stone","hay"][i]}</button>)}
          </WildzCommandInsight>
          <WildsResourceExchange items={resourceExchange.items} cards={resourceExchange.cards} actions={resourceExchange.actions} availability={resourceExchange.availability} checkAvailability={resourceExchange.checkAvailability} />

          </>} camp={<>
          <WildsCampControls timber={!!stick} lighting={lighting} kit={camp} conditions={trailConditions} act={campAction} notice={campNotice}
            track={fire && trailConditions.outdoors ? ()=>{setTrackedDestination({label:"Your bonfire",...burningFire!,fireUntil:fire.until}); dispatchStageOverlay({type:"dismiss"});} : undefined}/>
          <WildzCommandInsight label="Trail preparation" value={`${Math.round(livePlayerEnergy.energy)}% energy`} detail="Use what you gathered now; every action updates the same live explorer state used in the world.">
            <button onClick={() => dispatch({ type: "rest", at: new Date().toISOString() })} type="button">Make camp</button>
            <button onClick={() => dispatch({ type: "train", assetId: state.selectedAssetId ?? undefined, at: new Date().toISOString() })} type="button">Train leader</button>
            <button onClick={() => dispatch({ type: "mission" })} type="button">How to earn mission progress</button>
          </WildzCommandInsight>
          <div className="wilds-command-content-lead">
            <span><small>Trail stores</small><strong>Gathered across the living Wilds</strong></span>
            <b>{state.worldRank}</b>
          </div>
          <div className="wilds-satchel-grid" aria-label="Foraged resources and progression">
            <article><Icons.sparkle aria-hidden="true" size={18} /><span><small>Trail beans</small><strong>{state.beans}</strong></span><em>Companion care</em></article>
            <article><Icons.pulse aria-hidden="true" size={18} /><span><small>Fusion sparks</small><strong>{state.fusionSparks}</strong></span><em>Breeding supplies</em></article>
            <article><Icons.receiz aria-hidden="true" size={18} /><span><small>Bond traces</small><strong>{activeProgress.bond}</strong></span><em>{activeAsset?.manifest.name ?? activeCard.name}</em></article>
            <article><Icons.star aria-hidden="true" size={18} /><span><small>World mastery</small><strong>{state.worldMastery}</strong></span><em>Permanent</em></article>
            <article><Icons.trophy aria-hidden="true" size={18} /><span><small>Trail streak</small><strong>{state.streak}×</strong></span><em>Active</em></article>
            <article><Icons.package aria-hidden="true" size={18} /><span><small>Ascension catalysts</small><strong>{state.ascensionCatalysts.length}</strong></span><em>Vaulted</em></article>
            <article><Icons.sparkle aria-hidden="true" size={18} /><span><small>Living hay</small><strong>{stewardMaterials.hay}</strong></span><em>Exact lots</em></article>
            <article><Icons.products aria-hidden="true" size={18} /><span><small>Living timber</small><strong>{stewardMaterials.timber}</strong></span><em>Exact lots</em></article>
            <article><Icons.package aria-hidden="true" size={18} /><span><small>Foundation stone</small><strong>{stewardMaterials.stone}</strong></span><em>Exact lots</em></article>
          </div>
          <WildzCommandInsight label="Trail beans" value={`${state.beans} available`} detail="Captures earn 6 beans and training earns 4. Feeding costs 3, restorative care costs 8, a Spark costs 60 and an early return costs 30 per parent.">
            <button onClick={() => { setVaultFocusedAssetId(activeAsset?.id ?? null); dispatchStageOverlay({ type: "panel", key: "vault" }); }} type="button">Open creature care</button>
          </WildzCommandInsight>
          <WildzCommandInsight label="Earn your next breeding" value={`${state.missionProgress}/100 expedition progress`} detail="Your first Spark starts your lineage. Each expedition earns one more. Each child uses one Spark. Both parents stay in your vault and rest for 24 hours.">
            <progress aria-label="Progress toward next Fusion Spark" max={100} value={state.missionProgress} />
            <button onClick={() => dispatchStageOverlay({ type: "panel", key: "mission" })} type="button">Continue expedition</button>
            <button onClick={() => {setOpenBreeding(true); dispatchStageOverlay({ type: "panel", key: "vault" });}} type="button">Open breeding in Card Vault</button>
          </WildzCommandInsight>
          </>} craft={<WildsStewardCraftPanel onSelectPiece={selectLivingBuildPiece} focusSection={constructionFocus} projection={stewardCraft} nearbySite={nearbyConstructionSite} siteDistance={nearbyConstructionSite ? Math.hypot(nearbyConstructionSite.position.x - state.player.x, nearbyConstructionSite.position.z - state.player.z) : 0} tools={stewardTools} equippedToolId={livingWorld.snapshot?.equippedStewardTools?.[ownerReceizId] ?? null} nearbyWorkbench={Boolean(nearbyStewardWorkbench)} nearbyCache={Boolean(nearbyTrailCache)} stored={{ timber: storedStewardLots.filter((lot) => lot?.kind === "timber").length, stone: storedStewardLots.filter((lot) => lot?.kind === "stone").length }} onContributeSite={(site) => void contributeNearbyConstructionSite(site)} onWorkSite={(site) => void workNearbyConstructionSite(site)} onCraftTool={(kind) => void craftStewardTool(kind)} onEquipTool={(toolId) => { beginWorldActionFeedback(); void livingWorld.equipStewardTool(toolId).then(() => showWorldFeedback("Field tool equipped. Matching work now preserves one higher grade of material while durability remains.")).catch((error) => handleStoryCommandError(error, "That tool could not be equipped.")); }} onStoreMaterial={(kind) => void moveStewardMaterial(kind, "deposit")} onWithdrawMaterial={(kind) => void moveStewardMaterial(kind, "withdraw")} onSelectBlueprint={(blueprintId) => {
            beginWorldActionFeedback();
            continuousBuilder.close();
            setStewardPlacementMode(blueprintId);
            setStewardPlacementPreview(null);
            showWorldFeedback(blueprintId === "trail-bridge"
              ? "Tap a nearby crossing to preview it. Both banks are read before any exact lot can move."
              : "Tap nearby living ground to preview it. No exact lot moves until you confirm.");
            dispatchStageOverlay({ type: "panel", key: null });
          }} />}/>
        </div>
      )
    },
    {
      key: "construction",
      label: "Living Construction",
      icon: <Icons.construction size={21} />,
      badge: `${stewardMaterials.hay}·${stewardMaterials.timber}·${stewardMaterials.stone}`,
      status: `${stewardMaterials.hay} hay · ${stewardMaterials.timber} timber · ${stewardMaterials.stone} stone`,
      dockVisible: false,
      renderContent: () => (
        <div className="wilds-command-content wilds-construction-center">
          <WildsStewardCraftPanel onSelectPiece={selectLivingBuildPiece} focusSection={constructionFocus} projection={stewardCraft} nearbySite={nearbyConstructionSite} siteDistance={nearbyConstructionSite ? Math.hypot(nearbyConstructionSite.position.x - state.player.x, nearbyConstructionSite.position.z - state.player.z) : 0} tools={stewardTools} equippedToolId={livingWorld.snapshot?.equippedStewardTools?.[ownerReceizId] ?? null} nearbyWorkbench={Boolean(nearbyStewardWorkbench)} nearbyCache={Boolean(nearbyTrailCache)} stored={{ timber: storedStewardLots.filter((lot) => lot?.kind === "timber").length, stone: storedStewardLots.filter((lot) => lot?.kind === "stone").length }} onContributeSite={(site) => void contributeNearbyConstructionSite(site)} onWorkSite={(site) => void workNearbyConstructionSite(site)} onCraftTool={(kind) => void craftStewardTool(kind)} onEquipTool={(toolId) => { beginWorldActionFeedback(); void livingWorld.equipStewardTool(toolId).then(() => showWorldFeedback("Field tool equipped. Matching work now preserves one higher grade of material while durability remains.")).catch((error) => handleStoryCommandError(error, "That tool could not be equipped.")); }} onStoreMaterial={(kind) => void moveStewardMaterial(kind, "deposit")} onWithdrawMaterial={(kind) => void moveStewardMaterial(kind, "withdraw")} onSelectBlueprint={(blueprintId) => {
            beginWorldActionFeedback();
            continuousBuilder.close();
            setStewardPlacementMode(blueprintId);
            setStewardPlacementPreview(null);
            showWorldFeedback(blueprintId === "trail-bridge"
              ? "Tap a nearby crossing to preview it. Both banks are read before any exact lot can move."
              : "Tap nearby living ground to preview it. No exact lot moves until you confirm.");
            dispatchStageOverlay({ type: "panel", key: null });
          }} />
        </div>
      )
    },
    {
      key: "journal",
      label: "Field journal",
      icon: <Icons.book size={21}/>,
      renderContent: renderJournal
    },
    {
      key: "deck",
      label: "Trail Pack",
      icon: <Icons.assets size={21} />,
      badge: `${trailPack.length}/3`,
      status: `${trailSynergy.score}% synergy`,
      renderContent: () => (
        <div className="wilds-command-content wilds-heartbeat-content">
          <WildzCommandInsight label="Wilds Heartbeat" value={`${trailPack.length} of 3 slots filled`} detail={trailSynergy.score >= 70 ? "Scout, capture and recovery are working together." : trailSynergy.score >= 45 ? "Scout and support are active. Different roles raise synergy." : "Bond with companions and combine different roles to raise synergy."} />
          <div className="wilds-heartbeat-pack" aria-label="Trail Pack leader and support companions">
            {trailPack.map((card, index) => {
              const progress = exactCompanionProgress(state, card);
              const mastery = projectWildsCardMastery(card);
              const element = creatureForm(card.manifest.formId)?.element ?? card.manifest.species;
              const mood = index === 0 ? heartbeatMood : progress.bond >= 60 ? "Devoted" : progress.bond >= 25 ? "Steady" : "Listening";
              return <article className={index === 0 ? "is-leader" : "is-support"} key={card.id}>
                <WildsCreatureThumbnail asset={card} />
                <div>
                  <small>{index === 0 ? "Leader" : `Support ${state.supportAssetIds.indexOf(card.id)+1}`} · {mastery.primary}</small>
                  <strong>{card.manifest.name}</strong>
                  <span>Lv. {progress.level} · {element} · {card.manifest.stats.power} PWR</span>
                  <em>{mood} mood · Bond {progress.bond}</em>
                  <small>{projectWildsTraversalCapabilities(card,state.adventureConditions[card.id] ?? emptyAdventureCondition(card.id)).capabilities.join(" · ") || "Ground travel"}</small>
                  <button type="button" className="wilds-pack-inspect" onClick={()=>inspectCompanion(card.id)}>View card</button>
                  {campCounts.has(card.id) && <small>{campCounts.get(card.id)} shared {campCounts.get(card.id)===1?"fire":"fires"}</small>}
                </div>
              </article>;
            })}
            {homeCompanions.length<2 && <div className="wilds-heartbeat-empty"><Icons.pulse aria-hidden="true" size={18} /><span>Meet another companion to travel with support.</span></div>}
          </div>
          <div className="wilds-heartbeat-synergy" aria-label="Pack synergy effects">
            <span><small>Pack synergy</small><strong>{trailSynergy.score}%</strong></span>
            <span><small>Role coverage</small><strong>{trailSynergy.coverage}/8</strong></span>
            <span><small>Active effects</small><strong>{trailSynergy.score >= 70 ? "Scout · capture · recovery" : trailSynergy.score >= 45 ? "Scout · support" : "Bonding"}</strong></span>
          </div>
          {homeCompanions.length>1 && <TrailReserve key={ownerReceizId} owner={ownerReceizId} cards={homeCompanions}
            conditions={state.adventureConditions} leader={activeAsset?.id} supports={state.supportAssetIds}
            promote={id=>dispatch({type:"select-asset",assetId:id,kaiUPulse})}
            assign={(slot,assetId)=>dispatch({ type: "assign-support", slot, assetId })}/>}
          <div className="wilds-heartbeat-echoes">
            <div><small>Pack memory</small><p>{heartbeatMemory}</p></div>
            <div><small>World whispers</small>{heartbeatWhispers.length ? heartbeatWhispers.map((message) => <p key={message}>{message}</p>) : <p>The trail is quiet. Your companions are listening for change.</p>}</div>
          </div>
        </div>
      )
    },
    {
      key: "vault",
      label: "Card Vault",
      icon: <Icons.box size={21} />,
      badge: state.inventory.length,
      status: `${state.inventory.length} sealed · ${activeAsset?.manifest.name ?? "No leader"}`,
      renderContent: () => (
        <div className="wilds-command-content wilds-vault-command-content">
          <div className="wilds-vault-sheet-heading">
            {crewCard?.owner === ownerReceizId ? <button className="wilds-open-market" type="button"
              onClick={() => dispatchStageOverlay({type:"panel", key:"crew"})}><Icons.chevronLeft size={16} aria-hidden="true" /> Back to crew</button>
              : <span><small>Portable card vault</small><strong>Choose your companion for the trail and battle.</strong></span>}
            <button className="wilds-open-market" onClick={openMarketFromVault} type="button"><Icons.store size={18} /> Open Market</button>
          </div>
          <WildsInventory
            onSendGift={sendWalletAsset}
            journalKey={journalScope}
            initialBreeding={openBreeding}
            buyBeans={beanOwner ? setBeanCount : undefined}
            admittedProofObjects={admittedProofObjects}
            crewCustody={crewCustody}
            firstName={firstName} trailName={trailName}
            readCrewHistory={crewExpeditions.history}
            state={state}
            ownerReceizId={ownerReceizId}
            kaiMoment={kaiMoment}
            focusedAssetId={vaultFocusedAssetId ?? state.selectedAssetId}
            automaticPreview={vaultFocusedAssetId == null}
            cardOrder={cardOrder}
            onCardOrderChange={setCardOrder}
            playerVault={createCurrentPlayerVault}
            playerVaultInput={createCurrentPlayerVaultInput}
            vaultAdmission={currentVaultAdmission}
            onPrepareCard={onPrepareCard}
            onExportCard={onExportCard}
            onExportVault={onExportVault}
            onPrepareVault={onPrepareVault}
            onInput={dispatch}
            onListAsset={lazyMarket ? listMarketCreature : onListAsset}
            marketListedAssetIds={currentMarketListedCardIds}
            onRestoreArtifact={async (file, confirmCardOnly, currentPlayState) => {
              const outcome = await onRestoreArtifact(file, confirmCardOnly, currentPlayState);
              if ("giftMessage" in outcome) return {...outcome, playState:walletSourceLive.current.state};
              const verifiedAssetIds = new Set(outcome.verifiedAssetIds);
              const restoredPlayState = {
                ...outcome.playState,
                pendingSyncAssetIds: outcome.playState.pendingSyncAssetIds.filter((assetId) => !verifiedAssetIds.has(assetId))
              };
              setState(restoredPlayState);
              resetTransientTraversal(restoredPlayState.player, projectWildsAquaticPresentationAtPosition({
                ...restoredPlayState.player,
                interiorFloorY: restoredPlayState.siteSpace.spaceId === "wildz.space.outer.v1" ? undefined : restoredPlayState.siteSpace.position.y,
                airborne: false,
                canSwim: false
              }).terrainElevation);
              setMovementMode(outcome.playerContinuity.settings.movementMode);
              setCardOrder(outcome.playerContinuity.settings.cardOrder);
              setVisualSettings(normalizeWildsVisualSettings(outcome.playerContinuity.settings.visual));
              presentation.setAudioSettings(normalizeWildsAudioSettings(outcome.playerContinuity.settings.audio));
              return { ...outcome, playState: restoredPlayState };
            }}
          />
        </div>
      )
    }
  ];

  return (
    <section className="panel play-panel wilds-play-panel" id="play" style={{ visibility: worldVisible ? "visible" : "hidden" }} inert={!worldVisible || undefined}>
      {profileReading && createPortal(renderJournal(),profileJournal)}
      <div className="play-header wilds-header">
        <div>
          <h2>
            <span>Play:</span> Receiz Wilds
          </h2>
          <p>{campaignName} is a living creature-card world: roam freely, meet trainers, complete the shared Kai story, and leave real achievements in its history.</p>
        </div>
        <div className="play-stats wilds-stat-strip" aria-label="Current game stats">
          <StatusPill tone="pink">{state.streak}x streak</StatusPill>
          <StatusPill tone="neutral">{state.beans} beans</StatusPill>
          <StatusPill tone="gold">Level {state.level}</StatusPill>
        </div>
      </div>

      <div className="wilds-shell wilds-playable-shell">
        <div className="wilds-world" data-wilds-wallet-state={walletController.status}>
          <div
            className={`wilds-stage${roamingBattle.dialogProps.open ? " roam-active" : ""}${creationPlacing ? " is-creation-placement" : ""}${state.encounter.phase === "hint" ? ` signal-${state.encounter.proximity}` : ""}${combatSurface === "pvp" ? " pvp-active" : ""}${multiplayerRosterOpen ? " multiplayer-roster-open" : ""}${combatSurface === "wild" || exclusiveOwner === "reward" ? " wild-battle-active" : ""}${commandPanelOpen ? " is-command-panel-open" : ""}${worldOverlayState.toolsOpen ? " is-world-tools-open" : ""}`}
            aria-label="Receiz Wilds playable 3D world"
            onPointerDownCapture={event=>{
              if (!event.isPrimary || event.button!==0 || !(event.target instanceof Element)) return;
              const button=event.target.closest("button:enabled");
              if (!button || !event.currentTarget.contains(button) ||
                !button.closest(".wildz-reference-home,.wilds-left-instrument-home,.wilds-map-status-home,.wildz-tools-home,.wildz-construction-control,.wildz-crew-control,.wilds-fernveil-passage-action")) return;
              if (!reducedMotion) playWildsHaptic("cycle");
              if (!presentation.audioSettings.muted) presentation.playCue("companion-tap");
            }}
            ref={gameplaySurfaceRef}
            tabIndex={-1}
          >
            {arrival && <div key={arrival} aria-hidden="true" className={"wilds-prism-arrival"+(reducedMotion?" is-quiet":"")}
              onAnimationEnd={event=>{if(event.target===event.currentTarget)setArrival("");}}><i/><b/></div>}
            <WildsWorldCanvas
              underRoof={underRoof}
              field={{
                enabled: fieldAvailable && !fieldGames.scene?.hand && worldVisible && worldDrawn && !conversation?.transmission && !conversation?.mini && !farewell,
                sensor: trailSensor, bondResponse, workReply, talking: !!conversation, onCall: conversation?.mini ? true :
                  farewell?.assetId===activeAsset?.id && farewell?.owner===ownerReceizId ? farewell ?? undefined : undefined,
                phrases: trailSpeech,
                onCaption:(assetId,text,until)=>{fieldCaption.current={owner:ownerReceizId,assetId,text,until};},
                feet: verticalTraversalRef, remember: journeyReady ? rememberJourney : undefined,
                owner: ownerReceizId, firstName, memories: journeyMemories, home: homeView?.position,
                fire, hand, activeLight:activeWorldCapability==="light",
                packFriend:familiar ? {name:familiar.manifest.name,count:campCounts.get(familiar.id)!} : undefined,
                meetDistance:meetPoint ? Math.hypot(state.player.x-meetPoint.x,state.player.z-meetPoint.z) : undefined,
                illuminate:!activeWorldCapability && quickCapabilityControls.some(c=>c.family==="light" && c.runtimeAvailable && c.capacity>0)
                  ? ()=>requestWildsCapability("light") : undefined,
                destination: trackedDestination,
                track: trackedDestination ? undefined : setTrackedDestination,
                // A locked output is distinct from mute. Preserve a prepared
                // greeting across the first tap, while keeping playback gated.
                capabilities: activeTraversalCapabilities, volume: fieldVolume,
                voiceContext: presentation.audioReady ? presentation.voiceContext : () => null
              }}
              presentJoystickMovement={presentJoystickMovement}
              battleMotion={wildBattleMotion}
              duel={exclusiveOwner === "combat" && combatSurface === "pvp" && multiplayer.activeBattle ? {
                battle: multiplayer.activeBattle, selfId: multiplayer.selfId,
                challenge: multiplayer.snapshot?.challenges.find(item => item.id === multiplayer.activeBattle?.challengeId)
              } : undefined}
              constructionTerrainPads={constructionTerrainPads}
              monumentLightState={monumentLightState}
              onWorldReady={handleWorldReady}
              onWorldInitialized={onWorldInitialized}
              embodiedAudioSources={embodiedAudioSources}
              crewModes={crewPreferences?.byAssetId}
            crewTravelMembershipRevision={crewExpeditions.runtimeMembershipRevision}
            crewTravelRuntime={crewExpeditions.runtime}
              homeResidents={homeResidents}
              activeCapabilityFamily={burrowBuilder.busy ? "burrow" : activeWorldCapability}
              activeWorkSource={activeWorkSource}
              sleepingCreationBed={sleepingInBed ? availableCreationBed : null}
              nourishment={{plants:nourishmentPlants, animals:wildAnimals, livestock:ownedLivestock, hunt:huntPresentation, reducedMotion:qualityProfile.reducedMotion, onInspect:inspectNourishment, onGather:gatherFood, onHunt:huntAnimal, onCapture:captureLivestock, onProduce:collectLivestockFood}}
              stewardPlacementPreview={stewardPlacementPreview}
              burrowPreview={burrowBuilder.preview ? {...burrowBuilder.preview,blocker:burrowBuilder.blocker} : null}
              creationEditing={creationOpen && !!liveCreationContext}
              creationPreview={creationPreview}
              creationNavigation={creationNavigation||undefined}
              creationSource={creationPhysical}
              creationWorldId={creationController?.scope().worldId||'wilds:global:v3'}
              constructionPreview={continuousBuilder.preview}
              constructionSelectionEnabled={continuousBuilder.selectionEnabled && worldInteractionEnabled}
              onSelectConstruction={continuousBuilder.selectComponent}
              onDragConstruction={continuousBuilder.adjusting ? continuousBuilder.dragPiece : undefined}
              activeConstructionId={continuousBuilder.open?continuousBuilder.selected?.componentId:undefined}
              explorerIdentityKey={ownerReceizId}
              aerialCapabilities={activeTraversalCapabilities}
              aerialStateRef={aerialStateRef}
              verticalTraversalRef={verticalTraversalRef}
              handActionsRef={handActionsRef}
              playerFacingRef={playerFacingRef}
              onJumpTravel={delta => {
                advanceLedge(delta);
                if (verticalTraversalRef.current.ledge) return;
                if(currentRide.current)advanceCurrent(delta);
                advanceSlide(delta);
                advanceFoodApproach();
                if (verticalTraversalRef.current.jumpVelocity === undefined || verticalTraversalRef.current.passiveFall) {jumpTravelRef.current = null; return;}
                const travel = jumpTravelRef.current;
                if (!travel || !canUseWorldStage()) return;
                const steps = advanceWildsJumpTravel(travel, delta);
                jumpTravelDispatching.current = true;
                try {for (let step = 0; step < steps; step++) dispatchWorldInput(travel.input);}
                finally {jumpTravelDispatching.current = false;}
              }}
              heldCreationEquipment={heldCreationEquipment}
              equipmentControlsRef={equipmentControlsRef}
              verticalIntentRef={verticalIntentRef}
              horizontalAllowedRef={horizontalAllowedRef}
              flightEndurancePotential={traversalPotentials.flightEndurance}
              liftPotential={traversalPotentials.lift}
              pressurePotential={traversalPotentials.pressure}
              aquaticPresentation={aquaticPresentation}
              state={presentationState}
              crouched={quietStance}
              running={groundRunning}
              presenceMotion={presenceMotion}
              contactSurfaceAt={embodiedSnapshot.surfaceAt}
              onPresenceSound={presentation.playContact}
              character={character} look={look} previewLook={studioDelivery?.preview}
              remotePlayers={multiplayer.fieldPlayers}
              crowd={multiplayer.atlasPresence?.crowd}
              qualityProfile={qualityProfile}
              onFrameSample={reportFrameSample}
              onAerialModeChange={setAerialMode}
              onLandingRequired={consumePendingAerialLanding}
              onAerialEnergyChange={setAerialEnergy}
              onVerticalReadoutChange={publishVerticalReadout}
              onCameraHeadingChange={updateCameraHeading}
              playerTapEnabled={worldInteractionEnabled && !placingInWorld}
              onSleepingPlayerTap={() => {
                if (!canUseWorldStage() || !["bed", "sleep"].includes(state.playerBreaths?.mode ?? "")) return;
                if (!activeAsset) {showWorldFeedback("Choose a companion to dream with."); return;}
                claimPlayModalOwner("dream");
                setDreamTrial(createWildsDreamTrial(activeAsset.id, readActionKaiUPulse()));
              }}
              searchEnabled={worldInteractionEnabled && (creationPlacing || discoveryActive || Boolean(stewardPlacementMode) || continuousBuilder.open || burrowBuilder.open)}
              resourcePending={Boolean(livingWorld.pendingCommand)}
              livingWorld={livingWorld.snapshot}
              livingPhysicalObstacles={livingPhysicalObstacles}
              livingStructureSupports={livingStructureSupports}
              fieldGame={fieldGames.scene}
              siteRuntime={siteRuntime}
              siteSpace={state.siteSpace}
              worldMode={settlementWorldMode}
              kaiMoment={!networkEnabled && fixtureDaylight ? fixtureDaylight : kaiMoment}
              worldExpression={!networkEnabled && fixtureDaylight ? undefined : kaiExpression}
              groveGrip={groveGrip} trailLight={trailLight}
              visualSettings={visualSettings}
              supportCards={trailSupportCards}
              vistaHeading={activeVistaId && nearbyOverlook?.id === activeVistaId ? nearbyOverlook.viewHeading : activeVistaId&&nearbyMonument?.id===activeVistaId?nearbyMonument.viewHeading:null}
              pageVisible={multiplayer.pageVisible}
              suspended={callCoversWorld || shouldSuspendWildsWorld(exclusiveOwner, worldOverlayState.panelKey, mapOpen, studioVisible)}
              onSelectPlayer={(player) => {
                if (canUseWorldStage()) multiplayer.selectPlayer(player);
              }}
              trainers={stations}
              onSelectTrainer={(trainer) => openTrainerEncounter(trainer, "world")}
              onSearchPoint={(point) => {
                if (creationPlacing) {
                  creationPoint.current?.({ x: point.x, y: (creationNavigation && creationFloorSupportAt(creationNavigation,state.siteSpace.spaceId,state.siteSpace.position)?.deckY) ?? point.surfaceWorldY, z: point.z,
                    ...(state.player.origin ? { origin: state.player.origin } : {}) });
                  return;
                }
                if (burrowBuilder.open) { burrowBuilder.point(point); return; }
                if (continuousBuilder.open) { continuousBuilder.point(point); return; }
                if (stewardPlacementMode) {
                  setStewardPlacementPreview(projectWildsStewardPlacement({ actorPosition: state.player, blueprintId: stewardPlacementMode, point }));
                  return;
                }
                dispatchLayeredSearch(point);
              }}
              clearancePiles={clearancePiles} onCollectClearance={pile=>{void collectClearancePile(pile);}}
              onInteractResource={handleWorldResource}
              onSitePortal={handleScenePortal}
              onSelectOverlook={(overlookId) => {
                if (!canUseWorldStage() || aerialMode !== "ground" || nearbyOverlook?.id !== overlookId) return;
                setActiveVistaId((current) => current === overlookId ? null : overlookId);
              }}
            />

            {nearbyMonument&&worldInteractionEnabled&&!creationOpen&&!continuousBuilder.open&&!burrowBuilder.open&&aerialMode==='ground'&&state.playerBreaths?.mode!=='bed'?<WildsMonumentPanel key={nearbyMonument.id} monument={nearbyMonument} lights={monumentLightState?.id===nearbyMonument.id?monumentLightState.lights:[0,0,0]} panorama={activeVistaId===nearbyMonument.id}
              onLightChange={next => {
                if (next.aligned && (!monumentLightState?.aligned || monumentLightState.id !== next.id)) {
                  presentation.playCue('route-complete');
                  setMonumentLightState({ ...next, activationAtMs: performance.now() });
                } else setMonumentLightState(next);
              }}
              onPanorama={()=>{if(canUseWorldStage())setActiveVistaId(current=>current===nearbyMonument.id?null:nearbyMonument.id);}}
              onScan={()=>{if(canUseWorldStage())dispatchLayeredSearch({x:nearbyMonument.position.x,z:nearbyMonument.position.z,surfaceWorldY:nearbyMonument.position.y});}}/>:null}
            {fieldGames.controls}
            {!fieldGames.playing && activeShowcase && worldInteractionEnabled && exclusiveOwner === 'none' && !creationOpen && !continuousBuilder.open && !burrowBuilder.open && !nearbyMonument && aerialMode === 'ground' ? (
              showcasePanelId === activeShowcase.id ? <WildsWorldInteractionPanel compact key={activeShowcase.id} label={activeShowcase.name}
                heading={<strong>{activeShowcase.name}</strong>} onClose={() => setShowcasePanelId(null)}>
                <p>{activeShowcase.description}</p>
                <button type="button" onClick={() => openWorldCreationPanel(activeShowcase.buildPrompt)}>Use this building idea</button>
                <button type="button" onClick={() => setShowcasePanelId(null)}>Close</button>
              </WildsWorldInteractionPanel> : !fieldGames.controls && <div className="wilds-site-portal-control wilds-showcase-interaction">
                <button type="button" onClick={() => setShowcasePanelId(activeShowcase.id)}>Building plans</button>
                {plansInReach ? <button type="button" onClick={() => openWorldCreationPanel(activeShowcase.buildPrompt)}>Study the cottage plan</button> : null}
              </div>
            ) : null}
            {burrowBuilder.open && worldInteractionEnabled ? <WildsBurrowBuilderPanel builder={burrowBuilder} /> : null}
            {continuousBuilder.open && worldInteractionEnabled ? <WildsContinuousBuilderPanel builder={continuousBuilder} materials={stewardMaterials} onOpenCatalogue={() => openLivingConstruction()} onUse={kind => {
              if (kind !== "bed") { openLivingConstruction(kind === "workshop" ? "tools" : "storage"); return; }
              const selected = continuousBuilder.selected;
              const bed = selected && livingWorld.snapshot ? resolveWildsConstructionFunction(livingWorld.snapshot, selected.componentId, "bed") : null;
              if (!bed || !canSleepInWildsBed(bed, state.player, state.siteSpace)) {
                showWorldFeedback("Move to the finished bed in this room to sleep."); return;
              }
              dispatch({ type: "rest", bed, at: kaiUPulseToISOString(kaiUPulse), kaiUPulse });
              continuousBuilder.close();
              showWorldFeedback("Sleeping in bed. Breaths and companion fatigue recover as Kai time advances.");
            }} /> : null}
            {stewardPlacementPreview ? <WildsStewardPlacementHud
              blueprintLabel={stewardCraft.blueprints.find(blueprint => blueprint.id === stewardPlacementPreview.blueprintId)?.label ?? "Build"}
              onCancel={() => {
                setStewardPlacementMode(null);
                setStewardPlacementPreview(null);
                showWorldFeedback("Placement released. The terrain is open to discovery again.");
              }}
              onConfirm={confirmStewardPlacement}
              partnerName={activeAsset?.manifest.name ?? activeCard.name}
              pending={Boolean(livingWorld.pendingCommand)}
              preview={stewardPlacementPreview}
            /> : null}

            <div aria-hidden={referenceHomeBlocked} className="wildz-reference-home" inert={referenceHomeBlocked ? true : undefined}>
              <WildzReferenceHud
              interior={state.siteSpace.spaceId === "wildz.space.outer.v1" ? undefined : {
                chart:state.explorationAtlas.caves?.[state.siteSpace.siteKey??""], physical:sitePhysical, spaceId:state.siteSpace.spaceId, lit:!!hand || activeWorldCapability==="light"
              }}
                identityKey={ownerReceizId}
                avatarImageUrl={playerAvatarImageUrl}
                remoteCrewMarkers={remoteCrewMarkers}
                crewMapSource={crewMapSource}
                character={character} look={studioDelivery?.preview??look}
                interactionEnabled={worldInteractionEnabled}
                modalOwned={exclusiveOwner !== "none"}
                heading={playerHeading}
                destination={trackedDestination}
                model={hudModel}
                onOpenMap={openWorldMap}
                onOpenProfile={openProfile}
                onOpenMission={() => {
                  if (canUseWorldStage()) setRequestedCommand("mission");
                }}
              />
            </div>

            {journalCamera && journalCamera===ownerReceizId && exclusiveOwner==="none" && !worldOverlayState.panelKey &&
              <JournalCamera key={journalScope} owner={journalScope} card={activeAsset ?? undefined} close={read=>{
                setJournalCamera(null);
                if(read)setRequestedCommand("journal");
              }}/>}
            <WildsRoamingBattle {...roamingBattle.dialogProps} />
            {exclusiveOwner === "none" ? <WildsRoamingNearby players={multiplayer.remotePlayers} selfId={multiplayer.selfId}
              position={state.player} pending={roamingAuthorizationPending || roamingBattle.dialogProps.pending}
              resumeLabel={roamingBattle.resumableEncounter ? roamingBattle.resumableEncounter.capturePhase === "captured" ? "Restore captured creature" : "Resume roaming encounter" : undefined}
              onResume={roamingBattle.resume}
              onChallenge={target => {
                if (!canUseWorldStage() || roamingAuthorizationPending) return;
                setRoamingAuthorizationPending(true);
                void walletController.secureTransferAuthority().then(() => roamingBattle.challenge(target))
                  .catch(cause => showWorldFeedback(cause instanceof Error ? cause.message : "The challenge could not start."))
                  .finally(() => setRoamingAuthorizationPending(false));
              }} /> : null}

            <WildsBalancedStatusHud
              camera={ownerReceizId && <WildsMomentShutter key={journalScope} owner={journalScope}
              available={worldInteractionEnabled && !backgroundHomesBlocked && !worldOverlayState.panelKey && journalCamera!==ownerReceizId
                && !continuousBuilder.open && !burrowBuilder.open && !fieldGames.playing && !creationOpen}
              allowed={canUseWorldStage} card={activeAsset ?? undefined} player={state.player}
              outside={state.siteSpace.spaceId==="wildz.space.outer.v1"} onRead={()=>setRequestedCommand("journal")}/>}
              audio={{
                radio:{scope:journalScope,mixer:presentation.radioMixer,scene:presentation.radioScene,
                  phase:kaiExpression.dayPhase,weekday:kaiMoment.weekday,beatKey:kaiExpression.transitionKey.beat,sides:kaiMoment.sides,
                  place:memorialAssetId || state.battle?.phase==="defeated"?"Still waters":
                    state.transformation || state.lineageReveal?"New beginnings":
                    aerialMode!=="ground"?"In flight":aquaticPresentation.mode==="swim"?"Below the waves":
                    state.siteSpace.spaceId.endsWith(":interior")?"Cavern echoes":
                    currentLandmark?.id==="hearttree-sanctum"?"Hearttree Sanctum":
                    currentLandmark?.id==="arena-of-echoes"?"Arena of Echoes":
                    currentLandmark?.id==="prism-arcade"?"Prism Arcade":
                    currentLandmark?.id==="wayfinder-hollow"?"Wayfinder Hollow":undefined,
                  showLine:worldVisible && !fieldGames.scene?.hand && worldInteractionEnabled && !worldOverlayState.panelKey && !journalCamera && !continuousBuilder.open && !burrowBuilder.open && !creationOpen},
                onChange: (settings) => { if (canUseWorldStage()) presentation.setAudioSettings(settings); },
                onUnlock: () => { if (canUseWorldStage()) void presentation.unlockAudio(); },
                ready: presentation.audioReady,
                fieldVoice, setFieldVoice, settings: presentation.audioSettings
              }}
              battleStick={battleStick}
              battleModalOwned={exclusiveOwner === "combat" && combatSurface === "pvp"}
              blocked={backgroundHomesBlocked}
              connected={multiplayer.mode === "receiz_live"}
              presenceUnavailable={multiplayer.mode === "reconnecting"}
              dismissSignal={commandDismissSignal}
              interactionEnabled={worldInteractionEnabled}
              kaiMoment={kaiMoment}
              modalOwned={exclusiveOwner === "multiplayer"}
              messenger={messenger}
              onOpenMarket={onOpenMarket}
              onMeet={state.siteSpace.spaceId==="wildz.space.outer.v1" ? id=>{
                const point=meetupDestination(multiplayer.remotePlayers.find(p=>p.playerId===id),Date.now());
                if(point) setTrackedDestination(point);
                else showWorldFeedback("That explorer is no longer available.",true);
              }:undefined}
              multiplayer={multiplayer}
              onEnterRaid={enterLivingRaid}
              onOpenCommandCenter={() => {
                if (!canUseWorldStage()) return;
                setRequestedCommand("commandCenter");
              }}
              onOpenWallet={(origin) => {
                if (!canUseWorldStage()) return;
                claimPlayModalOwner("wallet", origin);
                walletController.openTerminal();
              }}
              onSendPhi={(peer) => {
                if (!canUseWorldStage()) return;
                messenger.closeMessenger();
                setWalletMessagePeer(peer);
                walletController.resetTransfer();
                walletController.selectTransferRecipient(peer.handle);
                walletController.navigate("send");
                claimPlayModalOwner("wallet");
                walletController.openTerminal();
              }}
              resourceExchange={<WildsResourceExchange items={resourceExchange.items} cards={resourceExchange.cards} actions={resourceExchange.actions} availability={resourceExchange.availability} checkAvailability={resourceExchange.checkAvailability} peer={messenger.selectedPeer} />}
              onClaimResource={resourceExchange.actions.claim}
              onClaimCard={async (offer) => {
                const admission = await messenger.claimCardOffer(offer);
                dispatchWorldInput({ type: "import-card", asset: admission.card });
              }}
              onRosterOpenChange={handleMultiplayerRosterOpenChange}
              player={state.player}
              wallet={walletController}
              walletEnabled
              world={livingWorld}
            />

            {exclusiveOwner === "wallet" ? <WildsWalletTerminal
              threads={messenger.conversations} actor={marketOnly ? marketMessengerPrincipal ?? standaloneMessengerHandle ?? "" : multiplayer.selfId}
              resumeFunding={resumeWalletDeposit}
              fundingScope={walletReadIdentityKey && walletTradeOwnerHandle ? { keyId: walletReadIdentityKey, ownerHandle: walletTradeOwnerHandle } : undefined}
              inventoryCounts={{ resourceUnitsPending: walletSourceRowsPending, resourceUnits: projectWildsWalletResourceUnits(state, walletVisibleNourishment) + availableMaterialLots.length + availableWalletResourceLots.reduce((total, lot) => total + lot.quantity, 0) + walletPackagedResourceUnits + walletSourcePackedUnits, creatureCards: state.inventory.length }}
              actionHistory={state.actionHistory}
              livingOperations={livingWorld.snapshot?.livingOperations}
              cards={state.inventory}
              cardConditions={state.adventureConditions}
              materialLots={availableMaterialLots}
              nourishment={walletVisibleNourishment}
              ledgerMaterialLots={walletLedgerLots}
              stewardPhiAwards={stewardPhiAwards}
              resourceLots={availableWalletResourceLots}
              resourceCards={walletResourceCards}
              onUnpackResourceCard={unpackWalletSourcePackage}
              onSendAsset={sendWalletAsset}
              onProposeTrade={proposeWalletTrade}
              onApproveTrade={stagedWalletTrade.onApproveTrade}
              onRecoverTrade={stagedWalletTrade.onRecoverTrade}
              incomingTrades={walletTradeInbox}
              incomingAgreements={stagedWalletInbox}
              incomingAssets={stagedWalletTrade.incomingAssets}
              onAcceptIncomingAsset={stagedWalletTrade.onAcceptIncomingAsset}
              publicUsername={walletPublicUsername}
              state={walletController}
              onPrepareCard={(asset) => onPrepareCard(asset, createWildsPlayerVault({
                playerId: ownerReceizId,
                exportedAt: new Date().toISOString(),
                playState: state,
                character,
                settings: { avatarStyle: explorerStyle, movementMode, audio: presentation.audioSettings, cardOrder, visual: visualSettings },
                personalEvents: initialPlayerContinuity?.personalEvents ?? [],
                canonicalCursor: livingWorld.snapshot
                  ? { worldId: "wilds:global:v3", revision: livingWorld.snapshot.revision, eventId: livingWorld.snapshot.cursor?.eventId ?? null }
                  : initialPlayerContinuity?.canonicalCursor ?? { worldId: "wilds:global:v3", revision: 0, eventId: null },
                receipts: initialPlayerContinuity?.receipts ?? []
              }))}
              onSendCard={async (asset, targetHandle) => { await walletController.secureTransferAuthority(); return messenger.sendCardOffer(asset, targetHandle); }}
              onListCard={lazyMarket ? listMarketCreature : onListAsset}
              marketListedAssetIds={currentMarketListedCardIds}
              onSendResource={async (resourceLot, targetHandle) => {
                await walletController.secureTransferAuthority();
                const response = await fetch("/api/wilds/resources/transfers", {
                  method: "POST", credentials: "same-origin", cache: "no-store", headers: { "content-type": "application/json" },
                  body: JSON.stringify({ resourceLot, targetHandle })
                });
                const payload = await response.json().catch(() => null) as { claimUrl?: string; error?: string } | null;
                if (!response.ok || !payload?.claimUrl) throw new Error(payload?.error ?? "wilds_resource_transfer_failed");
                return { claimUrl: payload.claimUrl };
              }}
              onSendMaterial={async (materialLot, targetHandle) => {
                await walletController.secureTransferAuthority();
                const response = await fetch("/api/wilds/resources/transfers", {
                  method: "POST", credentials: "same-origin", cache: "no-store", headers: { "content-type": "application/json" },
                  body: JSON.stringify({ materialLot, targetHandle })
                });
                const payload = await response.json().catch(() => null) as { claimUrl?: string; error?: string } | null;
                if (!response.ok || !payload?.claimUrl) throw new Error(payload?.error ?? "wilds_material_transfer_failed");
                return { claimUrl: payload.claimUrl };
              }}
              onClose={() => { setResumeWalletDeposit(false); closeOwnedModal("wallet"); }}
              onNavigate={walletController.navigate}
              onOpenVaultCard={(assetId) => {
                setVaultFocusedAssetId(assetId);
                closeOwnedModal("wallet");
                window.requestAnimationFrame(() => {
                  setRequestedCommand("vault");
                  window.requestAnimationFrame(() => setVaultFocusedAssetId(null));
                });
              }}
              onRefresh={() => walletController.refresh()}
              onLookupRecipient={walletController.lookupRecipient}
              onSelectRecipient={walletController.selectTransferRecipient}
              onSelectReceiveCoordinate={walletController.selectReceiveCoordinate}
              onReviewAmount={walletController.reviewTransferAmount}
              onStage={() => { void walletController.stageTransfer(); }}
              onAuthorizationPointerStart={walletController.authorizationPointerStart}
              onAuthorizationPointerCancel={walletController.authorizationPointerCancel}
              onAuthorize={walletController.authorizeTransfer ?? undefined}
              onRecover={() => { void walletController.recoverTransfer(); }}
              onEditTransfer={walletController.editTransfer}
              onResetTransfer={walletController.resetTransfer}
              onReturnToMessages={walletMessagePeer ? () => {
                closeOwnedModal("wallet");
                messenger.openMessenger(walletMessagePeer);
                setWalletMessagePeer(null);
              } : undefined}
              onRequestReceive={(amountPhiMicro) => { void walletController.requestReceive(amountPhiMicro); }}
            /> : null}

            {creationOpen && liveCreationContext ? <CreationSession
              key={`${ownerReceizId}:${state.siteSpace.spaceId}`}
              starterPrompt={showcaseStarterPrompt}
              displayName={playerDisplayName} ownerId={ownerReceizId} spaceId={state.siteSpace.spaceId} cards={crewCards} conditions={state.adventureConditions}
              newPlacementPose={() => {
                const runtime = creationRuntime.current;
                if (!runtime || runtime.environment().spaceId !== liveCreationContext.spaceId) throw Error('Your location changed. Reopen the builder here.');
                const position = runtime.position();
                const forward=cameraRelativeMovement({x:0,z:-3},cameraHeadingRef.current);
                const p={...position,x:position.x+forward.x,z:position.z+forward.z};
                return {position:placementPoint(p,liveCreationContext.spaceId),yaw:liveCreationContext.pose.yaw};
              }}
              recover={suppliedCreationController ? undefined : localCreation.controller.recover}
              validatePlacement={suppliedCreationController ? undefined : validateWorldCreation}
              readWorldDraft={suppliedCreationController ? undefined : readWorldCreationDraft}
              onSaveObject={async instanceId => {
                const saved = await saveWorldCreationProofImage({ instanceId, resolve: localCreation.controller.resolve, world: livingWorld.currentSource, library: () => creationLibrary || null });
                const url = URL.createObjectURL(new Blob([saved.bytes.slice().buffer as ArrayBuffer], {type: saved.mimeType}));
                const link = document.createElement('a'); link.href = url; link.download = saved.filename; link.click();
                window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
              }} objectLibrary={creationLibrary} classes={creationPanelClasses} lots={availableMaterialLots} context={liveCreationContext} commit={(...args)=>commitCreation("world",...args)} objects={Object.values(creationPhysical.instances).flatMap(instance=>creationPhysical.definitions[instance.definitionDigest]?[{instance,definition:creationPhysical.definitions[instance.definitionDigest]}]:[])}
              cardAdmissions={creationCardAdmissions}
              onBuildStart={() => gameplaySurfaceRef.current?.focus({ preventScroll: true })}
              onMovementInput={dispatchJoystickInput} headingRef={cameraHeadingRef} onPlacementModeChange={setCreationPlacing}
              placementRef={creationPoint} onPreview={setCreationPreview} onClose={closeCreation}
              onManualBuild={openManualFromCreation}
              onGatherHay={() => gatherNearestStewardResource("gather")}
            /> : null}
            <WildzWorldControls
              onPrepareTalk={audibleOnTrail && fieldAvailable ? prepareTalk : undefined}
              onTalkPreview={!audibleOnTrail || !fieldAvailable ? undefined : words=>{
                if(!words || !activeAsset || !audibleOnTrail || !fieldAvailable || document.hidden || creatureVoiceBusy()) {
                  radioOpening.clear();
                  return;
                }
                const introduction=trailName?.preview(activeAsset.id,words);
                const address=personalAddress(firstName ?? "",words,false);
                if(address && !address.direct)return;
                try {
                  const brain=radioBrain();
                  if(!brain)return;
                  const topic=conversationTopic(words,brain,ownerReceizId);
                  const last=fieldCaption.current;
                  const place=trailSensor.location?.(activeAsset.id,ownerReceizId);
                  const scene:TrailConversation={
                    sharedNote:topic==="visit" || topic==="travel"
                      ? previewJourneyKind(topic,words,journeyMemories,activeAsset.id,state.player,place) : undefined,
                    mayAskName:trailName?.canAsk,
                    fieldLine:last?.owner===ownerReceizId && last.assetId===activeAsset.id && performance.now()<last.until ? last.text : undefined,
                    conditions:trailSensor.current?.(activeAsset.id,ownerReceizId),
                    observations:observeTrail(topic,place)
                  };
                  const text=introduction ?? address?.words ?? proofGroundedCreatureReply(brain,words,kaiMoment.uPulse,scene,ownerReceizId,repertoire.recent);
                  radioOpening.prepare(text,brain.performance.neuralInterface,companionTemperament(activeAsset) ?? "");
                } catch { radioOpening.clear(); }
              }}
              onTalk={!conversation?.mini && activeAsset && activeCondition && !activeCondition.retiredAt && activeCondition.life!=="dead"
                && discoveryActive && state.playerBreaths?.mode!=="sleep" && !sleepingInBed ? (origin,transmission)=>{
                if (!canUseWorldStage()) return;
                const last=fieldCaption.current;
                const quote=last?.owner===ownerReceizId && last.assetId===activeAsset.id && performance.now()<last.until ? last.text : undefined;
                if (!transmission) {
                  carryCreatureVoice(activeAsset.id,trailSpeech);
                  claimPlayModalOwner("talk",origin);
                }
                // Expanding an active radio turn only changes its surface.
                // Preserve the request, audio and exact observation in flight.
                if (!transmission && conversation?.transmission) {
                  setTalk({...conversation,transmission:undefined,quote:undefined});
                } else {
                  setTalk({owner:ownerReceizId,assetId:activeAsset.id,quote,transmission,sequence:++radioSequence.current});
                }
              } : undefined}
              onOpenMarket={origin => {
                if (!canUseWorldStage()) return;
                claimPlayModalOwner("market",origin);
                onOpenMarket(origin);
              }}
              equipment={equipmentControls}
              onJump={state.playerBreaths?.mode==='bed'||state.playerBreaths?.mode==='sleep'?undefined:()=>jumpPlayer()}
              ledgeStage={ledgeStage}
              ledgeNearby={ledgeNearby}
              crouched={quietStance}
              onCrouch={togglePlayerStance}
              onJumpKick={hand => {
                const vertical = verticalTraversalRef.current;
                if (!heldCreationEquipment && !vertical.ledge && !vertical.passiveFall && vertical.jumpVelocity!==undefined)
                  performPlayerHandAction(hand,"strike",true);
              }}
              onPadMotion={motion => {
                if (canUseWorldStage() && !state.battle && !verticalTraversalRef.current.ledge && !heldCreationEquipment)
                  handActionsRef.current.motion=motion;
              }}
              onHandGuide={(hand,guide) => {
                if (canUseWorldStage() && !state.battle && !verticalTraversalRef.current.ledge && !heldCreationEquipment)
                  guideWildsHand(handActionsRef.current,hand,guide);
              }}
              onHandAction={state.playerBreaths?.mode==='bed'||state.playerBreaths?.mode==='sleep'?undefined:performPlayerHandAction}
              onOpenCreation={() => openWorldCreationPanel()}
              onOpenCrew={() => { if (canUseWorldStage()) setRequestedCommand("crew"); }}
              onBeginConstruction={()=>selectLivingBuildPiece(continuousBuilder.kind)}
              buildingActive={continuousBuilder.open||burrowBuilder.open}
              aerialEnergy={aerialEnergy}
              aerialMode={aerialMode}
              aquaticPresentation={aquaticPresentation}
              verticalIntentRef={verticalIntentRef}
              verticalReadout={verticalReadout}
              activeCard={activeAsset}
              cameraHeadingRef={cameraHeadingRef}
              steeringRef={presenceMotion.steeringRef}
              cardConditions={state.adventureConditions}
              capabilityControls={quickCapabilityControls}
              capabilityContexts={activeCapabilityContexts}
              cardOrder={cardOrder}
              commandItems={commandItems}
              materialCounts={stewardMaterials}
              nourishment={{ state: walletVisibleNourishment, kaiUPulse: nourishmentKaiUPulse, fuelPercent: livePlayerBody.fuelPercent, onEat: eatFood, onOpen: openNourishmentSatchel }}
              companionProgress={state.companionProgress}
              dismissSignal={commandDismissSignal}
              exclusiveOwner={exclusiveOwner}
              gestureCancelSignal={gestureCancelSignal}
              movementMode={movementMode}
              onAerialToggle={toggleAerialTraversal}
              nearbyCards={state.inventory}
              clearRosterArrival={clearRosterArrival}
              overlayDispatch={dispatchStageOverlay}
              overlayState={worldOverlayState}
              onAudioCue={presentation.playCue}
              onCardOrderChange={setCardOrder}
              onInput={dispatchJoystickInput}
              onMovementModeChange={setMovementMode}
              bedSleep={availableBed || availableCreationBed || state.playerBreaths?.mode === 'sleep' ? { sleeping: sleepingInBed || state.playerBreaths?.mode === 'sleep', onToggle: () => {
                if (sleepingInBed || state.playerBreaths?.mode === 'sleep') dispatchWorldInput({ type: "wake" });
                else sleepHere();
              } } : undefined}
              onRest={() => dispatchWorldInput({ type: "rest", at: new Date().toISOString() })}
              onKindle={kindle ? ()=>{
                if(!canUseWorldStage())return;
                if(!burningFire)campAction("build",true);
                else if(nearFire)setCampOpen(true);
                else setTrackedDestination({label:"Your bonfire",...burningFire,fireUntil:burningFire.until});
              } : undefined}
              fireAction={burningFire ? nearFire ? "Tend bonfire" : "Find bonfire" : "Start a fire"}
              onEcho={leadElement==="Stone" && discoveryActive && !placingInWorld && !combatSurface && !conversation && !campHud ? ()=>{
                if (!canUseWorldStage()) return;
                const caves = siteRuntime.sites.filter(site => (site.family==="cave" || site.family==="cavern")
                  && projectWildsDiscoveryAccess(site,activeTraversalCapabilities).ready);
                const cave = nearestUnvisitedWildsSite(caves,state.explorationAtlas.siteKeys,state.player);
                presentation.playContact({assetId:"climb-rock",gain:.24,pan:0,playbackRate:.65,group:"effects"});
                if (!cave) { showWorldFeedback("The stone falls quiet. No new passage nearby."); return; }
                const entrance = carryWorldPoint(state.player,{x:cave.entrance.x,z:cave.entrance.z});
                setTrackedDestination({...entrance,label:"Hollow stone",companionSite:cave.key});
                if (!reducedMotion) playWildsHaptic("confirm");
                showWorldFeedback("The stone rings hollow "+wildsTrailDirection(state.player,entrance)+".");
              } : undefined}
              onTeleport={teleportLead ? ()=>showAtlas("teleport") : undefined}
              onRequestCapability={requestWildsCapability}
              onSelectCard={(assetId) => dispatchWorldInput({ type: "select-asset", assetId })}
              commandOrigin={commandOrigin}
              traversalCapabilities={activeTraversalCapabilities}
            />

            {nourishmentActionSource && exclusiveOwner === 'none' && !creationOpen ? <WildsNourishmentActions source={nourishmentActionSource}
              player={nourishmentPlayer} huntBlocker={huntingSupport.blocker} captureBlocker={captureBlocker} packFull={foodPackFull}
              onClose={() => setNourishmentActionId(null)} onGather={gatherFood} onHunt={huntAnimal} onCapture={captureLivestock} onProduce={collectLivestockFood} /> : null}

            {exclusiveOwner === "combat" && combatSurface === "wild" && wildBattleActive && state.battle ? (
              <WildsBattle
                key={state.battle.encounterSeed}
                battle={state.battle}
                stick={battleStick}
                feedback={wildBattleFeedback}
                motionActive={wildBattleMotionActive}
                throwing={!!struggle}
                encounterPhase={state.encounter.phase}
                encounterPlacement={state.encounter.phase === "idle" ? undefined : state.encounter.placement}
                inventory={homeCompanions}
                onAction={(action) => {
                  battleAbilityCue.current = !state.battle ? null
                    : action.type === "ability" ? { before: state.battle, slot: action.slot }
                    : action.type === "switch" ? { before: state.battle, slot: 0, switchHp: action.player.currentHealth ?? action.player.health }
                    : null;
                  if (action.type === "capture" && state.battle && !reducedMotion) {
                    setCast({seed: state.battle.encounterSeed, turn: state.battle.turn});
                  }
                  dispatch({ type: "battle-action", action, at: new Date().toISOString() });
                }}
                onDismiss={() => {
                  releasePlayModalOwner("combat");
                  dispatch({ type: "dismiss-reveal" });
                }}
              />
            ) : null}

            {campHud && <WildsCampHud timber={!!stick} lighting={lighting} kit={camp} conditions={trailConditions} notice={campNotice}
                close={()=>{setCampOpen(false);setCampNotice("");}}
                act={action=>{if(canUseWorldStage()) campAction(action);}}/>}

            {discoveryActive && !combatSurface && !fieldGames.playing ? <div className={`wilds-search-reticle ${state.encounter.phase === "idle" ? "" : activeProximity}`} aria-live="polite">{proximityLabel}</div> : null}

            {trackedDestination && guidance && !fieldGames.scene?.hand && !campHud && exclusiveOwner === "none" ? <div className="wilds-tracked-destination">
              <button className="wilds-bearing" aria-label={`Show ${trackedDestination.label} on map, ${wildsTrailDirection(state.player, trackedDestination)}`}
                title={trackedDestination.label} onClick={openWorldMap} type="button">
                <span ref={bearingRef} aria-hidden="true" style={{transform:guidance.arrived ? "none" : `rotate(calc(${guidance.bearing}rad + var(--view, 0rad)))`}}>
                  {guidance.arrived ? "◇" : <svg viewBox="0 0 20 20" width="17" height="17"><path fill="currentColor" d="M10 1 18 18 10 14 2 18Z"/></svg>}
                </span>{guidance.text}
              </button>
              {trackedDestination.resourceKind === "hay" && Math.hypot(trackedDestination.x - state.player.x, trackedDestination.z - state.player.z) <= 5.5 ? <button className="wilds-resource-gather" disabled={Boolean(livingWorld.pendingCommand) || aerialMode !== "ground"} onClick={() => gatherNearestStewardResource("gather")} type="button">Gather hay</button> : null}
              <button aria-label="Clear tracked destination" onClick={() => setTrackedDestination(null)} type="button"><Icons.close size={16} /></button>
            </div> : null}
            {!struggle && exclusiveOwner !== "reward" && (!combatSurface || captureToastActive) ? <div className={`wilds-event-toast${captureToastActive ? " is-capture" : ""}`} aria-live="polite"
              aria-hidden={hideFieldEvent} style={hideFieldEvent ? { opacity: 0, pointerEvents: "none" } : undefined}>
              {captureToastActive ? <Icons.seal aria-hidden="true" size={19} /> : null}
              {captureToastActive ? <span key={worldFeedbackRevision}>{fieldEvent}</span>
                : <FieldCue key={worldFeedbackRevision} cards={nearbyCreatureCards(state.player)} message={fieldEvent} />}
              {captureToastActive ? <small>Portable proof sequence</small> : null}
            </div> : null}
          </div>

        </div>
      </div>
      {(modalOwner==="talk" || (modalOwner==="none" && (conversation?.mini || (conversation?.transmission && fieldAvailable)))) && conversation && activeAsset && <CreatureConsciousnessPanel
        key={JSON.stringify([ownerReceizId,activeAsset.id,conversation.sequence])} asset={activeAsset} ownerReceizId={ownerReceizId} journalKey={journalScope}
        firstName={firstName} trailName={trailName} kaiMoment={kaiMoment} playerPosition={state.player} journeyMemories={journeyMemories}
        cardAdmission={cardAdmission} field={{repertoire,observe:observeTrail,setCallCoversWorld,mini:!!conversation.mini,finishMini:()=>{
          if (!document.hidden) {
            setFarewell({endedAt:performance.now(),owner:ownerReceizId,assetId:activeAsset.id});
            gameplaySurfaceRef.current?.focus({preventScroll:true});
          }
          setTalk(null);
        },resize:mini=>{
          setFarewell(null);
          if (!mini) claimPlayModalOwner("talk");
          setTalk(current=>current && {...current,mini});
        },portrait:<WildsExplorerPortrait identityKey={ownerReceizId} digest={character.digest} appearance={dress(projectWildsExplorerAppearance(character),look)}/>,
          sensor:trailSensor,fatigue:activeCondition?.fatigue,transmission:conversation.transmission,volume:fieldVolume,quote:conversation.quote,close:()=>setTalk(null),
          radioOpening:conversation.transmission ? radioOpening : undefined, phrases:trailSpeech, voiceContext:presentation.voiceContext}}
        onObserved={turn=>{fieldCaption.current=null;dispatch({type:"record-creature-observation",turn});}} />}
      {mapMounted ? <WildsWorldMap
        currentCave={state.siteSpace.spaceId==="wildz.space.outer.v1" ? null : state.siteSpace.siteKey}
        pageVisible={multiplayer.pageVisible}
        sceneryClearance={sitePhysical.sceneryClearance}
        kaiUPulse={kaiMoment.uPulse}
        viewerOwnerId={ownerReceizId}
        creationPhysical={creationPhysical}
        onCivicCommand={walletReadIdentityKey ? livingWorld.submitCivicCommand : undefined}
        onRefreshWorld={livingWorld.refresh}
        builder={{
          active: atlasBuildOpen,
          position: atlasBuildSite ?? null,
          preview: atlasBuildPreview,
          onOpen: () => setAtlasBuildOpen(true), onClose: closeAtlasBuild,
          onChooseSite: position => {
            if (!atlasBuildOpen || !atlasBuildPreview || atlasBuildMoving) setAtlasBuildSite({ ...position, yaw: atlasBuildSite?.yaw ?? 0 });
          },
          onDropSite: position => setAtlasBuildSite({ ...position, yaw: atlasBuildSite?.yaw ?? 0 }),
          panel: !atlasBuildOpen ? null : atlasContext && atlasBuildSite ? <WildsAtlasBuilderPanel
            key={ownerReceizId} ownerId={ownerReceizId} spaceId={atlasContext.spaceId} context={atlasContext}
            actorPosition={creationRuntime.current.position()} actorSpaceId={state.siteSpace.spaceId}
            cards={crewCards} conditions={state.adventureConditions} lots={availableMaterialLots} cardAdmissions={creationCardAdmissions}
            validatePlacement={validateAtlasBuild} recover={suppliedCreationController ? undefined : localCreation.controller.recover}
            commit={commitAtlasBuild}
            moving={atlasBuildMoving} onMove={() => setAtlasBuildMoving(value => !value)}
            onAdjust={setAtlasBuildSite} onUndo={undoAtlasBuildSite} canUndo={Boolean(atlasPlacement?.past.length)}
            onPreview={setAtlasBuildPreview} onCommitting={setAtlasBuildCommitting}
            onTrackSite={() => setTrackedDestination({ ...atlasBuildSite,label: "Build site" })}
          /> : <p>Choose a spot on charted terrain to start.</p>
        }}
        canSwim={canSwim}
        teleportMode={teleportMode}
        teleportCompanion={teleportLead?.manifest.name}
        onRift={riftTo}
        trackedDestination={trackedDestination}
        onClearDestination={() => setTrackedDestination(null)}
        onTrackDestination={point=>setTrackedDestination(point && state.player.origin ? {...point,origin:state.player.origin} : point)}
        civic={civic}
        crewMapSource={crewMapSource}
        currentPosition={state.player}
        discoveredLandmarkIds={discoveredLandmarkIds}
        explorationAtlas={state.explorationAtlas}
        savedPlaces={state.savedPlaces}
        onSavePlace={savePlace}
        onImportMap={atlas => setState(current => ({
          ...current,
          explorationAtlas: mergeWildsMapDiscovery(current.explorationAtlas, atlas)
        }))}
        atlasPresence={multiplayer.atlasPresence}
        missionProgress={state.missionProgress}
        onClose={() => {
          releasePlayModalOwner("map");
          setMapOpen(false);
        }}
        open={exclusiveOwner === "map" && mapOpen}
        qualityProfile={qualityProfile}
        reducedMotion={reducedMotion}
        remotePlayers={multiplayer.remotePlayers}
        worldMastery={state.worldMastery}
        livingWorld={livingWorld.snapshot}
        ecologyKnowledge={state.ecologyKnowledge}
        bossKnowledge={state.bossKnowledge}
        trainers={sagaTrainers}
      /> : null}
      <WildsVisitedSurface active={exclusiveOwner === "landmark"}>
      <WildsLandmarkExperience
        access={activeLandmarkId && activeLandmarkId !== "wayfinder-hollow" ? evaluateLandmarkAccess(WILDS_FLAGSHIP_LANDMARKS.find((item) => item.id === activeLandmarkId)!, landmarkProgress) : null}
        card={activeAsset}
        roster={state.inventory}
        hearttreeConditions={state.hearttreeConditions}
        hearttreeSquadAssetIds={state.hearttreeSquadAssetIds}
        vaultAdmission={currentVaultAdmission}
        guestId={multiplayer.guestId}
        landmarkId={exclusiveOwner === "landmark" && activeLandmarkId !== "wayfinder-hollow" ? activeLandmarkId : null}
        onExit={() => {
          releasePlayModalOwner("landmark");
          setActiveLandmarkId(null);
        }}
        onAudioCue={presentation.playCue}
        onHearttreeReceipt={(receipt) => dispatch({ type: "hearttree-admit", receipt })}
        onHearttreeSquadChange={(assetIds) => dispatch({ type: "hearttree-select-squad", assetIds })}
        onArenaCommit={commitArenaSettlement}
        onUnlock={unlockLandmark}
        worldMode={settlementWorldMode}
      />
      </WildsVisitedSurface>
      {exclusiveOwner === "dream" && dreamTrial ? <WildsDreamWorld
        key={dreamTrial.id}
        memories={journeyMemories}
        traceMemory={state.siteSpace.spaceId==="wildz.space.outer.v1"?memory=>{
          if(!journeyMemories.some(row=>row.id===memory.id) || !projectWorldPoint(memory.position,state.player.origin))return;
          setTrackedDestination({...memory.position,label:memory.kind==="met"?"First meeting":memory.label});
        }:undefined}
        previousKind={lastDream}
        onDream={setLastDream}
        sound={presentation.playCue}
        trial={dreamTrial}
        party={{character,look,identityKey:ownerReceizId,cards:[dreamTrial.assetId,...accompanyingAssetIds.filter(id=>id!==dreamTrial.assetId)].slice(0,3)
          .flatMap(id=>trailCard(state.inventory,id)??[])}}
        companionName={trailCard(state.inventory, dreamTrial.assetId)?.manifest.name ?? "Your companion"}
        resultMessage={state.lastEvent}
        readKaiUPulse={readActionKaiUPulse}
        onComplete={(trial,taps) => dispatch({type: "dream-trial", trial, taps})}
        onExit={(lost,total,checkpoints) => {
          releasePlayModalOwner("dream"); setDreamTrial(null);
          dispatch({type:"wake"});
          showWorldFeedback((lost?"The dream faded":"You left the dream")+" · "+total+" gates"+(checkpoints>0 && state.actionHistory.some(entry=>entry.title==="Astral vision" && entry.uPulse>=dreamTrial.enteredUPulse)?" · Look in Mission for your vision.":""),true);
        }}
      /> : null}
      {exclusiveOwner === "trainer" && activeTrainer && activeAsset && trainerEncounter ? <WildsTrainerEncounter
        activeCard={activeAsset}
        encounter={trainerEncounter}
        onAccept={(rosterIds) => sendTrainerEncounter({ type: "accept", rosterIds })}
        onCancel={() => {
          releasePlayModalOwner("trainer");
          sendTrainerEncounter({ type: "cancel" });
          setActiveTrainer(null);
          setTrainerEncounter(null);
        }}
        onContinue={() => {
          sendTrainerEncounter({ type: "continue" });
          window.setTimeout(() => {
            releasePlayModalOwner("trainer");
            setActiveTrainer(null);
            setTrainerEncounter(null);
          }, 180);
        }}
        onRematch={() => sendTrainerEncounter({ type: "rematch" })}
        onSkipTransition={() => sendTrainerEncounter({ type: "skip-transition" })}
        onTransitionComplete={() => sendTrainerEncounter({ type: "transition-complete" })}
        playerLevel={sagaPlayer?.trainerLevel ?? state.level}
        roster={activeTrainer.tournament ? [] : state.inventory}
        trainer={activeTrainer}
      /> : null}
      {exclusiveOwner === "combat" && combatSurface === "trainer" && activeTrainer && activeAsset && trainerEncounter?.phase === "combat" ? <MortalArenaExperience
        card={activeAsset}
        roster={activeTrainer.tournament ? [] : state.inventory}
        opponent={projectCampaignOpponentFromTrainer(activeTrainer)}
        trainerFormId={activeTrainer.rosterFormIds[0]}
        resultPresentation="director"
        onAudioCue={presentation.playCue}
        onCommit={(settlement, path) => {
          commitArenaSettlement(settlement);
          const outcome = settlement.result.outcome === "victory" ? "player_victory" : settlement.result.outcome === "fled" ? "fled" : "trainer_victory";
          sendTrainerEncounter({
            type: "settlement-committed",
            settlementId: settlement.id,
            result: {
              outcome: activeTrainer.tournament && settlement.result.winnerSide === null ? "draw" : outcome,
              xp: activeTrainer.tournament ? 0 : outcome === "player_victory" ? 60 : outcome === "fled" ? 18 : 30,
              bond: activeTrainer.tournament ? 0 : outcome === "player_victory" ? 2 : outcome === "fled" ? 0 : 1,
              arenaPathStage: path.stage
            }
          });
          if (activeTrainer.tournament) {
            if (settlement.canonicalReceipt && settlement.result.winnerSide !== null) {
              void livingWorld.settleTournamentBattle(activeTrainer.tournament.id, settlement.canonicalReceipt)
                .catch(error => handleStoryCommandError(error, "The match is saved. Check today’s bracket for the latest result."));
            }
            return;
          }
          void livingWorld.settleTrainerBattle(saga.dayId, activeTrainer.id, outcome)
            .catch((error) => handleStoryCommandError(error, "Trainer battle progress could not save. Try again."));
        }}
        onExit={() => {
          releasePlayModalOwner("combat");
          setActiveTrainer(null);
          setTrainerEncounter(null);
        }}
        onUnlock={unlockLandmark}
      /> : null}
      <WildsVisitedSurface active={exclusiveOwner === "settlement"}>
      <WildsSettlementExperience
        actorId={civicActorId}
        card={activeAsset}
        civic={civic}
        livingWorld={livingWorld.snapshot}
        onAudioCue={presentation.playCue}
        onDistrictChange={setActiveDistrictId}
        onCivicEvent={(event) => dispatch({ type: "record-civic-event", event })}
        onExit={() => {
          releasePlayModalOwner("settlement");
          setActiveLandmarkId(null);
        }}
        open={exclusiveOwner === "settlement" && activeLandmarkId === "wayfinder-hollow"}
        remotePlayers={multiplayer.remotePlayers}
        worldMode={settlementWorldMode}
      />
      </WildsVisitedSurface>
      <WildsVisitedSurface active={exclusiveOwner === "ecology"}>
      <WildsEcologyExperience
        card={activeAsset}
        onExit={() => {
          releasePlayModalOwner("ecology");
          setActiveEcologySiteId(null);
        }}
        onSubmit={async ({ siteId, amount }) => {
          const projection = await livingWorld.contributeEcology(siteId, state.player, amount);
          const admitted = projection.ecologySites[siteId];
          const cursor = projection.cursor;
          if (!admitted || !cursor || !activeAsset) throw new Error("wilds_ecology_contribution_receipt_missing");
          dispatch({
            type: "record-ecology-event",
            event: createWildsEcologyReceipt({
              actorId: civicActorId,
              siteId: admitted.id,
              familyId: admitted.familyId,
              kind: "activity.accepted",
              sourceEventId: cursor.eventId,
              occurredAt: cursor.pulse,
              canonicalRevision: projection.revision,
              mastery: amount,
              cardProofDigest: activeAsset.proof.digest
            })
          });
          presentation.playCue(ecologyAudioCue(admitted.phase === "aftermath" ? "resolved" : "step", admitted.familyId));
        }}
        open={exclusiveOwner === "ecology" && Boolean(activeEcologySite)}
        participantCount={(activeEcologySite?.participantIds.length ?? 0) + 1}
        site={activeEcologySite}
        worldMode={settlementWorldMode}
      />
      </WildsVisitedSurface>
      {activeGrove ? <WildsRegenerativeGroveExperience
        open={exclusiveOwner === "ecology" && Boolean(activeGrove)}
        grove={activeGrove}
        companion={activeAsset && activeCondition ? {
          name: activeAsset.manifest.name,
          willing: Boolean(activeGroveMandate),
          energy: Math.max(0, 100 - activeCondition.fatigue),
          fatigue: activeCondition.fatigue
        } : null}
        actions={activeGroveActions}
        busyAction={groveBusyAction}
        reconnecting={groveBusyAction !== null && livingWorld.mode === "receiz_recovery_pending"}
        error={riftError || null}
        collectedHoney={groveCollectedHoney}
        onAction={(action) => {
          const preview = activeGrovePreviews.find((candidate) => candidate.action === action);
          if (!preview?.valid || groveBusyAction) return;
          const emission = wildsWorldSourceEmission(livingWorld.snapshot);
          const nextGrove = admitWildsGroveAction({ grove: activeGrove, preview });
          const nextEmission = admitWildsEmissionOutcome({
            emission,
            operation: preview.operation,
            contributionClass: preview.operation.category === "construction" ? "construction" : "ecology",
            preview: preview.emission
          });
          const resourceLot = createWildsGroveResourceLot({
            operation: preview.operation,
            ownerReceizId,
            sourceGrove: { groveId: activeGrove.groveId, head: activeGrove.head, honey: activeGrove.materials.honey },
            admittedGrove: { groveId: nextGrove.groveId, head: nextGrove.head, parentHead: nextGrove.parentHead, honey: nextGrove.materials.honey }
          });
          setGroveBusyAction(action);
          setGroveCollectedHoney(false);
          beginWorldActionFeedback();
          void livingWorld.actInGrove(preview.operation, nextGrove, nextEmission, preview.emission.amountPhiMicro, resourceLot, activeGroveMandate)
            .then((projection) => {
              const admitted = projection.groves[activeGrove.groveId];
              if (!admitted || admitted.head !== nextGrove.head) throw new Error("wilds_grove_admission_missing");
              if (resourceLot) {
                const collected = projection.resourceLots[resourceLot.lotId];
                const custodian = projection.resourceCustody[resourceLot.lotId]?.ownerReceizId ?? collected?.ownerReceizId;
                if (collected?.head !== resourceLot.head || !sameWildzPlayerCoordinate(custodian, ownerReceizId)) {
                  throw new Error("wilds_grove_resource_admission_missing");
                }
                setGroveCollectedHoney(true);
              }
            })
            .catch((cause) => showWorldFeedback(friendlyWildsGameplayError(cause, "The grove is holding this work safely. Try again.")))
            .finally(() => setGroveBusyAction(null));
        }}
        onOpenWallet={() => {
          walletController.navigate("assets");
          claimPlayModalOwner("wallet");
          walletController.openTerminal();
        }}
        onExit={() => {
          releasePlayModalOwner("ecology");
          setActiveGroveId(null);
          setGroveBusyAction(null);
        }}
      /> : null}
      <WildsVisitedSurface active={exclusiveOwner === "raid"}>
      <WildsRaidExperience
        boss={activeRaidBoss}
        busyIntent={raidBusyIntent}
        canonical={livingWorld.mode === "receiz_live"}
        cardName={activeAsset?.manifest.name ?? activeCard.name}
        connected={activeRaid?.connected ?? false}
        encounter={activeRaidEncounter}
        error={raidError}
        onAction={(intent) => {
          if (!activeRaid || !activeAsset || !activeRaidBoss || !activeRaidRoles) return;
          beginWorldActionFeedback();
          setRaidError(null);
          setRaidBusyIntent(intent);
          void livingWorld.actRaid(activeRaid.bossId, activeRaid.roundId, intent).then((projection) => {
            const boss = projection.bosses[activeRaid.bossId];
            const round = projection.raids[activeRaid.roundId];
            const cursor = projection.cursor;
            if (!boss || !round || !cursor) throw new Error("wilds_raid_receipt_missing");
            const encounter = round.encounter as WildsRaidEncounterState | undefined;
            const impact = encounter?.actions.at(-1)?.impact ?? 0;
            dispatch({
              type: "record-raid-event",
              event: createWildsRaidReceipt({
                actorId: civicActorId,
                bossId: boss.id,
                familyId: boss.familyId as WildsBossFamilyId,
                roundId: round.id,
                actionId: `action:${cursor.eventId}`,
                sourceEventId: cursor.eventId,
                kind: "action",
                role: activeRaidRoles.primary,
                placement: activeRaid.placement,
                contributionBand: impact >= 1_400 ? "legendary" : impact >= 900 ? "strong" : impact >= 400 ? "steady" : "light",
                result: boss.phase === "defeated" ? "victory" : "accepted",
                revision: projection.revision,
                occurredAt: cursor.pulse,
                cardProofDigest: activeAsset.proof.digest
              })
            });
            presentation.playCue(bossAudioCue(boss.phase === "defeated" ? "defeat" : boss.phase === "transforming" ? "transform" : boss.phase === "vulnerable" ? "vulnerable" : "action", boss.familyId as WildsBossFamilyId));
          }).catch((error) => { const message = friendlyWildsGameplayError(error, "The boss action could not finish. Please retry."); setRaidError(message); showWorldFeedback(message); }).finally(() => setRaidBusyIntent(null));
        }}
        onClose={() => {
          if (!activeRaid) return;
          releasePlayModalOwner("raid");
          void livingWorld.retreatRaid(activeRaid.bossId, activeRaid.roundId).catch(() => undefined);
          if (raidReturnPosition) setState((current) => ({ ...current, partyTravelRevision: nextWildsPartyTravelRevision(current.partyTravelRevision), player: raidReturnPosition }));
          setActiveRaid(null);
          setRaidError(null);
          setRaidReturnPosition(null);
        }}
        onLease={(status) => {
          if (!activeRaid) return;
          beginWorldActionFeedback();
          void livingWorld.leaseRaid(activeRaid.bossId, activeRaid.roundId, status).then(() => setActiveRaid((current) => current ? { ...current, connected: status === "connected" } : current)).catch((error) => showWorldFeedback(error instanceof Error ? error.message : "wilds_raid_lease_failed"));
        }}
        onRetreat={() => {
          if (!activeRaid) return;
          void livingWorld.retreatRaid(activeRaid.bossId, activeRaid.roundId).finally(() => {
            releasePlayModalOwner("raid");
            if (raidReturnPosition) setState((current) => ({ ...current, partyTravelRevision: nextWildsPartyTravelRevision(current.partyTravelRevision), player: raidReturnPosition }));
            setActiveRaid(null);
            setRaidReturnPosition(null);
          });
        }}
        open={exclusiveOwner === "raid" && Boolean(activeRaid && activeRaidBoss && activeRaidRound)}
        placement={activeRaid?.placement ?? "support"}
        raid={activeRaidRound}
        role={activeRaidRoles?.primary ?? "steward"}
      />
      </WildsVisitedSurface>
      {exclusiveOwner === "reward" ? <WildsCaptureReward asset={captureRewardAsset} origin={cast?.origin}
        condition={captureRewardAsset ? state.adventureConditions[captureRewardAsset.id] : undefined}
        onSaveProof={captureRewardAsset ? () => onExportCard(captureRewardAsset, createCurrentPlayerVault) : undefined} onClose={() => {
        closeOwnedModal("reward");
      }} onOpenVault={() => {
        closeOwnedModal("reward");
        if (captureRewardAsset) setVaultFocusedAssetId(captureRewardAsset.id);
        window.requestAnimationFrame(() => setRequestedCommand("vault"));
      }} /> : null}
      {shopName && <Outfitters key={ownerReceizId} character={character}
        studio={onOpenStudio ? () => {
          setOutfitter(undefined);
          if (!canUseWorldStage()) return;
          const origin=document.querySelector<HTMLElement>(".wilds-world-tools-trigger");
          claimPlayModalOwner("profile",origin);
          onOpenStudio(origin);
        } : undefined}
        beans={beanOwner ? () => { setOutfitter(undefined);setBeanCount(1); } : undefined} name={shopName} initial={shoppingFor}
        lots={availableMaterialLots} station={nearbyStewardWorkbench ?? undefined}
        close={() => setOutfitter(undefined)}
        select={kind => {
          setDesign({kind,owner:ownerReceizId});
          setOutfitter(undefined);
          showWorldFeedback("Design selected. Visit your workbench to review the trade.");
        }}
        tools={() => { setOutfitter(undefined); openLivingConstruction("tools"); }}
        supplies={() => {
          setOutfitter(undefined);
          if (!canUseWorldStage()) return;
          const origin = document.querySelector<HTMLElement>(".wilds-world-tools-trigger");
          claimPlayModalOwner("market",origin);
          onOpenMarket(origin);
        }}
        craft={async (kind, key) => {
          if (!nearbyStewardWorkbench || livingWorld.pendingCommand || !canUseWorldStage())
            throw Error("Return to your workbench.");
          const order = toolReview(kind, availableMaterialLots, nearbyStewardWorkbench);
          if (!order.key || order.key!==key) throw Error("Review your materials again.");
          await livingWorld.craftStewardTool(kind, nearbyStewardWorkbench.structureId, state.player, order.ids);
          setOutfitter(undefined);
          setDesign(undefined);
          showWorldFeedback(order.item.name+" ready. Equip it in Craft.");
        }} />}
      {beanOwner && walletReadIdentityKey && (returningBeans || beanCount!==undefined) &&
        <TrailBeanCheckout key={walletReadIdentityKey} quantity={beanCount??0} character={character} owner={beanOwner}
          keyId={walletReadIdentityKey} close={()=>{
            setBeanCount(undefined);
            if(returningBeans){onCloseBeans?.();setOpenBreeding(true);dispatchStageOverlay({type:"panel",key:"vault"});}
          }}
          credit={async update=>{
            if(walletTradeIdentityRef.current.keyId!==walletReadIdentityKey || walletTradeIdentityRef.current.ownerHandle!==beanOwner)
              throw Error("Return to the original explorer.");
            flushSync(()=>setState(update));
            await playStatePublisherRef.current?.flush();
          }}/>}
      {exclusiveOwner === "ceremony" ? <>
        <WildsTransformation state={state} onInput={dispatch}
          previousInventory={previousVault.current.ownerReceizId === ownerReceizId ? previousVault.current.inventory : undefined} />
        <WildsChildCeremony state={state} onInput={dispatch} />
      </> : null}
    </section>
  );
}

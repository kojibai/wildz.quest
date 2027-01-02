import { projectedPlayerFields, reuseArchive, exactHeldRow } from "./wilds-held-archive";
import { isDeeplyFrozenPlainProofData, pinPlainProofData } from "./immutable-proof-data";
import { takeOpeningTable } from "../../lib/storage/wildz-owner-pages";
import { restorePlaces, type SavedPlaces } from "./wilds-saved-places";
import { sameOrigin, carryWorldPoint, worldDistance, readWorldPoint, gridPoint, FRAME_EDGE, type WorldPoint } from "./wilds-world-frame";
import { creationFrameOffset, offsetCreationProjection } from "./creation/frame";
import { frameHeight } from "./wilds-addressed-terrain";
import { mapHeight } from "./wilds-map-terrain";
import { NUMERIC_SPAN, WORLD_CELL, type WildsWorldAddress } from "./wilds-world-address";
import { noteTrailContact } from "./wilds-trail-guidance";
import { trailCard } from "./trail-card-index";
import { WILDS_PLAYER_BODY_HEIGHT, WILDS_PLAYER_BODY_RADIUS, WILDS_PLAYER_CROUCHED_HEIGHT } from "./wilds-player-body";
import {projectWildsClearanceHistory} from './wilds-building-clearance';
import {resolveCreationMovement,resolveCreationFlight,creationFloorSupportAt,creationPositionIsClear,prepareCreationNavigation,type CreationNavigation} from './creation/navigation';
import {createPlayerBreaths,restorePlayerBreaths,isPlayerBreaths,advancePlayerBreaths,recordPlayerExertion,playerBreathEnergy,recoverPlayerBreaths} from "./player-breath-energy";
import { canSleepInCreationBed, type CreationBedSource } from './creation/bed';
import { yieldOpeningPaint } from "./schedule-after-paint";
import { compileWorldCreationSource, creationPersistenceSteps, type WildsCreationSourceRecord } from './creation/world-source';
import { projectCreationPhysical } from './creation/projection';
import { initialWildsWorldProjection } from './wilds-world-state';
import { composeWildsConstructionTerrain, projectOpeningConstructionTerrain, wildsConstructionTerrainPadsInBounds } from './wilds-construction-terrain';
import { WILDS_BUILD_FLAT_APRON, WILDS_BUILD_EDGE_BLEND } from './wilds-build-ground';
import type { WildsWorldEvent } from './wilds-world-event';
import { createWildsNourishmentState, restoreWildsNourishmentState, gatherWildsNourishment, consumeWildsNourishment, creditWildsAnimalFood, retainWildsAnimalFoodSources, type WildsNourishmentState } from "./wilds-nourishment";
import { createWildsLivestockState, restoreWildsLivestockState, huntWildsAnimal, captureWildsLivestock, collectWildsLivestock, type WildsLivestockState, type WildsHusbandryWorld, type WildsHuntingToolWorld } from "./wilds-livestock";
import { nextWildsPartyTravelRevision } from "./wilds-party-transport";
import { sanitizeWildsCrewPreferences, type WildsCrewPreferences } from "./wilds-crew-preferences";
import { canSleepInWildsBed, type WildsConstructionFunctionSource } from "./wilds-construction-function";
import { applyWildsFlightWind, createWildsKaiWeatherSample, writeWildsKaiWeather } from "./wilds-kai-wind";
import { sanitizeWildsJourneyJournal, type WildsJourneyJournal } from "./wilds-journey";
import { projectWildsResourcePackagePersistence } from "./wilds-resource-package-continuity";
import { composeWildsInteriorConstruction } from "./wilds-construction-physics";
import { restoreWildsBurrowSpace } from "./wilds-burrow";
import { projectWildsStructureSupports, wildsStructureSupportAt } from "./wilds-structure-support";
import { appendWildsActivity, normalizeWildsActivityHistory, retainedHistory, retainedActivity, type WildsActivityEntry } from "./wallet/wilds-activity-history";
import { creatureFamilies, creatureForm, creatureForms, type CreatureRarity } from "./creature-catalog";
import { projectWildsConstructionPersistence, type WildsConstructionPersistence } from "./wilds-construction-persistence";
import { retainedProofIndex, retainReceivedWildsWorldProofs, WILDS_WORLD_TRANSFER_PROOF_MAPS } from "./wilds-received-proof-immutability";
import {
  evolvePortableCard,
  canonicalPortableCardJson,
  sealDiscoveredCard,
  sealCollectedCard,
  sha256PortableBasis,
  verifyPortableCard,
  type PortableCardAsset,
  verifyAnyWildsCard
} from "./portable-card";
import {
  admitLocallySealedWildsInventory,
  createAdmittedWildsInventory,
  isAdmittedWildsCard,
  isPinnedWildsInventory,
  restoreAdmittedWildsInventory,
  retainAdmittedWildsInventory,
  verifyAndAdmitWildsCard,
  type AdmittedWildsInventory
} from "./admitted-inventory";
import { compareWildsInventoryHistoryHeads, migrateWildsInventoryCard } from "./wilds-inventory-convergence";
import { describeWildsTrail } from "./wilds-discovery-hint";
import { encounterFromSearch, idleEncounterState, isCapturableEncounter, type EncounterState } from "./encounter-state";
import { highlandHabitat, knowsHighlandTrails } from "./wilds-highland-guide";
import { hotspotsForRegion, nearbyHiddenHotspots, searchHiddenHotspots } from "./hidden-hotspots";
import { evolutionAvailable, evolutionWins } from "./wilds-evolution-odds";
import { oddsLabel, rarityTicket, tierAt, wildsTiers } from "./wilds-rarity";
import { applyKaiAffinityToHotspot } from "./kai-encounter-affinity";
import { deriveKaiKlokMoment, deriveKaiKlokMomentFromUPulse, kaiUPulseToISOString } from "./kai-klok-moment";
import { isWildsTraversal, rootWildsInputInKai } from "./wilds-input-temporal-root";
import { dreamIdeas, dreamSeed, verifyWildsDreamTrial, type WildsDreamTrial, type WildsDreamTap } from "./wilds-dream-trial";
import { discoverLivingCreature, validateLivingCreatureIdentity, type LivingCreatureIdentityV3 } from "./living-taxonomy";
import { applyBattleAction, battleGrowthAwards, battleTranscriptDigest, startWildBattle, type BattleAction, type BattleState } from "./battle-engine";
import type { FusionInheritance } from "./card-fusion";
import { applyGrowthEvent, ascensionRequirements, buildTransformationCandidate, earnedGrowthIds, hasEarnedGrowthId, growthReadiness, growthReferences, nextGrowthRequirements, type GrowthEvent } from "./growth-engine";
import {
  admitLegacyCard,
  appendLivingCardHistory,
  appendLivingCardRevision,
  currentCreatureHistoryProjection,
  currentLivingGenome,
  currentRevision,
  emptyLivingGrowth
} from "./living-card-proof";
import { deriveAscensionGenome } from "./heartbound-genome";
import { isLivingCardAsset, type GrowthPath, type LivingGrowthSnapshot } from "./living-card-types";
import { fusionPlan, type FusionReview } from "./fusion-plan";
import { createLivingChildTransaction, lineageEligibility } from "./living-lineage";
import { worldMasteryAward, type WorldMasteryVerb } from "./world-progression";
import { addWildsTrailResourceUnits, isWildsTrailResourceBalance, restoreWildsTrailResourceBalance, WILDS_EXPEDITION_SPARK_REWARD } from "./wilds-trail-resources";
import {createWildsExplorerProgress,restoreWildsExplorerProgress,projectWildsExplorerProgress,type WildsExplorerProgress} from "./wilds-explorer-progression";
import { validateRiftGrant, type RiftTravelGrant } from "./wilds-rift-travel";
import { movementScale, padFootDistance, WILDS_FOOT_PACE, type WildsMovementMode } from "./wilds-movement";
import { resolveWildsLedgeLanding, type WildsLedgeLandingInput } from './wilds-ledge-landing';
import { resolveWildsGroundMovement, type WildsAdditionalGroundSupport, type WildsGroundElevationAt } from "./wilds-grounded-movement";
import type { WildsBuildSceneryFootprint } from './wilds-build-scenery';
import { regionForPosition } from "./multiplayer-core";
import {
  createInitialWildsExplorationAtlas,
  discoverWildsExplorationSite,
  normalizeWildsExplorationAtlas,
  chartWildsCave,
  revealWildsExplorationAt,
  type WildsExplorationAtlas
} from "./wilds-exploration-atlas";
import { admitWildsDiscoveryPhysicalNeighborhood, isCanonicalWildsDiscoverySiteKey, normalizeWildsSiteSpaceState, wildsDiscoverySiteRegionForPosition, type WildsSiteSpaceState } from "./wilds-discovery-sites";
import { walkThroughCave, enterWildsSiteRuntime, exitWildsSiteRuntime, forceExitWildsSiteRuntime, prepareWildsSiteRuntime, wildsSiteRuntimeGroundY, wildsSiteRuntimeRequiresSwimming, writeWildsSiteRuntimeDiscovery, writeWildsSiteRuntimeMovement, type WildsSiteDiscoveryOutput, type WildsSiteMovementOutput, type WildsSiteRuntimeProjection } from "./wilds-site-runtime";
import {
  projectWildsTraversalCapabilities,
  type WildsTraversalCapability
} from "./wilds-traversal-capabilities";
import type { WildsEncounterInteractionLayer } from "./wilds-layered-encounters";
import { wildsTerrainElevation, WILDS_TERRAIN_WATER_SURFACE_ELEVATION } from "./wilds-terrain-authority";
import type { WildsStructureSupport } from "./wilds-structure-support";
import type { WildsTerrainObstacle } from "./wilds-terrain-obstacles";
import { projectWildsCivicHistory, type WildsCivicEvent } from "./wilds-civic-history";
import { projectWildsEcologyHistory, type WildsEcologyKnowledge, type WildsEcologyReceipt } from "./wilds-ecology-history";
import { projectWildsRaidHistory, type WildsBossKnowledge, type WildsRaidReceipt } from "./wilds-raid-history";
import {
  adventureConditionToHearttree,
  emptyHearttreeCondition,
  hearttreeConditionToAdventure,
  projectHearttreeCard,
  type HearttreeCardCondition
} from "./hearttree/card-capability";
import { applyHearttreeConsequences } from "./hearttree/consequences";
import { verifyHearttreeReceipt, type HearttreeReceipt } from "./hearttree/receipt";
import { emptyAdventureCondition, validateAdventureCondition, type AdventureCardCondition } from "./adventure/card-condition";
import { healWildBattleCard, settleWildBattleCard } from "./wild-battle-life";
import { sealRetirement } from "../games/lifecycle/creature-retirement";
import type { ArenaSettlement } from "../games/mortal-arena/settlement";
import type { CreatureObserverMemoryTurn } from "./creature-history-types";
import { livingSubjectContinuityV120 } from "./creature-continuity";
import { careForCreature, settleCreatureCare, type CreatureCareAction } from "./creature-care";
import { applyWildsCompanionWork } from "./wilds-work-capability";
import { verifyWildsConstructionSite, type WildsConstructionSiteV1 } from "./wilds-construction-site";
import {
  verifyWildsHarvestedSourceState,
  verifyWildsMaterialLot,
  verifyWildsStructure,
  type WildsHarvestedSourceStateV1,
  type WildsMaterialLotV1,
  type WildsStructureV1
} from "./wilds-steward-construction";
import { sameWildzPlayerCoordinate } from "../../lib/receiz/wildz-player-coordinate";
import {
  EMPTY_WILDS_SUPPORT_ASSET_IDS,
  type WildsBossFamilyId,
  type WildsEcologyFamilyId,
  type WildsSupportAssetIds
} from "./wilds-v3-contracts";

export type { WildsSupportAssetIds } from "./wilds-v3-contracts";

export type GameAction = "explore" | "train" | "mission";
export type MoveDirection = "north" | "south" | "west" | "east";
export type WildsInput = (
  | { type: "move"; direction: MoveDirection; aerialMode?: "glide" | "flight"; verticalClearance?: number; verticalWorldY?: number; crouched?: boolean; structureSupports?: readonly WildsStructureSupport[]; additionalObstacles?: readonly WildsTerrainObstacle[]; faunaObstacles?: readonly WildsTerrainObstacle[]; creationNavigation?:CreationNavigation; siteRuntime?: WildsSiteRuntimeProjection; siteMovementOutput?: WildsSiteMovementOutput; siteDiscoveryOutput?: WildsSiteDiscoveryOutput; walkThrough?: boolean }
  | { type: "move-vector"; x: number; z: number; mode?: WildsMovementMode; onFoot?: boolean; padMs?: number; aerialMode?: "glide" | "flight"; verticalClearance?: number; verticalWorldY?: number; crouched?: boolean; structureSupports?: readonly WildsStructureSupport[]; additionalObstacles?: readonly WildsTerrainObstacle[]; faunaObstacles?: readonly WildsTerrainObstacle[]; creationNavigation?:CreationNavigation; siteRuntime?: WildsSiteRuntimeProjection; siteMovementOutput?: WildsSiteMovementOutput; siteDiscoveryOutput?: WildsSiteDiscoveryOutput; walkThrough?: boolean }
  | { type: "site-portal"; direction: "enter" | "exit"; siteKey: string; siteRuntime: WildsSiteRuntimeProjection; verticalWorldY?: number }
  | ({ type: 'climb-ledge' } & WildsLedgeLandingInput)
  | { type: "apply-rift-grant"; grant: RiftTravelGrant; playerId: string }
  | { type: "record-world-activity"; activity: WildsActivityEntry }
  | { type: "energy-tick" }
  | { type: "gather-food"; ownerReceizId: string; sourceId: string; expectedSourceHead: string; kaiUPulse: number; verticalWorldY?: number }
  | { type: "eat-food"; ownerReceizId: string; itemId: string; kaiUPulse: number; fuelMicroBreathLimit?: number }
  | { type: "hunt-animal"; ownerReceizId: string; animalId: string; expectedAnimalHead: string; kaiUPulse: number; verticalWorldY?: number; hunter: { kind: 'creature'; assetId: string; abilityIndex: number } | { kind: 'tool' }; toolWorld?: WildsHuntingToolWorld }
  | { type: "capture-livestock"; ownerReceizId: string; animalId: string; expectedAnimalHead: string; kaiUPulse: number; verticalWorldY?: number; shelterId: string; husbandryWorld: WildsHusbandryWorld }
  | { type: "collect-livestock"; ownerReceizId: string; animalId: string; kaiUPulse: number; husbandryWorld: WildsHusbandryWorld }
  | { type: "discover" }
  | { type: "capture"; encounterId: string; capturedAt: string; ownerReceizId: string }
  | { type: "search-point"; x: number; z: number; surfaceWorldY?: number; searchedAt: string; ownerReceizId: string; verticalLayer?: WildsEncounterInteractionLayer; verticalWorldY?: number; verticalMinWorldY?: number; verticalMaxWorldY?: number; traversalCapabilities?: readonly WildsTraversalCapability[]; siteKey?: string | null; siteSpaceId?: string }
  | { type: "advance-encounter"; at: string }
  | { type: "start-battle"; at: string }
  | { type: "battle-action"; action: BattleAction; at?: string }
  | { type: "dismiss-reveal" }
  | { type: "mark-synced"; assetId: string; synchronizedAt: string }
  | { type: "mark-listed"; assetId: string; synchronizedAt: string }
  | { type: "record-creature-observation"; turn: CreatureObserverMemoryTurn }
  | { type: "activate-creature-continuity"; assetId: string; ownerReceizId: string; at: string }
  | { type: "pause-creature-continuity"; assetId: string; ownerReceizId: string; at: string }
  | { type: "settle-creature-continuity"; assetId: string; ownerReceizId: string; at: string }
  | { type: "care-for-creature"; assetId: string; ownerReceizId: string; action: CreatureCareAction; at: string }
  | { type: "settle-creature-care"; assetId: string; ownerReceizId: string; at: string }
  | { type: "import-card"; asset: PortableCardAsset }
  | { type: "transfer-card-out"; assetId: string }
  | { type: "fuse-cards"; parentAId: string; parentBId: string; inheritance: FusionInheritance; fusedAt: string; review?: FusionReview; ownerReceizId?: string; crewCustody?: import("../../lib/receiz/wildz-artifact-codec").WildzCrewCustody | null }
  | { type: "evolve"; assetId: string; evolvedAt: string }
  | { type: "record-growth"; assetId: string; event: GrowthEvent }
  | { type: "settle-pending-travel-growth"; limit?: number }
  | { type: "record-civic-event"; event: WildsCivicEvent }
  | { type: "record-ecology-event"; event: WildsEcologyReceipt }
  | { type: "record-raid-event"; event: WildsRaidReceipt }
  | { type: "hearttree-admit"; receipt: HearttreeReceipt }
  | { type: "hearttree-select-squad"; assetIds: string[] }
  | { type: "ascend-card"; assetId: string; at: string }
  | { type: "finish-transformation" }
  | { type: "finish-lineage-reveal" }
  | { type: "train"; assetId?: string; cardId?: string; at?: string }
  | { type: "dream-trial"; trial: WildsDreamTrial; taps: readonly WildsDreamTap[] }
  | { type: "use-field-ability"; assetId: string; abilityIndex: number; usedAt: string }
  | { type: "record-steward-work"; assetId: string }
  | { type: "mission" }
  | { type: "wake" }
  | { type: "rest"; at?: string; bed?: WildsConstructionFunctionSource; creationBed?: CreationBedSource }
  | { type: "sleep" }
  | { type: "select-card"; cardId: string }
  | { type: "select-asset"; assetId: string }
  | { type: "assign-support"; slot: 0 | 1; assetId: string | null }
  | { type: "reset" }
) & { /** Exact local gameplay time authority. */ kaiUPulse?: number;energyActivity?:"active"|"swim"|"flight"|"glide" };

export type Vec3 = readonly [number, number, number];

export type CreatureCard = {
  id: string;
  name: string;
  species: string;
  role: string;
  power: number;
  rarity: CreatureRarity;
  color: string;
  accent: string;
  position: Vec3;
  businessLogic: string;
};

export type HabitatNode = {
  id: string;
  label: string;
  position: Vec3;
  tone: "grove" | "spark" | "trade" | "reward" | "gate";
};

export type RewardCard = {
  id: string;
  title: string;
  businessUse: string;
  value: string;
};

export type WildsOwnedWorldAdditions = import("./wilds-building-clearance").WildsClearanceHistory & Partial<WildsConstructionPersistence> & import("./wilds-resource-package-continuity").WildsResourcePackagePersistence & {
  creations?: Record<string, WildsCreationSourceRecord>;
  creationEvents?: Record<string, WildsWorldEvent>;
  constructionSites: Record<string, WildsConstructionSiteV1>;
  structures: Record<string, WildsStructureV1>;
  harvestedSources: Record<string, WildsHarvestedSourceStateV1>;
  materialLots: Record<string, WildsMaterialLotV1>;
  materialCustody?: Record<string, Readonly<{ ownerReceizId: string; subjectId: string; subjectHead: string; receiptId: string; transferId: string }>>;
  consumedMaterialLots: Record<string, string>;
  reservedMaterialLots: Record<string, string>;
  storedMaterialLots: Record<string, string>;
};

export type PlayState = {
  /** Finite, owner-bound gameplay food; never a Native authentication or proof claim. */
  playerNourishment?: WildsNourishmentState;
  playerLivestock?: WildsLivestockState;
  playerBedRest?: Readonly<{ componentId: string; componentHead: string; spaceId: string; instanceId?: string; nodeId?: string }>;
  playerBreaths?: import("./player-breath-energy").PlayerBreaths;
  playerRestRecovery?: {assetId:string;settledKaiUPulse:number;bed:boolean};
  /** Changes only on an admitted transport, never ordinary movement. */
  partyTravelRevision?: number;
  crewPreferences?: WildsCrewPreferences;
  journeyJournal?: WildsJourneyJournal;
  actionHistory: WildsActivityEntry[];
  activeAction: GameAction;
  beans: number;
  /** Applied Connect transfer IDs point to the exact retained Trail Bean originals. */
  beanPurchases?: Readonly<Record<string,string>>;
  cardXp: number;
  challenge: number;
  combo: number;
  companionProgress: Record<string, { level: number; xp: number; bond: number }>;
  completed: boolean;
  completedMissionIds: string[];
  capturedHotspotIds: string[];
  discoveredCardIds: string[];
  /** Historical discoveries already represented by a real card. Never mint a legacy substitute after a gift. */
  transferredFamilyIds?: string[];
  energy: number;
  encounter: EncounterState;
  inventory: PortableCardAsset[];
  /** Preserved evidence only: never admitted to gameplay or irreversible mortality. */
  quarantinedInventory?: PortableCardAsset[];
  lastEvent: string;
  level: number;
  explorerProgress?:WildsExplorerProgress;
  missionProgress: number;
  ownedWorldAdditions: WildsOwnedWorldAdditions;
  lastSearchPoint: WorldPoint | null;
  player: WorldPoint;
  savedPlaces?: SavedPlaces;
  explorationAtlas: WildsExplorationAtlas;
  siteSpace: WildsSiteSpaceState;
  pendingSyncAssetIds: string[];
  pendingTravelGrowthEvents: Array<{ assetId: string; event: GrowthEvent }>;
  appliedArenaSettlementIds: string[];
  rewardCards: RewardCard[];
  selectedCardId: string;
  selectedAssetId: string;
  supportAssetIds: WildsSupportAssetIds;
  streak: number;
  bossUnlocked: boolean;
  battle: BattleState | null;
  fusionSparks: number;
  fusionCooldowns: Record<string, string>;
  achievements: string[];
  livingProgress: Record<string, LivingGrowthSnapshot>;
  ascensionCatalysts: string[];
  bondCooldowns: Record<string, string>;
  transformation: null | {
    assetId: string;
    fromRevision: number;
    toRevision: number;
    reason: string;
  };
  lineageReveal: null | {
    childId: string;
    parentIds: [string, string];
    eventId: string;
  };
  worldRank: "Grove scout" | "Trail keeper" | "Wilds ranger" | "Titan challenger";
  worldMastery: number;
  civicEvents: WildsCivicEvent[];
  regionalReputation: Record<string, number>;
  ecologyEvents: WildsEcologyReceipt[];
  ecologyKnowledge: Record<string, WildsEcologyKnowledge>;
  ecologyMastery: Record<WildsEcologyFamilyId, number>;
  raidEvents: WildsRaidReceipt[];
  bossKnowledge: Record<string, WildsBossKnowledge>;
  bossMastery: Record<WildsBossFamilyId, number>;
  raidAchievements: string[];
  adventureConditions: Record<string, AdventureCardCondition>;
  hearttreeConditions: Record<string, HearttreeCardCondition>;
  hearttreeReceipts: HearttreeReceipt[];
  hearttreeSquadAssetIds: string[];
};

export const worldBounds = {
  min: -NUMERIC_SPAN,
  max: NUMERIC_SPAN - .000001,
  analogStep: 0.42,
  step: 1.05
} as const;

const flagshipPositions: Record<string, Vec3> = {
  mintcub: [-2.8, 0, -1.4],
  voltray: [1.6, 0, -2.1],
  ledgerfox: [-0.4, 0, 1.5],
  titanseal: [3.1, 0, 1.2]
};

export const creatureCards: CreatureCard[] = creatureFamilies.map((family, index) => {
  const form = creatureForm(family.formIds[0])!;
  return {
    id: family.id,
    name: form.name,
    species: form.species,
    role: form.role,
    power: form.stats.power,
    rarity: form.rarity,
    color: form.palette.primary,
    accent: form.palette.accent,
    position: flagshipPositions[family.id] ?? [index * 120_000 - 15_000_000, 0, ((index * 7919) % 30_000_000) - 15_000_000],
    businessLogic: `${form.habitat} · ${form.abilities[0].name}`
  };
});

const starterPools = new Map(wildsTiers.map(tier => [tier,creatureCards.filter(card=>card.rarity === tier)]));
const MAX_NEARBY_CREATURES = 12;
const ENCOUNTER_REGION_SIZE = WORLD_CELL;
const nearbyCreatureRegionCache = new Map<string, CreatureCard[]>();
const lastEncounterCell = new WeakMap<WildsWorldAddress, {x:number; z:number; key:string}>();

function encounterCellKey(x: number, z: number, origin?: WildsWorldAddress) {
  if (!origin) return `${x}:${z}`;
  const last = lastEncounterCell.get(origin);
  if (last && last.x === x && last.z === z) return last.key;
  const key = `${BigInt(origin.regionX)+BigInt(x)}:${BigInt(origin.regionZ)+BigInt(z)}`;
  lastEncounterCell.set(origin,{x,z,key});
  return key;
}

function encounterUnit(x: number, z: number, salt: number) {
  const value = Math.sin(x * 127.1 + z * 311.7 + salt * 74.7) * 43758.5453123;
  return value - Math.floor(value);
}

export function nearbyCreatureCards(player: Pick<PlayState, "player">["player"]): CreatureCard[] {
  const regionX = Math.floor(player.x / ENCOUNTER_REGION_SIZE);
  const regionZ = Math.floor(player.z / ENCOUNTER_REGION_SIZE);
  const cellKey = encounterCellKey(regionX,regionZ,player.origin);
  // A player on the other side of a seam can see the same cell in a
  // different frame. Keep the seed global and cached mesh positions local.
  const regionKey = player.origin ? `${cellKey}@${regionX}:${regionZ}` : cellKey;
  const cached = nearbyCreatureRegionCache.get(regionKey);
  if (cached) return cached;
  // Preserve every existing encounter in the original chart, including
  // when a neighboring viewer projects it into another coordinate frame.
  let seedX = regionX, seedZ = regionZ;
  let distant = false;
  if (player.origin) {
    const [x,z] = cellKey.split(":").map(BigInt);
    const limit = BigInt(FRAME_EDGE / WORLD_CELL);
    distant = x < -limit || x >= limit || z < -limit || z >= limit;
    if (distant) {
      const digest = sha256PortableBasis(cellKey);
      seedX = parseInt(digest.slice(7,13),16);
      seedZ = parseInt(digest.slice(13,19),16);
    } else {
      seedX = Number(x);
      seedZ = Number(z);
    }
  }
  const regionSeed = Math.abs((seedX * 73856093) ^ (seedZ * 19349663));
  const cards: CreatureCard[] = [];
  if (!distant && Math.abs(seedX) <= 1 && Math.abs(seedZ) <= 1) cards.push(...creatureCards.slice(0, 4).filter(card => card.rarity === "trail" || card.rarity === "uncommon"));
  for (let slot = 0; cards.length < MAX_NEARBY_CREATURES && slot < 20; slot += 1) {
    const tier = tierAt(rarityTicket("wild","region",cellKey,String(slot)));
    const pool = starterPools.get(tier)!;
    const source = pool[(regionSeed + slot * 47) % pool.length]!;
    if (cards.some((card) => card.id === source.id)) continue;
    cards.push({
      ...source,
      position: [
        regionX * ENCOUNTER_REGION_SIZE + 2 + encounterUnit(seedX, seedZ, slot) * 20,
        0,
        regionZ * ENCOUNTER_REGION_SIZE + 2 + encounterUnit(seedZ, seedX, slot + 31) * 20
      ]
    });
  }
  const nearby = cards.slice(0, MAX_NEARBY_CREATURES);
  nearbyCreatureRegionCache.set(regionKey, nearby);
  if (nearbyCreatureRegionCache.size > 64) {
    const oldest = nearbyCreatureRegionCache.keys().next().value;
    if (oldest !== undefined) nearbyCreatureRegionCache.delete(oldest);
  }
  return nearby;
}

export const habitatNodes: HabitatNode[] = [
  { id: "grove", label: "Mint Grove", position: [-3.2, 0, -1.7], tone: "grove" },
  { id: "spark-den", label: "Spark Den", position: [1.3, 0, -2.4], tone: "spark" },
  { id: "trade-crossing", label: "Trade Crossing", position: [-0.7, 0, 1.8], tone: "trade" },
  { id: "reward-nest", label: "Reward Nest", position: [1.7, 0, 2.8], tone: "reward" },
  { id: "titan-gate", label: "Titan Gate", position: [3.4, 0, 1.5], tone: "gate" }
];

const LEGACY_PLACEHOLDER_OWNER = "wilds.player.receiz.id";

function legacyStarterCardForOwner(ownerReceizId: string) {
  return sealCollectedCard({
    formId: "mintcub-1",
    ownerReceizId,
    encounterId: "starter-mintcub",
    capturedAt: "2026-06-29T12:00:00.000Z"
  });
}

function kaiBornStarterCardForOwner(ownerReceizId: string, createdAt: string) {
  const capturedAt = new Date(createdAt).toISOString();
  const choice = sha256PortableBasis(canonicalPortableCardJson({
    generator: "receiz.wilds.starter.v2",
    ownerReceizId,
    capturedAt
  }));
  const pool = starterPools.get(tierAt(rarityTicket("starter",ownerReceizId)))!;
  const family = pool[Number.parseInt(choice.slice(7, 15), 16) % pool.length]!;
  const form = creatureForm(family.id + "-1");
  if (!form) throw new Error("wilds_starter_form_missing");
  const encounterId = `starter:${choice.slice(7, 31)}`;
  const identity = discoverLivingCreature({
    encounterId,
    form,
    discoveredAt: capturedAt,
    location: { x: 0, z: 0 },
    ownerScope: ownerReceizId,
    moment: deriveKaiKlokMoment({ occurredAt: capturedAt, authority: "world" })
  });
  return sealDiscoveredCard({ identity, formId: form.id, ownerReceizId, capturedAt });
}

const starterCardAsset = legacyStarterCardForOwner(LEGACY_PLACEHOLDER_OWNER);

export const initialPlayState: PlayState = {
  actionHistory: [],
  activeAction: "explore",
  beans: 28,
  cardXp: 0,
  challenge: 42,
  combo: 0,
  companionProgress: Object.fromEntries(creatureCards.map((card) => [card.id, { level: 1, xp: 0, bond: 0 }])),
  completed: false,
  completedMissionIds: [],
  capturedHotspotIds: [],
  discoveredCardIds: ["mintcub"],
  energy: 84,
  encounter: idleEncounterState,
  inventory: admitLocallySealedWildsInventory([{ ...starterCardAsset, status: "verified", synchronizedAt: "2026-06-29T12:00:00.000Z" }]),
  lastEvent: "SealCub joined your deck. Walk near another wild companion.",
  level: 1,
  explorerProgress:createWildsExplorerProgress(LEGACY_PLACEHOLDER_OWNER),
  missionProgress: 0,
  ownedWorldAdditions: {
    constructionSites: {}, structures: {}, harvestedSources: {}, materialLots: {}, materialCustody: {},
    consumedMaterialLots: {}, reservedMaterialLots: {}, storedMaterialLots: {}
  },
  lastSearchPoint: null,
  player: {
    x: -2.15,
    z: -0.85
  },
  explorationAtlas: createInitialWildsExplorationAtlas(),
  siteSpace: normalizeWildsSiteSpaceState(undefined, { x: -2.15, y: wildsTerrainElevation(-2.15, -.85), z: -.85 }),
  pendingSyncAssetIds: [],
  pendingTravelGrowthEvents: [],
  appliedArenaSettlementIds: [],
  rewardCards: [],
  selectedCardId: "mintcub",
  selectedAssetId: starterCardAsset.id,
  supportAssetIds: EMPTY_WILDS_SUPPORT_ASSET_IDS,
  streak: 9,
  bossUnlocked: false,
  battle: null,
  fusionSparks: 1,
  fusionCooldowns: {},
  achievements: [],
  livingProgress: { [starterCardAsset.id]: emptyLivingGrowth(0) },
  ascensionCatalysts: [],
  bondCooldowns: {},
  transformation: null,
  lineageReveal: null,
  worldRank: "Grove scout",
  worldMastery: 0,
  civicEvents: [],
  regionalReputation: {},
  ecologyEvents: [],
  ecologyKnowledge: {},
  ecologyMastery: projectWildsEcologyHistory([]).mastery,
  raidEvents: [],
  bossKnowledge: {},
  bossMastery: projectWildsRaidHistory([]).mastery,
  raidAchievements: [],
  adventureConditions: { [starterCardAsset.id]: emptyAdventureCondition(starterCardAsset.id) },
  hearttreeConditions: { [starterCardAsset.id]: emptyHearttreeCondition(starterCardAsset.id) },
  hearttreeReceipts: [],
  hearttreeSquadAssetIds: [starterCardAsset.id]
};

export function createOwnerBoundInitialPlayState(ownerReceizId: string, createdAt = new Date().toISOString()): PlayState {
  const owner = ownerReceizId.trim();
  if (!owner) throw new Error("wilds_player_owner_required");
  const legacyStarter = kaiBornStarterCardForOwner(owner, createdAt);
  // Apply the existing save-restore admission before any exact-proof activity starts.
  const starter = admitLegacyCard(legacyStarter, legacyStarter.manifest.capturedAt);
  return {
    ...structuredClone(initialPlayState),
    explorationAtlas: initialPlayState.explorationAtlas,
    playerNourishment: createWildsNourishmentState(owner),
    playerLivestock: createWildsLivestockState(owner),
    explorerProgress:createWildsExplorerProgress(owner),
    discoveredCardIds: [starter.manifest.familyId],
    inventory: admitLocallySealedWildsInventory([{ ...starter, status: "verified", synchronizedAt: starter.manifest.capturedAt }]),
    lastEvent: `${starter.manifest.name} joined your deck. Walk near another wild companion.`,
    selectedCardId: starter.manifest.familyId,
    selectedAssetId: starter.id,
    supportAssetIds: EMPTY_WILDS_SUPPORT_ASSET_IDS,
    livingProgress: { [starter.id]: currentCreatureHistoryProjection(starter).growth },
    adventureConditions: { [starter.id]: emptyAdventureCondition(starter.id) },
    hearttreeConditions: { [starter.id]: emptyHearttreeCondition(starter.id) },
    hearttreeReceipts: [],
    hearttreeSquadAssetIds: [starter.id]
  };
}

const PLAY_SAVE_SCHEMA = "receiz.wilds.save.v9";
const LEGACY_PLAY_SAVE_SCHEMAS = new Set(["receiz.wilds.save.v2", "receiz.wilds.save.v3", "receiz.wilds.save.v4", "receiz.wilds.save.v5", "receiz.wilds.save.v6", "receiz.wilds.save.v7", "receiz.wilds.save.v8"]);

function playSaveEnvelope(state: PlayState) {
  return { schema: PLAY_SAVE_SCHEMA, state: { ...state, journeyJournal: sanitizeWildsJourneyJournal(state.journeyJournal, state.journeyJournal?.ownerId) } };
}

export function serializePlayState(state: PlayState) {
  return JSON.stringify(playSaveEnvelope(state));
}

// Keep the parsed payload private. The checkpoint reader checks its header
// and resolves the actual owner-bound inventory before consuming this state.
// No card embedded in a movement record can enter the restore.
export function parseWildsCheckpoint(serialized: string) {
  const { schema, keyId, actorId, vaultRoot, playState, carry } = JSON.parse(serialized) as
    Omit<import("./wildz-runtime-checkpoint").WildzRuntimeCheckpoint, "schema"> & { schema: unknown; carry?:{world:string[];fields:string[];tail:boolean;pulse:number} };
  if (!playState || typeof playState !== "object") return null;
  return {
    schema, keyId, actorId, vaultRoot, carryPulse:carry?.pulse,
    restore(inventory: AdmittedWildsInventory) {
      return restorePlayStateSource(playSaveEnvelope({ ...playState, inventory: [] }), actorId, inventory);
    },
    steps(inventory: AdmittedWildsInventory,
      held?: Required<Pick<WildsOwnedWorldAdditions, "creations" | "creationEvents">>,
      base?: {world:Partial<WildsOwnedWorldAdditions>; fields:import("./wilds-held-archive").PlayerFields;history?:PlayState["actionHistory"]}) {
      if (base) {
        if (!carry || !Array.isArray(carry.world) || !Array.isArray(carry.fields) || typeof carry.tail!=="boolean")
          throw Error("wildz_movement_base_invalid");
        for (const [keys,target,source] of [[carry.world,playState.ownedWorldAdditions,base.world],
          [carry.fields,playState,base.fields]] as const) {
          for (const name of keys) {
            if (typeof name!=="string" || !Object.hasOwn(source,name) || Object.hasOwn(target,name))
              throw Error("wildz_movement_base_conflict");
            Object.assign(target,{[name]:(source as Record<string,unknown>)[name]});
          }
        }
        if (carry.tail) {
          const history = base.history;
          if (!history || !Array.isArray(playState.actionHistory)) throw Error("wildz_movement_history_missing");
          // Only the established owner supplies history. No checkpoint
          // count or index can truncate the stronger durable ledger.
          const tail = normalizeWildsActivityHistory(playState.actionHistory);
          if (!tail.length) playState.actionHistory = history;
          else if (tail.length===1 && tail[0].id===history.at(-1)?.id) {
            playState.actionHistory = tail[0].uPulse>history.at(-1)!.uPulse
              ? appendWildsActivity(history,tail[0]) : history;
          } else {
            const merged = new Map(history.map(entry=>[entry.id,entry]));
            for (const entry of tail) {
              const prior = merged.get(entry.id);
              if (!prior || entry.uPulse>prior.uPulse) merged.set(entry.id,entry);
            }
            playState.actionHistory = normalizeWildsActivityHistory([...merged.values()]);
          }
        }
      }
      // Restore the owner's exact rows before normal source, materials and
      // terrain verification. A compact movement cannot supply replacements.
      if (held) {
        const world = playState.ownedWorldAdditions;
        if (!world || "creations" in world || "creationEvents" in world) throw Error("wildz_movement_creation_conflict");
        playState.ownedWorldAdditions = { ...world, ...held };
      }
      const envelope = playSaveEnvelope({ ...playState, inventory: [] });
      return restorePlayStateSteps(envelope, actorId, inventory);
    }
  };
}

/** Normalize runtime state without serializing or reverifying exact admitted cards.
 * Parsed uploads/storage have no runtime admission and take the full verifier path.
 */
export function normalizeWildsRuntimePlayState(state: PlayState, ownerReceizId: string): PlayState {
  const admitted = createAdmittedWildsInventory(state.inventory, ownerReceizId);
  // A convergence array is new even when its exact immutable cards are already
  // admitted. Preserve those objects while still running normal migration and
  // causal-head merging; an inventory handle would incorrectly skip that work.
  const sourceCards = !admitted && Array.isArray(state.inventory)
    && Array.from(state.inventory).every(isAdmittedWildsCard) ? state.inventory : undefined;
  // The atlas reader validates raw rows and retains its own immutable result.
  // Routing the original rows there avoids a full JSON copy on cold reopen.
  const progress = takeOpeningTable(state.livingProgress) || normalizedTables.has(state.livingProgress);
  const travel = normalizedTravel.has(state.pendingTravelGrowthEvents);
  const adventure = takeOpeningTable(state.adventureConditions);
  const hearttree = takeOpeningTable(state.hearttreeConditions);
  // The received reader already retained these immutable rows. Keep a
  // private copy of each mutable index and run the normal world projector
  // below, without serializing the complete carried worker histories again.
  const owned = state.ownedWorldAdditions;
  const retained: Partial<WildsOwnedWorldAdditions> = {};
  let serializedWorld = owned;
  for (const name of WILDS_WORLD_TRANSFER_PROOF_MAPS) {
    const rows = owned?.[name];
    if (!rows || !Object.keys(rows).length) continue;
    const snapshot = retainedProofIndex(rows,name);
    if (!snapshot) continue;
    if (serializedWorld === owned) serializedWorld = {...owned};
    serializedWorld[name] = {};
    Object.assign(retained, {[name]: snapshot});
  }
  const reuseWorld = serializedWorld !== owned;
  const quarantine = state.quarantinedInventory;
  const keepQuarantine = Array.isArray(quarantine) && quarantine.length && quarantine.every(card=>isDeeplyFrozenPlainProofData(card));

  const history = state.actionHistory;
  const reuseHistory = Array.isArray(history) && history.length && (retainedHistory(history) || history.every(retainedActivity));
  const carried:Partial<PlayState> = {};
  const omitted:Partial<PlayState> = {};
  for (const field of projectedPlayerFields) {
    const table=state[field];
    if (table && normalizedTables.has(table)) {
      Object.assign(carried,{[field]:table});
      Object.assign(omitted,{[field]:undefined});
    }
  }
  const serialized = serializePlayState({ ...state, ...omitted,
    ...(reuseHistory ? {actionHistory:[]} : {}),
    ...(keepQuarantine ? {quarantinedInventory:[]} : {}),
    ownedWorldAdditions: serializedWorld,
    inventory: admitted || sourceCards ? [] : state.inventory,
    ...(travel ? {pendingTravelGrowthEvents:[]} : {}),
    livingProgress: progress ? {} : state.livingProgress,
    adventureConditions: adventure || carried.adventureConditions ? {} : state.adventureConditions,
    hearttreeConditions: hearttree || carried.hearttreeConditions ? {} : state.hearttreeConditions,
    explorationAtlas: initialPlayState.explorationAtlas });
  // Worker pages were JSON-decoded directly into private rows. Keep that
  // copy, then run the same migration, condition checks and receipt replay.
  let source: string | ReturnType<typeof playSaveEnvelope> = serialized;
  if (reuseHistory || travel || progress || adventure || hearttree || reuseWorld || keepQuarantine || Object.keys(carried).length) {
    source = JSON.parse(serialized) as ReturnType<typeof playSaveEnvelope>;
    Object.assign(source.state,carried);
    if (reuseWorld) Object.assign(source.state.ownedWorldAdditions,retained);
    if (keepQuarantine) source.state.quarantinedInventory = quarantine.slice();
    if (reuseHistory) source.state.actionHistory = history;
    if (travel) source.state.pendingTravelGrowthEvents = state.pendingTravelGrowthEvents;
    if (progress) source.state.livingProgress = state.livingProgress;
    if (adventure) source.state.adventureConditions = state.adventureConditions;
    if (hearttree) source.state.hearttreeConditions = state.hearttreeConditions;
  }
  const result = restorePlayStateSource(
    source,
    ownerReceizId,
    admitted ?? undefined,
    sourceCards,
    state.explorationAtlas,
    true
  );
  // These are new maps from the normal projector. Only its own immutable
  // output can avoid a later JSON round trip. Recheck ownership and event
  // eligibility on every projection, including after inventory changes.
  // Only the private projection, never the caller's mutable source.
  // Creation projection regenerates receipts. Retain the exact admitted
  // input row only when every projected receipt property still matches.
  if (retained.constructionCommandReceipts) {
    result.ownedWorldAdditions=reuseArchive(result,{constructionCommandReceipts:retained.constructionCommandReceipts}).ownedWorldAdditions;
  }
  retainReceivedWildsWorldProofs(result.ownedWorldAdditions);
  for (const value of [...projectedPlayerFields.map(k=>result[k]),result.livingProgress, result.playerNourishment, result.journeyJournal]) {
    if (value && pinPlainProofData(value)) normalizedTables.add(value);
  }
  const pending = result.pendingTravelGrowthEvents;
  if (!normalizedTravel.has(pending) && pinPlainProofData(pending)) {
    normalizedTravel.set(pending,[...new Set(pending.map(row=>row.assetId))]);
  }
  return result;
}
const normalizedTables = new WeakSet<object>();
// Keep this brand separate from other projected lists. A list from a different
// field must never skip travel event parsing, even if both lists are frozen.
const normalizedTravel = new WeakMap<object,readonly string[]>();
const rosterIds = new WeakMap<object,Set<string>>();
function pendingRosterIds(inventory: PlayState["inventory"]) {
  const known=rosterIds.get(inventory);
  if (known) return known;
  const ids=new Set(inventory.map(asset=>asset.id));
  if (isPinnedWildsInventory(inventory)) rosterIds.set(inventory,ids);
  return ids;
}
// The condition is part of the immutable verified card. A later receipt
// replaces the projected row below and never edits the card or this result.
const sealedHearttree = new WeakMap<AdventureCardCondition, HearttreeCardCondition>();

function admitAndMergeInventory(assets: PortableCardAsset[]) {
  const merged = new Map<string, PortableCardAsset>();
  for (const source of assets) {
    const asset = migrateWildsInventoryCard(source);
    const existing = merged.get(asset.id);
    if (!existing) {
      merged.set(asset.id, asset);
      continue;
    }
    if (existing === asset) continue;
    const existingRevision = isLivingCardAsset(existing) ? currentRevision(existing) : null;
    const candidateRevision = currentRevision(asset);
    if (isLivingCardAsset(existing) && existing.manifest.history && asset.manifest.history) {
      const latest = compareWildsInventoryHistoryHeads(existing, asset);
      if (latest === "right") merged.set(asset.id, asset);
      continue;
    }
    if (!existingRevision || candidateRevision.revision > existingRevision.revision) {
      merged.set(asset.id, asset);
    }
  }
  return [...merged.values()];
}

function fallbackPlayState(ownerReceizId?: string) {
  return ownerReceizId ? createOwnerBoundInitialPlayState(ownerReceizId) : initialPlayState;
}

function sameOwnedWorldActor(left: string, right: string) {
  return left.trim().toLowerCase() === right.trim().toLowerCase() || sameWildzPlayerCoordinate(left, right);
}

// The normalizer only receives the private decoded world and retained
// immutable rows. Keep a weak snapshot of its most recent complete input.
// Exact field order, custody, additional namespaces and owner all matter.
type ProjectedWorld={owner:string;input:object;source:object;result:WildsOwnedWorldAdditions};
let lastProjectedWorld:WeakRef<ProjectedWorld>|undefined;
/** Cold IDB clone only. Pin before yielding, then reuse the usual exact
 * input snapshot on the synchronous player read. No untrusted key is used. */
export async function prepareOpeningWorldAdditions(world:WildsOwnedWorldAdditions, owner:string) {
  if (!world.creations || !Object.keys(world.creations).length || typeof WeakRef === "undefined") return;
  retainReceivedWildsWorldProofs(world);
  if (!pinPlainProofData(world)) return;
  const steps = ownedWorldSteps(world,owner);
  let start = performance.now();
  for (let step = steps.next(); !step.done; step = steps.next()) {
    if (performance.now() - start >= 8) {
      await yieldOpeningPaint();
      start = performance.now();
    }
  }
}

function normalizeOwnedWorldAdditions(value:unknown, ownerReceizId?:string):WildsOwnedWorldAdditions {
  const steps = ownedWorldSteps(value, ownerReceizId);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

function* ownedWorldSteps(value:unknown, ownerReceizId?:string):Generator<void, WildsOwnedWorldAdditions> {
  const held=lastProjectedWorld?.deref();
  // Never substitute another worker's independently cloned source. The
  // first exact immutable row is only a lookup hint for the full comparison.
  const world=value as WildsOwnedWorldAdditions|undefined;
  const source=world && (Object.values(world.creations??{})[0] ?? Object.values(world.materialLots??{})[0]);
  if (held && held.source===source && held.owner===ownerReceizId && exactHeldRow(held.input,value))
    return copyWorldIndexes(held.result);
  const result=yield* projectOwnedWorld(value,ownerReceizId);
  if (source && isDeeplyFrozenPlainProofData(source) && ownerReceizId && value && typeof value==="object" && typeof WeakRef!=="undefined") {
    // Do not pin arbitrary caller data or modify an unrecognized world.
    if (pinPlainProofData(value)) {
      retainReceivedWildsWorldProofs(result);
      const snapshot=copyWorldIndexes(result);
      if (pinPlainProofData(snapshot)) lastProjectedWorld=new WeakRef({owner:ownerReceizId,input:value,result:snapshot,source});
    }
  }
  return result;
}

function copyWorldIndexes(world:WildsOwnedWorldAdditions):WildsOwnedWorldAdditions {
  return Object.fromEntries(Object.entries(world).map(([name,rows])=>[name,
    Array.isArray(rows) ? rows.slice() : rows && typeof rows==="object" ? {...rows} : rows])) as WildsOwnedWorldAdditions;
}

function* projectOwnedWorld(value: unknown, ownerReceizId?: string): Generator<void, WildsOwnedWorldAdditions> {
  const input = value && typeof value === "object" && !Array.isArray(value)
    ? value as Partial<WildsOwnedWorldAdditions>
    : {};
  const constructionSites = Object.fromEntries(Object.entries(input.constructionSites ?? {})
    .filter(([siteId, site]) => siteId === site.siteId
      && verifyWildsConstructionSite(site)
      && (!ownerReceizId || sameOwnedWorldActor(site.placedByReceizId, ownerReceizId)))
    .sort(([left], [right]) => left.localeCompare(right)));
  const structures = Object.fromEntries(Object.entries(input.structures ?? {})
    .filter(([structureId, structure]) => structureId === structure.structureId
      && verifyWildsStructure(structure)
      && (!ownerReceizId || sameOwnedWorldActor(structure.ownerReceizId, ownerReceizId)))
    .sort(([left], [right]) => left.localeCompare(right)));
  const materialCustody = Object.fromEntries(Object.entries(input.materialCustody ?? {})
    .filter(([lotId, custody]) => typeof lotId === "string" && custody && typeof custody === "object"
      && typeof custody.ownerReceizId === "string" && (!ownerReceizId || sameOwnedWorldActor(custody.ownerReceizId, ownerReceizId)))
    .sort(([left], [right]) => left.localeCompare(right)));
  const materialLots = Object.fromEntries(Object.entries(input.materialLots ?? {})
    .filter(([lotId, lot]) => lotId === lot.lotId
      && verifyWildsMaterialLot(lot)
      && (!ownerReceizId || sameOwnedWorldActor(materialCustody[lotId]?.ownerReceizId ?? lot.ownerReceizId, ownerReceizId)))
    .sort(([left], [right]) => left.localeCompare(right)));
  const ownedLotIds = new Set(Object.keys(materialLots));
  const ownedSourceIds = new Set(Object.values(materialLots).map((lot) => lot.source.sourceId));
  const harvestedSources = Object.fromEntries(Object.entries(input.harvestedSources ?? {})
    .filter(([sourceId, source]) => sourceId === source.sourceId
      && ownedSourceIds.has(sourceId)
      && verifyWildsHarvestedSourceState(source))
    .sort(([left], [right]) => left.localeCompare(right)));
  const materialState = (value: Record<string, string> | undefined) => Object.fromEntries(Object.entries(value ?? {})
    .filter(([lotId, targetId]) => ownedLotIds.has(lotId) && typeof targetId === "string" && targetId.length > 0)
    .sort(([left], [right]) => left.localeCompare(right)));
  const construction = projectWildsConstructionPersistence(input, ownerReceizId);
  const consumedMaterialLots = materialState(input.consumedMaterialLots);
  const creation = yield* creationPersistenceSteps({ ...input, materialLots, consumedMaterialLots }, ownerReceizId);
  return {
    ...projectWildsResourcePackagePersistence(input, ownerReceizId),
    ...projectWildsClearanceHistory(input),
    ...construction, ...creation,
    constructionCommandReceipts: { ...construction.constructionCommandReceipts, ...creation.constructionCommandReceipts },
    constructionSites,
    structures,
    harvestedSources,
    materialLots,
    materialCustody,
    consumedMaterialLots,
    reservedMaterialLots: materialState(input.reservedMaterialLots),
    storedMaterialLots: materialState(input.storedMaterialLots)
  };
}

/** Restore the same paid cut/fill ground used by movement, after source
 * verification. Raw mountain normalization alone can put a saved player several
 * metres beneath a filled apron, making the first step an impossible climb. */
function restoreOwnedConstructionGround(space: WildsSiteSpaceState, owned: WildsOwnedWorldAdditions, saved?: WildsSiteSpaceState, origin?: WorldPoint["origin"]): WildsSiteSpaceState {
  if (space.spaceId !== "wildz.space.outer.v1") return space;
  const world = { ...initialWildsWorldProjection(), ...owned };
  const pads = projectOpeningConstructionTerrain(world, origin);
  const localPads = wildsConstructionTerrainPadsInBounds(pads, space.position.x, space.position.z, space.position.x, space.position.z).filter(pad => {
    const dx = space.position.x - pad.center.x, dz = space.position.z - pad.center.z, c = Math.cos(pad.yaw), s = Math.sin(pad.yaw);
    return Math.max(Math.abs(dx * c - dz * s) - pad.halfExtents.x, Math.abs(dx * s + dz * c) - pad.halfExtents.z) < WILDS_BUILD_FLAT_APRON + WILDS_BUILD_EDGE_BLEND;
  });
  if (!localPads.length) return space;
  const region = wildsDiscoverySiteRegionForPosition(space.position);
  const runtime = prepareWildsSiteRuntime(composeWildsConstructionTerrain(admitWildsDiscoveryPhysicalNeighborhood(region.x, region.z, origin), localPads));
  const groundY = wildsSiteRuntimeGroundY(runtime, space.spaceId, space.position.x, space.position.z, space.position.y);
  const contact = { ...space.position, y: Number.isFinite(saved?.position?.y) ? saved!.position.y : groundY };
  const localHeads = new Set(localPads.map(pad => pad.sourceHead));
  const created = prepareCreationNavigation(Object.values(world.creations ?? {}).flatMap(source => {
    if (!localHeads.has(source.instance.head)) return [];
    const delta = creationFrameOffset(source.instance.pose.position, origin);
    if (!delta) return [];
    const model = projectCreationPhysical(source.instance, source.command.definition, compileWorldCreationSource(source));
    return [offsetCreationProjection(model, delta)];
  }));
  const creationFloor = creationFloorSupportAt(created, space.spaceId, contact);
  const manualFloor = wildsStructureSupportAt(contact, projectWildsStructureSupports(world, space.spaceId, origin), 0, contact.y);
  const floorY = Math.max(groundY, creationFloor?.deckY ?? -Infinity, manualFloor?.deckY ?? -Infinity);
  return { ...space, position: { ...space.position, y: floorY }, flooded: floorY < WILDS_TERRAIN_WATER_SURFACE_ELEVATION };
}

function reissuePlaceholderAsset(asset: PortableCardAsset, ownerReceizId: string): PortableCardAsset {
  if (asset.manifest.ownerReceizId !== LEGACY_PLACEHOLDER_OWNER || ownerReceizId === LEGACY_PLACEHOLDER_OWNER) return asset;
  const baseFormId = `${asset.manifest.familyId}-1`;
  let issued: PortableCardAsset = sealCollectedCard({
    formId: baseFormId,
    ownerReceizId,
    encounterId: asset.manifest.encounterId,
    capturedAt: asset.manifest.capturedAt,
    kaiPulse: asset.manifest.variant.kaiPulse,
    battleTranscriptDigest: asset.manifest.variant.battleTranscriptDigest
  });
  for (let stage = 2; stage <= asset.manifest.stage; stage += 1) {
    const evolvedAt = isLivingCardAsset(asset)
      ? asset.manifest.revisions.find((revision) => revision.stage === stage)?.sealedAt ?? asset.proof.sealedAt
      : asset.proof.sealedAt;
    issued = evolvePortableCard({ previous: issued, nextFormId: `${asset.manifest.familyId}-${stage}`, evolvedAt });
  }
  return { ...issued, status: asset.status, synchronizedAt: asset.synchronizedAt };
}

export function normalizeWildsSupportAssetIds(
  values: unknown,
  inventory: readonly PortableCardAsset[],
  leaderAssetId: string
): WildsSupportAssetIds {
  const input = Array.isArray(values) ? values : [];
  const admitted = new Set<string>();
  for (const asset of inventory) {
    if(asset.id===input[0] || asset.id===input[1]) admitted.add(asset.id);
    if(admitted.size===2) break;
  }
  const seen = new Set<string>();
  const normalized = [0, 1].map((slot) => {
    const value = input[slot];
    if (typeof value !== "string" || !value || value === leaderAssetId || !admitted.has(value) || seen.has(value)) return null;
    seen.add(value);
    return value;
  });
  return [normalized[0] ?? null, normalized[1] ?? null];
}

export function restorePlayState(
  value: string | null | undefined,
  ownerReceizId?: string,
  admittedInventory?: AdmittedWildsInventory
): PlayState {
  return restorePlayStateSource(typeof value === "string" ? value : null, ownerReceizId, admittedInventory);
}

// Normal gameplay, imports and legacy readers remain synchronous. Only the
// opening reader schedules pauses, while it still owns the private snapshot.
function restorePlayStateSource(...args: Parameters<typeof restorePlayStateSteps>): PlayState {
  const steps = restorePlayStateSteps(...args);
  let result = steps.next();
  while (!result.done) result = steps.next();
  return result.value;
}

function* restorePlayStateSteps(
  value: string | null | ReturnType<typeof playSaveEnvelope>,
  ownerReceizId?: string,
  admittedInventory?: AdmittedWildsInventory,
  admittedSourceCards?: PortableCardAsset[],
  sourceAtlas?: WildsExplorationAtlas,
  immutableProjection = false
): Generator<void, PlayState> {
  let recovery: PlayState | undefined;
  const recover = () => recovery ?? (recovery = fallbackPlayState(ownerReceizId));
  if (!value) return recover();
  try {
    const parsed = typeof value === "string" ? JSON.parse(value) as { schema?: unknown; state?: unknown } : value;
    if ((parsed.schema !== PLAY_SAVE_SCHEMA && !LEGACY_PLAY_SAVE_SCHEMAS.has(String(parsed.schema))) || !parsed.state || typeof parsed.state !== "object") return recover();
    const saved = parsed.state as Partial<PlayState>;
    if (!saved.player) return recover();
    // Complete saves overwrite every owner-specific default. Only incomplete legacy
    // envelopes need a newly issued fallback starter for their missing defaults.
    const fallback = Array.isArray(saved.discoveredCardIds) && typeof saved.lastEvent === "string"
      ? initialPlayState : recover();
    const discoveredCardIds = Array.isArray(saved.discoveredCardIds)
      ? saved.discoveredCardIds.filter((id): id is string => typeof id === "string" && creatureCards.some((card) => card.id === id))
      : fallback.discoveredCardIds;
    const sameSessionInventory = ownerReceizId ? restoreAdmittedWildsInventory(admittedInventory, ownerReceizId) : null;
    const quarantinedInventory = Array.isArray(saved.quarantinedInventory)
      ? saved.quarantinedInventory.filter((asset): asset is PortableCardAsset => Boolean(asset) && verifyAnyWildsCard(asset).ok) : [];
    const restoredInventory = sameSessionInventory ?? admittedSourceCards ?? (Array.isArray(saved.inventory)
      ? saved.inventory.filter((asset): asset is PortableCardAsset => Boolean(asset) && verifyAndAdmitWildsCard(asset as PortableCardAsset))
      : []);
    const ownerScopedInventory = ownerReceizId && !sameSessionInventory && ownerReceizId !== LEGACY_PLACEHOLDER_OWNER
      && restoredInventory.some(asset => asset.manifest.ownerReceizId === LEGACY_PLACEHOLDER_OWNER)
      ? restoredInventory.map((asset) => reissuePlaceholderAsset(asset, ownerReceizId))
      : restoredInventory;
    // Only placeholder reissue can change an ID here. On ordinary reopens
    // both directions would map every admitted card back to itself.
    const migratedAssetIds = ownerScopedInventory === restoredInventory ? undefined :
      new Map(restoredInventory.map((asset, index) => [asset.id, ownerScopedInventory[index]?.id ?? asset.id]));
    // The admitted session already has the exact list. Only legacy recovery
    // needs family membership, including quarantined and newly sealed entries.
    const transferredFamilyIds = new Set(Array.isArray(saved.transferredFamilyIds)
      ? saved.transferredFamilyIds.filter(id => discoveredCardIds.includes(id)) : []);
    let inventoryWithMigrations = ownerScopedInventory;
    if (!sameSessionInventory && discoveredCardIds.length) {
      const families = new Set(ownerScopedInventory.map(asset => asset.manifest.familyId));
      for (const asset of quarantinedInventory) families.add(asset.manifest.familyId);
      discoveredCardIds.forEach((cardId, index) => {
        if (families.has(cardId) || transferredFamilyIds.has(cardId)) return;
        const sealed = sealCollectedCard({
          formId: `${cardId}-1`,
          ownerReceizId: ownerReceizId ?? LEGACY_PLACEHOLDER_OWNER,
          encounterId: `legacy-${cardId}`,
          capturedAt: new Date(Date.UTC(2026, 5, 29, 12, index)).toISOString()
        });
        if (inventoryWithMigrations === ownerScopedInventory) inventoryWithMigrations = [...ownerScopedInventory];
        inventoryWithMigrations.push(sealed);
        families.add(sealed.manifest.familyId);
      });
    }
    const migratedInventory = sameSessionInventory ?? admitLocallySealedWildsInventory(admitAndMergeInventory(inventoryWithMigrations));
    const restoredHearttreeReceipts = Array.isArray(saved.hearttreeReceipts)
      ? saved.hearttreeReceipts.filter((receipt): receipt is HearttreeReceipt => Boolean(receipt) && verifyHearttreeReceipt(receipt as HearttreeReceipt).ok).slice(-512)
      : [];
    const originalAssetIds = migratedAssetIds && new Map<string, string>();
    if (migratedAssetIds && originalAssetIds) for (const [originalId, migratedId] of migratedAssetIds) {
      if (!originalAssetIds.has(migratedId)) originalAssetIds.set(migratedId, originalId);
    }
    const pendingIds = (Array.isArray(saved.pendingSyncAssetIds) && saved.pendingSyncAssetIds.length)
      || (Array.isArray(saved.pendingTravelGrowthEvents) && saved.pendingTravelGrowthEvents.length)
      ? pendingRosterIds(migratedInventory) : null;
    const adventureConditions: Record<string, AdventureCardCondition> = {};
    const hearttreeConditions: Record<string, HearttreeCardCondition> = {};
    // The projector validates the adventure row. Use that validation once,
    // then reproject only the rows affected by verified receipt consequences.
    function restoreCondition(asset: PortableCardAsset) {
      const originalId = originalAssetIds?.get(asset.id) ?? asset.id;
      if (isLivingCardAsset(asset) && asset.manifest.history) {
        const sealed = currentCreatureHistoryProjection(asset).condition;
        if (sealed.assetId === asset.id) {
          if (immutableProjection && isDeeplyFrozenPlainProofData(sealed)) {
            let hearttree = sealedHearttree.get(sealed);
            if (!hearttree) {
              hearttree = adventureConditionToHearttree(sealed);
              if (pinPlainProofData(hearttree)) sealedHearttree.set(sealed, hearttree);
            }
            hearttreeConditions[asset.id] = hearttree;
            return sealed;
          }
          hearttreeConditions[asset.id] = adventureConditionToHearttree(sealed);
          return {
            ...sealed,
            injuries: [...sealed.injuries],
            xp: { ...sealed.xp },
            mastery: { ...sealed.mastery },
            upgradeIds: [...sealed.upgradeIds],
            receiptDigests: [...sealed.receiptDigests]
          };
        }
        validateAdventureCondition(sealed);
      }
      const shared = saved.adventureConditions?.[asset.id] ?? saved.adventureConditions?.[originalId];
      if (shared) {
        try {
          const projected = adventureConditionToHearttree(shared);
          hearttreeConditions[asset.id] = projected.assetId === asset.id ? projected : { ...projected, assetId: asset.id };
          return { ...shared, assetId: asset.id, injuries: [...shared.injuries], xp: { ...shared.xp }, mastery: { ...shared.mastery }, upgradeIds: [...shared.upgradeIds], receiptDigests: [...shared.receiptDigests] };
        } catch {
          // Invalid local projections fall through to the legacy Hearttree projection.
        }
      }
      const legacy = saved.hearttreeConditions?.[asset.id] ?? saved.hearttreeConditions?.[originalId];
      if (legacy) {
        try {
          const remapped = { ...legacy, assetId: asset.id };
          projectHearttreeCard(asset, remapped);
          return hearttreeConditionToAdventure(remapped);
        } catch {
          // Invalid local projections fall back to an alive baseline; verified receipts impose death below.
        }
      }
      return emptyAdventureCondition(asset.id);
    }
    let projected = 0;
    for (const asset of migratedInventory) {
      if (projected && projected % 256 === 0) yield;
      projected++;
      if (asset.id === "__proto__") {
        for (const table of [adventureConditions, hearttreeConditions]) {
          Object.defineProperty(table, asset.id, { writable: true, configurable: true, enumerable: true });
        }
      }
      const condition = restoreCondition(asset);
      adventureConditions[asset.id] = condition;
      if (!Object.hasOwn(hearttreeConditions, asset.id) || !hearttreeConditions[asset.id]) hearttreeConditions[asset.id] = adventureConditionToHearttree(condition);
    }
    if (projected >= 256) yield;
    for (const receipt of restoredHearttreeReceipts) {
      for (const [assetId, consequence] of Object.entries(receipt.consequences.cards)) {
        if (!Object.hasOwn(adventureConditions, assetId)) continue;
        const condition = adventureConditions[assetId];
        if (condition && consequence.lifeAfter === "dead") {
          adventureConditions[assetId] = {
            ...condition,
            life: "dead",
            retiredAt: condition.retiredAt ?? receipt.createdAt,
            retirementCauseEventId: condition.retirementCauseEventId ?? `hearttree:${receipt.definition.id}:${receipt.digest}`,
            receiptDigests: [...new Set([...condition.receiptDigests, receipt.digest])].slice(-512)
          };
          hearttreeConditions[assetId] = adventureConditionToHearttree(adventureConditions[assetId]!);
        }
      }
    }
    const civicProjection = projectWildsCivicHistory(Array.isArray(saved.civicEvents) ? saved.civicEvents.slice(-2_048) : []);
    const ecologyProjection = projectWildsEcologyHistory(Array.isArray(saved.ecologyEvents) ? saved.ecologyEvents.slice(-2_048) : []);
    const raidProjection = projectWildsRaidHistory(Array.isArray(saved.raidEvents) ? saved.raidEvents.slice(-4_096) : []);
    const restoredEncounter = restoreEncounter(saved.encounter, migratedInventory);
    const requestedSelectedAssetId = typeof saved.selectedAssetId === "string"
      ? migratedAssetIds?.get(saved.selectedAssetId) ?? saved.selectedAssetId
      : "";
    const livingInventory = migratedInventory.filter((asset) => {
      if (adventureConditions[asset.id]?.life === "dead") return false;
      const life = isLivingCardAsset(asset) ? currentRevision(asset).growth.life : null;
      return !life || (!life.retired && life.vitality > 0);
    });
    const restoredSelectedAssetId = requestedSelectedAssetId && livingInventory.some((asset) => asset.id === requestedSelectedAssetId)
      ? requestedSelectedAssetId
      : [...livingInventory].reverse().find((asset) => asset.manifest.familyId === saved.selectedCardId)?.id ?? livingInventory[0]?.id ?? "";
    const requestedHearttreeSquad = Array.isArray(saved.hearttreeSquadAssetIds) ? saved.hearttreeSquadAssetIds : [restoredSelectedAssetId];
    const hearttreeSquadAssetIds = [...new Set(requestedHearttreeSquad)]
      .filter((id): id is string => typeof id === "string" && livingInventory.some((asset) => asset.id === id))
      .slice(0, 3);
    // A damaged legacy pose cannot invalidate the Explorer's carried cards.
    const restoredPlayer = readWorldPoint(saved.player) ?? fallback.player;
    // Only the private JSON parse above is eligible. Keep the same immutable
    // rows through admission and later previews, just as for worker transfers.
    const restoredWorldAdditions = normalizeOwnedWorldAdditions(retainReceivedWildsWorldProofs(saved.ownedWorldAdditions),ownerReceizId);
    const restoredSiteSpace = restoreWildsBurrowSpace(saved.siteSpace,restoredWorldAdditions.burrows??{},physical=>composeWildsInteriorConstruction(physical,{structures:restoredWorldAdditions.structures,constructionComponents:restoredWorldAdditions.constructionComponents??{},constructionMaterialContributions:restoredWorldAdditions.constructionMaterialContributions??{},constructionWorkContributions:restoredWorldAdditions.constructionWorkContributions??{}})) ?? normalizeWildsSiteSpaceState(saved.siteSpace, { x: restoredPlayer.x, y: frameHeight(restoredPlayer.x, restoredPlayer.z, restoredPlayer.origin), z: restoredPlayer.z },restoredPlayer.origin);
    const restoredLivestock = restoreWildsLivestockState(saved.playerLivestock, ownerReceizId);
    const restoredNourishment = retainWildsAnimalFoodSources(restoreWildsNourishmentState(saved.playerNourishment, ownerReceizId), restoredLivestock);
    // Legacy player continuity is bound to its owner by the caller. A card's
    // immutable source owner and nourishment's separate owner cannot identify
    // the explorer whose authenticated Vault contains them.
    const recordedOwner=saved.explorerProgress?.schema==="wildz.explorer-progress.v1"
      && typeof saved.explorerProgress.ownerReceizId==="string" && saved.explorerProgress.ownerReceizId.trim().length>0
      ? saved.explorerProgress.ownerReceizId:undefined;
    const explorerOwner=ownerReceizId ?? recordedOwner ?? LEGACY_PLACEHOLDER_OWNER;
    const foreignExplorer=Boolean(ownerReceizId && recordedOwner && recordedOwner!==LEGACY_PLACEHOLDER_OWNER
      && recordedOwner!==ownerReceizId && !sameWildzPlayerCoordinate(recordedOwner,ownerReceizId));
    return withWorldProgress({
      ...fallback,
      ...saved,
      ...(saved.savedPlaces !== undefined ? {savedPlaces: foreignExplorer ? undefined : restorePlaces(saved.savedPlaces, explorerOwner)} : {}),
      ...(foreignExplorer && saved.beanPurchases ? {beanPurchases: undefined} : {}),
      beans: foreignExplorer ? fallback.beans : restoreWildsTrailResourceBalance(saved.beans, fallback.beans),
      fusionSparks: foreignExplorer ? fallback.fusionSparks : restoreWildsTrailResourceBalance(saved.fusionSparks, fallback.fusionSparks),
      playerNourishment: restoredNourishment,
      playerLivestock: restoredLivestock,
      explorerProgress:restoreWildsExplorerProgress(saved.explorerProgress,explorerOwner),
      achievements:foreignExplorer?[]:Array.isArray(saved.achievements)?[...new Set(saved.achievements.filter((id):id is string=>typeof id==="string" && id.length>0 && id!=="first_spark"))].slice(-4096):[],
      journeyJournal: sanitizeWildsJourneyJournal(saved.journeyJournal, ownerReceizId),
      crewPreferences: sanitizeWildsCrewPreferences(saved.crewPreferences, migratedInventory, ownerReceizId),
      partyTravelRevision: Number.isSafeInteger(saved.partyTravelRevision) && saved.partyTravelRevision! >= 0 ? saved.partyTravelRevision : 0,
      actionHistory: normalizeWildsActivityHistory(saved.actionHistory),
      playerBedRest: saved.playerBedRest && typeof saved.playerBedRest.componentId === "string" && saved.playerBedRest.componentId.length <= 512 && /^sha256:[a-f0-9]{64}$/.test(saved.playerBedRest.componentHead) && typeof saved.playerBedRest.spaceId === "string" && saved.playerBedRest.spaceId.length <= 512 ? saved.playerBedRest : undefined,
      playerRestRecovery: saved.playerRestRecovery&&typeof saved.playerRestRecovery.assetId==='string'&&saved.playerRestRecovery.assetId.length<=512&&Number.isSafeInteger(saved.playerRestRecovery.settledKaiUPulse)&&saved.playerRestRecovery.settledKaiUPulse>=0&&typeof saved.playerRestRecovery.bed==='boolean'?saved.playerRestRecovery:undefined,
      playerBreaths: isPlayerBreaths(saved.playerBreaths) ? saved.playerBreaths : undefined,
      energy: isPlayerBreaths(saved.playerBreaths) ? playerBreathEnergy(saved.playerBreaths) : Math.max(0,Math.min(100,typeof saved.energy==='number'&&Number.isFinite(saved.energy)?saved.energy:84)),
      player: restoredPlayer,
      siteSpace: restoreOwnedConstructionGround(restoredSiteSpace, restoredWorldAdditions, saved.siteSpace, restoredPlayer.origin),
      explorationAtlas: chartWildsCave(normalizeWildsExplorationAtlas(sourceAtlas ?? saved.explorationAtlas, restoredPlayer),restoredSiteSpace.siteKey,restoredSiteSpace.position),
      ownedWorldAdditions: restoredWorldAdditions,
      missionProgress: !foreignExplorer && typeof saved.missionProgress === "number" && Number.isFinite(saved.missionProgress)
        ? Math.max(0, Math.min(99, Math.floor(saved.missionProgress)))
        : 0,
      completed:foreignExplorer?false:saved.completed ?? fallback.completed,
      completedMissionIds: !foreignExplorer && Array.isArray(saved.completedMissionIds)
        ? Array.from(new Set(saved.completedMissionIds.filter((id): id is string => typeof id === "string" && id.length > 0))).slice(-2_048)
        : [],
      discoveredCardIds,
      ...(transferredFamilyIds.size ? {transferredFamilyIds: [...transferredFamilyIds]} : {}),
      inventory: migratedInventory,
      ...(Object.hasOwn(saved,"quarantinedInventory") ? { quarantinedInventory } : {}),
      selectedAssetId: restoredSelectedAssetId,
      selectedCardId: livingInventory.find((asset) => asset.id === restoredSelectedAssetId)?.manifest.familyId ?? "",
      supportAssetIds: normalizeWildsSupportAssetIds(
        Array.isArray(saved.supportAssetIds)
          ? saved.supportAssetIds.map((id) => typeof id === "string" ? migratedAssetIds?.get(id) ?? id : id)
          : EMPTY_WILDS_SUPPORT_ASSET_IDS,
        migratedInventory,
        restoredSelectedAssetId
      ),
      capturedHotspotIds: Array.isArray(saved.capturedHotspotIds)
        ? saved.capturedHotspotIds.filter((id): id is string => typeof id === "string")
        : [],
      encounter: restoredEncounter.phase === "sealed" ? { ...restoredEncounter, phase: "revealed" } : restoredEncounter,
      lastSearchPoint: saved.lastSearchPoint && typeof saved.lastSearchPoint.x === "number" && typeof saved.lastSearchPoint.z === "number"
        ? readWorldPoint(saved.lastSearchPoint)
        : null,
      pendingSyncAssetIds: Array.isArray(saved.pendingSyncAssetIds)
        ? saved.pendingSyncAssetIds
          .filter((id): id is string => typeof id === "string")
          .map((id) => migratedAssetIds?.get(id) ?? id)
          .filter((id) => pendingIds?.has(id))
        : migratedInventory.filter((asset) => asset.status === "sealed_local").map((asset) => asset.id),
      pendingTravelGrowthEvents: Array.isArray(saved.pendingTravelGrowthEvents)
        && !migratedAssetIds && normalizedTravel.get(saved.pendingTravelGrowthEvents)?.every(id => pendingIds?.has(id))
        ? saved.pendingTravelGrowthEvents
        : Array.isArray(saved.pendingTravelGrowthEvents)
        ? saved.pendingTravelGrowthEvents.flatMap((value) => {
            if (!value || typeof value !== "object") return [];
            const pending = value as { assetId?: unknown; event?: Partial<GrowthEvent> };
            const assetId = typeof pending.assetId === "string" ? migratedAssetIds?.get(pending.assetId) ?? pending.assetId : "";
            const event = pending.event;
            const eventPrefix = `active_travel:${assetId}:`;
            if (!assetId
              || !pendingIds?.has(assetId)
              || !event
              || typeof event.eventId !== "string"
              || !event.eventId.startsWith(eventPrefix)
              || !/^-?\d+:-?\d+$/.test(event.eventId.slice(eventPrefix.length))
              || event.kind !== "active_travel"
              || event.path !== "bond"
              || event.amount !== 1
              || typeof event.occurredAt !== "string"
              || !Number.isFinite(Date.parse(event.occurredAt))
              || (event.kaiUPulse !== undefined && (!Number.isSafeInteger(event.kaiUPulse) || event.kaiUPulse < 0))) return [];
            return [{
              assetId,
              event: {
                eventId: event.eventId,
                kind: "active_travel" as const,
                path: "bond" as const,
                amount: 1,
                occurredAt: event.occurredAt,
                ...(event.kaiUPulse !== undefined ? { kaiUPulse: event.kaiUPulse } : {})
              }
            }];
          })
        : [],
      appliedArenaSettlementIds: Array.isArray(saved.appliedArenaSettlementIds)
        ? Array.from(new Set(saved.appliedArenaSettlementIds.filter((id): id is string => typeof id === "string" && /^arena-settlement:[a-f0-9]{24}$/.test(id)))).slice(-512)
        : [],
      companionProgress: {
        ...initialPlayState.companionProgress,
        ...(saved.companionProgress ?? {})
      },
      livingProgress: Object.fromEntries(migratedInventory.map((asset) => {
        const originalId = originalAssetIds?.get(asset.id) ?? asset.id;
        const savedProgress = saved.livingProgress?.[asset.id] ?? saved.livingProgress?.[originalId];
        if (isLivingCardAsset(asset) && asset.manifest.history && asset.manifest.history.events.length > 1)
          return [asset.id, currentCreatureHistoryProjection(asset).growth];
        if (savedProgress && Array.isArray(savedProgress.eventIds)) return [asset.id, savedProgress];
        return [asset.id, isLivingCardAsset(asset) ? currentRevision(asset).growth : emptyLivingGrowth(0)];
      })),
      ascensionCatalysts: Array.isArray(saved.ascensionCatalysts)
        ? saved.ascensionCatalysts.filter((id): id is string => typeof id === "string")
        : [],
      bondCooldowns: saved.bondCooldowns && typeof saved.bondCooldowns === "object" ? saved.bondCooldowns : {},
      transformation: saved.transformation ?? null,
      lineageReveal: saved.lineageReveal ?? null,
      worldMastery: !foreignExplorer && typeof saved.worldMastery === "number" && Number.isFinite(saved.worldMastery) ? Math.max(0, Math.floor(saved.worldMastery)) : 0,
      civicEvents: civicProjection.events,
      regionalReputation: civicProjection.reputation > 0 ? { "wayfinder-hollow": civicProjection.reputation } : {},
      ecologyEvents: ecologyProjection.events,
      ecologyKnowledge: ecologyProjection.knowledge,
      ecologyMastery: ecologyProjection.mastery,
      raidEvents: raidProjection.events,
      bossKnowledge: raidProjection.knowledge,
      bossMastery: raidProjection.mastery,
      raidAchievements: raidProjection.achievements,
      adventureConditions,
      hearttreeConditions,
      hearttreeReceipts: restoredHearttreeReceipts,
      hearttreeSquadAssetIds: hearttreeSquadAssetIds.length ? hearttreeSquadAssetIds : livingInventory[0] ? [livingInventory[0].id] : []
    });
  } catch {
    return recover();
  }
}

function reconstructEncounterDiscoveryIdentity(
  encounter: {
    hotspotId?: string;
    formId?: string;
    searchedAt: string;
    location: { x: number; z: number };
    ownerReceizId: string;
  },
  occupiedNames: ReadonlySet<string>
) {
  if (!encounter.hotspotId || !encounter.formId || !encounter.ownerReceizId.trim()) return undefined;
  const form = creatureForm(encounter.formId);
  if (!form) return undefined;
  try {
    return discoverLivingCreature({
      encounterId: encounter.hotspotId,
      form,
      discoveredAt: encounter.searchedAt,
      location: encounter.location,
      ownerScope: encounter.ownerReceizId,
      moment: deriveKaiKlokMoment({ occurredAt: encounter.searchedAt, authority: "world" })
    }, occupiedNames);
  } catch {
    return undefined;
  }
}

function discoveredFormForIdentity(identity: LivingCreatureIdentityV3) {
  return creatureForms.find((form) => form.stage === 1
    && form.familyId === identity.family.id
    && form.anatomy.body === identity.anatomy.body
    && form.anatomy.detail === identity.anatomy.detail);
}

function restoredEncounterPlacement(candidate: Record<string, unknown>) {
  const match = typeof candidate.hotspotId === "string"
    ? candidate.hotspotId.match(/^hotspot:(-?\d+):(-?\d+):(\d+)(?::|$)/)
    : null;
  if (!match) return undefined;
  const cell = gridPoint(match[1], match[2], ENCOUNTER_REGION_SIZE);
  const slot = Number(match[3]);
  if (!cell || !Number.isSafeInteger(slot)) return undefined;
  return hotspotsForRegion(cell.x, cell.z, cell.origin)[slot]?.placement;
}

function canonicalEncounterSiteContext(siteKey: unknown, spaceId: unknown, placement: ReturnType<typeof restoredEncounterPlacement>) {
  if (typeof siteKey !== "string" || typeof spaceId !== "string" || !placement || !isCanonicalWildsDiscoverySiteKey(siteKey)) return undefined;
  const match = siteKey.match(/^wildz\.site\.v1:(-?\d+):(-?\d+):/);
  if (!match) return undefined;
  const region = gridPoint(match[1],match[2],128);
  if (!region) return undefined;
  try {
    const physical = admitWildsDiscoveryPhysicalNeighborhood(region.x,region.z,region.origin);
    const volume = physical.encounterVolumes.find((entry) => entry.siteKey === siteKey && entry.spaceId === spaceId
      && Math.abs(placement.x - entry.center.x) <= entry.halfExtents.x && Math.abs(placement.z - entry.center.z) <= entry.halfExtents.z
      && placement.worldY >= entry.center.y - entry.halfExtents.y && placement.worldY <= entry.center.y + entry.halfExtents.y);
    return volume ? Object.freeze({ siteKey: volume.siteKey, spaceId: volume.spaceId }) : undefined;
  } catch { return undefined; }
}

function restoredEncounterSiteContext(candidate: Record<string, unknown>, placement: ReturnType<typeof restoredEncounterPlacement>) {
  const context = candidate.siteContext as Record<string, unknown> | undefined;
  return canonicalEncounterSiteContext(context?.siteKey, context?.spaceId, placement);
}

function restoreEncounter(value: unknown, inventory: PlayState["inventory"]): EncounterState {
  if (!value || typeof value !== "object") return idleEncounterState;
  const candidate = value as Record<string, unknown>;
  if (candidate.phase === "idle") return idleEncounterState;
  const phases = new Set(["searching", "hint", "battle_intro", "player_turn", "capture_ready", "fled", "defeated", "emerging", "capsule", "sealed", "revealed"]);
  if (!phases.has(String(candidate.phase)) || typeof candidate.searchedAt !== "string" || typeof candidate.ownerReceizId !== "string") return idleEncounterState;
  const point = candidate.searchPoint as Record<string, unknown> | undefined;
  if (!point || typeof point.x !== "number" || typeof point.z !== "number") return idleEncounterState;
  const restoredPoint = readWorldPoint({ x: point.x, z: point.z, origin: point.origin });
  if (!restoredPoint) return idleEncounterState;
  const searchPoint = {
    ...restoredPoint,
    ...(typeof point.surfaceWorldY === "number" && Number.isFinite(point.surfaceWorldY) ? { surfaceWorldY: point.surfaceWorldY } : {})
  };
  const proximity = candidate.proximity === "warm" || candidate.proximity === "hot" ? candidate.proximity : "cold";
  const trend = candidate.trend === "closer" || candidate.trend === "farther" || candidate.trend === "steady" ? candidate.trend : null;
  let discoveryIdentity: LivingCreatureIdentityV3 | undefined;
  if (candidate.discoveryIdentity && typeof candidate.discoveryIdentity === "object") {
    try {
      const restored = candidate.discoveryIdentity as LivingCreatureIdentityV3;
      if (restored.encounterId === candidate.hotspotId && validateLivingCreatureIdentity(restored).ok) discoveryIdentity = restored;
    } catch {
      discoveryIdentity = undefined;
    }
  }
  const visibleIdentityPhases = new Set(["battle_intro", "player_turn", "capture_ready", "fled", "defeated", "emerging", "capsule", "sealed", "revealed"]);
  const placement = restoredEncounterPlacement(candidate);
  const siteContext = restoredEncounterSiteContext(candidate, placement);
  if (candidate.siteContext !== undefined && !siteContext) return idleEncounterState;
  if (!discoveryIdentity && visibleIdentityPhases.has(String(candidate.phase))) {
    discoveryIdentity = reconstructEncounterDiscoveryIdentity({
      hotspotId: typeof candidate.hotspotId === "string" ? candidate.hotspotId : undefined,
      formId: typeof candidate.formId === "string" ? candidate.formId : undefined,
      searchedAt: candidate.searchedAt,
      location: placement ? readWorldPoint(placement)! : restoredPoint,
      ownerReceizId: candidate.ownerReceizId
    }, new Set(inventory.map(asset => asset.manifest.name.toLowerCase())));
  }
  const canonicalForm = discoveryIdentity ? discoveredFormForIdentity(discoveryIdentity) : undefined;
  return {
    ...candidate,
    searchPoint,
    proximity,
    trend,
    ...(canonicalForm ? { familyId: canonicalForm.familyId, formId: canonicalForm.id } : {}),
    ...(placement ? { placement } : {}),
    ...(siteContext ? { siteContext } : { siteContext: undefined }),
    discoveryIdentity
  } as EncounterState;
}

type WildsCardSelection = Pick<PlayState, "inventory" | "selectedAssetId" | "selectedCardId">;

export function selectedCard(state: WildsCardSelection) {
  const asset = selectedAsset(state);
  return creatureCards.find((card) => card.id === (asset?.manifest.familyId ?? state.selectedCardId)) ?? creatureCards[0];
}

export function selectedAsset(state: WildsCardSelection) {
  return trailCard(state.inventory, state.selectedAssetId) ?? state.inventory.find((asset) => asset.manifest.familyId === state.selectedCardId) ?? state.inventory[0];
}

export function isPlayableAsset(state: Pick<PlayState, "inventory" | "adventureConditions">, assetId: string) {
  const asset = trailCard(state.inventory, assetId);
  return Boolean(asset && isPlayableCardAsset(asset, state.adventureConditions));
}

function isPlayableCardAsset(asset: PortableCardAsset, conditions: PlayState["adventureConditions"]) {
  if ((!isAdmittedWildsCard(asset) && !verifyAndAdmitWildsCard(asset)) || conditions[asset.id]?.life === "dead") return false;
  const life = isLivingCardAsset(asset) ? currentRevision(asset).growth.life : null;
  return !life || (!life.retired && life.vitality > 0);
}

export function playableInventory(state: Pick<PlayState, "inventory" | "adventureConditions">) {
  // Evaluate the first exact card for each ID once. A find inside filter used
  // to rescan the entire Vault for every card, making roster refresh quadratic.
  const playable = new Map<string, boolean>();
  return state.inventory.filter((asset) => {
    if (!playable.has(asset.id)) playable.set(asset.id, isPlayableCardAsset(asset, state.adventureConditions));
    return playable.get(asset.id)!;
  });
}

export function applyCommittedArenaSettlement(state: PlayState, settlement: ArenaSettlement): PlayState {
  if (settlement.status !== "committed") throw new Error("Arena settlement must be committed before it can change play state");
  if ((state.appliedArenaSettlementIds ?? []).includes(settlement.id)) return state;
  const cards = [...settlement.cards];
  const pins = [...settlement.cardPins];
  if (!cards.length
    || new Set(cards.map((card) => card.id)).size !== cards.length
    || pins.length !== cards.length
    || new Set(pins.map((pin) => pin.assetId)).size !== pins.length) {
    throw new Error("Arena settlement roster is invalid");
  }
  const cardById = new Map(cards.map((card) => [card.id, card]));
  const pinById = new Map(pins.map((pin) => [pin.assetId, pin]));
  for (const card of cards) {
    const current = state.inventory.find((candidate) => candidate.id === card.id);
    const pin = pinById.get(card.id);
    if (!current || !pin || current.proof.digest !== pin.proofDigest) {
      throw new Error(`Arena settlement proof pin is stale for ${card.id}`);
    }
    if (!verifyAndAdmitWildsCard(card)) throw new Error(`Arena settlement card proof is invalid for ${card.id}`);
  }

  const inventory = admitLocallySealedWildsInventory(state.inventory.map((card) => cardById.get(card.id) ?? card));
  const livingProgress = { ...state.livingProgress };
  const adventureConditions = { ...state.adventureConditions };
  const hearttreeConditions = { ...state.hearttreeConditions };
  for (const card of cards) {
    if (!isLivingCardAsset(card)) continue;
    livingProgress[card.id] = currentRevision(card).growth;
    const condition = currentCreatureHistoryProjection(card).condition;
    validateAdventureCondition(condition);
    adventureConditions[card.id] = condition;
    hearttreeConditions[card.id] = adventureConditionToHearttree(condition);
  }

  const provisional: PlayState = {
    ...state,
    inventory,
    livingProgress,
    adventureConditions,
    hearttreeConditions,
    pendingSyncAssetIds: Array.from(new Set([...state.pendingSyncAssetIds, ...cards.map((card) => card.id)])),
    appliedArenaSettlementIds: [...(state.appliedArenaSettlementIds ?? []), settlement.id].slice(-512)
  };
  const selectedStillPlayable = isPlayableAsset(provisional, state.selectedAssetId);
  const fallback = selectedStillPlayable ? null : playableInventory(provisional)[0] ?? null;
  const selectedAssetId = selectedStillPlayable ? state.selectedAssetId : fallback?.id ?? "";
  const selected = inventory.find((card) => card.id === selectedAssetId) ?? null;
  const companionProgress = selected
    ? { ...state.companionProgress, [selected.manifest.familyId]: exactCompanionProgress(provisional, selected) }
    : state.companionProgress;
  const mode = settlement.result.canonical?.mode ?? (settlement.result.mortal ? "mortal" : "adventure");
  const retiredNames = cards
    .filter((card) => settlement.result.retiredCreatureIds.includes(card.id))
    .map((card) => card.manifest.name);

  return {
    ...provisional,
    actionHistory: appendWildsActivity(state.actionHistory, { id: `arena:${settlement.id}`, kind: "activity", title: "Arena settled", detail: `${mode} · ${settlement.result.winnerSide === settlement.playerSide ? "victory" : "result recorded"}`, uPulse: settlement.kai?.uPulse ?? deriveKaiKlokMoment({ occurredAt: settlement.completedAt, authority: "admitted" }).uPulse, authority: "local" }),
    selectedAssetId,
    selectedCardId: selected?.manifest.familyId ?? "",
    companionProgress,
    supportAssetIds: normalizeWildsSupportAssetIds(state.supportAssetIds, inventory, selectedAssetId),
    lastEvent: retiredNames.length
      ? `${retiredNames.join(", ")} ${retiredNames.length === 1 ? "was" : "were"} sealed into the memorial Vault after the Mortal Arena.`
      : settlement.result.winnerSide === settlement.playerSide
        ? `${mode === "mortal" ? "Mortal Arena" : "Arena"} victory was written into every affected creature's living history.`
        : `${mode === "mortal" ? "Mortal Arena" : "Arena"} consequences were written into every affected creature's living history.`
  };
}

export function discoveredCards(state: PlayState) {
  return creatureCards.filter((card) => state.discoveredCardIds.includes(card.id));
}

export function discoveryRangeMessage(card: Pick<CreatureCard, "name">) {
  return `${card.name} is within discovery range.`;
}

export function nearestCreature(state: Pick<PlayState, "player">) {
  let nearest: { card: CreatureCard; distance: number } | undefined;
  for (const card of nearbyCreatureCards(state.player)) {
    const distance = distance2d(state.player, { x: card.position[0], z: card.position[2] });
    if (!nearest || distance < nearest.distance) nearest = { card, distance };
  }
  return nearest;
}

export function canDiscover(state: PlayState) {
  const nearest = nearestCreature(state);
  return Boolean(nearest && nearest.distance <= 1.25 && !state.discoveredCardIds.includes(nearest.card.id));
}

function growthForAsset(state: PlayState, asset: PortableCardAsset) {
  if (isLivingCardAsset(asset) && asset.manifest.history) {
    const held = currentCreatureHistoryProjection(asset).growth;
    if (held.eventIds.length || held.achievementIds.length || held.completedQuestIds.length || held.life) return held;
  }
  return state.livingProgress[asset.id]
    ?? (isLivingCardAsset(asset) ? currentCreatureHistoryProjection(asset).growth : emptyLivingGrowth(state.companionProgress[asset.manifest.familyId]?.bond ?? 0));
}

export function exactCompanionProgress(state: Pick<PlayState, "companionProgress">, asset: PortableCardAsset) {
  if (isLivingCardAsset(asset)) {
    const projection = currentCreatureHistoryProjection(asset);
    return { level: projection.level, xp: projection.xp, bond: projection.bond };
  }
  // An unadmitted discovery has no earned XP yet. Use its own birth bond,
  // even when another member of the same family has already evolved.
  if (asset.manifest.variant.generatorVersion === 3) return {level: 1, xp: 0, bond: asset.manifest.stats.bond};
  return state.companionProgress[asset.manifest.familyId] ?? { level: 1, xp: 0, bond: 0 };
}

function appendRecordedGrowthToExactCard(state: PlayState, assetId: string, event: GrowthEvent, earnedXp: number, recordedGrowth: LivingGrowthSnapshot): PlayState {
  const asset = trailCard(state.inventory, assetId);
  if (!asset || !isLivingCardAsset(asset)) return state;
  const prior = currentCreatureHistoryProjection(asset);
  // Only accepted gameplay outcomes supply XP. A sibling's cached level
  // must never overwrite this individual's carried checkpoint.
  const training = event.kind === "bond_moment" || event.kind === "ability_mastery" && !earnedXp;
  const directed = training && state.selectedAssetId === asset.id ? state.companionProgress[asset.manifest.familyId] : undefined;
  const total = prior.xp + (prior.level < 10 ? earnedXp : 0);
  const familyProgress = directed ?? {
    level: Math.min(10, prior.level + Math.floor(total / 100)), xp: total % 100, bond: prior.bond
  };
  const growth = { ...recordedGrowth, bond: Math.max(recordedGrowth.bond, familyProgress.bond) };
  const condition = state.adventureConditions[asset.id] ?? prior.condition;
  // A normal Bond changes XP and growth only. Preserve the checkpoint
  // path for reconciled levels or changed vitality.
  const bondXp = event.kind === "bond_moment" && prior.level < 10 ? 40 : 0;
  const xpDelta = prior.level === 10 ? 0 : earnedXp || bondXp;
  const bondProgress = event.kind === "bond_moment" && prior.growth.bond === prior.bond
    && familyProgress.level === Math.min(10, prior.level + Math.floor((prior.xp + xpDelta) / 100))
    && familyProgress.xp === (prior.xp + xpDelta) % 100
    && familyProgress.bond === growth.bond;
  const compact = (earnedXp > 0 || bondProgress)
    && growth.bond === prior.bond + (event.path === "bond" ? event.amount : 0)
    && (condition === prior.condition || canonicalPortableCardJson(condition) === canonicalPortableCardJson(prior.condition));
  const travelHead = event.kind === "active_travel" ? asset.manifest.history?.events.at(-1)?.kai : undefined;
  const observedKai = event.kaiUPulse === undefined
    ? travelHead && deriveKaiKlokMoment({ occurredAt: event.occurredAt, authority: "local" })
    : deriveKaiKlokMomentFromUPulse({ uPulse: event.kaiUPulse, authority: "local" });
  // Chat or Bond can reach the card before queued travel settles. Extend that
  // head causally, retaining the original milestone time and growth evidence.
  const eventKai = travelHead && observedKai && travelHead.uPulse > observedKai.uPulse ? travelHead : observedKai;
  try {
    const updated = appendLivingCardHistory({
      asset,
      event: {
        eventId: `history:${event.eventId}`,
        rulesetVersion: "wildz.gameplay.v4-alpha",
        occurredAt: event.occurredAt,
        ...(eventKai ? { kai: {
          uPulse: eventKai.uPulse,
          pulse: eventKai.pulse,
          beat: eventKai.beat,
          stepIndex: eventKai.stepIndex,
          weekday: eventKai.weekday,
          chakra: eventKai.chakra,
          coordinate: eventKai.coordinate
        } } : {}),
        source: {
          mode: event.kind === "bond_moment" ? "training" : "world",
          activityId: event.eventId,
          actorId: asset.manifest.ownerReceizId,
          authority: "local"
        },
        evidence: { sourceEventIds: [event.eventId] },
        effects: compact ? [{
          kind: "progress", xpDelta, growthEvents: [event]
        }] : [{
          kind: "legacy-checkpoint",
          projection: {
            ...prior,
            level: familyProgress.level,
            xp: familyProgress.xp,
            bond: growth.bond,
            growth,
            condition,
            mastery: { ...condition.mastery },
            achievements: Array.from(new Set([...prior.achievements, ...growth.achievementIds])),
            upgrades: Array.from(new Set([...prior.upgrades, ...condition.upgradeIds]))
          }
        }]
      }
    });
    if (updated === asset) return state;
    return {
      ...state,
      inventory: admitLocallySealedWildsInventory(state.inventory.map((candidate) => candidate.id === updated.id ? updated : candidate)),
      livingProgress: { ...state.livingProgress, [updated.id]: currentCreatureHistoryProjection(updated).growth },
      pendingSyncAssetIds: Array.from(new Set([...state.pendingSyncAssetIds, updated.id]))
    };
  } catch {
    return { ...state, lastEvent: "That creature history event could not be verified." };
  }
}

function applyRecordedGrowth(state: PlayState, asset: PortableCardAsset, event: GrowthEvent, earnedXp = 0): PlayState {
  if (!isLivingCardAsset(asset) && asset.manifest.variant.generatorVersion === 3) {
    asset = migrateWildsInventoryCard(asset);
  }
  const prior = isLivingCardAsset(asset) ? currentCreatureHistoryProjection(asset).growth : growthForAsset(state, asset);
  const ids = isLivingCardAsset(asset) ? earnedGrowthIds(asset) : prior.eventIds;
  if (ids.includes(event.eventId)) return state;
  let prepared = event;
  if (isLivingCardAsset(asset) && asset.manifest.stage === 3 && event.kind) {
    const quest = nextGrowthRequirements(asset, event.occurredAt).quest;
    if (quest.eventKind === event.kind && ids.filter(id => id.startsWith(event.kind + ":")).length + 1 >= quest.target) {
      prepared = { ...event, questId: quest.id };
    }
  }
  let progress: LivingGrowthSnapshot;
  try {
    progress = applyGrowthEvent(prior, prepared);
  } catch {
    return { ...state, lastEvent: "That growth event could not be verified." };
  }
  if (progress === prior) return state;
  const tier = isLivingCardAsset(asset) && event.achievementId?.startsWith("boss_victory")
    ? ascensionRequirements(currentRevision(asset).ascensionRank + 1).catalystTier : 2;
  const catalyst = event.achievementId?.startsWith("boss_victory")
    ? `ascension:tier:${tier}:${event.eventId.replace(/[^a-zA-Z0-9_-]/g, "-")}`
    : null;
  const next = {
    ...state,
    livingProgress: { ...state.livingProgress, [asset.id]: progress },
    ascensionCatalysts: catalyst ? Array.from(new Set([...state.ascensionCatalysts, catalyst])) : state.ascensionCatalysts,
    lastEvent: event.achievementId ? `${asset.manifest.name} earned ${event.achievementId.replaceAll("_", " ")}.` : `${asset.manifest.name} grew through ${event.path}.`
  };
  if (!isLivingCardAsset(asset)) return next;
  const admitted = state.inventory.includes(asset) ? next : {
    ...next, inventory: admitLocallySealedWildsInventory(next.inventory.map(card => card.id === asset.id ? asset : card))
  };
  const sealed = appendRecordedGrowthToExactCard(admitted, asset.id, prepared, earnedXp, growthReferences(progress));
  if (sealed.inventory === admitted.inventory) return {...state, lastEvent:sealed.lastEvent};
  if (!earnedXp) return sealed;
  const current = trailCard(sealed.inventory,asset.id)!;
  const progressNow = exactCompanionProgress(sealed,current);
  const projected = sealed.selectedAssetId === asset.id
    ? {...sealed, companionProgress:{...sealed.companionProgress,[asset.manifest.familyId]:progressNow}} : sealed;
  return progressNow.level > exactCompanionProgress(state,asset).level
    ? withWorldProgress(advanceLivingMission(projected,2)) : projected;
}

function applyRecordedGrowthEvents(state: PlayState, asset: PortableCardAsset, events: GrowthEvent[]) {
  return events.reduce((next, event) => {
    const current = next === state ? asset : trailCard(next.inventory,asset.id);
    return current ? applyRecordedGrowth(next, current, event, event.amount) : next;
  }, state);
}

function strongestGrowthPath(progress: LivingGrowthSnapshot): GrowthPath {
  return (Object.entries(progress.paths) as Array<[GrowthPath, number]>).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "character";
}

function awardWorldMastery(state: PlayState, verb: WorldMasteryVerb) {
  const next={...state,worldMastery:state.worldMastery+worldMasteryAward(verb)};
  return {...next,level:projectWildsExplorerProgress(next).level};
}

function livingMissionOrdinal(state: Pick<PlayState, "completedMissionIds">) {
  return state.completedMissionIds.filter((id) => /^living-expedition:\d+$/.test(id)).length + 1;
}

export function livingMissionTitle(state: Pick<PlayState, "completedMissionIds">) {
  return `Living Expedition ${livingMissionOrdinal(state)}`;
}

function advanceLivingMission(state: PlayState, amount: number): PlayState {
  let progress = Math.max(0, Math.min(99, Math.floor(state.missionProgress))) + Math.max(0, Math.floor(amount));
  const completedMissionIds = [...state.completedMissionIds];
  while (progress >= 100) {
    const missionId = `living-expedition:${completedMissionIds.filter((id) => /^living-expedition:\d+$/.test(id)).length + 1}`;
    if (!completedMissionIds.includes(missionId)) completedMissionIds.push(missionId);
    progress -= 100;
  }
  const completedCount = completedMissionIds.length - state.completedMissionIds.length;
  const next={
    ...state,
    missionProgress: progress,
    completedMissionIds,
    fusionSparks: addWildsTrailResourceUnits(state.fusionSparks, completedCount * WILDS_EXPEDITION_SPARK_REWARD),
    lastEvent: completedCount > 0 ? `${state.lastEvent} Expedition complete: +${completedCount * WILDS_EXPEDITION_SPARK_REWARD} Fusion Spark${completedCount === 1 ? "" : "s"}.${!state.achievements.includes("first-light") ? " First Light earned! Equip your flashlight in the satchel." : ""}` : state.lastEvent,
    worldMastery: state.worldMastery + completedCount * worldMasteryAward("mission"),
    completed: state.completed || completedCount > 0,
    achievements: completedCount > 0 ? Array.from(new Set([...state.achievements, "first-light"])) : state.achievements
  };
  return {...next,level:projectWildsExplorerProgress(next).level};
}

export function heldCaptureCard(state: PlayState, assetId: string) {
  const encounter = state.encounter;
  if (encounter.phase === "idle" || !encounter.hotspotId || encounter.assetId !== assetId) return null;
  const held = trailCard(state.inventory, assetId);
  return held?.manifest.encounterId === encounter.hotspotId ? held : null;
}

/** Resume a local capture on mount or after a source transition. A stale
 * presentation can never mint a replacement for an absent or transferred card. */
export function advanceWildsCapturePresentation(state: PlayState, kaiUPulse: number): PlayState {
  const encounter = state.encounter;
  if (encounter.phase !== "emerging" && encounter.phase !== "capsule"
    && encounter.phase !== "sealed" && encounter.phase !== "revealed") return state;
  if (encounter.phase === "sealed" || encounter.phase === "revealed") {
    if (!encounter.assetId || !heldCaptureCard(state, encounter.assetId)) {
      return applyWildsInput(state, { type: "dismiss-reveal" });
    }
    if (encounter.phase === "revealed") return state;
  }
  // A replay after a transfer must never issue the same discovery again.
  if (!isCapturableEncounter(encounter) || (encounter.phase === "capsule"
    && state.capturedHotspotIds.includes(encounter.hotspotId)
    && !state.inventory.some(card => card.manifest.encounterId === encounter.hotspotId))) {
    return applyWildsInput(state, { type: "dismiss-reveal" });
  }
  const action = rootWildsInputInKai({ type: "advance-encounter", at: kaiUPulseToISOString(kaiUPulse) }, kaiUPulse);
  const next = applyWildsInput(state, action);
  if (encounter.phase !== "capsule" || next.encounter.phase !== "capsule") return next;
  // Sealing already attempted discovery reconstruction. Retry with its
  // normalized identity once, then leave the unclaimed hotspot playable.
  const retry = applyWildsInput(next, action);
  if (retry.encounter.phase !== "capsule") return retry;
  return { ...applyWildsInput(retry, { type: "dismiss-reveal" }), lastEvent: "The capsule opened. Try this discovery again." };
}

/** Project only active membership. Keep the proofs, discoveries and event history intact. */
export function removeWildzAssetsFromActiveVault(state: PlayState, assetIds: readonly string[]): PlayState {
  const removed = new Set(assetIds);
  if (!removed.size) return state;
  const families = new Set(state.transferredFamilyIds);
  const inventory = state.inventory.filter(card => {
    if (!removed.has(card.id)) return true;
    families.add(card.manifest.familyId);
    return false;
  });
  if (inventory.length === state.inventory.length) return state;
  const replace = removed.has(state.selectedAssetId);
  const leader = replace ? inventory.find(card => {
    if (state.adventureConditions[card.id]?.life === "dead") return false;
    const life = isLivingCardAsset(card) ? currentRevision(card).growth.life : null;
    return !life || (!life.retired && life.vitality > 0);
  }) : null;
  return {
    ...state, inventory: retainAdmittedWildsInventory(inventory), transferredFamilyIds: [...families],
    crewPreferences: state.crewPreferences && {...state.crewPreferences,
      byAssetId: Object.fromEntries(Object.entries(state.crewPreferences.byAssetId).filter(([id]) => !removed.has(id)))},
    pendingSyncAssetIds: state.pendingSyncAssetIds.filter(id => !removed.has(id)),
    selectedAssetId: replace ? leader?.id ?? "" : state.selectedAssetId,
    selectedCardId: replace ? leader?.manifest.familyId ?? "" : state.selectedCardId,
    supportAssetIds: state.supportAssetIds.map(id => id && (removed.has(id) || id === leader?.id) ? null : id) as [string | null, string | null],
    hearttreeSquadAssetIds: state.hearttreeSquadAssetIds.filter(id => !removed.has(id))
  };
}

export function applyWildsInput(state: PlayState, input: WildsInput): PlayState {
  if (input.type === "record-world-activity") return { ...state, actionHistory: appendWildsActivity(state.actionHistory, input.activity) };
  if (input.type === "dream-trial") return reduceWildsInput(state, input);
  const next = reduceWildsInputWithBreaths(state,input);
  const quiet = ["reset", "dismiss-reveal", "finish-transformation", "finish-lineage-reveal", "advance-encounter", "mark-synced", "settle-pending-travel-growth", "energy-tick"];
  if (next === state || quiet.includes(input.type) || !Number.isSafeInteger(input.kaiUPulse)) return next;
  const moving = input.type === "move" || input.type === "move-vector";
  if (moving && next.player.x === state.player.x && next.player.z === state.player.z) return next;
  const previous = state.actionHistory?.at(-1);
  if (moving && previous?.authority === "local" && previous.title === "Travel"
    && input.kaiUPulse! >= previous.uPulse && input.kaiUPulse! - previous.uPulse < 1_000_000) {
    const updated = { ...previous, uPulse: input.kaiUPulse!, detail: `Moved to X ${next.player.x.toFixed(1)} · Z ${next.player.z.toFixed(1)}` };
    if (retainedHistory(state.actionHistory)) return { ...next, actionHistory: appendWildsActivity(state.actionHistory, updated) };
    // Older in-memory saves can carry an unnormalized prefix. Keep every
    // earlier object intact and normalize only the new tail.
    const actionHistory = state.actionHistory.slice();
    actionHistory[actionHistory.length - 1] = normalizeWildsActivityHistory([updated])[0]!;
    return { ...next, actionHistory };
  }
  const entry: WildsActivityEntry = {
    id: `local:${input.kaiUPulse}:${(state.actionHistory ?? []).length}:${input.type}`,
    kind: "activity", title: moving ? "Travel" : input.type.replaceAll("-", " "), detail: moving ? `Moved to X ${next.player.x.toFixed(1)} · Z ${next.player.z.toFixed(1)}` : next.lastEvent,
    uPulse: input.kaiUPulse!, authority: "local"
  };
  return { ...next, actionHistory: appendWildsActivity(state.actionHistory, entry) };
}

// An unavailable reader may not freeze the controls. Preserve collision,
// capability checks and effort at the held body state. Do not manufacture
// a travel timestamp, claim rest, queue growth or replay motion on recovery.
export function traverseWithoutKai(state: PlayState,
  input: Extract<WildsInput, { type: "move" | "move-vector" | "climb-ledge" | "site-portal" }>) {
  if (!isWildsTraversal(input)) return state;
  return reduceWildsInputWithBreaths(state, { ...input, kaiUPulse: undefined }, true);
}

function reduceWildsInputWithBreaths(state:PlayState,input:WildsInput, physicalOnly = false):PlayState{
  if(input.type==='gather-food'||input.type==='eat-food')return reduceWildsNourishmentInput(state,input);
  if(input.type==='hunt-animal'||input.type==='capture-livestock'||input.type==='collect-livestock')return reduceWildsLivestockInput(state,input);
  if(!['move','move-vector','climb-ledge','rest','train','capture','battle-action','use-field-ability','record-steward-work','energy-tick','wake','sleep'].includes(input.type))return reduceWildsInput(state,input);
  if(input.type==='reset')return reduceWildsInput(state,input);
  if(input.energyActivity&&!['active','swim','flight','glide'].includes(input.energyActivity))return state;
  const inCombat=Boolean(state.battle&&!['captured','fled','defeated'].includes(state.battle.phase));
  if((input.type==='rest'||input.type==='sleep')&&((input.energyActivity&&input.energyActivity!=='active')||inCombat))return {...state,lastEvent:inCombat?'Finish this encounter before resting.':'Return to solid ground before resting.'};
  const inputKai=input.kaiUPulse??state.playerBreaths?.lastKaiUPulse??0;
  if(!Number.isSafeInteger(inputKai)||inputKai<0)return state;
  if(state.playerBreaths?.clockRooted&&inputKai<state.playerBreaths.lastKaiUPulse){if(input.type==='energy-tick')return state;throw Error('creature_history_kai_regression');}
  const breathState=isPlayerBreaths(state.playerBreaths)?state.playerBreaths:createPlayerBreaths(inputKai,state.energy,input.kaiUPulse!==undefined);
  const actor=input.type==='rest' && input.creationBed
    ? state.playerNourishment?.ownerReceizId??selectedAsset(state)?.manifest.ownerReceizId??state.inventory[0]?.manifest.ownerReceizId
    : undefined;
  const inCreationBed=input.type==='rest'&&Boolean(input.creationBed&&actor&&!inCombat&&canSleepInCreationBed(input.creationBed,state.player,state.siteSpace,actor,inputKai));
  const inBed=inCreationBed||input.type==='rest'&&Boolean(input.bed&&!inCombat&&canSleepInWildsBed(input.bed,state.player,state.siteSpace));
  if(input.type==='rest'&&(input.bed||input.creationBed)&&!inBed)return state;
  // Settle the prior rest interval while its mode and companion source are still current.
  // Waking or exerting work below must not discard recovery between durable actions.
  if (!physicalOnly) state=settlePlayerRestFromBreaths(state,state,inputKai,false);
  const resting=['camp','bed','sleep'].includes(breathState.mode);
  // Ground activity describes the environment, not whether the player moved.
  // Successful bodily effort below wakes rest; a released control must not.
  const activityMode=input.energyActivity&&!(resting&&input.energyActivity==='active')?input.energyActivity:breathState.mode;
  let breaths=advancePlayerBreaths(breathState,inputKai,input.type==='sleep'?'sleep':input.type==='rest'?(inBed?'bed':'camp'):input.type==='wake'?'active':activityMode,input.kaiUPulse!==undefined||breathState.clockRooted);
  // Creature actions use their own condition; the explorer records only directing effort.
  let cost=input.type==='train'?3:input.type==='use-field-ability'?.15*(input.abilityIndex+1):input.type==='battle-action'?(input.action.type==='ability'?.25:0):input.type==='capture'?1:input.type==='record-steward-work'?.15:0;
  if(input.type==='train'&&playerBreathEnergy(breaths)<20)return {...state,playerBreaths:breaths,energy:playerBreathEnergy(breaths),lastEvent:'Your body needs rest before training. You can still explore and direct your creatures.'};
  if(input.type==='move-vector'&&input.mode==='run'&&playerBreathEnergy(breaths)<20)input={...input,mode:'walk'};
  const base=state.energy===playerBreathEnergy(breaths)?state:{...state,energy:playerBreathEnergy(breaths)};
  const reduced=input.type==='rest'?{...state,activeAction:'explore' as const,combo:0,playerBedRest:inCreationBed&&input.creationBed?{componentId:input.creationBed.structureId,componentHead:input.creationBed.head,spaceId:state.siteSpace.spaceId,instanceId:input.creationBed.instanceId,nodeId:input.creationBed.nodeId}:inBed&&input.type==='rest'&&input.bed?{componentId:input.bed.component.componentId,componentHead:input.bed.head,spaceId:state.siteSpace.spaceId}:undefined,lastEvent:inBed?'Sleeping in bed. Strain eases and sleep restores your body with Kai time.':'Resting at camp. Strain eases; bed sleep restores deeper fatigue.'}:input.type==='sleep'?{...state,activeAction:'explore' as const,combo:0,playerBedRest:undefined,lastEvent:'Sleeping here. Your body and companion recover with Kai time; a bed offers deeper rest.'}:input.type==='wake'?{...state,playerBedRest:undefined,lastEvent:'Awake and ready to explore.'}:input.type==='energy-tick'?state:physicalOnly && (input.type==='move'||input.type==='move-vector')
    ? reduceWildsMovement(base,input,false) : reduceWildsInput(base,input);
  if(reduced===base&&input.type!=='energy-tick')return state;
  if(input.type==='train'&&reduced.cardXp===state.cardXp&&reduced.inventory===state.inventory)cost=0;
  if(input.type==='capture'&&reduced.inventory===state.inventory)cost=0;
  if(input.type==='battle-action'&&input.action.type==='field'&&reduced.battle!==state.battle)
    cost=.25*Math.max(0,(reduced.battle?.field?.actors[0].attacks??0)-(state.battle?.field?.actors[0].attacks??0));
  if(input.type==='battle-action'&&reduced.battle===state.battle)cost=0;
  if(input.type==='use-field-ability'&&reduced.inventory===state.inventory&&reduced.companionProgress===state.companionProgress)cost=0;
  if((input.type==='move'||input.type==='move-vector')&&reduced!==base){const distance=worldDistance(state.player,reduced.player),rise=Math.max(0,reduced.siteSpace.position.y-state.siteSpace.position.y);cost=distance*(input.type==='move-vector'&&input.mode==='run'?.09:.03)+rise*.2;}
  else if(input.type==='climb-ledge'&&reduced!==base)cost=.12+Math.max(0,reduced.siteSpace.position.y-state.siteSpace.position.y)*.2;
  else if(reduced===base||reduced===state||input.type==='rest'||input.type==='sleep'||input.type==='energy-tick')cost=0;
  breaths=recordPlayerExertion(breaths,cost,!['use-field-ability','record-steward-work','battle-action'].includes(input.type));
  if(reduced===state&&state.playerBreaths===breaths)return state;
  const result = {...reduced,playerBedRest:breaths.mode==='bed'?reduced.playerBedRest:undefined,playerBreaths:breaths,energy:playerBreathEnergy(breaths)};
  if (physicalOnly) return breaths.mode === 'active' ? {...result, playerRestRecovery:undefined} : result;
  return settlePlayerRestFromBreaths(state,result,inputKai,input.type==='rest'||input.type==='sleep');
}

function reduceWildsNourishmentInput(state: PlayState, input: Extract<WildsInput, { type: 'gather-food' | 'eat-food' }>): PlayState {
  const owner = state.playerNourishment?.ownerReceizId ?? selectedAsset(state)?.manifest.ownerReceizId ?? state.inventory[0]?.manifest.ownerReceizId;
  if (!owner || owner.length > 512 || owner.trim() !== owner || owner !== input.ownerReceizId || !Number.isSafeInteger(input.kaiUPulse) || input.kaiUPulse < 0
    || (state.playerBreaths?.clockRooted && input.kaiUPulse < state.playerBreaths.lastKaiUPulse)) return state;
  const source = state.playerNourishment ?? createWildsNourishmentState(owner);
  const breathSource = isPlayerBreaths(state.playerBreaths) ? state.playerBreaths : createPlayerBreaths(input.kaiUPulse, state.energy);
  const advanced = advancePlayerBreaths(breathSource, input.kaiUPulse);
  const consequence = input.type === 'gather-food'
    ? gatherWildsNourishment({ state: source, ownerReceizId: owner, sourceId: input.sourceId, expectedSourceHead: input.expectedSourceHead,
      kaiUPulse: input.kaiUPulse, spaceId: state.siteSpace.spaceId,
      player: { ...state.player, y: input.verticalWorldY ?? state.siteSpace.position.y } })
    : consumeWildsNourishment({ state: source, ownerReceizId: owner, itemId: input.itemId, kaiUPulse: input.kaiUPulse, reserveMicroBreaths: advanced.reserveMicroBreaths, fuelMicroBreathLimit: input.fuelMicroBreathLimit });
  // A rejected or replayed food action is entirely inert, including its body checkpoint.
  if (!consequence.ok) return state;
  const settled = settlePlayerRestFromBreaths(state, state, input.kaiUPulse, false);
  const breaths = 'fuelBreaths' in consequence
    ? recoverPlayerBreaths(advanced, consequence.fuelBreaths)
    : recordPlayerExertion(advanced, .15);
  const next = { ...settled, playerNourishment: consequence.state, playerBreaths: breaths, energy: playerBreathEnergy(breaths),
    playerBedRest: breaths.mode === 'bed' ? settled.playerBedRest : undefined,
    lastEvent: input.type === 'gather-food' ? `${consequence.plant.label} gathered. One finite harvest is stored in your food pack.`
      : `${consequence.plant.label} eaten. Its fuel replenishes your body; sleep still restores fatigue.` };
  return settlePlayerRestFromBreaths(settled, next, input.kaiUPulse, false);
}

function reduceWildsLivestockInput(state: PlayState, input: Extract<WildsInput, { type: 'hunt-animal' | 'capture-livestock' | 'collect-livestock' }>): PlayState {
  const owner = state.playerLivestock?.ownerReceizId ?? state.playerNourishment?.ownerReceizId ?? selectedAsset(state)?.manifest.ownerReceizId ?? state.inventory[0]?.manifest.ownerReceizId;
  if (!owner || owner.length > 512 || owner.trim() !== owner || owner !== input.ownerReceizId || !Number.isSafeInteger(input.kaiUPulse) || input.kaiUPulse < 0
    || (state.playerBreaths?.clockRooted && input.kaiUPulse < state.playerBreaths.lastKaiUPulse)) return state;
  const livestock = state.playerLivestock ?? createWildsLivestockState(owner);
  const player = { x: state.player.x, z: state.player.z, y: 'verticalWorldY' in input ? input.verticalWorldY ?? state.siteSpace.position.y : state.siteSpace.position.y };
  const common = { state: livestock, ownerReceizId: owner, animalId: input.animalId, kaiUPulse: input.kaiUPulse, player, spaceId: state.siteSpace.spaceId };
  let huntingAsset: PortableCardAsset | undefined;
  const consequence = input.type === 'collect-livestock'
    ? collectWildsLivestock({ ...common, world: input.husbandryWorld })
    : input.type === 'capture-livestock'
      ? captureWildsLivestock({ ...common, expectedAnimalHead: input.expectedAnimalHead, shelterId: input.shelterId, world: input.husbandryWorld })
      : (() => {
        const hunter = input.hunter;
        if (hunter.kind === 'tool') return input.toolWorld ? huntWildsAnimal({ ...common, expectedAnimalHead: input.expectedAnimalHead, hunter: { kind: 'tool', world: input.toolWorld } }) : null;
        huntingAsset = state.inventory.find(asset => asset.id === hunter.assetId);
        if (!huntingAsset || !isPlayableAsset(state, huntingAsset.id)) return null;
        return huntWildsAnimal({ ...common, expectedAnimalHead: input.expectedAnimalHead, hunter: { kind: 'creature', asset: huntingAsset,
          abilityIndex: hunter.abilityIndex, condition: projectWildsRestedCompanionCondition(state, input.kaiUPulse, huntingAsset.id) } });
      })();
  if (!consequence?.ok) return state;
  const nourishment = state.playerNourishment ?? createWildsNourishmentState(owner);
  const food = consequence.foodReceipt ? creditWildsAnimalFood(nourishment, consequence.foodReceipt) : null;
  if (food && !food.ok) return state;
  let settled = settlePlayerRestFromBreaths(state, state, input.kaiUPulse, false);
  if (huntingAsset && input.type === 'hunt-animal' && input.hunter.kind === 'creature') {
    const condition = settled.adventureConditions[huntingAsset.id] ?? emptyAdventureCondition(huntingAsset.id);
    const nextCondition = applyWildsCompanionWork(condition);
    settled = { ...settled, adventureConditions: { ...settled.adventureConditions, [huntingAsset.id]: nextCondition },
      hearttreeConditions: { ...settled.hearttreeConditions, [huntingAsset.id]: adventureConditionToHearttree(nextCondition) } };
  }
  const breathSource = isPlayerBreaths(state.playerBreaths) ? state.playerBreaths : createPlayerBreaths(input.kaiUPulse, state.energy);
  const breaths = recordPlayerExertion(advancePlayerBreaths(breathSource, input.kaiUPulse), input.type === 'hunt-animal' ? .6 : .2);
  const next = { ...settled, playerLivestock: consequence.state, playerNourishment: food?.ok ? food.state : nourishment,
    playerBreaths: breaths, energy: playerBreathEnergy(breaths), playerBedRest: breaths.mode === 'bed' ? settled.playerBedRest : undefined,
    lastEvent: input.type === 'hunt-animal' ? `${consequence.animal.label} hunted. This individual is depleted and its meat is stored.`
      : input.type === 'capture-livestock' ? `${consequence.animal.label} led into your functional farm. Kai time now governs its produce.`
        : `${consequence.animal.label} produce collected. One finite yield is stored.` };
  return settlePlayerRestFromBreaths(settled, next, input.kaiUPulse, false);
}

function companionRestUnits(settledKaiUPulse: number, bed: boolean, kaiUPulse: number) {
  return Math.max(0, Math.floor((kaiUPulse - settledKaiUPulse) / ((bed ? 40 : 64) * 1_000_000)));
}
/** Read-only readiness projection. Inspecting controls never heals or publishes a card. */
export function projectWildsRestedCompanionCondition(state: PlayState, kaiUPulse: number, assetId: string) {
  const condition = state.adventureConditions[assetId], marker = state.playerRestRecovery;
  if (!condition || !marker || marker.assetId !== assetId || selectedAsset(state)?.id !== assetId
    || !['camp','bed','sleep'].includes(state.playerBreaths?.mode ?? '') || !Number.isSafeInteger(kaiUPulse)
    || kaiUPulse < (state.playerBreaths?.lastKaiUPulse ?? 0)) return condition;
  const amount = Math.min(100, companionRestUnits(marker.settledKaiUPulse, marker.bed, kaiUPulse));
  return amount > 0 ? { ...condition, fatigue: Math.max(0, condition.fatigue - amount) } : condition;
}

/** One shared elapsed-breath recovery; rest taps never issue creature history by themselves. */
function settlePlayerRestFromBreaths(before:PlayState,next:PlayState,kaiUPulse:number,entering:boolean):PlayState{
 const mode=next.playerBreaths?.mode;if(mode!=='camp'&&mode!=='bed'&&mode!=='sleep')return next.playerRestRecovery?{...next,playerRestRecovery:undefined}:next;
 const leader=selectedAsset(next);if(!leader)return next;
 let marker=before.playerRestRecovery;
 if(!marker||marker.assetId!==leader.id||!['camp','bed','sleep'].includes(before.playerBreaths?.mode||'')){return {...next,playerRestRecovery:{assetId:leader.id,settledKaiUPulse:kaiUPulse,bed:mode==='bed'}};}
 const interval=(marker.bed?40:64)*1_000_000;
 const units=companionRestUnits(marker.settledKaiUPulse,marker.bed,kaiUPulse);
 if(units<=0)return entering&&marker.bed!==(mode==='bed')?{...next,playerRestRecovery:{...marker,settledKaiUPulse:kaiUPulse,bed:mode==='bed'}}:next;
 const amount=Math.min(100,units),at=kaiUPulseToISOString(kaiUPulse),healed=healWildBattleCard(leader,amount,at,kaiUPulse),condition=next.adventureConditions[leader.id];
 marker={assetId:leader.id,settledKaiUPulse:marker.settledKaiUPulse+units*interval,bed:mode==='bed'};
 const recoveredCondition=condition?{...condition,fatigue:Math.max(0,condition.fatigue-amount)}:null;
 return {...next,playerRestRecovery:marker,inventory:healed!==leader?admitLocallySealedWildsInventory(next.inventory.map(asset=>asset.id===leader.id?healed:asset)):next.inventory,livingProgress:healed!==leader&&isLivingCardAsset(healed)?{...next.livingProgress,[leader.id]:currentCreatureHistoryProjection(healed).growth}:next.livingProgress,pendingSyncAssetIds:healed!==leader?[...new Set([...next.pendingSyncAssetIds,leader.id])]:next.pendingSyncAssetIds,adventureConditions:recoveredCondition?{...next.adventureConditions,[leader.id]:recoveredCondition}:next.adventureConditions,hearttreeConditions:recoveredCondition?{...next.hearttreeConditions,[leader.id]:adventureConditionToHearttree(recoveredCondition)}:next.hearttreeConditions};
}

function reduceWildsInput(state: PlayState, input: WildsInput): PlayState {
  if (input.kaiUPulse !== undefined) input = rootWildsInputInKai(input, input.kaiUPulse);
  // First movement after a pointer gesture is synchronous. Keep the large
  // non-travel reducer off that path, including its first-use compilation.
  if (input.type === "move" || input.type === "move-vector") return reduceWildsMovement(state, input);
  return reduceWildsAction(state, input);
}

function reduceWildsAction(state: PlayState, input: Exclude<WildsInput, { type: "move" | "move-vector" }>): PlayState {
  if (input.type === "dream-trial") {
    const asset = state.inventory.find(candidate => candidate.id === input.trial.assetId && isPlayableAsset(state, candidate.id));
    const pulse = input.kaiUPulse;
    if (!asset || state.selectedAssetId !== asset.id || !["bed", "sleep"].includes(state.playerBreaths?.mode ?? "")
      || state.battle || pulse === undefined || !verifyWildsDreamTrial(input.trial, input.taps, pulse)
      || pulse < (state.playerBreaths?.lastKaiUPulse ?? 0)
      || state.actionHistory?.some(entry => entry.id === input.trial.id)) return state;
    const trained = reduceWildsInput(state, rootWildsInputInKai({type: "train", assetId: asset.id, cardId: asset.manifest.familyId}, pulse));
    const [idea,prompt]=dreamIdeas[dreamSeed(input.trial.id)%dreamIdeas.length];
    // Discovery survives a training cooldown. Only the existing training
    // operation can award XP, advance a bond or alter the companion.
    return {...trained, activeAction: "explore", lastEvent: `${idea} · ${trained.lastEvent} Open Mission when you wake.`,
      actionHistory: appendWildsActivity(trained.actionHistory, {id: input.trial.id, kind: "activity", title: "Astral vision",
        detail: `${asset.manifest.name} crossed nine gates. ${idea} · ${prompt}.`, uPulse: pulse, authority: "local"})};
  }
  if (input.type === "reset") {
    const owner = selectedAsset(state)?.manifest.ownerReceizId ?? state.inventory[0]?.manifest.ownerReceizId;
    return owner ? createOwnerBoundInitialPlayState(owner) : initialPlayState;
  }

  if (input.type === "record-steward-work") {
    const asset = trailCard(state.inventory, input.assetId);
    if (!asset || !isPlayableAsset(state, asset.id)) return state;
    const prior = state.adventureConditions[asset.id] ?? emptyAdventureCondition(asset.id);
    const condition = applyWildsCompanionWork(prior);
    return {
      ...state,
      adventureConditions: { ...state.adventureConditions, [asset.id]: condition },
      hearttreeConditions: { ...state.hearttreeConditions, [asset.id]: adventureConditionToHearttree(condition) },
      lastEvent: `${asset.manifest.name} spent 3% work capacity helping the living world.`
    };
  }

  if (input.type === "settle-pending-travel-growth") {
    if (!state.pendingTravelGrowthEvents.length) return state;
    const limit = input.limit === undefined ? state.pendingTravelGrowthEvents.length : Math.max(1, Math.floor(input.limit) || 1);
    return state.pendingTravelGrowthEvents.slice(0, limit).reduce<PlayState>((next, pending) => {
      const asset = next.inventory.find((candidate) => candidate.id === pending.assetId);
      return asset ? applyRecordedGrowth(next, asset, pending.event, 1) : next;
    }, { ...state, pendingTravelGrowthEvents: state.pendingTravelGrowthEvents.slice(limit) });
  }

  if (input.type === "record-creature-observation") {
    const asset = trailCard(state.inventory, input.turn.assetId);
    if (!asset || !isPlayableAsset(state, asset.id)) return state;
    try {
      const living = isLivingCardAsset(asset)
        ? asset
        : admitLegacyCard(asset, input.turn.observedAt);
      const observed = appendLivingCardHistory({
        asset: living,
        event: {
          eventId: `conversation:${input.turn.turnId}`,
          rulesetVersion: "wildz.creature-observer.v1",
          occurredAt: input.turn.observedAt,
          source: {
            mode: "conversation",
            activityId: `creature:${input.turn.turnId}`,
            actorId: input.turn.ownerActorId,
            authority: "local"
          },
          evidence: { sourceEventDigest: input.turn.contextDigest },
          effects: [{ kind: "observer-memory", turn: input.turn }]
        }
      });
      return {
        ...state,
        inventory: admitLocallySealedWildsInventory(state.inventory.map((candidate) => candidate.id === observed.id ? observed : candidate)),
        livingProgress: { ...state.livingProgress, [observed.id]: currentCreatureHistoryProjection(observed).growth },
        pendingSyncAssetIds: Array.from(new Set([...state.pendingSyncAssetIds, observed.id])),
        lastEvent: `${observed.manifest.name} remembered your conversation in its portable proof brain.`
      };
    } catch {
      return { ...state, lastEvent: `${asset.manifest.name}'s observed reply could not be appended to its verified brain.` };
    }
  }

  if (input.type === "care-for-creature") {
    const asset = trailCard(state.inventory, input.assetId);
    if (!asset || !isPlayableAsset(state, asset.id)) return state;
    const requiredBeans = input.action === "feed" ? 3 : input.action === "treat" ? 8 : 0;
    if (!isWildsTrailResourceBalance(state.beans)) return { ...state, lastEvent: "Your trail bean balance could not be read. Reload your saved expedition before spending supplies." };
    if (state.beans < requiredBeans) {
      return { ...state, lastEvent: `Play the world to earn ${requiredBeans - state.beans} more trail bean${requiredBeans - state.beans === 1 ? "" : "s"} for ${asset.manifest.name}.` };
    }
    const result = careForCreature({ asset, ownerReceizId: input.ownerReceizId, action: input.action, at: input.at });
    if (!result.ok) {
      const message = result.code === "care_mandate_inactive"
        ? `Awaken ${asset.manifest.name}'s Life while away before beginning its care cycle.`
        : result.code === "care_creature_dead"
          ? `${asset.manifest.name}'s living journey has ended; its proof memory remains.`
          : `${asset.manifest.name}'s care action was denied. Nothing was spent or appended.`;
      return { ...state, lastEvent: message };
    }
    return {
      ...state,
      beans: state.beans - result.cost,
      inventory: admitLocallySealedWildsInventory(state.inventory.map((candidate) => candidate.id === result.asset.id ? result.asset : candidate)),
      livingProgress: isLivingCardAsset(result.asset)
        ? { ...state.livingProgress, [result.asset.id]: currentCreatureHistoryProjection(result.asset).growth }
        : state.livingProgress,
      pendingSyncAssetIds: Array.from(new Set([...state.pendingSyncAssetIds, result.asset.id])),
      lastEvent: input.action === "feed"
        ? `${result.asset.manifest.name} ate 3 trail beans earned through play.`
        : input.action === "comfort"
          ? `${result.asset.manifest.name} felt your attention and grew calmer.`
          : `${result.asset.manifest.name} received restorative care using 8 trail beans.`
    };
  }

  if (input.type === "settle-creature-care") {
    const asset = trailCard(state.inventory, input.assetId);
    if (!asset || !isPlayableAsset(state, asset.id)) return state;
    const result = settleCreatureCare({ asset, ownerReceizId: input.ownerReceizId, at: input.at });
    if (!result.ok) return state;
    return {
      ...state,
      inventory: admitLocallySealedWildsInventory(state.inventory.map((candidate) => candidate.id === result.asset.id ? result.asset : candidate)),
      adventureConditions: isLivingCardAsset(result.asset)
        ? { ...state.adventureConditions, [result.asset.id]: currentCreatureHistoryProjection(result.asset).condition }
        : state.adventureConditions,
      pendingSyncAssetIds: Array.from(new Set([...state.pendingSyncAssetIds, result.asset.id])),
      lastEvent: `${result.asset.manifest.name}'s active care mandate went unanswered until its wellness reached zero. Its living journey is now permanently remembered.`
    };
  }

  if (input.type === "activate-creature-continuity"
    || input.type === "pause-creature-continuity"
    || input.type === "settle-creature-continuity") {
    const asset = trailCard(state.inventory, input.assetId);
    if (!asset || !isPlayableAsset(state, asset.id)) return state;
    const command = input.type === "activate-creature-continuity"
      ? livingSubjectContinuityV120.activate
      : input.type === "pause-creature-continuity"
        ? livingSubjectContinuityV120.pause
        : livingSubjectContinuityV120.settle;
    const result = command({ asset, ownerReceizId: input.ownerReceizId, at: input.at });
    if (!result.ok) {
      if (result.code === "continuity_no_action_due") return state;
      const message = result.code === "continuity_owner_mismatch"
        ? `${asset.manifest.name}'s roaming mandate belongs to a different Receiz owner and remains inactive.`
        : result.code === "continuity_mandate_missing" || result.code === "continuity_mandate_inactive"
          ? `${asset.manifest.name} is waiting for you. Activate Life while away to allow solo adventures.`
          : `${asset.manifest.name}'s continuity command was denied. Its proof brain was not changed.`;
      return { ...state, lastEvent: message };
    }
    const verb = input.type === "activate-creature-continuity"
      ? "can now live between visits under your bounded roaming mandate"
      : input.type === "pause-creature-continuity"
        ? "will wait for you between visits"
        : `remembered ${result.appended} real ${result.appended === 1 ? "moment" : "moments"} that settled into its proof brain`;
    return {
      ...state,
      inventory: admitLocallySealedWildsInventory(state.inventory.map((candidate) => candidate.id === result.asset.id ? result.asset : candidate)),
      livingProgress: isLivingCardAsset(result.asset)
        ? { ...state.livingProgress, [result.asset.id]: currentCreatureHistoryProjection(result.asset).growth }
        : state.livingProgress,
      pendingSyncAssetIds: Array.from(new Set([...state.pendingSyncAssetIds, result.asset.id])),
      lastEvent: `${result.asset.manifest.name} ${verb}.`
    };
  }

  if (input.type === "use-field-ability") {
    const asset = trailCard(state.inventory, input.assetId);
    if (!asset || !isPlayableAsset(state, asset.id) || !Number.isInteger(input.abilityIndex) || !Number.isFinite(Date.parse(input.usedAt))) return state;
    const form = creatureForm(asset.manifest.formId);
    const ability = form?.abilities[input.abilityIndex];
    if (!ability) return state;
    const familyId = asset.manifest.familyId;
    const abilityEventId = `ability_mastery:${asset.id}:${input.abilityIndex}:${input.usedAt}`;
    if (growthForAsset(state, asset).eventIds.includes(abilityEventId)) return state;
    const current = exactCompanionProgress(state, asset);
    const xpGain = Math.max(1, Math.round(ability.power / 12));
    const totalXp = current.xp + (current.level < 10 ? xpGain : 0);
    const levelGain = Math.floor(totalXp / 100);
    const next = {
      level: Math.min(10, current.level + levelGain),
      xp: totalXp % 100,
      bond: Math.min(100, current.bond + input.abilityIndex + 1)
    };
    const nextState: PlayState = {
      ...state,
      activeAction: "explore",
      companionProgress: { ...state.companionProgress, [familyId]: next },
      energy: state.energy,
      lastEvent: `${asset.manifest.name} used ${ability.name}. ${ability.text}`
    };
    const grown = applyRecordedGrowth(nextState, asset, {
      eventId: abilityEventId,
      kind: "ability_mastery",
      path: "battle",
      amount: 1,
      occurredAt: input.usedAt,
      kaiUPulse: input.kaiUPulse
    });
    if (grown.lastEvent.endsWith("could not be verified.") || (isLivingCardAsset(asset) && grown.inventory === state.inventory)) {
      return { ...state, lastEvent: grown.lastEvent };
    }
    const outcome = { ...grown, lastEvent: nextState.lastEvent };
    return next.level > current.level ? withWorldProgress(advanceLivingMission(outcome, 2)) : outcome;
  }


  if (input.type === "hearttree-select-squad") {
    const assetIds = [...new Set(input.assetIds)];
    if (assetIds.length < 1 || assetIds.length > 3 || assetIds.some((assetId) => !isPlayableAsset(state, assetId))) return state;
    return { ...state, hearttreeSquadAssetIds: assetIds, lastEvent: `${assetIds.length} living card${assetIds.length === 1 ? "" : "s"} ready for the Hearttree.` };
  }

  if (input.type === "hearttree-admit") {
    if (!verifyHearttreeReceipt(input.receipt).ok || state.hearttreeReceipts.some((receipt) => receipt.digest === input.receipt.digest)) return state;
    const conditions = { ...state.adventureConditions };
    let inventory = state.inventory;
    let livingProgress = state.livingProgress;
    let pendingSyncAssetIds = state.pendingSyncAssetIds;
    try {
      for (const [assetId, consequence] of Object.entries(input.receipt.consequences.cards)) {
        const current = conditions[assetId] ?? emptyAdventureCondition(assetId);
        const prior = input.receipt.priorConditions[assetId];
        if (!prior || JSON.stringify(adventureConditionToHearttree(current)) !== JSON.stringify(prior) || !state.inventory.some((asset) => asset.id === assetId)) throw new Error("hearttree_receipt_prior_invalid");
        const applied = hearttreeConditionToAdventure(applyHearttreeConsequences(adventureConditionToHearttree(current), consequence));
        conditions[assetId] = {
          ...current,
          life: applied.life,
          fatigue: applied.fatigue,
          injuries: applied.injuries,
          xp: { ...current.xp, hearttree: applied.xp.hearttree ?? 0 },
          mastery: { ...current.mastery, hearttree: applied.mastery.hearttree ?? 0 },
          upgradeIds: [...new Set([...current.upgradeIds, ...applied.upgradeIds])],
          receiptDigests: [...new Set([...current.receiptDigests, input.receipt.digest])].slice(-512),
          ...(current.life === "alive" && applied.life === "dead" ? {
            retiredAt: input.receipt.createdAt,
            retirementCauseEventId: `hearttree:${input.receipt.definition.id}:${input.receipt.digest}`
          } : {})
        };
        const asset = inventory.find((candidate) => candidate.id === assetId);
        if (current.life === "alive" && applied.life === "dead" && asset && isLivingCardAsset(asset) && !currentRevision(asset).growth.life?.retired) {
          const sealed = sealRetirement(asset, {
            creatureId: asset.id,
            previousRevisionDigest: currentRevision(asset).digest,
            matchReceiptDigest: input.receipt.digest,
            finalVitality: 0,
            teamOutcome: "defeat",
            retiredAt: input.receipt.createdAt,
            cause: "hearttree-mortal-death"
          }, { verified: true, mortalOptIn: input.receipt.definition.mortal });
          inventory = inventory.map((candidate) => candidate.id === assetId ? sealed.card : candidate);
          livingProgress = { ...livingProgress, [assetId]: currentRevision(sealed.card).growth };
          pendingSyncAssetIds = Array.from(new Set([...pendingSyncAssetIds, assetId]));
        }
        const exactCard = inventory.find((candidate) => candidate.id === assetId);
        if (exactCard && isLivingCardAsset(exactCard)) {
          const priorProjection = currentCreatureHistoryProjection(exactCard);
          const condition = conditions[assetId]!;
          const updated = appendLivingCardHistory({
            asset: exactCard,
            event: {
              eventId: `history:hearttree:${input.receipt.digest}:${assetId}`,
              rulesetVersion: "wildz.hearttree.v1",
              occurredAt: input.receipt.createdAt,
              source: {
                mode: "hearttree",
                activityId: input.receipt.definition.id,
                actorId: input.receipt.actorId,
                authority: "local"
              },
              evidence: {
                receiptDigest: input.receipt.digest,
                replayDigest: input.receipt.transcript.digest
              },
              effects: [{
                kind: "legacy-checkpoint",
                projection: {
                  ...priorProjection,
                  condition,
                  mastery: { ...condition.mastery },
                  upgrades: Array.from(new Set([...priorProjection.upgrades, ...condition.upgradeIds]))
                }
              }]
            }
          });
          inventory = inventory.map((candidate) => candidate.id === assetId ? updated : candidate);
          pendingSyncAssetIds = Array.from(new Set([...pendingSyncAssetIds, assetId]));
        }
      }
    } catch {
      return state;
    }
    const hearttreeConditions = Object.fromEntries(Object.entries(conditions).map(([assetId, condition]) => [assetId, adventureConditionToHearttree(condition)]));
    const provisional = { ...state, inventory, livingProgress, pendingSyncAssetIds, adventureConditions: conditions, hearttreeConditions };
    const playable = playableInventory(provisional);
    const selected = isPlayableAsset(provisional, state.selectedAssetId) ? state.selectedAssetId : playable[0]?.id ?? "";
    const squad = state.hearttreeSquadAssetIds.filter((assetId) => isPlayableAsset(provisional, assetId));
    return {
      ...provisional,
      selectedAssetId: selected,
      selectedCardId: playable.find((asset) => asset.id === selected)?.manifest.familyId ?? state.selectedCardId,
      supportAssetIds: normalizeWildsSupportAssetIds(state.supportAssetIds, playable, selected),
      hearttreeSquadAssetIds: squad.length ? squad : playable[0] ? [playable[0].id] : [],
      hearttreeReceipts: [...state.hearttreeReceipts, input.receipt].slice(-512),
      lastEvent: input.receipt.consequences.outcome === "squad-defeated" && input.receipt.definition.mortal
        ? "The Mortal Heart has spoken. Fallen cards remain forever in the memorial inventory."
        : "The Hearttree receipt was verified and its consequences are now permanent."
    };
  }

  if (input.type === "assign-support") {
    const current = [...state.supportAssetIds] as [string | null, string | null];
    if (input.assetId !== null) {
      const asset = trailCard(state.inventory, input.assetId);
      const otherSlot = input.slot === 0 ? 1 : 0;
      if (!asset || !isPlayableCardAsset(asset,state.adventureConditions) || asset.id === state.selectedAssetId || current[otherSlot] === asset.id) {
        return { ...state, lastEvent: "That companion cannot occupy this support slot." };
      }
    }
    current[input.slot] = input.assetId;
    return {
      ...state,
      supportAssetIds: normalizeWildsSupportAssetIds(current, state.inventory, state.selectedAssetId),
      lastEvent: input.assetId ? "Trail Pack support updated." : "Trail Pack support slot cleared."
    };
  }

  if (input.type === "record-civic-event") {
    const projection = projectWildsCivicHistory([...state.civicEvents, input.event].slice(-2_048));
    if (projection.events.length === state.civicEvents.length) return state;
    return {
      ...state,
      civicEvents: projection.events,
      regionalReputation: { ...state.regionalReputation, "wayfinder-hollow": projection.reputation },
      lastEvent: `Wayfinder Hollow remembers this moment. Reputation ${projection.reputation}.`
    };
  }

  if (input.type === "record-ecology-event") {
    const projection = projectWildsEcologyHistory([...state.ecologyEvents, input.event].slice(-2_048));
    if (projection.events.length === state.ecologyEvents.length) return state;
    return {
      ...state,
      ecologyEvents: projection.events,
      ecologyKnowledge: projection.knowledge,
      ecologyMastery: projection.mastery,
      lastEvent: `${input.event.familyId.replaceAll("-", " ")} remembered. Ecology mastery ${projection.mastery[input.event.familyId]}.`
    };
  }

  if (input.type === "record-raid-event") {
    const projection = projectWildsRaidHistory([...state.raidEvents, input.event].slice(-4_096));
    if (projection.events.length === state.raidEvents.length) return state;
    return {
      ...state,
      raidEvents: projection.events,
      bossKnowledge: projection.knowledge,
      bossMastery: projection.mastery,
      raidAchievements: projection.achievements,
      lastEvent: `${input.event.familyId.replaceAll("-", " ")} raid remembered. Mastery ${projection.mastery[input.event.familyId]}.`
    };
  }

  if (input.type === "finish-transformation") return state.transformation ? { ...state, transformation: null } : state;
  if (input.type === "finish-lineage-reveal") return state.lineageReveal ? { ...state, lineageReveal: null } : state;

  if (input.type === "record-growth") {
    const asset = trailCard(state.inventory, input.assetId);
    return asset && isPlayableAsset(state, asset.id)
      ? applyRecordedGrowth(state, asset, { ...input.event, kaiUPulse: input.kaiUPulse ?? input.event.kaiUPulse })
      : state;
  }

  if (input.type === "ascend-card") {
    const asset = trailCard(state.inventory, input.assetId);
    if (!asset || !isPlayableAsset(state, asset.id) || !isLivingCardAsset(asset) || asset.manifest.stage !== 3) return state;
    const progress = growthForAsset(state, asset);
    const readiness = growthReadiness(asset, { progress, catalystIds: state.ascensionCatalysts }, input.at);
    if (!readiness.ready) return { ...state, lastEvent: `${asset.manifest.name} still needs ${readiness.missing.join(", ")}.` };
    const candidate = buildTransformationCandidate(asset, readiness, input.at);
    const kai = input.kaiUPulse === undefined
      ? deriveKaiKlokMoment({ occurredAt: input.at, authority: "local" })
      : deriveKaiKlokMomentFromUPulse({ uPulse: input.kaiUPulse, authority: "local" });
    const prior = currentRevision(asset);
    const nextGrowth: LivingGrowthSnapshot = {
      ...progress,
      consumedAchievementIds: Array.from(new Set([...progress.consumedAchievementIds, candidate.achievementId])),
      recoveryUntil: new Date(Date.parse(input.at) + readiness.requirements.recoveryMs).toISOString()
    };
    const nextGenome = deriveAscensionGenome({
      previous: currentLivingGenome(asset),
      rank: candidate.ascensionRank,
      achievementId: candidate.achievementId,
      questId: candidate.questId,
      kaiPulse: String(kai.uPulse),
      path: strongestGrowthPath(progress)
    });
    let ascended;
    try {
      ascended = appendLivingCardRevision({
        asset, historyKaiUPulse: input.kaiUPulse,
        revision: {
          sealedAt: input.at,
          kaiPulse: String(kai.uPulse),
          reason: { kind: "ascension", label: `Ascension ${candidate.ascensionRank} earned through ${candidate.achievementId.replaceAll("_", " ")}` },
          stage: 3,
          ascensionRank: candidate.ascensionRank,
          formId: asset.manifest.formId,
          growth: nextGrowth,
          qualifyingAchievementIds: [candidate.achievementId],
          consumedCatalystId: candidate.catalystId,
          genomeDelta: nextGenome,
          stats: { ...asset.manifest.stats },
          abilityNames: asset.manifest.abilityNames,
          // Rank already lives in the revision. The birth name remains
          // part of the verified identity through every transformation.
          title: prior.title,
          childEventIds: [...prior.childEventIds]
        }
      });
      if (!verifyAnyWildsCard(ascended).ok) throw new Error("wilds_ascension_invalid");
    } catch {
      return { ...state, lastEvent: "Ascension sealing failed. Nothing was consumed." };
    }
    return awardWorldMastery({
      ...state,
      inventory: admitLocallySealedWildsInventory(state.inventory.map((item) => item.id === ascended.id ? ascended : item)),
      livingProgress: { ...state.livingProgress, [ascended.id]: nextGrowth },
      ascensionCatalysts: state.ascensionCatalysts.filter((id) => id !== candidate.catalystId),
      pendingSyncAssetIds: Array.from(new Set([...state.pendingSyncAssetIds, ascended.id])),
      transformation: { assetId: ascended.id, fromRevision: prior.revision, toRevision: currentRevision(ascended).revision, reason: currentRevision(ascended).reason.label },
      lastEvent: `${asset.manifest.name} reached Ascension ${candidate.ascensionRank}. Its living proof history grew in place.`
    }, "ascension");
  }

  if (input.type === "import-card") {
    const source = input.asset;
    if (!verifyAndAdmitWildsCard(source)) return { ...state, lastEvent: "This card couldn’t be verified. Choose the original card." };
    const asset = isLivingCardAsset(source) ? source : admitLegacyCard(source, source.manifest.capturedAt);
    if (asset !== source && !verifyAndAdmitWildsCard(asset)) return { ...state, lastEvent: "This card couldn’t be verified. Choose the original card." };
    const importedCondition = state.adventureConditions[asset.id]
      ?? currentCreatureHistoryProjection(asset).condition;
    const importedConditions = {
      adventureConditions: { ...state.adventureConditions, [asset.id]: importedCondition },
      hearttreeConditions: {
        ...state.hearttreeConditions,
        [asset.id]: adventureConditionToHearttree(importedCondition)
      }
    };
    const existing = state.inventory.find((candidate) => candidate.id === asset.id);
    if (existing) {
      const canExtend = isLivingCardAsset(asset) && (!isLivingCardAsset(existing) || (
        asset.manifest.revisions.length > existing.manifest.revisions.length
        && existing.manifest.revisions.every((revision, index) => asset.manifest.revisions[index]?.digest === revision.digest)
      ));
      if (canExtend) {
        const progress = currentRevision(asset).growth;
        return withWorldProgress({
          ...state,
          ...importedConditions,
          inventory: retainAdmittedWildsInventory(state.inventory.map((candidate) => candidate.id === asset.id ? asset : candidate)),
          livingProgress: { ...state.livingProgress, [asset.id]: progress },
          pendingSyncAssetIds: Array.from(new Set([...state.pendingSyncAssetIds, asset.id])),
          selectedAssetId: asset.id,
          selectedCardId: asset.manifest.familyId,
          lastEvent: `${asset.manifest.name}'s newer verified proof history merged into your living card.`
        });
      }
      return {
        ...state,
        ...importedConditions,
        inventory: retainAdmittedWildsInventory(state.inventory),
        selectedAssetId: asset.id,
        selectedCardId: asset.manifest.familyId,
        lastEvent: `${asset.manifest.name} is already in your inventory and now leads your active deck.`
      };
    }
    const discoveredCardIds = Array.from(new Set([...state.discoveredCardIds, asset.manifest.familyId]));
    return withWorldProgress({
      ...state,
      ...importedConditions,
      discoveredCardIds,
      inventory: retainAdmittedWildsInventory([...state.inventory, asset]),
      selectedAssetId: asset.id,
      selectedCardId: asset.manifest.familyId,
      lastEvent: `${asset.manifest.name} passed offline verification and joined your playable inventory.`
    });
  }

  if (input.type === "transfer-card-out") {
    const next = removeWildzAssetsFromActiveVault(state, [input.assetId]);
    if (next === state) return state;
    return {
      ...next,
      lastEvent: "A claimed bearer transfer moved that card out of this Vault. Its permanent proof history remains preserved."
    };
  }

  if (input.type === "fuse-cards") {
    const parentA = trailCard(state.inventory, input.parentAId);
    const parentB = trailCard(state.inventory, input.parentBId);
    if (!parentA || !parentB || !isPlayableAsset(state, parentA.id) || !isPlayableAsset(state, parentB.id)) return state;
    const plan = fusionPlan(state, parentA, parentB, Date.parse(input.fusedAt));
    const review = input.review;
    if (!plan.valid || !["balanced","parent_a","parent_b"].includes(input.inheritance)) return state;
    if (review && (review.first !== parentA.proof.digest || review.second !== parentB.proof.digest
      || review.beans !== plan.beans || review.a !== plan.a || review.b !== plan.b || plan.missing > 0)) {
      return {...state, lastEvent:"Your pair or balance changed. Review the new total before continuing."};
    }
    // Only this explicitly reviewed attempt may exchange game resources.
    // Keep both timers and every unit untouched until all three seals succeed.
    const spend = review ? plan.beans : 0;
    const sparks = state.fusionSparks + (spend && plan.spark ? 1 : 0);
    const kai = input.kaiUPulse === undefined
      ? deriveKaiKlokMoment({ occurredAt: input.fusedAt, authority: "local" })
      : deriveKaiKlokMomentFromUPulse({ uPulse: input.kaiUPulse, authority: "local" });
    const heldOwner = state.playerNourishment?.ownerReceizId;
    if (input.ownerReceizId && heldOwner && !sameOwnedWorldActor(heldOwner, input.ownerReceizId)) {
      return { ...state, lastEvent: "Your explorer changed. Review the parents again." };
    }
    const transactionInput = {
      ownerReceizId: input.ownerReceizId ?? heldOwner,
      crewCustody: input.crewCustody,
      parentA,
      parentB,
      inheritance: input.inheritance,
      sparkId: `spark:${input.fusedAt}`,
      kaiPulse: String(kai.uPulse),
      createdAt: input.fusedAt,
      fusionSparks: sparks,
      recovery: spend && (plan.a || plan.b) ? {} : state.fusionCooldowns
    };
    const eligibility = lineageEligibility(transactionInput);
    if (eligibility.reasons.includes("same_owner_required")) {
      return { ...state, lastEvent: "Both parents need to be in your care. No Beans or Sparks were spent." };
    }
    if (!eligibility.ok) return { ...state, lastEvent: eligibility.availableAt ? `A parent is resting until ${eligibility.availableAt}.` : "Earn a Fusion Spark and choose two eligible parents." };
    let transaction;
    try {
      transaction = createLivingChildTransaction(transactionInput);
    } catch {
      return { ...state, lastEvent: "The living lineage seal failed. Both parents and the Spark remain unchanged." };
    }
    if (state.inventory.some((asset) => asset.id === transaction.child.id)) return state;
    const replacements = new Map([[transaction.parentA.id, transaction.parentA], [transaction.parentB.id, transaction.parentB]]);
    return awardWorldMastery({
      ...state,
      achievements: Array.from(new Set([...state.achievements, "first_fusion_child"])),
      discoveredCardIds: Array.from(new Set([...state.discoveredCardIds, transaction.child.manifest.familyId])),
      beans: state.beans - spend,
      fusionSparks: sparks - transaction.sparkConsumed,
      fusionCooldowns: { ...state.fusionCooldowns, [parentA.id]: transaction.recoveryUntil, [parentB.id]: transaction.recoveryUntil },
      inventory: admitLocallySealedWildsInventory([...state.inventory.map((asset) => replacements.get(asset.id) ?? asset), transaction.child]),
      livingProgress: {
        ...state.livingProgress,
        [transaction.parentA.id]: currentCreatureHistoryProjection(transaction.parentA).growth,
        [transaction.parentB.id]: currentCreatureHistoryProjection(transaction.parentB).growth,
        [transaction.child.id]: currentCreatureHistoryProjection(transaction.child).growth
      },
      pendingSyncAssetIds: Array.from(new Set([...state.pendingSyncAssetIds, transaction.parentA.id, transaction.parentB.id, transaction.child.id])),
      selectedAssetId: transaction.child.id,
      selectedCardId: transaction.child.manifest.familyId,
      lineageReveal: { childId: transaction.child.id, parentIds: [parentA.id, parentB.id], eventId: transaction.eventId },
      lastEvent: `${parentA.manifest.name} and ${parentB.manifest.name} created ${transaction.child.manifest.name}. Both parents remain usable.${spend ? ` Spent ${spend} Trail Beans.` : ""}`
    }, "lineage");
  }

  if (input.type === "dismiss-reveal") {
    if (state.encounter.phase === "idle") return state;
    return { ...state, battle: null, encounter: idleEncounterState };
  }

  if (input.type === "start-battle") {
    if (state.encounter.phase !== "battle_intro" || !state.encounter.formId || !state.encounter.hotspotId) return state;
    const wild = creatureForm(state.encounter.formId);
    const playerAsset = selectedAsset(state);
    if (!wild || !playerAsset || !isPlayableAsset(state, playerAsset.id)) return { ...state, encounter: { ...state.encounter, phase: "defeated" }, lastEvent: "No verified playable card was available for battle." };
    const wildName = state.encounter.discoveryIdentity?.name.display ?? wild.name;
    const persistentLife = isLivingCardAsset(playerAsset) ? currentRevision(playerAsset).growth.life : null;
    const battle = startWildBattle({
      encounterSeed: state.encounter.hotspotId,
      player: {
        assetId: playerAsset.id,
        formId: playerAsset.manifest.formId,
        name: playerAsset.manifest.name,
        element: creatureForm(playerAsset.manifest.formId)?.element,
        ...playerAsset.manifest.stats,
        health: persistentLife?.maxVitality ?? playerAsset.manifest.stats.health * 2,
        currentHealth: persistentLife?.vitality
      },
      wild: { formId: wild.id, name: wildName, element: wild.element, ...wild.stats }
    });
    return { ...state, battle, encounter: { ...state.encounter, phase: "player_turn" }, lastEvent: `${wildName} emerged. Weaken it below 30% before capture.` };
  }

  if (input.type === "battle-action") {
    if (!state.battle || (state.encounter.phase !== "player_turn" && state.encounter.phase !== "capture_ready")) return state;
    let action: BattleAction = input.action;
    if (action.type === "switch") {
      const switchAction = action;
      const switching = state.inventory.find((asset) => asset.id === switchAction.player.assetId);
      if (!switching || !isPlayableAsset(state, switching.id)) return state;
      const life = switching && isLivingCardAsset(switching) ? currentRevision(switching).growth.life : null;
      if (life) action = { ...switchAction, player: { ...switchAction.player, health: life.maxVitality, currentHealth: life.vitality } };
    }
    const battle = applyBattleAction(state.battle, action);
    if (battle === state.battle) return state;
    const phase: EncounterState["phase"] = battle.phase === "captured" ? "capsule" : battle.phase === "capture_ready" ? "capture_ready" : battle.phase === "fled" ? "fled" : battle.phase === "defeated" ? "defeated" : "player_turn";
    const last = battle.transcript.at(-1)?.detail ?? "Battle turn resolved.";
    let resolved: PlayState = { ...state, battle, encounter: { ...state.encounter, phase }, lastEvent: battle.phase === "captured" ? "Capture locked. Sealing the portable card now." : last };
    if (battle.phase === "captured" || battle.phase === "fled" || battle.phase === "defeated") {
      const combatAsset = trailCard(state.inventory, battle.player.id);
      if (combatAsset) {
        const settledCard = settleWildBattleCard(combatAsset, battle, input.at ?? state.encounter.searchedAt, input.kaiUPulse);
        resolved = {
          ...resolved,
          inventory: admitLocallySealedWildsInventory(state.inventory.map((asset) => asset.id === settledCard.id ? settledCard : asset)),
          ...(isLivingCardAsset(settledCard) ? {
            livingProgress: { ...resolved.livingProgress, [settledCard.id]: currentCreatureHistoryProjection(settledCard).growth },
            pendingSyncAssetIds: Array.from(new Set([...resolved.pendingSyncAssetIds, settledCard.id]))
          } : {})
        };
        if (!isPlayableAsset(resolved, settledCard.id)) {
          const fallback = playableInventory(resolved)[0];
          resolved = { ...resolved, selectedAssetId: fallback?.id ?? "", selectedCardId: fallback?.manifest.familyId ?? "" };
        }
      }
    }
    if (battle.phase === "captured") return resolved;
    const asset = trailCard(state.inventory, battle.player.id);
    if (!asset) return resolved;
    const wild = state.encounter.formId ? creatureForm(state.encounter.formId) : null;
    const occurredAt = input.at ?? state.encounter.searchedAt;
    const awards = battleGrowthAwards(state.battle, battle, { boss: wild?.rarity === "mythic" || wild?.rarity === "eternal" });
    const progressed = applyRecordedGrowthEvents(resolved, asset, awards.map((award) => ({
      ...award,
      path: "battle" as const,
      occurredAt,
      kaiUPulse: input.kaiUPulse
    })));
    return awards.some((award) => award.kind === "battle_win")
      ? awardWorldMastery(advanceLivingMission({ ...progressed, lastEvent: last }, 3), "battle")
      : { ...progressed, lastEvent: last };
  }

  if (input.type === "search-point") {
    if (!Number.isFinite(input.x) || !Number.isFinite(input.z) || !Number.isFinite(Date.parse(input.searchedAt)) || !input.ownerReceizId.trim()) return state;
    const local = { x: input.x, z: input.z };
    if (distance2d(local, state.player) > 8) return { ...state, lastEvent: "That signal is beyond reach. Move closer before scanning." };
    const point = {
      ...carryWorldPoint(state.player, local),
      ...(Number.isFinite(input.surfaceWorldY) ? { surfaceWorldY: input.surfaceWorldY! } : {})
    };
    const ownerScope = input.ownerReceizId.trim();
    const moment = input.kaiUPulse === undefined
      ? deriveKaiKlokMoment({ occurredAt: input.searchedAt, authority: "world" })
      : deriveKaiKlokMomentFromUPulse({ uPulse: input.kaiUPulse, authority: "world" });
    const leader = selectedAsset(state);
    const admittedCapabilities = leader
      ? projectWildsTraversalCapabilities(leader, state.adventureConditions[leader.id] ?? emptyAdventureCondition(leader.id)).capabilities
      : [];
    const suppliedCapabilities = input.traversalCapabilities ?? admittedCapabilities;
    const searchCapabilities = suppliedCapabilities.filter((capability) => admittedCapabilities.includes(capability));
    const verticalWorldY = Number.isFinite(input.verticalWorldY)
      ? input.verticalWorldY!
      : frameHeight(state.player.x, state.player.z,state.player.origin);
    const verticalMinWorldY = Number.isFinite(input.verticalMinWorldY) ? input.verticalMinWorldY! : verticalWorldY - .65;
    const verticalMaxWorldY = Number.isFinite(input.verticalMaxWorldY) ? input.verticalMaxWorldY! : verticalWorldY + .65;
    const verticalLayer = input.verticalLayer === "air" || input.verticalLayer === "water" ? input.verticalLayer : "ground";
    const spatialResult = searchHiddenHotspots(nearbyHiddenHotspots(point), point, state.capturedHotspotIds, {
      layer: verticalLayer,
      worldY: verticalWorldY,
      interactionBand: {
        minY: Math.min(verticalMinWorldY, verticalMaxWorldY),
        maxY: Math.max(verticalMinWorldY, verticalMaxWorldY)
      },
      capabilities: searchCapabilities
    }, () => !!leader && state.siteSpace.spaceId === "wildz.space.outer.v1"
      && isPlayableAsset(state, leader.id) && knowsHighlandTrails(leader));
    const result = spatialResult.kind === "hit"
      ? { ...spatialResult, hotspot: applyKaiAffinityToHotspot(spatialResult.hotspot, moment, ownerScope) }
      : spatialResult;
    let discoveryIdentity: LivingCreatureIdentityV3 | undefined;
    if (result.kind === "hit") {
      const previousIdentity = state.encounter.phase !== "idle" && state.encounter.ownerReceizId === ownerScope && state.encounter.hotspotId === result.hotspot.id
        ? state.encounter.discoveryIdentity
        : undefined;
      if (previousIdentity) {
        discoveryIdentity = previousIdentity;
      } else {
        const form = creatureForm(result.hotspot.formId);
        if (!form) return { ...state, lastEvent: "The living signal could not stabilize into a known form." };
        try {
          discoveryIdentity = discoverLivingCreature({
            encounterId: result.hotspot.id,
            form,
            discoveredAt: input.searchedAt,
            location: result.hotspot.position,
            ownerScope,
            moment
          }, new Set(state.inventory.map((asset) => asset.manifest.name.toLowerCase())));
        } catch {
          return { ...state, lastEvent: "The living signal could not stabilize into a permanent identity." };
        }
      }
    }
    const baseEncounter = encounterFromSearch(result, point, input.searchedAt, ownerScope, state.encounter, discoveryIdentity);
    const canonicalSiteContext = canonicalEncounterSiteContext(input.siteKey, input.siteSpaceId, baseEncounter.placement);
    const encounter = canonicalSiteContext
      ? { ...baseEncounter, siteContext: canonicalSiteContext }
      : baseEncounter;
    const familiar = result.kind === "captured"
      ? state.inventory.find(asset => asset.manifest.encounterId === result.hotspot.id)?.manifest.name
      : undefined;
    const lastEvent = result.kind === "hit"
      ? discoveryIdentity && highlandHabitat(result.hotspot.position)
        ? `${discoveryIdentity.name.display} heard your steps through the stone. Up here, it can hear other creatures the same way.`
        : `${discoveryIdentity?.name.display ?? "A living signal"} revealed itself beneath the ${result.hotspot.cover}. This is its permanent name.`
      : result.kind === "near_miss"
        ? result.distance > result.hotspot.hintRadius && leader
          ? `${leader.manifest.name} stops to listen. Loose stones are ticking down the slope. Follow the sound.`
          : describeWildsTrail(encounter, leader?.manifest.name, moment.beat)
        : result.kind === "captured"
          ? familiar ? `This is where you met ${familiar}.` : "An old trail. It’s quiet here now."
          : "Signal cold. Try another point and keep moving.";
    const searched = { ...state, activeAction: "explore" as const, encounter, lastEvent, lastSearchPoint: point };
    if (result.kind !== "hit" || !leader) return searched;
    const progressed = applyRecordedGrowth(searched, leader, {
      eventId: `habitat_discovery:${result.hotspot.id}`,
      kind: "habitat_discovery",
      path: "exploration",
      amount: 6,
      occurredAt: input.searchedAt,
      kaiUPulse: input.kaiUPulse
    }, 6);
    return { ...progressed, lastEvent };
  }

  if (input.type === "advance-encounter") {
    if (!Number.isFinite(Date.parse(input.at)) || !isCapturableEncounter(state.encounter)) return state;
    const encounter = state.encounter;
    if (encounter.phase === "emerging") return { ...state, encounter: { ...encounter, phase: "capsule" }, lastEvent: "Capsule locked. Sealing the portable card now." };
    if (encounter.phase === "sealed") return { ...state, encounter: { ...encounter, phase: "revealed" }, lastEvent: "Capture complete. Your verified portable card is ready." };
    if (encounter.phase !== "capsule") return state;

    const existing = state.inventory.find((asset) => asset.manifest.encounterId === encounter.hotspotId);
    if (existing) {
      return {
        ...state,
        capturedHotspotIds: Array.from(new Set([...state.capturedHotspotIds, encounter.hotspotId])),
        encounter: { ...encounter, phase: "sealed", assetId: existing.id },
        lastEvent: `${existing.manifest.name} is already sealed in your inventory.`
      };
    }
    let sealed: PortableCardAsset;
    const restoredIdentity = encounter.discoveryIdentity;
    const restoredForm = restoredIdentity ? discoveredFormForIdentity(restoredIdentity) : undefined;
    const discoveryIdentity = restoredIdentity && restoredForm
      ? restoredIdentity
      : reconstructEncounterDiscoveryIdentity(
          {
            ...encounter,
            location: encounter.placement
              ? readWorldPoint(encounter.placement)!
              : encounter.searchPoint
          },
          new Set(state.inventory.map((asset) => asset.manifest.name.toLowerCase()))
        );
    if (!discoveryIdentity) {
      return { ...state, lastEvent: "Capture remains locked while its permanent identity is recovered." };
    }
    const discoveredForm = restoredForm ?? discoveredFormForIdentity(discoveryIdentity);
    if (!discoveredForm) {
      return { ...state, lastEvent: `Capture remains locked. ${discoveryIdentity.name.display}'s discovered form is still being recovered.` };
    }
    const normalizedEncounter = {
      ...encounter,
      ownerReceizId: discoveryIdentity.discovery.ownerScope,
      familyId: discoveryIdentity.family.id,
      formId: discoveredForm.id,
      discoveryIdentity
    };
    const capturedAt = new Date(Math.max(Date.parse(input.at), Date.parse(discoveryIdentity.discoveredAt))).toISOString();
    try {
      sealed = sealDiscoveredCard({
        identity: discoveryIdentity,
        formId: discoveredForm.id,
        ownerReceizId: discoveryIdentity.discovery.ownerScope,
        capturedAt,
        battleTranscriptDigest: state.battle ? battleTranscriptDigest(state.battle) : undefined
      });
    } catch {
      return {
        ...state,
        encounter: normalizedEncounter,
        lastEvent: `Capture remains locked. ${discoveryIdentity.name.display} is still here while verification completes.`
      };
    }
    if (!verifyPortableCard(sealed).ok) {
      return {
        ...state,
        encounter: normalizedEncounter,
        lastEvent: `Capture remains locked. ${discoveryIdentity.name.display} is still here while verification completes.`
      };
    }
    const nextDiscovered = Array.from(new Set([...state.discoveredCardIds, sealed.manifest.familyId]));
    return withWorldProgress(awardWorldMastery(advanceLivingMission({
      ...state,
      beans: addWildsTrailResourceUnits(state.beans, 6),
      cardXp: state.cardXp + 12,
      capturedHotspotIds: [...state.capturedHotspotIds, encounter.hotspotId],
      combo: state.combo + 1,
      discoveredCardIds: nextDiscovered,
      encounter: { ...normalizedEncounter, phase: "sealed", assetId: sealed.id },
      inventory: admitLocallySealedWildsInventory([...state.inventory, sealed]),
      lastEvent: `${sealed.manifest.name} was captured and sealed as one portable card.`,
      pendingSyncAssetIds: [...state.pendingSyncAssetIds, sealed.id],
      selectedAssetId: sealed.id,
      selectedCardId: sealed.manifest.familyId,
      streak: state.streak + 1
    }, 5), "capture"));
  }

  if (input.type === "mark-synced" || input.type === "mark-listed") {
    if (!Number.isFinite(Date.parse(input.synchronizedAt))) return state;
    const target = trailCard(state.inventory, input.assetId);
    if (!target || !isPlayableAsset(state, target.id) || target.status === "suspended" || target.status === "revoked") return state;
    const nextStatus = input.type === "mark-listed" ? "listed" : "verified";
    return {
      ...state,
      inventory: admitLocallySealedWildsInventory(state.inventory.map((asset) => asset.id === input.assetId
        ? { ...asset, status: nextStatus, synchronizedAt: input.synchronizedAt }
        : asset)),
      pendingSyncAssetIds: state.pendingSyncAssetIds.filter((id) => id !== input.assetId),
      lastEvent: input.type === "mark-listed"
        ? `${target.manifest.name} passed offline verification and is listed on the Exchange.`
        : `${target.manifest.name} synchronized and is Exchange eligible.`
    };
  }

  if (input.type === "evolve") {
    const previous = trailCard(state.inventory, input.assetId);
    if (!previous || !isPlayableAsset(state, previous.id) || previous.manifest.stage >= 3) return state;
    const next = creatureForm(`${previous.manifest.familyId}-${previous.manifest.stage + 1}`);
    const progress = exactCompanionProgress(state, previous);
    if (!next || progress.level < next.evolution.level || progress.bond < next.evolution.bond) {
      return { ...state, lastEvent: `${previous.manifest.name} needs more levels and bond before evolving.` };
    }
    const growth = isLivingCardAsset(previous) ? currentCreatureHistoryProjection(previous).growth : growthForAsset(state,previous);
    const unlocked = isLivingCardAsset(previous) ? evolutionAvailable(previous,next)
      : evolutionWins(previous.id,next,growth.eventIds.length);
    if (!unlocked) {
      return { ...state, lastEvent: `Keep growing together. Each new growth milestone has a ${oddsLabel(next.rarity)} chance to unlock ${next.name}.` };
    }
    let evolved;
    try {
      evolved = evolvePortableCard({ previous, nextFormId: next.id, evolvedAt: input.evolvedAt, kaiUPulse: input.kaiUPulse, growth });
    } catch {
      return { ...state, lastEvent: "Evolution could not be sealed. Your progress is still here. Try again in the Vault." };
    }
    const revision = currentRevision(evolved);
    return {
      ...state,
      transformation: { assetId: evolved.id, fromRevision: revision.revision - 1, toRevision: revision.revision, reason: revision.reason.label },
      inventory: admitLocallySealedWildsInventory(state.inventory.map((asset) => asset.id === evolved.id ? evolved : asset)),
      pendingSyncAssetIds: Array.from(new Set([...state.pendingSyncAssetIds, evolved.id])),
      cardXp: state.cardXp + 25,
      lastEvent: `${previous.manifest.name} evolved into ${next.name}. Its living history was sealed in place.`
    };
  }

  if (input.type === "select-card") {
    if (!state.discoveredCardIds.includes(input.cardId)) return state;
    const asset = [...state.inventory].reverse().find((candidate) => candidate.manifest.familyId === input.cardId && isPlayableAsset(state, candidate.id));
    if (!asset) return state;
    const selectedAssetId = asset?.id ?? state.selectedAssetId;
    return {
      ...state,
      selectedAssetId,
      selectedCardId: input.cardId,
      companionProgress: { ...state.companionProgress, [asset.manifest.familyId]: exactCompanionProgress(state, asset) },
      supportAssetIds: normalizeWildsSupportAssetIds(state.supportAssetIds, state.inventory, selectedAssetId),
      lastEvent: `${cardName(input.cardId)} is now leading your deck.`
    };
  }

  if (input.type === "select-asset") {
    const asset = trailCard(state.inventory, input.assetId);
    if (!asset || !isPlayableAsset(state, asset.id)) return state;
    return {
      ...state,
      selectedAssetId: asset.id,
      selectedCardId: asset.manifest.familyId,
      companionProgress: { ...state.companionProgress, [asset.manifest.familyId]: exactCompanionProgress(state, asset) },
      supportAssetIds: normalizeWildsSupportAssetIds(state.supportAssetIds, state.inventory, asset.id),
      lastEvent: `${asset.manifest.name} is now leading your active deck.`
    };
  }

  if (input.type === "apply-rift-grant") {
    if (!validateRiftGrant(input.grant, { playerId: input.playerId }).ok) return state;
    const player = { ...input.grant.destination };
    return {
      ...state,
      activeAction: "explore",
      partyTravelRevision: nextWildsPartyTravelRevision(state.partyTravelRevision),
      player,
      siteSpace: normalizeWildsSiteSpaceState(undefined, { x: player.x, y: mapHeight(player.x, player.z,player.origin), z: player.z },player.origin),
      explorationAtlas: revealWildsExplorationAt(state.explorationAtlas, player),
      lastEvent: "The light settles. Your companion is beside you."
    };
  }

  if (input.type === "site-portal") {
    const currentSpace = state.siteSpace ?? normalizeWildsSiteSpaceState(undefined, {
      x: state.player.x,
      y: frameHeight(state.player.x, state.player.z,state.player.origin),
      z: state.player.z
    });
    const submergedEntry = input.direction === 'enter' && input.siteRuntime.physical.portals.some(portal => portal.siteKey === input.siteKey && portal.requiresSubmersion);
    if (submergedEntry) {
      const leader = selectedAsset(state);
      if (!Number.isFinite(input.verticalWorldY) || !leader
        || !projectWildsTraversalCapabilities(leader, state.adventureConditions[leader.id] ?? emptyAdventureCondition(leader.id)).capabilities.includes('swim')) return state;
    }
    const nextSpace = input.direction === "enter"
      ? enterWildsSiteRuntime(input.siteRuntime, input.siteKey, {
        x: state.player.x,
        y: submergedEntry ? input.verticalWorldY! : wildsSiteRuntimeGroundY(input.siteRuntime,currentSpace.spaceId,
          state.player.x,state.player.z,frameHeight(state.player.x, state.player.z,state.player.origin)),
        z: state.player.z
      })
      : exitWildsSiteRuntime(input.siteRuntime, currentSpace, input.siteKey)
        ?? forceExitWildsSiteRuntime(input.siteRuntime, currentSpace, input.siteKey);
    if (!nextSpace) return state;
    return arriveThroughCave(state,currentSpace,nextSpace,input.siteKey,input.siteRuntime);
  }

  if (input.type === 'climb-ledge') {
    if (state.battle || state.energy <= 0 || state.playerBreaths?.mode === 'bed' || state.playerBreaths?.mode === 'sleep') return state;
    const space = state.siteSpace;
    const landing = resolveWildsLedgeLanding(input, space.spaceId, { ...state.player, y: space.position.y });
    if (!landing) return state;
    const { position, surfaceId } = landing;
    const discovery = writeWildsSiteRuntimeDiscovery({ siteKey: null }, input.siteRuntime, space.spaceId, position.x, position.y, position.z);
    return { ...state, activeAction: 'explore', player: { ...state.player, x: position.x, z: position.z },
      siteSpace: { ...space, position, surfaceId, flooded: false },
      explorationAtlas: discovery.siteKey ? discoverWildsExplorationSite(state.explorationAtlas, discovery.siteKey) : state.explorationAtlas,
      lastEvent: landing.vault ? 'Vaulted the obstacle.' : input.ledgeId.startsWith('construction-lip:') ? 'Pulled up onto the deck.' : 'Pulled up onto solid rock.' };
  }

  if (input.type === "discover" || input.type === "capture") {
    const nearest = nearestCreature(state);
    if (!nearest || nearest.distance > 1.25) {
      return {
        ...state,
        activeAction: "explore",
        lastEvent: "Move closer to a wild companion before discovering."
      };
    }

    if (state.discoveredCardIds.includes(nearest.card.id)) {
      return {
        ...state,
        activeAction: "explore",
        selectedAssetId: [...state.inventory].reverse().find((asset) => asset.manifest.familyId === nearest.card.id)?.id ?? state.selectedAssetId,
        selectedCardId: nearest.card.id,
        lastEvent: `${nearest.card.name} is already in your deck.`
      };
    }

    const encounterId = input.type === "capture" ? input.encounterId : `legacy-encounter-${nearest.card.id}`;
    const capturedAt = input.type === "capture" ? input.capturedAt : "2026-07-13T12:00:00.000Z";
    const ownerReceizId = input.type === "capture" ? input.ownerReceizId : "wilds.player.receiz.id";
    const existingEncounter = state.inventory.find((asset) => asset.manifest.encounterId === encounterId);
    if (existingEncounter) {
      return {
        ...state,
        selectedAssetId: existingEncounter.id,
        selectedCardId: existingEncounter.manifest.familyId,
        lastEvent: `${existingEncounter.manifest.name} is already sealed in your inventory.`
      };
    }
    let sealed: PortableCardAsset;
    try {
      const form = creatureForm(`${nearest.card.id}-1`);
      if (!form) throw new Error("wilds_capture_form_missing");
      const identity = discoverLivingCreature({
        encounterId,
        form,
        discoveredAt: capturedAt,
        location: { ...state.player },
        ownerScope: ownerReceizId,
        moment: input.kaiUPulse === undefined
          ? deriveKaiKlokMoment({ occurredAt: capturedAt, authority: "world" })
          : deriveKaiKlokMomentFromUPulse({ uPulse: input.kaiUPulse, authority: "world" })
      }, new Set(state.inventory.map((asset) => asset.manifest.name.toLowerCase())));
      sealed = sealDiscoveredCard({
        identity,
        formId: form.id,
        ownerReceizId,
        capturedAt
      });
    } catch {
      return { ...state, lastEvent: "The Receiz Capsule reopened because the local seal could not be verified. Try again." };
    }
    if (!verifyPortableCard(sealed).ok) {
      return { ...state, lastEvent: "The Receiz Capsule reopened because the local seal could not be verified. Try again." };
    }

    const nextDiscovered = [...state.discoveredCardIds, nearest.card.id];
    return withWorldProgress(awardWorldMastery(advanceLivingMission({
      ...state,
      activeAction: "explore",
      beans: addWildsTrailResourceUnits(state.beans, 6),
      cardXp: state.cardXp + 12,
      discoveredCardIds: nextDiscovered,
      inventory: admitLocallySealedWildsInventory([...state.inventory, sealed]),
      lastEvent: `${nearest.card.name} card collected and sealed for offline use. ${nearest.card.businessLogic}.`,
      combo: state.combo + 1,
      pendingSyncAssetIds: [...state.pendingSyncAssetIds, sealed.id],
      selectedAssetId: sealed.id,
      selectedCardId: nearest.card.id,
      streak: state.streak + 1
    }, 5), "capture"));
  }

  if (input.type === "train") {
    // A restored bearer can precede the discovery index. An exact request
    // must never fall through to another member of the same family.
    const exact = input.assetId !== undefined;
    const picked = trailCard(state.inventory, input.assetId ?? state.selectedAssetId);
    const targetCardId = input.cardId ?? (exact ? picked?.manifest.familyId : undefined) ?? state.selectedCardId;
    if (!exact && !state.discoveredCardIds.includes(targetCardId)) return state;
    const eligible = (asset: PortableCardAsset) => asset.manifest.familyId === targetCardId
      && isPlayableCardAsset(asset, state.adventureConditions);
    let targetAsset = picked && eligible(picked) ? picked : undefined;
    if (!exact && !targetAsset) {
      for (let i = state.inventory.length - 1; i >= 0; i--) {
        const candidate = state.inventory[i]!;
        if (eligible(candidate)) { targetAsset = candidate; break; }
      }
    }
    if (!targetAsset) return exact
      ? { ...state, lastEvent: "This card is unavailable for training. Check your leader and its vitality." }
      : state;
    if (state.energy < 20) {
      return { ...state, lastEvent: "Not enough energy to train. Make camp before the next session." };
    }
    // A new discovery can still be a portable capture in this session.
    // Use the same admission as cold reopen before its first bond append.
    const currentProgress = exactCompanionProgress(state, targetAsset);
    const trainedAt = input.at ?? new Date(Date.UTC(2026, 6, 13, 12, currentProgress.bond * 15)).toISOString();
    if (!Number.isFinite(Date.parse(trainedAt))) return state;
    const cooldownUntil = state.bondCooldowns[targetAsset.id];
    if (cooldownUntil && Date.parse(cooldownUntil) > Date.parse(trainedAt)) {
      return { ...state, lastEvent: `${targetAsset.manifest.name} is resting after your last bond moment.` };
    }
    const totalXp = currentProgress.xp + (currentProgress.level < 10 ? 40 : 0);
    const leveledUp = totalXp >= 100 && currentProgress.level < 10;
    const nextProgress = {
      level: Math.min(10, currentProgress.level + (leveledUp ? 1 : 0)),
      xp: currentProgress.level >= 10 ? Math.min(99, totalXp) : totalXp % 100,
      bond: Math.min(1_000_000, currentProgress.bond + 1)
    };

    const trainee = targetAsset.manifest.variant.generatorVersion === 3
      ? migrateWildsInventoryCard(targetAsset) : targetAsset;
    let trained = withWorldProgress({
      ...state,
      inventory: trainee === targetAsset ? state.inventory : admitLocallySealedWildsInventory(
        state.inventory.map(card => card === targetAsset ? trainee : card)),
      activeAction: "train",
      beans: addWildsTrailResourceUnits(state.beans, 4),
      cardXp: state.cardXp + 10,
      challenge: Math.min(100, state.challenge + 4),
      combo: state.combo + 1,
      companionProgress: { ...state.companionProgress, [targetCardId]: nextProgress },
      bondCooldowns: { ...state.bondCooldowns, [targetAsset.id]: new Date(Date.parse(trainedAt) + 10 * 60 * 1000).toISOString() },
      energy: state.energy,
      lastEvent: leveledUp
        ? `${targetAsset.manifest.name} reached Level ${nextProgress.level}. A new mastery tier is active.`
        : currentProgress.level === 10 ? `${targetAsset.manifest.name} trained with you at maximum level.`
        : `${targetAsset.manifest.name} gained 40 XP and strengthened your bond.`,
      selectedAssetId: targetAsset.id,
      selectedCardId: targetCardId,
      streak: state.streak + 1
    });
    if (nextProgress.level > currentProgress.level) {
      trained = awardWorldMastery(advanceLivingMission(trained, 2), "training");
    }
    const progressed = applyRecordedGrowth(trained, trainee, {
      eventId: `bond_moment:${targetAsset.id}:${trainedAt}`,
      kind: "bond_moment",
      path: "bond",
      amount: 1,
      occurredAt: trainedAt,
      kaiUPulse: input.kaiUPulse
    });
    if (isLivingCardAsset(trainee) && progressed.inventory === trained.inventory) {
      return {...state, lastEvent: progressed.lastEvent};
    }
    return { ...progressed, lastEvent: trained.lastEvent };
  }

  // Mission is a navigation/help action. Only completed gameplay outcomes above
  // contribute progress; a command cannot mint currency, XP or accomplishments.
  return withWorldProgress({
    ...state,
    lastEvent: "Earn expedition progress: seal a capture (+5%), win a battle (+3%), or raise a companion level (+2%)."
  });
}

function arriveThroughCave(state:PlayState,currentSpace:PlayState["siteSpace"],nextSpace:PlayState["siteSpace"],
  siteKey:string,runtime:WildsSiteRuntimeProjection):PlayState {
    const visited = discoverWildsExplorationSite(state.explorationAtlas, nextSpace.siteKey ?? currentSpace.siteKey ?? siteKey);
    const entrance = nextSpace.siteKey && runtime.physical.portals.find(p=>p.siteKey===siteKey);
    const chart = entrance ? chartWildsCave(visited,nextSpace.siteKey,entrance.position) : visited;
    return {
      ...state,
      activeAction: "explore",
      partyTravelRevision: nextWildsPartyTravelRevision(state.partyTravelRevision),
      player: { ...state.player, x: nextSpace.position.x, z: nextSpace.position.z },
      siteSpace: nextSpace,
      explorationAtlas: chartWildsCave(chart,nextSpace.siteKey,nextSpace.position),
      lastEvent: nextSpace.siteKey ? "Entered a persistent hidden world site." : "Returned to the living outer world."
    };
}

function reduceWildsMovement(state: PlayState, input: Extract<WildsInput, { type: "move" | "move-vector" }>, recordGrowth = true): PlayState {
  const leader = selectedAsset(state);
  const traversalCapabilities = leader
    ? projectWildsTraversalCapabilities(
      leader,
      state.adventureConditions[leader.id] ?? emptyAdventureCondition(leader.id)
    ).capabilities
    : [];
  const admittedAirborne = input.aerialMode === "flight"
    ? traversalCapabilities.includes("flight")
    : input.aerialMode === "glide"
      ? traversalCapabilities.includes("glide")
      : false;
  const movementCapabilities = traversalCapabilities;
  const bodyHeight = !admittedAirborne && input.crouched ? WILDS_PLAYER_CROUCHED_HEIGHT : WILDS_PLAYER_BODY_HEIGHT;
  const siteBodyHeight = input.crouched === undefined ? undefined : bodyHeight;
  const currentSpace = state.siteSpace ?? normalizeWildsSiteSpaceState(undefined, {
    x: state.player.x,
    y: frameHeight(state.player.x, state.player.z,state.player.origin),
    z: state.player.z
  });
  const additionalSupportAt: WildsAdditionalGroundSupport | undefined = input.creationNavigation && !admittedAirborne
    ? (point, inset, footY) => creationFloorSupportAt(input.creationNavigation!, currentSpace.spaceId, { x: point.x, y: footY, z: point.z }, inset) : undefined;
  const groundElevationAt: WildsGroundElevationAt | undefined = input.siteRuntime && !admittedAirborne && currentSpace.spaceId === "wildz.space.outer.v1"
    ? point => wildsSiteRuntimeGroundY(input.siteRuntime!, currentSpace.spaceId, point.x, point.z, Number.NaN) : undefined;
  const sceneryClearance = input.siteRuntime?.physical.sceneryClearance;
  const movement = currentSpace.spaceId === "wildz.space.outer.v1"
    ? input.type === "move"
      ? movePlayer(state.player, input.direction, movementCapabilities, admittedAirborne ? input.aerialMode : undefined, input.verticalClearance, admittedAirborne ? input.verticalWorldY : currentSpace.position.y, input.structureSupports, input.additionalObstacles, input.kaiUPulse,additionalSupportAt,groundElevationAt,sceneryClearance,bodyHeight,input.faunaObstacles)
      : movePlayerVector(state.player, input.x, input.z, vectorStep(input), movementCapabilities, admittedAirborne ? input.aerialMode : undefined, input.verticalClearance, admittedAirborne ? input.verticalWorldY : currentSpace.position.y, input.structureSupports, input.additionalObstacles, input.kaiUPulse,additionalSupportAt,groundElevationAt,sceneryClearance,bodyHeight,input.faunaObstacles)
    : movePlayerInsideSite(state.player, input);
  const siteMovement = input.siteRuntime ? writeWildsSiteRuntimeMovement(
    input.siteMovementOutput ?? { x: movement.position.x, z: movement.position.z, floorY: movement.elevation, ceilingY: Number.POSITIVE_INFINITY, surfaceId: null, flooded: false, blocked: false, blockedByClimb: false },
    input.siteRuntime,
    currentSpace.spaceId,
    state.player.x,
    currentSpace.position.y,
    state.player.z,
    movement.position.x,
    movement.position.z,
    WILDS_PLAYER_BODY_RADIUS,
    movement.elevation,
    movementCapabilities.includes("climb"),
    admittedAirborne ? input.verticalWorldY : undefined,
    admittedAirborne ? undefined : siteBodyHeight
  ) : null;
  if (siteMovement?.flooded && input.siteRuntime && currentSpace.spaceId === 'wildz.space.outer.v1' && !admittedAirborne && !movementCapabilities.includes('swim')
    && wildsSiteRuntimeRequiresSwimming(input.siteRuntime, currentSpace.spaceId, siteMovement.x, siteMovement.z, siteMovement.floorY)) {
    const lastEvent = 'Deep water ahead. Lead with an aquatic creature to swim.';
    if (!leader || input.kaiUPulse === undefined) return state.lastEvent === lastEvent ? state : { ...state, lastEvent };
    const player = {...state.player};
    noteTrailContact(player, leader.id, "swim", input);
    return {...state, player, lastEvent};
  }
  if (siteMovement && !admittedAirborne && currentSpace.spaceId === "wildz.space.outer.v1") {
    const manualFloor = wildsStructureSupportAt({ x: siteMovement.x, z: siteMovement.z }, input.structureSupports, 0, currentSpace.position.y),createdFloor=additionalSupportAt?.({x:siteMovement.x,z:siteMovement.z},0,currentSpace.position.y);
    const builtFloor=createdFloor&&(!manualFloor||createdFloor.deckY>manualFloor.deckY)?createdFloor:manualFloor;
    if (builtFloor && builtFloor.deckY >= siteMovement.floorY && builtFloor.deckY + bodyHeight <= siteMovement.ceilingY) siteMovement.floorY = builtFloor.deckY;
  }
  const proposedPlayer=siteMovement?{x:siteMovement.x,z:siteMovement.z}:movement.position;
  const proposedY=siteMovement?.floorY??(currentSpace.spaceId==='wildz.space.outer.v1'?movement.elevation:currentSpace.position.y);
  const from = { x: state.player.x, y: currentSpace.position.y, z: state.player.z };
  const to = { x: proposedPlayer.x, y: proposedY, z: proposedPlayer.z };
  let creationMovement = input.creationNavigation
    ? admittedAirborne
      ? resolveCreationFlight(input.creationNavigation, currentSpace.spaceId, { ...from, y: input.verticalWorldY ?? from.y }, { ...to, y: input.verticalWorldY ?? to.y })
      : resolveCreationMovement(input.creationNavigation, currentSpace.spaceId, from, to, WILDS_PLAYER_BODY_RADIUS, bodyHeight)
    : null;
  if(creationMovement&&!admittedAirborne&&Math.hypot(creationMovement.position.x-proposedPlayer.x,creationMovement.position.z-proposedPlayer.z)>.00001){
    // Creation contact may slide sideways after terrain/site collision. The
    // adjusted endpoint must still satisfy both earlier collision domains.
    const point=creationMovement.position;
    let ground=currentSpace.spaceId==='wildz.space.outer.v1'?resolveWildsGroundMovement(point,point,{
      capabilities:movementCapabilities,verticalWorldY:point.y,structureSupports:input.structureSupports,
      additionalObstacles:input.additionalObstacles,faunaObstacles:input.faunaObstacles,additionalSupportAt,groundElevationAt,sceneryClearance,groundBodyHeight:bodyHeight
    }):null;
    let site=input.siteRuntime?writeWildsSiteRuntimeMovement(
      {x:point.x,z:point.z,floorY:point.y,ceilingY:Infinity,surfaceId:null,flooded:false,blocked:false,blockedByClimb:false},
      input.siteRuntime,currentSpace.spaceId,point.x,point.y,point.z,point.x,point.z,WILDS_PLAYER_BODY_RADIUS,ground?.elevation??point.y,movementCapabilities.includes('climb'),undefined,siteBodyHeight
    ):null;
    const floorY=ground||site?Math.max(ground?.elevation??-Infinity,site?.floorY??-Infinity):point.y;
    const settled={...point,y:floorY};
    if(ground&&Math.abs(floorY-point.y)>.00001)ground=resolveWildsGroundMovement(settled,settled,{
      capabilities:movementCapabilities,verticalWorldY:floorY,structureSupports:input.structureSupports,
      additionalObstacles:input.additionalObstacles,faunaObstacles:input.faunaObstacles,additionalSupportAt,groundElevationAt,sceneryClearance,groundBodyHeight:bodyHeight
    });
    if(site&&Math.abs(floorY-point.y)>.00001)site=writeWildsSiteRuntimeMovement(site,input.siteRuntime!,currentSpace.spaceId,point.x,floorY,point.z,point.x,point.z,WILDS_PLAYER_BODY_RADIUS,floorY,movementCapabilities.includes('climb'),undefined,siteBodyHeight);
    const groundClear=!ground||(!ground.traversalBlockedBy&&Math.hypot(ground.position.x-point.x,ground.position.z-point.z)<=.00001);
    const siteClear=!site||(!site.blocked&&Math.hypot(site.x-point.x,site.z-point.z)<=.00001&&floorY+bodyHeight<=site.ceilingY+.00001);
    if(!groundClear||!siteClear||!creationPositionIsClear(input.creationNavigation!,currentSpace.spaceId,settled,WILDS_PLAYER_BODY_RADIUS,bodyHeight))creationMovement={position:{x:state.player.x,y:currentSpace.position.y,z:state.player.z},blocked:true};
    else creationMovement={...creationMovement,position:settled};
  }
  const resolved = creationMovement ? {x:creationMovement.position.x,z:creationMovement.position.z} : proposedPlayer;
  const nextPlayer = currentSpace.spaceId === "wildz.space.outer.v1"
    ? carryWorldPoint(state.player,resolved) : {...state.player,...resolved};
  const movementFloorY=creationMovement?.position.y??proposedY;
  if (leader && !admittedAirborne && currentSpace.spaceId === "wildz.space.outer.v1"
    && Math.abs(resolved.x-state.player.x)+Math.abs(resolved.z-state.player.z)<.001) {
    const missing = movement.traversalBlockedBy;
    if (missing === "swim") noteTrailContact(nextPlayer,leader.id,"swim",input);
    else if (missing === "climb" || siteMovement?.blockedByClimb) noteTrailContact(nextPlayer,leader.id,"climb",input);
    else if (movement.traversalMode === "swim" && (siteMovement?.blocked || movement.blockedBy.length))
      noteTrailContact(nextPlayer,leader.id,"wall",input);
  }
  const previousRegion = regionForPosition(state.player);
  const nextRegion = regionForPosition(nextPlayer);
  let explorationAtlas = currentSpace.spaceId !== "wildz.space.outer.v1" ? chartWildsCave(state.explorationAtlas,currentSpace.siteKey,nextPlayer) : previousRegion.x === nextRegion.x && previousRegion.z === nextRegion.z
    ? state.explorationAtlas
    : revealWildsExplorationAt(state.explorationAtlas, nextPlayer);
  let nearbySite:string|null=null;
  if (input.siteRuntime) {
    const discovery = writeWildsSiteRuntimeDiscovery(input.siteDiscoveryOutput ?? { siteKey: null }, input.siteRuntime, currentSpace.spaceId, resolved.x, movementFloorY, resolved.z);
    nearbySite=discovery.siteKey;
    if (discovery.siteKey) explorationAtlas = discoverWildsExplorationSite(explorationAtlas, discovery.siteKey);
  }
  const nearest = nearestCreature({ player: nextPlayer });
  const nearbyText = movement.traversalBlockedBy === "swim"
    ? "Deep water ahead. Lead with an aquatic creature to swim."
    : movement.traversalBlockedBy === "climb" || siteMovement?.blockedByClimb
      ? "Mountain slope too steep. Lead with a creature built to climb higher."
      : (movement.traversalMode === "flight" || movement.traversalMode === "glide") && leader
        ? `${movement.traversalMode === "flight" ? "Flying" : "Gliding"} with ${leader.manifest.name}.`
        : movement.traversalMode === "swim" && leader
        ? `Swimming with ${leader.manifest.name}.`
        : movement.traversalMode === "climb" && leader
          ? `Climbing with ${leader.manifest.name}.`
          : nearest && nearest.distance <= 1.25
      ? discoveryRangeMessage(nearest.card)
      : "Explore the wilds and look for companion signals.";

  const moved: PlayState = {
    ...state,
    activeAction: "explore",
    energy: state.energy,
    explorationAtlas,
    siteSpace: currentSpace.spaceId === "wildz.space.outer.v1" ? {
      version: "wildz.site-space-state.v1",
      spaceId: "wildz.space.outer.v1",
      siteKey: null,
      surfaceId: siteMovement?.surfaceId ?? null,
      position: { x: nextPlayer.x, y: movementFloorY, z: nextPlayer.z },
      flooded: siteMovement?.flooded ?? false
    } : {
      ...currentSpace,
      surfaceId: siteMovement?.surfaceId ?? currentSpace.surfaceId,
      position: { x: nextPlayer.x, y: movementFloorY, z: nextPlayer.z },
      flooded: siteMovement?.flooded ?? currentSpace.flooded
    },
    lastEvent: nearbyText,
    player: nextPlayer
  };
  if (input.walkThrough && input.siteRuntime && !admittedAirborne && !creationMovement?.blocked &&
      (nearbySite || currentSpace.siteKey) && sameOrigin(state.player.origin,nextPlayer.origin)) {
    const arrival=walkThroughCave(input.siteRuntime,currentSpace,moved.siteSpace,movement.position,nearbySite,
      movementCapabilities.includes("swim"),input.verticalWorldY);
    if (arrival) return arriveThroughCave(moved,currentSpace,arrival,(arrival.siteKey ?? currentSpace.siteKey)!,input.siteRuntime);
  }
  const crossedMilestone = Math.floor(state.player.x / 8) !== Math.floor(resolved.x / 8) || Math.floor(state.player.z / 8) !== Math.floor(resolved.z / 8);
  if (!recordGrowth || !crossedMilestone || !leader) return moved;
  const milestoneId = nextPlayer.origin
    ? (BigInt(nextPlayer.origin.regionX)*3n+BigInt(Math.floor(nextPlayer.x/8))) + ":" +
      (BigInt(nextPlayer.origin.regionZ)*3n+BigInt(Math.floor(nextPlayer.z/8)))
    : `${Math.floor(nextPlayer.x / 8)}:${Math.floor(nextPlayer.z / 8)}`;
  const event: GrowthEvent = {
    eventId: `active_travel:${leader.id}:${milestoneId}`,
    kind: "active_travel",
    path: "bond",
    amount: 1,
    occurredAt: input.kaiUPulse === undefined
      ? new Date(Date.UTC(2026, 6, 13, 12, Math.abs(Math.floor(nextPlayer.x / 8)) % 60, Math.abs(Math.floor(nextPlayer.z / 8)) % 60)).toISOString()
      : kaiUPulseToISOString(input.kaiUPulse),
    kaiUPulse: input.kaiUPulse
  };
  const alreadyRecorded = (isLivingCardAsset(leader) ? hasEarnedGrowthId(leader,event.eventId) : growthForAsset(state, leader).eventIds.includes(event.eventId))
    || state.pendingTravelGrowthEvents.some((pending) => pending.assetId === leader.id && pending.event.eventId === event.eventId);
  const queued = alreadyRecorded ? moved : {
    ...moved,
    // These are unsettled observations. Only the normal checkpoint may
    // consume them, even after a long flight without opening a panel.
    pendingTravelGrowthEvents: [...state.pendingTravelGrowthEvents, { assetId: leader.id, event }]
  };
  return queued;
}

function withWorldProgress(state: PlayState): PlayState {
  const highestLevel = Math.max(1, ...Object.values(state.companionProgress).map((progress) => progress.level));
  const bossUnlocked = state.discoveredCardIds.length >= 3 && highestLevel >= 3;
  const worldRank: PlayState["worldRank"] = bossUnlocked
    ? "Titan challenger"
    : state.discoveredCardIds.length >= 3
      ? "Wilds ranger"
      : state.discoveredCardIds.length >= 2
        ? "Trail keeper"
        : "Grove scout";
  return { ...state, bossUnlocked, worldRank,level:projectWildsExplorerProgress(state).level };
}

function movePlayer(
  player: PlayState["player"],
  direction: MoveDirection,
  capabilities: readonly WildsTraversalCapability[],
  aerialMode?: "glide" | "flight",
  verticalClearance?: number,
  verticalWorldY?: number,
  structureSupports?: readonly WildsStructureSupport[],
  additionalObstacles?: readonly WildsTerrainObstacle[],
  kaiUPulse?: number,
  additionalSupportAt?: WildsAdditionalGroundSupport,
  groundElevationAt?: WildsGroundElevationAt,
  sceneryClearance?: readonly WildsBuildSceneryFootprint[],
  groundBodyHeight?: number,
  faunaObstacles?: readonly WildsTerrainObstacle[]
) {
  const next = { ...player };

  if (direction === "north") next.z -= worldBounds.step;
  if (direction === "south") next.z += worldBounds.step;
  if (direction === "west") next.x -= worldBounds.step;
  if (direction === "east") next.x += worldBounds.step;

  const intended = {
    x: next.x,
    z: next.z
  };
  if (aerialMode && kaiUPulse !== undefined) {
    applyWildsFlightWind(intended, player, writeWildsKaiWeather(createWildsKaiWeatherSample(), kaiUPulse, player.x, player.z));
  }
  return resolveWildsGroundMovement(player, intended, { capabilities, aerialMode, verticalClearance, verticalWorldY, structureSupports, additionalObstacles,additionalSupportAt,groundElevationAt,sceneryClearance,groundBodyHeight,faunaObstacles });
}

// The input dead zone and diagonal clamp operate on the original stick.
// Only the requested distance changes. Collision still determines travel.
function vectorStep(input: Extract<WildsInput, {type: "move-vector"}>) {
  const mode = input.mode === "run" ? "run" : "walk";
  if (input.onFoot && input.padMs !== undefined && !input.crouched) {
    // Both terrain and site solvers apply stick magnitude once below.
    const radius = Math.min(1, Math.hypot(input.x, input.z));
    return radius >= .08 ? padFootDistance(radius, input.padMs, mode) / radius : 0;
  }
  return input.onFoot ? WILDS_FOOT_PACE[mode].step : worldBounds.analogStep * movementScale(mode);
}

function movePlayerVector(
  player: PlayState["player"],
  x: number,
  z: number,
  stepDistance: number,
  capabilities: readonly WildsTraversalCapability[],
  aerialMode?: "glide" | "flight",
  verticalClearance?: number,
  verticalWorldY?: number,
  structureSupports?: readonly WildsStructureSupport[],
  additionalObstacles?: readonly WildsTerrainObstacle[],
  kaiUPulse?: number,
  additionalSupportAt?: WildsAdditionalGroundSupport,
  groundElevationAt?: WildsGroundElevationAt,
  sceneryClearance?: readonly WildsBuildSceneryFootprint[],
  groundBodyHeight?: number,
  faunaObstacles?: readonly WildsTerrainObstacle[]
) {
  const safeX = Number.isFinite(x) ? x : 0;
  const safeZ = Number.isFinite(z) ? z : 0;
  const magnitude = Math.hypot(safeX, safeZ);
  if (magnitude < 0.08) return resolveWildsGroundMovement(player, player, { capabilities, aerialMode, obstacles: [], verticalClearance, verticalWorldY, structureSupports,additionalSupportAt,groundElevationAt });
  const scale = stepDistance / Math.max(1, magnitude);
  const intended = {
    x: player.x + safeX * scale,
    z: player.z + safeZ * scale
  };
  if (aerialMode && kaiUPulse !== undefined) {
    applyWildsFlightWind(intended, player, writeWildsKaiWeather(createWildsKaiWeatherSample(), kaiUPulse, player.x, player.z));
  }
  return resolveWildsGroundMovement(player, intended, { capabilities, aerialMode, verticalClearance, verticalWorldY, structureSupports, additionalObstacles,additionalSupportAt,groundElevationAt,sceneryClearance,groundBodyHeight,faunaObstacles });
}

function movePlayerInsideSite(player: PlayState["player"], input: Extract<WildsInput, { type: "move" | "move-vector" }>) {
  let dx = 0, dz = 0;
  if (input.type === "move") {
    if (input.direction === "north") dz = -worldBounds.step;
    if (input.direction === "south") dz = worldBounds.step;
    if (input.direction === "west") dx = -worldBounds.step;
    if (input.direction === "east") dx = worldBounds.step;
  } else {
    const safeX = Number.isFinite(input.x) ? input.x : 0, safeZ = Number.isFinite(input.z) ? input.z : 0;
    const magnitude = Math.hypot(safeX, safeZ);
    if (magnitude >= .08) { const scale = vectorStep(input) / Math.max(1, magnitude); dx = safeX * scale; dz = safeZ * scale; }
  }
  return {
    position: { x: clamp(player.x + dx, worldBounds.min, worldBounds.max), z: clamp(player.z + dz, worldBounds.min, worldBounds.max) },
    elevation: 0,
    surface: "land" as const,
    speedMultiplier: 1,
    traversalMode: input.aerialMode ?? "walk" as const,
    blockedBy: [] as readonly string[],
    traversalBlockedBy: null
  };
}

function distance2d(a: { x: number; z: number }, b: { x: number; z: number }) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function cardName(cardId: string) {
  return creatureCards.find((card) => card.id === cardId)?.name ?? "Companion";
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

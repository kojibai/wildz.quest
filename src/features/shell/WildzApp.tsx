"use client";

import { WILDZ_WORLD_DRAWN } from "../pwa/pwa-events";
import { watchWildzKai } from "../../lib/receiz/wildz-kai";
import type { Look } from "../wardrobe/styles";
import { useStudioRevision } from "../wardrobe/use-studio-revision";
import { avatarKey, wardrobeHandle, portraitKey } from "../wardrobe/appearance";
import { captureAppearance, clearWardrobeDisplay, recoverPublishedAppearance, readOpeningStyles } from "../wardrobe/custody";

import { recordWildzUploadOwnershipClaims, retainVerifiedWildzUploadOwnershipClaims, verifyWildzPublishedOwnershipClaims } from "../../lib/receiz/wildz-upload-ownership";
import { readWildzOwnerPublishedOwnershipClaims } from "../../lib/receiz/wildz-published-ownership";
import { receizBase64UrlDecode } from "@receiz/sdk";
import { readWildzIdentityForSigning } from "../../lib/receiz/wildz-identity-signing-read";
import { saveWildzRestoredPlayState, withoutTransferredCards } from "../identity/wildz-restore";
import { observeWildsKaiUPulse } from "../play/wilds-kai-runtime";
import {createWildzCreationLibrary} from "@/lib/receiz/wildz-creation-library";
import {featuredChanged,readFeaturedPrints} from "../profile/featured-prints";
import {defaultContinuityDatabase} from "@/lib/receiz/wildz-active-identity";
import { nextWarmupPaint, scheduleAfterPaint, yieldOpeningPaint } from "../play/schedule-after-paint";
import { yieldWildzForeground } from "../../lib/performance/wildz-foreground-yield";
import { readWildzLocalSealerReadiness } from "../../lib/receiz/local-seal/browser";
import { hasLaterWildsPlayerLedger } from "@/features/play/wilds-play-state-source";
import { audioSilenceChanged } from "../play/wildz-soundtrack";
import { isCurrentWildzGameplaySource } from "../identity/wildz-gameplay-source";
import { validateWildsRoamingHandoffCard } from "../../lib/receiz/wilds-roaming-handoff";
import { readWildzArtifactCrewCustody, transferredWildzCrewAssetIds, pruneWildzCrewCustody, mergeWildzCrewCustody, admitWildzUploadClaimCrewCustody, retainWildzCrewCustodyMemory } from "../../lib/receiz/wildz-artifact-codec";
import { retainWildzProfilePage, type WildzProfilePageSeed } from "../profile/profile-page-seed";
import {mayLearnTrailName,readWildzProfileDisplayName,saveWildzProfileDisplayName} from "../profile/profile-display-name";

import { emitWildsPlaytestEvent } from "@/features/play/wilds-playtest-events";
import { WildzMarketSheet } from "@/features/market/WildzMarketSheet";
import type { WildzMarketServiceV128 } from "@/features/market/wildz-market-service-v128";
import {createWildzMarketPublicBrowseService} from "@/features/market/wildz-market-public-browse";
import { createPrewarmedPanel } from "@/features/play/prewarmed-panel";
// React can suspend a movement commit behind stylesheet links added by
// optional panel warmup. Ship their small CSS modules with the shell instead.
import "../play/WildsCrewPanel.module.css";
import "../play/WildsJourneyPanel.module.css";
import "../wardrobe/welcome.module.css";
import { generateIdentityBoundWildzCharacter, type WildzCharacterGenesis } from "@/features/identity/wildz-genesis";
import { applyWildsInput, createOwnerBoundInitialPlayState, initialPlayState, type PlayState } from "@/features/play/game-state";
import { canonicalPortableCardJson, sha256PortableBasis, type PortableCardAsset } from "@/features/play/portable-card";
import {
  createWildsPlayerVault,
  mergeWildsPlayerPlayStates
} from "@/features/play/wilds-player-vault";
import {
  wildzVaultUploadDisposition,
  type WildzCardOnlyConfirmation
} from "@/features/identity/wildz-restore";
import {
  LOCAL_TRANSFER_KEY, locallyTransferredWildzAssetIds,
  recordLocalWildzOwnershipTransfer,
  removeWildzAssetsFromActiveVault
} from "@/features/identity/wildz-ownership-reconciliation";
import {
  defaultWildzProofSourceRepository,
  bootstrapWildzContinuity,
  cleanupWildzPendingVaultRestores,
  reopenWildzContinuityCrewCustody,
  commitWildzArtifactContinuity,
  alignWildzContinuityWithProofSession,
  claimWildzProfileIdentity,
  connectWildzProofSession,
  downloadWildzIdentityOwnedCard,
  prepareWildzBackgroundPlayerVault,
  savePreparedWildzIdentityPlayerVault,
  isWildzIdentityActivationInspection,
  prepareWildzRestore,
  restoreWildzFileForSurface,
  resumePendingWildzVault,
  prepareWildzIdentityOwnedCard,
  savePreparedWildzIdentityOwnedCard,
  matchesPreparedWildzIdentityOwnedCard,
  saveWildzContinuityPlayState,
  type WildzContinuitySnapshot,
  type WildzRestoreIntent,
  type WildzPreparedRestore,
  type WildzUiArtifactRestore
} from "@/lib/receiz/wildz-identity-adapter";
import { shouldClearWildzResumeAfterError } from "@/lib/receiz/wildz-resume-errors";
import { startWildzLiveOwnershipRefresh, WILDZ_OWNERSHIP_REFRESH_EVENT } from "@/features/identity/wildz-live-ownership";
import { sameWildzPlayerCoordinate } from "@/lib/receiz/wildz-player-coordinate";
import {
  admitWildzVaultProofObjects,
  deriveWildzVaultCardAdmission
} from "@/lib/receiz/wildz-vault-card-admission";
import {
  bootstrapWildzSharedWorld,
  wildzProofSessionGeneration,
  wildzRemoteMessengerPrincipal,
  wildzRemoteSessionMatchesIdentity
} from "@/lib/receiz/wildz-session-bridge";
import { publishWildsWorldWithIdentityProof } from "@/lib/receiz/wilds-world-identity-publication";
import {
  createWildzPlayStatePersistenceCoordinator,
  type WildzPlayStatePersistenceCoordinator
} from "@/lib/receiz/wildz-play-state-persistence";
import { createOwnerPublicWildzProfile, safeAvatarImageUrl, sanitizePublicWildzProfile } from "@/features/profile/public-profile";
import {
  fetchPublicWildzProfile,
  publishCurrentWildzProfile,
  wildzProfilePublicationReadiness
} from "@/lib/receiz/wildz-profile-adapter";
import type { WildzOverlay } from "@/features/shell/wildz-overlay";
import { usePublicCardPublisher } from "@/features/play/use-public-card-publisher";
import { startWildzProfilePublication, wildzProfilePublicationDisposition, type ProfilePublicationStatus } from "@/features/profile/background-publication";
import type { ProfilePublicationFailure } from "@/features/profile/publication-failure";
import { createWildzExportCoordinator } from "@/lib/receiz/wildz-export-coordinator";
import { downloadBlob } from "@/features/play/card-export";
import { publishWildzProfileWithIdentityProof } from "@/lib/receiz/wildz-profile-identity-publication";
import { startWildzSessionReconnect } from "@/lib/receiz/wildz-session-reconnect";
import { openWildzArtifactSameOrigin } from "@/lib/receiz/wildz-same-origin-verifier";
import { canRestoreFocus } from "@/features/play/focus-recovery";
import type { WildzPlayerStateRecord } from "@/lib/receiz/wildz-player-state-sync";
import { wildzGameplayBackground } from "@/lib/performance/wildz-gameplay-background";
import { playerStateUpload, submitWildzPlayerState, type WildzPlayerStateReceipt } from "@/lib/performance/wildz-player-state-transport";
import { readWildzPlayerDeliveryHead } from "@/features/identity/wildz-remote-player-admission";
import { wildzPlayerStateSerializer } from "@/lib/performance/wildz-player-state-serializer";
import { wildzJsonSerializer } from "@/lib/performance/wildz-json-serializer";
import { projectWildzContinuityExplorer } from "@/features/play/wildz-explorer-proof";
import type { WildsWorldProjection } from "@/features/play/wilds-world-state";
import {
  clearWildzPendingInventoryCheckpoint,
  writeWildzPendingInventoryCheckpoint
} from "@/features/play/wildz-runtime-checkpoint";
import { createWildzRuntimeCheckpointStore } from '@/features/play/wildz-runtime-checkpoint-store';
import Image from "next/image";
import { startTransition, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import {useRouter} from "next/navigation";

// Keep the campaign in the entry bundle for offline opening. Evaluate its
// module in a separate task while the local database is opening.
const campaign = createPrewarmedPanel(async () => {
  // The material module already imports Three. Start the pixel worker
  // here and give input a turn before Fiber initializes its reconciler.
  let start = performance.now();
  const { prepareWildsPlantTextures } = await import(/* webpackMode: "eager" */ "../play/wilds-natural-material");
  prepareWildsPlantTextures();
  if (performance.now() - start >= 6) {
    await yieldWildzForeground();
    start = performance.now();
  }
  await import(/* webpackMode: "eager" */ "@react-three/fiber");
  // Leave room for the owner read already in flight on an offline reopen.
  if (performance.now() - start >= 6) {
    await yieldOpeningPaint();
    start = performance.now();
  }
  await import(/* webpackMode: "eager" */ "../play/WildsWorldCanvas");
  // The campaign registers several more milliseconds of modules. Keep
  // that optional work out of the same turn as a slow scene import.
  if (performance.now() - start >= 6) await yieldOpeningPaint();
  return (await import(/* webpackMode: "eager" */ "@/features/play/PlayCampaign")).PlayCampaign;
});
const PlayCampaign = campaign.Panel;
// Preloading a module alone still leaves next/dynamic's first Suspense
// transition on the tap. Use the same resolved component for both paths.
const { Panel: WildzProfileSheet, load: loadWildzProfileSheet } = createPrewarmedPanel(
  () => import("@/features/profile/WildzProfileSheet").then(module => module.WildzProfileSheet)
);
const { Panel: WildzVaultSheet, load: loadWildzVaultSheet } = createPrewarmedPanel(
  () => import("@/features/profile/WildzVaultSheet").then(module => module.WildzVaultSheet)
);


type PendingPlayStateSave = {
  snapshot: WildzContinuitySnapshot;
  playState: PlayState;
  previousInventory?: PlayState["inventory"];
  playerContinuity: NonNullable<WildzContinuitySnapshot["playerContinuity"]>;
};

function playerVaultInputFromSnapshot(
  current: WildzContinuitySnapshot,
  playState: PlayState,
  exportedAt = new Date().toISOString()
) {
  const playerContinuity = current.playerContinuity;
  return {
    playerId: current.session.username ?? current.session.actorId,
    exportedAt,
    playState,
    character: current.character,
    settings: playerContinuity?.settings ?? {
      avatarStyle: current.character?.gender ?? null,
      movementMode: "walk",
      audio: {},
      cardOrder: "rarity"
    },
    personalEvents: playerContinuity?.personalEvents ?? [],
    canonicalCursor: playerContinuity?.canonicalCursor ?? { worldId: "wilds:global:v3", revision: 0, eventId: null },
    receipts: playerContinuity?.receipts ?? []
  };
}

function clearWildzAuthQuery() {
  const url = new URL(window.location.href);
  const searchParams = url.searchParams;
  searchParams.delete("wildzResume");
  searchParams.delete("receiz");
  searchParams.delete("receiz_error");
  const next = `${url.pathname}${searchParams.size ? `?${searchParams.toString()}` : ""}${url.hash}`;
  window.history.replaceState(window.history.state, "", next);
}

async function readOpeningLook(snapshot: Parameters<typeof projectWildzContinuityExplorer>[0]) {
  const character=projectWildzContinuityExplorer(snapshot)?.character;
  if(!character)return null;
  const {keyId,username,actorId}=snapshot.session;
  const scope=keyId+"/"+character.digest;
  const [look,image]=await Promise.all([
    readOpeningStyles(scope,wardrobeHandle(username??actorId)),
    defaultContinuityDatabase.read("meta",avatarKey(keyId))
  ]);
  return {scope,look,photo:{keyId,image:image==="" ? "" : safeAvatarImageUrl(image)}};
}

// Renderer and storage progress only change this indicator. Keep those
// updates out of the gameplay root while it is assembling the first scene.
type OpeningIndicator = { stage: (value: number) => void; initialized: (key: string | null) => void };
function OpeningProgress({ ref, worldKey, identityError }: {
  ref: Ref<OpeningIndicator>; worldKey: string | null; identityError: string | null;
}) {
  const [stage, setStage] = useState(0);
  const [initialized, setInitialized] = useState<string | null>(null);
  useImperativeHandle(ref, () => ({ stage: setStage, initialized: setInitialized }), []);
  const openingProgress = worldKey ? initialized === worldKey ? 5 : 4 : stage;
  return <div className="wildz-identity-loading">
    <Image src="/brand/wildz-mark.svg" alt="" width={64} height={64} priority />
    {identityError ? <span role="alert">{identityError}</span> : <div
      className="wildz-opening-progress"
      role="progressbar"
      aria-label="Opening Wildz"
      aria-valuemin={0}
      aria-valuemax={6}
      aria-valuenow={openingProgress}
      aria-valuetext={["Opening local continuity", "Local identity ready", "Owner state ready", "Local snapshot ready", "Gameplay checkpoint ready", "Renderer ready"][openingProgress]}
    >
      <div className="wildz-opening-progress-fill" style={{ transform: `scaleX(${openingProgress / 6})` }} />
      <div className="wildz-opening-progress-scan" aria-hidden="true" />
      <div className="wildz-opening-progress-gates" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((stage) => <i key={stage} data-complete={openingProgress >= stage} />)}
      </div>
    </div>}
  </div>;
}

export function WildzApp({ initialOverlay = null, marketPresentation = "popover", initialMarketAssetId }: { initialMarketAssetId?: string; initialOverlay?: WildzOverlay; marketPresentation?: "popover" | "page" }) {
  const router = useRouter();
  const standaloneMarket = marketPresentation === "page";
  // The game entry starts SDK preparation and the campaign owns reconnects.
  // Direct market loads have neither the game entry nor its display clock.
  useEffect(() => standaloneMarket ? watchWildzKai() : undefined, [standaloneMarket]);
  const [overlay, setOverlay] = useState<WildzOverlay>(initialOverlay);
  const [profileJournal,setProfileJournal]=useState<HTMLDivElement|null>(null);
  const [studioVisible,setStudioVisible]=useState(false);
  const [retainedOwnerProfile, setRetainedOwnerProfile] = useState(false);
  const shellOverlayRef = useRef<HTMLElement | null>(null);
  const shellOverlayOriginRef = useRef<HTMLElement | null>(null);
  const shellFocusFrameRef = useRef<number | null>(null);
  const priorShellOverlayOpenRef = useRef(Boolean(initialOverlay));
  const [identityActivationRevision, setIdentityActivationRevision] = useState(0);
  const [paintedWorldKey, setPaintedWorldKey] = useState<string | null>(null);
  const [continuity, setContinuity] = useState<WildzContinuitySnapshot | null>(null);
  const [marketService, setMarketService] = useState<WildzMarketServiceV128 | null>(null);
  const [studioReturn,setStudioReturn]=useState("");
  const [beanReturn,setBeanReturn]=useState("");
  const [marketCardReturn, setMarketCardReturn] = useState(false);
  const continuityRef = useRef<WildzContinuitySnapshot | null>(null);
  const [publicMarketService] = useState(() => standaloneMarket ? createWildzMarketPublicBrowseService() : null);
  const playerStateSyncTimerRef = useRef<number | null>(null);
  const playerStateSyncRetryAtRef = useRef(0);
  const playerStateSyncInFlightRef = useRef(false);
  const playerStateSyncQueuedRef = useRef<WildzContinuitySnapshot | null>(null);
  const playerStateMutationRef = useRef(0);
  const playerStateSourceTimesRef = useRef(new WeakMap<WildzContinuitySnapshot, { mutation: number; exportedAt: string }>());
  const playerStateSubmittedMutationRef = useRef(0);
  const playStateSaveSchedulerRef = useRef<WildzPlayStatePersistenceCoordinator<PendingPlayStateSave> | null>(null);
  const [runtimeCheckpointStore] = useState(() => createWildzRuntimeCheckpointStore({
    database: defaultContinuityDatabase, getStorage: () => window.localStorage
  }));

  const resetCheckpointAfterRestore = useCallback((snapshot: WildzContinuitySnapshot) => {
    const scope = { keyId: snapshot.session.keyId, actorId: snapshot.session.actorId };
    void runtimeCheckpointStore.clear(scope).then(() => {
      if (snapshot.playState && isCurrentWildzGameplaySource(continuityRef.current, snapshot)) {
        return runtimeCheckpointStore.retainDurableAtlas({
          ...scope, restoreEpoch: snapshot.restoreEpoch, playState: snapshot.playState
        });
      }
    }).catch(() => undefined);
  }, [runtimeCheckpointStore]);

  if (!playStateSaveSchedulerRef.current) {
    playStateSaveSchedulerRef.current = createWildzPlayStatePersistenceCoordinator({
      delayMs: 400,
      stagePendingVault: ({ snapshot, playState, previousInventory }: PendingPlayStateSave) => {
        writeWildzPendingInventoryCheckpoint(window.localStorage, {
          keyId: snapshot.session.keyId,
          actorId: snapshot.session.actorId,
          playState,
          previousInventory
        });
      },
      writeRuntime: async ({ snapshot, playState }: PendingPlayStateSave) => {
        const prepared = runtimeCheckpointStore.prepare({
          restoreEpoch: snapshot.restoreEpoch,
          keyId: snapshot.session.keyId,
          actorId: snapshot.session.actorId,
          playState
        });
        const serialized = await wildzJsonSerializer.serializeCheckpoint(prepared.checkpoint);
        await wildzGameplayBackground.run(async () => {
          const latest = continuityRef.current;
          if (!latest || !isCurrentWildzGameplaySource(latest, snapshot)
            || (latest.playState && hasLaterWildsPlayerLedger(latest.playState, playState))) return;
          await prepared.commit(serialized ?? JSON.stringify(prepared.checkpoint));
        }, { timeoutMs: 1_200 });
      },
      writeVault: async ({ snapshot, playState, playerContinuity }: PendingPlayStateSave) => {
        const saved = await saveWildzContinuityPlayState(
          snapshot,
          playState,
          playerContinuity,
          snapshot.character
        );
        if (saved && isCurrentWildzGameplaySource(continuityRef.current, snapshot)) {
          void runtimeCheckpointStore.retainDurableAtlas({ keyId: snapshot.session.keyId, actorId: snapshot.session.actorId,
            restoreEpoch: snapshot.restoreEpoch, playState: saved }).catch(() => undefined);
          clearWildzPendingInventoryCheckpoint(window.localStorage, {
            keyId: snapshot.session.keyId,
            actorId: snapshot.session.actorId,
            // A later owner ledger may have won the write. Retire only
            // the journal whose exact root the durable reader returned.
            expectedInventory: saved.inventory
          });
        }
      }
    });
  }
  const [character, setCharacter] = useState<WildzCharacterGenesis | null>(null);
  const genesisInFlightRef = useRef<string | null>(null);
  const [identityError, setIdentityError] = useState("");
  const progressRef = useRef<OpeningIndicator>(null);
  const [proofSessionConnected, setProofSessionConnected] = useState(false);
  const [proofSessionGeneration, setProofSessionGeneration] = useState("");
  const [marketMessengerPrincipal,setMarketMessengerPrincipal]=useState<{keyId:string;actorId:string;principal:string}|null>(null);
  const [worldBootstrap, setWorldBootstrap] = useState<{
    projection: WildsWorldProjection;
    mode: "receiz_live" | "kai_live";
  } | null>(null);
  const [remoteProfile, setRemoteProfile] = useState<ReturnType<typeof sanitizePublicWildzProfile> | null>(null);
  const [profileStatus, setProfileStatus] = useState<"idle" | "loading" | "publishing" | "ready" | "unpublished" | "missing" | "error">("idle");
  const [profileEdit, setProfileEdit] = useState<{keyId: string; name: string; avatar: string | null} | null>(null);
  const publishedProfileRef = useRef("");
  const [ownerPublicationStatus, setOwnerPublicationStatus] = useState<ProfilePublicationStatus>("unpublished");
  const [ownerPublicationFailure, setOwnerPublicationFailure] = useState<ProfilePublicationFailure | null>(null);
  const [profileRetryRevision, setProfileRetryRevision] = useState(0);
  const retryProfilePublicationRef = useRef<(() => void) | null>(null);
  const identity = continuity?.session ?? null;
  const worldKey = identity ? `${identity.keyId}:${identity.actorId}:${identityActivationRevision}` : null;
  // Standalone Market recovers the same local account without creating or
  // waiting for a 3D renderer. Its public catalogue can open before recovery.
  const worldPainted = worldKey !== null && (standaloneMarket || paintedWorldKey === worldKey);
  useEffect(() => {
    // Optional surfaces must not compete with identity recovery and the first
    // world draw. Directly opening a surface still loads it immediately.
    if (!worldPainted || standaloneMarket) return;
    let active = true;
    void (async () => {
      for (const load of [cleanupWildzPendingVaultRestores, loadWildzProfileSheet, loadWildzVaultSheet,
        () => import("../../lib/receiz/local-seal/browser").then(runtime => runtime.prewarmWildzLocalSealer())]) {
        await nextWarmupPaint();
        if (!active) return;
        await wildzGameplayBackground.run(async () => {
          if (active) await load();
        }, { timeoutMs: 2_500 }).catch(() => undefined);
        if (!active) return;
      }
    })();
    return () => { active = false; };
  }, [worldPainted, standaloneMarket]);
  const campaignExplorer = useMemo(() => continuity ? projectWildzContinuityExplorer(continuity) : null, [continuity]);
  const campaignCharacter = campaignExplorer?.character ?? null;
  const profilePublicationReadiness = wildzProfilePublicationReadiness({
    hasIdentity: Boolean(identity),
    hasCharacter: Boolean(character ?? campaignCharacter),
    proofSessionConnected,
    localSigningAvailable: identity?.localAuthority === "verified"
  });
  const ownerPlayState = useMemo(
    () => continuity?.playState ?? (identity ? createOwnerBoundInitialPlayState(identity.actorId, identity.createdAt) : initialPlayState),
    [continuity?.playState, identity]
  );
  const readCurrentBodyState = useCallback(() => continuityRef.current?.playState ?? undefined, []);
  const publishableOwnerAssets = ownerPlayState.inventory;
  const ownerUsername = identity?.username ?? identity?.actorId ?? "explorer";
  const wardrobeOwner = wardrobeHandle(ownerUsername);
  const studioRevision = useStudioRevision(identity?.keyId);
  useEffect(()=>clearWardrobeDisplay,[identity?.keyId]);
  const [restoredAvatar,setRestoredAvatar] = useState<{keyId:string;image:string|null}|null>(null);
  const [worn, setWorn] = useState<{scope: string; look: Look} | null>(null);
  const wardrobeScope = identity && campaignCharacter ? identity.keyId + "/" + campaignCharacter.digest : "";
  // A paid preview stays local to the active world. Only retainPurchase can
  // promote it to worn (profile, multiplayer, bonuses and persistence).
  const [studioDelivery,setStudioDelivery]=useState<{scope:string;preview?:Look;message:string}>();
  const delivery=studioDelivery?.scope===wardrobeScope?studioDelivery:undefined;
  const deliveryToken=useRef<object|null>(null);
  useEffect(()=>{
    setStudioDelivery(undefined);
    return ()=>{deliveryToken.current=null;};
  },[wardrobeScope,wardrobeOwner,worldKey]);
  const equipped = wardrobeScope && worn?.scope === wardrobeScope && Object.keys(worn.look).length ? worn.look : undefined;
  const hasLocalLook = worn?.scope===wardrobeScope;
  // Continuity can reproject the same character on every world save.
  // Only a change of identity, genesis or restore epoch restarts recovery.
  const studioCharacter=useRef(campaignCharacter);
  useEffect(()=>{studioCharacter.current=campaignCharacter;},[campaignCharacter]);
  useEffect(()=>{
    const explorer=studioCharacter.current;
    if(!worldPainted || !proofSessionConnected || !explorer || explorer.identityRef!==identity?.keyId)return;
    const controller=new AbortController();
    const {signal}=controller;
    let running=false;
    const recover=()=>{
      if(signal.aborted || running || navigator.onLine===false)return;
      running=true;
      void wildzGameplayBackground.run(async()=>{
        if(signal.aborted)return;
        const {restoreStudio}=await import("../wardrobe/restore-studio");
        if(await restoreStudio(explorer,wardrobeOwner,signal) && !signal.aborted)
          window.dispatchEvent(new Event("wildz:studio:restored:"+identity.keyId));
      }).catch(()=>{ /* Held originals stay available offline. */ }).finally(()=>{running=false;});
    };
    recover();
    window.addEventListener("online",recover);
    return ()=>{controller.abort();window.removeEventListener("online",recover);};
  },[worldPainted,proofSessionConnected,identity?.keyId,campaignCharacter?.digest,wardrobeOwner,continuity?.restoreEpoch]);
  useEffect(()=>{
    const current=continuityRef.current;
    if(!studioRevision || !current || !wardrobeScope)return;
    let active=true;
    void readOpeningLook(current).then(opened=>{
      if(!active || !opened || opened.scope!==wardrobeScope || !isCurrentWildzGameplaySource(continuityRef.current,current))return;
      setRestoredAvatar(opened.photo);
      setWorn(previous=>previous?.scope===wardrobeScope ? {scope:wardrobeScope,look:{...opened.look,...previous.look}} : opened);
    }).catch(()=>{ /* A missing delivery never clears the local appearance. */ });
    return ()=>{active=false;};
  },[studioRevision,wardrobeScope]);
  const hasPortrait = hasLocalLook && "portrait" in worn.look;
  useEffect(() => {
    // Standalone Market also distributes the owner's profile. Read the same
    // selected originals after opening it, without delaying the catalogue.
    if (!wardrobeScope || hasLocalLook) return;
    let active = true;
    void readOpeningStyles(wardrobeScope, wardrobeOwner).then(look => {
      if (active) setWorn(previous => previous?.scope === wardrobeScope ? {scope:wardrobeScope,look:{...look,...previous.look}} : {scope: wardrobeScope, look});
    }).catch(() => { /* Never clear a held look on a read failure. */ });
    return () => { active = false; };
  }, [wardrobeScope, wardrobeOwner, hasLocalLook]);
  useEffect(()=>{
    if(!wardrobeScope || !identity?.keyId || !campaignCharacter || !worldPainted || hasPortrait || standaloneMarket)return;
    let active=true;
    const keyId=identity.keyId;
    void defaultContinuityDatabase.read("meta",portraitKey(wardrobeScope)).then(async saved=>{
      if(!saved||!active)return;
      const {reopenPortrait}=await import("../wardrobe/PhotoFace");
      const portrait=await reopenPortrait(saved,wardrobeOwner,keyId,campaignCharacter);
      if(active && portrait)setWorn(previous=>previous?.scope===wardrobeScope && "portrait" in previous.look ? previous :
        {scope:wardrobeScope,look:{...(previous?.scope===wardrobeScope ? previous.look : {}),portrait}});
    }).catch(()=>{ /* Keep the explorer playable while a membership check is unavailable. */ });
    return ()=>{active=false;};
  },[wardrobeScope,identity?.keyId,wardrobeOwner,campaignCharacter,worldPainted,hasPortrait,standaloneMarket,studioRevision,proofSessionConnected]);
  // Read both saved fields together on the first frame for this identity.
  // A previous explorer's photo must never follow an account switch.
  const ownerKey = identity?.keyId;
  const savedProfile = useMemo(() => {
    if (!ownerKey || typeof window === "undefined") return null;
    if (profileEdit?.keyId === ownerKey) return profileEdit;
    try {
      const storage = window.localStorage;
      const name = readWildzProfileDisplayName(storage, ownerKey);
      return { keyId: ownerKey, name, avatar: storage.getItem(avatarKey(ownerKey)) };
    } catch { return null; }
  }, [ownerKey, profileEdit]);
  const savedProfileName = savedProfile?.name ? savedProfile : null;
  const avatarImageUrl = safeAvatarImageUrl(profileEdit && profileEdit.keyId === ownerKey ? profileEdit.avatar
    : (restoredAvatar?.keyId === ownerKey ? restoredAvatar?.image : null) ?? savedProfile?.avatar);
  const ownerDisplayName=savedProfileName && savedProfileName.keyId === identity?.keyId
    ? savedProfileName.name
    : identity?.displayName;
  const ownerActorId = identity?.actorId;
  const creationLibrary = useMemo(()=>createWildzCreationLibrary({database:defaultContinuityDatabase,sources:defaultWildzProofSourceRepository}),[]);
  const creationAccountLibrary = useMemo(()=>identity?{scope:{keyId:identity.keyId,actorId:ownerUsername},port:creationLibrary}:undefined,[identity,ownerUsername,creationLibrary]);
  const admittedVault = useMemo(() => ownerActorId ? admitWildzVaultProofObjects({
    cards: ownerPlayState.inventory,
    playerHandle: ownerActorId
  }) : null, [ownerActorId, ownerPlayState.inventory]);
  const vaultAdmission = admittedVault?.admission ?? null;
  const admittedProofObjects = admittedVault?.proofObjects;
  // Distribution stays independent of profile/session readiness, after the
  // local world has drawn so its queue does not compete with startup.
  usePublicCardPublisher(publishableOwnerAssets, Boolean(identity) && worldPainted, admittedProofObjects, continuity?.crewCustody, identity?.username ?? identity?.actorId, profileRetryRevision);
  const viewingOwnProfile = !overlay
    || overlay.kind !== "profile"
    || (overlay.mode !== "public" && overlay.username.toLowerCase() === `@${ownerUsername}`.toLowerCase());
  const ownerProfileOpen = overlay?.kind === 'profile' && viewingOwnProfile;
  useEffect(() => { setRetainedOwnerProfile(false);setProfileJournal(null); }, [identity?.keyId]);
  // The tap already retains the sheet. Direct opens (including restore)
  // still need to retain it after the local identity becomes available.
  useEffect(() => {
    if (ownerProfileOpen && !retainedOwnerProfile) setRetainedOwnerProfile(true);
  }, [ownerProfileOpen, retainedOwnerProfile]);
  // Local surfaces always have their complete display data ready. Only the
  // distribution encoding waits for the world draw and background scheduling.
  const [gallery,setGallery]=useState<{owner:string;prints:Awaited<ReturnType<typeof readFeaturedPrints>>}>();
  const galleryOwner=identity?.keyId;
  useEffect(()=>{
    if(!galleryOwner || !worldPainted)return;
    let version=0;
    const load=(event?:Event)=>{
      if(event && (event as CustomEvent).detail!==galleryOwner)return;
      const request=++version;
      void readFeaturedPrints(galleryOwner).then(prints=>{
        if(request===version)setGallery({owner:galleryOwner,prints});
      }).catch(()=>{ /* Never publish a blank replacement on a failed gallery read. */ });
    };
    load();
    window.addEventListener(featuredChanged,load);
    return ()=>{++version;window.removeEventListener(featuredChanged,load);};
  },[galleryOwner,worldPainted]);
  const featuredPrints=gallery && gallery.owner===galleryOwner?gallery.prints:undefined;
  const ownerSourceProfile = useMemo(() => createOwnerPublicWildzProfile({
    featuredPrints,username: ownerUsername,
    displayName: ownerDisplayName ?? undefined,
    avatarImageUrl,
    explorer: campaignCharacter ?? character,
    look: hasLocalLook ? worn.look : undefined,
    assets: ownerPlayState.inventory,
    raidEvents: ownerPlayState.raidEvents,
    hearttreeReceipts: ownerPlayState.hearttreeReceipts
  }), [ownerPlayState.raidEvents, ownerPlayState.hearttreeReceipts, featuredPrints,avatarImageUrl, character, campaignCharacter, hasLocalLook, worn, ownerDisplayName, ownerPlayState.inventory, ownerUsername]);
  const profileOwnerKeyId = identity?.keyId ?? "";
  const [ownerProfileSeed, setOwnerProfileSeed] = useState<WildzProfilePageSeed>();
  const ownerSeedSource = useRef({ profile: ownerSourceProfile, assets: ownerPlayState.inventory });
  ownerSeedSource.current = { profile: ownerSourceProfile, assets: ownerPlayState.inventory };
  const ownerSeedIdentity = `${profileOwnerKeyId}:${ownerUsername}:` + ownerSourceProfile.vault.slice(0, 4).map(card => `${card.id}:${card.proofDigest}`).join("|");
  useEffect(() => {
    if (!worldPainted || !profileOwnerKeyId) return;
    let current = true, dispose: (() => void) | undefined;
    const cancel = scheduleAfterPaint(() => {
      const source = ownerSeedSource.current;
      void import("../market/wildz-market-value-browser-v129").then(async ({ createWildzMarketValueBrowserPortV129 }) => {
        if (!current) return;
        const cards = source.profile.vault.slice(0, 4).flatMap(card => {
          const asset = source.assets.find(asset => asset.id === card.id && asset.proof.digest === card.proofDigest);
          return asset ? [asset] : [];
        });
        const port = createWildzMarketValueBrowserPortV129({ card: id => cards.find(card => card.id === id) ?? null });
        dispose = () => port.dispose?.();
        try {
          const values: Record<string, import("../market/wildz-market-value").WildzMarketValueRead> = {}, artwork: Record<string, string> = {};
          for (const card of cards) {
            if (!current) return;
            const result = await port.read(card.id);
            values[card.id] = result;
            if (result.artworkSvg) artwork[card.id] = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(result.artworkSvg)}`;
          }
          if (current) setOwnerProfileSeed(retainWildzProfilePage({ profile: source.profile, cards, values, artwork }));
        } finally { dispose(); }
      }).catch(() => { /* Existing profile data remains available during preparation. */ });
    });
    return () => { current = false; cancel(); dispose?.(); };
  }, [worldPainted, profileOwnerKeyId, ownerSeedIdentity]);
  const [preparedProfilePublication, setPreparedProfilePublication] = useState<{
    keyId: string;
    key: string;
    profile: typeof ownerSourceProfile;
    assets: typeof ownerPlayState.inventory;
    proofObjects: typeof admittedProofObjects;
    ownershipHistory: readonly unknown[];
  } | null>(null);
  useEffect(() => {
    if (!worldPainted || !profileOwnerKeyId || !featuredPrints) return;
    let active = true;
    void wildzGameplayBackground.run(() => {
      if (!active) return;
      const held = continuityRef.current;
      if (!held || held.session.keyId !== profileOwnerKeyId) return;
      const ownershipHistory = held.playerContinuity?.receipts.flatMap(receipt => receipt.ownershipClaim ? [receipt.ownershipClaim] : []) ?? [];
      setPreparedProfilePublication({
        keyId: profileOwnerKeyId,
        key: `${profileOwnerKeyId}:${JSON.stringify(ownerSourceProfile)}:${canonicalPortableCardJson(ownershipHistory)}`,
        profile: ownerSourceProfile,
        assets: ownerPlayState.inventory,
        proofObjects: admittedProofObjects,
        ownershipHistory
      });
    }).catch(() => undefined);
    return () => { active = false; };
  }, [worldPainted, featuredPrints, profileOwnerKeyId, ownerSourceProfile, ownerPlayState.inventory, admittedProofObjects, continuity?.playerContinuity?.receipts]);
  // Keep the preceding complete snapshot until the next encoding is ready.
  // Equivalent content keeps its key, preserving in-flight sync across saves.
  const profilePublicationRequest = preparedProfilePublication?.keyId === profileOwnerKeyId ? preparedProfilePublication : null;
  const profilePublicationKey = profilePublicationRequest?.key ?? "";
  const profilePublicationRequestRef = useRef<typeof profilePublicationRequest>(null);
  profilePublicationRequestRef.current = profilePublicationRequest;
  const shellOverlayOwner = overlay?.kind === "profile" ? "profile" : overlay?.kind === "market" ? "market" : "none";

  const openShellOverlay = useCallback((next: Exclude<WildzOverlay, null>, fallbackOrigin?: HTMLElement | null) => {
    if (next.kind === "profile" || next.kind === "market") emitWildsPlaytestEvent(next.kind, "start");
    shellOverlayOriginRef.current = fallbackOrigin
      ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    if (next.kind === 'profile' && next.mode !== 'public' && next.username.toLowerCase() === `@${ownerUsername}`.toLowerCase()) setRetainedOwnerProfile(true);
    // Open in the tap handler. The mounted sheet reads its current snapshot
    // and shares the world's background warmup, even on a cold or offline open.
    setOverlay(next);
  }, [ownerUsername]);
  const closeShellOverlay = useCallback(() => {
    if (standaloneMarket) router.push('/');
    else setOverlay(null);
  }, [standaloneMarket,router]);

  useEffect(() => {
    if (overlay?.kind !== "profile" && overlay?.kind !== "market") return;
    const action = overlay.kind;
    let completed = false;
    let timer: number | undefined;
    // A task after rAF gives the committed panel a rendering opportunity before completion.
    // This measures panel presentation, not background publication or data hydration.
    const frame = window.requestAnimationFrame(() => {
      timer = window.setTimeout(() => {
        completed = true;
        emitWildsPlaytestEvent(action, "success");
      }, 0);
    });
    return () => {
      window.cancelAnimationFrame(frame);
      if (timer !== undefined) window.clearTimeout(timer);
      if (!completed) emitWildsPlaytestEvent(action, "failure");
    };
  }, [overlay]);

  useEffect(() => {
    const wasOpen = priorShellOverlayOpenRef.current;
    priorShellOverlayOpenRef.current = Boolean(overlay);
    if (!overlay) {
      if (!wasOpen) return;
      if (shellFocusFrameRef.current !== null) window.cancelAnimationFrame(shellFocusFrameRef.current);
      shellFocusFrameRef.current = window.requestAnimationFrame(() => {
        shellFocusFrameRef.current = null;
        const origin = shellOverlayOriginRef.current;
        if (canRestoreFocus(origin)) origin.focus({preventScroll:true});
      });
      return;
    }

    const focusable = () => Array.from(shellOverlayRef.current?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), select:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
    ) ?? []).filter(canRestoreFocus);
    const focusFirst = () => {
      // Avoid forcing style and layout on every gallery control just to
      // find the header. Full enumeration is only needed for Tab wrapping.
      const first = shellOverlayRef.current?.querySelector<HTMLElement>('button:not([disabled]),[href],input:not([disabled]),select:not([disabled])');
      (first && canRestoreFocus(first) ? first : focusable()[0])?.focus({preventScroll:true});
    };
    if (shellFocusFrameRef.current !== null) window.cancelAnimationFrame(shellFocusFrameRef.current);
    shellFocusFrameRef.current = window.requestAnimationFrame(() => {
      shellFocusFrameRef.current = null;
      focusFirst();
    });
    const containFocus = (event: FocusEvent) => {
      if (event.target instanceof Node && !shellOverlayRef.current?.contains(event.target)) focusFirst();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (shellOverlayRef.current?.querySelector("[data-wardrobe], .wildz-profile-journal[open]")) return;
      if (event.key === "Escape") {
        if (shellOverlayRef.current?.querySelector("[data-profile-card-viewer]")) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        closeShellOverlay();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusable();
      if (!items.length) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (event.shiftKey && (document.activeElement === first || !shellOverlayRef.current?.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !shellOverlayRef.current?.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("focusin", containFocus);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("focusin", containFocus);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [closeShellOverlay, overlay]);

  useEffect(() => () => {
    if (shellFocusFrameRef.current !== null) window.cancelAnimationFrame(shellFocusFrameRef.current);
  }, []);

  const acceptSnapshot = useCallback((snapshot: WildzContinuitySnapshot) => {
    snapshot = { ...snapshot, crewCustody: pruneWildzCrewCustody(snapshot.crewCustody, snapshot.session.actorId, snapshot.playState?.inventory ?? []) };
    const previous = continuityRef.current;
    if (previous && (previous.session.keyId !== snapshot.session.keyId || previous.session.actorId !== snapshot.session.actorId)) {
      runtimeCheckpointStore.release(previous.session);
    }
    continuityRef.current = snapshot;
    setContinuity(snapshot);
    setCharacter(snapshot.character);
    if (!isCurrentWildzGameplaySource(previous, snapshot)) {
      if (previous) wildzPlayerStateSerializer.close();
      playerStateMutationRef.current = 0;
      playerStateSubmittedMutationRef.current = 0;
      playerStateSyncQueuedRef.current = null;
      playerStateSyncRetryAtRef.current = 0;
      if (playerStateSyncTimerRef.current !== null) window.clearTimeout(playerStateSyncTimerRef.current);
      playerStateSyncTimerRef.current = null;
    }
    // A same-player Vault merge keeps its authenticated world session. Only
    // delayed sync saves belong to the old restore.
    const sameMessagingSource=previous?.session.keyId===snapshot.session.keyId
      && previous.session.localAuthority===snapshot.session.localAuthority;
    if (!sameMessagingSource) setMarketMessengerPrincipal(null);
    if (!previous || !sameWildzPlayerCoordinate(previous.session.actorId, snapshot.session.actorId)) {
      setProofSessionConnected(false);
      setProofSessionGeneration("");
      setMarketMessengerPrincipal(null);
    }
  }, [runtimeCheckpointStore]);

  useEffect(() => {
    const snapshot = continuityRef.current;
    if (!worldPainted || !snapshot || snapshot.crewCustody) return;
    let disposed = false;
    void (async () => {
      const cards = snapshot.playState?.inventory ?? [];
      await retainVerifiedWildzUploadOwnershipClaims(defaultContinuityDatabase, snapshot.playerContinuity?.receipts.flatMap(receipt => receipt.ownershipClaim ? [receipt.ownershipClaim] : []) ?? []);
      const claims = await readWildzOwnerPublishedOwnershipClaims(defaultContinuityDatabase, snapshot.session, cards);
      const local = await admitWildzUploadClaimCrewCustody({session: snapshot.session, cards, claims});
      const source = await reopenWildzContinuityCrewCustody(snapshot);
      return mergeWildzCrewCustody(snapshot.session.actorId, [source, local], cards);
    })().then(custody => {
      const current = continuityRef.current;
      if (disposed || !custody || !current || current.session.keyId !== snapshot.session.keyId
        || current.session.actorId !== snapshot.session.actorId || current.restoreEpoch !== snapshot.restoreEpoch) return;
      acceptSnapshot({ ...current, crewCustody: mergeWildzCrewCustody(current.session.actorId, [custody,current.crewCustody], current.playState?.inventory ?? []) });
    }).catch(() => undefined);
    return () => { disposed = true; };
  }, [worldPainted, identity?.keyId, identity?.actorId, continuity?.restoreEpoch, acceptSnapshot]);

  useEffect(() => {
    const scheduler = playStateSaveSchedulerRef.current;
    if (!scheduler) return;
    let exitPreservationStarted = false;
    const flush = () => { void scheduler.flush().catch(() => undefined); };
    const flushLatestRuntimeCheckpoint = (event?: Event) => {
      if (exitPreservationStarted) return;
      exitPreservationStarted = true;
      const current = continuityRef.current;
      if (current?.playState) {
        try {
          void runtimeCheckpointStore.write({
            restoreEpoch: current.restoreEpoch,
            keyId: current.session.keyId,
            actorId: current.session.actorId,
            playState: current.playState
          }, { suspending: event?.type === "pagehide" && (event as PageTransitionEvent).persisted }).catch(() => undefined);
        } catch {
          // The debounced durable path remains queued if browser storage is unavailable.
        }
      }
      flush();
    };
    const flushWhenHidden = () => {
      if (document.visibilityState === "hidden") {
        // File pickers and native save sheets hide the page too. Flush through
        // the background serializer; reserve synchronous checkpoints for exit.
        flush();
      } else {
        // A background/foreground cycle is not a page exit. Permit the next
        // real exit to preserve any gameplay performed after returning.
        exitPreservationStarted = false;
      }
    };
    window.addEventListener("pagehide", flushLatestRuntimeCheckpoint);
    window.addEventListener("wildz:preserve-state", flushLatestRuntimeCheckpoint);
    document.addEventListener("visibilitychange", flushWhenHidden);
    return () => {
      window.removeEventListener("pagehide", flushLatestRuntimeCheckpoint);
      window.removeEventListener("wildz:preserve-state", flushLatestRuntimeCheckpoint);
      document.removeEventListener("visibilitychange", flushWhenHidden);
      flushLatestRuntimeCheckpoint();
    };
  }, [runtimeCheckpointStore]);

  // Rebuilding the inventory for a move or bond can create a new admission
  // object for the same verified membership. Keep the latest inputs without
  // restarting the connection and its backoff on every render. Publication
  // still receives the exact admitted objects above.
  const reconnectInputs = useRef({ identity, vaultAdmission });
  useEffect(() => { reconnectInputs.current = { identity, vaultAdmission }; }, [identity, vaultAdmission]);
  useEffect(() => {
    const { identity, vaultAdmission } = reconnectInputs.current;
    // Local proofs already authorize play. Connected services start only
    // after the world is drawn and stay dormant while the device is offline.
    if (!worldPainted || !identity || !vaultAdmission) return;
    let active = true;
    const reconnect = startWildzSessionReconnect({
      isOnline: () => navigator.onLine !== false,
      connect: () =>
      connectWildzProofSession(identity, { vaultAdmission }).then(async (session) => {
        if (!active || !wildzRemoteSessionMatchesIdentity(identity, session)) {
          if (active) { setProofSessionConnected(false); setProofSessionGeneration(""); }
          return false;
        }
        setProofSessionConnected(true);
        setProofSessionGeneration(wildzProofSessionGeneration(session));
        const principal=wildzRemoteMessengerPrincipal(session);
        setMarketMessengerPrincipal(principal?{keyId:identity.keyId,actorId:identity.actorId,principal}:null);
        if (!standaloneMarket) void bootstrapWildzSharedWorld().then(async (world) => {
          let admitted = world;
          if (world.publication?.required === "identity_proof" && identity.localAuthority === "verified") {
            await publishWildsWorldWithIdentityProof(identity, world.publication.draft);
            admitted = await bootstrapWildzSharedWorld();
          }
          if (active) setWorldBootstrap({ projection: admitted.projection as WildsWorldProjection, mode: admitted.mode });
        }).catch(() => undefined);
        const current = continuityRef.current;
        if (!current
          || current.session.keyId !== identity.keyId
          || current.session.actorId !== identity.actorId) return false;
        const aligned = await alignWildzContinuityWithProofSession(current, session);
        if (!active) return false;
        const stillCurrent = continuityRef.current;
        if (!stillCurrent
          || stillCurrent.session.keyId !== identity.keyId
          || stillCurrent.session.actorId !== identity.actorId) return false;
        if (aligned !== current && stillCurrent.restoreEpoch === current.restoreEpoch) {
          acceptSnapshot({ ...stillCurrent, session: aligned.session });
        }
        setProofSessionConnected(true);
        setProofSessionGeneration(wildzProofSessionGeneration(session));
        return true;
      }).catch(() => {
        if (active) { setProofSessionConnected(false); setProofSessionGeneration(""); }
        return false;
      })
    });
    window.addEventListener("online", reconnect.wake);
    window.addEventListener("offline", reconnect.wake);
    return () => {
      active = false;
      reconnect.stop();
      window.removeEventListener("online", reconnect.wake);
      window.removeEventListener("offline", reconnect.wake);
    };
  }, [worldPainted, acceptSnapshot, worldKey, identity?.localAuthority, vaultAdmission?.root, standaloneMarket]);

  useEffect(() => {
    setOwnerPublicationFailure(null);
    retryProfilePublicationRef.current = null;
    const publicationKey = profilePublicationKey;
    const disposition = wildzProfilePublicationDisposition(publicationKey, publishedProfileRef.current, worldPainted && Boolean(publicationKey) && profilePublicationReadiness === "ready");
    if (disposition !== "publish") {
      setOwnerPublicationStatus(disposition === "confirmed" ? "ready" : "unpublished");
      return;
    }
    const publication = startWildzProfilePublication({
      isOnline: () => navigator.onLine !== false,
      schedule: (task) => wildzGameplayBackground.run(task),
      onStatus: (status) => {
        if (status === "ready") publishedProfileRef.current = publicationKey;
        setOwnerPublicationStatus(status);
        if (status !== "unpublished") setOwnerPublicationFailure(null);
      },
      onFailure: setOwnerPublicationFailure,
      publish: async (signal, progress) => {
        // Each retry sees current proof data without interrupting an equivalent in-flight request.
        const profilePublicationRequest = profilePublicationRequestRef.current;
        if (!profilePublicationRequest || profilePublicationRequest.key !== publicationKey) {
          throw new Error("wildz_profile_publication_superseded");
        }
        const publicationContinuity = continuityRef.current;
        const publicationSession = publicationContinuity?.session;
        if (!publicationSession || publicationSession.keyId !== identity?.keyId) throw new Error("wildz_profile_publication_superseded");
        const publicIds = new Set(profilePublicationRequest.profile.vault.map(entry => entry.id));
        const ownershipClaims = await readWildzOwnerPublishedOwnershipClaims(defaultContinuityDatabase, publicationSession,
          profilePublicationRequest.assets.filter(card => publicIds.has(card.id)), publicationContinuity.crewCustody);
        const ownershipHistory = (await verifyWildzPublishedOwnershipClaims(profilePublicationRequest.ownershipHistory))
          .filter(({claim}) => claim.keyId === publicationSession.keyId && sameWildzPlayerCoordinate(claim.ownerReceizId, publicationSession.actorId));
        signal?.throwIfAborted();
        return publishCurrentWildzProfile(profilePublicationRequest.profile, profilePublicationRequest.assets, globalThis.fetch, {
          ownershipClaims,
          ownershipHistory,
          signal,
          onProgress: progress,
          confirmExisting: true,
          transferredIds: async ids => {
            const {releasedWildzCardIds} = await import("../identity/wildz-transfer-memory");
            return releasedWildzCardIds(defaultContinuityDatabase, publicationSession.actorId, ids);
          },
          recoverAppearance: publicationSession.localAuthority === "verified" ? async existing=>{
            const explorer=projectWildzContinuityExplorer(publicationContinuity)?.character;
            if(!explorer || !isCurrentWildzGameplaySource(continuityRef.current,publicationContinuity))return true;
            const keyId=publicationSession.keyId;
            const result=await recoverPublishedAppearance(keyId+"/"+explorer.digest,publicationSession.username??publicationSession.actorId,
              existing,window.localStorage.getItem(avatarKey(keyId))!==null);
            if(!result)return false;
            if(result.changed)window.dispatchEvent(new Event("wildz:studio:restored:"+keyId));
            return result.changed || result.pending;
          } : undefined,
          confirmMarketCollection: identity?.localAuthority === "verified",
          requireVaultDelivery: identity?.localAuthority === "verified",
          proofObjects: profilePublicationRequest.proofObjects,
          // A connected proof session is not necessarily a delegated registry
          // write token. Publish the complete collection with the active seal,
          // just as world bootstrap signs an identity-proof publication draft.
          // Standalone card indexing must never gate this source projection.
          publishSourceProfile: identity?.localAuthority === "verified"
            ? (profile, assets, signal) => publishWildzProfileWithIdentityProof(profile, { assets, signal, publishMarketCollection: true, ownershipClaims, ownershipHistory, custody: publicationContinuity.crewCustody })
            : undefined,
          prepareBody: async (value) => await wildzJsonSerializer.serialize(value)
            ?? wildzGameplayBackground.run(() => JSON.stringify(value))
        });
      }
    });
    retryProfilePublicationRef.current = publication.wake;
    window.addEventListener("online", publication.wake);
    return () => {
      window.removeEventListener("online", publication.wake);
      publication.stop();
      if (retryProfilePublicationRef.current === publication.wake) retryProfilePublicationRef.current = null;
    };
  }, [worldPainted, profilePublicationReadiness, profilePublicationKey, proofSessionConnected, proofSessionGeneration, identityActivationRevision, profileRetryRevision, identity?.keyId, identity?.localAuthority, identity?.remoteStatus]);

  // The owner's sheet reads ownerSourceProfile directly. Keep its open,
  // close and local updates out of the remote profile request lifecycle.
  const remoteRequest = overlay?.kind === "profile" && !viewingOwnProfile ? overlay : null;
  useEffect(() => {
    if (!remoteRequest) {
      setRemoteProfile(null);
      setProfileStatus("idle");
      return;
    }
    let active = true;
    setRemoteProfile(null);
    setProfileStatus("loading");
    void fetchPublicWildzProfile(remoteRequest.username).then((profile) => {
      if (!active) return;
      setRemoteProfile(profile);
      setProfileStatus(profile ? "ready" : "missing");
    }).catch(() => {
      if (active) setProfileStatus("error");
    });
    return () => { active = false; };
  }, [remoteRequest]);

  useEffect(() => {
    if (!identity) return;
    const url = new URL(window.location.href);
    if (!/^market:purchase:[a-f0-9]{64}$/.test(url.searchParams.get('marketPurchase') ?? '')) return;
    const purchaseId=url.searchParams.get('marketPurchase');
    let active=true;
    const resume = async () => {
      // A Studio return only reopens this explorer's saved order. Its own
      // authenticated session check must succeed before purchase approval.
      const [pending,beans]=wardrobeScope && campaignCharacter?.identityRef===identity.keyId
        ? await Promise.all([wardrobeScope,wardrobeScope+"/beans"].map(scope=>
          defaultContinuityDatabase.read<{purchaseId:string;quote:{ownerHandle:string}}>("meta","wildz:studio:order:"+scope)))
        : [];
      if(!active)return;
      if(beans?.purchaseId===purchaseId && beans.quote.ownerHandle===wardrobeOwner) {
        setBeanReturn(wardrobeScope);
      } else if(pending?.purchaseId===purchaseId && pending.quote.ownerHandle===wardrobeOwner) {
        setStudioReturn(wardrobeScope);
        openShellOverlay({kind:"profile",username:"@"+ownerUsername});
      } else {
        if (!worldPainted || !proofSessionConnected || !marketService || marketService.binding.keyId !== identity.keyId
          || !sameWildzPlayerCoordinate(marketService.binding.ownerHandle, ownerUsername)) return;
        setMarketCardReturn(true);
        openShellOverlay({kind:'market'});
      }
      url.searchParams.delete('marketPurchase');
      url.searchParams.delete('cardCheckout');
      window.history.replaceState(window.history.state,'',`${url.pathname}${url.search}${url.hash}`);
    };
    void resume().catch(()=>undefined);
    return ()=>{active=false;};
  }, [identity, ownerUsername, worldPainted, proofSessionConnected, marketService, openShellOverlay,wardrobeScope,wardrobeOwner,campaignCharacter?.identityRef]);

  useEffect(() => {
    let active = true;
    const initialize = async () => {
      // The eager Fiber import evaluates in a microtask. Give the existing
      // session read a turn first, then overlap renderer registration with
      // owner delivery. A mounted campaign can still load immediately.
      void yieldOpeningPaint().then(async () => {
        if (!active) return;
        await campaign.load();
        // Split the shared region genesis from both module evaluation and
        // the player-specific terrain. Reuse the campaign's existing memo.
        await yieldOpeningPaint();
        if (active && !standaloneMarket) {
          const { wildsWorldSourceGenesis } = await import(/* webpackMode: "eager" */ "../play/wilds-world-genesis");
          wildsWorldSourceGenesis();
        }
      }).catch(() => {
        // The mounted component retries through its own loader.
      });
      const searchParams = new URLSearchParams(window.location.search);
      const resumeId = searchParams.get("wildzResume");
      if (resumeId) {
        try {
          const resumed = await resumePendingWildzVault(resumeId);
          if (!active) return;
          clearWildzAuthQuery();
          const next = {
            session: resumed.restore.session,
            playState: resumed.restore.playState,
            character: resumed.restore.character,
            playerContinuity: resumed.restore.playerContinuity,
            crewCustody: resumed.restore.crewCustody,
            restoreEpoch: resumed.restore.restoreEpoch
          };
          const restoredLook = await readOpeningLook(next).catch(() => null);
          if(!active)return;
          if(restoredLook){setWorn(restoredLook);setRestoredAvatar(restoredLook.photo);}
          resetCheckpointAfterRestore(next);
          acceptSnapshot(next);
          return;
        } catch (cause) {
          const code = cause instanceof Error ? cause.message : "wildz_restore_invalid";
          const clearResume = shouldClearWildzResumeAfterError(code);
          clearWildzAuthQuery();
          setIdentityError(code === "wildz_restore_resume_missing"
            ? "That Vault restore expired. Upload the Vault image again to continue."
            : code === "wildz_restore_v4_unavailable"
              ? "Receiz proof verification is temporarily unavailable. Upload the Vault again when the connection returns."
              : clearResume
                ? "The proof-sealed Vault could not be restored. Upload it again to retry."
                : "Wildz could not finish the staged Vault restore. Nothing was changed; upload it again to retry.");
        }
      } else if (searchParams.has("receiz") || searchParams.has("receiz_error")) {
        clearWildzAuthQuery();
      }
      let earlyLook: ReturnType<typeof readOpeningLook> | undefined;
      const snapshot = await bootstrapWildzContinuity(window.localStorage, (stage, session) => {
        if (!active) return;
        progressRef.current?.stage(stage === "identity" ? 1 : stage === "owner-state" ? 2 : 3);
        // With a creation time the proof projector always derives the same
        // character digest from this reconciled session. Overlap the local
        // opens with the inventory, buildings and crew. Legacy characters
        // without a creation time still need the restored owner record.
        if (stage === "identity" && session.createdAt) {
          earlyLook = readOpeningLook({session, character: null, playerContinuity: null}).catch(() => null);
        }
      });
      if (!active) return;
      const durableOwner = snapshot.playState !== null;
      // Publish the verified look and position together on the first render.
      const openingLook = earlyLook ?? readOpeningLook(snapshot).catch(() => null);
      const checkpointBaseline = snapshot.playState ?? createOwnerBoundInitialPlayState(
        snapshot.session.actorId,
        snapshot.session.createdAt
      );
      snapshot.playState = await runtimeCheckpointStore.read({
        durableOwner, restoreEpoch: snapshot.restoreEpoch,
        keyId: snapshot.session.keyId,
        actorId: snapshot.session.actorId,
        playState: checkpointBaseline
      });
      if (snapshot.playState.inventory !== checkpointBaseline.inventory) {
        snapshot.playState = await withoutTransferredCards(defaultContinuityDatabase, snapshot.session.actorId, snapshot.playState);
      }
      const initialLook = await openingLook;
      if (!active) return;
      // Keep the complete initial projection together. React may yield
      // between components while mounting the hidden stage.
      startTransition(() => {
        if (initialLook) { setWorn(initialLook); setRestoredAvatar(initialLook.photo); }
        acceptSnapshot(snapshot);
      });
      if (durableOwner) void runtimeCheckpointStore.retainDurableAtlas({ keyId: snapshot.session.keyId, actorId: snapshot.session.actorId,
        restoreEpoch: snapshot.restoreEpoch, playState: checkpointBaseline }).catch(() => undefined);
      if (snapshot.playState.inventory !== checkpointBaseline.inventory && snapshot.playerContinuity) {
        void saveWildzContinuityPlayState(
          snapshot,
          snapshot.playState,
          snapshot.playerContinuity,
          snapshot.character
        ).then((saved) => {
          if (!saved) return;
          clearWildzPendingInventoryCheckpoint(window.localStorage, {
            keyId: snapshot.session.keyId,
            actorId: snapshot.session.actorId,
            expectedInventory: saved.inventory
          });
        }).catch(() => undefined);
      }
    };
    void initialize().catch((cause) => {
      if (active) setIdentityError(cause instanceof Error ? cause.message : "Unable to prepare your Receiz ID.");
    });
    return () => { active = false; };
  }, [acceptSnapshot, resetCheckpointAfterRestore, runtimeCheckpointStore, standaloneMarket]);

  const completeGenesis = useCallback(async (next: WildzCharacterGenesis) => {
    const current = continuityRef.current;
    if (!current) return;
    const playState = current.playState ?? createOwnerBoundInitialPlayState(current.session.actorId, current.session.createdAt);
    const playerContinuity: NonNullable<WildzContinuitySnapshot["playerContinuity"]> = {
      settings: {
        avatarStyle: next.gender,
        movementMode: current.playerContinuity?.settings.movementMode ?? "walk",
        audio: current.playerContinuity?.settings.audio ?? {},
        cardOrder: current.playerContinuity?.settings.cardOrder ?? "rarity"
      },
      personalEvents: current.playerContinuity?.personalEvents ?? [],
      canonicalCursor: current.playerContinuity?.canonicalCursor ?? { worldId: "wilds:global:v3", revision: 0, eventId: null },
      receipts: current.playerContinuity?.receipts ?? []
    };
    const snapshot: WildzContinuitySnapshot = { ...current, playState, character: next, playerContinuity };
    try {
      const saved = await saveWildzContinuityPlayState(snapshot, playState, playerContinuity, next);
      acceptSnapshot(snapshot);
      if (saved) void runtimeCheckpointStore.retainDurableAtlas({ keyId: snapshot.session.keyId, actorId: snapshot.session.actorId,
        restoreEpoch: snapshot.restoreEpoch, playState: saved }).catch(() => undefined);
    } catch {
      setIdentityError("Your explorer could not be saved. Try again before closing Wildz.");
    }
  }, [acceptSnapshot, runtimeCheckpointStore]);

  useEffect(() => {
    if (!identity?.createdAt || character || genesisInFlightRef.current === identity.keyId) return;
    genesisInFlightRef.current = identity.keyId;
    const next = generateIdentityBoundWildzCharacter(identity);
    void completeGenesis(next).finally(() => {
      if (continuityRef.current?.character === null) genesisInFlightRef.current = null;
    });
  }, [character, completeGenesis, identity]);

  const saveProfileIdentity = async (input: { username: string; displayName: string; avatarImageUrl: string | null }) => {
    const current = continuityRef.current;
    if (!current) throw new Error("wildz_identity_missing");
    const snapshot = await claimWildzProfileIdentity(current, input);
    const savedName = saveWildzProfileDisplayName(window.localStorage,snapshot.session.keyId,input.displayName);
    const imageKey=avatarKey(snapshot.session.keyId);
    if (input.avatarImageUrl || avatarImageUrl) {
      const image=input.avatarImageUrl ?? "";
      await defaultContinuityDatabase.transaction(["meta"],"readwrite",tx=>tx.put("meta",image,imageKey));
      setRestoredAvatar({keyId:snapshot.session.keyId,image});
      // Older versions used localStorage. A stale copy must not shadow the signed restore.
      window.localStorage.removeItem(imageKey);
    }
    setProfileEdit({keyId: snapshot.session.keyId, name: savedName, avatar: input.avatarImageUrl});
    publishedProfileRef.current = "";
    acceptSnapshot(snapshot);
    const canonicalHandle = `@${snapshot.session.username ?? snapshot.session.actorId}`;
    setRemoteProfile((profile) => profile ? sanitizePublicWildzProfile({
      ...profile,
      username: canonicalHandle,
      displayName: input.displayName,
      avatarImageUrl: input.avatarImageUrl
    }) : profile);
    setOverlay({ kind: "profile", username: canonicalHandle });
  };

  const saveIdentitySeal = async () => {
    const current = continuityRef.current;
    if (!current) throw new Error("wildz_identity_missing");
    if (current.session.localAuthority !== "verified") throw new Error("wildz_identity_seal_authority_required");
    const artifact = combinedVaultCoordinator.peek(saveSource(current)) ?? await prepareCombinedVaultForSave(current);
    const live = continuityRef.current;
    if (!live || live.session.keyId !== current.session.keyId || live.session.actorId !== current.session.actorId
      || live.restoreEpoch !== current.restoreEpoch) throw new Error("wildz_identity_changed");
    return artifact;
  };

  const [combinedVaultPreparing, setCombinedVaultPreparing] = useState(false);
  const buildCombinedVault = useCallback(async (current: WildzContinuitySnapshot, allowPrompt: boolean) => {
    const playState = current.playState ?? createOwnerBoundInitialPlayState(current.session.actorId, current.session.createdAt);
    const player: Parameters<typeof createWildsPlayerVault>[0] = playerVaultInputFromSnapshot(current,playState);
    const explorer=projectWildzContinuityExplorer(current)?.character;
    if(explorer) {
      const {keyId,username,actorId}=current.session;
      const photo=window.localStorage.getItem(avatarKey(keyId));
      player.appearance=await captureAppearance(keyId+"/"+explorer.digest,wardrobeHandle(username??actorId),
        photo===null ? undefined : safeAvatarImageUrl(photo));
    }
    const sealed = await prepareWildzBackgroundPlayerVault(current.session, playState.inventory, player, { allowPrompt });
    // The verified Blob already owns the exact bytes. Keep a single File
    // for both save surfaces instead of retaining a second full array too.
    return new File([sealed.blob], sealed.filename, { type: sealed.mimeType });
  }, []);

  // An equip, profile edit or Studio delivery can change a save without movement.
  const saveSource = useCallback((current: WildzContinuitySnapshot) =>
    ({...current, worn, profileEdit, restoredAvatar, studioRevision}), [worn,profileEdit,restoredAvatar,studioRevision]);
  const combinedVaultCoordinator = useMemo(()=>createWildzExportCoordinator<ReturnType<typeof saveSource>, File>({
      sameSnapshot: (left, right) => left.session === right.session
        && left.playState === right.playState && left.playerContinuity === right.playerContinuity
        && left.character === right.character && left.worn === right.worn && left.profileEdit === right.profileEdit
        && left.restoredAvatar === right.restoredAvatar && left.studioRevision === right.studioRevision,
      build: buildCombinedVault,
      retryWithPrompt: error => error instanceof Error && [
        "wildz_identity_passphrase_required", "offline_seal_enrollment_required", "wildz_background_export_worker_unavailable"
      ].includes(error.message)
    }),[buildCombinedVault]);
  const prewarmCombinedVault = useCallback(async () => {
    const current = continuityRef.current;
    if (!current || current.session.localAuthority !== "verified") return;
    // Warm only an opened save surface. Do not enroll or prompt in the background.
    if (!await readWildzLocalSealerReadiness()) return;
    if (continuityRef.current?.session.keyId !== current.session.keyId) return;
    await combinedVaultCoordinator.prepare(saveSource(current), false);
  }, [combinedVaultCoordinator,saveSource]);
  // Seal and Vault reuse the exact prepared snapshot; movement never queues backups.
  const prepareCombinedVaultForSave = (current: WildzContinuitySnapshot) =>
    combinedVaultCoordinator.prepare(saveSource(current), true);

  const saveCombinedVault = async () => {
    const current = continuityRef.current;
    if (!current) throw new Error("wildz_identity_missing");
    const held = combinedVaultCoordinator.peek(saveSource(current));
    if (held) {
      // No await precedes the native sheet: preserve the Save tap on iOS.
      await savePreparedWildzIdentityPlayerVault(held);
      return;
    }
    setCombinedVaultPreparing(true);
    try {
      const artifact = await prepareCombinedVaultForSave(current);
      if (continuityRef.current?.session.keyId !== current.session.keyId) throw new Error("wildz_identity_changed");
      await savePreparedWildzIdentityPlayerVault(artifact);
    } finally { setCombinedVaultPreparing(false); }
  };

  const restoreArtifact = useCallback(async (
    file: File,
    surface: "genesis" | "card-vault",
    confirmCardOnly: WildzCardOnlyConfirmation,
    currentPlayState?: PlayState,
    intent: WildzRestoreIntent = surface === "genesis" ? "activate-identity" : "merge-vault",
    prepared?: WildzPreparedRestore,
    roamingCaptureCard?: PortableCardAsset,
    beforeVisible?: (outcome: WildzUiArtifactRestore) => Promise<void>,
    claimedPredecessor?: ReturnType<typeof readWildzArtifactCrewCustody>
  ): Promise<WildzUiArtifactRestore> => {
    const current = continuityRef.current;
    if (!current) throw new Error("wildz_restore_identity_missing");
    const outcome = await restoreWildzFileForSurface(
      file,
      surface,
      confirmCardOnly,
      current,
      currentPlayState ?? current.playState,
      intent,
      prepared,
      roamingCaptureCard,
      claimedPredecessor
    );
    if (roamingCaptureCard) {
      const latest = continuityRef.current;
      if (!latest || latest.session.keyId !== current.session.keyId || latest.session.actorId !== current.session.actorId
        || latest.restoreEpoch !== current.restoreEpoch)
        throw new Error("The capture was saved for its keeper. Its downloaded artifact can be reopened in that account.");
    }
    await retainVerifiedWildzUploadOwnershipClaims(defaultContinuityDatabase, outcome.playerContinuity.receipts.flatMap(receipt => receipt.ownershipClaim ? [receipt.ownershipClaim] : []));
    await beforeVisible?.(outcome);
    const next = commitWildzArtifactContinuity(outcome);
    if (intent === "activate-identity") {
      const [opened,checkpoint] = await Promise.all([
        readOpeningLook(next).catch(()=>null),
        runtimeCheckpointStore.read({keyId:next.session.keyId,actorId:next.session.actorId,
          playState:outcome.playState,durableOwner:true,restoreEpoch:next.restoreEpoch})
      ]);
      if(!isCurrentWildzGameplaySource(continuityRef.current,current))throw Error("wildz_identity_changed");
      if(hasLaterWildsPlayerLedger(checkpoint,outcome.playState)) {
        const resumed = await withoutTransferredCards(defaultContinuityDatabase, next.session.actorId, checkpoint);
        next.playState = resumed;
        outcome.playState = resumed;
        await saveWildzContinuityPlayState(next,resumed,outcome.playerContinuity,next.character);
        if(!isCurrentWildzGameplaySource(continuityRef.current,current))throw Error("wildz_identity_changed");
      }
      if(opened){setWorn(opened);setRestoredAvatar(opened.photo);}
      setProfileEdit(null);
      setIdentityActivationRevision(revision => revision + 1);
    }
    resetCheckpointAfterRestore(next);
    clearWildzPendingInventoryCheckpoint(window.localStorage, {
      keyId: outcome.session.keyId,
      actorId: outcome.session.actorId
    });
    // Restoring a seal is an explicit authority refresh. Even for the same
    // actor, do not let an older confirmation suppress global publication.
    if (intent === "activate-identity" || current.session.keyId !== outcome.session.keyId || current.session.actorId !== outcome.session.actorId) {
      publishedProfileRef.current = "";
    }
    acceptSnapshot(next);
    // The import is already durable. Reuse the background publication queue
    // even if this keeper stands still or goes offline before the next action.
    if (intent === "merge-vault" && next.session.localAuthority === "verified" && next.playState && next.playerContinuity) {
      playerStateSourceTimesRef.current.set(next, {mutation:++playerStateMutationRef.current, exportedAt:new Date().toISOString()});
      playerStateSyncQueuedRef.current = next;
    }
    if (intent === "merge-vault" && typeof BroadcastChannel !== "undefined") {
      const channel = new BroadcastChannel("receiz:wildz:ownership:v119");
      channel.postMessage({ ownerActorId: outcome.session.actorId, assetIds: outcome.verifiedAssetIds });
      channel.close();
    }
    return outcome;
  }, [acceptSnapshot, resetCheckpointAfterRestore, runtimeCheckpointStore]);

  const restoreRoamingCapture = useCallback(async (file: File, currentCard: PortableCardAsset, currentPlayState: PlayState) => {
    const current = continuityRef.current;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const sidecar = structuredClone(currentCard);
    if (!current) throw new Error("wildz_restore_identity_missing");
    const opened = await openWildzArtifactSameOrigin({ bytes, mimeType: file.type, name: file.name });
    if (opened.compatibility !== "current-native" || !opened.ownershipWitness
      || !sameWildzPlayerCoordinate(opened.ownerReceizId, current.session.actorId)
      || !sameWildzPlayerCoordinate(opened.ownershipWitness.ownerReceizId, current.session.actorId))
      throw new Error("The captured artifact did not verify for this keeper.");
    validateWildsRoamingHandoffCard(opened.payloadBytes, sidecar);
    // Preserve the exact verified successor before retention or local restore.
    downloadBlob(new Blob([bytes.slice().buffer], { type: file.type }), file.name);
    await defaultWildzProofSourceRepository.retain({ bytes, filename: file.name, mimeType: file.type, assetId: sidecar.id });
    const prepared = await prepareWildzRestore(file);
    const latest = continuityRef.current;
    if (!latest || latest.session.keyId !== current.session.keyId || latest.session.actorId !== current.session.actorId
      || latest.restoreEpoch !== current.restoreEpoch)
      throw new Error("The captured artifact was downloaded. Reopen its keeper account to restore it.");
    return restoreArtifact(file, "card-vault", true, latest.playState ?? currentPlayState, "merge-vault", prepared, sidecar);
  }, [restoreArtifact]);

  const activateIdentitySeal = useCallback(async (file: File) => {
    const prepared = await prepareWildzRestore(file);
    if (prepared.inspection.kind === "invalid" || prepared.inspection.kind === "unsupported" || prepared.inspection.kind === "retirement-quarantine") throw new Error(prepared.inspection.code);
    if (!isWildzIdentityActivationInspection(prepared.inspection)) {
      throw new Error("wildz_identity_seal_required");
    }
    const outcome = await restoreArtifact(
      file,
      "card-vault",
      false,
      continuityRef.current?.playState ?? undefined,
      "activate-identity",
      prepared
    );

    const restored = continuityRef.current;
    if (!restored
      || restored.session.keyId !== outcome.session.keyId
      || restored.session.actorId !== outcome.session.actorId) {
      throw new Error("wildz_identity_activation_failed");
    }

    if (!standaloneMarket) setOverlay({ kind: "profile", username: `@${outcome.session.username ?? outcome.session.actorId}` });
    // Identity and Vault admission changes are reconciled by the shared
    // connection effect. Starting a second admission/alignment pass here made
    // Seal imports perform the same hash, network, and persistence work twice.
  }, [restoreArtifact, standaloneMarket]);

  const uploadedGiftRef = useRef<import("../play/wallet/wilds-uploaded-creature-gift").UploadedGiftHandler | null>(null);
  const claimAndRestoreVaultArtifact = useCallback(async (
    file: File,
    confirmCardOnly: WildzCardOnlyConfirmation,
    currentPlayState?: PlayState
  ): Promise<WildzUiArtifactRestore | {giftMessage:string}> => {
    const started = continuityRef.current;
    const prepared = await prepareWildzRestore(file);
    const stillCurrent = () => !!started && started.session.keyId === continuityRef.current?.session.keyId
      && started.session.actorId === continuityRef.current?.session.actorId && started.restoreEpoch === continuityRef.current?.restoreEpoch;
    if (!stillCurrent()) throw Error("wildz_identity_changed");
    const inspection = prepared.inspection;
    if (inspection.kind === "invalid"
      || inspection.kind === "unsupported"
      || inspection.kind === "retirement-quarantine") throw new Error(inspection.code);
    if (inspection.kind !== "card-vault" && inspection.kind !== "commerce-vault") {
      throw new Error("Choose a sealed card or Vault image here. Identity Records activate from Profile.");
    }
    if (inspection.assets.length === 1 && uploadedGiftRef.current) {
      const giftMessage = await uploadedGiftRef.current(inspection, stillCurrent);
      if (giftMessage) return {giftMessage};
      if (!stillCurrent()) throw Error("wildz_identity_changed");
    }
    const confirmed = typeof confirmCardOnly === "function" ? await confirmCardOnly() : confirmCardOnly;
    if (!confirmed) throw new Error("wildz_restore_confirmation_required");
    if (!stillCurrent()) throw Error("wildz_identity_changed");

    const current = continuityRef.current;
    if (!current) throw new Error("wildz_restore_identity_missing");
    const disposition = wildzVaultUploadDisposition(inspection, current.session.actorId);
    const artifactAssetIds = inspection.assets.map((asset) => asset.id);
    if (disposition === "merge-owned" || disposition === "restore-portable") {
      // Upload ends at the durable commit. Exporting another sealed file here
      // competes with the new card preview and can open Safari's download UI.
      const attemptId = `upload:${crypto.randomUUID()}`;
      return restoreArtifact(file, "card-vault", true, currentPlayState, "merge-vault", prepared, undefined, async outcome => {
        const assertCurrent = () => {
          const active = continuityRef.current;
          if (!active || active.session.keyId !== current.session.keyId || active.session.actorId !== current.session.actorId
            || active.restoreEpoch !== current.restoreEpoch || outcome.session.keyId !== current.session.keyId)
            throw new Error("The card was saved for its keeper. Reopen that account to finish its upload claim.");
        };
        assertCurrent();
        if (inspection.proofObject?.compatibility === "current-native") {
          const {nativeTransferSteps} = await import("../identity/wildz-transfer-memory");
          const steps = nativeTransferSteps(readWildzArtifactCrewCustody(inspection), inspection.assets);
          try {
            for (const [id, step] of steps) recordLocalWildzOwnershipTransfer(window.localStorage, step.to, [id], undefined, "published", step.artifact);
          } catch { /* The source remains available without browser hints. */ }
          return;
        }
        const ids = new Set(outcome.verifiedAssetIds);
        const keyFile = await readWildzIdentityForSigning(current.session.keyId);
        const uploadedAt = new Date().toISOString();
        const claims = await recordWildzUploadOwnershipClaims({database: defaultContinuityDatabase, session: outcome.session, keyFile,
          assets: outcome.playState.inventory.filter(card => ids.has(card.id)), sourceBytes: prepared.bytes,
          attemptId, kaiUPulse: String(observeWildsKaiUPulse()), uploadedAt, assertCurrent});
        assertCurrent();
        const receipts = new Map(outcome.playerContinuity.receipts.map(receipt => [receipt.eventId, receipt]));
        for (const claim of claims) {
          const digest = sha256PortableBasis(canonicalPortableCardJson(claim));
          receipts.set(`upload:${digest.slice(7)}`, {eventId: `upload:${digest.slice(7)}`, digest, ownershipClaim: claim});
        }
        outcome.playerContinuity.receipts = [...receipts.values()];
        await saveWildzRestoredPlayState({database: defaultContinuityDatabase, session: outcome.session, playState: outcome.playState, player: outcome.playerContinuity, character: outcome.character});
        const localCustody = await admitWildzUploadClaimCrewCustody({session: outcome.session, cards: outcome.playState.inventory, claims});
        outcome.crewCustody = mergeWildzCrewCustody(outcome.session.actorId, [outcome.crewCustody, localCustody], outcome.playState.inventory);
        await retainWildzCrewCustodyMemory(defaultContinuityDatabase, outcome.session, outcome.crewCustody, outcome.playState.inventory);
        assertCurrent();
        publishedProfileRef.current = "";
        setProfileRetryRevision(revision => revision + 1);
      });
    }
    const {readTransferMemory, transferredCardError} = await import("../identity/wildz-transfer-memory");
    const {heads} = await readTransferMemory(defaultContinuityDatabase, inspection.assets);
    for (const held of heads.values()) {
      if (held.artifact !== inspection.proofObject?.artifactBasisSha256) throw Error(transferredCardError);
    }
    // Foreign custody changes only after native Record -> Seal succeeds. Awaiting
    // this action keeps rendering live and avoids restoring/resealing twice.
    const { authorizeWildsWalletReadWithIdentity } = await import("@/features/play/wallet/wilds-wallet-read-authorization");
    if (!await authorizeWildsWalletReadWithIdentity(current.session.keyId, undefined, "artifact-claim")) {
      throw new Error("Receiz could not authorize this card claim. Your existing Vault is unchanged.");
    }
    const stableName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-").slice(0, 64) || "artifact";
    const response = await fetch("/api/market/claims", {
      method: "POST", credentials: "same-origin", cache: "no-store",
      headers: {
        "content-type": file.type || "application/octet-stream",
        "idempotency-key": `bearer:${file.size}:${file.lastModified}:${stableName}`.slice(0, 160),
        "x-wildz-artifact-filename": encodeURIComponent(file.name)
      },
      body: prepared.bytes.slice()
    });
    if (!response.ok) {
      const failure = await response.json().catch(() => null) as { error?: string } | null;
      throw new Error(failure?.error ?? "Receiz did not complete this ownership claim. Keep the original artifact and retry.");
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    const mimeType = response.headers.get("content-type")?.split(";", 1)[0]?.trim() || "application/octet-stream";
    const filename = /filename="([^"\\]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? "wildz-claimed.receized";
    const opened = await openWildzArtifactSameOrigin({ bytes, mimeType, name: filename });
    const expectedDigest = response.headers.get("x-receiz-artifact-sha256");
    if (!expectedDigest || opened.artifactSha256 !== expectedDigest
      || !opened.ownershipWitness
      || !sameWildzPlayerCoordinate(opened.ownerReceizId, current.session.actorId)) {
      throw new Error("The returned ownership artifact did not verify for this account.");
    }
    // Preserve the exact committed artifact even if the user changed accounts
    // while the network operation was completing.
    downloadBlob(new Blob([bytes.slice().buffer], { type: mimeType }), filename);
    if (!sameWildzPlayerCoordinate(continuityRef.current?.session.actorId ?? "", current.session.actorId)) {
      throw new Error("Ownership was claimed by the original account. Its artifact was downloaded; reopen that account to restore it.");
    }
    // Index only single-card native custody. A multi-card Vault must never become
    // a claimable per-creature source; its existing restore/save path is unchanged.
    if (artifactAssetIds.length === 1) await defaultWildzProofSourceRepository.retain({
      bytes, filename, mimeType, assetId: artifactAssetIds[0]!
    });
    const claimedFile = new File([bytes.slice().buffer], filename, { type: mimeType });
    const witnessedAt=opened.ownershipWitness.witnessedAt;
    const outcome = await restoreArtifact(claimedFile, "card-vault", true, undefined, "merge-vault", undefined, undefined, async committed=>{
      // Save the location after custody commits but BEFORE waking the old tab.
      // A Vault remains one intact source even when multiple cards moved.
      try {
        recordLocalWildzOwnershipTransfer(window.localStorage, committed.session.actorId, artifactAssetIds,
          witnessedAt, response.headers.get("x-wildz-ownership-sync") === "admitted" ? "published" : "pending",
          opened.artifactSha256);
      } catch { /* A disabled hint cache cannot undo an admitted transfer. */ }
    }, readWildzArtifactCrewCustody(inspection));
    publishedProfileRef.current = "";
    setProfileRetryRevision(revision => revision + 1);
    return outcome;
  }, [restoreArtifact]);

  const claimBearerArtifact = useCallback(async (file: File): Promise<number | string | null> => {
    try {
      const outcome = await claimAndRestoreVaultArtifact(
        file,
        () => window.confirm("Claim this complete bearer artifact? This creates and downloads a new Receiz ownership artifact and preserves the original history."),
        continuityRef.current?.playState ?? undefined
      );
      return "giftMessage" in outcome ? outcome.giftMessage : outcome.verifiedAssetIds.length;
    } catch (cause) {
      if (cause instanceof Error && cause.message === "wildz_restore_confirmation_required") return null;
      throw cause;
    }
  }, [claimAndRestoreVaultArtifact]);

  const queueGlobalPlayerStateSync = useCallback((snapshot: WildzContinuitySnapshot) => {
    if (snapshot.session.localAuthority !== "verified" || !snapshot.playState || !snapshot.playerContinuity
      || !isCurrentWildzGameplaySource(continuityRef.current, snapshot)) return;
    playerStateSyncQueuedRef.current = snapshot;
    if (!proofSessionConnected || navigator.onLine === false || playerStateSyncTimerRef.current !== null || playerStateSyncInFlightRef.current) return;
    playerStateSyncTimerRef.current = window.setTimeout(() => {
      playerStateSyncTimerRef.current = null;
      if (navigator.onLine === false) return;
      const queued = playerStateSyncQueuedRef.current;
      playerStateSyncQueuedRef.current = null;
      if (!queued?.playState || !queued.playerContinuity) return;
      if (!isCurrentWildzGameplaySource(continuityRef.current, queued)) return;
      const source = playerStateSourceTimesRef.current.get(queued);
      // Retries carry the original gameplay timestamp and mutation, not retry time.
      if (!source) return;
      const mutationAtSubmit = source.mutation;
      const projectionInput = playerVaultInputFromSnapshot(queued, queued.playState, source.exportedAt);
      playerStateSyncInFlightRef.current = true;
      let retryDelay = 15_000;
      const identityFile=readWildzIdentityForSigning(queued.session.keyId);
      const submit = async (payload: string) => {
        const upload = await playerStateUpload(payload);
        if (typeof upload.body !== "string" && upload.body.size > 4_000_000) return new Response(null, { status: 413 });
        if (!navigator.onLine || !isCurrentWildzGameplaySource(continuityRef.current, queued)) return null;
        return fetch("/api/wilds/player-state", {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: {
            "content-type": upload.contentType,
            "x-wildz-player-state-response": "receipt",
            "x-wildz-player-state-proof": "1"
          },
          body: upload.body
        });
      };
      const current = () => navigator.onLine && isCurrentWildzGameplaySource(continuityRef.current, queued);
      void submitWildzPlayerState(async stage => {
        const keyFile = await identityFile;
        if (keyFile.keyId !== queued.session.keyId || !current()) return null;
        const workerBody = await wildzPlayerStateSerializer.serialize(projectionInput,keyFile,stage);
        if (workerBody !== null || !current()) return workerBody;
        return wildzGameplayBackground.run(async () => {
          const {bindWildzPlayer} = await import("../../lib/receiz/wildz-bound-player");
          const {createPlayerRunWriter} = await import("../../lib/performance/wildz-player-runs");
          const bound = await bindWildzPlayer(createWildsPlayerVault(projectionInput),keyFile);
          return createPlayerRunWriter()(bound,JSON.stringify([bound.player.playerId,keyFile.keyId]),stage);
        }, { timeoutMs: 1_500 });
      }, submit, async publication => {
        const keyFile = await identityFile;
        if (keyFile.keyId !== queued.session.keyId || !current()) return null;
        return wildzPlayerStateSerializer.sign({
          publication, actorId: queued.session.actorId, origin: window.location.origin, keyFile
        });
      }, current).then(async (response) => {
        if (response && !response.ok && (response.status === 400 || response.status === 503)) wildzPlayerStateSerializer.forgetRuns();
        if (!response) return;
        if (response.status === 413) retryDelay = 5 * 60_000;
        const result = await response.json().catch(() => null) as { ok?: boolean; error?: string; record?: WildzPlayerStateRecord | null; receipt?: WildzPlayerStateReceipt } | null;
        // Repeated movement must not keep rebuilding a complete delivery
        // payload while the remote authorizer is rejecting the session.
        if (response.status === 401 || response.status === 403 || result?.error === "unauthorized") retryDelay = 60_000;
        const head = readWildzPlayerDeliveryHead(queued, result?.record ?? result?.receipt, continuityRef.current);
        if (!response.ok || !result?.ok || !head) return;
        playerStateSubmittedMutationRef.current = Math.max(playerStateSubmittedMutationRef.current, mutationAtSubmit);
        retryDelay = 0;
      }).catch(() => undefined).finally(() => {
        playerStateSyncInFlightRef.current = false;
        const current = continuityRef.current;
        if (isCurrentWildzGameplaySource(current, queued)) {
          playerStateSyncRetryAtRef.current = retryDelay ? performance.now() + retryDelay : 0;
        }
        if (playerStateMutationRef.current > playerStateSubmittedMutationRef.current) {
          // A profile refresh can replace the shell snapshot without a
          // gameplay mutation. Retry a snapshot with its original save time.
          const latest = playerStateSyncQueuedRef.current
            ?? (current && playerStateSourceTimesRef.current.has(current) ? current : queued);
          queueGlobalPlayerStateSync(latest);
        }
      });
    }, Math.max(2_500, playerStateSyncRetryAtRef.current - performance.now()));
  }, [proofSessionConnected]);

  useEffect(() => {
    const resume = () => {
      const queued = playerStateSyncQueuedRef.current;
      if (queued) queueGlobalPlayerStateSync(queued);
    };
    window.addEventListener("online", resume);
    resume();
    return () => {
      window.removeEventListener("online", resume);
      if (playerStateSyncTimerRef.current !== null) window.clearTimeout(playerStateSyncTimerRef.current);
      playerStateSyncTimerRef.current = null;
    };
  }, [queueGlobalPlayerStateSync,continuity?.restoreEpoch]);

  // A single post-paint catch-up on login, never a cold-start dependency.
  // Reject account switches and new restores. Rebase signed additions over movement.
  useEffect(()=>{
    if(!worldPainted || !proofSessionConnected || standaloneMarket)return;
    const controller=new AbortController();
    const {signal}=controller;
    let running=false;
    let retry: number | undefined;
    let retries = 0;
    const resume=async()=>{
      if(running || navigator.onLine===false || signal.aborted)return;
      const source=continuityRef.current;
      if(!source || source.session.localAuthority!=="verified")return;
      window.clearTimeout(retry);
      running=true;
      let failedRead=false;
      const submittedBeforeRead=playerStateSubmittedMutationRef.current;
      const current=()=>!signal.aborted && isCurrentWildzGameplaySource(continuityRef.current,source);
      try {
        const {readWildzLoginSave,prepareWildzLoginRecovery}=await import("../identity/wildz-resume-player");
        const record=await readWildzLoginSave(signal,globalThis.fetch,source.playState).catch(error=>{
          // A session can reconnect before its first authenticated GET
          // succeeds. Retry only the read. Never replay a restore or seal.
          failedRead=!(error instanceof Error && error.message==="wildz_login_rows_invalid");
          throw error;
        });
        if(!current())return;
        const delivered=record?.boundPlayer ?? record?.player;
        const localUploads=source.playerContinuity?.receipts.filter(row=>row.ownershipClaim) ?? [];
        const remoteIds=localUploads.length ? new Set(delivered?.receipts.map(row=>row.eventId)) : null;
        const publishLocal=source.playState && source.playerContinuity && (
          (source.playState.actionHistory.some(event=>event.authority==="local")
            && (!record || (delivered && (!record.binding || hasLaterWildsPlayerLedger(source.playState,delivered.playState)))))
          || (remoteIds && localUploads.some(row=>!remoteIds.has(row.eventId))
            && (!delivered || !hasLaterWildsPlayerLedger(delivered.playState,source.playState)))
        );
        // Check independent companion advances before publishing a local travel
        // update. A newer position does not date every card in the collection.
        const apply=record?.binding ? await wildzGameplayBackground.run(()=>prepareWildzLoginRecovery(source,record,
          ()=>readWildzIdentityForSigning(source.session.keyId,signal),defaultContinuityDatabase,current)) : null;
        if(!current())return;
        const next=apply?.(continuityRef.current);
        if(next) acceptSnapshot(next);
        const snapshot=continuityRef.current;
        // A walk can be queued or even finish publishing during a slow read.
        // In either case the combined snapshot must follow it.
        if((publishLocal || (next && playerStateMutationRef.current > submittedBeforeRead))
          && snapshot && current()) {
          playerStateSourceTimesRef.current.set(snapshot,{
            mutation:++playerStateMutationRef.current, exportedAt:new Date().toISOString()
          });
          queueGlobalPlayerStateSync(snapshot);
        }
        if(next) await saveWildzContinuityPlayState(next,next.playState,next.playerContinuity,next.character);
      } catch { /* Offline and unverifiable deliveries leave the held world open. */ }
      try {
        const inventory=continuityRef.current?.playState?.inventory;
        if (current() && inventory?.length) {
          const {recoverWildzLoginGallery}=await import("../identity/wildz-gallery-recovery");
          await recoverWildzLoginGallery(defaultContinuityDatabase,source.session,inventory,signal,current,
            ()=>continuityRef.current,identityActivationRevision > 0);
        }
      } catch { /* Offline play and verified local history remain available. */ }
      finally {
        running=false;
        if(failedRead && current() && retries < 2) retry=window.setTimeout(resume,++retries * 2000);
      }
    };
    void resume();
    window.addEventListener("online",resume);
    return ()=>{controller.abort();window.clearTimeout(retry);window.removeEventListener("online",resume);};
  },[worldPainted,proofSessionConnected,standaloneMarket,identity?.keyId,identity?.actorId,identityActivationRevision,continuity?.restoreEpoch,acceptSnapshot,queueGlobalPlayerStateSync]);

  const persistPlayState = useCallback((playState: PlayState, playerContinuity: NonNullable<WildzContinuitySnapshot["playerContinuity"]>, source: WildzContinuitySnapshot) => {
    const current = continuityRef.current;
    if (!current || !isCurrentWildzGameplaySource(current, source)) return;
    const cardTruthChanged = current.playState?.inventory === playState.inventory
      ? false
      : (() => {
          const previousCardPins = current.playState?.inventory.map((asset) => `${asset.id}:${asset.proof.digest}`) ?? [];
          const nextCardPins = playState.inventory.map((asset) => `${asset.id}:${asset.proof.digest}`);
          return previousCardPins.length !== nextCardPins.length
            || previousCardPins.some((pin, index) => pin !== nextCardPins[index]);
        })();
    const worldTruthChanged = current.playState?.ownedWorldAdditions !== playState.ownedWorldAdditions;
    const beansChanged=current.playState?.beanPurchases!==playState.beanPurchases;
    const identityTruthChanged = cardTruthChanged || worldTruthChanged || beansChanged;
    const silenceChanged = audioSilenceChanged(current.playerContinuity?.settings.audio, playerContinuity.settings.audio);
    // A restored Vault can itself carry a sealed reward. A movement-only
    // dismissal would replay it whenever a movement checkpoint is unavailable.
    const captureClosed = playState.encounter.phase === "idle" &&
      (current.playState?.encounter.phase === "revealed" || current.playState?.encounter.phase === "sealed");
    const snapshot = { ...current, playState, playerContinuity, crewCustody: current.playState?.inventory === playState.inventory ? current.crewCustody : pruneWildzCrewCustody(current.crewCustody, current.session.actorId, playState.inventory) };
    const pendingSave = {
      snapshot,
      playState,
      previousInventory: cardTruthChanged ? current.playState?.inventory : undefined,
      playerContinuity
    };
    playStateSaveSchedulerRef.current?.schedule(pendingSave, {
      durableChanged: identityTruthChanged || captureClosed || silenceChanged,
      inventoryChanged: cardTruthChanged
    });
    continuityRef.current = snapshot;
    if (cardTruthChanged) {
      setContinuity(snapshot);
    }
    // The journal carries the exact new cards. Commit the matching runtime
    // head now so a cold reopen can recover them even before the batched Vault write.
    // A busy publisher can coalesce sealed and revealed into one update.
    const captureCheckpoint = captureClosed || playState.encounter.phase === "sealed"
      || (cardTruthChanged && playState.encounter.phase === "revealed")
      ? runtimeCheckpointStore.write({
        restoreEpoch: snapshot.restoreEpoch,
        keyId: snapshot.session.keyId,
        actorId: snapshot.session.actorId,
        playState
      })
      : undefined;
    playerStateMutationRef.current += 1;
    playerStateSourceTimesRef.current.set(snapshot, {
      mutation: playerStateMutationRef.current,
      exportedAt: new Date().toISOString()
    });
    queueGlobalPlayerStateSync(snapshot);
    if(beansChanged)return Promise.all([captureCheckpoint,playStateSaveSchedulerRef.current?.flush()]).then(()=>undefined);
    return captureCheckpoint;
  }, [queueGlobalPlayerStateSync, runtimeCheckpointStore]);

  const removeLostVaultAssets = useCallback((assetIds: readonly string[]) => {
    const current = continuityRef.current;
    if (!current?.playState || !current.playerContinuity) return;
    const reconciled = removeWildzAssetsFromActiveVault(current.playState, assetIds);
    if (reconciled === current.playState) return;
    const snapshot = { ...current, playState: reconciled };
    acceptSnapshot(snapshot);
    playStateSaveSchedulerRef.current?.schedule({
      snapshot,
      playState: reconciled,
      previousInventory: current.playState.inventory,
      playerContinuity: current.playerContinuity
    }, true);
  }, [acceptSnapshot]);


  useEffect(() => {
    if (identity?.localAuthority !== "verified") return;
    let disposed = false;
    let observedTransferRevision: number | null | undefined;
    const reconcileActiveVaultOwnership = async () => {
      const current = continuityRef.current;
      if (disposed || !current?.playState?.inventory.length) return;
      const isCurrent = () => !disposed && current.session.keyId === continuityRef.current?.session.keyId
        && current.session.actorId === continuityRef.current?.session.actorId && current.restoreEpoch === continuityRef.current?.restoreEpoch;
      try {
        const {readTransferReleases} = await import("../identity/wildz-transfer-memory");
        const {released, version} = await readTransferReleases(defaultContinuityDatabase, current.session.actorId,
          current.playState.inventory, observedTransferRevision);
        if (!isCurrent()) return;
        if (released.length) {
          // A newer admission or return may have changed custody while we read.
          if (continuityRef.current?.crewCustody !== current.crewCustody
            || continuityRef.current?.playState?.inventory !== current.playState.inventory) return;
          removeLostVaultAssets(released);
        }
        observedTransferRevision = version;
        const locations = new Map<string,string>();
        const pending = new Set(locallyTransferredWildzAssetIds(window.localStorage, current.session.actorId,
          current.playState.inventory, locations));
        for (const id of released) pending.delete(id);
        if (!pending.size) return;
        const openSource = async (sha: string) => {
          if (!isCurrent()) return null;
          const source = await defaultWildzProofSourceRepository.read(sha);
          if (!source || !isCurrent()) return null;
          const artifact = source.artifact;
          const file = new File([receizBase64UrlDecode(artifact.exactBytesB64u).slice().buffer], artifact.filename, { type: artifact.mimeType });
          const { inspection } = await prepareWildzRestore(file);
          return inspection;
        };
        const seen=new Set<string>();
        const examine=async(sha:string)=>{
          if(!isCurrent() || !pending.size || seen.has(sha))return;
          seen.add(sha);
          try {
            const inspection = await openSource(sha);
            if (!inspection || !isCurrent()) return;
            const live = continuityRef.current;
            if (!live?.playState) return;
            const cards = live.playState.inventory.filter(card => pending.has(card.id));
            const lost = transferredWildzCrewAssetIds(live.crewCustody, cards, readWildzArtifactCrewCustody(inspection));
            const successor = readWildzArtifactCrewCustody(inspection);
            const {nativeTransferSteps, retainTransferredCard, recoverWildzTransferPredecessors} = await import("../identity/wildz-transfer-memory");
            if (lost.length < cards.length) lost.push(...await recoverWildzTransferPredecessors(
              live.session.actorId, live.crewCustody, cards, successor, async digest => {
                const prior = await openSource(digest);
                return prior && readWildzArtifactCrewCustody(prior);
              }));
            if (!isCurrent() || continuityRef.current?.crewCustody !== live.crewCustody) return;
            if (!lost.length) return;
            const steps = nativeTransferSteps(successor, cards);
            for (const card of cards) {
              const step = steps.get(card.id);
              if (step && lost.includes(card.id)) await retainTransferredCard(defaultContinuityDatabase, card, step);
            }
            if (!isCurrent()) return;
            removeLostVaultAssets(lost);
            for(const id of lost)pending.delete(id);
          } catch { /* A stale locator cannot invalidate held custody or block the next source. */ }
        };
        for(const sha of new Set(locations.values()))await examine(sha);
        for (const id of pending) {
          let cursor:string|undefined;
          const cursors=new Set<string>();
          do {
            if(!isCurrent())return;
            if(cursor && cursors.has(cursor))break;
            if(cursor)cursors.add(cursor);
            const page=await defaultWildzProofSourceRepository.locateAsset(id,cursor);
            for (const sha of page.artifactSha256s) {
              if(!pending.has(id))break;
              await examine(sha);
            }
            cursor=page.nextCursor??undefined;
          }while(cursor && pending.has(id));
        }
      } catch {
        // An unavailable source leaves the current keeper's cards intact.
      }
    };
    const stop = startWildzLiveOwnershipRefresh({
      refresh: reconcileActiveVaultOwnership, visibility: document, notifications: window,
      setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval
    });
    return () => {
      disposed = true;
      stop();
    };
  }, [identity?.keyId, identity?.actorId, identity?.localAuthority, continuity?.restoreEpoch, profileRetryRevision, removeLostVaultAssets]);

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") {
      const refresh = (event: StorageEvent) => {
        if(event.key===LOCAL_TRANSFER_KEY)window.dispatchEvent(new Event(WILDZ_OWNERSHIP_REFRESH_EVENT));
      };
      window.addEventListener("storage", refresh);
      return () => window.removeEventListener("storage", refresh);
    }
    const channel = new BroadcastChannel("receiz:wildz:ownership:v119");
    channel.addEventListener("message", (event: MessageEvent<unknown>) => {
      const message = event.data as { ownerActorId?: unknown; assetIds?: unknown } | null;
      if (!message || typeof message.ownerActorId !== "string" || !Array.isArray(message.assetIds)
        || message.assetIds.some((id) => typeof id !== "string")) return;
      const current = continuityRef.current;
      if (!current?.playState || sameWildzPlayerCoordinate(current.session.actorId, message.ownerActorId)) return;
      // A broadcast is a location hint, never proof that the sender owns a card.
      window.dispatchEvent(new Event(WILDZ_OWNERSHIP_REFRESH_EVENT));
    });
    return () => channel.close();
  }, [removeLostVaultAssets]);

  return (
    <main className="wildz-app-shell" data-wildz-active-username={ownerUsername}>
      <div aria-hidden={overlay ? true : undefined} className="wildz-app" data-overlay={overlay?.kind ?? "world"} inert={overlay ? true : undefined}>
        {continuity && identity && campaignCharacter ? <PlayCampaign
          key={`${identity.keyId}:${identity.actorId}:${identityActivationRevision}`}
          onWorldReady={() => {
            setPaintedWorldKey(worldKey);
            window.dispatchEvent(new Event(WILDZ_WORLD_DRAWN));
          }}
          onWorldInitialized={() => progressRef.current?.initialized(worldKey)}
          worldVisible={worldPainted}
          campaignName="Wildz"
          creationLibrary={creationAccountLibrary}
          character={campaignCharacter} look={equipped} studioDelivery={delivery}
          returningBeans={!!wardrobeScope && beanReturn===wardrobeScope}
          onCloseBeans={()=>setBeanReturn("")}
          enabled={!standaloneMarket}
          marketOnly={standaloneMarket}
          marketMessengerPrincipal={marketMessengerPrincipal?.keyId===identity.keyId&&marketMessengerPrincipal.actorId===identity.actorId?marketMessengerPrincipal.principal:undefined}
          interactionEnabled={Boolean(campaignCharacter)}
          networkEnabled={Boolean(character) && proofSessionConnected}
          walletAuthorityGeneration={proofSessionGeneration || identity.keyId}
          walletIdentityKey={identity.actorId}
          walletObservationEpoch={identity.walletObservationEpoch}
          initialWalletPresentation={continuity.walletPresentation}
          walletReadIdentityKey={identity.localAuthority === "verified" ? identity.keyId : undefined}
          walletPublicUsername={identity.username ?? null}
          initialState={ownerPlayState}
          initialPlayerContinuity={continuity.playerContinuity}
          crewCustody={continuity.crewCustody}
          initialWorld={worldBootstrap}
          ownerReceizId={ownerUsername}
          trailNameKey={mayLearnTrailName(ownerDisplayName) ? ownerKey : undefined}
          playerDisplayName={ownerDisplayName ?? `@${ownerUsername}`}
          playerAvatarImageUrl={ownerSourceProfile.avatarImageUrl}
          shellOverlayOwner={shellOverlayOwner}
          studioVisible={ownerProfileOpen && studioVisible}
          journalKey={identity.keyId}
          profileJournal={ownerProfileOpen && profileJournal?.isConnected ? profileJournal : null}
          returnFromJournal={closeShellOverlay}
          onPlayStateChange={(playState, playerContinuity) => persistPlayState(playState, playerContinuity, continuity)}
          onPrepareCard={(asset, player, options) => prepareWildzIdentityOwnedCard(identity, asset, player, { allowPrompt: options?.allowPrompt === true, speculative: options?.speculative === true })}
          onExportCard={(asset, player, prepared) => prepared && matchesPreparedWildzIdentityOwnedCard(prepared, identity, asset)
            ? savePreparedWildzIdentityOwnedCard(prepared)
            : downloadWildzIdentityOwnedCard(identity, asset, player(asset))}
          onExportVault={() => saveCombinedVault()}
          onPrepareVault={prewarmCombinedVault}
          vaultAdmission={vaultAdmission}
          admittedProofObjects={admittedProofObjects}
          uploadedGiftRef={uploadedGiftRef}
          onRestoreArtifact={claimAndRestoreVaultArtifact}
          onRestoreRoamingCapture={restoreRoamingCapture}
          onOpenStudio={wardrobeScope && identity && campaignCharacter?.identityRef===identity.keyId ? origin => {
            setStudioReturn(wardrobeScope);
            openShellOverlay({kind:"profile",username:"@"+ownerUsername},origin);
          } : undefined}
          onOpenProfile={(origin) => openShellOverlay({ kind: "profile", username: `@${ownerUsername}` }, origin)}
          onOpenMarket={(origin,offerId) => openShellOverlay({ kind: "market",...(offerId?{offerId}:{}) }, origin)}
          onMarketServiceChange={setMarketService}
        /> : null}
        {!worldPainted && <OpeningProgress ref={progressRef} worldKey={worldKey} identityError={identityError} />}
      </div>

      {identity && worldPainted ? <nav aria-hidden={overlay ? true : undefined} className="wildz-utility-dock" inert={overlay ? true : undefined} aria-label="Wildz utilities">
        <button type="button" onClick={() => openShellOverlay({ kind: "profile", username: `@${ownerUsername}` })} aria-label="Open player profile">◉</button>
        <button type="button" onClick={() => openShellOverlay({ kind: "vault" })} aria-label="Open public Vault">◇</button>
        <button type="button" onClick={() => openShellOverlay({ kind: "market" })} aria-label="Open player market">↝</button>
      </nav> : null}

      {overlay || retainedOwnerProfile ? (
        <section className="wildz-shell-overlay" data-surface={overlay?.kind} data-presentation={overlay?.kind === "market" ? marketPresentation : undefined} ref={shellOverlayRef} hidden={!overlay} inert={!overlay ? true : undefined} aria-hidden={!overlay ? true : undefined} role={overlay ? 'dialog' : undefined} aria-modal={overlay ? true : undefined} aria-label={`${overlay?.kind ?? 'profile'} panel`}>
          {overlay?.kind!=='market'?<button type="button" className="wildz-overlay-dismiss" onClick={closeShellOverlay} aria-label="Return to world">
            <span aria-hidden="true">×</span>
          </button>:null}
          {overlay?.kind === "profile" || retainedOwnerProfile ? (viewingOwnProfile ? ownerSourceProfile : remoteProfile) ? <WildzProfileSheet
            key={viewingOwnProfile ? `owner:${identity?.keyId}` : `public:${overlay?.kind === 'profile' ? overlay.username : ''}`}
            active={overlay?.kind === 'profile'}
            profile={(viewingOwnProfile ? ownerSourceProfile : remoteProfile)!}
            vaultAssets={viewingOwnProfile ? ownerPlayState.inventory : undefined}
            raidEvents={viewingOwnProfile ? ownerPlayState.raidEvents : undefined}
            hearttreeReceipts={viewingOwnProfile ? ownerPlayState.hearttreeReceipts : undefined}
            initialSeed={viewingOwnProfile && ownerProfileSeed?.profile.username === ownerSourceProfile.username ? ownerProfileSeed : undefined}
            marketService={marketService && marketService.binding.keyId === identity?.keyId
              && sameWildzPlayerCoordinate(marketService.binding.ownerHandle, ownerUsername) ? marketService : null}
            bodyState={viewingOwnProfile ? readCurrentBodyState : undefined}
            publicationStatus={viewingOwnProfile && ownerPublicationStatus !== "ready" ? "local" : "published"}
            shareEnabled={!viewingOwnProfile || ownerPublicationStatus === "ready"}
            publicationFailure={viewingOwnProfile ? ownerPublicationFailure?.message : undefined}
            onRetryPublication={viewingOwnProfile && profilePublicationReadiness === "ready" ? () => {
              // A retry must be a new publication lifecycle. Waking a worker
              // that already completed can otherwise be a silent no-op.
              publishedProfileRef.current = "";
              setOwnerPublicationFailure(null);
              setProfileRetryRevision((revision) => revision + 1);
            } : undefined}
            publicationMessage={viewingOwnProfile ? ownerPublicationStatus === "ready" ? "Profile is live" : ownerPublicationStatus === "publishing" ? "Syncing profile in the background" : !proofSessionConnected && identity?.localAuthority !== "verified" ? "Saved here · publishes automatically when connected with your Identity Record" : !(character ?? campaignCharacter) ? "Saved here · publishes after your explorer is ready" : "Saved here · syncing will retry automatically" : undefined}
            publishing={ownerPublicationStatus === "publishing"}
            studio={viewingOwnProfile && identity && campaignCharacter ? {
              onStudioVisible:setStudioVisible,
              character: campaignCharacter, identityKey: ownerUsername, keyId: identity.keyId,
              ownerHandle: wardrobeOwner,
              delivering:!!delivery?.preview,
              onSettled:standaloneMarket?undefined:preview=>{
                const scope=wardrobeScope, token={};
                const active=()=>deliveryToken.current===token && continuityRef.current?.session.keyId===identity.keyId;
                deliveryToken.current=token;
                setStudioDelivery({scope,preview,message:"Paid · Previewing your look while the originals arrive."});
                closeShellOverlay();
                return {
                  checkCurrent(){if(!active())throw Error("Reopen this order with the original explorer.");},
                  finish(saved){
                    if(!active())return;
                    deliveryToken.current=null;
                    if(saved){
                      setWorn({scope,look:{...saved,portrait:preview.portrait}});
                      window.dispatchEvent(new Event("wildz:studio:restored:"+identity.keyId));
                    }
                    setStudioDelivery({scope,message:saved?"Originals saved · Your new look is equipped.":
                      "Paid · Reopen Style explorer to finish delivery without paying again."});
                  }
                };
              },
              returning: studioReturn===wardrobeScope ? ()=>setStudioReturn("") : undefined,
              scope: wardrobeScope, equipped, onEquip: look => setWorn({scope: wardrobeScope, look})
            } : undefined}
            galleryOwner={viewingOwnProfile?identity?.keyId:undefined}
            journalHost={viewingOwnProfile && !standaloneMarket && campaignCharacter ? setProfileJournal : undefined}
            editable={viewingOwnProfile}
            signingAvailable={identity?.localAuthority === "verified"}
            onAuthenticateIdentitySeal={activateIdentitySeal}
            identitySaveScope={JSON.stringify([identity?.keyId, identity?.actorId, identityActivationRevision, continuity?.restoreEpoch])}
            onSaveIdentitySeal={saveIdentitySeal}
            onSaveProfile={saveProfileIdentity}
          /> : <div className="wildz-shell-overlay-placeholder" role="status">
            <Image src="/brand/wildz-mark.svg" alt="" width={48} height={48} />
            <strong>{profileStatus === "loading" ? "Finding explorer…" : "Explorer unavailable"}</strong>
            <span>{profileStatus === "missing" || profileStatus === "unpublished" ? "This Wildz profile has not been published yet." : profileStatus === "error" ? "Receiz profile recovery is temporarily unavailable." : "Preparing profile"}</span>
          </div> : null}
          {overlay?.kind === "profile" || !overlay ? null : overlay.kind === "vault" ? <WildzVaultSheet
            cards={ownerSourceProfile.vault}
            title="Card Vault"
            onAddVault={async (file) => {
              const outcome = await claimAndRestoreVaultArtifact(file, () => window.confirm(
                "Add the verified cards to your Vault? Any new ownership record will be saved with the original history."
              ), continuityRef.current?.playState ?? undefined);
              return "giftMessage" in outcome ? outcome.giftMessage : outcome.verifiedAssetIds.length;
            }}
            onClaimBearer={proofSessionConnected ? claimBearerArtifact : undefined}
            onSaveVault={saveCombinedVault}
            savePreparing={combinedVaultPreparing}
          /> : overlay.kind === "market" ? <WildzMarketSheet
            onClose={closeShellOverlay}
            connected={standaloneMarket || identity?.localAuthority === 'verified' || proofSessionConnected}
            initialTab={marketCardReturn ? 'activity' : 'browse'}
            initialOfferId={overlay.offerId}
            initialAssetId={standaloneMarket && !marketCardReturn ? initialMarketAssetId : undefined}
            service={marketService && marketService.binding.keyId === identity?.keyId
              && sameWildzPlayerCoordinate(marketService.binding.ownerHandle, ownerUsername) ? marketService : publicMarketService}
            identityControl={standaloneMarket ? {username:ownerUsername,onImport:activateIdentitySeal} : undefined}
          /> : <div className="wildz-shell-overlay-placeholder">
            <Image src="/brand/wildz-mark.svg" alt="" width={48} height={48} />
            <strong>{overlay.kind}</strong>
            <span>Wildz surface loading</span>
          </div>}
        </section>
      ) : null}
    </main>
  );
}

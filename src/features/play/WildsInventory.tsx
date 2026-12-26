"use client";
import type { WildzPreparedIdentityPlayerVault } from "../../lib/receiz/wildz-prepared-player-vault";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usesMobileFilePicker, wasSaveCancelled } from "./card-download";
import { flushSync } from "react-dom";
import { scheduleAfterPaint } from "./schedule-after-paint";
import styles from "./WildsInventory.module.css";
import { parseWildzMarketUsdInput } from "../market/wildz-market-presentation";
import Link from "next/link";
import QRCode from "qrcode";
import { emitWildsPlaytestEvent } from "./wilds-playtest-events";
import { Icons } from "@/components/icons";
import {MAX_PAGE_OPTIONS, WildsPageJump} from "./WildsPageJump";
import { sortWildzCards, type WildzCardSort } from "./card-sort";
import {
  cardSavePresentation,
  triggerCardHaptic,
  type CardSaveState
} from "./card-save-feedback";
import { creatureForm } from "./creature-catalog";
import {
  createWildsCardSendDraft,
  downloadBlob,
  downloadPreparedCardArtifact,
  preparePortableCardArtifact
} from "./card-export";
import { cardArtifactFingerprint, createPreparedCardArtifactCache } from "./prepared-card-artifact";
import { exactCompanionProgress, type PlayState, type WildsInput } from "./game-state";
import {kaiUPulseToISOString, type KaiKlokMoment} from "./kai-klok-moment";
import type { WildsPlayerVaultPayload, createWildsPlayerVault } from "./wilds-player-vault";
import type { WildzPreparedIdentityOwnedCard } from "@/lib/receiz/wildz-identity-adapter";
import { VaultCardStage } from "./VaultCardStage";
import { WildsCardScene } from "./WildsCardScene";
import { WildsCreatureThumbnail } from "./WildsCreatureThumbnail";
import {WildsRarityGuide} from "./WildsRarityGuide";
import {oddsLabel} from "./wilds-rarity";
import {evolutionAvailable} from "./wilds-evolution-odds";
import {WildsCollectionGuide} from "./WildsCollectionGuide";
import {indexVaultCollection} from "./wilds-collection-guide";
import {trailCard,trailRoster,type TrailFilter} from "./trail-roster";
import {TrailFavorites,useTrailStars} from "./TrailRosterControls";
import {WildsCardFamily} from "./WildsCardFamily";
import { WildsFamilyStudio } from "./WildsFamilyStudio";
import { WildsGrowthPanel } from "./WildsGrowthPanel";
import { CreatureConsciousnessPanel } from "./CreatureConsciousnessPanel";
import { CreatureContinuityPanel } from "./CreatureContinuityPanel";
import type { WildsCrewTravelHistory } from "./WildsCrewTravelJournal";
import {
  clampInventoryPage,
  inventoryPageForAsset,
  inventoryPageSize,
  inventorySwipePageDelta,
  rebaseInventoryPage,
  shouldCaptureInventorySwipe
} from "./inventory-pagination";
import { WildsVerifiedBadge } from "./WildsVerifiedBadge";
import { currentRevision } from "./living-card-proof";
import { isLivingCardAsset } from "./living-card-types";
import { summarizeWildzInventoryImport } from "./inventory-import-result";
import { resolveInventoryDetailSelection } from "./inventory-detail-selection";
import { parseWildzPlayerCoordinate } from "../../lib/receiz/wildz-player-coordinate";
import { ownerCardPublicationOptions } from "./use-public-card-publisher";
import { requireGloballyAvailablePublicWildsCard } from "./public-card-registry";
import { locallyClaimedWildzAssetIds } from "../identity/wildz-ownership-reconciliation";
import { rememberStandaloneWildzCard } from "./standalone-card-handoff";
import { portableCardStatusLabel } from "./portable-card";
import {
  createWildzVaultCardMembershipProof,
  type WildzVaultCardAdmission
} from "@/lib/receiz/wildz-vault-card-admission";
import type {
  WildzCardOnlyConfirmation,
  WildzCommittedArtifactRestore
} from "@/features/identity/wildz-restore";
import { friendlyWildzRestoreError } from "@/features/identity/wildz-restore";

export function WildsInventory({
  initialBreeding = false, buyBeans,
  state,
  ownerReceizId, journalKey, firstName, trailName, crewCustody, admittedProofObjects,
  kaiMoment,
  focusedAssetId,
  automaticPreview = false,
  cardOrder,
  onCardOrderChange,
  playerVault,
  playerVaultInput,
  vaultAdmission,
  onPrepareCard,
  onExportCard,
  onExportVault,
  onInput,
  onListAsset,
  marketListedAssetIds = [],
  onSendGift,
  onRestoreArtifact,
  readCrewHistory
}: {
  initialBreeding?: boolean; buyBeans?:(quantity:number)=>void;
  readCrewHistory?: WildsCrewTravelHistory;
  state: PlayState;
  ownerReceizId: string;
  journalKey?:string;
  admittedProofObjects?: import("../../lib/receiz/wildz-vault-card-admission").WildzAdmittedVaultProofObjects;
  crewCustody?: import("../../lib/receiz/wildz-artifact-codec").WildzCrewCustody | null;
  firstName?: string;
  trailName?: import("./trail-name").TrailName;
  kaiMoment: KaiKlokMoment;
  focusedAssetId: string | null;
  automaticPreview?: boolean;
  cardOrder: WildzCardSort;
  onCardOrderChange: (order: WildzCardSort) => void;
  playerVault: (asset?: PlayState["inventory"][number]) => WildsPlayerVaultPayload;
  playerVaultInput?: (asset?: PlayState["inventory"][number]) => Parameters<typeof createWildsPlayerVault>[0];
  vaultAdmission: WildzVaultCardAdmission;
  onPrepareCard: (asset: PlayState["inventory"][number], player: WildsPlayerVaultPayload | Parameters<typeof createWildsPlayerVault>[0], options?: { speculative?: boolean }) => Promise<WildzPreparedIdentityOwnedCard>;
  onExportCard: (asset: PlayState["inventory"][number], player: (asset?: PlayState["inventory"][number]) => WildsPlayerVaultPayload, prepared?: WildzPreparedIdentityOwnedCard) => Promise<unknown>;
  onExportVault: () => Promise<unknown>;
  onPrepareVault?: () => Promise<unknown>;
  onInput: (input: WildsInput) => void;
  onListAsset?: (asset: PlayState["inventory"][number], priceCents: number) => Promise<PlayState["inventory"][number] | null>;
  marketListedAssetIds?: readonly string[];
  onSendGift?: import("./wallet/wilds-wallet-asset-send").WildsWalletAssetSend;
  onRestoreArtifact: (
    file: File,
    confirmCardOnly: WildzCardOnlyConfirmation,
    currentPlayState: PlayState
  ) => Promise<WildzCommittedArtifactRestore | {giftMessage:string;playState:PlayState}>;
}) {
  const [query, setQuery] = useState("");
  const [rarity, setRarity] = useState("all");
  const [selectedId, setSelectedId] = useState(focusedAssetId ?? state.selectedAssetId ?? state.inventory.at(-1)?.id ?? "");
  const [priceUsd, setPriceUsd] = useState("25.00");
  const [listing, setListing] = useState(false);
  const [listingMessage, setListingMessage] = useState("");
  const [downloadMessage, setDownloadMessage] = useState("");
  const [importMessage, setImportMessage] = useState("");
  const [vaultMessage, setVaultMessage] = useState("");
  const [fusionOpen, setFusionOpen] = useState(initialBreeding);
  useEffect(()=>{
    if (state.lineageReveal) setFusionOpen(false);
  },[state.lineageReveal]);
  const [compact, setCompact] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 820px)").matches);
  const origin = typeof window === "undefined" ? "https://receiz.app" : window.location.origin;
  const [share, setShare] = useState<{id:string; digest:string; qr:string; path:string}>();
  const [publicLinkStatus, setPublicLinkStatus] = useState("");
  const [importing, setImporting] = useState(false);
  const [vaultSaving, setVaultSaving] = useState(false);
  const [cardSaveState, setCardSaveState] = useState<CardSaveState>("idle");
  const [cardSending, setCardSending] = useState(false);
  const [sendTarget, setSendTarget] = useState("");
  const [sendMessage, setSendMessage] = useState("");
  const [speakingAssetId, setSpeakingAssetId] = useState<string | null>(null);
  const [selectedCardAdmissionState, setSelectedCardAdmissionState] = useState<{
    assetId: string;
    admission: ReturnType<typeof createWildzVaultCardMembershipProof>;
  } | null>(null);
  const importInput = useRef<HTMLInputElement>(null);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const suppressCardClick = useRef(false);
  const saveResetTimer = useRef<number | null>(null);
  const sendInFlight = useRef(false);
  const giftAttempt = useRef<{key:string; id:string} | null>(null);
  const cardSaveInFlight = useRef(false);
  const lastPreviewId = useRef<string | undefined>(undefined);
  const preparedIdentityCard = useRef<WildzPreparedIdentityOwnedCard | null>(null);
  const previousFocusedAssetId = useRef(focusedAssetId);
  const playerVaultRef = useRef(playerVaultInput ?? playerVault);
  const selectedCardRef = useRef<PlayState["inventory"][number] | undefined>(undefined);
  // The shell prepares exports in a worker independently of this overlay.
  const prepareCardRef = useRef(onPrepareCard);
  prepareCardRef.current = onPrepareCard;
  const preparedCardArtifacts = useMemo(
    () => createPreparedCardArtifactCache(preparePortableCardArtifact),
    []
  );
  const orderedInventory = useMemo(() => sortWildzCards(state.inventory, cardOrder), [cardOrder, state.inventory]);
  const guide = useMemo(() => indexVaultCollection(orderedInventory), [orderedInventory]);
  const inventoryIds = guide.inventoryIds;
  const stars=useTrailStars(ownerReceizId);
  const [group,setGroup]=useState<TrailFilter>("All");
  const search=useMemo(()=>trailRoster(orderedInventory,state.adventureConditions),[orderedInventory,state.adventureConditions]);
  const filtered=useMemo(()=>search(query,group,stars.ids),[query,group,search,stars.ids]);
  const matches=useMemo(()=>{
    if (rarity==="all" && guide.allKnown) return filtered;
    return filtered.filter(asset=>{
      const form=creatureForm(asset.manifest.formId);
      return !!form && (rarity==="all" || form.rarity===rarity);
    });
  },[filtered,rarity,guide.allKnown]);
  const pageSize = inventoryPageSize(compact);
  const previousPageSize = useRef(pageSize);
  const [page, setPage] = useState(() => focusedAssetId
    ? inventoryPageForAsset(inventoryIds, focusedAssetId, pageSize)
    : 0);
  const pages = Math.max(1, Math.ceil(matches.length / pageSize));
  const pageOptions = useMemo(() => pages > 3 && pages <= MAX_PAGE_OPTIONS ? Array.from({length: pages}, (_, index) =>
    <option key={index} value={index}>{index + 1} / {pages}</option>) : null, [pages]);
  const safePage = clampInventoryPage(page, matches.length, pageSize);
  const visible = matches.slice(safePage * pageSize, safePage * pageSize + pageSize);
  const selectedById = useMemo(() => trailCard(state.inventory,selectedId), [state.inventory, selectedId]);
  const selected = selectedById ?? visible[0] ?? state.inventory[0];
  const liveShare = share && selected?.id === share.id && selected.proof.digest === share.digest ? share : null;
  const qr = liveShare?.qr ?? "";
  const profile = parseWildzPlayerCoordinate(ownerReceizId);
  const selectedArtifactFingerprint = useMemo(() => selected ? cardArtifactFingerprint(selected) : "", [selected]);
  playerVaultRef.current = playerVaultInput ?? playerVault;
  selectedCardRef.current = selected;
  const selectedForm = selected ? creatureForm(selected.manifest.formId) : null;
  const selectedRetired = Boolean(selected && (
    state.adventureConditions[selected.id]?.life === "dead"
    || (isLivingCardAsset(selected) && currentRevision(selected).growth.life?.retired)
  ));
  const next = selectedForm && selectedForm.stage < 3 ? creatureForm(`${selectedForm.familyId}-${selectedForm.stage + 1}`) : null;
  const canEvolve = useMemo(() => !!selected && !!next && evolutionAvailable(selected,next), [selected,next]);
  const cardSave = cardSavePresentation(cardSaveState);
  const cardSaving = cardSave.busy;
  const selectedSpeakingId = selected?.id ?? null;
  const selectedCardAdmission = selectedCardAdmissionState?.assetId === selected?.id
    ? selectedCardAdmissionState.admission
    : null;
  const setSelectedCreatureSpeaking = useCallback((speaking: boolean) => {
    setSpeakingAssetId(speaking ? selectedSpeakingId : null);
  }, [selectedSpeakingId]);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 820px)");
    const update = () => setCompact(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const previous = previousPageSize.current;
    previousPageSize.current = pageSize;
    setPage(current => rebaseInventoryPage(current, previous, pageSize, matches.length));
  }, [matches.length, pageSize]);

  useEffect(() => {
    const priorFocusedAssetId = previousFocusedAssetId.current;
    previousFocusedAssetId.current = focusedAssetId;
    const focusChanged = focusedAssetId !== priorFocusedAssetId;
    setSelectedId((current) => resolveInventoryDetailSelection({
      selectedId: current,
      focusedAssetId,
      previousFocusedAssetId: priorFocusedAssetId,
      inventoryIds
    }));
    if (!focusChanged || !focusedAssetId || !inventoryIds.includes(focusedAssetId)) return;
    setQuery("");
    setRarity("all");
    setGroup("All");
    setPage(inventoryPageForAsset(inventoryIds, focusedAssetId, pageSize));
  }, [focusedAssetId, inventoryIds, pageSize]);

  useEffect(() => {
    setShare(undefined);
    setPublicLinkStatus("");
    const asset = selectedCardRef.current;
    if (!asset) return;
    let active = true;
    let running = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | undefined;
    const prepare = async () => {
      if (!active || running) return;
      if (retry) clearTimeout(retry);
      running = true;
      controller = new AbortController();
      const deadline = setTimeout(() => controller?.abort(), 30_000);
      try {
        if (locallyClaimedWildzAssetIds(window.localStorage, ownerReceizId, [asset.id]).length) {
          setPublicLinkStatus("Public link becomes available after transfer sync.");
          retry = setTimeout(() => void prepare(), 30_000);
          return;
        }
        const options = await ownerCardPublicationOptions(asset, ownerReceizId, crewCustody, admittedProofObjects).catch(error => {
          if (!(error instanceof Error) || error.message !== "wildz_card_identity_seal_required") throw error;
          return { profileHandle: ownerReceizId, proofObjects: admittedProofObjects, readOnly: true };
        });
        if (!active) return;
        const record = await requireGloballyAvailablePublicWildsCard(asset, globalThis.fetch, { ...options, signal: controller.signal });
        if (!active) return;
        setPublicLinkStatus("");
        try {
          const value = await QRCode.toDataURL(record.sourceUrl, { errorCorrectionLevel: "M", margin: 4, width: 160 });
          if (active) setShare({id:asset.id,digest:asset.proof.digest,qr:value,path:new URL(record.sourceUrl).pathname});
        } catch {
          if (active) setPublicLinkStatus("Public link is live. QR preview could not load.");
        }
      } catch (error) {
        if (active) {
          const reason = error instanceof Error ? error.message : "";
          setPublicLinkStatus(navigator.onLine === false ? "Offline · Sharing will resume when connected."
            : reason === "wildz_card_identity_seal_required" ? "Connect your Receiz ID to share this revision."
            : reason === "wildz_public_card_owner_mismatch" ? "Check the active owner before sharing this card."
            : reason === "wildz_public_card_verification_failed" ? "This revision did not pass the proof check."
            : "Syncing the latest revision. The share QR will appear here when ready.");
          retry = setTimeout(() => void prepare(), 30_000);
        }
      } finally {
        clearTimeout(deadline);
        running = false;
      }
    };
    const wake = () => void prepare();
    window.addEventListener("online", wake);
    const cancelPreparation = scheduleAfterPaint(() => void prepare());
    return () => { cancelPreparation(); active = false; controller?.abort(); if (retry) clearTimeout(retry); window.removeEventListener("online", wake); };
  }, [ownerReceizId, selected?.id, selected?.proof.digest, crewCustody, admittedProofObjects]);

  useEffect(() => {
    setCardSaveState("idle");
    setDownloadMessage("");
  }, [selected?.id]);

  useEffect(() => {
    setSelectedCardAdmissionState(null);
    if (!selected) return;
    const cancelPreparation = scheduleAfterPaint(() => {
      try {
        setSelectedCardAdmissionState({
          assetId: selected.id,
          admission: createWildzVaultCardMembershipProof(vaultAdmission, selected)
        });
      } catch {
        setSelectedCardAdmissionState(null);
      }
    });
    return cancelPreparation;
  }, [selected, vaultAdmission]);

  useEffect(() => {
    preparedIdentityCard.current = null;
  }, [ownerReceizId, selected?.id, selectedArtifactFingerprint, selectedRetired]);

  const breeding = fusionOpen || Boolean(state.lineageReveal);
  const automaticLeader = automaticPreview && selected?.id === focusedAssetId;
  useEffect(() => {
    const selectedCard = selectedCardRef.current;
    if (!selectedCard || selectedRetired || breeding || preparedIdentityCard.current) {
      return;
    }
    // A direct card visit warms immediately. A menu visit merely displays
    // the leader while the player decides what to do. Save bypasses this timer.
    const switched = lastPreviewId.current !== undefined && lastPreviewId.current !== selectedCard.id;
    lastPreviewId.current = selectedCard.id;
    // A prolific parent's file carries every revision and can be many MB.
    // Let quick visits pass without starting a speculative full export.
    const deepHistory = isLivingCardAsset(selectedCard) && selectedCard.manifest.revisions.length >= 32;
    let active = true;
    const cancelPreparation = scheduleAfterPaint(() => {
      if (!active || cardSaveInFlight.current || selectedCardRef.current?.id !== selectedCard.id) return;
      // Pass raw state so exact artifact reuse precedes payload normalization/hash.
      // Keep cold preparation outside the overlay's opening frame.
      void Promise.resolve().then(() => prepareCardRef.current(selectedCard, playerVaultRef.current(selectedCard), { speculative: true }))
        .then((artifact) => {
          if (!active || artifact.assetId !== selectedCard.id) return;
          preparedIdentityCard.current = artifact;
        })
        .catch(() => {
          // Encrypted identities and transient preparation failures retain the
          // original click-time export rail.
        });
    }, window, deepHistory || automaticLeader ? 2_000 : switched ? 360 : 0);
    return () => { cancelPreparation(); active = false; };
  }, [ownerReceizId, selected?.id, selectedArtifactFingerprint, selectedRetired, breeding, automaticLeader]);

  useEffect(() => () => {
    if (saveResetTimer.current !== null) window.clearTimeout(saveResetTimer.current);
  }, []);

  const inspectHeldCard = (id: string) => {
    setQuery("");
    setRarity("all");
    setGroup("All");
    setPage(inventoryPageForAsset(inventoryIds, id, pageSize));
    setSelectedId(id);
  };
  const changePage = (nextPage: number) => setPage(clampInventoryPage(nextPage, matches.length, pageSize));
  const endSwipe = (
    target: HTMLElement,
    pointerId: number,
    end: Readonly<{ x: number; y: number }>
  ) => {
    const start = swipeStart.current;
    swipeStart.current = null;
    const pageDelta = start ? inventorySwipePageDelta(start, end) : 0;
    if (target.hasPointerCapture?.(pointerId)) target.releasePointerCapture(pointerId);
    if (!pageDelta) return;
    suppressCardClick.current = true;
    changePage(page + pageDelta);
  };
  const sendPortableCardToTarget = async () => {
    if (!selected || selectedRetired || sendInFlight.current) return;
    sendInFlight.current = true;
    setCardSending(true);
    setSendMessage("Preparing verified card send package…");
    try {
      const draft = createWildsCardSendDraft(selected, sendTarget, origin);
      if (draft.target.kind === "receiz-username" && onSendGift) {
        if (!window.confirm(`Offer ${selected.manifest.name} to ${draft.target.label}? They can accept the gift in Wildz. Your companion stays with you until the transfer is verified.`)) {
          setSendMessage("");
          return;
        }
        const {createWildsWalletAssetSendReview} = await import("./wallet/wilds-wallet-asset-send");
        if (selectedCardRef.current?.id !== selected.id || selectedCardRef.current.proof.digest !== selected.proof.digest)
          throw Error("Choose the companion again before sending.");
        const key = JSON.stringify([ownerReceizId,selected.id,selected.proof.digest,draft.target.value]);
        if (giftAttempt.current?.key !== key) giftAttempt.current = {key,id:`wallet:asset-send:${crypto.randomUUID()}`};
        const review = createWildsWalletAssetSendReview({
          id:selected.id, label:selected.manifest.name, quantity:1,
          asset:{kind:"creature",assetId:selected.id}
        },draft.target.value,1,giftAttempt.current.id,ownerReceizId);
        const result = await onSendGift(review.request);
        setSendMessage(result.message);
        return;
      }
      const artifact = await preparedCardArtifacts.prepare(selected);
      const blob = new Blob([artifact.bytes.slice().buffer], { type: artifact.mimeType });
      const file = new File([blob], artifact.filename, { type: artifact.mimeType });
      const shareData: ShareData = {
        title: draft.title,
        text: draft.text,
        url: draft.url,
        files: [file]
      };
      if (navigator.share && (!navigator.canShare || navigator.canShare(shareData))) {
        await navigator.share(shareData);
        setSendMessage(`Card send package opened for ${draft.target.label}.`);
        return;
      }
      downloadBlob(blob, artifact.filename);
      if (draft.href.startsWith("mailto:")) {
        window.location.href = draft.href;
        setSendMessage(`Card image downloaded. Email compose opened for ${draft.target.label}. Attach the downloaded image if your mail app did not attach it automatically.`);
        return;
      }
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(draft.text);
        setSendMessage(`Card image downloaded. Send text copied for ${draft.target.label}.`);
        return;
      }
      setSendMessage(`Card image downloaded. Send it to ${draft.target.label} with this link: ${draft.url}`);
    } catch (error) {
      setSendMessage(error instanceof Error ? `Card send failed: ${error.message}` : "Card send failed. Try again.");
    } finally {
      sendInFlight.current = false;
      setCardSending(false);
    }
  };

  const saveVerifiedVault = async () => {
    setVaultSaving(true);
    setVaultMessage(usesMobileFilePicker()?"Opening your Vault save panel…":"Preparing your Vault…");
    try {
      await onExportVault();
      setVaultMessage(usesMobileFilePicker() ? "Signed Vault opened in your device save panel for Photos, Files, or sharing." : "Vault download requested. Check your downloads.");
    } catch (error) {
      setVaultMessage(wasSaveCancelled(error) ? "Save cancelled. Your Vault is still here." : "Couldn’t save your Vault. Try again.");
    } finally {
      setVaultSaving(false);
    }
  };

  const saveVerifiedCard = async (asset: PlayState["inventory"][number]) => {
    if (cardSaveInFlight.current) return;
    cardSaveInFlight.current = true;
    emitWildsPlaytestEvent("card-save", "start");
    if (saveResetTimer.current !== null) window.clearTimeout(saveResetTimer.current);
    triggerCardHaptic("press");
    try {
      flushSync(() => {
        setCardSaveState("saving");
        setDownloadMessage(usesMobileFilePicker()?cardSavePresentation("saving").message:"Preparing your card…");
      });
      const prepared = preparedIdentityCard.current?.assetId === asset.id
        && preparedIdentityCard.current.cardFingerprint === (asset === selected ? selectedArtifactFingerprint : cardArtifactFingerprint(asset))
        ? preparedIdentityCard.current
        : undefined;
      // Cold preparation can hash a large player snapshot. Paint the first tap's
      // feedback before that work; ready files retain synchronous user activation.
      if (!prepared) await new Promise<void>(resolve => { scheduleAfterPaint(resolve); });
      await onExportCard(asset, playerVault, prepared);
      emitWildsPlaytestEvent("card-save", "success");
      setCardSaveState("success");
      setDownloadMessage(usesMobileFilePicker()?cardSavePresentation("success").message:"Card download requested. Check your downloads.");
      triggerCardHaptic("success");
      saveResetTimer.current = window.setTimeout(() => {
        setCardSaveState("idle");
        saveResetTimer.current = null;
      }, 2_400);
    } catch (error) {
      emitWildsPlaytestEvent("card-save", "failure");
      if(wasSaveCancelled(error)){
        setCardSaveState("idle");
        setDownloadMessage("Save cancelled. Your card is still in the Vault.");
        return;
      }
      setCardSaveState("error");
      triggerCardHaptic("error");
      const setupRequired = error instanceof Error && /^(wildz_local_signer_setup_failed|offline_seal_enrollment|offline_seal_certificate_invalid|KAI_RECONNECT_REQUIRED)/.test(error.message);
      setDownloadMessage(setupRequired
        ? "Connect once to finish setting up this device, then try Save again. Your card is still in the Vault."
        : "Couldn’t save this card. It’s still in your Vault. Try again.");
    } finally {
      cardSaveInFlight.current = false;
    }
  };

  return (
    <section className="wilds-inventory" aria-label="Portable creature card inventory">
      <header className="wilds-vault-compact-header">
        <div><h3>Wilds Inventory</h3><p>{matches.length} of {state.inventory.length} sealed cards</p>{state.quarantinedInventory?.length ? <p role="status">Retirement verification pending: {state.quarantinedInventory.map(card => card.manifest.name).join(", ")}. Their complete records are preserved in your saves and unavailable for play.</p> : null}</div>
        <div className="wilds-vault-actions">
          <button aria-busy={importing} aria-label="Import card or vault" className={`wilds-import-card wilds-action-feedback${importing ? " wilds-action-busy" : ""}`} disabled={importing} onClick={() => {
            if (!importInput.current) return;
            importInput.current.value = "";
            importInput.current.click();
          }} title="Import card or vault" type="button">
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3v11m0-11L8 7m4-4 4 4M5 13v6h14v-6" /></svg>
            <span>Import card or vault</span>
          </button>
          <button
            aria-label="Save verified vault"
            aria-busy={vaultSaving}
            className={`wilds-import-card vault wilds-action-feedback${vaultSaving ? " wilds-action-busy" : ""}`}
            disabled={!state.inventory.length || vaultSaving}
            onClick={() => { void saveVerifiedVault(); }}
            title="Save verified vault"
            type="button"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 6h16v13H4zM8 6V4h8v2m-4 3v6m0 0-3-3m3 3 3-3" /></svg>
            <span>Save verified vault</span>
          </button>
          <button aria-label="Fuse cards" className="wilds-import-card fusion wilds-action-feedback" aria-expanded={fusionOpen} onClick={() => setFusionOpen((value) => !value)} title="Fuse cards" type="button">
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 7h5l2 3 2-3h5M5 17h5l2-3 2 3h5" /></svg>
            <span>{fusionOpen ? "Close breeding" : "Breed cards"}</span>
          </button>
        </div>
        <input
          ref={importInput}
          accept="image/png,.png,.receized.png,.receizbundle,application/vnd.receiz.bundle+json,application/json,application/octet-stream,.receizvault,application/vnd.receiz.vault+zip,application/zip"
          className="wilds-import-input"
          disabled={importing}
          multiple
          onChange={async (event) => {
            const input = event.currentTarget;
            const files = Array.from(event.currentTarget.files ?? []);
            let imported = 0;
            let updated = 0;
            const preserved = new Set<string>();
            const giftMessages: string[] = [];
            let rejected = 0;
            let rejectionMessage = "";
            let currentPlayState = state;
            setImportMessage(files.length ? "Verifying and adding to your Vault…" : "");
            setImporting(true);
            try {
              for (const file of files) {
                try {
                  const outcome = await onRestoreArtifact(file, () => window.confirm(
                    "Add every verified card from this file to the current Vault? The proven card history stays intact, and bearer ownership reconciles through Receiz when connected."
                  ), currentPlayState);
                  if ("giftMessage" in outcome) {
                    currentPlayState = outcome.playState;
                    giftMessages.push(outcome.giftMessage);
                    continue;
                  }
                  const summary = summarizeWildzInventoryImport(currentPlayState, outcome);
                  currentPlayState = outcome.playState;
                  imported += summary.addedAssetIds.length;
                  updated += summary.updatedAssetIds.length;
                  for (const assetId of outcome.quarantinedAssetIds ?? []) preserved.add(assetId);
                  const selected = [...summary.addedAssetIds, ...summary.updatedAssetIds].at(-1);
                  if (selected) setSelectedId(selected);
                } catch (cause) {
                  rejected += 1;
                  if (!rejectionMessage) rejectionMessage = friendlyWildzRestoreError(cause);
                }
              }
            } finally {
              input.value = "";
              setImporting(false);
            }
            setImportMessage(imported || updated || preserved.size || giftMessages.length
              ? [
                  ...giftMessages,
                  imported ? `${imported} verified card${imported === 1 ? "" : "s"} added` : "",
                  updated ? `${updated} verified card${updated === 1 ? "" : "s"} updated` : "",
                  preserved.size ? `${preserved.size} retirement record${preserved.size === 1 ? "" : "s"} preserved; verification pending` : "",
                  rejected ? `${rejected} rejected` : ""
                ].filter(Boolean).join(" · ") + "."
              : rejectionMessage || "No card was added. Choose a Receiz sealed card, vault image, or Receiz Vault package.");
          }}
          type="file"
        />
        {importMessage ? <p className="wilds-import-message" role="status">{importMessage}</p> : null}
        {vaultMessage ? <p className="wilds-import-message" role="status">{vaultMessage}</p> : null}
      </header>
      {fusionOpen && selected && <WildsFamilyStudio owner={ownerReceizId} custody={crewCustody} buyBeans={buyBeans} state={state} first={selected} chooseFirst={inspectHeldCard}
        now={Date.parse(kaiUPulseToISOString(kaiMoment.uPulse))}
        create={pair=>onInput({ type: "fuse-cards", ...pair, fusedAt:kaiUPulseToISOString(kaiMoment.uPulse) })}/>}
      <div className="wilds-inventory-toolbar">
        <input aria-label="Search creature cards" onChange={(event) => { setQuery(event.target.value); setPage(0); }} placeholder="Name, trait, habitat, ability…" type="search" value={query} />
        <select aria-label="Filter card rarity" onChange={(event) => { setRarity(event.target.value); setPage(0); }} value={rarity}>
          <option value="all">All rarities</option><option value="trail">Trail</option><option value="uncommon">Uncommon</option><option value="rare">Rare</option><option value="mythic">Mythic</option><option value="eternal">Eternal</option>
        </select>
        <select aria-label="Sort card vault" onChange={(event) => { onCardOrderChange(event.target.value as WildzCardSort); setPage(0); }} value={cardOrder}>
          <option value="rarity">Rarity</option>
          <option value="newest">Newest</option>
          <option value="oldest">Oldest</option>
        </select>
      </div>
      <TrailFavorites stars={stars} selected={selected} filter={group} change={value=>{setGroup(value);setPage(0);}}/>
      <WildsRarityGuide />
      <WildsCollectionGuide guide={guide} onInspect={inspectHeldCard} />
      <div className="wilds-inventory-layout">
        <div
          className="wilds-inventory-page"
          onLostPointerCapture={event => { if (event.target === event.currentTarget) swipeStart.current = null; }}
          onPointerCancel={() => { swipeStart.current = null; }}
          onPointerDown={(event) => {
            swipeStart.current = { x: event.clientX, y: event.clientY };
            suppressCardClick.current = false;
            // Capturing a tap on the grid itself retargets the click away from the card.
            if (event.target instanceof Element && event.target.closest("button,select,input")) return;
            try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* Pointer capture is optional. */ }
          }}
          onPointerMove={(event) => {
            if (!swipeStart.current) return;
            if (
              shouldCaptureInventorySwipe(swipeStart.current, { x: event.clientX, y: event.clientY })
              && !event.currentTarget.hasPointerCapture(event.pointerId)
            ) event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerUp={(event) => endSwipe(
            event.currentTarget,
            event.pointerId,
            { x: event.clientX, y: event.clientY }
          )}
          role="region"
          aria-label={`Vault page ${safePage + 1} of ${pages}`}
        >
        <div className="wilds-inventory-grid">
          {visible.map((asset) => {
            const form = creatureForm(asset.manifest.formId)!;
            const cardProgress = exactCompanionProgress(state, asset);
            const retired = state.adventureConditions[asset.id]?.life === "dead"
              || (isLivingCardAsset(asset) && Boolean(currentRevision(asset).growth.life?.retired));
            return <button aria-pressed={selected?.id === asset.id} className={retired ? "is-retired" : ""} key={asset.id} onClick={() => { if (suppressCardClick.current) { suppressCardClick.current = false; return; } flushSync(() => setSelectedId(asset.id)); }} type="button">
              <WildsCreatureThumbnail asset={asset} className="wilds-vault-creature-art" asImage />
              <span className="wilds-vault-card-copy">
                <span className="wilds-inventory-card-xp">{cardProgress.xp} XP</span>
                <strong className="wilds-creature-name"><span>{asset.manifest.name}</span><WildsVerifiedBadge /></strong>
                <small>Lv. {cardProgress.level} · Stage {form.stage} · {form.rarity} · {oddsLabel(form.rarity)} · Bond {cardProgress.bond}</small>
                <b>{retired ? "Retired memorial · permanently unplayable" : `${asset.manifest.stats.power} PWR · ${portableCardStatusLabel(asset.status)}`}</b>
              </span>
            </button>;
          })}
          {!visible.length ? <p className="wilds-inventory-empty">No collected cards match this search.</p> : null}
        </div>
        <div className="wilds-vault-page-controls" aria-label="Vault pages">
          <button aria-label="Previous vault page" disabled={safePage === 0} onClick={() => changePage(safePage - 1)} type="button"><Icons.chevronLeft aria-hidden="true" size={17} /></button>
          {pages > MAX_PAGE_OPTIONS ? <WildsPageJump label="Vault page" pages={pages} page={safePage} onPage={changePage} /> : pageOptions ? <select className="wilds-vault-page-picker" aria-label="Vault page" value={safePage}
            onChange={event => changePage(Number(event.target.value))}>{pageOptions}</select> :
          <div className="wilds-vault-page-dots">
            {Array.from({ length: pages }, (_, index) => <button aria-label={`Go to vault page ${index + 1}`} aria-pressed={safePage === index} key={index} onClick={() => changePage(index)} type="button"><span /></button>)}
          </div>}
          <button aria-label="Next vault page" disabled={safePage + 1 >= pages} onClick={() => changePage(safePage + 1)} type="button"><Icons.chevronRight aria-hidden="true" size={17} /></button>
        </div>
        </div>
        {selected && selectedForm ? (
          <aside className={`wilds-inventory-detail${selectedRetired ? " is-retired" : ""}`}>
            <div className={`wilds-selected-card-stage${cardSaveState === "success" ? " is-secured" : ""}`}>
              <VaultCardStage defer={compact && automaticPreview} name={selected.manifest.name}>
                {selectedRetired ? <div className="wilds-vault-card-memorial"><WildsCardScene onSaveProof={() => saveVerifiedCard(selected)} asset={selected} condition={state.adventureConditions[selected.id]} origin={origin} qr={qr} speaking={false} deferBack tapToFlip /><strong>Retired memorial · swipe to view death record</strong></div> : <WildsCardScene onSaveProof={() => saveVerifiedCard(selected)} asset={selected} condition={state.adventureConditions[selected.id]} origin={origin} qr={qr} speaking={speakingAssetId === selected.id} deferBack tapToFlip />}
              </VaultCardStage>
              {cardSaveState === "success" ? <span aria-hidden="true" className="wilds-card-save-celebration"><i /><i /><i /><i /></span> : null}
            </div>
            <div className="wilds-inventory-actions">
              <button
                aria-busy={cardSaving}
                aria-label={selectedRetired ? "Memorial card cannot be saved" : cardSave.button}
                className={`button button-outline wilds-action-feedback wilds-save-card-button${cardSaving ? " wilds-action-busy" : ""}`}
                data-state={cardSaveState}
                disabled={cardSaving || selectedRetired}
                onClick={() => { void saveVerifiedCard(selected); }}
                type="button"
              >
                {cardSaveState === "success" ? <Icons.check aria-hidden="true" size={17} /> : <Icons.seal aria-hidden="true" size={17} />}
                <span>{selectedRetired ? "Memorial card cannot be saved" : cardSave.button}</span>
              </button>
              <button className="button button-primary" disabled={selectedRetired || state.selectedAssetId === selected.id} onClick={() => onInput({ type: "select-asset", assetId: selected.id })} type="button">{selectedRetired ? "Retired · cannot enter game" : state.selectedAssetId === selected.id ? "Active deck leader" : "Set as active deck leader"}</button>
              {downloadMessage ? <p aria-live="polite">{downloadMessage}</p> : null}
              <Link className={styles.openCard} prefetch={false} href={liveShare?.path ?? `${profile ? "/u/" + profile.actorId : ""}/cards/${encodeURIComponent(selected.id)}`} onClick={() => { rememberStandaloneWildzCard(selected); }}>Open standalone card page</Link>
            </div>
            {publicLinkStatus ? <div role="status" className={`wilds-card-public-link-status ${styles.publicLinkStatus}`}><Icons.external aria-hidden="true" size={18} /><div><strong>Public sharing link</strong><span>{publicLinkStatus}</span></div></div> : null}
            <WildsCardFamily key={`family:${selected.id}`} card={selected} inventory={orderedInventory} onInspect={inspectHeldCard} />
            <WildsGrowthPanel
              key={`growth:${selected.id}`} asset={selected} retired={selectedRetired}
              catalystIds={state.ascensionCatalysts}
              now={kaiUPulseToISOString(kaiMoment.uPulse)}
              cooldown={state.bondCooldowns[selected.id]}
              resting={["camp","bed","sleep"].includes(state.playerBreaths?.mode ?? "")}
              onLead={state.selectedAssetId === selected.id ? undefined : () => onInput({type:"select-asset", assetId:selected.id})}
              energy={state.energy}
              lastAction={state.actionHistory?.at(-1)}
              onTrain={() => onInput({type:"train", assetId:selected.id, cardId:selected.manifest.familyId, at:new Date().toISOString()})}
              onRest={() => onInput({type:"rest", at:new Date().toISOString()})}
              onEvolve={canEvolve ? () => onInput({ type: "evolve", assetId: selected.id, evolvedAt: new Date().toISOString() }) : undefined}
              onAscend={() => onInput({ type: "ascend-card", assetId: selected.id, at: new Date().toISOString() })}
              progress={state.livingProgress[selected.id] ?? null}
            />
            <CreatureConsciousnessPanel
              firstName={firstName} trailName={trailName}
              asset={selected}
              ownerReceizId={ownerReceizId} journalKey={journalKey}
              kaiMoment={kaiMoment}
              playerPosition={state.player}
              journeyMemories={state.journeyJournal?.ownerId === ownerReceizId ? state.journeyJournal.memories : undefined}
              cardAdmission={selectedCardAdmission}
              disabled={selectedRetired}
              onObserved={(turn) => onInput({ type: "record-creature-observation", turn })}
              onSpeakingChange={setSelectedCreatureSpeaking}
            />
            <CreatureContinuityPanel asset={selected} beans={state.beans} disabled={selectedRetired} onInput={onInput} readCrewHistory={readCrewHistory} />
            <div className="wilds-inventory-actions">
              <div className="wilds-card-send-control">
                <label>
                  <span>Send card</span>
                  <input
                    aria-label="Receiz username or email to send this card"
                    autoCapitalize="none"
                    autoCorrect="off"
                    inputMode="email"
                    onChange={(event) => setSendTarget(event.target.value)}
                    placeholder="@username or email"
                    type="text"
                    value={sendTarget}
                  />
                </label>
                <button
                  aria-busy={cardSending}
                  className={`button button-outline wilds-action-feedback${cardSending ? " wilds-action-busy" : ""}`}
                  disabled={selectedRetired || cardSending || !sendTarget.trim()}
                  onClick={() => {
                    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
                    void sendPortableCardToTarget();
                  }}
                  type="button"
                >{cardSending ? "Preparing…" : "Send card"}</button>
              </div>
              {onListAsset && selected.status !== "listed" && !marketListedAssetIds.includes(selected.id) ? (
                <div className="wilds-listing-control">
                  <label>List price <span>$</span><input aria-label="Wilds card listing price" inputMode="decimal" min="0.01" onChange={(event) => setPriceUsd(event.target.value)} step="0.01" type="number" value={priceUsd} /></label>
                  <button
                    className="button button-outline"
                    disabled={selectedRetired || listing || !parseWildzMarketUsdInput(priceUsd) || BigInt(parseWildzMarketUsdInput(priceUsd) ?? "0") > 1_000_000_000n}
                    onClick={async () => {
                      const cents = parseWildzMarketUsdInput(priceUsd);
                      if (!cents || BigInt(cents) > 1_000_000_000n) return;
                      setListing(true);
                      setListingMessage("Checking the current creature source…");
                      try {
                        const listed = await onListAsset(selected, Number(cents));
                        if (!listed?.synchronizedAt) {
                          setListingMessage("Check this same listing in Market before trying another sale.");
                          return;
                        }
                        if (listed.status === "listed") onInput({ type: "mark-listed", assetId: selected.id, synchronizedAt: listed.synchronizedAt });
                        setListingMessage("Listed in Market.");
                      } catch (cause) {
                        setListingMessage(cause instanceof Error ? cause.message : "Check this same listing in Market.");
                      } finally {
                        setListing(false);
                      }
                    }}
                    type="button"
                  >{listing ? "Verifying…" : "Verify + list on Exchange"}</button>
                </div>
              ) : selected.status === "listed" || marketListedAssetIds.includes(selected.id) ? <span className="wilds-apex-label">Listed in Market</span> : null}
              {sendMessage ? <p aria-live="polite">{sendMessage}</p> : null}
              {listingMessage ? <p aria-live="polite">{listingMessage}</p> : null}
            </div>

          </aside>
        ) : null}
      </div>
      <footer><span>Page {safePage + 1} of {pages}</span></footer>
    </section>
  );
}

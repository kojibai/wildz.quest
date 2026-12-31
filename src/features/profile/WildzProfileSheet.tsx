"use client";
import { passkeyButtonEnabled, recoverAppIdentity } from "../../lib/receiz/app-identity-recovery";
import { useGalleryCards } from "./use-gallery-cards";
import { WildzPrintGallery } from "./WildzPrintGallery";
import { friendlyWildzRestoreError } from "../identity/wildz-restore";
import { useIdentitySealDownload } from "./use-identity-seal-download";

import { publicWildzProfilePath, type PublicWildzProfile } from "@/features/profile/public-profile";
import NextLink from "next/link";
import type { PortableCardAsset } from "@/features/play/portable-card";
import type { WildzProfilePageSeed } from "./profile-page-seed";
import type { WildzMarketServiceV128 } from "../market/wildz-market-service-v128";
import { BattleProofs } from "./BattleProofs";
import type { BattleOutcome, ProfileBattleHistory } from "./profile-battle-record";
import { WildzProfileVaultGallery, type BattleCardReader } from "./WildzProfileVaultGallery";
import { WildsBodyReadout } from '../play/command-center/WildsBodyReadout';
import { useWildsBodyReadout, type WildsBodyReadoutInput } from '../play/use-wilds-body-readout';
import { createPrewarmedPanel } from "../play/prewarmed-panel";
import { EditionWelcome } from "../wardrobe/EditionWelcome";
import type { Piece } from "../wardrobe/styles";
import type { StudioProps } from "../wardrobe/ExplorerStudio";
import { BookOpen, Shirt, Camera, Check, CloudUpload, Download, FolderOpen, Link, Pencil, Share2, Upload, X } from "lucide-react";
import Image from "next/image";
import { memo, useEffect, useRef, useState, type ReactNode } from "react";
import {
  copyWildzProfileLink,
  shareWildzProfile,
  type WildzSharePort,
  type WildzShareResult
} from "./profile-sharing";

async function profileImageFromFile(file: File) {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 8 * 1024 * 1024) throw new Error("Choose a smaller photo from your gallery.");
  const source = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new window.Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("That image could not be read."));
      element.src = source;
    });
    const size = Math.min(384, Math.max(1, image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("That image could not be prepared.");
    const scale = Math.max(size / image.naturalWidth, size / image.naturalHeight);
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    context.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
    const encoded = canvas.toDataURL("image/webp", .82);
    if (encoded.length > 220_000) throw new Error("Choose a simpler or smaller image.");
    return encoded;
  } finally {
    URL.revokeObjectURL(source);
  }
}

const { Panel: Studio } = createPrewarmedPanel(() => import("../wardrobe/ExplorerStudio").then(module => module.default));

export const WildzProfileSheet = memo(function WildzProfileSheet({ galleryOwner,journalHost, standalone, explorerPreview, studio, profile, vaultAssets, raidEvents, hearttreeReceipts, initialSeed, marketService, bodyState, active = true, publicationStatus = "published", shareEnabled = true, editable = false, signingAvailable = true, identitySaveScope, onAuthenticateIdentitySeal, onSaveIdentitySeal, onSaveProfile, publishing = false, publicationMessage, publicationFailure, onRetryPublication }: {
  galleryOwner?:string;
  journalHost?:(host:HTMLDivElement|null)=>void;
  standalone?: boolean;
  explorerPreview?: ReactNode;
  studio?: StudioProps;
  profile: PublicWildzProfile;
  initialSeed?: WildzProfilePageSeed;
  marketService?: WildzMarketServiceV128 | null;
  active?: boolean;
  publishing?: boolean;
  publicationMessage?: string;
  publicationFailure?: string;
  onRetryPublication?: () => void;
  vaultAssets?: readonly PortableCardAsset[];
  raidEvents?: ProfileBattleHistory["raidEvents"];
  hearttreeReceipts?: ProfileBattleHistory["hearttreeReceipts"];
  bodyState?: WildsBodyReadoutInput;
  publicationStatus?: "local" | "published";
  shareEnabled?: boolean;
  editable?: boolean;
  signingAvailable?: boolean;
  onAuthenticateIdentitySeal?: (file: File) => Promise<void>;
  identitySaveScope?: string;
  onSaveIdentitySeal?: () => Promise<File>;
  onSaveProfile?: (input: { username: string; displayName: string; avatarImageUrl: string | null }) => Promise<void>;
}) {
  const galleryCards = useGalleryCards(profile,active && !vaultAssets && !editable);
  const battleReader = useRef<BattleCardReader | null>(null);
  const [battle, setBattle] = useState<BattleOutcome | null>(null);
  useEffect(() => { if (!active) setBattle(null); }, [active]);
  const journal=useRef<HTMLDialogElement>(null);
  const pages=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if (!active && journal.current?.open) journal.current.close();
  },[active]);
  const body = useWildsBodyReadout(active ? bodyState : undefined);
  const [shareResult, setShareResult] = useState<WildzShareResult | null>(null);
  const [profileLinkAction, setProfileLinkAction] = useState<{ kind: "share" | "copy"; phase: "working" | "success" | "error" } | null>(null);
  const [publicationDetailsOpen, setPublicationDetailsOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draftUsername, setDraftUsername] = useState(profile.username.replace(/^@/, ""));
  const [draftDisplayName, setDraftDisplayName] = useState(profile.displayName);
  const [draftAvatar, setDraftAvatar] = useState(profile.avatarImageUrl);
  const [editMessage, setEditMessage] = useState("");
  const sealDownload = useIdentitySealDownload(active && editable && signingAvailable, identitySaveScope ?? profile.username, onSaveIdentitySeal);
  const identitySealSaving = sealDownload.busy;
  const [restore, setRestore] = useState<{ phase: "idle" | "working" | "success" | "error"; message: string } | null>(null);
  const identityAuthenticating = restore?.phase === "working";
  const savePhase = restore ? "idle" : sealDownload.phase;
  const startSaveFeedback = () => {
    setShareResult(null);
    if (!identityAuthenticating) setRestore(null);
  };
  const identityInputRef = useRef<HTMLInputElement>(null);
  const profileLinkFeedbackTimerRef = useRef<number | null>(null);
  useEffect(() => () => {
    if (profileLinkFeedbackTimerRef.current !== null) window.clearTimeout(profileLinkFeedbackTimerRef.current);
  }, []);
  const copyProfileText = async (value: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        return;
      }
    } catch {
      // iOS/PWA clipboard permissions can reject despite a direct user tap.
    }
    const field = document.createElement("textarea");
    field.value = value;
    field.readOnly = true;
    field.setAttribute("aria-hidden", "true");
    field.style.position = "fixed";
    field.style.inset = "0 auto auto -9999px";
    field.style.opacity = "0";
    document.body.appendChild(field);
    try {
      field.focus({ preventScroll: true });
      field.select();
      field.setSelectionRange(0, field.value.length);
      if (!document.execCommand("copy")) throw new Error("wildz_profile_copy_unavailable");
    } finally {
      field.remove();
    }
  };
  const browserPort = (): WildzSharePort => ({
    share: typeof navigator.share === "function" ? (data) => navigator.share(data) : undefined,
    clipboard: { writeText: copyProfileText }
  });
  const runProfileLinkAction = async (kind: "share" | "copy") => {
    if (profileLinkAction?.phase === "working") return;
    if (profileLinkFeedbackTimerRef.current !== null) window.clearTimeout(profileLinkFeedbackTimerRef.current);
    setProfileLinkAction({ kind, phase: "working" });
    const result = kind === "share"
      ? await shareWildzProfile({
        port: browserPort(),
        username: profile.username,
        displayName: profile.displayName,
        origin: window.location.origin
      })
      : await copyWildzProfileLink({
        port: browserPort(),
        username: profile.username,
        origin: window.location.origin
      });
    setShareResult(result);
    setProfileLinkAction({
      kind,
      phase: result.status === "shared" || result.status === "copied" ? "success" : "error"
    });
    profileLinkFeedbackTimerRef.current = window.setTimeout(() => {
      profileLinkFeedbackTimerRef.current = null;
      setProfileLinkAction(null);
    }, 1_800);
  };

  const cancelEdit = () => {
    setDraftUsername(profile.username.replace(/^@/, ""));
    setDraftDisplayName(profile.displayName);
    setDraftAvatar(profile.avatarImageUrl);
    setEditMessage("");
    setEditing(false);
  };
  const save = async () => {
    const username = draftUsername.trim().replace(/^@+/, "").toLowerCase();
    if (!/^[a-z0-9][a-z0-9._-]{0,63}$/.test(username)) {
      setEditMessage("Use 1–64 letters, numbers, dots, dashes, or underscores.");
      return;
    }
    if (!onSaveProfile) return;
    setSaving(true);
    setEditMessage("Checking Receiz and securing this name…");
    try {
      await onSaveProfile({ username, displayName: draftDisplayName.trim() || "Wildz Explorer", avatarImageUrl: draftAvatar });
      setEditMessage("Profile secured and saved.");
      window.setTimeout(() => setEditing(false), 500);
    } catch (cause) {
      const code = cause instanceof Error ? cause.message : "";
      setEditMessage(code === "wildz_username_taken"
        ? "That Receiz username is already claimed."
        : code === "wildz_username_claim_unverified"
          ? "Receiz did not confirm that name. Nothing changed."
          : "Receiz could not verify this update. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const returning=studio?.returning;
  const [styling, setStyling] = useState(false);
  const [deliveryStatus,setDeliveryStatus]=useState("");
  const [delivery,setDelivery]=useState<{scope:string;pieces:Piece[]}>();
  useEffect(()=>{
    if(!delivery)return;
    const timer=setTimeout(()=>setDelivery(undefined),6000);
    return ()=>clearTimeout(timer);
  },[delivery]);
  useEffect(() => {
    if (!active) setStyling(false);
    else if (returning && editable) { setStyling(true); returning(); }
  }, [active,returning,editable]);
  const visibleAvatar = editing ? draftAvatar : profile.avatarImageUrl;
  return <div className="wildz-profile-sheet" hidden={!active} aria-hidden={!active ? true : undefined} inert={!active ? true : undefined}>
    {standalone && explorerPreview}
    <header className="wildz-profile-head"><div className="wildz-profile-avatar">{visibleAvatar ? <Image alt="" height={58} src={visibleAvatar} unoptimized loading="eager" priority={!visibleAvatar.startsWith("data:")} width={58} /> : profile.displayName.slice(0, 2).toUpperCase()}</div><div>
      <span>Explorer profile</span><h2>{profile.displayName}</h2><p className="wildz-profile-handle">{profile.username}{editable ? <span className="wildz-profile-sync" data-state={publishing ? "syncing" : publicationStatus} role="status" aria-live="polite" aria-label={publicationMessage} title={publicationMessage}>
        {publicationStatus === "published" ? <NextLink aria-label="Open public profile" title="Profile is live · open public profile" href={publicWildzProfilePath(profile.username)}><Check aria-hidden="true" size={16} /></NextLink> : <button type="button" className="wildz-profile-sync-details" aria-label="Profile sync details" aria-expanded={publicationDetailsOpen} title={publicationFailure || publicationMessage} onClick={() => setPublicationDetailsOpen(value => !value)}><CloudUpload aria-hidden="true" size={16} /></button>}
      </span> : null}</p>
    </div>{editable ? <button className="wildz-profile-edit-trigger" aria-label="Edit profile" aria-pressed={editing} onClick={() => setEditing((value) => !value)} type="button"><Pencil aria-hidden="true" size={18} /></button> : null}</header>

    {editable && studio && <>
      <div className="wildz-profile-personal">
      <button className="wildz-studio-trigger" style={{position:"relative"}} type="button" aria-haspopup="dialog"
        onClick={() => {setDelivery(undefined);setStyling(true);}}><Shirt size={18}/> {studio.delivering?"View wardrobe · Paid":"Style explorer"}
        {delivery?.scope===studio.scope && <EditionWelcome pieces={delivery.pieces}/>}
      </button>
      {journalHost && <button type="button" data-wildz-press="" className="wildz-journal-trigger"
        title="Field journal" aria-label="Open my field journal" aria-haspopup="dialog"
        onClick={()=>{journal.current?.showModal();journalHost(pages.current);}}>
        <BookOpen size={21} aria-hidden="true"/>
      </button>}
      </div>
      {journalHost && <dialog ref={journal} aria-label="My field journal" className="wildz-profile-journal"
        onClose={()=>journalHost(null)}
        onClick={event=>{if(event.target===event.currentTarget)journal.current?.close();}}>
        <section>
          <header><BookOpen size={20}/><strong>Field journal</strong>
            <button type="button" onClick={()=>journal.current?.close()} aria-label="Return to profile"><X size={19}/></button>
          </header>
          <div className="wildz-profile-pages" ref={pages}/>
        </section>
      </dialog>}
      {active && styling && <Studio key={studio.scope} {...studio} creatures={vaultAssets} deliveryStatus={deliveryStatus} onDeliveryStatus={setDeliveryStatus} onAcquired={pieces=>setDelivery({scope:studio.scope,pieces})} avatar={profile.avatarImageUrl} onClose={() => setStyling(false)} />}
    </>}
    {body ? <WildsBodyReadout body={body} /> : null}
    {editable && publicationDetailsOpen && publicationStatus !== "published" ? <section className="wildz-profile-publication" aria-label="Profile publication">
      <p role="status" aria-live="polite">{publicationFailure || publicationMessage}</p>
      {onRetryPublication ? <button type="button" disabled={publishing} onClick={onRetryPublication}>{publishing ? "Syncing…" : "Retry sync"}</button> : null}
    </section> : null}

    {editable && editing ? <section className="wildz-profile-editor" aria-label="Edit explorer profile" aria-busy={saving}>
      <label className="wildz-profile-photo-control">
        <span>{draftAvatar ? <Image alt="Profile preview" height={58} src={draftAvatar} unoptimized width={58} /> : <Camera aria-hidden="true" size={22} />}</span>
        <input accept="image/png,image/jpeg,image/webp" disabled={saving} type="file" onChange={(event) => {
          const file = event.target.files?.[0];
          if (!file) return;
          setEditMessage("Preparing image…");
          void profileImageFromFile(file).then((image) => {
            setDraftAvatar(image);
            setEditMessage("");
          }).catch((cause) => setEditMessage(cause instanceof Error ? cause.message : "That image could not be prepared."));
        }} />
      </label>
      <label><span>Username</span><div className="wildz-profile-username-field"><i>@</i><input autoCapitalize="none" autoComplete="username" disabled={saving} maxLength={64} onChange={(event) => setDraftUsername(event.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ""))} spellCheck={false} value={draftUsername} /></div></label>
      <label><span>Name</span><input disabled={saving} maxLength={80} onChange={(event) => setDraftDisplayName(event.target.value)} value={draftDisplayName} /></label>
      <div className="wildz-profile-editor-actions">
        <button aria-label="Cancel profile editing" disabled={saving} onClick={cancelEdit} type="button"><X aria-hidden="true" size={18} /></button>
        <button aria-label="Save profile" data-state={saving ? "working" : "idle"} disabled={saving} onClick={() => void save()} type="button"><Check aria-hidden="true" size={18} /></button>
      </div>
      <p aria-live="polite" role="status">{editMessage}</p>
    </section> : null}
    <section className="wildz-profile-action-rail" data-owner={editable} aria-label="Profile actions">
      <button data-action="share" type="button" title="Share profile" aria-label="Share profile"
        aria-busy={profileLinkAction?.kind === "share" && profileLinkAction.phase === "working"}
        aria-disabled={profileLinkAction?.phase === "working"}
        data-state={profileLinkAction?.kind === "share" ? profileLinkAction.phase : "idle"}
        onClick={() => void runProfileLinkAction("share")}>
        {profileLinkAction?.kind === "share" && profileLinkAction.phase === "success"
          ? <Check aria-hidden="true" size={19} /> : <Share2 aria-hidden="true" size={19} />}
        {editable && "Share"}
      </button>
      <button data-action="copy" type="button" title="Copy profile link" aria-label="Copy profile link"
        aria-busy={profileLinkAction?.kind === "copy" && profileLinkAction.phase === "working"}
        aria-disabled={profileLinkAction?.phase === "working"}
        data-state={profileLinkAction?.kind === "copy" ? profileLinkAction.phase : "idle"}
        onClick={() => void runProfileLinkAction("copy")}>
        {profileLinkAction?.kind === "copy" && profileLinkAction.phase === "success"
          ? <Check aria-hidden="true" size={19} /> : <Link aria-hidden="true" size={19} />}
        {editable && "Copy"}
      </button>
      {editable ? <>
      <button
        aria-busy={identityAuthenticating}
        aria-label="Restore game · Upload Identity Record"
        data-action="restore"
        data-state={restore?.phase ?? "idle"}
        disabled={identitySealSaving || identityAuthenticating || !onAuthenticateIdentitySeal}
        onClick={() => {
          setShareResult(null);
          setRestore({ phase: "idle", message: "Choose your Identity Record." });
          identityInputRef.current?.click();
        }}
        title="Upload Identity Record"
        type="button"
      >
        <span className="wildz-save-mark" aria-hidden="true">
          <Upload size={20} />
          {restore?.phase === "success" && <Check size={20} />}
        </span>
        Restore
      </button>
      <button
        aria-busy={identitySealSaving}
        aria-label="Save game · Save Identity Record"
        data-action="save"
        data-state={savePhase}
        disabled={identitySealSaving || identityAuthenticating || !signingAvailable || !onSaveIdentitySeal}
        onClick={() => { startSaveFeedback(); void sealDownload.save(); }}
        title="Save Identity Record"
        type="button"
      >
        <span key={sealDownload.sequence} className="wildz-save-mark" aria-hidden="true">
          <Download size={21} />
          {savePhase === "handed" && <Check size={21} />}
        </span>
        Save game
      </button>
      </> : null}
    </section>
    {editable ? <section className="wildz-profile-proof-actions" aria-label="Receiz identity controls">
      {passkeyButtonEnabled && onAuthenticateIdentitySeal &&
        <button type="button" disabled={identityAuthenticating || identitySealSaving}
          onClick={async () => {
            setRestore({phase: "working", message: "Opening Receiz ID…"});
            try {
              const original = await recoverAppIdentity();
              await onAuthenticateIdentitySeal(original);
              setRestore({phase: "success", message: "Welcome back. Your Vault is open."});
            } catch {
              setRestore({phase: "error", message: "Couldn’t open that Receiz ID. You can still choose your original file."});
            }
          }}>Use a Receiz passkey</button>}
      <input
        accept="image/png,image/jpeg,image/webp,.receizbundle,application/vnd.receiz.bundle+json,application/json,application/octet-stream"
        className="wilds-import-input"
        onChange={async (event) => {
          const file = event.target.files?.[0];
          event.currentTarget.value = "";
          if (!file || !onAuthenticateIdentitySeal) return;
          setRestore({ phase: "working", message: "Finding your trail…" });
          try {
            await onAuthenticateIdentitySeal(file);
            setRestore({ phase: "success", message: "Welcome back. Your Vault is open." });
          } catch (cause) {
            setRestore({ phase: "error", message: friendlyWildzRestoreError(cause) });
          }
        }}
        ref={identityInputRef}
        type="file"
      />
    </section> : null}
    {active && editable && sealDownload.prepared ? <div className="wildz-profile-seal-download">
      {sealDownload.prepared.canShare ? <button type="button" disabled={identitySealSaving}
        onClick={() => { startSaveFeedback(); if (sealDownload.prepared) void sealDownload.openFiles(sealDownload.prepared); }}><FolderOpen aria-hidden="true" size={16} />Save to Files…</button> : null}
      <a href={sealDownload.prepared.url} download={sealDownload.prepared.file.name} target="_blank" rel="noopener noreferrer"
        onClick={() => { startSaveFeedback(); sealDownload.downloadRequested(); }}><Download aria-hidden="true" size={16} />Download Identity Record</a>
    </div> : null}
    <p className="wildz-profile-action-status" aria-live="polite" role="status">{shareResult && !identitySealSaving && !identityAuthenticating
      ? `${shareResult.message}${!shareEnabled && (shareResult.status === "shared" || shareResult.status === "copied") ? " Public profile publication is still syncing." : ""}`
      : restore?.message ?? sealDownload.message}</p>
    <div className="wildz-profile-stats">
      <span><b>{profile.discoveries}</b>Discoveries</span>
      <div className="wildz-profile-record" role="group" aria-label="Battle record">
        <button type="button" aria-haspopup="dialog" onClick={() => setBattle("wins")}><b>{profile.record.wins}</b>Wins</button>
        <button type="button" aria-haspopup="dialog" onClick={() => setBattle("losses")}><b>{profile.record.losses}</b>Losses</button>
      </div>
      <span><b>{profile.reputation}</b>Reputation</span>
    </div>
    {active && battle && <BattleProofs key={profile.username + battle} profile={profile} reader={battleReader}
      assets={vaultAssets} raidEvents={raidEvents} hearttreeReceipts={hearttreeReceipts}
      outcome={battle} dismiss={() => setBattle(null)} />}
    <section className="wildz-profile-impact" aria-label="Explorer impact">
      <span><small>World impact</small><strong>{profile.discoveries + profile.record.wins} admitted milestones</strong></span>
      <p>{profile.reputation > 0 ? `Your choices carry ${profile.reputation} reputation into future encounters.` : "Explore, battle, and help the living world to build a remembered reputation."}</p>
    </section>
    {profile.explorer && (!standalone || profile.explorer.look) ? <p className="wildz-profile-traits">{profile.explorer.look?.outfit?.name ?? profile.explorer.traits.outfit.replaceAll("-", " ")} · {profile.explorer.traits.trail.replaceAll("-", " ")} trail</p> : null}
    {!!profile.featuredPrints?.length && <WildzPrintGallery username={profile.username} prints={profile.featuredPrints} owner={editable?galleryOwner:undefined}/>}
    <WildzProfileVaultGallery battleReader={battleReader} cards={galleryCards} ownerAssets={vaultAssets} profileHandle={profile.username} active={active} initialSeed={initialSeed} marketService={marketService} />
  </div>;
}, (previous, next) => previous.active === false && next.active === false && previous.profile.username === next.profile.username);

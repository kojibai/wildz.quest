import type { WildzCharacterGenesis } from "@/features/identity/wildz-genesis";
import { profileBattleRecord, type ProfileBattleHistory } from "./profile-battle-record";
import { isFaceFit } from "../wardrobe/face-fit";
import { styleSlots, piece, type Look } from "../wardrobe/styles";

export type PublicWildzCard = {
  id: string;
  name: string;
  proofDigest: string;
  visibility: "public";
  status?: string;
  listedPriceCents?: number;
};

export type WildzPrintPreview = {digest:string;title:string;image:string};
export function publicPrints(input:unknown):WildzPrintPreview[]{
  const prints:WildzPrintPreview[]=[];
  if(Array.isArray(input))for(const item of input.slice(0,3)){
    if(!item || typeof item!=="object")continue;
    const {digest,title,image}=item;
    if(typeof digest!=="string" || !/^[a-f0-9]{64}$/.test(digest) || prints.some(p=>p.digest===digest)
      || typeof title!=="string" || !title.trim() || title.length>52 || /[\u0000-\u001f\u007f]/.test(title)
      || typeof image!=="string" || image.length>55000 || !/^data:image\/jpeg;base64,[a-z0-9+/]+={0,2}$/i.test(image))continue;
    prints.push({digest,title:title.trim(),image});
  }
  return prints;
}
export type PublicWildzProfile = {
  featuredPrints?:WildzPrintPreview[];
  schema: "wildz.public_profile.v1";
  username: string;
  displayName: string;
  avatarImageUrl: string | null;
  explorer: (Pick<WildzCharacterGenesis, "gender" | "traits" | "digest"> & { look?: Look }) | null;
  activeCompanion: PublicWildzCard | null;
  vault: PublicWildzCard[];
  achievements: string[];
  discoveries: number;
  record: { wins: number; losses: number; raids: number };
  team: string | null;
  league: string | null;
  reputation: number;
  listings: string[];
  activity: Array<{ id: string; label: string; at: string }>;
};

const clean = (value: unknown, limit = 80) => typeof value === "string" ? value.trim().slice(0, limit) : "";
const boundedInt = (value: unknown, max = 1_000_000) => Number.isFinite(value) ? Math.max(0, Math.min(max, Math.floor(Number(value)))) : 0;
const WILDZ_PUBLIC_HANDLE = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const INLINE_PROFILE_IMAGE = /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+$/i;

export function safeAvatarImageUrl(value: unknown) {
  if (typeof value !== "string") return null;
  const image = value.trim();
  if (!image || image.length > 220_000) return null;
  if (INLINE_PROFILE_IMAGE.test(image)) return image;
  try {
    const url = new URL(image);
    return url.protocol === "https:" ? url.toString().slice(0, 2_048) : null;
  } catch {
    return null;
  }
}
const EXPLORER_TRAIT_KEYS = [
  "hair",
  "complexion",
  "outfit",
  "primaryColor",
  "secondaryColor",
  "material",
  "accessory",
  "trail",
  "signatureMark"
] as const;

function sanitizeExplorer(value: unknown): PublicWildzProfile["explorer"] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const explorer = value as Record<string, unknown>;
  if (explorer.gender !== "female" && explorer.gender !== "male") return null;
  if (!explorer.traits || typeof explorer.traits !== "object" || Array.isArray(explorer.traits)) return null;
  const traitsSource = explorer.traits as Record<string, unknown>;
  const traits = Object.fromEntries(EXPLORER_TRAIT_KEYS.map((key) => [key, clean(traitsSource[key], 64)]));
  if (Object.values(traits).some((trait) => !trait)) return null;
  const digest = clean(explorer.digest, 80);
  if (!/^sha256:[a-f0-9]{64}$/.test(digest) && !/^[a-f0-9]{64}$/.test(digest)) return null;
  // Project only cosmetic recipes and measured proportions. No wardrobe
  // custody, face source, or private identity fields belong in this view.
  const look: Look = {};
  if (explorer.look && typeof explorer.look === "object") {
    const worn = explorer.look as Look;
    for (const category of styleSlots) {
      const item = worn[category];
      if (!item || typeof item.origin !== "string") continue;
      try { look[category] = piece(item.origin, category, item.pattern); }
      catch { /* Keep the genesis design for unsupported pieces. */ }
    }
    if (isFaceFit(worn.portrait) && typeof worn.portrait.skin === "string") look.portrait = worn.portrait;
  }
  return {
    // A saved empty selection is the original outfit. Older publications
    // omitted this field entirely, so they cannot tell us what is worn.
    ...(Object.keys(look).length || (explorer.look && typeof explorer.look === "object"
      && !Array.isArray(explorer.look) && Object.values(explorer.look).every(item => item === undefined)) ? { look } : {}),
    gender: explorer.gender,
    traits: traits as WildzCharacterGenesis["traits"],
    digest
  };
}

export function canonicalWildzHandle(value: string) {
  const handle = value.trim().replace(/^@+/, "").toLowerCase();
  if (!WILDZ_PUBLIC_HANDLE.test(handle)) throw new Error("wildz_profile_handle_invalid");
  return `@${handle}`;
}

// Stable Receiz publication coordinate, also supported for existing links.
export function canonicalWildzProfilePath(value: string) {
  return `/u/${encodeURIComponent(canonicalWildzHandle(value).slice(1))}`;
}

const reservedPaths = new Set([
  "about", "api", "c", "cards", "claim", "guide", "laws", "market", "offline", "qa-entry",
  "test-fixtures", "u", "wallet", "robots.txt", "sitemap.xml", "image-sitemap.xml", "manifest.webmanifest",
  "sw.js", "snarkjs.min.js", "snarkjs.license.txt", "wilds-forest-floor.webp", "favicon.ico"
]);

export function publicWildzProfilePath(value: string) {
  const handle = canonicalWildzHandle(value).slice(1);
  return reservedPaths.has(handle) ? canonicalWildzProfilePath(handle) : `/${handle}`;
}

export function sanitizePublicWildzProfile(input: Record<string, unknown>): PublicWildzProfile {
  const vault = Array.isArray(input.vault) ? input.vault.flatMap((raw) => {
    if (!raw || typeof raw !== "object") return [];
    const card = raw as Record<string, unknown>;
    if (card.visibility !== "public") return [];
    const id = clean(card.id, 160);
    const proofDigest = clean(card.proofDigest, 160);
    if (!id || !proofDigest) return [];
    return [{
      id,
      name: clean(card.name) || "Wildz companion",
      proofDigest,
      visibility: "public" as const,
      ...(clean(card.status, 30) ? {status: clean(card.status, 30)} : {}),
      ...(Number.isFinite(card.listedPriceCents) ? {listedPriceCents: boundedInt(card.listedPriceCents, 100_000_000)} : {})
    }];
  }) : [];
  const prints=publicPrints(input.featuredPrints);
  const safeExplorer = sanitizeExplorer(input.explorer);
  const record = input.record && typeof input.record === "object" ? input.record as Record<string, unknown> : {};

  return {
    schema: "wildz.public_profile.v1",
    ...(prints.length?{featuredPrints:prints}:{}),
    username: (() => {
      try { return canonicalWildzHandle(clean(input.username, 64)); }
      catch { return "@explorer"; }
    })(),
    displayName: clean(input.displayName) || "Wildz Explorer",
    avatarImageUrl: safeAvatarImageUrl(input.avatarImageUrl),
    explorer: safeExplorer,
    activeCompanion: vault.find((card) => card.id === input.activeCompanionId) ?? vault[0] ?? null,
    vault,
    achievements: Array.isArray(input.achievements) ? input.achievements.map((item) => clean(item, 64)).filter(Boolean).slice(0, 64) : [],
    discoveries: boundedInt(input.discoveries),
    record: { wins: boundedInt(record.wins, Number.MAX_SAFE_INTEGER), losses: boundedInt(record.losses, Number.MAX_SAFE_INTEGER), raids: boundedInt(record.raids) },
    team: clean(input.team, 64) || null,
    league: clean(input.league, 64) || null,
    reputation: boundedInt(input.reputation, 100_000),
    listings: Array.isArray(input.listings) ? input.listings.map((item) => clean(item, 160)).filter(Boolean).slice(0, 120) : [],
    activity: Array.isArray(input.activity) ? input.activity.flatMap((raw) => {
      if (!raw || typeof raw !== "object") return [];
      const item = raw as Record<string, unknown>;
      const id = clean(item.id, 80); const label = clean(item.label, 120); const at = clean(item.at, 40);
      return id && label && at ? [{ id, label, at }] : [];
    }).slice(0, 24) : []
  };
}

export function createOwnerPublicWildzProfile(input: ProfileBattleHistory & {
  featuredPrints?:WildzPrintPreview[];
  username: string;
  displayName?: string;
  avatarImageUrl?: string | null;
  explorer?: WildzCharacterGenesis | null;
  look?: Look;
}) {
  return sanitizePublicWildzProfile({
    username: input.username,
    featuredPrints:input.featuredPrints,
    displayName: input.displayName,
    avatarImageUrl: input.avatarImageUrl,
    explorer: input.explorer ? { ...input.explorer, look: input.look } : null,
    vault: input.assets.map((asset) => ({
      id: asset.id,
      name: asset.manifest.name,
      proofDigest: asset.proof.digest,
      visibility: "public",
      status: asset.status
    })),
    discoveries: input.assets.length,
    reputation: input.assets.length * 12,
    record: { ...profileBattleRecord(input), raids: 0 }
  });
}

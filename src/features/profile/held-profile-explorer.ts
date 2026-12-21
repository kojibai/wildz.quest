import type { WildzIdentitySession } from "../../lib/receiz/wildz-identity-repository";
import { sameWildzPlayerCoordinate } from "../../lib/receiz/wildz-player-coordinate";
import { DEFAULT_DATABASE_NAME } from "../../lib/storage/wildz-indexed-db";
import type { Look } from "../wardrobe/styles";
import type { PublicWildzProfile } from "./public-profile";

type Explorer = NonNullable<PublicWildzProfile["explorer"]>;
type Owner = Pick<WildzIdentitySession, "keyId" | "username" | "actorId" | "createdAt">;

// Only the local owner can use a held look before its signed publication
// reaches the public reader. Never put this view into the shared page seed.
export async function readHeldProfileExplorer(
  username: string, digest: string,
  active: () => Promise<Owner | null>,
  read: (scope: string, handle: string) => Promise<Look>,
): Promise<Explorer | null> {
  const session = await active();
  if (!session?.createdAt || !sameWildzPlayerCoordinate(username, session.username ?? session.actorId)) return null;
  const { projectWildzProofExplorer } = await import("../play/wildz-explorer-proof");
  const { gender, traits, digest: heldDigest } = projectWildzProofExplorer({
    session, character: null, legacyAvatarStyle: null
  }).character;
  if (heldDigest !== digest) return null;
  const handle = (session.username ?? session.actorId).replace(/\.receiz\.id$/, "") + ".receiz.id";
  const look = await read(session.keyId + "/" + heldDigest, handle);
  const current = await active();
  if (current?.keyId !== session.keyId || current.username !== session.username) return null;
  return { gender, traits, digest: heldDigest, look };
}

async function hasLocalGame() {
  // A first-time visitor shouldn't create a database or fetch the game SDK.
  if (typeof indexedDB === "undefined") return false;
  const databases = await indexedDB.databases?.().catch(() => undefined);
  return !databases || databases.some(db => db.name === DEFAULT_DATABASE_NAME);
}

export async function openHeldProfileCards(username: string) {
  if (!await hasLocalGame()) return null;
  const { defaultIdentityRepository } = await import("../../lib/receiz/wildz-active-identity");
  const owner = await defaultIdentityRepository.active();
  if (!owner || !sameWildzPlayerCoordinate(username, owner.username ?? owner.actorId)) return null;
  return (await import("../../lib/receiz/wildz-local-card-resolver")).localProfileCardReader(username);
}

export async function openHeldProfileExplorer(username: string, digest: string) {
  if (!await hasLocalGame()) return null;
  const { defaultIdentityRepository } = await import("../../lib/receiz/wildz-active-identity");
  return readHeldProfileExplorer(username, digest, () => defaultIdentityRepository.active(),
    async (scope, handle) => (await import("../wardrobe/custody")).readOpeningStyles(scope, handle));
}

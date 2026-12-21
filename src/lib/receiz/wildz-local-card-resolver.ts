import { verifyAnyWildsCard, type PortableCardAsset } from "../../features/play/portable-card";
import { recallStandaloneWildzCard } from "../../features/play/standalone-card-handoff";
import { sameWildzPlayerCoordinate } from "./wildz-player-coordinate";
import {
  createWildzIdentityRepository,
  wildzOwnerScope,
  type WildzIdentityRepository,
  type WildzIdentitySession
} from "./wildz-identity-repository";
import {
  createWildzContinuityDatabase,
  type WildzContinuityDatabase
} from "../storage/wildz-indexed-db";

type LocalOwnerCards = { playState: { inventory: PortableCardAsset[] } };

const localCardDatabase = createWildzContinuityDatabase();
const localCardIdentityRepository = createWildzIdentityRepository({ database: localCardDatabase });

async function readLocalOwnerCards(input: {
  database: WildzContinuityDatabase;
  session: WildzIdentitySession;
}): Promise<LocalOwnerCards | null> {
  const stored = await input.database.read<unknown>(
    "ownerStates",
    wildzOwnerScope(input.session.keyId, input.session.actorId)
  );
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) return null;
  const record = stored as Record<string, unknown>;
  if (record.keyId !== input.session.keyId || record.actorId !== input.session.actorId) return null;
  const playState = record.playState;
  if (!playState || typeof playState !== "object" || Array.isArray(playState)) return null;
  const inventory = (playState as Record<string, unknown>).inventory;
  return Array.isArray(inventory)
    ? { playState: { inventory: inventory as PortableCardAsset[] } }
    : null;
}

export async function resolveLocalWildzCard(
  assetId: string,
  dependencies: {
    profile?: { handle: string; proofDigest: string; name: string };
    database?: WildzContinuityDatabase;
    repository?: Pick<WildzIdentityRepository, "active">;
    loadOwnerState?: (input: {
      database: WildzContinuityDatabase;
      session: WildzIdentitySession;
    }) => Promise<LocalOwnerCards | null>;
  } = {}
): Promise<PortableCardAsset | null> {
  const profile = dependencies.profile;
  const handedOff = !profile && recallStandaloneWildzCard(assetId);
  if (handedOff) return handedOff;
  const database = dependencies.database ?? localCardDatabase;
  const repository = dependencies.repository ?? localCardIdentityRepository;
  const session = await repository.active();
  if (!session) return null;
  if (profile && (session.localAuthority !== "verified" || !sameWildzPlayerCoordinate(session.username ?? session.actorId, profile.handle))) return null;
  const ownerState = await (dependencies.loadOwnerState ?? readLocalOwnerCards)({ database, session });
  const asset = ownerState?.playState.inventory.find((candidate) => candidate.id === assetId) ?? null;
  if (!asset) return null;
  try {
    if (profile) {
      if (asset.proof.digest !== profile.proofDigest || asset.manifest.name !== profile.name) return null;
      const current = await repository.active();
      if (current?.keyId !== session.keyId || current.actorId !== session.actorId || current.localAuthority !== "verified") return null;
    }
    return verifyAnyWildsCard(asset).ok ? structuredClone(asset) : null;
  } catch {
    return null;
  }
}

// One owner-state read for a public gallery, released with that gallery.
// Keep only the inventory. The normal local reader still verifies each card
// on demand and rechecks the active owner across the asynchronous read.
export function localProfileCardReader(handle: string) {
  let inventory: Promise<LocalOwnerCards | null> | undefined;
  let keyId: string | undefined;
  return (id: string, name: string, proofDigest: string) => resolveLocalWildzCard(id, {
    profile: { handle, name, proofDigest },
    loadOwnerState: input => {
      if (keyId !== input.session.keyId) {
        keyId = input.session.keyId;
        inventory = readLocalOwnerCards(input);
      }
      return inventory!;
    }
  });
}

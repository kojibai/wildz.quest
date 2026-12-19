import type { ReceizKeyFile } from "@receiz/sdk";
import type { WildzContinuitySnapshot } from "../../lib/receiz/wildz-identity-adapter";
import type { WildzPlayerStateRecord } from "../../lib/receiz/wildz-player-state-sync";
import { sameWildzPlayerCoordinate } from "../../lib/receiz/wildz-player-coordinate";
import { extractVerifiedWildzCards } from "../../lib/receiz/wildz-cross-platform-cards";
import { openBoundPlayer } from "../../lib/receiz/wildz-bound-player";
import { hasLaterWildsPlayerLedger } from "../play/wilds-play-state-source";
import { mergeWildsRemotePlayerPlayState } from "../play/wilds-player-vault";
import { advanceHeldWildzCompanions, mergePlayerContinuity, prepareWildzPlayerPlayState } from "./wildz-restore";

type LoginSave = Pick<WildzPlayerStateRecord,"playerId"|"player"|"binding"|"boundPlayer">;

// A login lookup is independent of publication acknowledgements. Unbound
// legacy deliveries can never advance the local player, even on a fresh device.
export async function resumeBoundWildzPlayer(source: WildzContinuitySnapshot, record: LoginSave | null,
  readKey: () => Promise<ReceizKeyFile>) {
  const { session, playState: local } = source;
  if (!local || session.localAuthority !== "verified" || !record?.binding || record.binding.keyId !== session.keyId
    || !sameWildzPlayerCoordinate(session.actorId,record.playerId)) return null;
  const player = await openBoundPlayer(record.boundPlayer ?? record.player,record.binding,await readKey());
  if (!sameWildzPlayerCoordinate(player.playerId,session.actorId)) return null;
  const { assets } = extractVerifiedWildzCards({pngBasis:null,verifiedPortableSnapshot:player,restoredVaultFiles:[]});
  const restored = prepareWildzPlayerPlayState(player,assets);
  if (!hasLaterWildsPlayerLedger(restored,local)) {
    const playState = advanceHeldWildzCompanions(local,restored,session.actorId);
    if (playState === local || !source.playerContinuity) return null;
    return { ...source, playState, playerContinuity: source.playerContinuity };
  }
  const playState = mergeWildsRemotePlayerPlayState({local,restored,actorId:session.actorId});
  const playerContinuity = {...mergePlayerContinuity(source.playerContinuity,player)!, settings:player.settings};
  return { ...source, playState, playerContinuity, character:player.character ?? source.character };
}

export async function readWildzLoginSave(signal: AbortSignal, fetcher = globalThis.fetch) {
  const response = await fetcher("/api/wilds/player-state", { credentials:"same-origin", cache:"no-store", headers:{"x-wildz-player-state-response":"resume"}, signal });
  if (!response.ok) throw Error("wildz_player_state_unavailable");
  const data = await response.json();
  return data?.ok === true ? data.record as LoginSave | null : null;
}

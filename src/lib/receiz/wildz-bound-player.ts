import type { ReceizKeyFile } from "@receiz/sdk";
import { portableCardBaseProofAsset } from "../../features/play/portable-card";
import { vaultBaseDigest } from "../../features/play/vault-source-blocks";
import { verifyWildsPlayerVault, type WildsPlayerVaultPayload } from "../../features/play/wilds-player-vault";
import { createWildzIdentityBinding, requireWildzPlayerBinding } from "./wildz-identity-binding";

function inventoryDigest(player: WildsPlayerVaultPayload) {
  return vaultBaseDigest(player.playState.inventory, portableCardBaseProofAsset);
}

// Sign only the locally constructed player. A gateway merge, even one with
// a valid content digest, cannot acquire the player's signature.
export async function encodeBoundPlayer(player: WildsPlayerVaultPayload, keyFile: ReceizKeyFile) {
  if (player.appearance) throw Error("wildz_private_appearance");
  const binding = await createWildzIdentityBinding({
    keyFile, playerId: player.playerId, playerPayloadDigest: player.payloadDigest, vaultDigest: inventoryDigest(player)
  });
  return JSON.stringify({ player, binding });
}

export async function openBoundPlayer(player: WildsPlayerVaultPayload, binding: unknown, keyFile: ReceizKeyFile) {
  if (!binding || !player || player.appearance || !verifyWildsPlayerVault(player, {admitImportedCards:true}).ok)
    throw Error("wildz_restore_binding_invalid");
  await requireWildzPlayerBinding(keyFile, { player, vaultDigest: inventoryDigest(player) }, binding);
  return player;
}

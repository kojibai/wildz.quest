import type { ReceizKeyFile } from "@receiz/sdk";
import { portableCardBaseProofAsset } from "../../features/play/portable-card";
import { vaultBaseDigest } from "../../features/play/vault-source-blocks";
import { extractWildzRecoveryCards } from "./wildz-cross-platform-cards";
import type { WildsPlayerVaultPayload } from "../../features/play/wilds-player-vault";
import { createWildzIdentityBinding, requireWildzPlayerBinding } from "./wildz-identity-binding";

function inventoryDigest(player: WildsPlayerVaultPayload) {
  return vaultBaseDigest(player.playState.inventory, portableCardBaseProofAsset);
}

// Sign only the locally constructed player. A gateway merge, even one with
// a valid content digest, cannot acquire the player's signature.
export async function bindWildzPlayer(player: WildsPlayerVaultPayload, keyFile: ReceizKeyFile) {
  if (player.appearance) throw Error("wildz_private_appearance");
  const binding = await createWildzIdentityBinding({
    keyFile, playerId: player.playerId, playerPayloadDigest: player.payloadDigest, vaultDigest: inventoryDigest(player)
  });
  return { player, binding };
}

export async function encodeBoundPlayer(player: WildsPlayerVaultPayload, keyFile: ReceizKeyFile) {
  return JSON.stringify(await bindWildzPlayer(player,keyFile));
}

export async function openBoundPlayer(player: WildsPlayerVaultPayload, binding: unknown, keyFile: ReceizKeyFile) {
  if (!binding || player?.schema !== "receiz.wilds_player_vault.v3" || player.appearance)
    throw Error("wildz_restore_binding_invalid");
  // The V3 reader runs the full Vault verifier, including every imported
  // card, before we check the signature against that same complete player.
  const { extraction, quarantinedAssets } = await extractWildzRecoveryCards({
    pngBasis: null, verifiedPortableSnapshot: player, restoredVaultFiles: []
  });
  if (extraction.player !== player) throw Error("wildz_restore_binding_invalid");
  await requireWildzPlayerBinding(keyFile, { player, vaultDigest: inventoryDigest(player) }, binding);
  return { player, assets: extraction.assets, quarantinedAssets };
}

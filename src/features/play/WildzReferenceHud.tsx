"use client";

import { dress, type Look } from "../wardrobe/styles";
import Image from "next/image";

import type { WildsCrewMapMarker, WildsCrewMapSource } from "./wilds-crew-map";
import { WildsExplorerPortrait } from "./WildsExplorerPortrait";
import { useMemo, type CSSProperties } from "react";
import type { WildzCharacterGenesis } from "../identity/wildz-genesis";
import { projectWildsExplorerAppearance } from "./wilds-explorer-appearance";
import type { WildzHudModel } from "./wildz-gameplay-hud";
import { WildzDirectionCompass } from "./WildzDirectionCompass";
import { WildzMinimap } from "./WildzMinimap";

export function WildzReferenceHud({ model, interior, destination, identityKey, avatarImageUrl, crewMapSource, remoteCrewMarkers, heading, character, look, interactionEnabled, modalOwned, onOpenMap, onOpenMission, onOpenProfile }: {
  model: WildzHudModel;
  interior?: import("./WildzMinimap").InteriorMap;
  destination?: import("./wilds-world-frame").WorldPoint | null;
  identityKey?: string;
  avatarImageUrl?: string | null;
  crewMapSource?: WildsCrewMapSource;
  remoteCrewMarkers?: readonly WildsCrewMapMarker[];
  heading: number;
  character: WildzCharacterGenesis;
  look?: Look;
  interactionEnabled: boolean;
  modalOwned: boolean;
  onOpenMap: () => void;
  onOpenMission: () => void;
  onOpenProfile: () => void;
}) {
  const appearance = useMemo(() => dress(projectWildsExplorerAppearance(character), look), [character, look]);
  // Heading and movement update this HUD constantly. Keep the image and
  // its error fallback stable until a different saved photo is selected.
  const photo = useMemo(() => avatarImageUrl && (
    <Image src={avatarImageUrl} alt="" fill unoptimized loading="eager"
      style={{ objectFit: "cover" }} onError={event => { event.currentTarget.hidden = true; }}
      onLoad={event => { event.currentTarget.hidden = false; }} />
  ), [avatarImageUrl]);
  const explorerName = model.player.displayName || model.player.username;
  return <div aria-hidden={modalOwned} className={`wildz-reference-hud${modalOwned ? " is-modal-owned" : ""}`} inert={modalOwned ? true : undefined}>
    <WildzDirectionCompass heading={heading} x={model.location.x} z={model.location.z} />
    <div className="wildz-identity-home">
      <button className="wildz-explorer-capsule" aria-label={`Open profile for ${explorerName}, explorer level ${model.player.level}, ${model.energy.current}% energy`} data-explorer-proof={character.digest.slice(0, 16)} disabled={!interactionEnabled} onClick={onOpenProfile} type="button">
        <div
          aria-hidden="true"
          className="wildz-explorer-portrait"
          data-accessory={appearance.accessory}
          data-hair={appearance.hairProfile}
          data-outfit={appearance.outfitProfile}
          data-signature={appearance.signatureMark}
          style={{
            "--wildz-explorer-outfit-secondary": appearance.outfitSecondary
          } as CSSProperties}
        >
          <WildsExplorerPortrait identityKey={identityKey ?? character.identityRef} digest={character.digest} appearance={appearance} />
          {photo}
        </div>
        <div>
          <small>Explorer · Lv. {model.player.level}{model.energy.breaths && model.energy.breaths.condition !== 'ready' ? ` · ${model.energy.breaths.condition}` : ''}</small>
          <strong>{explorerName}<i>✓</i></strong>
          <span aria-label={`Explorer energy ${model.energy.current}%`} aria-valuemax={model.energy.maximum} aria-valuemin={0} aria-valuenow={model.energy.current} className="wildz-explorer-energy" title={model.energy.breaths ? `${model.energy.breaths.remainingDayBreaths.toLocaleString()} breaths left in this Kai day · ${model.energy.breaths.strainPercent.toFixed(0)}% strain · ${model.energy.breaths.fatiguePercent.toFixed(0)}% fatigue · ${model.energy.breaths.mode === 'bed' ? 'Sleeping in bed' : model.energy.breaths.mode === 'camp' ? 'Resting at camp' : model.energy.breaths.condition}` : undefined} aria-valuetext={model.energy.breaths ? `${model.energy.current}% ready, ${model.energy.breaths.remainingDayBreaths} breaths left today, ${model.energy.breaths.strainPercent.toFixed(0)}% strain, ${model.energy.breaths.fatiguePercent.toFixed(0)}% fatigue` : undefined} data-body-condition={model.energy.breaths?.condition} role="progressbar"><i style={{ width: `${model.energy.current}%` }} /><b>{model.energy.current}%</b></span>
        </div>
      </button>
    </div>
    <div className="wildz-mission-home">
      <button className="wildz-mission-chip" aria-label={`Open mission details · ${model.mission.progress}% progress`} disabled={!interactionEnabled} onClick={onOpenMission} type="button"><span>★</span><strong>{model.mission.progress}%<small>Mission</small></strong></button>
    </div>
    <div className="wildz-map-home">
      <WildzMinimap interior={interior} destination={destination} origin={model.location.origin} remoteCrewMarkers={remoteCrewMarkers} crewMapSource={crewMapSource} disabled={!interactionEnabled} x={model.location.x} z={model.location.z} heading={heading} onOpen={onOpenMap} />
    </div>
  </div>;
}

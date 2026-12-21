"use client";

import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { Icons } from "@/components/icons";
import type { KaiKlokMoment } from "./kai-klok-moment";
import type { WildsAudioSettings as WildsAudioSettingsValue } from "./wilds-audio";
import { WildsAudioSettings } from "./WildsAudioSettings";
import { WildsLivingWorldHud } from "./WildsLivingWorldHud";
import { WildsMultiplayer } from "./WildsMultiplayer";
import { WildsMessenger } from "./WildsMessenger";
import type { WildsMessengerController } from "./use-wilds-messenger";
import type { useWildsWorld } from "./use-wilds-world";
import type { WildsMultiplayerController } from "./use-wilds-multiplayer";
import { WildsWalletInstrument } from "./wallet/WildsWalletInstrument";
import type { WildsWalletPresentationState } from "./wallet/wilds-wallet-controller";
import type { WildsCardTransferOffer } from "@/lib/receiz/wilds-card-transfer";

export function WildsBalancedStatusHud({
  audio, camera,
  battleModalOwned, battleStick,
  blocked,
  connected,
  presenceUnavailable,
  dismissSignal,
  interactionEnabled,
  kaiMoment,
  modalOwned,
  multiplayer,
  onMeet,
  messenger,
  onEnterRaid,
  onOpenCommandCenter,
  onOpenWallet,
  onSendPhi,
  resourceExchange,
  onClaimResource,
  onClaimCard,
  onOpenMarket,
  onRosterOpenChange,
  player,
  wallet,
  walletEnabled,
  world
}: {
  camera?: ReactNode;
  audio: {
    radio?: import("./WildsAudioSettings").RadioOptions;
    onChange: (settings: WildsAudioSettingsValue) => void;
    onUnlock: () => void;
    ready: boolean;
    settings: WildsAudioSettingsValue;
    fieldVoice?: boolean;
    setFieldVoice?: (enabled: boolean) => void;
  };
  battleModalOwned: boolean;
  battleStick?: import("./wilds-footwork").BattleStick;
  blocked: boolean;
  connected: boolean;
  presenceUnavailable?: boolean;
  dismissSignal: number;
  interactionEnabled: boolean;
  kaiMoment: KaiKlokMoment;
  modalOwned: boolean;
  multiplayer: WildsMultiplayerController;
  onMeet?:(id:string)=>void;
  messenger: WildsMessengerController;
  onEnterRaid: (bossId: string) => void;
  onOpenCommandCenter: () => void;
  onOpenWallet: (origin: HTMLButtonElement) => void;
  resourceExchange?: ReactNode;
  onClaimResource?: (claimProof: string) => Promise<void>;
  onSendPhi: (peer: { id: string; handle: string }) => void;
  onClaimCard: (offer: WildsCardTransferOffer) => Promise<unknown>;
  onOpenMarket?: (origin: HTMLElement | null) => void;
  onRosterOpenChange?: (open: boolean) => void;
  player: { x: number; z: number };
  wallet: WildsWalletPresentationState;
  walletEnabled: boolean;
  world: ReturnType<typeof useWildsWorld>;
}) {
  const homeInteractionEnabled = interactionEnabled && !blocked;
  const instruments = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const home = instruments.current;
    const stage = home?.closest<HTMLElement>(".wilds-stage");
    const tray = stage?.querySelector<HTMLElement>(".wildz-movement-home .wildz-quick-utilities");
    if (!home || !stage || !tray || typeof ResizeObserver === "undefined") return;

    // The explicit second grid row stays put when the buttons move. Reading
    // this slot instead of the moved buttons avoids a left/right feedback loop.
    const place = () => {
      const slot = home.getBoundingClientRect();
      const stack = tray.getBoundingClientRect();
      const crowded = stack.width > 0 && stack.left < slot.right && stack.right > slot.left
        && stack.top <= slot.bottom && stack.bottom > slot.top;
      stage.toggleAttribute("data-utilities-crowded", crowded);
    };
    const observer = new ResizeObserver(place);
    observer.observe(stage);
    observer.observe(home);
    observer.observe(tray);
    tray.addEventListener("animationend", place);
    return () => {
      observer.disconnect();
      tray.removeEventListener("animationend", place);
      stage.removeAttribute("data-utilities-crowded");
    };
  }, []);
  return <>
    <div aria-hidden={blocked} className="wilds-map-status-home" inert={blocked ? true : undefined}>
      {blocked ? null : <WildsLivingWorldHud connected={connected} presenceUnavailable={presenceUnavailable} onEnterRaid={onEnterRaid} player={player} world={world} />}
      <WildsMultiplayer
        battleStick={battleStick}
        battleModalOwned={battleModalOwned}
        dismissSignal={dismissSignal}
        interactionEnabled={homeInteractionEnabled}
        modalOwned={modalOwned}
        multiplayer={multiplayer} onMeet={onMeet} onReport={world.reportExplorer}
        messenger={messenger}
        onRosterOpenChange={onRosterOpenChange}
        position={player}
      />
    </div>
    <div ref={instruments} aria-hidden={blocked} className="wilds-left-instrument-home" inert={blocked ? true : undefined}>
      {camera}
      <>
        <button
          aria-label={`Open living Command Center. Beat step pulse ${kaiMoment.latticeCoordinate}`}
          className="wilds-kai-command-pill"
          disabled={!interactionEnabled}
          onClick={() => {
            if (!interactionEnabled) return;
            onOpenCommandCenter();
          }}
          style={{ "--kai-accent": kaiMoment.accent } as CSSProperties}
          title="Open living Command Center"
          type="button"
        >
          <small>BEAT:STEP:PULSE</small>
          <span>{kaiMoment.latticeCoordinate}</span>
        </button>
        <WildsAudioSettings key={audio.radio?.scope}
          radio={audio.radio}
          onChange={audio.onChange}
          onUnlock={audio.onUnlock}
          ready={audio.ready}
          settings={audio.settings}
          fieldVoice={audio.fieldVoice}
          setFieldVoice={audio.setFieldVoice}
        />
        {walletEnabled ? <WildsWalletInstrument disabled={!interactionEnabled} onOpen={onOpenWallet} state={wallet} /> : null}
        <button
          aria-label={`Open messages${messenger.unreadCount ? ` · ${messenger.unreadCount} unread` : ""}`}
          className={`wilds-message-instrument${messenger.unreadCount ? " has-unread" : ""}`}
          disabled={!interactionEnabled}
          onClick={() => {
            if (!interactionEnabled) return;
            multiplayer.selectPlayer(null);
            messenger.openMessenger();
          }}
          type="button"
        >
          <Icons.send size={17} />
          {messenger.unreadCount ? <b>{messenger.unreadCount > 99 ? "99+" : messenger.unreadCount}</b> : null}
        </button>
      </>
    </div>
    <WildsMessenger
      messenger={messenger}
      onSendPhi={onSendPhi}
      resourceExchange={resourceExchange}
      onClaimResource={onClaimResource}
      onClaimCard={onClaimCard}
      onOpenMarket={onOpenMarket}
      roomChat={{
        messages: multiplayer.snapshot?.messages ?? [],
        onSend: multiplayer.sendMessage
      }}
      selfId={multiplayer.selfId}
    />
  </>;
}

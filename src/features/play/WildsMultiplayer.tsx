"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BattlePad, useBattleButtons } from "./BattlePad";
import { aimAbility, createBattleStick, type BattleStick } from "./wilds-footwork";
import { BattleGlyph } from "./BattleGlyph";
import styles from "./WildsBattle.module.css";
import { duelReaction } from "./wilds-duel";
import { Icons } from "@/components/icons";
import { WILDS_INTERACTION_DISTANCE, presenceDistance } from "./multiplayer-core";
import type { WildsMultiplayerController } from "./use-wilds-multiplayer";
import type { WildsMessengerController } from "./use-wilds-messenger";
import { shareWildzInvite } from "./wilds-invite-share";
import {
  dismissIncomingChallengeWhenBlocked,
  shareWildzInviteWhenEnabled,
  shouldShowIncomingChallenge
} from "./wilds-multiplayer-controls";

function healthPercent(hp: number, maxHp: number) {
  return `${Math.max(0, Math.min(100, (hp / maxHp) * 100))}%`;
}

const unavailableMessenger = {
  open: false,
  closeMessenger: () => undefined,
  openMessenger: () => undefined
} as unknown as WildsMessengerController;

export function ExplorerReport({ handle, submit, enabled }: {
  handle: string;
  submit: (reason: string) => Promise<unknown>;
  enabled: boolean;
}) {
  const [status, setStatus] = useState<"idle" | "saving" | "queued" | "failed">("idle");
  const pending = useRef(false);
  return <details className="wilds-explorer-report">
    <summary>Report {handle}</summary>
    {status === "queued" ? <p role="status">Report recorded for review.</p> :
      <form onSubmit={async event => {
        event.preventDefault();
        if (!enabled || pending.current) return;
        const reason = new FormData(event.currentTarget).get("reason");
        if (typeof reason !== "string" || !reason) return;
        pending.current = true;
        setStatus("saving");
        try {
          await submit(reason);
          setStatus("queued");
        } catch (error) {
          setStatus(error instanceof Error && error.message.includes("wilds_social_report_duplicate") ? "queued" : "failed");
        } finally { pending.current = false; }
      }}>
        <p>Your explorer ID, theirs and the reason will be part of the shared world record.</p>
        <select aria-label="Reason for reporting" name="reason" required disabled={status === "saving"} defaultValue="">
          <option disabled value="">Choose a reason</option>
          <option>Harassment</option><option>Inappropriate content</option><option>Spam or scam</option><option>Disruptive play</option>
        </select>
        <button type="submit" disabled={!enabled || status === "saving"}>{status === "saving" ? "Recording…" : "Submit report"}</button>
        {status === "failed" && <p role="alert">Report couldn’t be saved. Try again.</p>}
      </form>}
  </details>;
}

export function WildsMultiplayer({
  battleModalOwned,
  dismissSignal,
  interactionEnabled,
  modalOwned,
  messenger = unavailableMessenger,
  multiplayer, battleStick,
  onMeet,
  onReport,
  position,
  onRosterOpenChange
}: {
  battleModalOwned: boolean;
  dismissSignal: number;
  interactionEnabled: boolean;
  modalOwned: boolean;
  messenger?: WildsMessengerController;
  battleStick?:BattleStick;
  multiplayer: WildsMultiplayerController;
  onReport?: (subjectId: string, reason: string) => Promise<unknown>;
  onMeet?:(id:string)=>void;
  position: { x: number; z: number };
  onRosterOpenChange?: (open: boolean) => void;
}) {
  const stick = useMemo(()=>battleStick ?? createBattleStick(),[battleStick]);
  const buttons = useBattleButtons(stick);
  const {rosterPage, setRosterPage, rosterPlayers, setMessengerOpen} = multiplayer;
  const [rosterOpen,setRosterOpen] = useState(false);
  const directory = multiplayer.atlasPresence?.directory;
  const browsing = directory && (rosterPage !== null && rosterPage >= 0 || !multiplayer.remotePlayers.length);
  const [notice, setNotice] = useState("");
  const priorDismissSignal = useRef(dismissSignal);
  const messengerPriorDismissSignal = useRef(dismissSignal);
  const dismissedChallengeIds = useRef(new Set<string>());
  const battleDialogRef = useRef<HTMLElement | null>(null);
  const { selectPlayer } = multiplayer;
  const selected = multiplayer.selectedPlayer;
  const closeMessenger = messenger.closeMessenger;
  const liveSurfaceOpen = rosterOpen || Boolean(selected) || messenger.open;
  const selectedDistance = selected ? presenceDistance(selected, position) : Infinity;
  const [challenging, setChallenging] = useState(false);
  const inRange = selectedDistance <= WILDS_INTERACTION_DISTANCE && selected?.status === "available";
  const canInteract = inRange && !challenging;
  const battle = multiplayer.activeBattle;
  const battleId = battle?.id ?? null;
  const battlePhase = battle?.phase ?? null;
  const incomingChallenge = multiplayer.incomingChallenge;
  const answerChallenge = multiplayer.answerChallenge;
  const dismissBattle = multiplayer.dismissBattle;
  const battlePlayers = useMemo(() => battle ? battle.playerOrder.map((id) => battle.players[id]!)
    .sort((a) => a.playerId === multiplayer.selfId ? -1 : 1) : [], [battle, multiplayer.selfId]);
  const last = battle?.transcript.at(-1);
  const reaction = battle && duelReaction(battle, multiplayer.selfId);
  async function answer(send: () => Promise<unknown>) {
    if (!incomingChallenge || challenging || !challengeInteractionEnabled) return;
    setChallenging(true);
    try { await send(); }
    catch { setNotice("Checking the challenge…"); await multiplayer.refresh(); }
    finally { setChallenging(false); }
  }
  const ticket = battle ? battle.id + "/" + battle.turn : "";
  const pending = useRef("");
  const [sending, setSending] = useState("");
  const [leaving, setLeaving] = useState("");
  const [failed, setFailed] = useState("");
  const myIntentPending = Boolean(battle?.pendingIntents[multiplayer.selfId]) || sending === ticket;
  async function move(intent: Parameters<WildsMultiplayerController["submitIntent"]>[1]) {
    if (!battle || pending.current === ticket || battle.phase !== "active") return;
    pending.current = ticket;
    const windup = {
      seed:battle.seed, turn:battle.turn, began:performance.now(),
      side:intent.type==="dodge" ? intent.direction : intent.type==="ability" ? intent.flank ?? 0 : 0,
      guard:intent.type==="guard", dodge:intent.type==="dodge"
    };
    if (intent.type!=="concede") stick.windup = windup;
    setSending(ticket);
    setFailed("");
    setLeaving("");
    try {
      await multiplayer.submitIntent(battle.id, intent);
    } catch {
      if (stick.windup===windup) stick.windup=null;
      setFailed(ticket);
      await multiplayer.refresh();
    } finally {
      if (pending.current === ticket) {
        pending.current = "";
        setSending("");
      }
    }
  }
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 2_800);
    return () => window.clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    setRosterPage(rosterOpen ? -1 : null);
  },[rosterOpen,setRosterPage]);
  useEffect(() => {
    onRosterOpenChange?.(liveSurfaceOpen);
  }, [liveSurfaceOpen, onRosterOpenChange]);
  useEffect(() => {
    setMessengerOpen(messenger.open);
    if (messenger.open) setRosterOpen(false);
  }, [messenger.open,setMessengerOpen]);
  useEffect(() => () => onRosterOpenChange?.(false), [onRosterOpenChange]);
  useEffect(() => {
    const dismissalChanged = priorDismissSignal.current !== dismissSignal;
    priorDismissSignal.current = dismissSignal;
    if (interactionEnabled && !dismissalChanged) return;
    setRosterOpen(false);
    selectPlayer(null);
  }, [dismissSignal, interactionEnabled, modalOwned, selectPlayer]);
  useEffect(() => {
    const dismissalChanged = messengerPriorDismissSignal.current !== dismissSignal;
    messengerPriorDismissSignal.current = dismissSignal;
    if (interactionEnabled && !dismissalChanged) return;
    closeMessenger();
  }, [closeMessenger, dismissSignal, interactionEnabled]);
  const challengeInteractionEnabled = interactionEnabled || modalOwned;
  const blockedIncomingChallengeId = challengeInteractionEnabled ? null : incomingChallenge?.id;
  useEffect(() => {
    if (!blockedIncomingChallengeId || dismissedChallengeIds.current.has(blockedIncomingChallengeId)) return;
    dismissedChallengeIds.current.add(blockedIncomingChallengeId);
    void dismissIncomingChallengeWhenBlocked(
      challengeInteractionEnabled,
      blockedIncomingChallengeId,
      answerChallenge
    ).catch(() => dismissedChallengeIds.current.delete(blockedIncomingChallengeId));
  }, [answerChallenge, blockedIncomingChallengeId, challengeInteractionEnabled]);

  useEffect(() => {
    const dialog = battleDialogRef.current;
    if (!battleModalOwned || !battleId || !battlePhase || !dialog) return;
    const focusable = () => Array.from(dialog.querySelectorAll<HTMLElement>(
      'button:not([disabled]), select:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
    ));
    const frame = window.requestAnimationFrame(() => (focusable()[0] ?? dialog).focus());
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (battlePhase !== "active") dismissBattle(battleId);
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusable();
      if (!items.length) { event.preventDefault(); dialog.focus(); return; }
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
    };
    const containFocus = (event: FocusEvent) => {
      if (event.target instanceof Node && !dialog.contains(event.target)) (focusable()[0] ?? dialog).focus();
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("focusin", containFocus);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("focusin", containFocus);
    };
  }, [battleId, battleModalOwned, battlePhase, dismissBattle]);

  return (
    <>
      <div id="wilds-live-controls" style={battleModalOwned ? {display:"none"} : undefined} className="wilds-live-cluster" aria-label="Live multiplayer">
        <button aria-label={`Open global live explorers · ${multiplayer.mode === "receiz_live" ? "connected worldwide" : "reconnecting"}`} className={`wilds-live-badge ${multiplayer.mode}`} data-play-modal-origin="multiplayer" disabled={!interactionEnabled} onClick={() => {
          if (!interactionEnabled) return;
          setRosterOpen(value => !value);
        }} type="button">
          <i />
          <span>{multiplayer.atlasPresence?.total ?? multiplayer.remotePlayers.length}</span>
        </button>
        <button aria-label="Share Wildz invite" className="wilds-live-share" disabled={!interactionEnabled} onClick={async () => {
          if (!interactionEnabled) return;
          try {
            const result = await shareWildzInviteWhenEnabled(
              interactionEnabled,
              multiplayer.createInviteLink,
              shareWildzInvite
            );
            if (result === "shared") setNotice("Wildz invite shared — they can join this live room.");
            if (result === "copied") setNotice("Invite link copied — anyone opening it joins this live room.");
          } catch {
            setNotice("Sharing was blocked. Use your browser share control for this page.");
          }
        }} type="button"><svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="18" cy="5" r="2.5" /><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="19" r="2.5" /><path d="m8.2 10.8 7.6-4.5M8.2 13.2l7.6 4.5" /></svg></button>
      </div>

      {rosterOpen && !modalOwned ? (
        <section className="wilds-live-sheet wilds-live-roster" aria-label="Global live explorers">
          <header><div><span>Shared Wilds</span><strong>Everyone live now</strong></div><button onClick={() => setRosterOpen(false)} aria-label="Close live roster" type="button">×</button></header>
          <p>{multiplayer.mode === "receiz_live" ? "Connected globally · exact live positions" : "Reconnecting to global presence"}</p>
          {directory && <nav className="wilds-roster-pages" aria-label="Explorer pages">
            {browsing ? <>
              <button type="button" onClick={()=>setRosterPage(-1)} disabled={!multiplayer.remotePlayers.length}>Nearby</button>
              <button type="button" aria-label="Previous explorers" onClick={()=>setRosterPage(directory.page-1)} disabled={!directory.page}>‹</button>
              <span>{directory.page+1} / {directory.pages}</span>
              <button type="button" aria-label="Next explorers" onClick={()=>setRosterPage(directory.page+1)} disabled={directory.page+1>=directory.pages}>›</button>
            </> : <button type="button" onClick={()=>setRosterPage(0)}>All explorers · {multiplayer.atlasPresence?.total}</button>}
          </nav>}
          <div className="wilds-live-player-list">
            {rosterPlayers.length ? rosterPlayers.map((player) => (
              <button disabled={!interactionEnabled} key={player.playerId} onClick={() => {
                if (!interactionEnabled) return;
                multiplayer.selectRosterPlayer(player);
                setRosterOpen(false);
              }} type="button">
                <i className={player.style} /><span><strong>{player.handle}</strong><small>{Math.round(presenceDistance(player, position))}m · {player.activeCard.name}</small></span><b>{player.status}</b>
              </button>
            )) : <div className="wilds-live-empty"><strong>The trail is quiet.</strong><span>Share the invite link and another explorer will appear here live.</span></div>}
          </div>
        </section>
      ) : null}

      {selected && !modalOwned ? (
        <section className="wilds-live-sheet wilds-player-sheet" aria-label={`Interact with ${selected.handle}`}>
          <header><div><span>{selected.practice ? "Live guest explorer" : "Verified explorer"}</span><strong>{selected.handle}</strong></div><button onClick={() => multiplayer.selectPlayer(null)} aria-label="Close player interaction" type="button">×</button></header>
          <div className="wilds-player-card-line"><i className={selected.style} /><span><strong>{selected.activeCard.name}{selected.walkingParty?.filter(mate => mate.slot > 0).map(mate => " · " + mate.name)}</strong><small>{selected.activeCard.stats.health} HP · {selected.activeCard.stats.power} power · {Math.round(selectedDistance)}m away</small></span></div>
          <button className="wilds-player-message" disabled={!interactionEnabled || selected.practice} onClick={() => {
            if (!interactionEnabled || selected.practice) return;
            messenger.openMessenger({ id: selected.playerId, handle: selected.handle });
            multiplayer.selectPlayer(null);
          }} type="button"><Icons.send size={17} /><span><strong>Message {selected.handle}</strong><small>{selected.practice ? "A Receiz ID is required for lasting messages" : "Private · ongoing · available anywhere"}</small></span><Icons.chevronRight size={16} /></button>
          {onMeet && !selected.practice && selected.status==="available" &&
            <button className="wilds-player-message" type="button" disabled={!interactionEnabled}
              onClick={()=>{onMeet(selected.playerId); multiplayer.selectPlayer(null);setRosterOpen(false);}}>
              <Icons.map size={17}/><span><strong>Meet on the trail</strong><small>Show a waypoint while they’re available</small></span><Icons.chevronRight size={16}/>
            </button>}
          {!inRange ? <p className="wilds-live-distance">{selected.status === "busy" ? "Already in a duel." : `Move within ${WILDS_INTERACTION_DISTANCE}m to battle.`} Messaging works from anywhere.</p> : null}
          <div className="wilds-challenge-modes">
            <button disabled={!interactionEnabled || !canInteract} onClick={async () => {
              if (!interactionEnabled) return;
              setChallenging(true);
              try { await multiplayer.offerChallenge(selected.playerId); setNotice(`Friendly battle sent to ${selected.handle}.`); multiplayer.selectPlayer(null); }
              catch (cause) { setNotice(cause instanceof Error ? cause.message : "Challenge not sent"); }
              finally { setChallenging(false); }
            }} type="button"><strong>{challenging ? "Sending…" : "Friendly battle"}</strong><span>Proof-sealed result · no custody transfer</span></button>
            <button disabled type="button"><strong>Card stake</strong><span>Awaiting Receiz atomic asset exchange</span></button>
            <button disabled type="button"><strong>Funds</strong><span>Compliance locked</span></button>
          </div>
          {onReport && selected.playerId !== multiplayer.selfId && <ExplorerReport key={selected.playerId} handle={selected.handle}
            enabled={interactionEnabled} submit={reason => onReport(selected.playerId, reason)} />}
        </section>
      ) : null}

      {shouldShowIncomingChallenge(challengeInteractionEnabled, multiplayer.incomingChallenge) && typeof document !== "undefined" ? createPortal((
        <section className="wilds-live-sheet wilds-challenge-incoming" role="dialog" aria-modal="true" aria-label="Incoming Wilds battle challenge">
          <span>Challenge signal</span>
          <h3>{multiplayer.snapshot?.players.find((player) => player.playerId === multiplayer.incomingChallenge?.challengerId)?.handle ?? "A nearby explorer"} wants to battle</h3>
          <p>{multiplayer.incomingChallenge.challengerCard.name} · Friendly mode · no cards or funds change hands</p>
          <div inert={challenging}>
            <button disabled={!challengeInteractionEnabled} onClick={() => void answer(() =>
              multiplayer.answerChallenge(multiplayer.incomingChallenge!.id, "decline"))} type="button">Decline</button>
            <button className="primary" disabled={!challengeInteractionEnabled} onClick={() => void answer(() =>
              multiplayer.answerChallenge(multiplayer.incomingChallenge!.id, "accept"))} type="button">
              {challenging ? "Joining…" : "Accept battle"}
            </button>
          </div>
        </section>
      ), document.body) : null}

      {battle && battleModalOwned && typeof document !== "undefined" ? createPortal((
        <section aria-labelledby="wilds-pvp-battle-title" aria-modal="true" className={`wilds-pvp-battle ${battle.phase} ${styles.duel}`} ref={battleDialogRef} role="dialog" tabIndex={-1}>
          <header>
            <strong id="wilds-pvp-battle-title">Friendly duel · Turn {battle.turn}</strong>
            {battle.phase === "active" && <button type="button" disabled={sending === ticket} onClick={() => setLeaving(ticket)}>Leave</button>}
          </header>
          <div className="wilds-pvp-fighters">
            {battlePlayers.map((player) => {
              const mine = player.playerId === multiplayer.selfId;
              const hit = last?.actions.find(a => a.playerId !== player.playerId && a.damage > 0);
              return <div key={player.playerId} data-hurt={player.hp <= player.maxHp * .3} className={mine ? "self" : "opponent"}>
                <span>{mine ? "You" : multiplayer.snapshot?.players.find(p => p.playerId === player.playerId)?.handle ?? "Rival"}</span>
                <strong>{player.card.name}</strong>
                <div role="progressbar" aria-label={player.card.name + " health"} aria-valuemax={player.maxHp} aria-valuemin={0} aria-valuenow={player.hp}>
                  <i style={{ width: healthPercent(player.hp, player.maxHp) }} />
                </div>
                <small>{player.hp} / {player.maxHp} HP</small>
                {hit && <b aria-hidden="true" key={last?.digest}>−{hit.damage}</b>}
              </div>;
            })}
          </div>
          {reaction && <aside key={last?.digest ?? battle.id} className="wilds-duel-line" aria-live="polite">
            <strong>{battlePlayers[0]?.card.name}</strong>{reaction.text}
          </aside>}
          <footer>
            <p aria-live="polite">{battle.transcript.at(-1)?.actions.map(a => a.detail).join(" ")}</p>
            {battle.phase !== "active" ? <div className="wilds-pvp-result">
              <strong>{battle.winnerId === multiplayer.selfId ? "Victory" : battle.winnerId ? "Duel complete" : "Draw"}</strong>
              <button onClick={() => multiplayer.dismissBattle(battle.id)} type="button">Return to world</button>
            </div> : leaving === ticket ? <div className="wilds-pvp-actions exit">
              <button type="button" onClick={() => setLeaving("")}>Keep playing</button>
              <button type="button" onClick={() => void move({type:"concede"})}>Forfeit duel</button>
            </div> : <>
              <small role="status">{failed === ticket && !battle.pendingIntents[multiplayer.selfId] ? "Move unconfirmed · Try again"
                : battle.pendingIntents[multiplayer.selfId] ? "Waiting for opponent" : sending === ticket ? "Playing…" : "Choose your move"}</small>
              <div className={styles.controls}>
                <BattlePad stick={stick} enabled={!myIntentPending && !last?.actions.some(a=>a.playerId===multiplayer.selfId && a.type==="dodge")}
                  hint={last?.actions.some(a=>a.playerId===multiplayer.selfId && a.type==="dodge")?"Recovering":"Flick to dodge"}
                  onDodge={direction=>void move({type:"dodge",direction})}/>
              <div {...buttons} className={`wilds-pvp-actions ${styles.actions}`}>
                {battle.players[multiplayer.selfId]!.card.abilities.map((ability, slot) =>
                  <button disabled={myIntentPending} key={slot} onClick={() => void move(aimAbility(stick,slot as 0|1,battle.seed,battle.turn))} type="button">
                    <BattleGlyph move={slot === 0 ? "strike" : "skill"} /><strong>{ability.name}</strong><span>{ability.power} power</span>
                  </button>)}
                <button disabled={myIntentPending} onClick={() => void move({type:"guard"})} type="button"><BattleGlyph move="guard" /><strong>Guard</strong><span>Block</span></button>
              </div>
              </div>
            </>}
          </footer>
        </section>
      ), document.body) : null}

      {!battle && (notice || (liveSurfaceOpen && multiplayer.error)) ? <div className="wilds-live-notice" aria-live="polite">{notice || multiplayer.error}</div> : null}
    </>
  );
}

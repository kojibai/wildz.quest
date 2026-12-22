"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { yieldWildzForeground } from "@/lib/performance/wildz-foreground-yield";
import { profileBattleRecord, type BattleOutcome, type BattleProof, type ProfileBattleHistory } from "./profile-battle-record";
import type { BattleCardReader } from "./WildzProfileVaultGallery";
import type { PublicWildzProfile } from "./public-profile";

type Props = Partial<ProfileBattleHistory> & {
  profile: PublicWildzProfile;
  reader: RefObject<BattleCardReader | null>;
  outcome: BattleOutcome;
  dismiss: () => void;
};

export function BattleProofs({ profile, reader, assets, raidEvents, hearttreeReceipts, outcome, dismiss }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [rows, setRows] = useState<BattleProof[]>([]);
  const [busy, setBusy] = useState(true);
  const [limit, setLimit] = useState(12);
  const total = profile.record[outcome];
  const label = outcome === "wins" ? "Wins" : "Losses";

  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);

  useEffect(() => {
    let closed = false;
    const load = async () => {
      await yieldWildzForeground();
      if (closed || !total) return;
      const source = reader.current;
      const held: ProfileBattleHistory["assets"][number][] = [];
      const missing = [];
      if (!assets && source) {
        for (const { id } of profile.vault) {
          const asset = source.held(id);
          if (asset) held.push(asset);
          else missing.push(id);
        }
      }
      const present = () => {
        const proofs: BattleProof[] = [];
        profileBattleRecord({ assets: assets ?? held, raidEvents, hearttreeReceipts }, proof => {
          if (proof.outcome === outcome) proofs.push(proof);
        });
        proofs.sort((a, b) => a.at < b.at ? 1 : a.at > b.at ? -1 : 0);
        setRows(proofs);
        return proofs.length;
      };
      // Held results are readable even while another public card is offline.
      if (present() >= total || !source) return;
      // Refresh at doubling intervals to keep the total history work linear.
      let nextRefresh = 4;
      for (let i = 0; i < missing.length && !closed; i += 4) {
        const batch = await Promise.all(missing.slice(i, i + 4).map(id => source.read(id).catch(() => null)));
        if (closed || reader.current !== source) return;
        for (const asset of batch) if (asset) held.push(asset);
        if (i + 4 >= nextRefresh || i + 4 >= missing.length) {
          nextRefresh *= 2;
          if (present() >= total) break;
        }
        await yieldWildzForeground();
      }
    };
    setBusy(true);
    const frame = requestAnimationFrame(() => {
      void load().catch(() => undefined).finally(() => { if (!closed) setBusy(false); });
    });
    return () => { closed = true; cancelAnimationFrame(frame); };
  }, [profile.vault, reader, assets, raidEvents, hearttreeReceipts, total, outcome]);

  return <dialog ref={dialog} className="wildz-battle-proofs" data-outcome={outcome}
    aria-label={label + " · Battle proofs"} onKeyDown={e => e.stopPropagation()}
    onCancel={dismiss} onClick={e => { if (e.target === e.currentTarget) dismiss(); }}>
    <div>
      <header>
        <div><small>{profile.username} · Battle proofs</small><h2>{label} · {total}</h2></div>
        <button type="button" onClick={dismiss} aria-label="Close battle proofs">×</button>
      </header>
      <div className="wildz-battle-pages">
        {rows.slice(0, limit).map(row => <details key={row.digest + row.event}>
          <summary>
            <strong>{row.companion ?? row.title}</strong>
            <small>{row.companion && row.title + " · "}{new Date(row.at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</small>
          </summary>
          <time dateTime={row.at}>{new Date(row.at).toLocaleString()}</time>
          {row.pulse && <span> · Kai {row.pulse}</span>}
          {row.event && !row.event.startsWith("wild-battle:") && <><small>Event</small><code>{row.event}</code></>}
          {row.receipt && <><small>Match receipt</small><code>{row.receipt}</code></>}
          <small>{row.revision != null ? "Card revision " + row.revision : "Proof"}</small>
          <code>{row.digest}</code>
        </details>)}
        {rows.length > limit && <button type="button" onClick={() => setLimit(n => n + 12)}>Show more</button>}
        <p role="status">{!total ? "No " + outcome + " yet." : busy ? "Reading battle history…"
          : rows.length < total ? `${rows.length} of ${total} proofs available in this profile.` : ""}</p>
      </div>
    </div>
  </dialog>;
}

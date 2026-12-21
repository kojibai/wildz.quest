"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { canonicalPortableCardJson } from "../play/portable-card";
import type { PublicWildzProfile } from "./public-profile";
import { fetchPublicWildzProfile } from "./public-profile-reader";
import { profileExplorerForDisplay, refreshedWildzProfilePage, retainWildzProfilePage, retainedWildzProfilePage, type WildzProfilePageSeed } from "./profile-page-seed";
// Load the 3D preview alongside the public route. The in-game sheet already
// has an explorer in its world and should never fetch a second renderer.
import { ProfileExplorer } from "./ProfileExplorer";
import { WildzProfileSheet } from "./WildzProfileSheet";
import { openHeldProfileExplorer } from "./held-profile-explorer";

export function WildzPublicProfilePage({ username, initialSeed = null }: { username: string; initialSeed?: WildzProfilePageSeed | null }) {
  const carriedSeed = initialSeed?.profile.username === username ? initialSeed : retainedWildzProfilePage(username);
  const [profile, setProfile] = useState<PublicWildzProfile | null>(() => carriedSeed?.profile ?? null);
  const [status, setStatus] = useState("Loading explorer…");
  const [attempt, setAttempt] = useState(0);
  const digest = profile?.username === username ? profile.explorer?.digest : undefined;
  const [held, setHeld] = useState<Pick<PublicWildzProfile, "username" | "explorer"> | null>(null);
  useEffect(() => {
    if (!digest) return;
    let revision = 0;
    const reopen = () => {
      const read = ++revision;
      void openHeldProfileExplorer(username, digest).then(explorer => {
        if (read === revision) setHeld(explorer ? { username, explorer } : null);
      }).catch(() => { /* A storage interruption cannot replace an already visible look. */ });
    };
    reopen();
    window.addEventListener("focus", reopen);
    return () => { ++revision; window.removeEventListener("focus", reopen); };
  }, [username, digest]);
  useEffect(() => {
    let active = true;
    let pending = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | undefined;
    const carried = initialSeed?.profile.username === username ? initialSeed : retainedWildzProfilePage(username);
    if (carried) {
      const explorer = profileExplorerForDisplay(carried.profile, retainedWildzProfilePage(username)?.profile);
      retainWildzProfilePage(carried);
      setProfile(explorer === carried.profile.explorer ? carried.profile : { ...carried.profile, explorer });
    }
    else { setProfile(null); setStatus("Loading explorer…"); }
    const isVisible = () => document.visibilityState !== "hidden";
    const refresh = async () => {
      if (!active || pending || !isVisible()) return;
      if (timer !== undefined) clearTimeout(timer);
      pending = true;
      controller = new AbortController();
      const deadline = setTimeout(() => controller?.abort(), 10_000);
      try {
        const value = await fetchPublicWildzProfile(username, globalThis.fetch, { signal: controller.signal });
        if (!active) return;
        if (value) {
          retainWildzProfilePage(refreshedWildzProfilePage(value, carried));
          setProfile(previous => {
            const next = { ...value, explorer: profileExplorerForDisplay(value, previous ?? undefined) };
            return canonicalPortableCardJson(previous) === canonicalPortableCardJson(next) ? previous : next;
          });
        }
        setStatus(value ? "" : "This profile is not live yet. Its owner can open Profile in Wildz to publish it.");
      } catch {
        if (active) setStatus("The profile could not be loaded. Check your connection and try again.");
      } finally {
        clearTimeout(deadline);
        pending = false;
        if (active && isVisible()) timer = setTimeout(refresh, 5_000);
      }
    };
    const wake = () => { void refresh(); };
    if (initialSeed?.profile.username === username && initialSeed.profile.explorer?.look) timer = setTimeout(refresh, 5_000);
    else void refresh();
    window.addEventListener("focus", wake);
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", wake);
    return () => {
      active = false;
      controller?.abort();
      if (timer !== undefined) clearTimeout(timer);
      window.removeEventListener("focus", wake);
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [username, attempt, initialSeed]);
  const local = held?.username === username && held.explorer?.digest === digest ? held.explorer : null;
  const visible = profile && local && (!profile.explorer?.look || Object.keys(local.look ?? {}).length)
    ? { ...profile, explorer: local } : profile;
  return <main className="wildz-public-profile-page">
    <nav aria-label="Profile navigation"><Link href="/">← Enter Wildz</Link><span>{username}</span></nav>
    {visible ? <WildzProfileSheet standalone key={visible.username} profile={visible} initialSeed={carriedSeed ?? undefined}
      explorerPreview={visible.explorer && <ProfileExplorer explorer={visible.explorer} username={visible.username} />} /> : <section className="wildz-public-profile-empty"><h1>{username}</h1><p role="status">{status}</p>{status !== "Loading explorer…" && <button type="button" onClick={() => setAttempt(value => value + 1)}>Try again</button>}</section>}
    <footer className="wildz-public-profile-links"><Link prefetch={false} href="/guide">How to play Wildz</Link><Link prefetch={false} href="/about">About the game</Link><Link prefetch={false} href="/laws">World law</Link></footer>
  </main>;
}

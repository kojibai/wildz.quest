import type { Metadata } from "next";
import { WildzPublicProfilePage } from "@/features/profile/WildzPublicProfilePage";
import { canonicalWildzHandle, publicWildzProfilePath } from "@/features/profile/public-profile";
import { publicPageMetadata } from "@/lib/wildz/search-metadata";
import { loadWildzProfilePageSeed } from "@/lib/receiz/wildz-profile-page-server";
import { publicWildzProfileBuildParams } from "@/lib/receiz/wildz-profile-reader";

// Retain the complete public document under the same 60-second display policy
// as its seed. Prepare known public profiles before the first visitor; new
// players retain on-demand generation. Publications invalidate both layers.
export const revalidate = 60;
let directory: ReturnType<typeof publicWildzProfileBuildParams> | undefined;
export function generateStaticParams() { return directory ??= publicWildzProfileBuildParams(); }

export async function generateMetadata({ params }: { params: Promise<{ handle: string }> }): Promise<Metadata> {
  const { handle } = await params;
  const username = canonicalWildzHandle(handle);
  const canonicalPath = publicWildzProfilePath(username);
  return publicPageMetadata(`${username} — Explorer Profile`, `Explore ${username}'s public Wildz creature Vault and living adventure history.`, canonicalPath);
}

export default async function WildzPlayerPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const username = canonicalWildzHandle(handle);
  const initialSeed = await loadWildzProfilePageSeed(username).catch(() => null);
  // A missing seed renders the client recovery shell. Switching an ISR route
  // to dynamic rendering here makes new handles fail before recovery can run.
  return <WildzPublicProfilePage username={username} initialSeed={initialSeed} />;
}
